import crypto from 'crypto';
import { promisify } from 'util';

const scrypt = promisify(crypto.scrypt);
const SCRYPT_KEY_LEN = 64;
let warnedReceiptSecret = false;

function requireSecret(name: string, devFallback: string): string {
  const val = process.env[name];
  if (val && val.length > 0) return val;
  if (process.env.NODE_ENV === 'production') {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return devFallback;
}

export const config = {
  get jwtSecret(): string {
    return requireSecret('JWT_SECRET', 'reimbursepro-dev-jwt-secret');
  },
  get jwtRefreshSecret(): string {
    return requireSecret('JWT_REFRESH_SECRET', 'reimbursepro-dev-refresh-secret');
  },
  get internalAuthSecret(): string {
    return requireSecret('INTERNAL_AUTH_SECRET', 'reimbursepro-dev-internal-secret');
  },
  get receiptSigningSecret(): string {
    const val = process.env.RECEIPT_SIGNING_SECRET;
    if (val && val.length > 0) return val;
    if (process.env.NODE_ENV === 'production') {
      // shortcut: temporary fallback to JWT_SECRET until RECEIPT_SIGNING_SECRET is set on Render
      if (!warnedReceiptSecret) {
        warnedReceiptSecret = true;
        console.warn('[Config] RECEIPT_SIGNING_SECRET is not set; falling back to JWT_SECRET');
      }
      return this.jwtSecret;
    }
    return 'reimbursepro-dev-receipt-secret';
  },
};

export function timingSafeEqualStr(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export async function hashPassword(password: string): Promise<string> {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = (await scrypt(password, salt, SCRYPT_KEY_LEN)) as Buffer;
  return `scrypt$${salt}$${derived.toString('hex')}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [algo, salt, hashHex] = stored.split('$');
  if (algo !== 'scrypt' || !salt || !hashHex) return false;
  const expected = Buffer.from(hashHex, 'hex');
  if (expected.length !== SCRYPT_KEY_LEN) return false;
  const derived = (await scrypt(password, salt, SCRYPT_KEY_LEN)) as Buffer;
  return crypto.timingSafeEqual(derived, expected);
}
