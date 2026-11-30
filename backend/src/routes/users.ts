import { Router, Response } from 'express';
import prisma from '../lib/prisma';
import { demoStore, isDemoMode } from '../lib/demoStore';
import { authenticate, requireAdmin, AuthRequest } from '../middleware/auth';

const router = Router();
router.use(authenticate, requireAdmin);

// GET /api/users - Admin: list all users
router.get('/', async (_req, res: Response) => {
  try {
    if (isDemoMode()) {
      res.json(
        demoStore.users.map((u) => ({
          ...u,
          _count: { claims: demoStore.claims.filter((c) => c.employeeId === u.id).length },
        }))
      );
      return;
    }
    const users = await prisma.user.findMany({
      select: {
        id: true, name: true, email: true, role: true,
        department: true, phone: true, isActive: true,
        createdAt: true, image: true,
        _count: { select: { claims: true } },
      },
      orderBy: { createdAt: 'desc' },
    });

    res.json(users);
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch users' });
  }
});

// PATCH /api/users/:id - Admin: update user role or status
router.patch('/:id', async (req: AuthRequest, res: Response) => {
  try {
    const { role, isActive, department, phone } = req.body;

    if (isDemoMode()) {
      const user = demoStore.users.find((u) => u.id === req.params.id);
      if (!user) {
        res.status(404).json({ error: 'User not found' });
        return;
      }
      if (role) user.role = role;
      if (typeof isActive !== 'undefined') user.isActive = isActive;
      if (department) user.department = department;
      if (phone) user.phone = phone;
      res.json(user);
      return;
    }

    const user = await prisma.user.update({
      where: { id: req.params.id },
      data: {
        ...(role && { role }),
        ...(typeof isActive !== 'undefined' && { isActive }),
        ...(department && { department }),
        ...(phone && { phone }),
      },
      select: {
        id: true, name: true, email: true, role: true,
        department: true, phone: true, isActive: true,
      },
    });

    res.json(user);
  } catch (error) {
    res.status(500).json({ error: 'Failed to update user' });
  }
});

export default router;
