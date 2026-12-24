import { Router, Response } from 'express';
import prisma from '../lib/prisma';
import { authenticate, requireAdmin, AuthRequest } from '../middleware/auth';

const router = Router();
router.use(authenticate, requireAdmin);

// GET /api/analytics/overview - Admin dashboard overview stats
router.get('/overview', async (_req, res: Response) => {
  try {
    const [totalClaims, pendingClaims, approvedClaims, totalUsers, totalPayout] = await Promise.all([
      prisma.claim.count({ where: { isDraftVault: false } }),
      prisma.claim.count({ where: { status: 'SUBMITTED' } }),
      prisma.claim.count({ where: { status: 'APPROVED' } }),
      prisma.user.count({ where: { isActive: true } }),
      prisma.claim.aggregate({ where: { status: 'PAID' }, _sum: { amount: true } }),
    ]);

    res.json({
      totalClaims,
      pendingClaims,
      approvedClaims,
      totalUsers,
      totalPayout: totalPayout._sum.amount || 0,
    });
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch analytics overview' });
  }
});

// GET /api/analytics/by-category - Spending breakdown by category
router.get('/by-category', async (_req, res: Response) => {
  try {
    const data = await prisma.claim.groupBy({
      by: ['category'],
      where: { status: { in: ['APPROVED', 'PAID'] } },
      _sum: { amount: true },
      _count: true,
    });

    res.json(data.map(d => ({
      category: d.category,
      total: d._sum.amount || 0,
      count: d._count,
    })));
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch category analytics' });
  }
});

// GET /api/analytics/monthly-trend - Monthly spend trend (last 6 months)
router.get('/monthly-trend', async (_req, res: Response) => {
  try {
    const sixMonthsAgo = new Date();
    sixMonthsAgo.setMonth(sixMonthsAgo.getMonth() - 6);

    const claims = await prisma.claim.findMany({
      where: {
        createdAt: { gte: sixMonthsAgo },
        status: { in: ['APPROVED', 'PAID'] },
      },
      select: { createdAt: true, amount: true, category: true },
    });

    // Group by month
    const monthlyData: Record<string, number> = {};
    for (const claim of claims) {
      const month = claim.createdAt.toISOString().substring(0, 7); // YYYY-MM
      monthlyData[month] = (monthlyData[month] || 0) + Number(claim.amount);
    }

    const trend = Object.entries(monthlyData)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([month, total]) => ({ month, total }));

    res.json(trend);
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch monthly trend' });
  }
});

// GET /api/analytics/top-spenders - Top 10 spenders
router.get('/top-spenders', async (_req, res: Response) => {
  try {
    const data = await prisma.claim.groupBy({
      by: ['employeeId'],
      where: { status: { in: ['APPROVED', 'PAID'] } },
      _sum: { amount: true },
      orderBy: { _sum: { amount: 'desc' } },
      take: 10,
    });

    const users = await prisma.user.findMany({
      where: { id: { in: data.map((d) => d.employeeId) } },
      select: { id: true, name: true, email: true, department: true },
    });
    const userMap = new Map(users.map((u) => [u.id, u]));
    const withUsers = data.map((d) => ({
      user: userMap.get(d.employeeId) || null,
      total: d._sum.amount || 0,
    }));

    res.json(withUsers);
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch top spenders' });
  }
});

export default router;
