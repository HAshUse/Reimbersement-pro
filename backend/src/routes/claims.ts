import { Router, Response } from 'express';
import { z } from 'zod';
import { Decimal } from '@prisma/client/runtime/library';
import prisma from '../lib/prisma';
import { demoStore, isDemoMode } from '../lib/demoStore';
import { authenticate, requireAdmin, AuthRequest } from '../middleware/auth';
import { createSignedReceiptUrl } from '../lib/storage';

const router = Router();
router.use(authenticate);

const safeReceiptUrl = z
  .string()
  .url()
  .refine((u) => {
    try {
      const p = new URL(u).protocol;
      return p === 'http:' || p === 'https:';
    } catch {
      return false;
    }
  }, 'Receipt URL must use http or https')
  .optional();

function ownsReceiptKey(key: string | undefined, userId: string): boolean {
  if (!key) return true;
  const safeUser = userId.replace(/[^a-zA-Z0-9_-]/g, '');
  return key.startsWith(`${safeUser}_`) && !key.includes('/') && !key.includes('..');
}

const ALLOWED_STATUS_TRANSITIONS: Record<string, string[]> = {
  SUBMITTED: ['UNDER_REVIEW', 'APPROVED', 'REJECTED'],
  UNDER_REVIEW: ['APPROVED', 'REJECTED'],
  APPROVED: ['PAID', 'REJECTED'],
};

const bulkApproveSchema = z.object({
  claimIds: z.array(z.string().min(1)).min(1).max(100),
});

const createClaimSchema = z.object({
  expenseDate: z.string(),
  category: z.enum(['TRAVEL', 'FOOD', 'STATIONERY', 'ELECTRONICS', 'ACCOMMODATION', 'MEDICAL', 'OTHER']),
  description: z.string().min(1).max(500),
  remarks: z.string().optional(),
  amount: z.number().positive(),
  receiptUrl: safeReceiptUrl,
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

const listClaimsQuerySchema = z.object({
  status: z.enum(['DRAFT', 'SUBMITTED', 'UNDER_REVIEW', 'APPROVED', 'REJECTED', 'PAID']).optional(),
  category: z.enum(['TRAVEL', 'FOOD', 'STATIONERY', 'ELECTRONICS', 'ACCOMMODATION', 'MEDICAL', 'OTHER']).optional(),
  windowId: z.string().min(1).optional(),
  isDraft: z.enum(['true', 'false']).optional(),
});

// GET /api/claims - List claims (employee sees own, admin sees all)
router.get('/', async (req: AuthRequest, res: Response) => {
  try {
    const parsedQuery = listClaimsQuerySchema.safeParse(req.query);
    if (!parsedQuery.success) {
      res.status(400).json({ error: 'Invalid query filters', details: parsedQuery.error.errors });
      return;
    }
    const { status, category, windowId, isDraft } = parsedQuery.data;
    const baseUrl = `${req.protocol}://${req.get('host')}`;
    const withFreshReceiptUrl = <T extends { receiptKey?: string | null; receiptUrl?: string | null }>(claim: T): T =>
      claim.receiptKey ? { ...claim, receiptUrl: createSignedReceiptUrl(claim.receiptKey, baseUrl) } : claim;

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
        .slice(0, 200)
        .map((c) => {
          const emp = demoStore.users.find((u) => u.id === c.employeeId);
          const win = demoStore.windows.find((w) => w.id === c.windowId);
          const rev = demoStore.users.find((u) => u.id === c.reviewedById);
          return withFreshReceiptUrl({
            ...c,
            employee: emp ? { id: emp.id, name: emp.name, email: emp.email, department: emp.department } : undefined,
            window: win ? { id: win.id, label: win.label, startDate: win.startDate, endDate: win.endDate } : undefined,
            reviewedBy: rev ? { id: rev.id, name: rev.name } : undefined,
          });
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
      take: 200,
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
    if (!ownsReceiptKey(data.receiptKey, req.user!.id)) {
      res.status(403).json({ error: 'Invalid receipt key for this user' });
      return;
    }

    if (isDemoMode()) {
      const now = new Date();
      const activeWindow = demoStore.windows.find((w) => w.isActive && new Date(w.endDate) >= now);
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
        windowId: data.isDraftVault ? null : (activeWindow?.id || null),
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
      if (!ALLOWED_STATUS_TRANSITIONS[claim.status]?.includes(status)) {
        res.status(400).json({ error: `Cannot transition claim from ${claim.status} to ${status}` });
        return;
      }
      if (status === 'APPROVED' && claim.isFlagged && !String(adminNotes || '').trim()) {
        res.status(400).json({ error: 'Admin note is required before approving an over-limit flagged claim.' });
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
          title: status === 'APPROVED' ? 'Claim Approved' : 'Claim Rejected',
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

    const existing = await prisma.claim.findUnique({ where: { id }, select: { isFlagged: true, status: true } });
    if (!existing) {
      res.status(404).json({ error: 'Claim not found' });
      return;
    }
    if (!ALLOWED_STATUS_TRANSITIONS[existing.status]?.includes(status)) {
      res.status(400).json({ error: `Cannot transition claim from ${existing.status} to ${status}` });
      return;
    }
    if (status === 'APPROVED' && existing.isFlagged && !String(adminNotes || '').trim()) {
      res.status(400).json({ error: 'Admin note is required before approving an over-limit flagged claim.' });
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
    const parsed = bulkApproveSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'claimIds must be an array of 1 to 100 claim IDs' });
      return;
    }
    const { claimIds } = parsed.data;

    if (isDemoMode()) {
      let count = 0;
      let skippedFlagged = 0;
      for (const claim of demoStore.claims) {
        if (claimIds.includes(claim.id) && claim.status === 'SUBMITTED') {
          if (claim.isFlagged) {
            skippedFlagged++;
            continue;
          }
          claim.status = 'APPROVED';
          claim.reviewedById = req.user!.id;
          claim.reviewedAt = new Date().toISOString();
          count++;
        }
      }
      res.json({ message: `${count} claims approved`, approved: count, skippedFlagged });
      return;
    }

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
    if (isDemoMode()) {
      const now = new Date();
      const activeWindow = demoStore.windows.find((w) => w.isActive && new Date(w.endDate) >= now);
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
    const activeWindow = await prisma.uploadWindow.findFirst({
      where: { isActive: true, endDate: { gte: new Date() } },
      orderBy: { startDate: 'desc' },
    });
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
    if (claims.some((c) => !ownsReceiptKey(c.receiptKey, req.user!.id))) {
      res.status(403).json({ error: 'Invalid receipt key for this user' });
      return;
    }
    const isDraft = mode === 'DRAFT';

    if (isDemoMode()) {
      const now = new Date();
      const activeWindow = demoStore.windows.find((w) => w.isActive && new Date(w.endDate) >= now);
      if (!isDraft && !activeWindow) {
        res.status(400).json({ error: 'No active upload window. Save to Draft Vault instead.' });
        return;
      }

      const monthStart = new Date();
      monthStart.setDate(1);
      monthStart.setHours(0, 0, 0, 0);
      const runningTotals = new Map<string, number>();
      for (const existing of demoStore.claims) {
        if (
          existing.employeeId === req.user!.id &&
          new Date(existing.createdAt) >= monthStart &&
          !['REJECTED', 'DRAFT'].includes(existing.status)
        ) {
          runningTotals.set(existing.category, (runningTotals.get(existing.category) || 0) + existing.amount);
        }
      }

      const nowIso = new Date().toISOString();
      const created = claims.map((c, idx) => {
        const limit = demoStore.spendingLimits.find((l) => l.category === c.category);
        const nextTotal = (runningTotals.get(c.category) || 0) + c.amount;
        runningTotals.set(c.category, nextTotal);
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
          isFlagged: limit ? nextTotal > limit.monthlyLimit : false,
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
      prisma.spendingLimit.findMany({ orderBy: { createdAt: 'desc' } }),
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
            receiptUrl: c.receiptUrl,
            receiptKey: c.receiptKey,
            isDraftVault: isDraft,
            isFlagged: cap !== undefined ? nextTotal > cap : false,
            status: isDraft ? 'DRAFT' : 'SUBMITTED',
            aiExtracted: c.aiExtracted ?? false,
            aiConfidence: c.aiConfidence ? (c.aiConfidence as never) : undefined,
            fileHash: c.fileHash ?? undefined,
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

    if (isDemoMode()) {
      const claim = demoStore.claims.find((c) => c.id === req.params.id && c.employeeId === req.user!.id);
      if (!claim) {
        res.status(404).json({ error: 'Draft claim not found' });
        return;
      }
      if (claim.status !== 'DRAFT') {
        res.status(400).json({ error: 'Only draft claims can be edited' });
        return;
      }
      if (data.expenseDate) claim.expenseDate = new Date(data.expenseDate).toISOString();
      if (data.category) claim.category = data.category;
      if (data.description) claim.description = data.description;
      if (data.remarks !== undefined) claim.remarks = data.remarks;
      if (data.amount !== undefined) claim.amount = data.amount;
      claim.updatedAt = new Date().toISOString();
      res.json(claim);
      return;
    }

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
    if (isDemoMode()) {
      const idx = demoStore.claims.findIndex((c) => c.id === req.params.id && c.employeeId === req.user!.id);
      if (idx === -1) {
        res.status(404).json({ error: 'Draft claim not found' });
        return;
      }
      if (demoStore.claims[idx].status !== 'DRAFT') {
        res.status(400).json({ error: 'Only draft claims can be deleted' });
        return;
      }
      demoStore.claims.splice(idx, 1);
      res.json({ deleted: true });
      return;
    }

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
    res.json({ deleted: true });
  } catch {
    res.status(500).json({ error: 'Failed to delete draft' });
  }
});

export default router;
