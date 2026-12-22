import assert from 'assert';
import { detectReceiptMime, computeFileHash, verifySignedReceiptUrl, createSignedReceiptUrl } from './lib/storage';
import { extractReceipt } from './lib/receipt-extractor';

async function runUnitChecks() {
  // 1. Magic bytes
  const pdfBuf = Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF');
  const pngBuf = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00]);
  const jpgBuf = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
  const badBuf = Buffer.from('not a real receipt');

  assert.strictEqual(detectReceiptMime(pdfBuf), 'application/pdf');
  assert.strictEqual(detectReceiptMime(pngBuf), 'image/png');
  assert.strictEqual(detectReceiptMime(jpgBuf), 'image/jpeg');
  assert.strictEqual(detectReceiptMime(badBuf), null);

  // 2. Signed URL verification
  const url = createSignedReceiptUrl('user_test.pdf', 'http://localhost:3001');
  const parsed = new URL(url);
  const key = decodeURIComponent(parsed.pathname.split('/').pop()!);
  const expires = parsed.searchParams.get('expires')!;
  const sig = parsed.searchParams.get('sig')!;
  assert.strictEqual(verifySignedReceiptUrl(key, expires, sig), true);
  assert.strictEqual(verifySignedReceiptUrl(key, expires, '0'.repeat(sig.length)), false);

  // 3. Demo extractor (no API key + DEMO_MODE=true)
  process.env.DEMO_MODE = 'true';
  delete process.env.ANTHROPIC_API_KEY;
  delete process.env.GEMINI_API_KEY;
  const ex1 = await extractReceipt({ buffer: pdfBuf, mimeType: 'application/pdf', fileName: 'uber-invoice.pdf' });
  assert.strictEqual(ex1.category, 'Travel');
  assert.ok(ex1.amount && ex1.amount > 0);
  assert.ok(ex1.confidence.date < 0.7, 'Expected at least one low-confidence field for review UI');

  const ex2 = await extractReceipt({ buffer: pngBuf, mimeType: 'image/png', fileName: 'swiggy-receipt.png' });
  assert.strictEqual(ex2.category, 'Food');
  assert.ok(computeFileHash(pdfBuf) !== computeFileHash(pngBuf));

  console.log('✅ Unit checks passed (magic bytes, signed URLs, demo extractor, SHA-256).');
}

runUnitChecks().catch((err) => {
  console.error('❌ Unit checks failed:', err);
  process.exit(1);
});
