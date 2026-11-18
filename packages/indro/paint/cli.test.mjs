import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { runPaintCli } from './cli.mjs';
import { png } from './png-fixture.test-helper.mjs';

test('doctor identifies a UI driver without claiming native headless operation', async () => {
  const lines = [];
  const driver = { name: 'fixture', request: operation => ({ schema: 'indro.paint.driver.v1', operation, executed: true }) };
  assert.equal(await runPaintCli(['doctor', '--json'], line => lines.push(line), { driver }), 0);
  assert.equal(JSON.parse(lines[0]).native_headless, false);
});

test('resize-export returns verified artifact evidence', async () => {
  const output = join(mkdtempSync(join(tmpdir(), 'indro-paint-cli-')), 'image.png'); const lines = [];
  const driver = { name: 'fixture', request(operation, args) {
    writeFileSync(output, png(args.width, args.height)); return { schema: 'indro.paint.driver.v1', operation, executed: true };
  } };
  assert.equal(await runPaintCli(['resize-export', '--width', '32', '--height', '24', '--output', output, '--json'], line => lines.push(line), { driver }), 0);
  assert.equal(JSON.parse(lines[0]).verification.valid, true);
});
