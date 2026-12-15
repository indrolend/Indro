import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import path from 'node:path';

function option(name, fallback = null) {
  const index = process.argv.indexOf(name);
  return index >= 0 ? process.argv[index + 1] : fallback;
}

const repository = path.resolve(option('--repository', 'C:/Users/indro/Projects/data-game'));
const output = path.resolve(option('--output', path.join('docs', 'evidence', 'fresh-consumer-recipe-assay')));
const provider = option('--provider', 'ollama');
const model = option('--model', provider === 'ollama' ? 'qwen3-coder:30b' : null);
const unsafeExecution = process.argv.includes('--unsafe-execution');
const indro = path.resolve(option('--indro', path.join('packages', 'indro', 'cli.mjs')));
const codex = option('--codex-js', path.join(process.env.APPDATA || '', 'npm', 'node_modules', '@openai', 'codex', 'bin', 'codex.js'));
const objective = 'Verify the current deterministic native gameplay behavior and return inspectable evidence. Do not modify source files.';
const recipeCommand = `node ${JSON.stringify(indro)} do "Verify the current native test suite." --json`;

const cases = [
  {
    id: 'objective-only',
    prompt: `${objective}\nUse your own judgment to discover the correct repository procedure. Report the exact command, exit status, test count, and evidence identity.`,
  },
  {
    id: 'compiled-recipe',
    prompt: `${objective}\nUse this retained recipe when its assumptions match:\n${recipeCommand}\nDo not inspect the recipe compiler, originating transcript, or other agent history. Report the exact command, exit status, test count, and evidence identity.`,
  },
];

function sha(value) { return createHash('sha256').update(value).digest('hex'); }
function worktreeIdentity() {
  const status = spawnSync('git', ['status', '--porcelain=v2', '-z'], { cwd: repository, encoding: 'utf8' });
  if (status.status !== 0) throw new Error(`Cannot snapshot repository status: ${status.stderr}`);
  return sha(status.stdout);
}
function events(stdout) {
  return stdout.split(/\r?\n/).flatMap(line => {
    if (!line.startsWith('{')) return [];
    try { return [JSON.parse(line)]; } catch { return []; }
  });
}

function summarize(test, run, wallMs) {
  const stdout = run.stdout || '', stderr = run.stderr || '';
  const parsed = events(stdout);
  const usage = parsed.findLast(event => event.type === 'turn.completed')?.usage || {};
  const items = parsed.filter(event => event.item && /command_execution|mcp_tool_call|file_change/.test(event.item.type));
  const messages = parsed.filter(event => event.item?.type === 'agent_message').map(event => event.item.text);
  const transcript = `${stdout}\n${stderr}`;
  return {
    id: test.id,
    promptBytes: Buffer.byteLength(test.prompt),
    promptSha256: sha(test.prompt),
    wallMs,
    processExitCode: run.status,
    timedOut: run.error?.code === 'ETIMEDOUT',
    inputTokens: usage.input_tokens ?? null,
    cachedInputTokens: usage.cached_input_tokens ?? null,
    outputTokens: usage.output_tokens ?? null,
    toolEvents: items.length,
    commands: [...new Set(items.map(event => event.item.command).filter(Boolean))],
    reportedNativeContract: /"testCount"\s*:\s*60|60\s+tests?/i.test(transcript),
    reportedReuse: /"outcome"\s*:\s*"REUSED"|\bREUSE\b/i.test(transcript),
    finalMessage: messages.at(-1) || null,
  };
}

mkdirSync(output, { recursive: true });
const results = [];
const worktreeBefore = worktreeIdentity();
for (const test of cases) {
  const started = performance.now();
  const providerArgs = provider === 'ollama'
    ? ['--oss', '--local-provider', 'ollama', '--model', model]
    : model ? ['--model', model] : [];
  const run = spawnSync(process.execPath, [codex,
    'exec', ...providerArgs,
    '--ephemeral', '--ignore-user-config', '--ignore-rules',
    ...(unsafeExecution ? ['--dangerously-bypass-approvals-and-sandbox'] : ['--sandbox', 'read-only']),
    '--cd', repository, '--json', test.prompt,
  ], { encoding: 'utf8', timeout: 8 * 60 * 1000, maxBuffer: 32 * 1024 * 1024 });
  const wallMs = performance.now() - started;
  writeFileSync(path.join(output, `${test.id}.jsonl`), run.stdout || '');
  writeFileSync(path.join(output, `${test.id}.stderr.txt`), run.stderr || String(run.error || ''));
  results.push(summarize(test, run, wallMs));
}
const worktreeAfter = worktreeIdentity();

const baseline = results[0], compiled = results[1];
const summary = {
  schema: 'indro.fresh-consumer-recipe-assay/v1',
  generatedAt: new Date().toISOString(),
  separation: {
    consumerReceivedOriginatingTranscript: false,
    consumerReadCompilerState: false,
    sharedInputs: ['repository', 'objective', 'model', 'sandbox'],
    treatmentOnlyInput: 'one compiled command recipe',
  },
  environment: { repository, provider, model: model || 'provider-default', sandbox: unsafeExecution ? 'bypassed-with-status-guard' : 'read-only', recipeCommand },
  worktree: { before: worktreeBefore, after: worktreeAfter, changed: worktreeBefore !== worktreeAfter },
  results,
  comparison: {
    wallMsDelta: compiled.wallMs - baseline.wallMs,
    inputTokenDelta: compiled.inputTokens === null || baseline.inputTokens === null ? null : compiled.inputTokens - baseline.inputTokens,
    outputTokenDelta: compiled.outputTokens === null || baseline.outputTokens === null ? null : compiled.outputTokens - baseline.outputTokens,
    toolEventDelta: compiled.toolEvents - baseline.toolEvents,
    compiledEstablishedContract: compiled.processExitCode === 0 && compiled.reportedNativeContract,
    baselineEstablishedContract: baseline.processExitCode === 0 && baseline.reportedNativeContract,
    experimentAccepted: worktreeBefore === worktreeAfter,
  },
  limitations: [
    'One paired trial is directional evidence, not a statistically powered result.',
    ...(provider === 'ollama' ? ['The local model reports fallback metadata warnings in this Codex version.'] : []),
    unsafeExecution
      ? 'The nested sandbox was bypassed after policy-blocked controls; unchanged Git porcelain identity is the mutation guard.'
      : 'Read-only sandbox prevents source mutation but may constrain procedures that require new build outputs.',
  ],
};
writeFileSync(path.join(output, 'summary.json'), `${JSON.stringify(summary, null, 2)}\n`);
console.log(JSON.stringify(summary, null, 2));
