import { Router, Response } from 'express';
import prisma from '../lib/prisma';
import { demoStore, isDemoMode } from '../lib/demoStore';
import { authenticate, requireAdmin, AuthRequest } from '../middleware/auth';

const router = Router();
router.use(authenticate);

// GET /api/notifications - Get user's notifications
router.get('/', async (req: AuthRequest, res: Response) => {
  try {
    if (isDemoMode()) {
      const notifications = demoStore.notifications.filter((n) => n.userId === req.user!.id);
      const unreadCount = notifications.filter((n) => !n.isRead).length;
      res.json({ notifications, unreadCount });
      return;
    }
    const notifications = await prisma.notification.findMany({
      where: { userId: req.user!.id },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });

    const unreadCount = await prisma.notification.count({
      where: { userId: req.user!.id, isRead: false },
    });

    res.json({ notifications, unreadCount });
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch notifications' });
  }
});

// PATCH /api/notifications/mark-read - Mark notifications as read
router.patch('/mark-read', async (req: AuthRequest, res: Response) => {
  try {
    const { ids } = req.body;

    if (isDemoMode()) {
      demoStore.notifications.forEach((n) => {
        if (n.userId === req.user!.id && (!Array.isArray(ids) || ids.length === 0 || ids.includes(n.id))) {
          n.isRead = true;
        }
      });
      res.json({ success: true });
      return;
    }

    if (Array.isArray(ids) && ids.length > 0) {
      await prisma.notification.updateMany({
        where: { id: { in: ids }, userId: req.user!.id },
        data: { isRead: true },
      });
    } else {
      // Mark all as read
      await prisma.notification.updateMany({
        where: { userId: req.user!.id, isRead: false },
        data: { isRead: true },
      });
    }

    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: 'Failed to mark notifications as read' });
  }
});

export default router;
