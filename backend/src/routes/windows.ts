import { Router, Response } from 'express';
import { z } from 'zod';
import prisma from '../lib/prisma';
import { demoStore, isDemoMode } from '../lib/demoStore';
import { authenticate, requireAdmin, AuthRequest } from '../middleware/auth';

const router = Router();
router.use(authenticate);

const windowSchema = z
  .object({
    label: z.string().min(1),
    startDate: z.string(),
    endDate: z.string(),
    recurrenceType: z.enum(['MANUAL', 'WEEKLY', 'BIWEEKLY', 'MONTHLY']).default('MANUAL'),
  })
  .refine((d) => new Date(d.endDate) >= new Date(d.startDate), {
    message: 'End date must be on or after start date',
    path: ['endDate'],
  });

// GET /api/windows - Get all upload windows
router.get('/', async (_req: AuthRequest, res: Response) => {
  try {
    if (isDemoMode()) {
      res.json(demoStore.windows);
      return;
    }
    const windows = await prisma.uploadWindow.findMany({
      orderBy: { startDate: 'desc' },
      include: {
        createdBy: { select: { id: true, name: true } },
        _count: { select: { claims: true } },
      },
    });

    res.json(windows);
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch windows' });
  }
});

// GET /api/windows/active - Get the currently active upload window
router.get('/active', async (_req, res: Response) => {
  try {
    const now = new Date();
    if (isDemoMode()) {
      const active = demoStore.windows.find((w) => w.isActive && new Date(w.endDate) >= now);
      res.json(active || null);
      return;
    }
    const window = await prisma.uploadWindow.findFirst({
      where: { isActive: true, endDate: { gte: now } },
      orderBy: { startDate: 'desc' },
    });

    res.json(window || null);
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch active window' });
  }
});

// POST /api/windows - Admin: create a new upload window
router.post('/', requireAdmin, async (req: AuthRequest, res: Response) => {
  try {
    const data = windowSchema.parse(req.body);

    if (isDemoMode()) {
      demoStore.windows.forEach((w) => { w.isActive = false; });
      const newWin = {
        id: `win-${Date.now()}`,
        label: data.label,
        startDate: new Date(data.startDate).toISOString(),
        endDate: new Date(data.endDate).toISOString(),
        isActive: true,
        recurrenceType: data.recurrenceType,
        createdById: req.user!.id,
        createdAt: new Date().toISOString(),
      };
      demoStore.windows.unshift(newWin);
      res.status(201).json(newWin);
      return;
    }

    // Deactivate any existing active window first
    await prisma.uploadWindow.updateMany({
      where: { isActive: true },
      data: { isActive: false },
    });

    const window = await prisma.uploadWindow.create({
      data: {
        label: data.label,
        startDate: new Date(data.startDate),
        endDate: new Date(data.endDate),
        isActive: true,
        recurrenceType: data.recurrenceType as never,
        createdById: req.user!.id,
      },
    });

    // Notify all employees that the window has opened
    const employees = await prisma.user.findMany({
      where: { role: 'EMPLOYEE', isActive: true },
      select: { id: true },
    });

    await prisma.notification.createMany({
      data: employees.map(e => ({
        userId: e.id,
        type: 'WINDOW_OPENING' as never,
        title: '📂 Upload Window is Open!',
        message: `The expense submission window "${data.label}" is now open. Submit your receipts before ${new Date(data.endDate).toLocaleDateString('en-IN')}.`,
      })),
    });

    res.status(201).json(window);
  } catch (error) {
    if (error instanceof z.ZodError) {
      res.status(400).json({ error: 'Validation failed', details: error.errors });
      return;
    }
    res.status(500).json({ error: 'Failed to create upload window' });
  }
});

// PATCH /api/windows/:id/close - Admin: close an upload window
router.patch('/:id/close', requireAdmin, async (req: AuthRequest, res: Response) => {
  try {
    if (isDemoMode()) {
      const win = demoStore.windows.find((w) => w.id === req.params.id);
      if (!win) {
        res.status(404).json({ error: 'Window not found' });
        return;
      }
      win.isActive = false;
      res.json(win);
      return;
    }
    const window = await prisma.uploadWindow.update({
      where: { id: req.params.id },
      data: { isActive: false },
    });

    res.json(window);
  } catch (error) {
    res.status(500).json({ error: 'Failed to close window' });
  }
});

export default router;
