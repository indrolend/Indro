import { spawnSync } from 'node:child_process';
import { readFileSync, realpathSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const indro = resolve(here, '../../../packages/indro/cli.mjs');
const hud = resolve(here, '../../../packages/commandhud/cli.mjs');
const target = 'desktop/DesktopRenderer.cpp';

function run(bin, args, cwd) {
  const child = spawnSync(bin, args, { cwd, encoding: 'utf8', timeout: 30000, windowsHide: true });
  if (child.error) throw child.error;
  return child;
}

function checked(child, label) {
  if (child.status !== 0) throw new Error(`${label}: ${child.stderr.trim() || 'nonzero exit'}`);
  return child.stdout;
}

function main(args) {
  if (args.includes('--help')) {
    console.log('Usage: npm run audit:shadow -- [repo-root] [--json]');
    return;
  }
  const paths = args.filter(arg => arg !== '--json');
  if (paths.length > 1 || paths.some(arg => arg.startsWith('--'))) throw new Error('Expected one repository root');
  const repo = realpathSync(paths[0] ?? join(homedir(), 'Projects', 'data-game'));
  const root = checked(run('git', ['rev-parse', '--show-toplevel'], repo), 'Repository check').trim();
  if (realpathSync(root) !== repo || !statSync(join(repo, target)).isFile()) {
    throw new Error('Select the Digital Breakdown repository root');
  }
  const plan = JSON.parse(checked(run(process.execPath, [
    indro, 'compile', join(here, 'shadow-audit.indro'), '--set', `target=${target}`, '--allow-effect', 'read',
  ], repo), 'INDRO compiler'));
  if (plan.program !== 'shadow_audit' || plan.bindings.target !== target ||
      plan.inferredEffects.length !== 1 || plan.inferredEffects[0] !== 'read') {
    throw new Error('Compiled plan does not match the reviewed read-only probe');
  }

  const operation = run(process.execPath, [
    hud, 'run', '--json', '--objective', `Shadow normal source audit · ${plan.planId}`,
    '--', 'python', join(here, 'shadow_audit.py'),
  ], repo);
  if (!operation.stdout.trim()) checked(operation, 'CommandHUD');
  const receipt = JSON.parse(operation.stdout);
  if (operation.status !== 0 || receipt.status !== 'pass') {
    throw new Error(`CommandHUD returned ${receipt.status}; run ${receipt.runId ?? 'unavailable'}; ${receipt.stderrPath ?? operation.stderr.trim()}`);
  }
  const evidence = JSON.parse(readFileSync(receipt.stdoutPath, 'utf8'));
  if (evidence.source !== target || !/^[a-f0-9]{64}$/.test(evidence.working_file_sha256)) {
    throw new Error('Probe returned unexpected evidence');
  }

  const entries = evidence.shadow_pass_entries;
  const candidate = !evidence.normal_has_local_shadow_guard && entries.length > 0 &&
    entries.every(entry => entry.disables_lighting_before_call);
  const result = {
    status: candidate ? 'source_candidate' : 'no_candidate_established',
    planId: plan.planId,
    runId: receipt.runId,
    rawEvidence: receipt.stdoutPath,
    evidence,
    nextProof: 'Compare native frame timing and pixels with and without the guard under identical scene settings.',
  };
  if (args.includes('--json')) {
    console.log(JSON.stringify(result, null, 2));
  } else {
    console.log(candidate ? 'Source candidate: skip face-normal work in the shadow path.' : 'No candidate established.');
    console.log(`${target}:${evidence.normal_line} · ${evidence.commit.slice(0, 12)}`);
    console.log(`CommandHUD run: ${result.runId}\nEvidence: ${result.rawEvidence}\nNext proof: ${result.nextProof}`);
  }
}

try {
  main(process.argv.slice(2));
} catch (error) {
  console.error(`Shadow audit stopped: ${error.message}`);
  process.exitCode = 1;
}
