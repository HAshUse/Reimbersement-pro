import { Router, Response } from 'express';
import { z } from 'zod';
import { Decimal } from '@prisma/client/runtime/library';
import prisma from '../lib/prisma';
import { demoStore, isDemoMode } from '../lib/demoStore';
import { authenticate, requireAdmin, AuthRequest } from '../middleware/auth';

const router = Router();
router.use(authenticate, requireAdmin);

const limitSchema = z.object({
  category: z.enum(['TRAVEL', 'FOOD', 'STATIONERY', 'ELECTRONICS', 'ACCOMMODATION', 'MEDICAL', 'OTHER']),
  monthlyLimit: z.number().positive(),
});

// GET /api/limits - List current monthly spending limit per category
router.get('/', async (_req: AuthRequest, res: Response) => {
  try {
    if (isDemoMode()) {
      res.json(demoStore.spendingLimits);
      return;
    }

    const rows = await prisma.spendingLimit.findMany({ orderBy: { createdAt: 'desc' } });
    const latest = new Map<string, { category: string; monthlyLimit: number }>();
    for (const row of rows) {
      if (!latest.has(row.category)) {
        latest.set(row.category, { category: row.category, monthlyLimit: Number(row.monthlyLimit) });
      }
    }
    res.json(Array.from(latest.values()));
  } catch {
    res.status(500).json({ error: 'Failed to fetch spending limits' });
  }
});

// PUT /api/limits - Upsert monthly spending limit for a category
router.put('/', async (req: AuthRequest, res: Response) => {
  try {
    const data = limitSchema.parse(req.body);

    if (isDemoMode()) {
      const existing = demoStore.spendingLimits.find((l) => l.category === data.category);
      if (existing) {
        existing.monthlyLimit = data.monthlyLimit;
      } else {
        demoStore.spendingLimits.push({ category: data.category, monthlyLimit: data.monthlyLimit });
      }
      res.json({ category: data.category, monthlyLimit: data.monthlyLimit });
      return;
    }

    const created = await prisma.spendingLimit.create({
      data: {
        category: data.category as never,
        monthlyLimit: new Decimal(data.monthlyLimit),
        setById: req.user!.id,
      },
    });
    res.json({ category: created.category, monthlyLimit: Number(created.monthlyLimit) });
  } catch (error) {
    if (error instanceof z.ZodError) {
      res.status(400).json({ error: 'Validation failed', details: error.errors });
      return;
    }
    res.status(500).json({ error: 'Failed to update spending limit' });
  }
});

export default router;
