import assert from 'assert';
import {
  detectReceiptMime,
  computeFileHash,
  isSafeReceiptKey,
  signReceiptHash,
  verifyReceiptHash,
  verifySignedReceiptUrl,
  createSignedReceiptUrl,
} from './lib/storage';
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

  // 2. Signed URL verification (including UTF-8 multi-byte sig and unsafe keys)
  const url = createSignedReceiptUrl('user_test.pdf', 'http://localhost:3001');
  const parsed = new URL(url);
  const key = decodeURIComponent(parsed.pathname.split('/').pop()!);
  const expires = parsed.searchParams.get('expires')!;
  const sig = parsed.searchParams.get('sig')!;
  assert.strictEqual(verifySignedReceiptUrl(key, expires, sig), true);
  assert.strictEqual(verifySignedReceiptUrl(key, expires, '0'.repeat(sig.length)), false);
  assert.strictEqual(verifySignedReceiptUrl(key, expires, 'é'.repeat(sig.length)), false);
  assert.strictEqual(isSafeReceiptKey('../secret.pdf'), false);
  assert.strictEqual(isSafeReceiptKey('user_test.html'), false);
  assert.strictEqual(verifySignedReceiptUrl('../secret.pdf', expires, sig), false);

  // 3. Tamper-proof receipt hash signing
  const hash = computeFileHash(pdfBuf);
  const hashSig = signReceiptHash('user_test.pdf', hash);
  assert.strictEqual(verifyReceiptHash('user_test.pdf', hash, hashSig), true);
  assert.strictEqual(verifyReceiptHash('user_test.pdf', computeFileHash(pngBuf), hashSig), false);
  assert.strictEqual(verifyReceiptHash('user_test.pdf', hash, 'é'.repeat(hashSig.length)), false);

  // 4. Missing vision API keys must throw instead of mocking
  delete process.env.ANTHROPIC_API_KEY;
  delete process.env.GEMINI_API_KEY;
  await assert.rejects(
    () => extractReceipt({ buffer: pdfBuf, mimeType: 'application/pdf' }),
    /GEMINI_API_KEY|ANTHROPIC_API_KEY/
  );
  assert.ok(hash !== computeFileHash(pngBuf));

  console.log('✅ Unit checks passed (magic bytes, signed URLs, UTF-8 sig safety, hash signing, missing API key error).');
}

runUnitChecks().catch((err) => {
  console.error('❌ Unit checks failed:', err);
  process.exit(1);
});
