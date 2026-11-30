import { Router, Response, Request } from 'express';
import multer from 'multer';
import rateLimit from 'express-rate-limit';
import { authenticate, AuthRequest } from '../middleware/auth';
import prisma from '../lib/prisma';
import { demoStore, isDemoMode } from '../lib/demoStore';
import {
  MAX_RECEIPT_BYTES,
  computeFileHash,
  detectReceiptMime,
  readLocalReceiptFile,
  saveReceiptFile,
  verifySignedReceiptUrl,
} from '../lib/storage';
import { extractReceipt } from '../lib/receipt-extractor';

const router = Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_RECEIPT_BYTES },
});

const extractLimiter = rateLimit({
  windowMs: 10 * 60 * 1000, // 10 minutes
  max: 30,
  keyGenerator: (req) => (req as AuthRequest).user?.id || req.ip || 'anon',
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Extraction rate limit reached (30 per 10 minutes). Please enter details manually or try later.' },
});

// GET /api/receipts/file/:key - Serve receipt only via short-lived HMAC-signed URL
router.get('/file/:key', (req: Request, res: Response) => {
  const { key } = req.params;
  const expires = String(req.query.expires || '');
  const sig = String(req.query.sig || '');

  if (!verifySignedReceiptUrl(key, expires, sig)) {
    res.status(403).json({ error: 'Invalid or expired receipt link' });
    return;
  }

  const file = readLocalReceiptFile(key);
  if (!file) {
    res.status(404).json({ error: 'Receipt file not found' });
    return;
  }

  res.setHeader('Content-Type', file.mimeType);
  res.setHeader('Content-Disposition', 'inline');
  res.setHeader('Cache-Control', 'private, max-age=300');
  res.send(file.buffer);
});

// POST /api/receipts/extract - Upload receipt, check duplicate hash, and extract fields via AI
router.post(
  '/extract',
  authenticate,
  extractLimiter,
  (req: AuthRequest, res: Response, next) => {
    upload.single('file')(req, res, (err) => {
      if (err instanceof multer.MulterError && err.code === 'LIMIT_FILE_SIZE') {
        res.status(400).json({ error: 'File exceeds the 10 MB limit.' });
        return;
      }
      if (err) {
        res.status(400).json({ error: 'Invalid file upload.' });
        return;
      }
      next();
    });
  },
  async (req: AuthRequest, res: Response) => {
    try {
      if (!req.file) {
        res.status(400).json({ error: 'No receipt file uploaded.' });
        return;
      }

      // Validate file type by magic bytes (not extension or client MIME)
      const mimeType = detectReceiptMime(req.file.buffer);
      if (!mimeType) {
        res.status(400).json({ error: 'Unsupported or corrupt file. Only valid JPG, PNG, and PDF files are accepted.' });
        return;
      }

      const fileHash = computeFileHash(req.file.buffer);
      const userId = req.user!.id;

      // Check for duplicate receipt hash for this user (claims + drafts)
      let isDuplicate = false;
      if (isDemoMode()) {
        isDuplicate = demoStore.claims.some((c) => c.employeeId === userId && c.fileHash === fileHash);
      } else {
        const existing = await prisma.claim.findFirst({
          where: { employeeId: userId, fileHash },
          select: { id: true },
        });
        isDuplicate = Boolean(existing);
      }

      const baseUrl = `${req.protocol}://${req.get('host')}`;
      const { receiptKey, receiptUrl } = await saveReceiptFile({
        buffer: req.file.buffer,
        mimeType,
        userId,
        baseUrl,
      });

      try {
        const extraction = await extractReceipt({
          buffer: req.file.buffer,
          mimeType,
          fileName: req.file.originalname,
        });
        res.json({
          extraction,
          fileHash,
          isDuplicate,
          receiptKey,
          receiptUrl,
          mimeType,
        });
      } catch {
        // Never block manual entry if extraction fails or times out
        res.json({
          extraction: null,
          extractionError: 'Could not read receipt automatically. Please enter details manually.',
          fileHash,
          isDuplicate,
          receiptKey,
          receiptUrl,
          mimeType,
        });
      }
    } catch {
      res.status(500).json({ error: 'Failed to process receipt.' });
    }
  }
);

export default router;
