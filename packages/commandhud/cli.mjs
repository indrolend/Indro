#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { runNdra } from './ndra.mjs';
import { agentSession, discardAgentWorkspace, discoverAgentHarnesses, discoverProjects, doctor, formatPacket, formatRepositoryCommandImpact, formatRepositoryCommandProof, resolveProject, gitSnapshot, repositoryCommandImpact, repositoryCommandProof, repositoryCurrency, repositoryTree, diffRunEvidence, discoverCapabilities, discoverCommands, lintRepository, listAgentSessions, runAgentRequest, runCommand, runRepositoryCommand, searchRepository, buildCurrentOperationContext, filesystemIdentity, inspectRuntimeAuthority, lastRun, listRuns, classifyRunEvidenceIntegrity, observeWindowsService, planWindowsServiceReset, projectRunEvidence, recordFilesystemComparison, repeatedOperationSequences, runById, fetchUpdate, continuation, setWorkingValue, startDetachedAgent, stopAgentSession, storageInventory, undoOperation, undoPlan, workingValue, workflowView, buildWorkflowPacket, currentState } from './core.mjs';

const HELP = `Indro · CommandHUD execution and evidence
Run from any Git repository:
  hud shell                         plain terminal + compact clipboard result
  hud tui                           fixed terminal UI + compact clipboard result
  hud run -- <command>              record one command and print a compact packet
  hud state [--json]                current repository and last-operation state
  hud doctor [--json]               bounded environment and repository probes
  hud search <query> [scope]        recorded ripgrep search
  hud lint                          run the repository-declared lint authority
  hud tools                         discovered tools and repository commands
  hud repository-command <name>    run a repository-owned typed command
  hud proof <name>                 reuse current successful evidence without executing
  hud impact <name>                inspect retained stage evidence against current paths
  hud projects|agents [--json]     discover verified projects or trusted harnesses
  hud agent-start|show|ls|stop ... typed local-agent lifecycle and evidence

Retained evidence (never reruns the command):
  hud storage [--json]              read-only evidence usage and integrity inventory
  hud output [--follow]              plain latest command output
  hud history [count]
  hud sequences [history-count]     report repeated adjacent operations; never executes
  hud handoff [--copy]
  hud raw|head|tail <run> [count]
  hud find <run> <pattern>
  hud around <run> <pattern> [lines]
  hud diff <run-a> <run-b>
  hud copy <run>

Safety and authority:
  hud runtime                       executing/source authority and duplicate check
  hud undo-plan <run>               inspect whether a worktree reversal is safe
  hud undo <run>                    apply an evidence-backed worktree reversal
  hud file-identity <path>
  hud compare-files <left> <right>

Other clients:
  hud desktop                       Windows Repository Map application
  hud serve                         loopback typed-operation server
Use --root <path> to select an explicit Git repository.`;

function parse(argv) {
  const args = [...argv];
  let leadingRoot = null;
  if (args[0] === '--root') {
    if (!args[1] || args[1].startsWith('--')) throw new Error('--root requires a value.');
    leadingRoot = args[1];
    args.splice(0, 2);
  }
  const options = { copy: false, quiet: false, root: leadingRoot, shell: null, animation: true, tui: false, objective: null, request: null, requestB64: null, stdinFile: null, workflowId: null, workflowName: null, stage: null, stageIndex: null, stageCount: null, json: false, host: '127.0.0.1', port: 8765, agent: 'codex/local', expectedHead: null, detach: false, follow: false };
  const command = args.shift() || 'context';
  const positionals = [];
  const usedOptions = new Set(leadingRoot === null ? [] : ['root']);
  const optionValue = (name, index) => {
    if (index + 1 >= args.length || args[index + 1].startsWith('--')) throw new Error(`${name} requires a value.`);
    usedOptions.add(name.slice(2));
    return args[index + 1];
  };
  for (let index = 0; index < args.length; index++) {
    const value = args[index];
    if (value === '--') { positionals.push(...args.slice(index + 1)); break; }
    if (value === '--copy' || value === '--copy-packet') { options.copy = true; usedOptions.add('copy'); }
    else if (value === '--no-animation') { options.animation = false; usedOptions.add('animation'); }
    else if (value === '--plain') { options.tui = false; usedOptions.add('tui'); }
    else if (value === '--tui') { options.tui = true; usedOptions.add('tui'); }
    else if (value === '--quiet') { options.quiet = true; usedOptions.add('quiet'); }
    else if (value === '--follow') { options.follow = true; usedOptions.add('follow'); }
    else if (value === '--detach') { options.detach = true; usedOptions.add('detach'); }
    else if (value === '--json') { options.json = true; usedOptions.add('json'); }
    else if (value === '--lan') { options.host = '0.0.0.0'; usedOptions.add('host'); }
    else if (value === '--host') { options.host = optionValue(value, index); index++; }
    else if (value === '--port') { options.port = Number(optionValue(value, index)); index++; }
    else if (value === '--root' || value === '--shell' || value === '--objective' || value === '--request' || value === '--agent') { options[value.slice(2)] = optionValue(value, index); index++; }
    else if (value === '--expected-head') { options.expectedHead = optionValue(value, index); index++; }
    else if (value === '--stdin-file') { options.stdinFile = optionValue(value, index); index++; }
    else if (value === '--request-b64') { options.requestB64 = optionValue(value, index); index++; }
    else if (value === '--workflow-id') { options.workflowId = optionValue(value, index); index++; }
    else if (value === '--workflow-name') { options.workflowName = optionValue(value, index); index++; }
    else if (value === '--stage') { options.stage = optionValue(value, index); index++; }
    else if (value === '--stage-index') { options.stageIndex = Number(optionValue(value, index)); index++; }
    else if (value === '--stage-count') { options.stageCount = Number(optionValue(value, index)); index++; }
    else if ((command === 'objective' || command === 'frontier') && value === '--clear') positionals.push(value);
    else if (value.startsWith('-')) throw new Error(`Unknown hud option: ${value}`);
    else if (command === 'run') { positionals.push(...args.slice(index)); break; }
    else positionals.push(value);
  }
  return { command, args: positionals, options, usedOptions };
}

function validateCommandOptions(command, args, options, usedOptions) {
  const rootJson = new Set(['root', 'json']);
  const routes = {
    runtime: rootJson, storage: rootJson, context: rootJson, status: rootJson, state: rootJson, doctor: rootJson,
    tree: rootJson, 'file-identity': rootJson, 'compare-files': rootJson, service: rootJson,
    'service-reset-plan': rootJson, search: rootJson, proof: rootJson, impact: rootJson,
    'undo-plan': rootJson, continue: rootJson, objective: rootJson, frontier: rootJson,
    tools: rootJson, last: rootJson, history: rootJson, sequences: rootJson,
    agents: rootJson, projects: rootJson, 'agent-show': rootJson, 'agent-ls': rootJson,
    'agent-stop': rootJson, 'agent-discard': rootJson,
    'agent-start': new Set(['root', 'quiet', 'json', 'agent', 'expected-head', 'detach']),
    output: new Set(['root', 'follow']), raw: rootJson, head: rootJson, tail: rootJson, find: rootJson, around: rootJson,
    diff: rootJson, copy: rootJson, update: rootJson,
    desktop: new Set(['root']),
    serve: new Set(['root', 'host', 'port']),
    shell: new Set(['root', 'shell', 'animation', 'tui']),
    tui: new Set(['root', 'shell', 'animation']),
    'repository-command': new Set(['root', 'quiet', 'json']),
    lint: new Set(['root', 'quiet', 'json']),
    undo: new Set(['root', 'quiet', 'json']),
    handoff: new Set(['root', 'copy', 'json']),
    workflow: new Set(['root', 'copy', 'json']),
    run: new Set(['root', 'copy', 'quiet', 'json', 'objective', 'request', 'request-b64', 'stdin-file', 'workflow-id', 'workflow-name', 'stage', 'stage-index', 'stage-count']),
    packet: new Set(['root', 'copy']),
    open: new Set(['root']),
  };
  const allowed = routes[command];
  if (!allowed) return;
  const unsupported = [...usedOptions].filter((option) => !allowed.has(option));
  if (unsupported.length) throw new Error(`hud ${command} does not support --${unsupported[0]}.`);

  const argumentLimits = {
    runtime: [0, 0], storage: [0, 0], context: [0, 0], status: [0, 0], state: [0, 0], doctor: [0, 0],
    tree: [0, 0], 'file-identity': [1, 1], 'compare-files': [2, 2], service: [1, 1],
    'service-reset-plan': [1, 1], desktop: [0, 0], serve: [0, 0], shell: [0, 0], tui: [0, 0],
    search: [1, 2], 'repository-command': [1, 1], proof: [1, 1], impact: [1, 1], lint: [0, 0],
    'undo-plan': [1, 1], undo: [1, 1], handoff: [0, 0], continue: [0, 0], tools: [0, 0],
    run: [1, Infinity], last: [0, 0], packet: [0, 0], workflow: [1, 1], history: [0, 1],
    agents: [0, 0], projects: [0, 0], 'agent-start': [1, Infinity], 'agent-show': [1, 1], 'agent-ls': [0, 1],
    'agent-stop': [1, 1], 'agent-discard': [1, 1],
    output: [0, 0], sequences: [0, 1], raw: [1, 1], head: [1, 2], tail: [1, 2], find: [2, Infinity],
    around: [2, 3], diff: [2, 2], copy: [1, 1], update: [0, 0], open: [0, 1],
  };
  const [minimum, maximum] = argumentLimits[command] || [0, Infinity];
  if (args.length < minimum) throw new Error(`hud ${command} requires ${minimum === 1 ? 'an argument' : `${minimum} arguments`}.`);
  if (args.length > maximum) throw new Error(`hud ${command} accepts at most ${maximum} positional argument${maximum === 1 ? '' : 's'}.`);
  if (command === 'open' && args[0] && !['stdout', 'stderr', 'record'].includes(args[0])) throw new Error('hud open accepts only stdout, stderr, or record.');
  if (usedOptions.has('stage-index') && (!Number.isInteger(options.stageIndex) || options.stageIndex < 0)) throw new Error('--stage-index requires a non-negative integer.');
  if (usedOptions.has('stage-count') && (!Number.isInteger(options.stageCount) || options.stageCount < 0)) throw new Error('--stage-count requires a non-negative integer.');
  if (usedOptions.has('request') && usedOptions.has('request-b64')) throw new Error('hud run accepts either --request or --request-b64, not both.');
  const workflowDetails = ['workflow-name', 'stage', 'stage-index', 'stage-count'];
  if (!usedOptions.has('workflow-id') && workflowDetails.some((option) => usedOptions.has(option))) throw new Error('hud run workflow details require --workflow-id.');
  if (usedOptions.has('copy') && usedOptions.has('json')) throw new Error(`hud ${command} does not combine --copy with --json.`);
}

function printObject(object) {
  for (const [key, value] of Object.entries(object)) {
    const rendered = value !== null && typeof value === 'object' ? JSON.stringify(value) : value;
    console.log(`${key.replace(/([a-z])([A-Z])/g, '$1_$2').toUpperCase()}=${rendered}`);
  }
}

function copy(text) {
  const tool = process.platform === 'win32' ? ['clip.exe', []]
    : process.platform === 'darwin' ? ['pbcopy', []] : ['sh', ['-c', 'command -v wl-copy >/dev/null && wl-copy || xclip -selection clipboard']];
  const result = spawnSync(tool[0], tool[1], { input: text, encoding: 'utf8', windowsHide: true });
  if (result.status !== 0) throw new Error('Clipboard tool is unavailable. Packet was still printed.');
}

function printEvidenceProjection(value) {
  console.log(`RUN ${value.runId}`);
  console.log(`STATUS ${value.status.toUpperCase()} exit=${value.exitCode}`);
  console.log(`COMMAND ${value.command}`);
  for (const stream of value.streams) {
    console.log(`\n${stream.stream.toUpperCase()}${stream.matchCount === undefined ? '' : ` matches=${stream.matchCount}`}`);
    if (value.mode === 'raw') process.stdout.write(stream.content.endsWith('\n') || !stream.content ? stream.content : `${stream.content}\n`);
    else for (const line of stream.lines) console.log(`${line.number}: ${line.text}`);
    if (stream.truncated) console.log(`[bounded: additional matching context retained in raw evidence]`);
  }
}

function formatBytes(value) {
  const units = ['B', 'KiB', 'MiB', 'GiB', 'TiB'];
  let amount = Number(value) || 0;
  let unit = 0;
  while (amount >= 1024 && unit < units.length - 1) { amount /= 1024; unit++; }
  return `${amount >= 100 || unit === 0 ? amount.toFixed(0) : amount.toFixed(1)} ${units[unit]}`;
}

function printStorage(value) {
  console.log('COMMANDHUD_STORAGE');
  console.log(`STORE ${value.store}`);
  console.log(`TOTAL ${formatBytes(value.totalBytes)} files=${value.fileCount} runs=${value.runCount} projects=${value.projectCount}`);
  console.log(`INTEGRITY VERIFIED=${value.integrity.VERIFIED} UNKNOWN=${value.integrity.UNKNOWN} MISSING=${value.integrity.MISSING} CORRUPT=${value.integrity.CORRUPT}`);
  console.log(`REVERSIBLE ${value.reversibleRuns}`);
  console.log(`BENCHMARK_SCALE ${formatBytes(value.benchmarkScale.bytes)} runs=${value.benchmarkScale.runCount} threshold=${formatBytes(value.benchmarkScale.thresholdBytes)}`);
  if (value.oldest) console.log(`OLDEST ${value.oldest.startedAt} ${value.oldest.project} run:${value.oldest.runId}`);
  if (value.newest) console.log(`NEWEST ${value.newest.startedAt} ${value.newest.project} run:${value.newest.runId}`);
  console.log('PROJECTS');
  for (const item of value.projects) console.log(`${formatBytes(item.bytes)} runs=${item.runs} files=${item.files} ${item.project}`);
  console.log('LARGEST_RUNS');
  for (const item of value.largestRuns) console.log(`${formatBytes(item.bytes)} raw=${formatBytes(item.rawBytes)} integrity=${item.integrity} ${item.project} run:${item.runId}`);
}

async function context(project, json) {
  const [git, capabilities] = await Promise.all([gitSnapshot(project.root), discoverCapabilities()]);
  const tools = Object.fromEntries(Object.entries(capabilities).map(([name, capability]) => [name, capability.version || capability.state]));
  let update;
  try { update = await fetchUpdate(project); } catch (error) { update = { status: 'unknown', error: error.message }; }
  const previous = lastRun(project);
  const value = {
    project: project.identity.id, root: project.root, branch: git.branch, head: git.head,
    upstream: git.upstream || 'none', dirty: git.dirty, ahead: git.ahead ?? 'unknown', behind: git.behind ?? 'unknown',
    platform: process.platform === 'win32' ? 'windows-x64' : `${process.platform}-${process.arch}`,
    tools, capabilities, commands: discoverCommands(project.root), distribution: update,
    lastRun: previous ? { id: previous.id, objective: previous.objective || previous.command, status: previous.status } : null,
    frontier: previous?.packet?.FRONTIER || 'select the first bounded objective',
  };
  if (json) return console.log(JSON.stringify(value, null, 2));
  printObject({ PROJECT: value.project, ROOT: value.root, BRANCH: value.branch, HEAD: value.head, UPSTREAM: value.upstream, DIRTY: value.dirty, PLATFORM: value.platform });
  console.log('TOOLS'); for (const [name, version] of Object.entries(tools)) console.log(`${name}=${version}`);
  const contextCommands = new Set(['npm:test', 'npm:hud:test', 'npm:build:web', 'assets', 'native-tests', 'multiplayer', 'multiplayer-dry-deploy']);
  console.log('PROJECT_COMMANDS'); for (const item of value.commands.filter((entry) => contextCommands.has(entry.name))) console.log(`${item.name}=${item.command}`);
  console.log('DISTRIBUTION'); printObject({ channel: project.identity.channel, remote_commit: update.remoteCommit || 'unknown', status: update.status });
  if (previous) { console.log('LAST_RUN'); printObject({ objective: previous.objective || previous.command, result: previous.status.toUpperCase() }); }
  console.log(`FRONTIER=${value.frontier}`);
}

function renderContinue(value) {
  console.log('STATUS=PASS');
  printObject({ project: value.project.id, root: value.project.root, branch: value.project.branch });
  console.log('CURRENT');
  printObject({ head: value.currency.head, worktree: value.currency.worktreeFingerprint, dirty: value.currency.dirty });
  const objective = value.workingState.objective;
  const frontier = value.workingState.frontier;
  console.log(`OBJECTIVE=${objective?.value || 'none'}`);
  if (objective) console.log(`OBJECTIVE_CURRENCY=${objective.evidence}`);
  console.log(`FRONTIER=${frontier?.value || 'none'}`);
  if (frontier) console.log(`FRONTIER_CURRENCY=${frontier.evidence}`);
  if (value.lastMeaningfulRun) {
    console.log('LAST_MEANINGFUL_RUN');
    printObject(value.lastMeaningfulRun);
  }
  if (value.lastFailure) {
    console.log('LAST_FAILURE');
    printObject(value.lastFailure);
  }
  console.log('RECENT_EVIDENCE');
  for (const item of value.recentEvidence) console.log(`${item.status} ${item.command} ${item.evidence}`);
  printObject({ current_evidence: value.counts.current, stale_evidence: value.counts.stale, unknown_evidence: value.counts.unknown });
}

async function main() {
  if (process.argv[2] === 'ndra') {
    process.exitCode = await runNdra(process.argv.slice(3));
    return;
  }
  const { command, args, options, usedOptions } = parse(process.argv.slice(2));
  if (['help', '--help', '-h'].includes(command)) {
    console.log(HELP);
    return;
  }
  validateCommandOptions(command, args, options, usedOptions);
  if (command === 'runtime') {
    let selectedProject = null;
    try { selectedProject = await resolveProject({ root: options.root }); }
    catch (error) { if (options.root) throw error; }
    const value = inspectRuntimeAuthority({
      executingPath: fileURLToPath(import.meta.url), project: selectedProject,
    });
    process.exitCode = value.status === 'CURRENT' ? 0 : value.status === 'UNKNOWN' ? 2 : 1;
    if (options.json) return console.log(JSON.stringify(value, null, 2));
    console.log(`COMMANDHUD_RUNTIME ${value.status}`);
    printObject({ executing: value.executing.path, executing_role: value.executing.role, source: value.source?.cli.path || 'unknown', same_bytes: value.sameBytes ?? 'unknown' });
    if (value.sourceCandidates.length > 1) {
      console.log('SOURCE_CANDIDATES');
      for (const candidate of value.sourceCandidates) console.log(candidate.cli.path);
    }
    if (value.projectCopies.length) {
      console.log('PROJECT_COPIES');
      for (const copy of value.projectCopies) console.log(copy.identity.path);
    }
    return;
  }
  const project = await resolveProject({ root: options.root });
  if (command === 'agents') {
    const value = { agents: await discoverAgentHarnesses() };
    if (options.json) return console.log(JSON.stringify(value, null, 2));
    for (const agent of value.agents) console.log(`${agent.id} ${agent.state.toUpperCase()}${agent.version ? ` ${agent.version}` : ''}`);
    return;
  }
  if (command === 'projects') {
    const value = { projects: await discoverProjects({ store: project.store }) };
    if (options.json) return console.log(JSON.stringify(value, null, 2));
    for (const item of value.projects) console.log(`${item.id} ${item.branch} ${item.head.slice(0, 7)} ${item.dirty ? 'dirty' : 'clean'} ${item.name}`);
    return;
  }
  if (command === 'agent-start') {
    const objective = args.join(' ').trim();
    if (options.detach) {
      const value = await startDetachedAgent(project, objective, { agent: options.agent, expectedHead: options.expectedHead });
      if (options.json) console.log(JSON.stringify(value, null, 2));
      else printObject({ session: value.id, status: value.status, agent: value.agent, base_sha: value.baseSha, worktree: value.worktree, evidence: `run:${value.id}` });
      return;
    }
    const record = await runAgentRequest(project, objective, {
      agent: options.agent, expectedHead: options.expectedHead,
      isolate: true, stream: !options.quiet && !options.json, origin: 'cli-argv',
    });
    const value = agentSession(project, record.id);
    if (options.json) console.log(JSON.stringify(value, null, 2));
    else printObject({ session: value.id, status: value.status, agent: value.agent, base_sha: value.baseSha, changed_files: value.changedFiles.length, evidence: `run:${value.id}` });
    process.exitCode = record.status === 'pass' ? 0 : record.status === 'cancelled' ? 2 : 1;
    return;
  }
  if (command === 'agent-show') {
    const value = agentSession(project, args[0]);
    if (!value) throw new Error(`Agent session was not found: ${args[0]}`);
    if (options.json) return console.log(JSON.stringify(value, null, 2));
    printObject(value);
    return;
  }
  if (command === 'agent-ls') {
    const limit = args[0] === undefined ? 25 : Number(args[0]);
    const value = { sessions: listAgentSessions(project, limit) };
    if (options.json) return console.log(JSON.stringify(value, null, 2));
    for (const session of value.sessions) console.log(`${session.id} ${session.status} ${session.agent} ${session.objective}`);
    return;
  }
  if (command === 'agent-stop') {
    const value = stopAgentSession(project, args[0]);
    return options.json ? console.log(JSON.stringify(value, null, 2)) : printObject(value);
  }
  if (command === 'agent-discard') {
    const value = await discardAgentWorkspace(project, args[0]);
    return options.json ? console.log(JSON.stringify(value, null, 2)) : printObject(value);
  }
  if (command === 'storage') {
    if (args.length) throw new Error('hud storage does not accept positional arguments.');
    const value = storageInventory(project);
    return options.json ? console.log(JSON.stringify(value, null, 2)) : printStorage(value);
  }
  if (command === 'context' || command === 'status') return context(project, options.json);
  if (command === 'doctor') {
    const value = await doctor(project, { origin: 'cli-argv' });
    if (options.json) console.log(JSON.stringify(value, null, 2));
    else {
      console.log(`DOCTOR ${value.status.toUpperCase()} ${value.passed}/${value.probes.length}`);
      for (const probe of value.probes.filter((item) => item.status !== 'pass')) console.log(`${probe.name} ${probe.status.toUpperCase()} run:${probe.runId}`);
      console.log(`EVIDENCE ${value.probes.map((item) => item.runId).join(',')}`);
    }
    process.exitCode = value.status === 'pass' ? 0 : 1;
    return;
  }
  if (command === 'state') {
    const value = await currentState(project, { compact: !options.json });
    if (options.json) return console.log(JSON.stringify(value, null, 2));
    printObject({
      project: value.project.name,
      cwd: value.cwd.display,
      branch: value.git.branch,
      head: value.git.head.slice(0, 7),
      dirty: value.git.dirty ? `${value.git.changedFiles.length} file${value.git.changedFiles.length === 1 ? '' : 's'}` : 'clean',
      workflow: value.workflow ? `${value.workflow.name} ${value.workflow.currentStage ?? 0}/${value.workflow.stageCount ?? '?'} ${value.workflow.status.toUpperCase()}` : 'none',
      last: value.last ? `${value.last.stage || 'command'} ${value.last.status.toUpperCase()} ${(value.last.durationMs / 1000).toFixed(1)}s` : 'none',
      next: value.next ?? 'none',
      status: value.status.toUpperCase(),
    });
    return;
  }
  if (command === 'tree') {
    const value = await repositoryTree(project.root);
    if (options.json) return console.log(JSON.stringify(value, null, 2));
    printObject({ root: value.root.name, directories: value.directoryCount, files: value.fileCount });
    for (const directory of value.root.directories) {
      console.log(`${directory.path} ${directory.directories.length}d ${directory.files.length}f`);
    }
    return;
  }
  if (command === 'file-identity') {
    if (!args[0]) throw new Error('hud file-identity requires a filesystem path.');
    const value = filesystemIdentity(args[0], { base: project.root });
    if (options.json) return console.log(JSON.stringify(value, null, 2));
    printObject(value);
    return;
  }
  if (command === 'compare-files') {
    if (!args[0] || !args[1]) throw new Error('hud compare-files requires two filesystem paths.');
    const record = await recordFilesystemComparison(project, args[0], args[1], { origin: 'cli-argv' });
    const value = record.operation.comparison;
    if (options.json) return console.log(JSON.stringify({ runId: record.id, status: record.status, operation: record.operation, stdoutPath: record.stdoutPath, stderrPath: record.stderrPath }, null, 2));
    printObject({ status: value?.status || record.status, same_bytes: value?.sameBytes ?? 'unknown' });
    if (value) { console.log('LEFT'); printObject(value.left); console.log('RIGHT'); printObject(value.right); }
    console.log(`RAW run:${record.id}`);
    process.exitCode = record.status === 'pass' ? 0 : record.status === 'blocked' ? 2 : 1;
    return;
  }
  if (command === 'service') {
    if (!args[0]) throw new Error('hud service requires a Windows service name.');
    const record = await observeWindowsService(project, args[0], { origin: 'cli-argv' });
    if (options.json) return console.log(JSON.stringify({ runId: record.id, status: record.status, operation: record.operation, stdoutPath: record.stdoutPath, stderrPath: record.stderrPath }, null, 2));
    const value = record.operation;
    console.log(`SERVICE ${value.name}`);
    console.log(`STATUS ${value.status.toUpperCase()} exit=${value.exitCode}`);
    if (value.observation) printObject({
      state: value.observation.status, display_name: value.observation.displayName,
      start_type: value.observation.startType, can_stop: value.observation.canStop,
      process_id: value.observation.processId, depends_on: value.observation.dependsOn,
      dependents: value.observation.dependents,
    });
    console.log(`RAW run:${record.id}`);
    process.exitCode = record.status === 'pass' ? 0 : record.status === 'blocked' ? 2 : 1;
    return;
  }
  if (command === 'service-reset-plan') {
    if (!args[0]) throw new Error('hud service-reset-plan requires a Windows service name.');
    const record = await planWindowsServiceReset(project, args[0], { origin: 'cli-argv' });
    if (options.json) return console.log(JSON.stringify({ runId: record.id, status: record.status, operation: record.operation, stdoutPath: record.stdoutPath, stderrPath: record.stderrPath }, null, 2));
    const value = record.operation;
    console.log(`SERVICE_RESET_PLAN ${value.name}`);
    console.log(`STATUS ${value.status.toUpperCase()} exit=${value.exitCode}`);
    if (value.plan) printObject({ safe: value.plan.safe, blockers: value.plan.blockers, missing: value.plan.missing, stop_order: value.plan.stop, start_order: value.plan.start });
    console.log('ACTION=PLAN_ONLY');
    console.log(`RAW run:${record.id}`);
    process.exitCode = record.status === 'pass' ? 0 : record.status === 'blocked' ? 2 : 1;
    return;
  }
  if (command === 'desktop') {
    if (process.platform !== 'win32') throw new Error('The current CommandHUD desktop host is Windows-only. Use hud serve on this platform.');
    const { startDesktopHud } = await import('./desktop.mjs');
    const desktop = await startDesktopHud(project);
    console.log(`COMMANDHUD_DESKTOP=${desktop.url}`);
    console.log(`ROOT=${project.root}`);
    console.log(`HOST=${desktop.browser}`);
    if (desktop.recovery.recovered.length) console.log(`RECOVERED_INTERRUPTED=${desktop.recovery.recovered.join(',')}`);
    const stop = () => void desktop.close({ terminateBrowser: true });
    process.once('SIGINT', stop);
    process.once('SIGTERM', stop);
    try { await desktop.wait(); }
    finally {
      process.removeListener('SIGINT', stop);
      process.removeListener('SIGTERM', stop);
    }
    return;
  }
  if (command === 'shell' || command === 'tui') {
    const { startHudShell } = await import('./shell.mjs');
    await startHudShell(project, { shell: options.shell || undefined, visual: options.animation, tui: command === 'tui' ? true : options.tui });
    return;
  }
  if (command === 'serve') {
    if (!Number.isInteger(options.port) || options.port < 0 || options.port > 65535) throw new Error('hud serve requires a valid --port.');
    const { startHudServer } = await import('./server.mjs');
    const running = await startHudServer(project, { host: options.host, port: options.port });
    console.log(`HUD_URL=http://${running.host}:${running.port}/`);
    console.log(`ROOT=${project.root}`);
    console.log('MODE=TYPED_OPERATIONS');
    if (running.recovery.recovered.length) console.log(`RECOVERED_INTERRUPTED=${running.recovery.recovered.join(',')}`);
    return;
  }
  if (command === 'search') {
    const query = args[0];
    const scope = args[1] || '.';
    const record = await searchRepository(project, query, scope, { origin: 'cli-argv' });
    if (options.json) {
      console.log(JSON.stringify({
        runId: record.id, status: record.status, operation: record.operation,
        stdoutPath: record.stdoutPath, stderrPath: record.stderrPath,
        currency: record.currencyAfter,
      }, null, 2));
    } else {
      const result = record.operation;
      console.log(`SEARCH ${result.query}`);
      console.log(`SCOPE ${result.scope}`);
      console.log(`TOOL ${result.tool}${result.toolAvailable ? '' : ' unavailable'}`);
      console.log(`COMMAND ${result.command}`);
      console.log(`MATCHES ${result.matchCount}`);
      console.log(`FILES ${result.fileCount}`);
      for (const file of result.files) console.log(`${file.path} ${file.count} lines=${file.lines.join(',')}`);
      console.log(`RAW run:${record.id}`);
    }
    process.exitCode = record.status === 'pass' ? 0 : record.status === 'blocked' ? 2 : 1;
    return;
  }
  if (command === 'repository-command') {
    const name = args[0];
    if (!name) throw new Error('hud repository-command requires a discovered command name.');
    const record = await runRepositoryCommand(project, name, { stream: !options.quiet && !options.json, origin: 'cli-argv' });
    if (options.json) {
      console.log(JSON.stringify({
        runId: record.id, status: record.status, operation: record.operation,
        presentation: record.presentation,
        stdoutPath: record.stdoutPath, stderrPath: record.stderrPath,
        currency: record.currencyAfter,
      }, null, 2));
    } else {
      const result = record.operation;
      console.log(`REPOSITORY_COMMAND ${result.name}`);
      console.log(`COMMAND ${result.command}`);
      console.log(`STATUS ${result.status.toUpperCase()}`);
      console.log(`DURATION ${result.durationMs}ms`);
      if (result.summary.length) console.log(`SUMMARY ${result.summary.join('; ')}`);
      console.log(`RAW run:${record.id}`);
    }
    process.exitCode = record.status === 'pass' ? 0 : record.status === 'blocked' ? 2 : 1;
    return;
  }
  if (command === 'proof') {
    const name = args[0];
    if (!name || args.length !== 1) throw new Error('hud proof requires exactly one discovered repository command name.');
    const proof = await repositoryCommandProof(project, name);
    if (options.json) console.log(JSON.stringify(proof, null, 2));
    else console.log(formatRepositoryCommandProof(proof));
    process.exitCode = proof.state === 'CURRENT' ? 0 : proof.state === 'STALE' ? 1 : 2;
    return;
  }
  if (command === 'impact') {
    const name = args[0];
    if (!name || args.length !== 1) throw new Error('hud impact requires exactly one discovered repository command name.');
    const impact = await repositoryCommandImpact(project, name);
    if (options.json) console.log(JSON.stringify(impact, null, 2));
    else console.log(formatRepositoryCommandImpact(impact));
    process.exitCode = impact.state === 'CURRENT' ? 0 : impact.state === 'STALE' ? 1 : 2;
    return;
  }
  if (command === 'lint') {
    if (args.length) throw new Error('hud lint does not accept command text or undeclared arguments.');
    const record = await lintRepository(project, { stream: !options.quiet && !options.json, origin: 'cli-argv' });
    if (options.json) {
      console.log(JSON.stringify({
        runId: record.id, status: record.status, operation: record.operation,
        presentation: record.presentation, stdoutPath: record.stdoutPath, stderrPath: record.stderrPath,
        currency: record.currencyAfter,
      }, null, 2));
    } else {
      const result = record.operation;
      console.log(`LINT ${result.status.toUpperCase()}`);
      console.log(`AUTHORITY ${result.authority}`);
      console.log(`COMMAND ${result.displayCommand}`);
      console.log(`DIAGNOSTICS ${result.diagnosticCount}`);
      console.log(`FILES ${result.fileCount}`);
      for (const marker of result.markers) {
        const fields = Object.entries(marker.fields).map(([key, value]) => `${key}=${value}`).join(' ');
        console.log(`MARKER ${marker.event}=${marker.status}${fields ? ` ${fields}` : ''}`);
      }
      for (const diagnostic of result.diagnostics.slice(0, 100)) console.log(`${diagnostic.path}:${diagnostic.line}:${diagnostic.column} ${diagnostic.severity}${diagnostic.code ? ` ${diagnostic.code}` : ''} ${diagnostic.message}`);
      console.log(`RAW run:${record.id}`);
    }
    process.exitCode = record.status === 'pass' ? 0 : record.status === 'blocked' ? 2 : 1;
    return;
  }
  if (command === 'undo-plan') {
    const runId = args[0];
    if (!runId) throw new Error('hud undo-plan requires a recorded run ID.');
    const plan = await undoPlan(project, runId);
    if (options.json) return console.log(JSON.stringify(plan, null, 2));
    printObject({ run: plan.runId, state: plan.state, files: plan.fileCount, reason: plan.reason });
    for (const path of plan.paths) console.log(path);
    return;
  }
  if (command === 'undo') {
    const runId = args[0];
    if (!runId) throw new Error('hud undo requires a recorded run ID.');
    const record = await undoOperation(project, runId, { stream: !options.quiet && !options.json, origin: 'cli-argv' });
    if (options.json) return console.log(JSON.stringify({
      runId: record.id, status: record.status, operation: record.operation,
      stdoutPath: record.stdoutPath, stderrPath: record.stderrPath, currency: record.currencyAfter,
    }, null, 2));
    console.log(`UNDO ${record.operation.targetRunId}`);
    console.log(`STATUS ${record.status.toUpperCase()}`);
    console.log(`FILES ${record.operation.fileCount}`);
    for (const path of record.operation.paths) console.log(path);
    console.log(`RAW run:${record.id}`);
    return;
  }
  if (command === 'handoff') {
    const record = lastRun(project);
    if (!record) throw new Error('No recorded run exists for this project.');
    const context = await buildCurrentOperationContext(project, record);
    if (options.json) return console.log(JSON.stringify({ runId: record.id, ...context }, null, 2));
    const handoff = context.handoff;
    console.log(handoff);
    if (options.copy) copy(handoff);
    return;
  }
  if (command === 'continue') {
    const value = await continuation(project);
    return options.json ? console.log(JSON.stringify(value, null, 2)) : renderContinue(value);
  }
  if (command === 'objective' || command === 'frontier') {
    if (args[0] === '--clear') setWorkingValue(project, command, null, await repositoryCurrency(project.root, project.identity.id));
    else if (args.length) setWorkingValue(project, command, args.join(' '), await repositoryCurrency(project.root, project.identity.id));
    const value = workingValue(project, command);
    return options.json ? console.log(JSON.stringify(value, null, 2)) : console.log(`${command.toUpperCase()}=${value?.value || 'none'}`);
  }
  if (command === 'tools') {
    const capabilities = await discoverCapabilities();
    const tools = Object.fromEntries(Object.entries(capabilities).map(([name, capability]) => [name, capability.version || capability.state]));
    const value = { tools, capabilities, commands: discoverCommands(project.root) };
    return options.json ? console.log(JSON.stringify(value, null, 2)) : (console.log('TOOLS'), printObject(value.tools), console.log('PROJECT_COMMANDS'), value.commands.forEach((item) => console.log(`${item.name}=${item.command}`)));
  }
  if (command === 'run') {
    const request = options.requestB64
      ? Buffer.from(options.requestB64, 'base64').toString('utf16le')
      : options.request;
    const workflow = options.workflowId ? {
      id: options.workflowId,
      name: options.workflowName,
      stage: options.stage,
      index: Number.isInteger(options.stageIndex) ? options.stageIndex : null,
      count: Number.isInteger(options.stageCount) ? options.stageCount : null,
    } : null;
    const record = await runCommand(project, args, {
      stdin: options.stdinFile ? readFileSync(options.stdinFile) : null,
      objective: options.objective, request, workflow,
      stream: !options.quiet && !options.json, origin: 'cli-argv', shell: false,
      operationIdentity: { type: 'argv-command', argv: [...args], cwd: project.root },
      operationReducer: ({ exitCode, command, record: value }) => ({
        type: 'argv-command', argv: [...args], displayCommand: command, command,
        exitCode, status: value.status, durationMs: value.durationMs, cwd: value.cwd,
        summary: [...value.reduction.summary],
      }),
    });
    if (options.json) {
      console.log(JSON.stringify({
        runId: record.id, status: record.status, operation: record.operation,
        presentation: record.presentation, packet: record.packet,
        stdoutPath: record.stdoutPath, stderrPath: record.stderrPath,
        currency: record.currencyAfter,
      }, null, 2));
      process.exitCode = record.exitCode === 0 ? 0 : record.status === 'blocked' ? 2 : 1;
      return;
    }
    const packet = formatPacket(record.packet);
    const view = record.presentation;
    const recentRuns = listRuns(project, 1000);
    const sequence = recentRuns.findIndex((run) => run.id === record.id);
    const number = sequence < 0 ? record.id : recentRuns.length - sequence;
    const useColor = process.stdout.isTTY && !process.env.NO_COLOR;
    const paint = (value, code) => useColor ? `\x1b[${code}m${value}\x1b[0m` : value;
    const resultColor = view.status === 'pass' ? 32 : view.status === 'blocked' ? 33 : 31;
    console.log(paint(`\n========== COMMAND ${number} ==========`, 36));
    console.log(paint(`========== ${view.status.toUpperCase()} ${number} ==========`, resultColor));
    console.log(`RUN=${record.id}`);
    console.log(`DURATION=${(view.durationMs / 1000).toFixed(1)}s`);
    console.log(view.request);
    if (view.headline) console.log(view.headline);
    for (const line of view.details) console.log(line);
    console.log('packet ready');
    console.log(packet);
    if (options.copy) copy(packet);
    process.exitCode = record.exitCode === 0 ? 0 : record.status === 'blocked' ? 2 : 1;
    return;
  }
  if (command === 'last' || command === 'packet') {
    const record = lastRun(project);
    if (!record) throw new Error('No recorded run exists for this project.');
    if (command === 'last' && options.json) console.log(JSON.stringify(record, null, 2));
    else if (command === 'last') printObject({ id: record.id, status: record.status, command: record.command, exit_code: record.exitCode, stdout: record.stdoutPath, stderr: record.stderrPath });
    else { const packet = formatPacket(record.packet); console.log(packet); if (options.copy) copy(packet); }
    return;
  }
  if (command === 'workflow') {
    const id = args[0];
    if (!id) throw new Error('hud workflow requires a workflow id.');
    const value = workflowView(project, id);
    if (!value) throw new Error(`No workflow records found for ${id}.`);
    if (options.json) return console.log(JSON.stringify(value, null, 2));
    const packet = buildWorkflowPacket(value);
    console.log(packet);
    if (options.copy) copy(packet);
    return;
  }
  if (command === 'output') {
    let lastDisplayedId = null;
    let initialized = false;
    const seenRunIds = new Set();
    const observedRunIds = new Set();
    const pendingRunIds = new Set();
    let coverageWarned = false;
    let unreadableRunId = null;
    let unreadablePolls = 0;
    let warnedUnreadableRunId = null;
    let unavailableEvidenceRunId = null;
    // Retained command output is evidence, not trusted terminal instructions.
    const inert = (value) => String(value)
      .replaceAll('\r\n', '\n').replaceAll('\r', '\\r').replaceAll('\x1b', '␛')
      .replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f-\x9f]/g,
        (character) => '\\x' + character.charCodeAt(0).toString(16).padStart(2, '0'));
    const showLatest = () => {
      let limit = 30;
      let runs = listRuns(project, limit, { reportUnreadable: true });
      if (options.follow) {
        const coversPrior = () => {
          if (!initialized) return !runs.some((run) => run.status === 'running' || run.status === 'pending');
          const ids = new Set(runs.map((run) => run.id));
          // The project state's lastRunId may be pinned ahead of newer directory IDs.
          const pinned = runs.length > 1 && runs[0].id < runs[1].id ? runs[0].id : null;
          return runs.some((run) => observedRunIds.has(run.id) && run.id !== pinned)
            && [...pendingRunIds].every((id) => ids.has(id));
        };
        while (runs.length === limit && !coversPrior() && limit < 1600) {
          limit = Math.min(limit * 2, 1600);
          runs = listRuns(project, limit, { reportUnreadable: true });
        }
        if (runs.length === limit && !coversPrior() && !coverageWarned) {
          process.stdout.write('OUTPUT COVERAGE UNCERTAIN: retained history exceeds 1600 records; inspect hud history\n');
          coverageWarned = true;
        }
        for (const run of runs) {
          observedRunIds.add(run.id);
          if (run.status === 'running' || run.status === 'pending' || run.status === 'unreadable') {
            pendingRunIds.add(run.id);
          } else pendingRunIds.delete(run.id);
        }
      }
      const completed = runs.filter((run) => run.status !== 'running' && run.status !== 'pending');
      // Initial inspection shows only the latest historical completion.
      // Subsequent polls emit every newly completed run, oldest first.
      let candidates = initialized
        ? completed.filter((run) => !seenRunIds.has(run.id))
        : completed.slice(0, 1);
      if (initialized) {
        // Keep an unreadable newest receipt ahead of older valid evidence.
        if (candidates[0]?.status === 'unreadable') candidates = candidates.slice(0, 1);
        else candidates.sort((left, right) =>
          (Date.parse(right.endedAt || right.startedAt || '') || 0) -
          (Date.parse(left.endedAt || left.startedAt || '') || 0) ||
          right.id.localeCompare(left.id));
      }
      if (!initialized) {
        initialized = true;
        for (const run of completed.slice(1)) seenRunIds.add(run.id);
      }
      const ready = [];
      for (const run of candidates) {
        if (run.status === 'unreadable') {
          unreadablePolls = unreadableRunId === run.id ? unreadablePolls + 1 : 1;
          unreadableRunId = run.id;
          if ((!options.follow || unreadablePolls >= 2) && warnedUnreadableRunId !== run.id) {
            process.stdout.write('OUTPUT EVIDENCE UNAVAILABLE run:' + run.id + ' (unreadable run metadata)\n');
            warnedUnreadableRunId = run.id;
          }
          break;
        }
        if (unreadableRunId === run.id) {
          unreadableRunId = null;
          unreadablePolls = 0;
          warnedUnreadableRunId = null;
        }
        const integrity = classifyRunEvidenceIntegrity(project, run);
        if (integrity === 'MISSING' || integrity === 'CORRUPT') {
          if (unavailableEvidenceRunId !== run.id) {
            unavailableEvidenceRunId = run.id;
            process.stdout.write(`OUTPUT EVIDENCE UNAVAILABLE run:${run.id} (${integrity.toLowerCase()} retained stream)\n`);
          }
          break;
        }
        unavailableEvidenceRunId = null;
        const projection = projectRunEvidence(project, run.id, { mode: 'raw' });
        const content = projection.streams
          .map((stream) => stream.content || '')
          .filter((value) => value.trim().length > 0)
          .join('\n');
        const visible = content ? inert(content) : `(no output) run:${run.id} status:${run.status.toUpperCase()} integrity:${integrity}`;
        ready.push({ run, visible });
        seenRunIds.add(run.id);
      }
      for (const { run, visible } of ready.reverse()) {
        if (run.id !== lastDisplayedId) {
          lastDisplayedId = run.id;
          process.stdout.write((lastDisplayedId && options.follow ? '\n' : '') +
            visible + (visible.endsWith('\n') ? '' : '\n'));
        }
      }
    };
    showLatest();
    if (options.follow) {
      const timer = setInterval(showLatest, 1500);
      process.once('SIGINT', () => { clearInterval(timer); process.exit(0); });
      process.once('SIGTERM', () => { clearInterval(timer); process.exit(0); });
    }
    return;
  }
  if (command === 'history') {
    const runs = listRuns(project, Number(args[0]) || 10);
    if (options.json) return console.log(JSON.stringify(runs, null, 2));
    for (const run of runs) console.log(`${run.id} ${run.status.toUpperCase()} exit=${run.exitCode} ${run.command}`);
    return;
  }
  if (command === 'sequences') {
    const sequences = repeatedOperationSequences(project, args[0] === undefined ? 100 : Number(args[0]));
    if (options.json) return console.log(JSON.stringify({ sequences }, null, 2));
    if (!sequences.length) return console.log('REPEATED_SEQUENCES none');
    for (const [index, item] of sequences.entries()) {
      if (index) console.log('');
      console.log(`REPEATED_SEQUENCE count=${item.count} length=${item.length} pass=${item.passCount} non_pass=${item.nonPassCount}`);
      for (const step of item.sequence) console.log(`  ${step.label}`);
      for (const occurrence of item.occurrences) console.log(`  ${occurrence.outcome.toUpperCase()} runs=${occurrence.runIds.join(',')}`);
    }
    return;
  }
  if (['raw', 'head', 'tail', 'find', 'around'].includes(command)) {
    const runId = args[0];
    if (!runId) throw new Error(`hud ${command} requires a recorded run ID.`);
    const projection = projectRunEvidence(project, runId, command === 'find'
      ? { mode: command, pattern: args.slice(1).join(' ') }
      : command === 'around'
        ? { mode: command, pattern: args[1], context: args[2] }
        : { mode: command, count: args[1] });
    return options.json ? console.log(JSON.stringify(projection, null, 2)) : printEvidenceProjection(projection);
  }
  if (command === 'diff') {
    if (!args[0] || !args[1]) throw new Error('hud diff requires two recorded run IDs.');
    const value = await diffRunEvidence(project, args[0], args[1]);
    if (options.json) return console.log(JSON.stringify(value, null, 2));
    console.log(`RUN_DIFF ${value.leftRunId} -> ${value.rightRunId}`);
    console.log(`DIFFERENT ${value.different}`);
    for (const stream of value.streams) {
      console.log(`\n${stream.stream.toUpperCase()}${stream.different ? ' CHANGED' : ' UNCHANGED'}`);
      if (stream.text) console.log(stream.text);
      if (stream.truncated) console.log('[bounded: complete evidence remains in both runs]');
    }
    return;
  }
  if (command === 'copy') {
    const runId = args[0];
    if (!runId) throw new Error('hud copy requires a recorded run ID.');
    const record = runById(project, runId);
    if (!record) throw new Error(`No recorded run found for ${runId}.`);
    const value = await buildCurrentOperationContext(project, record);
    if (options.json) return console.log(JSON.stringify({ runId: record.id, ...value }, null, 2));
    console.log(value.handoff);
    copy(value.handoff);
    return;
  }
  if (command === 'update') {
    const update = await fetchUpdate(project);
    return options.json ? console.log(JSON.stringify(update, null, 2)) : printObject(update);
  }
  if (command === 'open') {
    const record = lastRun(project);
    if (!record) throw new Error('No recorded run exists for this project.');
    const target = args[0] === 'stderr' ? record.stderrPath : args[0] === 'record' ? record.stdoutPath.replace(/stdout\.log$/, 'run.json') : record.stdoutPath;
    console.log(readFileSync(target, 'utf8'));
    return;
  }
  throw new Error(`Unknown hud command: ${command}`);
}

main().catch((error) => {
  const blocked = /No Git repository|not the verified|No recorded run|Manifest request failed|unusable commit provenance|Clipboard tool is unavailable|hud service(?:-reset-plan)? requires|Windows service observation is available only/i.test(error.message);
  console.error(`${blocked ? 'CAUSE' : 'ERROR'}=${error.message}`);
  console.error(`STATUS=${blocked ? 'BLOCKED' : 'ERROR'}`);
  process.exitCode = blocked ? 2 : 3;
});
