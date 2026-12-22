import assert from 'assert';
import express from 'express';
import http from 'http';
import jwt from 'jsonwebtoken';
import { config } from './lib/config';
import { demoStore, isDemoMode } from './lib/demoStore';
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

    // 5. Missing DATABASE_URL must NOT enable demo mode when DEMO_MODE is unset
    const savedDemo = process.env.DEMO_MODE;
    const savedDb = process.env.DATABASE_URL;
    delete process.env.DEMO_MODE;
    delete process.env.DATABASE_URL;
    assert.strictEqual(isDemoMode(), false, 'Expected isDemoMode() to be false without DEMO_MODE=true');
    process.env.DEMO_MODE = savedDemo;
    if (savedDb !== undefined) process.env.DATABASE_URL = savedDb;

    // 6. Reject javascript: receiptUrl and foreign receiptKey
    const xssClaim = await fetch(`${base}/api/claims`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${empToken}` },
      body: JSON.stringify({
        expenseDate: new Date().toISOString(),
        category: 'FOOD',
        description: 'Bad URL test',
        amount: 100,
        receiptUrl: 'javascript:alert(1)',
        isDraftVault: true,
      }),
    });
    assert.strictEqual(xssClaim.status, 400, 'Expected 400 for javascript: receiptUrl');

    const foreignKeyClaim = await fetch(`${base}/api/claims`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${empToken}` },
      body: JSON.stringify({
        expenseDate: new Date().toISOString(),
        category: 'FOOD',
        description: 'Foreign key test',
        amount: 100,
        receiptKey: 'user-emp-2_fake.pdf',
        isDraftVault: true,
      }),
    });
    assert.strictEqual(foreignKeyClaim.status, 403, 'Expected 403 for foreign receiptKey');

    // 7. Block DRAFT -> APPROVED transition
    const draftClaim = demoStore.claims.find((c) => c.status === 'DRAFT')!;
    const draftApprove = await fetch(`${base}/api/claims/${draftClaim.id}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ status: 'APPROVED' }),
    });
    assert.strictEqual(draftApprove.status, 400, 'Expected 400 when approving a DRAFT claim');

    // 8. Validate bulk-approve rejects non-string IDs
    const badBulk = await fetch(`${base}/api/claims/bulk-approve`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ claimIds: [123] }),
    });
    assert.strictEqual(badBulk.status, 400, 'Expected 400 for invalid bulk-approve IDs');

    // 9. Batch split across FOOD limit (5000) flags the claim that pushes over the cap
    const batchRes = await fetch(`${base}/api/claims/batch`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${empToken}` },
      body: JSON.stringify({
        mode: 'DRAFT',
        claims: [
          { expenseDate: new Date().toISOString(), category: 'FOOD', description: 'Split 1', amount: 3000 },
          { expenseDate: new Date().toISOString(), category: 'FOOD', description: 'Split 2', amount: 3000 },
        ],
      }),
    });
    assert.strictEqual(batchRes.status, 201);
    const batchData = (await batchRes.json()) as { claims: Array<{ isFlagged: boolean }> };
    assert.strictEqual(batchData.claims[1].isFlagged, true, 'Expected second split claim to be flagged over monthly limit');

    // 10. Reject invalid query filter on GET /api/claims with 400 (instead of 500)
    const badFilter = await fetch(`${base}/api/claims?status=NOT_A_STATUS`, {
      headers: { Authorization: `Bearer ${empToken}` },
    });
    assert.strictEqual(badFilter.status, 400, 'Expected 400 for invalid claim status filter');

    // 11. Re-sign stale receiptUrl from receiptKey on GET /api/claims
    const staleClaim = demoStore.claims.find((c) => c.employeeId === emp.id)!;
    staleClaim.receiptKey = `${emp.id}_sample.pdf`;
    staleClaim.receiptUrl = 'http://localhost:3001/api/receipts/file/expired?expires=1&sig=bad';
    const listRes = await fetch(`${base}/api/claims`, {
      headers: { Authorization: `Bearer ${empToken}` },
    });
    assert.strictEqual(listRes.status, 200);
    const listData = (await listRes.json()) as Array<{ id: string; receiptUrl?: string }>;
    const refreshed = listData.find((c) => c.id === staleClaim.id);
    assert.ok(
      refreshed?.receiptUrl &&
        refreshed.receiptUrl.includes('/api/receipts/file/') &&
        !refreshed.receiptUrl.includes('sig=bad'),
      'Expected receiptUrl to be re-signed'
    );

    console.log('✅ Security & business-rule tests passed.');
  } finally {
    server.close();
  }
}

runSecurityTests().catch((err) => {
  console.error('❌ Security tests failed:', err);
  process.exit(1);
});
