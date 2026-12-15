// Proposed location: experiments/visualizer/local-submit.mjs
import { spawn } from 'node:child_process';
import { readFile, stat } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const [id, request, repo, ...extra] = process.argv.slice(2);
if (!/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$/.test(id ?? '') || !request || !repo || extra.length) {
  console.error('Usage: node local-submit.mjs <job-id> <request.md> <registered-repo>');
  process.exit(2);
}

const runtime = new URL('../computational-capacity-2026-12/local-runtime/', import.meta.url);
const receipt = new URL(`jobs/${id}/receipt.json`, runtime);
const program = new URL(`jobs/${id}/run.py`, runtime);
const port = Number(process.env.INDRO_FIELD_PORT || 8787);
const endpoint = `http://127.0.0.1:${port}/activity`;

async function exists(path) {
  try {
    await stat(path);
    return true;
  } catch (error) {
    if (error.code === 'ENOENT') return false;
    throw error;
  }
}

async function signal(phase) {
  try {
    await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ phase }),
      signal: AbortSignal.timeout(150),
      redirect: 'error',
    });
  } catch {
    // The viewer is optional. The runtime receipt remains authoritative.
  }
}

if (await exists(new URL(`jobs/${id}/`, runtime))) {
  console.error('Use a fresh job ID');
  process.exit(2);
}

await signal('compile');
const child = spawn('python', [
  fileURLToPath(new URL('agent.py', runtime)), 'submit', id, request, '--repo', repo,
], { stdio: 'inherit', shell: false, windowsHide: true });
let finished = false;
const status = new Promise(resolve => {
  child.once('error', error => { console.error(error.message); resolve(1); });
  child.once('close', code => resolve(code ?? 1));
}).then(code => { finished = true; return code; });

let observedProgram = false;
while (!finished) {
  if (await exists(program)) {
    observedProgram = true;
    await signal('execute');
    break;
  }
  await Promise.race([status, new Promise(resolve => setTimeout(resolve, 50))]);
}

const code = await status;
if (!observedProgram && await exists(program)) await signal('execute');
let completed = false;
if (code === 0) {
  try {
    const result = JSON.parse(await readFile(receipt, 'utf8'));
    completed = result.task_success === true && result.verification_result === 'operation_completed';
  } catch (error) {
    console.error(`No readable completion receipt: ${error.message}`);
  }
}
await signal(completed ? 'complete' : 'fail');
process.exitCode = completed ? 0 : code || 1;
