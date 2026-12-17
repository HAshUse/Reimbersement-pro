import assert from 'assert';
import express from 'express';
import http from 'http';
import jwt from 'jsonwebtoken';
import { config } from './lib/config';
import { demoStore } from './lib/demoStore';
import authRoutes from './routes/auth';
import claimsRoutes from './routes/claims';
import limitsRoutes from './routes/limits';

process.env.DEMO_MODE = 'true';

async function runSecurityTests() {
  const app = express();
  app.use(express.json());
  app.use('/api/auth', authRoutes);
  app.use('/api/claims', claimsRoutes);
  app.use('/api/limits', limitsRoutes);

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, resolve));
  const addr = server.address() as { port: number };
  const base = `http://127.0.0.1:${addr.port}`;

  try {
    // 1. /api/auth/google must reject missing x-internal-auth
    const unauthGoogle = await fetch(`${base}/api/auth/google`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ googleId: 'demo-google-admin', email: 'admin@reimbursepro.demo', name: 'Attacker' }),
    });
    assert.strictEqual(unauthGoogle.status, 401, 'Expected 401 when x-internal-auth is missing');

    // 2. Deactivated user JWT must be rejected with 403
    const emp = demoStore.users.find((u) => u.role === 'EMPLOYEE')!;
    const empToken = jwt.sign({ id: emp.id, email: emp.email, role: emp.role, name: emp.name }, config.jwtSecret);
    emp.isActive = false;
    const deactivatedRes = await fetch(`${base}/api/claims`, {
      headers: { Authorization: `Bearer ${empToken}` },
    });
    assert.strictEqual(deactivatedRes.status, 403, 'Expected 403 for deactivated user');
    emp.isActive = true;

    // 3. Flagged claim cannot be approved without adminNotes
    const admin = demoStore.users.find((u) => u.role === 'ADMIN')!;
    const adminToken = jwt.sign({ id: admin.id, email: admin.email, role: admin.role, name: admin.name }, config.jwtSecret);
    const flaggedClaim = demoStore.claims.find((c) => c.isFlagged && c.status === 'SUBMITTED')!;
    const noNoteApprove = await fetch(`${base}/api/claims/${flaggedClaim.id}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ status: 'APPROVED' }),
    });
    assert.strictEqual(noNoteApprove.status, 400, 'Expected 400 when approving flagged claim without adminNotes');

    const withNoteApprove = await fetch(`${base}/api/claims/${flaggedClaim.id}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ status: 'APPROVED', adminNotes: 'Approved for client travel' }),
    });
    assert.strictEqual(withNoteApprove.status, 200, 'Expected 200 when approving flagged claim with adminNotes');

    // 4. Employee cannot access /api/limits (403); Admin can PUT & GET
    const empLimits = await fetch(`${base}/api/limits`, { headers: { Authorization: `Bearer ${empToken}` } });
    assert.strictEqual(empLimits.status, 403);

    const adminPutLimit = await fetch(`${base}/api/limits`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ category: 'TRAVEL', monthlyLimit: 12500 }),
    });
    assert.strictEqual(adminPutLimit.status, 200);
    const putData = (await adminPutLimit.json()) as { monthlyLimit: number };
    assert.strictEqual(putData.monthlyLimit, 12500);

    console.log('✅ Security & business-rule tests passed.');
  } finally {
    server.close();
  }
}

runSecurityTests().catch((err) => {
  console.error('❌ Security tests failed:', err);
  process.exit(1);
});
