import assert from 'node:assert/strict';
import test from 'node:test';
import { createReferencePng, decodeReferencePng } from './reference-png.mjs';

test('reference PNG decoder validates chunks, CRCs, dimensions and decoding', () => {
  const png = createReferencePng(17, 23);
  assert.deepEqual(decodeReferencePng(png), { valid: true, issues: [], width: 17, height: 23, bytes: png.length });
});

test('reference PNG decoder rejects plausible IHDR with corrupt payload', () => {
  const png = createReferencePng(17, 23);
  png[png.length - 8] ^= 1;
  const value = decodeReferencePng(png);
  assert.equal(value.valid, false);
  assert.match(value.issues.join(','), /CRC|IEND/);
  assert.equal(decodeReferencePng(png.subarray(0, 30)).valid, false);
});
