import { executeTransaction } from './transaction.mjs';
import { runSpawnedPriority } from './process-priority.mjs';
import { runChromeProviderFixture } from './chrome-provider-fixture.mjs';
import { discoverUiTarget, pathDescriptor, readUiPath, runUiPath } from './ui-path.mjs';
import { spawnSync } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

function sourceIdentity() {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
  const git = args => spawnSync('git', args, { cwd: root, encoding: 'utf8', windowsHide: true }).stdout.trim();
  return { repository: root, revision: git(['rev-parse', 'HEAD']), dirty: git(['status', '--porcelain']).length > 0 };
}

export async function runAppCli(argv, out = console.log, err = console.error) {
  const [command, ...rest] = argv;
  if (command === 'help' || !command) {
    out('indro app fixture set <number> [--json]  # offline transaction test only');
    out('indro app fixture chrome-diagnose [--authorize-write] --json');
    out('indro app process priority --spawn --set BelowNormal --json');
    out('indro app path validate --file PATH --json');
    out('indro app path run --file PATH --authorize-write --json');
    out('indro app ui discover --process NAME --title REGEX --output DIR --json');
    return 0;
  }
  if (command === 'ui' && rest[0] === 'discover') {
    const option = name => { const index = rest.indexOf(`--${name}`); return index >= 0 ? rest[index + 1] : null; };
    if (!rest.includes('--json') || !option('process') || !option('title') || !option('output')) {
      err('INDRO_ERROR Usage: indro app ui discover --process NAME --title REGEX --output DIR --json'); return 2;
    }
    try { out(JSON.stringify(discoverUiTarget({ processName: option('process'), windowTitleRegex: option('title'), outputDirectory: option('output') }), null, 2)); return 0; }
    catch (error) { err(`INDRO_ERROR ${error.message}`); return 1; }
  }
  if (command === 'path' && ['validate', 'run'].includes(rest[0])) {
    const fileIndex = rest.indexOf('--file'); const file = fileIndex >= 0 ? rest[fileIndex + 1] : null;
    if (!file || !rest.includes('--json')) { err('INDRO_ERROR Usage: indro app path validate|run --file PATH [--authorize-write] --json'); return 2; }
    try {
      if (rest[0] === 'validate') out(JSON.stringify(pathDescriptor(readUiPath(file), file), null, 2));
      else {
        if (!rest.includes('--authorize-write')) throw new Error('UI_PATH_RUN_REQUIRES_AUTHORIZATION');
        const result = runUiPath(file); out(JSON.stringify(result, null, 2));
        return result.verdict === 'EXECUTED_UNVERIFIED' ? 0 : 1;
      }
      return 0;
    } catch (error) { err(`INDRO_ERROR ${error.message}`); return 1; }
  }
  if (command === 'fixture' && rest[0] === 'chrome-diagnose') {
    const allowed = new Set(['chrome-diagnose', '--authorize-write', '--json']);
    if (rest.some(value => !allowed.has(value)) || !rest.includes('--json')) {
      err('INDRO_ERROR Usage: indro app fixture chrome-diagnose [--authorize-write] --json'); return 2;
    }
    const result = await runChromeProviderFixture({ authorizeWrite: rest.includes('--authorize-write'), sourceIdentity: sourceIdentity() });
    out(JSON.stringify(result, null, 2));
    return result.verdict === 'PERSISTENCE_VERIFIED' ? 0 : 1;
  }
  if (command === 'process') {
    const expected = ['priority', '--spawn', '--set', 'BelowNormal', '--json'];
    if (rest.length !== expected.length || rest.some((value, index) => value !== expected[index])) {
      err('INDRO_ERROR Usage: indro app process priority --spawn --set BelowNormal --json');
      return 2;
    }
    try {
      const result = await runSpawnedPriority({ value: 'BelowNormal' });
      out(JSON.stringify(result, null, 2));
      return result.transaction.verdict === 'STATE_CONFIRMED' && result.cleanup.confirmed ? 0 : 1;
    } catch (error) {
      err(`INDRO_ERROR ${error?.message ?? error}`);
      return 1;
    }
  }
  if (command !== 'fixture' || rest[0] !== 'set' || !Number.isFinite(Number(rest[1])) || rest[1] === undefined) {
    err('INDRO_ERROR Unsupported app command. Run: indro app help');
    return 2;
  }
  const value = Number(rest[1]);
  let state = 0.5554;
  const adapter = {
    name: 'offline-fixture',
    observe: async () => ({ value: state }),
    invoke: async (_target, _capability, args) => {
      state = args.value;
      return { milestones: { EXECUTED: true } };
    }
  };
  const receipt = await executeTransaction({
    target: { app_id: 'fixture', process_id: 0 },
    capability: { id: 'parameter.value' },
    args: { value }, adapter
  });
  out(JSON.stringify(receipt, null, rest.includes('--json') ? 2 : 0));
  return receipt.verdict === 'STATE_CONFIRMED' ? 0 : 1;
}
