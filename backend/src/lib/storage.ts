import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { config } from './config';

export const MAX_RECEIPT_BYTES = 10 * 1024 * 1024; // 10 MB

const UPLOAD_DIR = path.resolve(process.cwd(), 'uploads');
const SIGNED_URL_TTL_MS = 60 * 60 * 1000; // 1 hour
const SAFE_KEY_RE = /^[a-zA-Z0-9_-]+\.(jpg|png|pdf)$/;

export function isSafeReceiptKey(key: string): boolean {
  return SAFE_KEY_RE.test(key);
}

export function getReceiptBaseUrl(req: { protocol: string; get(name: string): string | undefined }): string {
  if (process.env.BACKEND_PUBLIC_URL) {
    return process.env.BACKEND_PUBLIC_URL.replace(/\/+$/, '');
  }
  return `${req.protocol}://${req.get('host')}`;
}

export type SupportedMime = 'image/jpeg' | 'image/png' | 'application/pdf';

const MIME_TO_EXT: Record<SupportedMime, string> = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'application/pdf': '.pdf',
};

interface S3Config {
  endpointUrl: string;
  region: string;
  bucket: string;
  accessKey: string;
  secretKey: string;
}

function getS3Config(): S3Config | null {
  // Prefer Neon Object Storage (AWS_* vars from `neon env pull` / root .env.local)
  if (
    process.env.AWS_ENDPOINT_URL_S3 &&
    process.env.AWS_ACCESS_KEY_ID &&
    process.env.AWS_SECRET_ACCESS_KEY
  ) {
    return {
      endpointUrl: process.env.AWS_ENDPOINT_URL_S3.replace(/\/+$/, ''),
      region: process.env.AWS_REGION || 'us-east-1',
      bucket: process.env.S3_BUCKET_NAME || 'reimbursepro-receipts',
      accessKey: process.env.AWS_ACCESS_KEY_ID,
      secretKey: process.env.AWS_SECRET_ACCESS_KEY,
    };
  }
  // Fallback to Cloudflare R2 if configured
  if (
    process.env.R2_ACCOUNT_ID &&
    process.env.R2_ACCESS_KEY_ID &&
    process.env.R2_SECRET_ACCESS_KEY &&
    process.env.R2_BUCKET_NAME
  ) {
    return {
      endpointUrl: `https://${process.env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
      region: 'auto',
      bucket: process.env.R2_BUCKET_NAME,
      accessKey: process.env.R2_ACCESS_KEY_ID,
      secretKey: process.env.R2_SECRET_ACCESS_KEY,
    };
  }
  return null;
}

export function isCloudStorageConfigured(): boolean {
  return getS3Config() !== null;
}

/**
 * Detect receipt file type from magic bytes rather than trusting filename/Content-Type.
 */
export function detectReceiptMime(buffer: Buffer): SupportedMime | null {
  if (buffer.length < 5) return null;
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return 'image/jpeg';
  }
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
  if (buffer.subarray(0, 5).toString('ascii') === '%PDF-') {
    return 'application/pdf';
  }
  return null;
}

export function computeFileHash(buffer: Buffer): string {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

function hmacReceipt(payload: string): string {
  return crypto
    .createHmac('sha256', config.receiptSigningSecret)
    .update(payload)
    .digest('hex');
}

function timingSafeHexEqual(expected: string, actual: string): boolean {
  const a = Buffer.from(expected, 'utf8');
  const b = Buffer.from(actual, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function signReceiptHash(key: string, fileHash: string): string {
  return hmacReceipt(`hash:${key}:${fileHash}`);
}

export function verifyReceiptHash(key: string, fileHash: string, sig: string): boolean {
  if (!isSafeReceiptKey(key) || !/^[a-f0-9]{64}$/.test(fileHash)) return false;
  return timingSafeHexEqual(signReceiptHash(key, fileHash), sig);
}

export function createSignedReceiptUrl(key: string, baseUrl?: string): string {
  const expires = Date.now() + SIGNED_URL_TTL_MS;
  const sig = hmacReceipt(`${key}:${expires}`);
  const origin = baseUrl || process.env.BACKEND_PUBLIC_URL || `http://localhost:${process.env.PORT || 3001}`;
  return `${origin}/api/receipts/file/${encodeURIComponent(key)}?expires=${expires}&sig=${sig}`;
}

export function verifySignedReceiptUrl(key: string, expiresStr: string, sig: string): boolean {
  if (!isSafeReceiptKey(key)) return false;
  const expires = Number(expiresStr);
  if (!Number.isFinite(expires) || Date.now() > expires) return false;
  return timingSafeHexEqual(hmacReceipt(`${key}:${expires}`), sig);
}

function sigV4SigningKey(secretKey: string, dateStamp: string, region: string): Buffer {
  const hmac = (k: Buffer | string, d: string) => crypto.createHmac('sha256', k).update(d).digest();
  return hmac(hmac(hmac(hmac(`AWS4${secretKey}`, dateStamp), region), 's3'), 'aws4_request');
}

/**
 * Generate a 1-hour AWS SigV4 path-style presigned GET URL for Neon Object Storage or R2.
 */
export function createS3PresignedGetUrl(key: string): string {
  const s3 = getS3Config();
  if (!s3) throw new Error('Cloud object storage not configured');

  const parsed = new URL(s3.endpointUrl);
  const host = parsed.host;
  const basePath = parsed.pathname.replace(/\/+$/, '');
  const now = new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, '');
  const dateStamp = amzDate.slice(0, 8);
  const scope = `${dateStamp}/${s3.region}/s3/aws4_request`;
  const canonicalUri = `${basePath}/${s3.bucket}/${encodeURIComponent(key)}`;

  const queryParams = new URLSearchParams({
    'X-Amz-Algorithm': 'AWS4-HMAC-SHA256',
    'X-Amz-Credential': `${s3.accessKey}/${scope}`,
    'X-Amz-Date': amzDate,
    'X-Amz-Expires': '3600',
    'X-Amz-SignedHeaders': 'host',
  });
  queryParams.sort();

  const canonicalRequest = `GET\n${canonicalUri}\n${queryParams.toString()}\nhost:${host}\n\nhost\nUNSIGNED-PAYLOAD`;
  const stringToSign = `AWS4-HMAC-SHA256\n${amzDate}\n${scope}\n${crypto.createHash('sha256').update(canonicalRequest).digest('hex')}`;
  const signingKey = sigV4SigningKey(s3.secretKey, dateStamp, s3.region);
  const signature = crypto.createHmac('sha256', signingKey).update(stringToSign).digest('hex');

  queryParams.set('X-Amz-Signature', signature);
  return `${parsed.protocol}//${host}${canonicalUri}?${queryParams.toString()}`;
}

async function uploadToS3(s3: S3Config, key: string, buffer: Buffer, mimeType: SupportedMime): Promise<void> {
  const parsed = new URL(s3.endpointUrl);
  const host = parsed.host;
  const basePath = parsed.pathname.replace(/\/+$/, '');
  const now = new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, '');
  const dateStamp = amzDate.slice(0, 8);
  const payloadHash = crypto.createHash('sha256').update(buffer).digest('hex');
  const canonicalUri = `${basePath}/${s3.bucket}/${encodeURIComponent(key)}`;
  const canonicalHeaders = `host:${host}\nx-amz-content-sha256:${payloadHash}\nx-amz-date:${amzDate}\n`;
  const signedHeaders = 'host;x-amz-content-sha256;x-amz-date';
  const canonicalRequest = `PUT\n${canonicalUri}\n\n${canonicalHeaders}\n${signedHeaders}\n${payloadHash}`;
  const scope = `${dateStamp}/${s3.region}/s3/aws4_request`;
  const stringToSign = `AWS4-HMAC-SHA256\n${amzDate}\n${scope}\n${crypto.createHash('sha256').update(canonicalRequest).digest('hex')}`;
  const signingKey = sigV4SigningKey(s3.secretKey, dateStamp, s3.region);
  const signature = crypto.createHmac('sha256', signingKey).update(stringToSign).digest('hex');

  const res = await fetch(`${parsed.protocol}//${host}${canonicalUri}`, {
    method: 'PUT',
    headers: {
      Host: host,
      'Content-Type': mimeType,
      'x-amz-date': amzDate,
      'x-amz-content-sha256': payloadHash,
      Authorization: `AWS4-HMAC-SHA256 Credential=${s3.accessKey}/${scope}, SignedHeaders=${signedHeaders}, Signature=${signature}`,
    },
    body: new Uint8Array(buffer),
    signal: AbortSignal.timeout(20000),
  });
  if (!res.ok) {
    throw new Error(`Object storage upload failed with status ${res.status}`);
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

  const s3 = getS3Config();
  if (s3) {
    await uploadToS3(s3, key, params.buffer, params.mimeType);
  } else {
    await fs.promises.mkdir(UPLOAD_DIR, { recursive: true });
    await fs.promises.writeFile(path.join(UPLOAD_DIR, key), params.buffer);
  }

  return {
    receiptKey: key,
    receiptUrl: createSignedReceiptUrl(key, params.baseUrl),
  };
}

export async function readLocalReceiptFile(key: string): Promise<{ buffer: Buffer; mimeType: SupportedMime } | null> {
  if (!isSafeReceiptKey(key) || path.basename(key) !== key) return null;
  const fullPath = path.join(UPLOAD_DIR, key);
  try {
    const buffer = await fs.promises.readFile(fullPath);
    const mimeType = detectReceiptMime(buffer);
    if (!mimeType) return null;
    return { buffer, mimeType };
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw err;
  }
}

export async function deleteReceiptFile(key: string): Promise<void> {
  if (!isSafeReceiptKey(key) || getS3Config()) return; // S3/R2 uses bucket lifecycle rules for cleanup
  try {
    await fs.promises.unlink(path.join(UPLOAD_DIR, key));
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== 'ENOENT') throw err;
  }
}
