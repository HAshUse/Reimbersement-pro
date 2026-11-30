import { Router, Response } from 'express';
import { z } from 'zod';
import { Decimal } from '@prisma/client/runtime/library';
import prisma from '../lib/prisma';
import { demoStore, isDemoMode } from '../lib/demoStore';
import { authenticate, requireAdmin, AuthRequest } from '../middleware/auth';

const router = Router();
router.use(authenticate);

const createClaimSchema = z.object({
  expenseDate: z.string(),
  category: z.enum(['TRAVEL', 'FOOD', 'STATIONERY', 'ELECTRONICS', 'ACCOMMODATION', 'MEDICAL', 'OTHER']),
  description: z.string().min(1).max(500),
  remarks: z.string().optional(),
  amount: z.number().positive(),
  receiptUrl: z.string().optional(),
  receiptKey: z.string().optional(),
  isDraftVault: z.boolean().optional().default(false),
  windowId: z.string().optional(),
  aiExtracted: z.boolean().optional().default(false),
  aiConfidence: z.record(z.number().min(0).max(1)).nullable().optional(),
  fileHash: z.string().nullable().optional(),
});

const batchClaimsSchema = z.object({
  mode: z.enum(['SUBMIT', 'DRAFT']),
  claims: z.array(createClaimSchema).min(1).max(20),
});

// GET /api/claims - List claims (employee sees own, admin sees all)
router.get('/', async (req: AuthRequest, res: Response) => {
  try {
    const { status, category, windowId, isDraft } = req.query;

    if (isDemoMode()) {
      let list = [...demoStore.claims];
      if (req.user!.role === 'EMPLOYEE') {
        list = list.filter((c) => c.employeeId === req.user!.id);
      }
      if (status) list = list.filter((c) => c.status === status);
      if (category) list = list.filter((c) => c.category === category);
      if (windowId) list = list.filter((c) => c.windowId === windowId);
      if (isDraft !== undefined) list = list.filter((c) => c.isDraftVault === (isDraft === 'true'));

      const enriched = list
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        .map((c) => {
          const emp = demoStore.users.find((u) => u.id === c.employeeId);
          const win = demoStore.windows.find((w) => w.id === c.windowId);
          const rev = demoStore.users.find((u) => u.id === c.reviewedById);
          return {
            ...c,
            employee: emp ? { id: emp.id, name: emp.name, email: emp.email, department: emp.department } : undefined,
            window: win ? { id: win.id, label: win.label, startDate: win.startDate, endDate: win.endDate } : undefined,
            reviewedBy: rev ? { id: rev.id, name: rev.name } : undefined,
          };
        });
      res.json(enriched);
      return;
    }

    const where: Record<string, unknown> = {};

    // Employees only see their own claims
    if (req.user!.role === 'EMPLOYEE') {
      where.employeeId = req.user!.id;
    }

    if (status) where.status = status;
    if (category) where.category = category;
    if (windowId) where.windowId = windowId;
    if (isDraft !== undefined) where.isDraftVault = isDraft === 'true';

    const claims = await prisma.claim.findMany({
      where,
      include: {
        employee: { select: { id: true, name: true, email: true, department: true } },
        window: { select: { id: true, label: true, startDate: true, endDate: true } },
        reviewedBy: { select: { id: true, name: true } },
      },
      orderBy: { createdAt: 'desc' },
    });

    res.json(claims);
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch claims' });
  }
});

// GET /api/claims/summary - Get employee's financial summary
router.get('/summary', async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.user!.id;

    if (isDemoMode()) {
      const mine = demoStore.claims.filter((c) => c.employeeId === userId);
      const sumBy = (st: string) => mine.filter((c) => c.status === st).reduce((s, c) => s + c.amount, 0);
      res.json({
        submitted: sumBy('SUBMITTED'),
        approved: sumBy('APPROVED'),
        pending: sumBy('UNDER_REVIEW'),
        paid: sumBy('PAID'),
      });
      return;
    }

    const [submitted, approved, pending, paid] = await Promise.all([
      prisma.claim.aggregate({ where: { employeeId: userId, status: 'SUBMITTED' }, _sum: { amount: true } }),
      prisma.claim.aggregate({ where: { employeeId: userId, status: 'APPROVED' }, _sum: { amount: true } }),
      prisma.claim.aggregate({ where: { employeeId: userId, status: 'UNDER_REVIEW' }, _sum: { amount: true } }),
      prisma.claim.aggregate({ where: { employeeId: userId, status: 'PAID' }, _sum: { amount: true } }),
    ]);

    res.json({
      submitted: submitted._sum.amount || 0,
      approved: approved._sum.amount || 0,
      pending: pending._sum.amount || 0,
      paid: paid._sum.amount || 0,
    });
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch summary' });
  }
});

// POST /api/claims - Create a new claim (draft or submitted)
router.post('/', async (req: AuthRequest, res: Response) => {
  try {
    const data = createClaimSchema.parse(req.body);

    if (isDemoMode()) {
      const activeWindow = demoStore.windows.find((w) => w.isActive);
      if (!data.isDraftVault && !activeWindow) {
        res.status(400).json({ error: 'No active upload window. Save as draft instead.' });
        return;
      }
      const limit = demoStore.spendingLimits.find((l) => l.category === data.category);
      const isFlagged = limit ? data.amount > limit.monthlyLimit : false;
      const nowIso = new Date().toISOString();
      const newClaim = {
        id: `claim-${Date.now()}`,
        employeeId: req.user!.id,
        windowId: data.isDraftVault ? null : (data.windowId || activeWindow?.id || null),
        expenseDate: new Date(data.expenseDate).toISOString(),
        category: data.category,
        description: data.description,
        remarks: data.remarks,
        amount: data.amount,
        receiptUrl: data.receiptUrl,
        receiptKey: data.receiptKey,
        status: (data.isDraftVault ? 'DRAFT' : 'SUBMITTED') as 'DRAFT' | 'SUBMITTED',
        isDraftVault: data.isDraftVault ?? false,
        isFlagged,
        aiExtracted: data.aiExtracted ?? false,
        aiConfidence: data.aiConfidence ?? null,
        fileHash: data.fileHash ?? null,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      demoStore.claims.unshift(newClaim);
      const emp = demoStore.users.find((u) => u.id === req.user!.id);
      res.status(201).json({
        ...newClaim,
        employee: emp ? { id: emp.id, name: emp.name, email: emp.email } : undefined,
      });
      return;
    }

    // Check if upload window is open when submitting (not for drafts)
    if (!data.isDraftVault) {
      const activeWindow = await prisma.uploadWindow.findFirst({
        where: { isActive: true },
      });
      if (!activeWindow) {
        res.status(400).json({ error: 'No active upload window. Save as draft instead.' });
        return;
      }
    }

    // Check spending limits and flag if over limit
    const limit = await prisma.spendingLimit.findFirst({
      where: { category: data.category as never },
      orderBy: { createdAt: 'desc' },
    });

    let isFlagged = false;
    if (limit) {
      const monthStart = new Date();
      monthStart.setDate(1);
      monthStart.setHours(0, 0, 0, 0);

      const monthlyTotal = await prisma.claim.aggregate({
        where: {
          employeeId: req.user!.id,
          category: data.category as never,
          createdAt: { gte: monthStart },
          status: { notIn: ['REJECTED', 'DRAFT'] },
        },
        _sum: { amount: true },
      });

      const currentTotal = Number(monthlyTotal._sum.amount || 0);
      if (currentTotal + data.amount > Number(limit.monthlyLimit)) {
        isFlagged = true;
      }
    }

    const claim = await prisma.claim.create({
      data: {
        employeeId: req.user!.id,
        windowId: data.windowId || null,
        expenseDate: new Date(data.expenseDate),
        category: data.category as never,
        description: data.description,
        remarks: data.remarks,
        amount: new Decimal(data.amount),
        receiptUrl: data.receiptUrl,
        receiptKey: data.receiptKey,
        isDraftVault: data.isDraftVault ?? false,
        status: data.isDraftVault ? 'DRAFT' : 'SUBMITTED',
        isFlagged,
        aiExtracted: data.aiExtracted ?? false,
        aiConfidence: data.aiConfidence ? (data.aiConfidence as never) : undefined,
        fileHash: data.fileHash ?? undefined,
      },
      include: {
        employee: { select: { id: true, name: true, email: true } },
      },
    });

    res.status(201).json(claim);
  } catch (error) {
    if (error instanceof z.ZodError) {
      res.status(400).json({ error: 'Validation failed', details: error.errors });
      return;
    }
    res.status(500).json({ error: 'Failed to create claim' });
  }
});

// PATCH /api/claims/:id/status - Admin: approve/reject
router.patch('/:id/status', requireAdmin, async (req: AuthRequest, res: Response) => {
  try {
    const { id } = req.params;
    const { status, adminNotes } = req.body;

    if (!['APPROVED', 'REJECTED', 'UNDER_REVIEW', 'PAID'].includes(status)) {
      res.status(400).json({ error: 'Invalid status' });
      return;
    }

    if (isDemoMode()) {
      const claim = demoStore.claims.find((c) => c.id === id);
      if (!claim) {
        res.status(404).json({ error: 'Claim not found' });
        return;
      }
      claim.status = status;
      claim.adminNotes = adminNotes;
      claim.reviewedById = req.user!.id;
      claim.reviewedAt = new Date().toISOString();
      claim.updatedAt = new Date().toISOString();

      if (status === 'APPROVED' || status === 'REJECTED') {
        demoStore.notifications.unshift({
          id: `notif-${Date.now()}`,
          userId: claim.employeeId,
          type: status === 'APPROVED' ? 'CLAIM_APPROVED' : 'CLAIM_REJECTED',
          title: status === 'APPROVED' ? 'Claim Approved ✅' : 'Claim Rejected ❌',
          message: status === 'APPROVED'
            ? `Your ${claim.category} claim of ₹${claim.amount} has been approved.`
            : `Your ${claim.category} claim of ₹${claim.amount} was rejected.`,
          isRead: false,
          createdAt: new Date().toISOString(),
        });
      }
      res.json(claim);
      return;
    }

    const claim = await prisma.claim.update({
      where: { id },
      data: {
        status,
        adminNotes,
        reviewedById: req.user!.id,
        reviewedAt: new Date(),
      },
      include: {
        employee: { select: { id: true, name: true, email: true } },
      },
    });

    // Create notification for employee
    const notifType = status === 'APPROVED' ? 'CLAIM_APPROVED' :
                      status === 'REJECTED' ? 'CLAIM_REJECTED' : null;

    if (notifType) {
      await prisma.notification.create({
        data: {
          userId: claim.employeeId,
          type: notifType as never,
          title: status === 'APPROVED' ? 'Claim Approved ✅' : 'Claim Rejected ❌',
          message: status === 'APPROVED'
            ? `Your ${claim.category} claim of ₹${claim.amount} has been approved.`
            : `Your ${claim.category} claim of ₹${claim.amount} was rejected. ${adminNotes ? `Reason: ${adminNotes}` : ''}`,
        },
      });
    }

    res.json(claim);
  } catch (error) {
    res.status(500).json({ error: 'Failed to update claim status' });
  }
});

// POST /api/claims/bulk-approve - Admin: bulk approve
router.post('/bulk-approve', requireAdmin, async (req: AuthRequest, res: Response) => {
  try {
    const { claimIds } = req.body;
    if (!Array.isArray(claimIds) || claimIds.length === 0) {
      res.status(400).json({ error: 'claimIds array required' });
      return;
    }

    if (isDemoMode()) {
      let count = 0;
      for (const claim of demoStore.claims) {
        if (claimIds.includes(claim.id) && claim.status === 'SUBMITTED') {
          claim.status = 'APPROVED';
          claim.reviewedById = req.user!.id;
          claim.reviewedAt = new Date().toISOString();
          count++;
        }
      }
      res.json({ message: `${count} claims approved` });
      return;
    }

    await prisma.claim.updateMany({
      where: { id: { in: claimIds }, status: 'SUBMITTED' },
      data: {
        status: 'APPROVED',
        reviewedById: req.user!.id,
        reviewedAt: new Date(),
      },
    });

    res.json({ message: `${claimIds.length} claims approved` });
  } catch (error) {
    res.status(500).json({ error: 'Failed to bulk approve claims' });
  }
});

// POST /api/claims/transfer-drafts - Transfer drafts to active window
router.post('/transfer-drafts', authenticate, async (req: AuthRequest, res: Response) => {
  try {
    if (isDemoMode()) {
      const activeWindow = demoStore.windows.find((w) => w.isActive);
      if (!activeWindow) {
        res.status(400).json({ error: 'No active window to transfer drafts to' });
        return;
      }
      let count = 0;
      for (const claim of demoStore.claims) {
        if (claim.employeeId === req.user!.id && claim.isDraftVault && claim.status === 'DRAFT') {
          claim.isDraftVault = false;
          claim.status = 'SUBMITTED';
          claim.windowId = activeWindow.id;
          claim.updatedAt = new Date().toISOString();
          count++;
        }
      }
      res.json({ transferred: count, windowId: activeWindow.id });
      return;
    }
    const activeWindow = await prisma.uploadWindow.findFirst({ where: { isActive: true } });
    if (!activeWindow) {
      res.status(400).json({ error: 'No active window to transfer drafts to' });
      return;
    }

    const result = await prisma.claim.updateMany({
      where: {
        employeeId: req.user!.id,
        isDraftVault: true,
        status: 'DRAFT',
      },
      data: {
        isDraftVault: false,
        status: 'SUBMITTED',
        windowId: activeWindow.id,
      },
    });

    res.json({ transferred: result.count, windowId: activeWindow.id });
  } catch (error) {
    res.status(500).json({ error: 'Failed to transfer drafts' });
  }
});

// POST /api/claims/batch - Save up to 20 claims in a single database transaction
router.post('/batch', async (req: AuthRequest, res: Response) => {
  try {
    const { mode, claims } = batchClaimsSchema.parse(req.body);
    const isDraft = mode === 'DRAFT';

    if (isDemoMode()) {
      const activeWindow = demoStore.windows.find((w) => w.isActive);
      if (!isDraft && !activeWindow) {
        res.status(400).json({ error: 'No active upload window. Save to Draft Vault instead.' });
        return;
      }

      const nowIso = new Date().toISOString();
      const created = claims.map((c, idx) => {
        const limit = demoStore.spendingLimits.find((l) => l.category === c.category);
        return {
          id: `claim-${Date.now()}-${idx}`,
          employeeId: req.user!.id,
          windowId: isDraft ? null : (activeWindow?.id || null),
          expenseDate: new Date(c.expenseDate).toISOString(),
          category: c.category,
          description: c.description,
          remarks: c.remarks,
          amount: c.amount,
          receiptUrl: c.receiptUrl,
          receiptKey: c.receiptKey,
          status: (isDraft ? 'DRAFT' : 'SUBMITTED') as 'DRAFT' | 'SUBMITTED',
          isDraftVault: isDraft,
          isFlagged: limit ? c.amount > limit.monthlyLimit : false,
          aiExtracted: c.aiExtracted ?? false,
          aiConfidence: c.aiConfidence ?? null,
          fileHash: c.fileHash ?? null,
          createdAt: nowIso,
          updatedAt: nowIso,
        };
      });

      demoStore.claims.unshift(...created);
      res.status(201).json({ count: created.length, claims: created });
      return;
    }

    const activeWindow = await prisma.uploadWindow.findFirst({ where: { isActive: true } });
    if (!isDraft && !activeWindow) {
      res.status(400).json({ error: 'No active upload window. Save to Draft Vault instead.' });
      return;
    }

    const created = await prisma.$transaction(
      claims.map((c) =>
        prisma.claim.create({
          data: {
            employeeId: req.user!.id,
            windowId: isDraft ? null : activeWindow?.id || null,
            expenseDate: new Date(c.expenseDate),
            category: c.category as never,
            description: c.description,
            remarks: c.remarks,
            amount: new Decimal(c.amount),
            receiptUrl: c.receiptUrl,
            receiptKey: c.receiptKey,
            isDraftVault: isDraft,
            status: isDraft ? 'DRAFT' : 'SUBMITTED',
            aiExtracted: c.aiExtracted ?? false,
            aiConfidence: c.aiConfidence ? (c.aiConfidence as never) : undefined,
            fileHash: c.fileHash ?? undefined,
          },
        })
      )
    );

    res.status(201).json({ count: created.length, claims: created });
  } catch (error) {
    if (error instanceof z.ZodError) {
      res.status(400).json({ error: 'Validation failed', details: error.errors });
      return;
    }
    res.status(500).json({ error: 'Failed to save batch claims' });
  }
});

export default router;
