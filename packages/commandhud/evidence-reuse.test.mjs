import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { appendFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { gitSnapshot, resolveProject } from './core.mjs';
import { executeReusableVerification, validateReusableCommandEvidence } from './evidence-reuse.mjs';

function canonical(value) {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (value && typeof value === 'object') {
    return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${canonical(value[key])}`).join(',')}}`;
  }
  return JSON.stringify(value);
}

function forgedEvidenceIdentity(record, descriptor) {
  const value = canonical({
    schema: 'commandhud.reusable-command-evidence/v1',
    runId: record.id,
    descriptor,
    exitCode: record.exitCode,
    stdout: record.evidence?.stdout || null,
    stderr: record.evidence?.stderr || null,
  });
  return `sha256:${createHash('sha256').update(value).digest('hex')}`;
}

function repository() {
  const root = mkdtempSync(join(tmpdir(), 'commandhud-reuse-repo-'));
  execFileSync('git', ['init', '-q'], { cwd: root });
  execFileSync('git', ['config', 'user.email', 'commandhud@example.invalid'], { cwd: root });
  execFileSync('git', ['config', 'user.name', 'CommandHUD Test'], { cwd: root });
  execFileSync('git', ['commit', '--allow-empty', '-qm', 'fixture'], { cwd: root });
  return root;
}

async function fixture(t) {
  const root = repository();
  const store = mkdtempSync(join(tmpdir(), 'commandhud-reuse-state-'));
  t.after(() => { rmSync(root, { recursive: true, force: true }); rmSync(store, { recursive: true, force: true }); });
  const project = await resolveProject({ root, env: { ...process.env, HUD_STATE_ROOT: store } });
  const head = (await gitSnapshot(root)).head;
  const definition = {
    identity: 'repository/head', argv: ['git', 'rev-parse', '--verify', 'HEAD'],
    inputs: { profile: 'default' }, dependencies: { head },
    environment: { platform: process.platform, arch: process.arch, node: process.version },
  };
  return { project, definition };
}

test('reusable verification executes cold and independently validates before warm reuse', async (t) => {
  const { project, definition } = await fixture(t);
  const cold = await executeReusableVerification(project, definition);
  const warm = await executeReusableVerification(project, definition);
  assert.equal(cold.executed, true);
  assert.equal(cold.record.status, 'pass');
  assert.equal(cold.validation.valid, true);
  assert.equal(warm.executed, false);
  assert.equal(warm.record.id, cold.record.id);
  assert.equal(warm.validation.integrity, 'VERIFIED');
  assert.match(warm.validation.evidenceIdentity, /^sha256:[0-9a-f]{64}$/);
  assert.ok(warm.timing.validationNs > 0);
});

test('reuse rejects changed inputs, failed records, missing bytes, tampering, staleness, and mismatch', async (t) => {
  const { project, definition } = await fixture(t);
  const cold = await executeReusableVerification(project, definition);
  assert.equal(cold.validation.valid, true);

  const changed = structuredClone(definition);
  changed.inputs.profile = 'strict';
  const changedValidation = validateReusableCommandEvidence(project, cold.record, changed);
  assert.ok(changedValidation.reasons.includes('MISMATCHED_EVIDENCE'));

  const stale = structuredClone(definition);
  stale.dependencies.head = '0'.repeat(40);
  assert.ok(validateReusableCommandEvidence(project, cold.record, stale).reasons.includes('MISMATCHED_EVIDENCE'));

  const failed = structuredClone(cold.record);
  failed.status = 'fail'; failed.operation.status = 'fail'; failed.exitCode = 1;
  assert.ok(validateReusableCommandEvidence(project, failed, definition).reasons.includes('FAILED_EVIDENCE'));

  const mismatched = structuredClone(cold.record);
  mismatched.operation.reusableEvidence.descriptor.identity = 'repository/other';
  assert.ok(validateReusableCommandEvidence(project, mismatched, definition).reasons.includes('MISMATCHED_DESCRIPTOR'));

  const missing = structuredClone(cold.record);
  missing.stdoutPath = join(project.store, 'absent.log');
  assert.ok(validateReusableCommandEvidence(project, missing, definition).reasons.includes('MISSING_RAW_EVIDENCE'));

  appendFileSync(cold.record.stdoutPath, 'tamper');
  const corrupt = validateReusableCommandEvidence(project, cold.record, definition);
  assert.equal(corrupt.integrity, 'CORRUPT');
  assert.ok(corrupt.reasons.includes('TAMPERED_EVIDENCE'));
  const rerun = await executeReusableVerification(project, definition);
  assert.equal(rerun.executed, true);
  assert.ok(rerun.rejected.reasons.includes('TAMPERED_EVIDENCE'));
  assert.notEqual(rerun.record.id, cold.record.id);
});

test('domain evidence rejection forces a fresh execution', async (t) => {
  const { project, definition } = await fixture(t);
  const cold = await executeReusableVerification(project, definition, {
    validateEvidence: async () => ({ valid: true, reasons: [] }),
  });
  let checks = 0;
  const rerun = await executeReusableVerification(project, definition, {
    validateEvidence: async ({ record }) => {
      checks += 1;
      return record.id === cold.record.id
        ? { valid: false, reasons: ['CAPTURE_ARTIFACT_CORRUPT'] }
        : { valid: true, reasons: [] };
    },
  });
  assert.equal(rerun.executed, true);
  assert.equal(checks, 2);
  assert.ok(rerun.rejected.reasons.includes('CAPTURE_ARTIFACT_CORRUPT'));
  assert.equal(rerun.validation.valid, true);
});

test('a failed process cannot authorize warm reuse through partial success metadata forgery', async (t) => {
  const { project, definition } = await fixture(t);
  const counter = join(mkdtempSync(join(tmpdir(), 'commandhud-reuse-counter-')), 'executions.txt');
  t.after(() => rmSync(dirname(counter), { recursive: true, force: true }));
  definition.identity = 'fixture/failing-process';
  definition.argv = [process.execPath, '-e', [
    "const fs = require('node:fs')",
    'const path = process.argv[1]',
    "fs.appendFileSync(path, 'executed\\n')",
    "process.stdout.write('original failure output\\n')",
    'process.exit(17)',
  ].join(';'), counter];

  const failed = await executeReusableVerification(project, definition);
  assert.equal(failed.record.status, 'fail');
  assert.equal(failed.record.exitCode, 17);
  assert.equal(failed.record.processExitCode, 17);
  assert.equal(failed.record.operation.status, 'fail');
  assert.equal(readFileSync(counter, 'utf8').trim().split(/\r?\n/).length, 1);

  const runPath = join(dirname(failed.record.stdoutPath), 'run.json');
  const forged = JSON.parse(readFileSync(runPath, 'utf8'));
  forged.status = 'pass';
  forged.exitCode = 0;
  forged.operation.status = 'pass';
  forged.operation.exitCode = 0;
  forged.operation.reusableEvidence.evidenceIdentity = forgedEvidenceIdentity(
    forged,
    forged.operation.reusableEvidence.descriptor,
  );
  writeFileSync(runPath, `${JSON.stringify(forged, null, 2)}\n`);

  const retried = await executeReusableVerification(project, definition);
  assert.equal(retried.executed, true);
  assert.equal(retried.skipped, false);
  assert.ok(retried.rejected.reasons.includes('INCONSISTENT_EXECUTION_METADATA'));
  assert.equal(readFileSync(counter, 'utf8').trim().split(/\r?\n/).length, 2);
});
