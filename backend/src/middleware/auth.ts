import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { config } from '../lib/config';
import prisma from '../lib/prisma';
import { demoStore, isDemoMode } from '../lib/demoStore';

export interface AuthRequest extends Request {
  user?: {
    id: string;
    email: string;
    role: string;
    name: string;
  };
}

export const authenticate = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  const authHeader = req.headers.authorization;
  if (!authHeader?.startsWith('Bearer ')) {
    res.status(401).json({ error: 'No token provided' });
    return;
  }

  const token = authHeader.split(' ')[1];
  try {
    const decoded = jwt.verify(token, config.jwtSecret) as NonNullable<AuthRequest['user']>;

    // Refresh role and active status so deactivated or demoted users lose access immediately
    if (isDemoMode()) {
      const user = demoStore.users.find((u) => u.id === decoded.id);
      if (!user || !user.isActive) {
        res.status(403).json({ error: 'Account is deactivated' });
        return;
      }
      req.user = { id: user.id, email: user.email, role: user.role, name: user.name };
    } else {
      const user = await prisma.user.findUnique({
        where: { id: decoded.id },
        select: { id: true, email: true, role: true, name: true, isActive: true },
      });
      if (!user || !user.isActive) {
        res.status(403).json({ error: 'Account is deactivated' });
        return;
      }
      req.user = { id: user.id, email: user.email, role: user.role, name: user.name };
    }

    next();
  } catch {
    res.status(401).json({ error: 'Invalid or expired token' });
  }
};

export const requireAdmin = (req: AuthRequest, res: Response, next: NextFunction): void => {
  if (req.user?.role !== 'ADMIN') {
    res.status(403).json({ error: 'Admin access required' });
    return;
  }
  next();
};
