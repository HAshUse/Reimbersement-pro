import { Router, Response, Request } from 'express';
import multer from 'multer';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { authenticate, AuthRequest } from '../middleware/auth';
import prisma from '../lib/prisma';
import {
  MAX_RECEIPT_BYTES,
  computeFileHash,
  createS3PresignedGetUrl,
  detectReceiptMime,
  getReceiptBaseUrl,
  isCloudStorageConfigured,
  readLocalReceiptFile,
  saveReceiptFile,
  signReceiptHash,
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

const driveSchema = z.object({
  url: z.string().url(),
});

function extractDriveFileId(rawUrl: string): string | null {
  try {
    const parsed = new URL(rawUrl);
    if (!['drive.google.com', 'docs.google.com'].includes(parsed.hostname)) return null;
    const pathMatch = parsed.pathname.match(/\/d\/([a-zA-Z0-9_-]{10,100})/);
    const id = pathMatch?.[1] || parsed.searchParams.get('id');
    return id && /^[a-zA-Z0-9_-]{10,100}$/.test(id) ? id : null;
  } catch {
    return null;
  }
}

async function processReceiptBuffer(params: {
  req: AuthRequest;
  res: Response;
  buffer: Buffer;
  invalidTypeMessage?: string;
}): Promise<void> {
  const { req, res, buffer, invalidTypeMessage } = params;

  const mimeType = detectReceiptMime(buffer);
  if (!mimeType) {
    res.status(400).json({
      error: invalidTypeMessage || 'Unsupported or corrupt file. Only valid JPG, PNG, and PDF files are accepted.',
    });
    return;
  }

  const fileHash = computeFileHash(buffer);
  const userId = req.user!.id;

  // Check duplicates across all non-rejected claims without leaking who uploaded the original
  const existing = await prisma.claim.findFirst({
    where: { fileHash, status: { not: 'REJECTED' } },
    select: { id: true },
  });
  const isDuplicate = Boolean(existing);

  // shortcut: abandoned pre-submit uploads stay in storage until deleted by S3/R2 24h lifecycle rule
  const baseUrl = getReceiptBaseUrl(req);
  const { receiptKey, receiptUrl } = await saveReceiptFile({
    buffer,
    mimeType,
    userId,
    baseUrl,
  });
  const receiptHashSig = signReceiptHash(receiptKey, fileHash);

  try {
    const extraction = await extractReceipt({ buffer, mimeType });
    res.json({ extraction, fileHash, receiptHashSig, isDuplicate, receiptKey, receiptUrl, mimeType });
  } catch {
    res.json({
      extraction: null,
      extractionError: 'Could not read receipt automatically. Please enter details manually.',
      fileHash,
      receiptHashSig,
      isDuplicate,
      receiptKey,
      receiptUrl,
      mimeType,
    });
  }
}

// GET /api/receipts/file/:key - Serve receipt only via short-lived HMAC-signed URL
router.get('/file/:key', async (req: Request, res: Response) => {
  const { key } = req.params;
  const expires = String(req.query.expires || '');
  const sig = String(req.query.sig || '');

  if (!verifySignedReceiptUrl(key, expires, sig)) {
    res.status(403).json({ error: 'Invalid or expired receipt link' });
    return;
  }

  if (isCloudStorageConfigured()) {
    res.redirect(302, createS3PresignedGetUrl(key));
    return;
  }

  const file = await readLocalReceiptFile(key);
  if (!file) {
    res.status(404).json({ error: 'Receipt file not found' });
    return;
  }

  const frontendOrigin = (process.env.FRONTEND_URL || 'http://localhost:3000').replace(/\/+$/, '');
  const frameAncestors =
    process.env.NODE_ENV === 'production'
      ? frontendOrigin
      : `${frontendOrigin} http://localhost:3000 http://127.0.0.1:3000`;
  const disposition = req.query.download === '1' ? 'attachment' : 'inline';
  res.removeHeader('X-Frame-Options');
  // Allow the frontend origin to render receipt images and PDFs served from the API origin
  res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
  // Omit `sandbox` for inline PDFs so Chromium's built-in PDF viewer can render them
  const csp =
    file.mimeType === 'application/pdf' && disposition === 'inline'
      ? `default-src 'none'; frame-ancestors ${frameAncestors}`
      : `default-src 'none'; sandbox; frame-ancestors ${frameAncestors}`;
  res.setHeader('Content-Security-Policy', csp);
  res.setHeader('Content-Type', file.mimeType);
  res.setHeader('Content-Disposition', disposition);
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
      await processReceiptBuffer({
        req,
        res,
        buffer: req.file.buffer,
      });
    } catch {
      res.status(500).json({ error: 'Failed to process receipt.' });
    }
  }
);

// POST /api/receipts/extract-drive - Download a shared Google Drive receipt and run extraction
router.post('/extract-drive', authenticate, extractLimiter, async (req: AuthRequest, res: Response) => {
  try {
    const { url } = driveSchema.parse(req.body);
    const fileId = extractDriveFileId(url);
    if (!fileId) {
      res.status(400).json({ error: 'Please paste a valid Google Drive file link.' });
      return;
    }

    const downloadUrl = `https://drive.google.com/uc?export=download&id=${encodeURIComponent(fileId)}`;
    const driveRes = await fetch(downloadUrl, { signal: AbortSignal.timeout(15000) });
    if (!driveRes.ok) {
      res.status(400).json({ error: 'Could not download from Google Drive. Make sure the file is shared as "Anyone with the link".' });
      return;
    }

    const contentLength = Number(driveRes.headers.get('content-length') || '0');
    if (contentLength > MAX_RECEIPT_BYTES) {
      res.status(400).json({ error: 'Drive file exceeds the 10 MB limit.' });
      return;
    }

    // Stream with a hard byte cap so chunked/oversized responses cannot OOM the server
    const chunks: Uint8Array[] = [];
    let totalBytes = 0;
    const reader = driveRes.body?.getReader();
    if (!reader) {
      res.status(400).json({ error: 'Empty response from Google Drive.' });
      return;
    }
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      totalBytes += value.byteLength;
      if (totalBytes > MAX_RECEIPT_BYTES) {
        await reader.cancel();
        res.status(400).json({ error: 'Drive file exceeds the 10 MB limit.' });
        return;
      }
      chunks.push(value);
    }
    const buffer = Buffer.concat(chunks);

    await processReceiptBuffer({
      req,
      res,
      buffer,
      invalidTypeMessage: 'Could not read a valid JPG, PNG, or PDF from that Drive link. Ensure sharing is set to "Anyone with the link".',
    });
  } catch (err) {
    if (err instanceof z.ZodError) {
      res.status(400).json({ error: 'Please paste a valid URL.' });
      return;
    }
    res.status(500).json({ error: 'Failed to import receipt from Google Drive.' });
  }
});

export default router;
