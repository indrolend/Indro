import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { execFileSync } from 'node:child_process';
import { buildM3bPlan, createM3bRun, validateM3bManifest, verifyM3bRun, writeM3bPlan } from './m3b.mjs';

const USAGE = `indro experiment m3b plan --seed N --out PATH --json
indro experiment m3b run --manifest PATH --out DIR --json
indro experiment m3b verify --run DIR --json
indro experiment m3b report --run DIR --json`;

function gitHead(cwd) { return execFileSync('git', ['rev-parse', 'HEAD'], { cwd, encoding: 'utf8', windowsHide: true }).trim(); }

export async function runM3bCli(argv, out = console.log) {
  const option = name => { const index = argv.indexOf(name); return index >= 0 ? argv[index + 1] : undefined; };
  try {
    if (!argv.includes('--json')) throw new Error('JSON_REQUIRED');
    const command = argv[0];
    if (command === 'plan') {
      const destination = option('--out'); if (!destination) throw new Error('OUTPUT_PATH_REQUIRED');
      const manifest = buildM3bPlan({ seed: Number(option('--seed') ?? 20261026), blocks: Number(option('--blocks') ?? 12),
        sourceCommit: gitHead(process.cwd()), appVersion: option('--app-version') ?? '11.2605.81.0', modelId: option('--model-id') ?? null });
      const written = writeM3bPlan(destination, manifest); out(JSON.stringify({ manifest, ...written }, null, 2)); return 0;
    }
    if (command === 'run') {
      const manifest = option('--manifest'); const root = option('--out'); if (!manifest || !root) throw new Error('MANIFEST_AND_OUTPUT_REQUIRED');
      const result = createM3bRun(manifest, root); out(JSON.stringify(result, null, 2)); return result.state.status.startsWith('BLOCKED_') ? 2 : 0;
    }
    if (command === 'verify') {
      const root = option('--run'); if (!root) throw new Error('RUN_PATH_REQUIRED'); const result = verifyM3bRun(root);
      out(JSON.stringify(result, null, 2)); return result.valid ? 0 : 1;
    }
    if (command === 'report') {
      const root = resolve(option('--run') ?? ''); if (!option('--run')) throw new Error('RUN_PATH_REQUIRED'); const verification = verifyM3bRun(root);
      const state = JSON.parse(readFileSync(join(root, 'run.json'), 'utf8'));
      const report = { verdict: verification.valid ? state.status : 'HARNESS_INVALID', verification,
        performance: null, performance_reason: state.agent_trials_executed ? null : 'NO_LIVE_AGENT_TRIALS', blockers: state.blockers };
      const path = join(root, 'report.json'); writeFileSync(path, `${JSON.stringify(report, null, 2)}\n`, { flag: 'wx' });
      out(JSON.stringify({ path, report }, null, 2)); return verification.valid ? 0 : 1;
    }
    throw new Error('UNSUPPORTED_M3B_COMMAND');
  } catch (error) { out(JSON.stringify({ error: error.message, usage: USAGE }, null, 2)); return 1; }
}
