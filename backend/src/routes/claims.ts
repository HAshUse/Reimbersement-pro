import { Router, Response } from 'express';
import { z } from 'zod';
import { Decimal } from '@prisma/client/runtime/library';
import prisma from '../lib/prisma';
import { authenticate, requireAdmin, AuthRequest } from '../middleware/auth';
import {
  createSignedReceiptUrl,
  deleteReceiptFile,
  getReceiptBaseUrl,
  isSafeReceiptKey,
  verifyReceiptHash,
} from '../lib/storage';

const router = Router();
router.use(authenticate);

function ownsReceiptKey(key: string | undefined, userId: string): boolean {
  if (!key) return true;
  const safeUser = userId.replace(/[^a-zA-Z0-9_-]/g, '');
  return isSafeReceiptKey(key) && key.startsWith(`${safeUser}_`);
}

function validateReceiptMetadata(
  claim: { receiptKey?: string; fileHash?: string | null; receiptHashSig?: string },
  userId: string
): { error?: string; status?: number } {
  if (!ownsReceiptKey(claim.receiptKey, userId)) {
    return { error: 'Invalid receipt key for this user', status: 403 };
  }
  if (claim.receiptKey) {
    if (!claim.fileHash || !claim.receiptHashSig || !verifyReceiptHash(claim.receiptKey, claim.fileHash, claim.receiptHashSig)) {
      return { error: 'Invalid receipt metadata', status: 400 };
    }
  }
  return {};
}

const ALLOWED_STATUS_TRANSITIONS: Record<string, string[]> = {
  SUBMITTED: ['UNDER_REVIEW', 'APPROVED', 'REJECTED'],
  UNDER_REVIEW: ['APPROVED', 'REJECTED'],
  APPROVED: ['REJECTED'],
};

const updateStatusSchema = z.object({
  status: z.enum(['APPROVED', 'REJECTED', 'UNDER_REVIEW']),
  adminNotes: z.string().max(1000).optional(),
});

const bulkApproveSchema = z.object({
  claimIds: z.array(z.string().min(1)).min(1).max(100),
});

const createClaimSchema = z.object({
  expenseDate: z.string(),
  category: z.enum(['TRAVEL', 'FOOD', 'STATIONERY', 'ELECTRONICS', 'ACCOMMODATION', 'MEDICAL', 'OTHER']),
  description: z.string().min(1).max(500),
  remarks: z.string().optional(),
  amount: z.number().positive().max(99_999_999.99),
  receiptKey: z.string().optional(),
  isDraftVault: z.boolean().optional().default(false),
  windowId: z.string().optional(),
  aiExtracted: z.boolean().optional().default(false),
  aiConfidence: z.record(z.number().min(0).max(1)).nullable().optional(),
  fileHash: z.string().nullable().optional(),
  receiptHashSig: z.string().optional(),
});

const batchClaimsSchema = z.object({
  mode: z.enum(['SUBMIT', 'DRAFT']),
  claims: z.array(createClaimSchema).min(1).max(20),
});

const listClaimsQuerySchema = z.object({
  status: z.enum(['DRAFT', 'SUBMITTED', 'UNDER_REVIEW', 'APPROVED', 'REJECTED', 'PAID']).optional(),
  category: z.enum(['TRAVEL', 'FOOD', 'STATIONERY', 'ELECTRONICS', 'ACCOMMODATION', 'MEDICAL', 'OTHER']).optional(),
  windowId: z.string().min(1).optional(),
  isDraft: z.enum(['true', 'false']).optional(),
  department: z.string().min(1).max(100).optional(),
  fromDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  toDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  page: z.coerce.number().int().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(200).optional(),
});

// GET /api/claims - List claims (employee sees own, admin sees all)
router.get('/', async (req: AuthRequest, res: Response) => {
  try {
    const parsedQuery = listClaimsQuerySchema.safeParse(req.query);
    if (!parsedQuery.success) {
      res.status(400).json({ error: 'Invalid query filters', details: parsedQuery.error.errors });
      return;
    }
    const { status, category, windowId, isDraft, department, fromDate, toDate, page, limit } = parsedQuery.data;
    const baseUrl = getReceiptBaseUrl(req);
    const withFreshReceiptUrl = <T extends { receiptKey?: string | null; receiptUrl?: string | null }>(claim: T): T =>
      claim.receiptKey ? { ...claim, receiptUrl: createSignedReceiptUrl(claim.receiptKey, baseUrl) } : claim;

    const where: Record<string, unknown> = {};

    // Employees only see their own claims
    if (req.user!.role === 'EMPLOYEE') {
      where.employeeId = req.user!.id;
    }

    if (status) where.status = status;
    if (category) where.category = category;
    if (windowId) where.windowId = windowId;
    if (isDraft !== undefined) where.isDraftVault = isDraft === 'true';
    if (department) where.employee = { department };
    if (fromDate || toDate) {
      where.expenseDate = {
        ...(fromDate && { gte: new Date(`${fromDate}T00:00:00.000Z`) }),
        ...(toDate && { lte: new Date(`${toDate}T23:59:59.999Z`) }),
      };
    }

    const include = {
      employee: { select: { id: true, name: true, email: true, department: true } },
      window: { select: { id: true, label: true, startDate: true, endDate: true } },
      reviewedBy: { select: { id: true, name: true } },
    };

    if (page !== undefined) {
      const pageSize = limit ?? 10;
      const [claims, total, deptRows] = await Promise.all([
        prisma.claim.findMany({
          where,
          include,
          orderBy: { createdAt: 'desc' },
          skip: (page - 1) * pageSize,
          take: pageSize,
        }),
        prisma.claim.count({ where }),
        req.user!.role === 'ADMIN'
          ? prisma.user.findMany({
              where: { department: { not: null } },
              select: { department: true },
              distinct: ['department'],
              orderBy: { department: 'asc' },
            })
          : Promise.resolve([]),
      ]);
      const departments = deptRows.map((d) => d.department).filter((d): d is string => Boolean(d));
      res.json({
        data: claims.map(withFreshReceiptUrl),
        pagination: {
          page,
          limit: pageSize,
          total,
          totalPages: Math.max(1, Math.ceil(total / pageSize)),
        },
        departments,
      });
      return;
    }

    const claims = await prisma.claim.findMany({
      where,
      include,
      orderBy: { createdAt: 'desc' },
      take: limit ?? 200,
    });

    res.json(claims.map(withFreshReceiptUrl));
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch claims' });
  }
});

// GET /api/claims/summary - Get employee's financial summary
router.get('/summary', async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.user!.id;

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
    const metaCheck = validateReceiptMetadata(data, req.user!.id);
    if (metaCheck.error) {
      res.status(metaCheck.status!).json({ error: metaCheck.error });
      return;
    }

    // Check if upload window is open when submitting (not for drafts)
    let activeWindowId: string | null = null;
    if (!data.isDraftVault) {
      const activeWindow = await prisma.uploadWindow.findFirst({
        where: { isActive: true, endDate: { gte: new Date() } },
        orderBy: { startDate: 'desc' },
      });
      if (!activeWindow) {
        res.status(400).json({ error: 'No active upload window. Save as draft instead.' });
        return;
      }
      activeWindowId = activeWindow.id;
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
        windowId: data.isDraftVault ? null : activeWindowId,
        expenseDate: new Date(data.expenseDate),
        category: data.category as never,
        description: data.description,
        remarks: data.remarks,
        amount: new Decimal(data.amount),
        receiptUrl: data.receiptKey ? createSignedReceiptUrl(data.receiptKey, getReceiptBaseUrl(req)) : undefined,
        receiptKey: data.receiptKey,
        isDraftVault: data.isDraftVault ?? false,
        status: data.isDraftVault ? 'DRAFT' : 'SUBMITTED',
        isFlagged,
        aiExtracted: data.aiExtracted ?? false,
        aiConfidence: data.aiConfidence ? (data.aiConfidence as never) : undefined,
        fileHash: data.receiptKey ? data.fileHash ?? undefined : undefined,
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
    const parsed = updateStatusSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid status payload', details: parsed.error.errors });
      return;
    }
    const { status, adminNotes } = parsed.data;

    const existing = await prisma.claim.findUnique({
      where: { id },
      select: { id: true, employeeId: true, category: true, amount: true, isFlagged: true, status: true },
    });
    if (!existing) {
      res.status(404).json({ error: 'Claim not found' });
      return;
    }
    if (!ALLOWED_STATUS_TRANSITIONS[existing.status]?.includes(status)) {
      res.status(400).json({ error: `Cannot transition claim from ${existing.status} to ${status}` });
      return;
    }
    if (status === 'APPROVED' && existing.isFlagged && !adminNotes?.trim()) {
      res.status(400).json({ error: 'Admin note is required before approving an over-limit flagged claim.' });
      return;
    }

    // Guard on existing.status so concurrent admin/payment actions cannot overwrite each other
    const updated = await prisma.claim.updateMany({
      where: { id, status: existing.status },
      data: {
        status,
        adminNotes,
        reviewedById: req.user!.id,
        reviewedAt: new Date(),
      },
    });
    if (updated.count === 0) {
      res.status(409).json({ error: 'Claim was modified by another request. Please refresh and try again.' });
      return;
    }

    const claim = await prisma.claim.findUnique({
      where: { id },
      include: {
        employee: { select: { id: true, name: true, email: true } },
      },
    });

    // Create notification for employee
    const notifType = status === 'APPROVED' ? 'CLAIM_APPROVED' :
                      status === 'REJECTED' ? 'CLAIM_REJECTED' : null;

    if (notifType && claim) {
      await prisma.notification.create({
        data: {
          userId: claim.employeeId,
          type: notifType as never,
          title: status === 'APPROVED' ? 'Claim Approved' : 'Claim Rejected',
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
    const parsed = bulkApproveSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'claimIds must be an array of 1 to 100 claim IDs' });
      return;
    }
    const { claimIds } = parsed.data;

    const result = await prisma.claim.updateMany({
      where: { id: { in: claimIds }, status: 'SUBMITTED', isFlagged: false },
      data: {
        status: 'APPROVED',
        reviewedById: req.user!.id,
        reviewedAt: new Date(),
      },
    });
    const skippedFlagged = await prisma.claim.count({
      where: { id: { in: claimIds }, status: 'SUBMITTED', isFlagged: true },
    });

    res.json({ message: `${result.count} claims approved`, approved: result.count, skippedFlagged });
  } catch (error) {
    res.status(500).json({ error: 'Failed to bulk approve claims' });
  }
});

// POST /api/claims/transfer-drafts - Transfer drafts to active window
router.post('/transfer-drafts', authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const activeWindow = await prisma.uploadWindow.findFirst({
      where: { isActive: true, endDate: { gte: new Date() } },
      orderBy: { startDate: 'desc' },
    });
    if (!activeWindow) {
      res.status(400).json({ error: 'No active window to transfer drafts to' });
      return;
    }

    const transferred = await prisma.$transaction(async (tx) => {
      const drafts = await tx.claim.findMany({
        where: { employeeId: req.user!.id, isDraftVault: true, status: 'DRAFT' },
        orderBy: { createdAt: 'asc' },
      });
      if (drafts.length === 0) return 0;

      const monthStart = new Date();
      monthStart.setDate(1);
      monthStart.setHours(0, 0, 0, 0);

      const [limits, monthlyByCat] = await Promise.all([
        tx.spendingLimit.findMany({ distinct: ['category'], orderBy: { createdAt: 'desc' } }),
        tx.claim.groupBy({
          by: ['category'],
          where: {
            employeeId: req.user!.id,
            createdAt: { gte: monthStart },
            status: { notIn: ['REJECTED', 'DRAFT'] },
          },
          _sum: { amount: true },
        }),
      ]);
      const limitByCategory = new Map<string, number>(
        limits.map((l) => [l.category, Number(l.monthlyLimit)])
      );
      const runningTotals = new Map<string, number>(
        monthlyByCat.map((m) => [m.category, Number(m._sum.amount || 0)])
      );

      for (const draft of drafts) {
        const cap = limitByCategory.get(draft.category);
        const nextTotal = (runningTotals.get(draft.category) || 0) + Number(draft.amount);
        runningTotals.set(draft.category, nextTotal);
        await tx.claim.update({
          where: { id: draft.id },
          data: {
            isDraftVault: false,
            status: 'SUBMITTED',
            windowId: activeWindow.id,
            isFlagged: cap !== undefined ? nextTotal > cap : false,
          },
        });
      }
      return drafts.length;
    });

    res.json({ transferred, windowId: activeWindow.id });
  } catch (error) {
    res.status(500).json({ error: 'Failed to transfer drafts' });
  }
});

// POST /api/claims/batch - Save up to 20 claims in a single database transaction
router.post('/batch', async (req: AuthRequest, res: Response) => {
  try {
    const { mode, claims } = batchClaimsSchema.parse(req.body);
    for (const c of claims) {
      const metaCheck = validateReceiptMetadata(c, req.user!.id);
      if (metaCheck.error) {
        res.status(metaCheck.status!).json({ error: metaCheck.error });
        return;
      }
    }
    const isDraft = mode === 'DRAFT';

    const activeWindow = await prisma.uploadWindow.findFirst({
      where: { isActive: true, endDate: { gte: new Date() } },
      orderBy: { startDate: 'desc' },
    });
    if (!isDraft && !activeWindow) {
      res.status(400).json({ error: 'No active upload window. Save to Draft Vault instead.' });
      return;
    }

    const monthStart = new Date();
    monthStart.setDate(1);
    monthStart.setHours(0, 0, 0, 0);

    const [limits, monthlyByCat] = await Promise.all([
      prisma.spendingLimit.findMany({ distinct: ['category'], orderBy: { createdAt: 'desc' } }),
      prisma.claim.groupBy({
        by: ['category'],
        where: {
          employeeId: req.user!.id,
          createdAt: { gte: monthStart },
          status: { notIn: ['REJECTED', 'DRAFT'] },
        },
        _sum: { amount: true },
      }),
    ]);
    const limitByCategory = new Map<string, number>();
    for (const l of limits) {
      if (!limitByCategory.has(l.category)) {
        limitByCategory.set(l.category, Number(l.monthlyLimit));
      }
    }
    const runningTotals = new Map<string, number>(
      monthlyByCat.map((m) => [m.category, Number(m._sum.amount || 0)])
    );

    const created = await prisma.$transaction(
      claims.map((c) => {
        const cap = limitByCategory.get(c.category);
        const nextTotal = (runningTotals.get(c.category) || 0) + c.amount;
        runningTotals.set(c.category, nextTotal);
        return prisma.claim.create({
          data: {
            employeeId: req.user!.id,
            windowId: isDraft ? null : activeWindow?.id || null,
            expenseDate: new Date(c.expenseDate),
            category: c.category as never,
            description: c.description,
            remarks: c.remarks,
            amount: new Decimal(c.amount),
            receiptUrl: c.receiptKey ? createSignedReceiptUrl(c.receiptKey, getReceiptBaseUrl(req)) : undefined,
            receiptKey: c.receiptKey,
            isDraftVault: isDraft,
            isFlagged: cap !== undefined ? nextTotal > cap : false,
            status: isDraft ? 'DRAFT' : 'SUBMITTED',
            aiExtracted: c.aiExtracted ?? false,
            aiConfidence: c.aiConfidence ? (c.aiConfidence as never) : undefined,
            fileHash: c.receiptKey ? c.fileHash ?? undefined : undefined,
          },
        });
      })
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

// PATCH /api/claims/:id - Employee: edit own DRAFT claim
router.patch('/:id', async (req: AuthRequest, res: Response) => {
  try {
    const patchSchema = createClaimSchema.partial();
    const data = patchSchema.parse(req.body);

    const existing = await prisma.claim.findUnique({ where: { id: req.params.id } });
    if (!existing || existing.employeeId !== req.user!.id) {
      res.status(404).json({ error: 'Draft claim not found' });
      return;
    }
    if (existing.status !== 'DRAFT') {
      res.status(400).json({ error: 'Only draft claims can be edited' });
      return;
    }

    const updated = await prisma.claim.update({
      where: { id: req.params.id },
      data: {
        ...(data.expenseDate && { expenseDate: new Date(data.expenseDate) }),
        ...(data.category && { category: data.category as never }),
        ...(data.description && { description: data.description }),
        ...(data.remarks !== undefined && { remarks: data.remarks }),
        ...(data.amount !== undefined && { amount: new Decimal(data.amount) }),
      },
    });
    res.json(updated);
  } catch (error) {
    if (error instanceof z.ZodError) {
      res.status(400).json({ error: 'Validation failed', details: error.errors });
      return;
    }
    res.status(500).json({ error: 'Failed to update draft' });
  }
});

// DELETE /api/claims/:id - Employee: delete own DRAFT claim
router.delete('/:id', async (req: AuthRequest, res: Response) => {
  try {
    const existing = await prisma.claim.findUnique({ where: { id: req.params.id } });
    if (!existing || existing.employeeId !== req.user!.id) {
      res.status(404).json({ error: 'Draft claim not found' });
      return;
    }
    if (existing.status !== 'DRAFT') {
      res.status(400).json({ error: 'Only draft claims can be deleted' });
      return;
    }
    await prisma.claim.delete({ where: { id: req.params.id } });
    if (existing.receiptKey) {
      await deleteReceiptFile(existing.receiptKey);
    }
    res.json({ deleted: true });
  } catch {
    res.status(500).json({ error: 'Failed to delete draft' });
  }
});

export default router;
