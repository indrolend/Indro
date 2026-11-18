import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { resizeExport } from './adapter.mjs';
import { png } from './png-fixture.test-helper.mjs';

test('resize-export requires driver execution plus verified PNG postcondition', () => {
  const output = join(mkdtempSync(join(tmpdir(), 'indro-paint-driver-')), 'image.png');
  const driver = { name: 'fixture', request(operation, args) {
    assert.equal(operation, 'resize-export'); assert.equal(args.overwrite, false);
    writeFileSync(output, png(args.width, args.height));
    return { schema: 'indro.paint.driver.v1', operation, executed: true };
  } };
  const result = resizeExport({ width: 320, height: 240, output, driver });
  assert.equal(result.valid, true); assert.equal(result.verification.artifact.width, 320);
});

test('driver claim cannot pass without a matching artifact', () => {
  const output = join(mkdtempSync(join(tmpdir(), 'indro-paint-driver-')), 'image.png');
  const driver = { name: 'fixture', request(operation) {
    writeFileSync(output, png(1, 1)); return { schema: 'indro.paint.driver.v1', operation, executed: true };
  } };
  assert.equal(resizeExport({ width: 320, height: 240, output, driver }).valid, false);
});
