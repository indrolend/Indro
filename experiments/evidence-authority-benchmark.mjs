import { createHash } from 'node:crypto';
import { execFileSync, spawnSync } from 'node:child_process';
import { appendFileSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { resolveProject } from '../packages/commandhud/core.mjs';
import { executeReusableVerification } from '../packages/commandhud/evidence-reuse.mjs';

function canonical(value) {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (value && typeof value === 'object') {
    return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${canonical(value[key])}`).join(',')}}`;
  }
  return JSON.stringify(value);
}

function evidenceIdentity(record, descriptor) {
  const value = canonical({
    schema: 'commandhud.reusable-command-evidence/v1', runId: record.id, descriptor,
    exitCode: record.exitCode, stdout: record.evidence?.stdout || null, stderr: record.evidence?.stderr || null,
  });
  return `sha256:${createHash('sha256').update(value).digest('hex')}`;
}

function directoryBytes(path) {
  let bytes = 0;
  for (const entry of readdirSync(path, { withFileTypes: true })) {
    const target = join(path, entry.name);
    bytes += entry.isDirectory() ? directoryBytes(target) : statSync(target).size;
  }
  return bytes;
}

function count(path) {
  return readFileSync(path, 'utf8').trim().split(/\r?\n/).filter(Boolean).length;
}

async function timed(operation) {
  const started = process.hrtime.bigint();
  const result = await operation();
  return { result, wallMs: Number(process.hrtime.bigint() - started) / 1e6 };
}

const root = mkdtempSync(join(tmpdir(), 'indro-authority-benchmark-'));
const store = mkdtempSync(join(tmpdir(), 'indro-authority-store-'));
const counters = mkdtempSync(join(tmpdir(), 'indro-authority-counters-'));
try {
  execFileSync('git', ['init', '-q'], { cwd: root });
  execFileSync('git', ['config', 'user.email', 'benchmark@example.invalid'], { cwd: root });
  execFileSync('git', ['config', 'user.name', 'INDRO Benchmark'], { cwd: root });
  execFileSync('git', ['commit', '--allow-empty', '-qm', 'fixture'], { cwd: root });
  const project = await resolveProject({ root, env: { ...process.env, HUD_STATE_ROOT: store } });
  const directCounter = join(counters, 'direct.txt');
  const indroCounter = join(counters, 'indro.txt');
  const workload = (counter, exitCode = 0) => [process.execPath, '-e', [
    "const fs = require('node:fs')", 'const path = process.argv[1]', "fs.appendFileSync(path, 'executed\\n')",
    'Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 250)',
    "process.stdout.write('behavior verified\\n')", `process.exit(${exitCode})`,
  ].join(';'), counter];

  const direct = [];
  for (let index = 0; index < 2; index += 1) {
    const started = process.hrtime.bigint();
    const run = spawnSync(workload(directCounter)[0], workload(directCounter).slice(1), { cwd: root });
    direct.push({ wallMs: Number(process.hrtime.bigint() - started) / 1e6, exitCode: run.status });
  }

  const definition = {
    identity: 'benchmark/behavior', argv: workload(indroCounter), inputs: { contract: 'behavior-v1' },
    dependencies: { revision: 'one' }, environment: { platform: process.platform, node: process.version },
  };
  const cold = await timed(() => executeReusableVerification(project, definition));
  const warm = await timed(() => executeReusableVerification(project, definition));
  const changed = structuredClone(definition);
  changed.dependencies.revision = 'two';
  const invalidated = await timed(() => executeReusableVerification(project, changed));
  writeFileSync(join(root, 'outside-declared-dependencies.txt'), 'irrelevant');
  const irrelevant = await timed(() => executeReusableVerification(project, changed));
  appendFileSync(invalidated.result.record.stdoutPath, 'corrupt');
  const corrupted = await timed(() => executeReusableVerification(project, changed));

  const failureCounter = join(counters, 'failure.txt');
  const failing = { ...structuredClone(definition), identity: 'benchmark/failure', argv: workload(failureCounter, 17) };
  const failed = await executeReusableVerification(project, failing);
  const runPath = join(dirname(failed.record.stdoutPath), 'run.json');
  const forged = JSON.parse(readFileSync(runPath, 'utf8'));
  forged.status = 'pass'; forged.exitCode = 0; forged.operation.status = 'pass'; forged.operation.exitCode = 0;
  forged.operation.reusableEvidence.evidenceIdentity = evidenceIdentity(forged, forged.operation.reusableEvidence.descriptor);
  writeFileSync(runPath, `${JSON.stringify(forged, null, 2)}\n`);
  const falseSuccess = await timed(() => executeReusableVerification(project, failing));

  console.log(JSON.stringify({
    schema: 'indro.evidence-authority-benchmark/v1',
    direct: { trials: direct, executedOperations: count(directCounter) },
    scenarios: {
      cold: { wallMs: cold.wallMs, executed: cold.result.executed, validationMs: cold.result.timing.validationNs / 1e6 },
      warm: { wallMs: warm.wallMs, executed: warm.result.executed, reused: warm.result.skipped, validationMs: warm.result.timing.validationNs / 1e6 },
      dependencyInvalidation: { wallMs: invalidated.wallMs, executed: invalidated.result.executed, rejected: invalidated.result.rejected?.reasons || [] },
      irrelevantChange: { wallMs: irrelevant.wallMs, executed: irrelevant.result.executed, reused: irrelevant.result.skipped },
      corruptedEvidence: { wallMs: corrupted.wallMs, executed: corrupted.result.executed, rejected: corrupted.result.rejected?.reasons || [] },
      falseSuccess: { wallMs: falseSuccess.wallMs, executed: falseSuccess.result.executed, reused: falseSuccess.result.skipped,
        rejected: falseSuccess.result.rejected?.reasons || [], actualProcessExitCode: failed.record.processExitCode },
    },
    indroBehaviorExecutions: count(indroCounter), falseSuccessExecutions: count(failureCounter),
    evidenceBytesStored: directoryBytes(store),
  }, null, 2));
} finally {
  rmSync(root, { recursive: true, force: true });
  rmSync(store, { recursive: true, force: true });
  rmSync(counters, { recursive: true, force: true });
}
