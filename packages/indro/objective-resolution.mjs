import { listRuns, resolveProject } from '../commandhud/core.mjs';
import { discoverGodotReplayWorkflow, recognizesGodotReplayObjective } from './godot-replay.mjs';
import { discoverNativeVerificationWorkflow, recognizesNativeVerificationObjective } from './native-verify.mjs';
import { discoverRepositoryStateWorkflow, recognizesRepositoryStateObjective } from './repository-state.mjs';

export function selectWorkflowCandidate(candidates) {
  return candidates.filter(Boolean).sort((left, right) =>
    right.confidence - left.confidence || left.expectedCostMs - right.expectedCostMs || String(right.evidenceId).localeCompare(String(left.evidenceId)))[0] || null;
}

function routeSummary(candidate, selected) {
  return {
    id: candidate.id,
    controlSurface: 'native-command',
    eligible: true,
    selected: candidate === selected,
    confidence: candidate.confidence,
    expectedCostMs: Number.isFinite(candidate.expectedCostMs) ? candidate.expectedCostMs : null,
    evidenceId: candidate.evidenceId,
    reason: candidate === selected ? 'highest confidence, then lowest observed cost' : 'higher-ranked eligible route selected',
  };
}

function historyWindows(limit) {
  return [...new Set([10, 100, limit].map((value) => Math.min(value, limit)).filter((value) => value > 0))].sort((a, b) => a - b);
}

async function discoverFromHistory(objective, project, dependencies) {
  const discoverGodot = dependencies.discoverGodot || discoverGodotReplayWorkflow;
  const discoverNative = dependencies.discoverNative || discoverNativeVerificationWorkflow;
  const discoverRepository = dependencies.discoverRepository || discoverRepositoryStateWorkflow;
  const suppliedRecords = dependencies.records;
  if (suppliedRecords) return [
    await discoverGodot(objective, { ...dependencies, projectRoot: project.root, records: suppliedRecords }),
    discoverNative(objective, { projectRoot: project.root, records: suppliedRecords }),
    discoverRepository(objective, { ...dependencies, project, projectRoot: project.root, records: suppliedRecords }),
  ];

  const customDiscovery = dependencies.discoverGodot || dependencies.discoverNative || dependencies.discoverRepository;
  const needsGodot = customDiscovery || recognizesGodotReplayObjective(objective);
  const needsNative = customDiscovery || recognizesNativeVerificationObjective(objective);
  const needsRepository = customDiscovery || recognizesRepositoryStateObjective(objective);
  if (!needsGodot && !needsNative && !needsRepository) return [];

  const list = dependencies.listRuns || listRuns;
  const limit = dependencies.searchLimit || 1000;
  let candidates = [];
  for (const window of historyWindows(limit)) {
    const records = list(project, window);
    candidates = [
      needsGodot ? await discoverGodot(objective, { ...dependencies, projectRoot: project.root, records }) : null,
      needsNative ? discoverNative(objective, { projectRoot: project.root, records }) : null,
      needsRepository ? discoverRepository(objective, { ...dependencies, project, projectRoot: project.root, records }) : null,
    ];
    if ((!needsGodot || candidates[0]) && (!needsNative || candidates[1]) && (!needsRepository || candidates[2])) break;
    if (records.length < window) break;
  }
  return candidates;
}

export async function planObjective(objective, dependencies = {}) {
  const started = performance.now();
  const project = await (dependencies.resolveProject || resolveProject)({ root: dependencies.projectRoot || process.cwd() });
  const candidates = (dependencies.candidates || await discoverFromHistory(objective, project, dependencies)).filter(Boolean);
  const selected = selectWorkflowCandidate(candidates);
  const routes = candidates.map((candidate) => routeSummary(candidate, selected));
  routes.push({
    id: 'indro/uai/visual-fallback', controlSurface: 'visual-computer-use', eligible: false, selected: false,
    confidence: 0, expectedCostMs: null, evidenceId: null,
    reason: selected ? 'native verified route available' : 'no verified visual recipe retained; reasoning escalation required',
  });
  return {
    objective, projectRoot: project.root, decision: selected ? 'EXECUTE' : 'ESCALATE',
    selected: selected?.id || null, selectedEvidenceId: selected?.evidenceId || null,
    selectionMs: performance.now() - started, routes, candidate: selected,
  };
}

export async function resolveObjective(objective, dependencies = {}) {
  const plan = await planObjective(objective, dependencies);
  const selected = plan.candidate;
  if (!selected) throw new Error(`No eligible verified workflow matches objective: ${objective}`);
  const executionStarted = performance.now();
  const result = await selected.execute();
  return { objective, workflow: selected.id, evidenceId: selected.evidenceId, selectionMs: plan.selectionMs, executionMs: performance.now() - executionStarted, result, render: selected.render, routes: plan.routes };
}

export async function runRouteCli(args) {
  const execute = args.includes('--execute');
  const json = args.includes('--json');
  const intentAt = args.indexOf('--intent');
  if (intentAt < 0 || !args[intentAt + 1]) {
    console.error('INDRO_ROUTE FAIL --intent is required.');
    return 2;
  }
  try {
    const plan = await planObjective(args[intentAt + 1]);
    let result = null;
    let executionMs = 0;
    if (execute && plan.candidate) {
      const started = performance.now();
      result = await plan.candidate.execute();
      executionMs = performance.now() - started;
    }
    const observed = result?.outcome || result?.cacheDecision?.toUpperCase?.() || null;
    const packet = { ...plan, candidate: undefined, decision: !plan.candidate ? 'ESCALATE' : observed === 'REUSED' ? 'REUSE' : 'EXECUTE', executed: execute && Boolean(plan.candidate), executionMs, result };
    if (json) console.log(JSON.stringify(packet));
    else console.log(`INDRO_ROUTE ${packet.decision} workflow=${packet.selected || 'none'} evidence=${packet.selectedEvidenceId || 'none'} selection_ms=${packet.selectionMs.toFixed(1)} execution_ms=${executionMs.toFixed(1)}`);
    return plan.candidate ? 0 : 1;
  } catch (error) {
    console.error(`INDRO_ROUTE FAIL ${error.message}`);
    return 1;
  }
}

export async function runObjectiveCli(objective) {
  try {
    const resolution = await resolveObjective(objective);
    console.log(`INDRO_OBJECTIVE PASS workflow=${resolution.workflow} selected_evidence=${resolution.evidenceId} selection_ms=${resolution.selectionMs.toFixed(1)} execution_ms=${resolution.executionMs.toFixed(1)}`);
    resolution.render?.(resolution.result);
    return 0;
  } catch (error) {
    console.error(`INDRO_OBJECTIVE FAIL ${error.message}`);
    return 1;
  }
}
