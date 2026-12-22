import { Router, Response } from 'express';
import { Decimal } from '@prisma/client/runtime/library';
import prisma from '../lib/prisma';
import { demoStore, isDemoMode } from '../lib/demoStore';
import { authenticate, requireAdmin, AuthRequest } from '../middleware/auth';
import { sendPaymentEmail } from '../lib/notifications';

const router = Router();
router.use(authenticate);

// GET /api/payments - List all payments (admin: all, employee: own)
router.get('/', async (req: AuthRequest, res: Response) => {
  try {
    if (isDemoMode()) {
      const list = req.user!.role === 'EMPLOYEE'
        ? demoStore.payments.filter((p) => p.employeeId === req.user!.id)
        : demoStore.payments;
      res.json(list);
      return;
    }
    const where = req.user!.role === 'EMPLOYEE' ? { employeeId: req.user!.id } : {};

    const payments = await prisma.payment.findMany({
      where,
      include: {
        employee: { select: { id: true, name: true, email: true, department: true } },
        window: { select: { id: true, label: true } },
        paidBy: { select: { id: true, name: true } },
      },
      orderBy: { createdAt: 'desc' },
    });

    res.json(payments);
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch payments' });
  }
});

// GET /api/payments/summary - Admin: payment summary per employee for active window
router.get('/summary', requireAdmin, async (req: AuthRequest, res: Response) => {
  try {
    if (isDemoMode()) {
      const activeWindow = demoStore.windows.find((w) => w.isActive) || null;
      const approved = demoStore.claims.filter(
        (c) => c.status === 'APPROVED' && (!activeWindow || c.windowId === activeWindow.id)
      );
      const summary: Record<string, { employee: any; totalAmount: number; breakdown: Record<string, number>; claimCount: number }> = {};
      for (const claim of approved) {
        const emp = demoStore.users.find((u) => u.id === claim.employeeId);
        if (!emp) continue;
        if (!summary[emp.id]) {
          summary[emp.id] = {
            employee: { id: emp.id, name: emp.name, email: emp.email, department: emp.department || null },
            totalAmount: 0,
            breakdown: {},
            claimCount: 0,
          };
        }
        summary[emp.id].totalAmount += claim.amount;
        summary[emp.id].breakdown[claim.category] = (summary[emp.id].breakdown[claim.category] || 0) + claim.amount;
        summary[emp.id].claimCount++;
      }
      const list = Object.values(summary);
      res.json({
        window: activeWindow,
        summary: list,
        grandTotal: list.reduce((acc, s) => acc + s.totalAmount, 0),
      });
      return;
    }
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
    const { employeeIds, windowId, paymentRef } = req.body;

    if (!windowId || !Array.isArray(employeeIds) || employeeIds.length === 0) {
      res.status(400).json({ error: 'windowId and employeeIds required' });
      return;
    }

    if (isDemoMode()) {
      const results = [];
      for (const employeeId of employeeIds) {
        const claims = demoStore.claims.filter(
          (c) => c.employeeId === employeeId && c.windowId === windowId && c.status === 'APPROVED'
        );
        if (claims.length === 0) continue;
        const totalAmount = claims.reduce((sum, c) => sum + c.amount, 0);
        const breakdown: Record<string, number> = {};
        for (const c of claims) {
          breakdown[c.category] = (breakdown[c.category] || 0) + c.amount;
          c.status = 'PAID';
          c.updatedAt = new Date().toISOString();
        }
        const payment = {
          id: `pay-${Date.now()}-${employeeId}`,
          windowId,
          employeeId,
          totalAmount,
          categoryBreakdown: breakdown,
          paidAt: new Date().toISOString(),
          paidById: req.user!.id,
          paymentRef: paymentRef || `DEMO-${Date.now()}`,
          notificationSent: true,
          createdAt: new Date().toISOString(),
        };
        demoStore.payments.unshift(payment);
        demoStore.notifications.unshift({
          id: `notif-${Date.now()}`,
          userId: employeeId,
          type: 'PAYMENT_CREDITED',
          title: '💸 Payment Credited!',
          message: `Your reimbursement of ₹${totalAmount.toLocaleString('en-IN')} has been credited.`,
          isRead: false,
          createdAt: new Date().toISOString(),
        });
        results.push({ employeeId, paymentId: payment.id, totalAmount });
      }
      res.json({ processed: results.length, results });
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
        const window = await prisma.uploadWindow.findUnique({ where: { id: windowId } });
        await sendPaymentEmail({
          to: employee.email,
          name: employee.name,
          amount: totalAmount,
          breakdown,
          windowLabel: window?.label || 'Current Period',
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
