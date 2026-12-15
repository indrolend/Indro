import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, realpathSync } from 'node:fs';
import path from 'node:path';

const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const digest = value => sha(JSON.stringify(value));
const fail = (code, reason, detail = null) => ({ schema: 'indro.verified-skill-consumer/v0', verdict: 'REJECT', code, reason, detail });

function readJson(filename) {
  const bytes = readFileSync(filename);
  return { bytes, value: JSON.parse(bytes.toString('utf8')) };
}

function validateReceipt(filename, contract) {
  if (!existsSync(filename)) return fail('EVIDENCE_MISSING', 'Evidence receipt is missing', filename);
  let document;
  try { document = readJson(filename); } catch (error) { return fail('EVIDENCE_PARSE', 'Evidence receipt is not valid JSON', error.message); }
  if (contract.sha256 && sha(document.bytes) !== contract.sha256) return fail('EVIDENCE_TAMPERED', 'Evidence bytes do not match the capability reference');
  const { integrity, ...body } = document.value;
  if (integrity !== digest(body)) return fail('RECEIPT_INTEGRITY', 'Receipt body does not match its integrity digest');
  const receipt = document.value;
  if (receipt.status !== 'PASS' || receipt.exitCode !== 0 || receipt.reusable !== true || receipt.stable !== true)
    return fail('UNVERIFIED_EXECUTION', 'Receipt does not record stable reusable process success');
  if (!receipt.snapshot?.complete || !Array.isArray(receipt.snapshot?.potentiallySkippedTests) || receipt.snapshot.potentiallySkippedTests.length !== 0)
    return fail('INCOMPLETE_TEST_PLAN', 'Receipt does not establish a complete non-skipped test plan');
  if (receipt.snapshot.testCount !== contract.testCount)
    return fail('POSTCONDITION_MISMATCH', 'Observed test count differs from the capability contract', receipt.snapshot.testCount);
  if (JSON.stringify(receipt.command) !== JSON.stringify(contract.command))
    return fail('COMMAND_MISMATCH', 'Receipt command differs from the capability contract');
  for (const claim of contract.claims || []) if (!receipt.snapshot.inputs?.[claim])
    return fail('CLAIM_INPUT_MISSING', `Receipt lacks required proof input: ${claim}`);
  return { verdict: 'PASS', receipt, receiptSha256: sha(document.bytes) };
}

export function consumeCapability(filename, { validateOnly = false } = {}) {
  const started = performance.now();
  let document;
  try { document = readJson(filename).value; } catch (error) { return fail('CAPABILITY_PARSE', 'Capability sidecar is not valid JSON', error.message); }
  if (document.schema !== 'indro.verified-capability/v0') return fail('SCHEMA', 'Unsupported capability schema');
  const base = path.dirname(path.resolve(filename));
  const dependencyByRole = new Map((document.dependencies || []).map(value => [value.role, value]));
  if (path.resolve(document.execute.executable) !== path.resolve(dependencyByRole.get('runtime')?.path || '') ||
    path.resolve(document.execute.args?.[0] || '') !== path.resolve(dependencyByRole.get('dispatcher')?.path || ''))
    return fail('CAPABILITY_BINDING', 'Execution entry points are not bound to declared hashed dependencies');
  for (const dependency of document.dependencies || []) {
    const target = path.isAbsolute(dependency.path) ? dependency.path : path.resolve(base, dependency.path);
    if (!existsSync(target)) return fail('DEPENDENCY_MISSING', 'Declared dependency is missing', dependency.path);
    if (sha(readFileSync(realpathSync(target))) !== dependency.sha256)
      return fail('DEPENDENCY_CHANGED', 'Declared dependency bytes changed', dependency.path);
  }
  const evidence = path.isAbsolute(document.evidence.path) ? document.evidence.path : path.resolve(base, document.evidence.path);
  let checked = validateReceipt(evidence, { ...document.contract, sha256: document.evidence.sha256 });
  if (checked.verdict !== 'PASS') return checked;
  if (checked.receipt.snapshot.inputs.source !== document.contract.source)
    return fail('SOURCE_MISMATCH', 'Evidence source identity differs from the capability contract');
  let invocation = null;
  if (!validateOnly) {
    const executable = path.isAbsolute(document.execute.executable) ? document.execute.executable : path.resolve(base, document.execute.executable);
    const cwd = path.isAbsolute(document.execute.cwd) ? document.execute.cwd : path.resolve(base, document.execute.cwd);
    const run = spawnSync(executable, document.execute.args, { cwd, encoding: 'utf8', windowsHide: true, maxBuffer: 32 * 1024 * 1024 });
    invocation = { status: run.status, signal: run.signal, stdoutSha256: sha(run.stdout || ''), stderrSha256: sha(run.stderr || '') };
    if (run.error || run.status !== 0) return fail('PROCESS_FAILED', 'Capability execution failed', { ...invocation, error: run.error?.message });
    let result;
    try {
      const lines = String(run.stdout).split(/\r?\n/).filter(Boolean);
      result = JSON.parse(lines.findLast(line => line.trim().startsWith('{')));
    } catch (error) { return fail('EXECUTION_OUTPUT', 'Capability execution did not return machine-readable JSON', error.message); }
    if (!['EXECUTED', 'REUSED'].includes(result.result?.outcome) ||
      (result.result.outcome === 'EXECUTED' && result.result.exitCode !== 0))
      return fail('EXECUTION_CLAIM', 'Execution result does not report successful execution or validated reuse', result);
    const liveEvidence = path.resolve(document.evidence.store, result.result.receipt);
    checked = validateReceipt(liveEvidence, { ...document.contract, sha256: null });
    if (checked.verdict !== 'PASS') return checked;
    if (checked.receipt.snapshot.inputs.source !== document.contract.source)
      return fail('SOURCE_MISMATCH', 'Live source identity differs from the capability contract');
    invocation.outcome = result.result.outcome;
    invocation.receipt = liveEvidence;
    invocation.reuseDecision = result.result.reuseDecision || null;
    invocation.changedInputs = result.result.changedInputs || [];
    invocation.changedExecutables = result.result.changedExecutables || [];
  }
  return {
    schema: 'indro.verified-skill-consumer/v0', verdict: 'PASS', capability: document.id,
    mode: validateOnly ? 'EVIDENCE_ONLY' : invocation.outcome, testCount: checked.receipt.snapshot.testCount,
    receiptSha256: checked.receiptSha256, invocation, elapsedMs: performance.now() - started,
    limitation: validateOnly
      ? 'Evidence integrity was checked without live applicability; this is not current task success.'
      : 'Local unsigned hashes establish consistency, not independent authenticated origin.',
  };
}

if (import.meta.url === new URL(`file://${process.argv[1].replaceAll('\\', '/')}`).href) {
  const filename = process.argv[2], validateOnly = process.argv.includes('--validate-only');
  if (!filename) { console.error('Usage: node verified-skill-consumer.mjs <capability.json> [--validate-only]'); process.exit(2); }
  const result = consumeCapability(filename, { validateOnly });
  console.log(JSON.stringify(result));
  process.exit(result.verdict === 'PASS' ? 0 : 1);
}
