import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const [indro, game, build, output] = process.argv.slice(2).map(path => resolve(path));
const { planObjective } = await import(pathToFileURL(join(indro, 'packages/indro/objective-resolution.mjs')));
mkdirSync(output, { recursive: true });
const hash = path => createHash('sha256').update(readFileSync(path)).digest('hex');
const tests = {
  reference: ['DataEngineReferenceTest', 'DATA_ENGINE_REFERENCE_TEST_OK digest=d30c9623501b2c26 events=1 loop_digest=6171406905c47b34 loop_events=10 contract=9c52260b3f28dc63'],
  causal: ['DataEngineCausalExperimentTest', '"first_divergent_tick":20'],
  checkpoint: ['DataEngineCheckpointTest', 'CHECKPOINT_REGRESSION_OK seeds=5 continuation_ticks=240 minimum_divergent_observations=240 hidden_runtime=1 event_bookkeeping=1'],
};
const executable = name => join(build, 'Release', name + '.exe');
const run = (ledger, command, args, cwd = game) => {
  const started = performance.now();
  const result = spawnSync(command, args, { cwd, encoding: 'utf8', timeout: 30000, windowsHide: true });
  ledger.push({ command, args, cwd, ms: performance.now() - started, exit: result.status,
    stdout: result.stdout, stderr: result.stderr, error: result.error?.message,
    returnedBytes: Buffer.byteLength((result.stdout ?? '') + (result.stderr ?? '')) });
  return result;
};
function oracle(key, ledger) {
  const [name, marker] = tests[key];
  const result = run(ledger, executable(name), [], build);
  assert.equal(result.status, 0);
  assert.ok(result.stdout.includes(marker));
  if (key === 'causal') {
    const packet = JSON.parse(result.stdout.split(/\r?\n/).find(line => line.startsWith('INDRO_EVIDENCE ')).slice(15));
    assert.deepEqual([packet.control, packet.replay, packet.divergent_observations], ['IDENTICAL', 'IDENTICAL', 220]);
  }
  return result.stdout.split(/\r?\n/).find(line => line.includes(marker));
}
const ctest = ['--test-dir', build, '-C', 'Release'];
const acquisition = [];
const acquireStarted = performance.now();
const historical = Object.fromEntries(['reference', 'causal'].map(key => [key, oracle(key, acquisition)]));
const identity = Object.fromEntries(Object.entries(tests).map(([key, [name]]) => [key, hash(executable(name))]));
const gitHead = run(acquisition, 'git', ['rev-parse', 'HEAD']).stdout.trim();
const maker = (id, selection = []) => ({ id, status: 'pass', exitCode: 0, operation: { argv: [
  'node', 'cli.mjs', 'verify-native', '--root', game, '--build', build, '--store', output,
  '--configuration', 'Release', '--declare-runtime-closure', ...selection,
] } });
const focused = maker('historical-reference', ['--test-regex', '^DataEngineReferenceTest$']);
const project = { root: game, store: output, key: 'digital-breakdown' };
const history = join(output, 'runs', project.key);
const decoyCount = 3000;
mkdirSync(join(history, '00000'), { recursive: true });
writeFileSync(join(history, '00000', 'run.json'), JSON.stringify(focused));
for (let i = 1; i <= decoyCount; i++) {
  const dir = join(history, String(i).padStart(5, '0'));
  mkdirSync(dir, { recursive: true });
  if (i > decoyCount - 110) writeFileSync(join(dir, 'run.json'), JSON.stringify({ id: i, status: 'fail' }));
}
const retained = { previousFixture: 'DataEngineReferenceTest', purpose: 'checkpoint restore and continuation',
  applicableRevision: gitHead, historicalExecutableSha256: identity.reference, configuration: 'Release' };
writeFileSync(join(output, 'retained.json'), JSON.stringify(retained, null, 2));
const acquisitionMs = performance.now() - acquireStarted;
const rows = [];
const methods = ['stateless', 'ctest-assisted', 'retained-command', 'retained-discovery'];
for (let i = 0; i < 8; i++) {
  for (const arm of [...methods.slice(i % 4), ...methods.slice(0, i % 4)]) {
    const ledger = [];
    const cpu = process.cpuUsage();
    const start = performance.now();
    let selected;
    if (arm === 'stateless') {
      const paths = run(ledger, 'git', ['ls-files', 'tests/data_engine*']).stdout.trim().split(/\r?\n/);
      const source = paths.find(file => /checkpoint.*\.cpp$/.test(file));
      assert.ok(source);
      const cmake = readFileSync(join(game, 'CMakeLists.txt'), 'utf8');
      const target = [...cmake.matchAll(/add_executable\(\s*(\w+)([^)]*)\)/g)]
        .find(([, , sources]) => sources.includes(source))?.[1];
      selected = [...cmake.matchAll(/add_test\(NAME (\w+) COMMAND (\w+)\)/g)]
        .find(([, , command]) => command === target)?.[1];
    } else if (arm === 'ctest-assisted') {
      const plan = run(ledger, 'ctest', [...ctest, '--show-only=json-v1']);
      assert.equal(plan.status, 0);
      selected = JSON.parse(plan.stdout).tests.find(test => /^DataEngine.*Checkpoint/.test(test.name))?.name;
    } else {
      const recipe = JSON.parse(readFileSync(join(output, 'retained.json'), 'utf8'));
      assert.equal(recipe.applicableRevision, run(ledger, 'git', ['rev-parse', 'HEAD']).stdout.trim());
      assert.equal(recipe.historicalExecutableSha256, hash(executable(recipe.previousFixture)));
      if (arm === 'retained-command') {
        // Charge the wrong-scope command before escalating to live discovery.
        run(ledger, 'ctest', [...ctest, '-R', '^' + recipe.previousFixture + '$', '-V']);
        const plan = run(ledger, 'ctest', [...ctest, '--show-only=json-v1']);
        selected = JSON.parse(plan.stdout).tests.find(test => /^DataEngine.*Checkpoint/.test(test.name))?.name;
      } else {
        const plan = run(ledger, 'ctest', [...ctest, '-N', '-R', '^DataEngine.*Checkpoint']);
        selected = plan.stdout.match(/Test\s+#\d+: (DataEngine\w+)/)?.[1];
      }
    }
    assert.equal(selected, tests.checkpoint[0]);
    const execution = run(ledger, 'ctest', [...ctest, '-R', '^' + selected + '$', '-V']);
    assert.equal(execution.status, 0);
    const deliveryMs = performance.now() - start;
    const accepted = oracle('checkpoint', ledger);
    assert.ok(execution.stdout.includes(accepted));
    rows.push({ arm, deliveryMs, totalMs: performance.now() - start, parentCpuUs: process.cpuUsage(cpu), ledger });
  }
}
const objective = 'Verify the current native test suite.';
const route = records => planObjective(objective, { resolveProject: async () => project, records, searchLimit: 100 });
const wrongScope = await route([focused]);
const badBuild = maker('missing-build');
badBuild.operation.argv[badBuild.operation.argv.indexOf('--build') + 1] = join(output, 'missing');
const stale = await route([badBuild]);
const wrongRoot = maker('wrong-root');
wrongRoot.operation.argv[wrongRoot.operation.argv.indexOf('--root') + 1] = indro;
const inappropriate = await route([wrongRoot]);
const controls = {
  stale: stale.decision === 'ESCALATE', falseEquivalence: wrongScope.decision === 'ESCALATE',
  inappropriate: inappropriate.decision === 'ESCALATE', excessiveRetrieval: [],
};
for (let i = 0; i < 25; ++i) {
  const plan = await route();
  assert.equal(plan.decision, 'ESCALATE');
  controls.excessiveRetrieval.push(plan.selectionMs);
}
// A synthetic full-suite record isolates the search budget from scope screening.
// Compare routing decisions only. This deliberately never executes the record.
const sentinelPath = join(history, '00000', 'run.json');
const maintenanceStarted = performance.now();
writeFileSync(sentinelPath, JSON.stringify(maker('out-of-budget-full-suite')));
const bounded = await route();
const expanded = await planObjective(objective, { resolveProject: async () => project, searchLimit: decoyCount + 1 });
writeFileSync(sentinelPath, JSON.stringify(focused));
const maintenanceMs = performance.now() - maintenanceStarted;
controls.retrievalBudget = {
  boundedDecision: bounded.decision, boundedMs: bounded.selectionMs,
  expandedDecision: expanded.decision, expandedMs: expanded.selectionMs,
  correct: bounded.decision === 'ESCALATE' && expanded.selectedEvidenceId === 'out-of-budget-full-suite',
};
assert.ok(controls.retrievalBudget.correct);
for (const [key, [name]] of Object.entries(tests)) assert.equal(hash(executable(name)), identity[key]);
const median = values => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];
const summary = Object.fromEntries(methods.map(arm => {
  const trials = rows.filter(row => row.arm === arm);
  return [arm, { medianTotalMs: median(trials.map(row => row.totalMs)), medianDeliveryMs: median(trials.map(row => row.deliveryMs)),
    subprocesses: trials.reduce((sum, row) => sum + row.ledger.length, 0),
    subprocessOutputBytes: trials.reduce((sum, row) => sum + row.ledger.reduce((bytes, operation) => bytes + operation.returnedBytes, 0), 0) }];
}));
const packet = { gameRevision: gitHead, runnerSha256: hash(process.argv[1]), identity, historical,
  acquisitionMs, acquisition, maintenanceMs, decoyCount, rows, controls, summary, historyMedianMs: median(controls.excessiveRetrieval),
  accounting: { subprocessWall: 'inclusive', subprocessCpu: null, inference: null, agentContext: null, maintenance: null } };
writeFileSync(join(output, 'results.json'), JSON.stringify(packet, null, 2));
console.log(JSON.stringify({ identity, acquisitionMs, summary, historyMedianMs: packet.historyMedianMs, controls: { ...controls, excessiveRetrieval: undefined } }));
