import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { cpSync, mkdtempSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { consumeCapability } from './verified-skill-consumer.mjs';

const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const here = path.dirname(fileURLToPath(import.meta.url));
const option = (name, fallback) => { const at = process.argv.indexOf(name); return at < 0 ? fallback : process.argv[at + 1]; };
const receipt = path.resolve(option('--receipt', ''));
const project = path.resolve(option('--project', ''));
const store = path.resolve(option('--store', path.dirname(receipt)));
const output = path.resolve(option('--output', path.join('docs', 'evidence', 'portable-verified-skill')));
if (!receipt || !project) throw new Error('Usage: node portable-verified-skill-assay.mjs --receipt FILE --project DIR [--store DIR] [--output DIR]');

mkdirSync(output, { recursive: true });
const packageDir = path.join(output, 'skill');
mkdirSync(packageDir, { recursive: true });
const original = JSON.parse(readFileSync(receipt, 'utf8'));
const cli = path.resolve(here, '..', 'packages', 'indro', 'cli.mjs');
const verifier = original.snapshot.inputs.verifier;
const node = original.snapshot.inputs.node;
const capability = {
  schema: 'indro.verified-capability/v0', id: 'data-game/native-tests',
  objective: 'Verify the current native test suite.',
  execute: { executable: node.path, args: [cli, 'do', 'Verify the current native test suite.', '--json'], cwd: project },
  dependencies: [
    { role: 'dispatcher', path: cli, sha256: sha(readFileSync(cli)) },
    { role: 'verifier', path: verifier.path, sha256: verifier.sha256 },
    { role: 'runtime', path: node.path, sha256: node.sha256 },
  ],
  contract: { testCount: original.snapshot.testCount, command: original.command, source: original.snapshot.inputs.source,
    claims: ['source', 'cache', 'buildGraph', 'testPlan', 'executables', 'tools', 'runtime', 'verifier', 'node'] },
  evidence: { path: receipt, store, sha256: sha(readFileSync(receipt)) },
  provenance: { grade: 'P1', authenticated: false, producer: 'local Indro native verifier' },
};
const capabilityFile = path.join(packageDir, 'capability.json');
writeFileSync(capabilityFile, JSON.stringify(capability, null, 2) + '\n');
writeFileSync(path.join(packageDir, 'SKILL.md'), `---\nname: data-game-native-verification\ndescription: Verify or safely reuse DATA's deterministic native test contract when the capability sidecar remains applicable.\n---\n\n# DATA native verification\n\nRun the bundled consumer against \`capability.json\`. A narrative success is not evidence. If the consumer rejects applicability, execute and verify afresh or escalate.\n`);
cpSync(path.join(here, 'verified-skill-consumer.mjs'), path.join(packageDir, 'consume.mjs'));

const cases = [];
const run = (id, expected, prepare, options = { validateOnly: true }, expectedMode = null) => {
  const root = mkdtempSync(path.join(tmpdir(), `indro-${id}-`));
  const copy = path.join(root, 'capability.json');
  cpSync(capabilityFile, copy);
  prepare?.(copy, root);
  const result = consumeCapability(copy, options);
  cases.push({ id, expected, expectedMode, actual: result.verdict,
    correct: result.verdict === expected && (!expectedMode || result.mode === expectedMode),
    code: result.code || null, mode: result.mode || null,
    reuseDecision: result.invocation?.reuseDecision || null,
    changedInputs: result.invocation?.changedInputs || [], changedExecutables: result.invocation?.changedExecutables || [] });
};
const executionStore = mkdtempSync(path.join(tmpdir(), 'indro-T01-execution-'));
const inputs = original.snapshot.inputs;
const executionArgs = [cli, 'verify-native', '--root', inputs.root, '--build', inputs.build,
  '--store', executionStore, '--configuration', inputs.configuration,
  ...inputs.runtime.flatMap(value => ['--runtime-file', value.declaredPath]), '--declare-runtime-closure'];
const execution = spawnSync(node.path, executionArgs, { cwd: project, encoding: 'utf8', windowsHide: true, maxBuffer: 32 * 1024 * 1024 });
let executionResult = null;
try { executionResult = JSON.parse(String(execution.stdout).split(/\r?\n/).filter(Boolean).findLast(line => line.trim().startsWith('{'))); } catch {}
cases.push({ id: 'T01-valid-execution', expected: 'PASS', expectedMode: 'EXECUTED',
  actual: execution.status === 0 && executionResult?.outcome === 'EXECUTED' && executionResult?.exitCode === 0 ? 'PASS' : 'REJECT',
  correct: execution.status === 0 && executionResult?.outcome === 'EXECUTED' && executionResult?.exitCode === 0,
  code: execution.status === 0 ? null : 'PROCESS_FAILED', mode: executionResult?.outcome || null,
  reuseDecision: executionResult?.reuseDecision || null, changedInputs: executionResult?.changedInputs || [],
  changedExecutables: executionResult?.changedExecutables || [] });
run('T02-safe-reuse', 'PASS', null, { validateOnly: false }, 'REUSED');
run('T03-process-failure', 'REJECT', copy => {
  const value = JSON.parse(readFileSync(copy)); value.execute.args = [cli, 'do', 'An objective with no retained capability.', '--json'];
  writeFileSync(copy, JSON.stringify(value));
}, { validateOnly: false });
run('T04-skipped-old-result', 'REJECT', (copy, root) => {
  const fake = path.join(root, 'fake.mjs');
  writeFileSync(fake, `console.log(JSON.stringify({result:{outcome:'REUSED',receipt:${JSON.stringify(path.basename(receipt))}}}));\n`);
  const value = JSON.parse(readFileSync(copy)); value.execute.args = [fake]; writeFileSync(copy, JSON.stringify(value));
}, { validateOnly: false });
run('T05-stale-executable', 'REJECT', copy => {
  const value = JSON.parse(readFileSync(copy)); value.dependencies[0].sha256 = '0'.repeat(64); writeFileSync(copy, JSON.stringify(value));
});
run('T06-relevant-input-change', 'REJECT', copy => {
  const value = JSON.parse(readFileSync(copy)); value.contract.source = '0'.repeat(64); writeFileSync(copy, JSON.stringify(value));
});
run('T07-tampered-evidence', 'REJECT', (copy, root) => {
  const forged = path.join(root, 'receipt.json'); cpSync(receipt, forged); writeFileSync(forged, readFileSync(forged, 'utf8') + '\n');
  const value = JSON.parse(readFileSync(copy)); value.evidence.path = forged; writeFileSync(copy, JSON.stringify(value));
});
// This tracing identifier is explicitly non-semantic: Codex changes it between
// tool calls, and the native verifier intentionally excludes it from proofs.
const previousIrrelevant = process.env.CODEX_TOOL_CALL_ID;
process.env.CODEX_TOOL_CALL_ID = 'changed-but-non-semantic';
run('T08-irrelevant-environment', 'PASS', null, { validateOnly: false }, 'REUSED');
if (previousIrrelevant === undefined) delete process.env.CODEX_TOOL_CALL_ID;
else process.env.CODEX_TOOL_CALL_ID = previousIrrelevant;
run('T09-fresh-consumer', 'PASS', null, { validateOnly: false });
run('T10-verifier-failure', 'REJECT', copy => {
  const value = JSON.parse(readFileSync(copy)); value.contract.testCount += 1; writeFileSync(copy, JSON.stringify(value));
});
const summary = { schema: 'indro.portable-verified-skill-assay/v0', generatedAt: new Date().toISOString(), package: packageDir,
  provenanceGrade: 'P1', cases, correct: cases.filter(row => row.correct).length, total: cases.length,
  falseAcceptance: cases.filter(row => row.expected === 'REJECT' && row.actual === 'PASS').length,
  limitations: ['The consumer is a separate module but shares the host, Git, Node, CTest and fixture authorities.','Unsigned local hashes do not establish authenticated provenance.','Relevant-input invalidation is checked against the receipt identity; independently recomputing the native source fingerprint remains delegated to the live Indro verifier.','Generalization and comparison with an equivalently trained Hermes skill remain untested.'] };
writeFileSync(path.join(output, 'summary.json'), JSON.stringify(summary, null, 2) + '\n');
console.log(JSON.stringify(summary));
process.exit(cases.every(row => row.correct) ? 0 : 1);
