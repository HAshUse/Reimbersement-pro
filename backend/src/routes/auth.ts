import { Router, Response } from 'express';
import rateLimit from 'express-rate-limit';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import prisma from '../lib/prisma';
import { config, hashPassword, timingSafeEqualStr, verifyPassword } from '../lib/config';
import { AuthRequest, authenticate } from '../middleware/auth';

const router = Router();

// Precomputed dummy hash so missing/passwordless accounts take comparable scrypt time
const DUMMY_HASH_PROMISE = hashPassword('timing-dummy-value-never-matches');

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 5,
  skipSuccessfulRequests: true,
  // Key by email because web logins arrive server-to-server from NextAuth's shared IP
  // shortcut: default in-memory store resets on restart; swap to Redis/Postgres if scaling beyond one instance
  keyGenerator: (req) => {
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    return email || req.ip || 'anon';
  },
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many failed login attempts for this account. Please try again in 15 minutes.' },
});

const googleAuthSchema = z.object({
  googleId: z.string(),
  email: z.string().trim().email().transform((v) => v.toLowerCase()),
  name: z.string(),
  image: z.string().optional(),
});

const loginSchema = z.object({
  email: z.string().trim().email().transform((v) => v.toLowerCase()),
  password: z.string().min(1),
});

interface AuthUserPayload {
  id: string;
  email: string;
  name: string;
  image?: string | null;
  role: string;
  department?: string | null;
  phone?: string | null;
}

function issueAuthResponse(user: AuthUserPayload) {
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
  return {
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
  };
}

// POST /api/auth/login - Authenticate with email and password
router.post('/login', loginLimiter, async (req, res: Response) => {
  try {
    const { email, password } = loginSchema.parse(req.body);

    const user = await prisma.user.findUnique({ where: { email } });
    const hashToCheck = user?.passwordHash ?? (await DUMMY_HASH_PROMISE);
    const passwordMatches = await verifyPassword(password, hashToCheck);

    if (!user || !user.passwordHash || !passwordMatches) {
      const remaining = Number(res.getHeader('RateLimit-Remaining'));
      const attemptsLeft = Number.isFinite(remaining) ? Math.max(0, remaining) : undefined;
      res.status(401).json({
        error: 'Invalid email or password',
        ...(attemptsLeft !== undefined ? { attemptsLeft } : {}),
      });
      return;
    }

    if (!user.isActive) {
      res.status(403).json({ error: 'Account is deactivated' });
      return;
    }

    res.json(issueAuthResponse(user));
  } catch (error) {
    if (error instanceof z.ZodError) {
      res.status(400).json({ error: 'Please enter a valid email and password' });
      return;
    }
    console.error('Login error:', error);
    res.status(500).json({ error: 'Authentication failed' });
  }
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

    // Find by googleId, or link to an existing pre-created account with the same verified email
    let user = await prisma.user.findUnique({ where: { googleId } });

    if (!user) {
      const existingByEmail = await prisma.user.findUnique({ where: { email } });
      if (!existingByEmail) {
        res.status(403).json({ error: 'Account not found. Contact your administrator for access.' });
        return;
      }
      if (!existingByEmail.isActive) {
        res.status(403).json({ error: 'Account is deactivated' });
        return;
      }
      user = await prisma.user.update({
        where: { id: existingByEmail.id },
        data: {
          googleId,
          ...(image && !existingByEmail.image ? { image } : {}),
        },
      });
    } else if (!user.isActive) {
      res.status(403).json({ error: 'Account is deactivated' });
      return;
    }

    res.json(issueAuthResponse(user));
  } catch (error) {
    if (error instanceof z.ZodError) {
      res.status(400).json({ error: 'Invalid request data', details: error.errors });
      return;
    }
    console.error('Auth error:', error);
    res.status(500).json({ error: 'Authentication failed' });
  }
});

// GET /api/auth/me - Get current user
router.get('/me', authenticate, async (req: AuthRequest, res: Response) => {
  try {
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
  if (typeof refreshToken !== 'string' || !refreshToken) {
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
