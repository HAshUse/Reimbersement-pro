import { Router, Response } from 'express';
import { z } from 'zod';
import { Decimal } from '@prisma/client/runtime/library';
import prisma from '../lib/prisma';
import { authenticate, requireAdmin, AuthRequest } from '../middleware/auth';
import { sendPaymentEmail } from '../lib/notifications';

const router = Router();
router.use(authenticate);

const processPaymentsSchema = z.object({
  windowId: z.string().min(1),
  employeeIds: z.array(z.string().min(1)).min(1).max(200),
  paymentRef: z.string().max(100).optional(),
});

// GET /api/payments - List all payments (admin: all, employee: own)
router.get('/', async (req: AuthRequest, res: Response) => {
  try {
    const where = req.user!.role === 'EMPLOYEE' ? { employeeId: req.user!.id } : {};

    const payments = await prisma.payment.findMany({
      where,
      include: {
        employee: { select: { id: true, name: true, email: true, department: true } },
        window: { select: { id: true, label: true } },
        paidBy: { select: { id: true, name: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 200,
    });

    res.json(payments);
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch payments' });
  }
});

// GET /api/payments/summary - Admin: payment summary per employee for active window
router.get('/summary', requireAdmin, async (req: AuthRequest, res: Response) => {
  try {
    const activeWindow = await prisma.uploadWindow.findFirst({ where: { isActive: true } });

    const approvedClaims = await prisma.claim.findMany({
      where: {
        status: 'APPROVED',
        ...(activeWindow ? { windowId: activeWindow.id } : {}),
      },
      include: {
        employee: { select: { id: true, name: true, email: true, department: true } },
      },
    });

    // Group by employee
    const summary: Record<string, {
      employee: { id: string; name: string; email: string; department: string | null };
      totalAmount: number;
      breakdown: Record<string, number>;
      claimCount: number;
    }> = {};

    for (const claim of approvedClaims) {
      const empId = claim.employeeId;
      if (!summary[empId]) {
        summary[empId] = {
          employee: claim.employee,
          totalAmount: 0,
          breakdown: {},
          claimCount: 0,
        };
      }
      summary[empId].totalAmount += Number(claim.amount);
      summary[empId].breakdown[claim.category] =
        (summary[empId].breakdown[claim.category] || 0) + Number(claim.amount);
      summary[empId].claimCount++;
    }

    res.json({
      window: activeWindow,
      summary: Object.values(summary),
      grandTotal: Object.values(summary).reduce((acc, s) => acc + s.totalAmount, 0),
    });
  } catch (error) {
    res.status(500).json({ error: 'Failed to get payment summary' });
  }
});

// POST /api/payments/process - Admin: mark claims as paid and send notifications
router.post('/process', requireAdmin, async (req: AuthRequest, res: Response) => {
  try {
    const parsed = processPaymentsSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid payment payload', details: parsed.error.errors });
      return;
    }
    const { employeeIds, windowId, paymentRef } = parsed.data;
    const window = await prisma.uploadWindow.findUnique({ where: { id: windowId }, select: { id: true, label: true } });
    if (!window) {
      res.status(404).json({ error: 'Upload window not found' });
      return;
    }

    const results = [];

    for (const employeeId of employeeIds) {
      // Atomically claim APPROVED rows inside the transaction to prevent double payments
      const txResult = await prisma.$transaction(async (tx) => {
        const claims = await tx.claim.findMany({
          where: { employeeId, windowId, status: 'APPROVED' },
          include: { employee: true },
        });
        if (claims.length === 0) return null;

        const claimIds = claims.map((c) => c.id);
        const updated = await tx.claim.updateMany({
          where: { id: { in: claimIds }, status: 'APPROVED' },
          data: { status: 'PAID' },
        });
        if (updated.count !== claims.length) return null;

        const totalAmount = claims.reduce((sum, c) => sum + Number(c.amount), 0);
        const breakdown: Record<string, number> = {};
        for (const c of claims) {
          breakdown[c.category] = (breakdown[c.category] || 0) + Number(c.amount);
        }

        const created = await tx.payment.create({
          data: {
            windowId,
            employeeId,
            totalAmount: new Decimal(totalAmount),
            categoryBreakdown: breakdown,
            paidAt: new Date(),
            paidById: req.user!.id,
            paymentRef,
            notificationSent: false,
          },
        });

        await tx.notification.create({
          data: {
            userId: employeeId,
            type: 'PAYMENT_CREDITED',
            title: 'Payment Credited',
            message: `Your reimbursement of ₹${totalAmount.toLocaleString('en-IN')} has been credited. Check your account within 1-2 business days.`,
          },
        });

        return { payment: created, employee: claims[0].employee, totalAmount, breakdown };
      });

      if (!txResult) continue;
      const { payment, employee, totalAmount, breakdown } = txResult;

      // Send email notification
      try {
        await sendPaymentEmail({
          to: employee.email,
          name: employee.name,
          amount: totalAmount,
          breakdown,
          windowLabel: window.label,
        });
        await prisma.payment.update({
          where: { id: payment.id },
          data: { notificationSent: true },
        });
      } catch (emailError) {
        console.error('Email notification failed:', emailError);
      }

      results.push({ employeeId, paymentId: payment.id, totalAmount });
    }

    res.json({ processed: results.length, results });
  } catch (error) {
    console.error('Payment processing error:', error);
    res.status(500).json({ error: 'Failed to process payments' });
  }
});

export default router;
