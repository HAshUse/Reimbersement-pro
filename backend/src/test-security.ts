import assert from 'assert';
import express from 'express';
import http from 'http';
import { hashPassword, timingSafeEqualStr, verifyPassword } from './lib/config';
import authRoutes from './routes/auth';
import claimsRoutes from './routes/claims';

async function runSecurityTests() {
  const app = express();
  app.use(express.json());
  app.use('/api/auth', authRoutes);
  app.use('/api/claims', claimsRoutes);
  app.use((err: Error & { type?: string }, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    if (err.type === 'entity.parse.failed') {
      res.status(400).json({ error: 'Invalid JSON body' });
      return;
    }
    res.status(500).json({ error: 'Internal server error' });
  });

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, resolve));
  const addr = server.address() as { port: number };
  const base = `http://127.0.0.1:${addr.port}`;

  try {
    // 1. /api/auth/google must reject missing x-internal-auth
    const unauthGoogle = await fetch(`${base}/api/auth/google`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ googleId: 'fake-id', email: 'admin@example.com', name: 'Attacker' }),
    });
    assert.strictEqual(unauthGoogle.status, 401, 'Expected 401 when x-internal-auth is missing');

    // 2. /api/auth/login must reject invalid payloads before touching the DB
    const badLogin = await fetch(`${base}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'not-an-email', password: '' }),
    });
    assert.strictEqual(badLogin.status, 400, 'Expected 400 for invalid login payload');

    // 3. /api/auth/demo must no longer exist
    const demoRes = await fetch(`${base}/api/auth/demo`, { method: 'POST' });
    assert.strictEqual(demoRes.status, 404, 'Expected 404 because demo mode is removed');

    // 4. Password hashing & verification
    const hashed = await hashPassword('s3cr3t-pass');
    const hashed2 = await hashPassword('s3cr3t-pass');
    assert.ok(hashed.startsWith('scrypt$'), 'Expected scrypt hash format');
    assert.notStrictEqual(hashed, hashed2, 'Expected random salt per hash');
    assert.strictEqual(await verifyPassword('s3cr3t-pass', hashed), true);
    assert.strictEqual(await verifyPassword('wrong-pass', hashed), false);
    assert.strictEqual(await verifyPassword('s3cr3t-pass', 'malformed'), false);
    assert.strictEqual(await verifyPassword('s3cr3t-pass', 'scrypt$abc$deadbeef'), false);

    // 5. Timing-safe secret comparison
    assert.strictEqual(timingSafeEqualStr('abc', 'abc'), true);
    assert.strictEqual(timingSafeEqualStr('abc', 'abd'), false);
    assert.strictEqual(timingSafeEqualStr('abc', 'abcd'), false);

    // 6. Protected claim endpoints reject unauthenticated requests
    const unauthClaim = await fetch(`${base}/api/claims`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ amount: 10 }),
    });
    assert.strictEqual(unauthClaim.status, 401, 'Expected 401 for unauthenticated claim create');

    // 7. Per-email login limiter blocks after 5 failed attempts without affecting other emails
    for (let i = 0; i < 5; i++) {
      const attempt = await fetch(`${base}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'spam@example.com', password: '' }),
      });
      assert.strictEqual(attempt.status, 400, `Expected attempt ${i + 1} to not be rate-limited yet`);
      assert.strictEqual(
        Number(attempt.headers.get('ratelimit-remaining')),
        4 - i,
        `Expected ${4 - i} attempts remaining after attempt ${i + 1}`
      );
    }
    const blockedEmail = await fetch(`${base}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'spam@example.com', password: '' }),
    });
    assert.strictEqual(blockedEmail.status, 429, 'Expected 429 after 5 failed attempts for same email');
    const otherEmail = await fetch(`${base}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'other@example.com', password: '' }),
    });
    assert.strictEqual(otherEmail.status, 400, 'Expected other email not to share the rate limit bucket');

    // 8. /api/auth/refresh rejects non-string refreshToken with 400
    const badRefresh = await fetch(`${base}/api/auth/refresh`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refreshToken: { nested: true } }),
    });
    assert.strictEqual(badRefresh.status, 400, 'Expected 400 for non-string refreshToken');

    // 9. Malformed JSON returns 400 instead of 500
    const badJson = await fetch(`${base}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{invalid-json',
    });
    assert.strictEqual(badJson.status, 400, 'Expected 400 for malformed JSON body');

    console.log('✅ DB-free security unit tests passed.');
  } finally {
    server.close();
  }
}

runSecurityTests().catch((err) => {
  console.error('❌ Security tests failed:', err);
  process.exit(1);
});
