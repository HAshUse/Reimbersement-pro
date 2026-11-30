import crypto from 'crypto';
import fs from 'fs';
import path from 'path';

export const MAX_RECEIPT_BYTES = 10 * 1024 * 1024; // 10 MB

const UPLOAD_DIR = path.resolve(process.cwd(), 'uploads');
const SIGNING_SECRET = process.env.JWT_SECRET || 'reimbursepro-signing-secret';
const SIGNED_URL_TTL_MS = 60 * 60 * 1000; // 1 hour

export type SupportedMime = 'image/jpeg' | 'image/png' | 'application/pdf';

const MIME_TO_EXT: Record<SupportedMime, string> = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'application/pdf': '.pdf',
};

/**
 * Detect receipt file type from magic bytes rather than trusting filename/Content-Type.
 */
export function detectReceiptMime(buffer: Buffer): SupportedMime | null {
  if (buffer.length < 5) return null;
  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return 'image/jpeg';
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return 'image/png';
  }
  // PDF: %PDF-
  if (buffer.subarray(0, 5).toString('ascii') === '%PDF-') {
    return 'application/pdf';
  }
  return null;
}

export function computeFileHash(buffer: Buffer): string {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

function signKey(key: string, expires: number): string {
  return crypto
    .createHmac('sha256', SIGNING_SECRET)
    .update(`${key}:${expires}`)
    .digest('hex');
}

export function createSignedReceiptUrl(key: string, baseUrl?: string): string {
  const expires = Date.now() + SIGNED_URL_TTL_MS;
  const sig = signKey(key, expires);
  const origin = baseUrl || process.env.BACKEND_PUBLIC_URL || `http://localhost:${process.env.PORT || 3001}`;
  return `${origin}/api/receipts/file/${encodeURIComponent(key)}?expires=${expires}&sig=${sig}`;
}

export function verifySignedReceiptUrl(key: string, expiresStr: string, sig: string): boolean {
  const expires = Number(expiresStr);
  if (!Number.isFinite(expires) || Date.now() > expires) return false;
  const expected = signKey(key, expires);
  if (expected.length !== sig.length) return false;
  return crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(sig));
}

function isR2Configured(): boolean {
  return Boolean(
    process.env.R2_ACCOUNT_ID &&
    process.env.R2_ACCESS_KEY_ID &&
    process.env.R2_SECRET_ACCESS_KEY &&
    process.env.R2_BUCKET_NAME
  );
}

// Minimal AWS SigV4 presigned/direct PUT for Cloudflare R2 without adding heavy SDK deps
async function uploadToR2(key: string, buffer: Buffer, mimeType: SupportedMime): Promise<void> {
  const accountId = process.env.R2_ACCOUNT_ID!;
  const bucket = process.env.R2_BUCKET_NAME!;
  const accessKey = process.env.R2_ACCESS_KEY_ID!;
  const secretKey = process.env.R2_SECRET_ACCESS_KEY!;

  const host = `${accountId}.r2.cloudflarestorage.com`;
  const now = new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, '');
  const dateStamp = amzDate.slice(0, 8);
  const payloadHash = crypto.createHash('sha256').update(buffer).digest('hex');
  const canonicalUri = `/${bucket}/${key}`;
  const canonicalHeaders = `host:${host}\nx-amz-content-sha256:${payloadHash}\nx-amz-date:${amzDate}\n`;
  const signedHeaders = 'host;x-amz-content-sha256;x-amz-date';
  const canonicalRequest = `PUT\n${canonicalUri}\n\n${canonicalHeaders}\n${signedHeaders}\n${payloadHash}`;
  const scope = `${dateStamp}/auto/s3/aws4_request`;
  const stringToSign = `AWS4-HMAC-SHA256\n${amzDate}\n${scope}\n${crypto.createHash('sha256').update(canonicalRequest).digest('hex')}`;

  const hmac = (k: Buffer | string, d: string) => crypto.createHmac('sha256', k).update(d).digest();
  const signingKey = hmac(hmac(hmac(hmac(`AWS4${secretKey}`, dateStamp), 'auto'), 's3'), 'aws4_request');
  const signature = crypto.createHmac('sha256', signingKey).update(stringToSign).digest('hex');

  const res = await fetch(`https://${host}${canonicalUri}`, {
    method: 'PUT',
    headers: {
      Host: host,
      'Content-Type': mimeType,
      'x-amz-date': amzDate,
      'x-amz-content-sha256': payloadHash,
      Authorization: `AWS4-HMAC-SHA256 Credential=${accessKey}/${scope}, SignedHeaders=${signedHeaders}, Signature=${signature}`,
    },
    body: new Uint8Array(buffer),
  });
  if (!res.ok) {
    throw new Error(`R2 upload failed with status ${res.status}`);
  }
}

export async function saveReceiptFile(params: {
  buffer: Buffer;
  mimeType: SupportedMime;
  userId: string;
  baseUrl?: string;
}): Promise<{ receiptKey: string; receiptUrl: string }> {
  const ext = MIME_TO_EXT[params.mimeType];
  const safeUser = params.userId.replace(/[^a-zA-Z0-9_-]/g, '');
  const key = `${safeUser}_${crypto.randomUUID()}${ext}`;

  if (isR2Configured()) {
    await uploadToR2(key, params.buffer, params.mimeType);
  } else {
    fs.mkdirSync(UPLOAD_DIR, { recursive: true });
    fs.writeFileSync(path.join(UPLOAD_DIR, key), params.buffer);
  }

  // Always return a short-lived signed URL through the API so files are never exposed directly
  return {
    receiptKey: key,
    receiptUrl: createSignedReceiptUrl(key, params.baseUrl),
  };
}

export function readLocalReceiptFile(key: string): { buffer: Buffer; mimeType: SupportedMime } | null {
  // Prevent directory traversal
  const basename = path.basename(key);
  if (basename !== key) return null;
  const fullPath = path.join(UPLOAD_DIR, basename);
  if (!fs.existsSync(fullPath)) return null;
  const buffer = fs.readFileSync(fullPath);
  const mimeType = detectReceiptMime(buffer);
  if (!mimeType) return null;
  return { buffer, mimeType };
}
