import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const [browser, continuum, prior, output] = process.argv.slice(2).map(path => resolve(path));
const procedure = fileURLToPath(new URL('./verification-handoff.mjs', import.meta.url));
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
mkdirSync(output, { recursive: true });
const sourceHash = sha(readFileSync(prior));
const handoffHash = sha(readFileSync(procedure));
const acquireStart = performance.now();
const training = JSON.parse(readFileSync(prior, 'utf8'));
assert.equal(training.rows.find(row => row.name === 'nonexistent selector').plainExit, 0);
const receipt = { sourceHash, handoffHash, runtime: process.version, maxBytes: statSync(procedure).size };
const acquisitionMs = performance.now() - acquireStart;

const cases = [
  { root: browser, key: 'browser', expected: 'discovery awards are idempotent', runner: process.execPath,
    baseline: ['--test', 'test/*.test.cjs', '--test-name-pattern=^discovery awards are idempotent$'] },
  { root: continuum, key: 'continuum', expected: 'test_deterministic', runner: 'python',
    baseline: ['-m', 'unittest', 'discover', '-k', 'test_deterministic', '-v'] },
];
const rows = [];
function run(task, operation, command, args, operations) {
  const start = performance.now();
  const result = spawnSync(command, args, { cwd: task.root, encoding: 'utf8', timeout: 15000, windowsHide: true });
  if (result.error) throw result.error;
  const text = (result.stdout ?? '') + '\n' + (result.stderr ?? '');
  const row = { operation, command, args, exit: result.status, elapsedMs: performance.now() - start,
    bytes: Buffer.byteLength(text), text };
  operations.push(row);
  return row;
}
function referencePlan(task, name) {
  if (task.key === 'browser') {
    return { command: process.execPath, args: ['--test', '--test-reporter=tap', '--test-name-pattern=^' + name + '$', 'test/sharedEconomy.test.cjs'] };
  }
  return { command: 'python', args: ['-c',
    "import sys, unittest; sys.path.insert(0, 'tests'); unittest.main(module='test_qbench', argv=['unittest', '-v', 'Tests.' + sys.argv[1]])",
    name] };
}
function observed(task, row, name) {
  const lines = row.text.split(/\r?\n/);
  if (task.key === 'browser') {
    const passes = lines.filter(line => /^ok \d+ - /.test(line));
    return row.exit === 0 && passes.length === 1 && passes[0].replace(/^ok \d+ - /, '') === name;
  }
  return row.exit === 0 && /^Ran 1 test /m.test(row.text)
    && lines.some(line => line.startsWith(name + ' (') && line.endsWith(' ... ok'));
}
async function loadReceipt(value, budget) {
  if (value.runtime !== process.version || statSync(procedure).size > budget) return null;
  if (sha(readFileSync(procedure)) !== value.handoffHash) return null;
  return (await import('./verification-handoff.mjs')).probePlan;
}
async function investigate(task, arm, trial) {
  const started = performance.now();
  const cpu = process.cpuUsage();
  const operations = [];
  let plan;
  let contextBytes = 0;
  if (arm === 'handoff') {
    const probe = await loadReceipt(receipt, receipt.maxBytes);
    assert.ok(probe);
    contextBytes = Buffer.byteLength(JSON.stringify(receipt)) + statSync(procedure).size;
    plan = probe(task.root, task.expected);
  } else if (arm === 'hint') {
    const hint = 'Resolve the test in the current checkout and require one named test to run.';
    contextBytes = Buffer.byteLength(hint);
    if (task.key === 'browser') {
      const match = run(task, 'locate-named-assertion', 'git', ['grep', '-l', '-F', '--', task.expected, 'test'], operations);
      const files = match.text.trim().split(/\r?\n/).filter(Boolean);
      assert.equal(match.exit, 0);
      assert.equal(files.length, 1);
      assert.match(files[0], /^test\/[\w.-]+\.test\.cjs$/);
      plan = { command: process.execPath, args: ['--test', '--test-reporter=tap', '--test-name-pattern=^' + task.expected + '$', files[0]] };
    } else {
      plan = { command: 'python', args: ['-m', 'unittest', 'discover', '-s', 'tests', '-k', task.expected, '-v'] };
    }
  } else {
    if (arm === 'history') {
      const bytes = readFileSync(prior);
      contextBytes = bytes.length;
      const records = JSON.parse(bytes);
      assert.ok(records.rows.some(row => row.plainExit === 0 && row.expected === false));
      if (task.key === 'browser') {
        const logged = records.operations.find(operation => operation.command.toLowerCase().endsWith('node.exe')
          && operation.args.includes('--test-reporter=tap') && operation.stdout.includes('ok 1 - codebase truth'));
        const paths = run(task, 'locate-named-assertion', 'git', ['grep', '-l', '-F', '--', task.expected, 'test'], operations);
        const files = paths.text.trim().split(/\r?\n/).filter(Boolean);
        if (logged && paths.exit === 0 && files.length === 1) {
          assert.match(files[0], /^test\/[\w.-]+\.test\.cjs$/);
          plan = { command: process.execPath, args: ['--test', '--test-reporter=tap',
            '--test-name-pattern=^' + task.expected + '$', files[0]] };
        }
      }
    }
    if (!plan) {
      const first = run(task, 'existing-command', task.runner, task.baseline, operations);
      assert.equal(observed(task, first, task.expected), false);
      const inventory = run(task, 'locate-test-files', 'git', ['ls-files', 'test', 'tests'], operations);
      assert.ok(inventory.exit === 0 && inventory.text.trim());
      plan = task.key === 'browser'
        ? { command: process.execPath, args: ['--test', '--test-isolation=none', '--test-reporter=tap', '--test-name-pattern=^' + task.expected + '$', 'test/*.test.cjs'] }
        : { command: 'python', args: ['-m', 'unittest', 'discover', '-s', 'tests', '-k', task.expected, '-v'] };
    }
  }
  const result = run(task, 'confirm-named-assertion', plan.command, plan.args, operations);
  assert.ok(observed(task, result, task.expected));
  rows.push({ task: task.key, arm, trial, elapsedMs: performance.now() - started, parentCpuUs: process.cpuUsage(cpu), contextBytes,
    operations, oracleAgreement: true });
}

const revisions = {
  browser: 'bffd59806c180f57dced02c7a650a6c967483926',
  continuum: 'a16e8ad4cc7e6bd10b0d9bf0da2eefc8c39a67a1',
};
const oracle = [];
for (const task of cases) {
  const identity = run(task, 'revision', 'git', ['rev-parse', 'HEAD'], oracle);
  task.revision = identity.text.trim();
  assert.equal(task.revision, revisions[task.key]);
  assert.equal(run(task, 'clean-inputs', 'git', ['status', '--porcelain'], oracle).text.trim(), '');
  const plan = referencePlan(task, task.expected);
  assert.ok(observed(task, run(task, 'independent-positive', plan.command, plan.args, oracle), task.expected));
  const negative = referencePlan(task, 'NoConfiguredTest');
  assert.equal(observed(task, run(task, 'independent-negative', negative.command, negative.args, oracle), 'NoConfiguredTest'), false);
}
const arms = ['stateless', 'history', 'handoff', 'hint'];
for (let trial = 0; trial < 3; trial++) {
  for (const task of cases) {
    for (const arm of [...arms.slice(trial), ...arms.slice(0, trial)]) await investigate(task, arm, trial);
  }
}
const controlsStarted = performance.now();
const controls = { stale: await loadReceipt({ ...receipt, handoffHash: '0'.repeat(64) }, receipt.maxBytes) === null,
  lookupBudget: await loadReceipt(receipt, receipt.maxBytes - 1) === null };
const pythonBaseline = rows.find(row => row.task === 'continuum' && row.arm === 'stateless').operations[0];
controls.sameSymptomDifferentCause = pythonBaseline.exit !== 0 && /Ran 0 tests/.test(pythonBaseline.text);
assert.ok(Object.values(controls).every(Boolean));
const result = { tasks: cases.map(({ key, revision, expected }) => ({ key, revision, expected })), receipt,
  acquisitionMs, controls, controlMs: performance.now() - controlsStarted, rows, oracle,
  limits: 'Scripted policy comparison by one author. The schedules and acceptance checks are fixed, but the investigator was not blinded. No model inference was used in the measured paths.' };
writeFileSync(join(output, 'results.json'), JSON.stringify(result, null, 2));
console.log(JSON.stringify({ tasks: result.tasks, controls, acquisitionMs, trials: rows.length }));
