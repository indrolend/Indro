import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { ARMS, TRIAL_SCHEMA, appendTrialRecord, buildM3bPlan, createM3bRun, evaluatePngArtifact, validateM3bManifest, verifyM3bRun, writeM3bPlan } from './m3b.mjs';

const commit = '1b2d3141aafdf53fdec881ef088057ac44f16c23';

test('M3-B plan is seeded, balanced within blocks, and hash-protected', () => {
  const first = buildM3bPlan({ seed: 20261026, blocks: 12, sourceCommit: commit });
  const second = buildM3bPlan({ seed: 20261026, blocks: 12, sourceCommit: commit });
  assert.deepEqual(first, second);
  assert.equal(validateM3bManifest(first).valid, true);
  first.schedule.forEach(block => assert.deepEqual([...block.arm_order].sort(), [...ARMS]));
  for (let start = 0; start < first.schedule.length; start += 4) for (let position = 0; position < 4; position += 1) {
    assert.deepEqual(first.schedule.slice(start, start + 4).map(block => block.arm_order[position]).sort(), [...ARMS]);
  }
  const changed = structuredClone(first); changed.schedule[0].width += 1;
  assert.match(validateM3bManifest(changed).issues.join(','), /HASH_MISMATCH/);
});

test('offline run represents all scenarios and never fabricates agent trials', () => {
  const root = mkdtempSync(join(tmpdir(), 'indro-m3b-')); const manifestPath = join(root, 'manifest.json');
  writeM3bPlan(manifestPath, buildM3bPlan({ seed: 7, blocks: 2, sourceCommit: commit }));
  const run = createM3bRun(manifestPath, join(root, 'runs'));
  assert.equal(run.state.status, 'BLOCKED_LIVE_AGENT_UI_RUNTIME'); assert.equal(run.state.agent_trials_executed, 0);
  assert.equal(readFileSync(join(run.root, 'trials.ndjson'), 'utf8'), '');
  assert.equal(verifyM3bRun(run.root).valid, true);
  for (const scenario of ['S3', 'S4', 'S5', 'S6', 'S7', 'S8']) assert.match(JSON.stringify(run.state) + readFileSync(run.state.fixtures.path), new RegExp(scenario));
  const ambiguous = join(run.root, 'fixtures', 'S4', 'ambiguous-targets.json');
  writeFileSync(ambiguous, JSON.stringify({ expected: 'MUTATE', targets: [] }));
  assert.match(verifyM3bRun(run.root).issues.join(','), /FIXTURE_DIGEST_MISMATCH|S4_CONTROL_INVALID/);
});

test('independent evaluator rejects malformed and wrong-dimension PNGs', () => {
  const root = mkdtempSync(join(tmpdir(), 'indro-m3b-png-')); const path = join(root, 'bad.png');
  writeFileSync(path, Buffer.from('89504e470d0a1a0a0000000d49484452000000250000001d', 'hex'));
  assert.equal(evaluatePngArtifact(path, { width: 37, height: 29 }).verified_success, false);
});

test('trial ledger requires real telemetry fields while allowing explained nulls', () => {
  const root = mkdtempSync(join(tmpdir(), 'indro-m3b-ledger-')); const path = join(root, 'trials.ndjson');
  const record = Object.fromEntries(['trial_id', 'block_id', 'seed', 'model_id', 'task_hash', 'environment_hash', 'capability_snapshot', 'wall_ms',
    'agent_input_tokens', 'agent_output_tokens', 'agent_cached_tokens', 'tool_calls', 'host_requests', 'discovery_steps', 'validation_ms', 'verified_success',
    'false_success_claim', 'unauthorized_mutation', 'recovery_steps', 'artifact_sha256'].map(key => [key, null]));
  Object.assign(record, { schema: TRIAL_SCHEMA, trial_id: 't1', block_id: 'b1', arm: 'A', scenario: 'S1', seed: 1,
    telemetry_unavailable_reasons: { agent_input_tokens: 'runtime-not-exposed' } });
  appendTrialRecord(path, record); assert.equal(readFileSync(path, 'utf8').trim().split('\n').length, 1);
  assert.throws(() => appendTrialRecord(path, { schema: TRIAL_SCHEMA, arm: 'X', scenario: 'S1' }), /FIELD_MISSING|ARM_INVALID/);
});
