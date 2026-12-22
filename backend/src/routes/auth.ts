import { Router, Response } from 'express';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import prisma from '../lib/prisma';
import { demoStore, isDemoMode } from '../lib/demoStore';
import { config, timingSafeEqualStr } from '../lib/config';
import { AuthRequest, authenticate } from '../middleware/auth';

const router = Router();

const googleAuthSchema = z.object({
  googleId: z.string(),
  email: z.string().email(),
  name: z.string(),
  image: z.string().optional(),
});

// POST /api/auth/google - Authenticate with Google OAuth (server-to-server from NextAuth only)
router.post('/google', async (req, res: Response) => {
  try {
    const internalHeader = String(req.headers['x-internal-auth'] || '');
    if (!timingSafeEqualStr(internalHeader, config.internalAuthSecret)) {
      res.status(401).json({ error: 'Unauthorized auth exchange' });
      return;
    }

    const { googleId, email, name, image } = googleAuthSchema.parse(req.body);

    // Find or create user
    let user = await prisma.user.findUnique({ where: { googleId } });

    if (!user) {
      // Check if this is the first user (make them admin for demo)
      const userCount = await prisma.user.count();
      user = await prisma.user.create({
        data: {
          googleId,
          email,
          name,
          image,
          role: userCount === 0 ? 'ADMIN' : 'EMPLOYEE',
        },
      });
    } else if (!user.isActive) {
      res.status(403).json({ error: 'Account is deactivated' });
      return;
    }

    // Generate JWT tokens
    const accessToken = jwt.sign(
      { id: user.id, email: user.email, role: user.role, name: user.name },
      config.jwtSecret,
      { expiresIn: '8h' }
    );

    const refreshToken = jwt.sign(
      { id: user.id },
      config.jwtRefreshSecret,
      { expiresIn: '7d' }
    );

    res.json({
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        image: user.image,
        role: user.role,
        department: user.department,
        phone: user.phone,
      },
      accessToken,
      refreshToken,
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      res.status(400).json({ error: 'Invalid request data', details: error.errors });
      return;
    }
    console.error('Auth error:', error);
    res.status(500).json({ error: 'Authentication failed' });
  }
});

// POST /api/auth/demo - Instant demo login (Employee or Admin) when DEMO_MODE is enabled
router.post('/demo', async (req, res: Response) => {
  if (!isDemoMode()) {
    res.status(403).json({ error: 'Demo mode is disabled' });
    return;
  }

  const role = req.body?.role === 'ADMIN' ? 'ADMIN' : 'EMPLOYEE';
  const user = demoStore.users.find((u) => u.role === role) || demoStore.users[0];

  const accessToken = jwt.sign(
    { id: user.id, email: user.email, role: user.role, name: user.name },
    config.jwtSecret,
    { expiresIn: '8h' }
  );

  const refreshToken = jwt.sign(
    { id: user.id },
    config.jwtRefreshSecret,
    { expiresIn: '7d' }
  );

  res.json({
    user: {
      id: user.id,
      email: user.email,
      name: user.name,
      image: user.image,
      role: user.role,
      department: user.department,
      phone: user.phone,
    },
    accessToken,
    refreshToken,
  });
});

// GET /api/auth/me - Get current user
router.get('/me', authenticate, async (req: AuthRequest, res: Response) => {
  try {
    if (isDemoMode()) {
      const user = demoStore.users.find((u) => u.id === req.user!.id);
      if (!user) {
        res.status(404).json({ error: 'User not found' });
        return;
      }
      res.json(user);
      return;
    }

    const user = await prisma.user.findUnique({
      where: { id: req.user!.id },
      select: {
        id: true, email: true, name: true, image: true,
        role: true, department: true, phone: true, isActive: true,
      },
    });

    if (!user) {
      res.status(404).json({ error: 'User not found' });
      return;
    }

    res.json(user);
  } catch (error) {
    res.status(500).json({ error: 'Failed to get user' });
  }
});

// POST /api/auth/refresh - Refresh access token
router.post('/refresh', async (req, res: Response) => {
  const { refreshToken } = req.body;
  if (!refreshToken) {
    res.status(400).json({ error: 'Refresh token required' });
    return;
  }

  try {
    const decoded = jwt.verify(
      refreshToken,
      config.jwtRefreshSecret
    ) as { id: string };

    const user = await prisma.user.findUnique({ where: { id: decoded.id } });
    if (!user || !user.isActive) {
      res.status(401).json({ error: 'Invalid refresh token' });
      return;
    }

    const accessToken = jwt.sign(
      { id: user.id, email: user.email, role: user.role, name: user.name },
      config.jwtSecret,
      { expiresIn: '8h' }
    );

    res.json({ accessToken });
  } catch {
    res.status(401).json({ error: 'Invalid refresh token' });
  }
});

export default router;
