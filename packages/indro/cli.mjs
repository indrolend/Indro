#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));
const [command, ...args] = process.argv.slice(2);

const HELP = `Indro · verified capability router

  indro plan "<objective>" [--json]  explain the cheapest verified route
  indro do "<objective>" [--json]    execute or safely reuse that route
  indro compile <transcripts...> --output <skill-directory>
  indro lang <source> [--eval | --specialize]
  indro verify-footing --fixture NAME --runtime PATH --runtime-sha256 SHA [--rule PATH] [--audit]
  indro evidence <id>                inspect retained local evidence

Indro uses native commands first, verifies their observations, reuses only
current evidence, and escalates when no retained capability proves the claim.`;

function python(script, forwarded) {
  const candidates = process.platform === 'win32'
    ? [['py', ['-3']], ['python', []]]
    : [['python3', []], ['python', []]];
  for (const [executable, prefix] of candidates) {
    const result = spawnSync(executable, [...prefix, script, ...forwarded], { stdio: 'inherit' });
    if (!result.error || result.error.code !== 'ENOENT') return result.status ?? 1;
  }
  console.error('INDRO_ERROR Python 3 is required for language compilation and proof planning.');
  return 2;
}

if (command === 'help' || command === '--help' || command === '-h') {
  console.log(HELP);
} else if ((command === 'plan' || command === 'do') && args.length >= 1) {
  const { runRouteCli } = await import('./objective-resolution.mjs');
  const json = args.includes('--json');
  const objective = args.find((value) => value !== '--json');
  process.exitCode = await runRouteCli(['--intent', objective, ...(command === 'do' ? ['--execute'] : []), ...(json ? ['--json'] : [])]);
} else if (command === 'evidence' && args.length === 1) {
  const { runWorkbench } = await import('./workbench.mjs');
  process.exitCode = await runWorkbench(['evidence', args[0]]);
} else if (command === 'compile') {
  const { runCompileCli } = await import('./recipe-compiler.mjs');
  process.exitCode = await runCompileCli(args);
} else if (command === 'lang') {
  process.exitCode = python(path.join(here, 'indro_lang.py'), args);
} else if (command === 'verify-footing') {
  const { runFootingCli } = await import('./footing-verify.mjs');
  process.exitCode = runFootingCli(args);
} else if (command === 'proof-plan') {
  process.exitCode = python(path.join(here, 'indro_proof.py'), args);
} else if (command === 'work') {
  const { runWorkbench } = await import('./workbench.mjs');
  process.exitCode = await runWorkbench(args);
} else if (command === 'app') {
  const { runAppCli } = await import('./uai/cli.mjs');
  process.exitCode = await runAppCli(args);
} else if (command === 'fl') {
  const { runFlCli } = await import('./fl/cli.mjs');
  process.exitCode = await runFlCli(args);
} else if (command === 'paint') {
  const { runPaintCli } = await import('./paint/cli.mjs');
  process.exitCode = await runPaintCli(args);
} else if (command === 'capability') {
  const { runCapabilityCli } = await import('./capability/cli.mjs');
  process.exitCode = await runCapabilityCli(args);
} else if (command === 'development') {
  const { runDevelopmentCli } = await import('./development/cli.mjs');
  process.exitCode = await runDevelopmentCli(args);
} else if (command === 'verify-native') {
  const { runNativeCli } = await import('./native-verify.mjs');
  process.exitCode = runNativeCli(args);
} else if (command === 'godot') {
  if (args[0] !== 'replay') {
    console.error('INDRO_ERROR godot currently supports replay only.');
    process.exitCode = 2;
  } else {
    const { runGodotCli } = await import('./godot-replay.mjs');
    process.exitCode = await runGodotCli(args);
  }
} else if (command === 'ndra') {
  const scoped = args[0] === 'repo' && args.includes('--workspace') && args.includes('--output');
  const selfTest = args.length === 2 && args[0] === 'repo' && args[1] === '--self-test';
  if (!scoped && !selfTest) {
    console.error('INDRO_ERROR ndra repo requires --workspace PATH and --output PATH (or --self-test).');
    process.exitCode = 2;
  } else {
    process.exitCode = python(path.join(here, 'tools', 'ndra_repo_gauntlet.py'), args.slice(1));
  }
} else if (command === 'run' && args[0] === '--objective' && args.length === 2) {
  const { runObjectiveCli } = await import('./objective-resolution.mjs');
  process.exitCode = await runObjectiveCli(args[1]);
} else if (command === 'route') {
  const { runRouteCli } = await import('./objective-resolution.mjs');
  process.exitCode = await runRouteCli(args);
} else if (command === 'language-test') {
  process.exitCode = python(path.join(here, 'tools', 'test-all.py'), args);
} else {
  await import('../commandhud/cli.mjs');
}
