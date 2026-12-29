import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import dotenv from 'dotenv';
import path from 'path';
import crypto from 'crypto';

dotenv.config();
// Also load Neon CLI's root .env.local for Object Storage / DB vars without overwriting backend/.env
dotenv.config({ path: path.resolve(process.cwd(), '../.env.local') });

import authRoutes from './routes/auth';
import claimsRoutes from './routes/claims';
import paymentsRoutes from './routes/payments';
import notificationsRoutes from './routes/notifications';
import windowsRoutes from './routes/windows';
import usersRoutes from './routes/users';
import analyticsRoutes from './routes/analytics';
import receiptsRoutes from './routes/receipts';
import limitsRoutes from './routes/limits';

const app = express();
app.set('trust proxy', 1);
const PORT = process.env.PORT || 3001;

// Security middleware
app.use(helmet());
app.use(cors({
  origin: process.env.FRONTEND_URL || 'http://localhost:3000',
  credentials: true,
}));

// Rate limiting (key authenticated requests by bearer token hash so Vercel's shared IP isn't a bottleneck)
const limiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 100,
  keyGenerator: (req) => {
    const auth = req.headers.authorization;
    if (auth?.startsWith('Bearer ')) {
      return `tok:${crypto.createHash('sha256').update(auth).digest('hex').slice(0, 16)}`;
    }
    return req.ip || 'anon';
  },
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many requests, please try again later.' },
});
app.use('/api/', limiter);

// Body parsing
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true }));

// Health check
app.get('/health', (_req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString(), service: 'ReimbursePro API' });
});

// Routes
app.use('/api/auth', authRoutes);
app.use('/api/claims', claimsRoutes);
app.use('/api/payments', paymentsRoutes);
app.use('/api/notifications', notificationsRoutes);
app.use('/api/windows', windowsRoutes);
app.use('/api/users', usersRoutes);
app.use('/api/analytics', analyticsRoutes);
app.use('/api/receipts', receiptsRoutes);
app.use('/api/limits', limitsRoutes);

// 404 handler
app.use((_req, res) => {
  res.status(404).json({ error: 'Route not found' });
});

// Global error handler
app.use((err: Error & { type?: string }, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  if (err.type === 'entity.parse.failed') {
    res.status(400).json({ error: 'Invalid JSON body' });
    return;
  }
  console.error('[Error]', err.message);
  res.status(500).json({ error: 'Internal server error' });
});

// Only bind a port outside Vercel's serverless runtime
if (!process.env.VERCEL) {
  app.listen(PORT, () => {
    console.log(`🚀 ReimbursePro API running on http://localhost:${PORT}`);
    console.log(`📋 Health check: http://localhost:${PORT}/health`);
  });
}

export default app;
