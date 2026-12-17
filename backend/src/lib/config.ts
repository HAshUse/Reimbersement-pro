import crypto from 'crypto';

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
};

export function timingSafeEqualStr(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}
