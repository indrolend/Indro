import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseTrace, compareTraces, runDifferential } from './ndra-differential.mjs';

const root = join(import.meta.dirname, 'fixtures', 'ndra-residue');
const original = readFileSync(join(root, 'original.jsonl'), 'utf8');
const migrated = readFileSync(join(root, 'migrated.jsonl'), 'utf8');

test('identical observations match', () => {
  const result = compareTraces(original, original);
  assert.equal(result.status, 'MATCHED_WITHIN_TESTED_CASES');
  assert.equal(result.records, 11);
  assert.equal(result.differing_records, 0);
});

test('known airborne residue counterexample is detected', () => {
  const result = compareTraces(original, migrated);
  assert.equal(result.status, 'COUNTEREXAMPLE');
  assert.equal(result.records, 11);
  assert.equal(result.differing_records, 2);
  assert.ok(result.differences.some(x => x.case === 'B_airborne'));
  assert.ok(result.differences.some(x =>
    x.case === 'C_grounded_to_airborne' && x.tick === 1));
});

test('reversed comparison retains counterexample identities', () => {
  const forward = compareTraces(original, migrated);
  const reverse = compareTraces(migrated, original);
  assert.deepEqual(
    forward.differences.map(x => [x.case, x.tick]),
    reverse.differences.map(x => [x.case, x.tick]),
  );
});

test('malformed JSONL is rejected', () => {
  assert.throws(() => parseTrace('{broken\n'), /Malformed JSONL/);
});

test('missing required fields are rejected', () => {
  const item = parseTrace(original)[0];
  delete item.post.velocity;
  assert.throws(() => parseTrace(JSON.stringify(item)), /Invalid trace schema/);
});

test('duplicate case/tick identities are rejected', () => {
  const item = original.trim().split(/\r?\n/)[0];
  assert.throws(() => parseTrace(item + '\n' + item), /Duplicate/);
});

test('misaligned scenarios are rejected', () => {
  const shortened = migrated.trim().split(/\r?\n/).slice(1).join('\n');
  assert.throws(() => compareTraces(original, shortened), /do not align/);
});

test('invalid tolerance is rejected', () => {
  assert.throws(() => compareTraces(original, original, -1), /Invalid tolerance/);
});

test('missing source produces an inconclusive evidence report', async () => {
  const { mkdtempSync, readFileSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const out = mkdtempSync(join(tmpdir(), 'ndra-differential-test-'));
  const result = runDifferential({
    left: join(out, 'nonexistent'),
    right: join(out, 'also-nonexistent'),
    out: join(out, 'evidence'),
  });
  assert.equal(result.status, 'INCONCLUSIVE');
  const saved = JSON.parse(readFileSync(join(result.evidence, 'differential-report.json')));
  assert.equal(saved.status, 'INCONCLUSIVE');
});
