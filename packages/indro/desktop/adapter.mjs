import { createHash, randomUUID } from 'node:crypto';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const script = resolve(here, 'uia.ps1');
const canonical = value => JSON.stringify(value, Object.keys(value).sort());
const sha256 = value => createHash('sha256').update(value).digest('hex');

export function inspectProcess(pid, runner = execFileSync) {
  const code = `$p=Get-Process -Id ${Number(pid)} -ErrorAction Stop; ` +
    `$pkg=Get-AppxPackage Microsoft.Paint; [ordered]@{pid=$p.Id;process=$p.ProcessName;title=$p.MainWindowTitle;handle=$p.MainWindowHandle.ToInt64();path=$p.Path;start_time=$p.StartTime.ToUniversalTime().ToString('o');package=$pkg.PackageFullName;version=$pkg.Version.ToString()}|ConvertTo-Json -Compress`;
  return JSON.parse(runner('pwsh', ['-NoProfile', '-NonInteractive', '-Command', code], { encoding: 'utf8' }));
}

export function createAuthorization({ pid, workspace, operations = ['window.inspect', 'control.list', 'control.inspect'], expiresMinutes = 60, out }, dependencies = {}) {
  if (!Number.isInteger(Number(pid)) || Number(pid) < 1) throw new Error('PID_REQUIRED');
  if (!workspace || !out) throw new Error('WORKSPACE_AND_OUTPUT_REQUIRED');
  const root = realpathSync(resolve(workspace));
  const identity = inspectProcess(pid, dependencies.processRunner);
  if (identity.process.toLowerCase() !== 'mspaint' || !identity.package?.startsWith('Microsoft.Paint_')) throw new Error('APPLICATION_NOT_PAINT');
  const allowed = [...new Set(operations)];
  for (const operation of allowed) if (!['window.inspect','control.list','control.inspect','control.invoke','control.setValue','control.select','control.toggle','control.expand'].includes(operation)) throw new Error('OPERATION_NOT_SUPPORTED');
  const payload = { schema: 'indro.desktop.authorization/v1', authorization_id: randomUUID(), application: 'Microsoft.Paint', identity,
    workspace: root, operations: allowed, issued_at: new Date().toISOString(), expires_at: new Date(Date.now() + Number(expiresMinutes) * 60000).toISOString() };
  const envelope = { payload, integrity: { algorithm: 'sha256', classification: 'CHECKSUM_NOT_AUTHENTICATED', digest: sha256(canonical(payload)) } };
  mkdirSync(dirname(resolve(out)), { recursive: true }); writeFileSync(resolve(out), `${JSON.stringify(envelope, null, 2)}\n`, { flag: 'wx' });
  return { path: resolve(out), authorization: envelope };
}

export function loadAuthorization(path, dependencies = {}) {
  const envelope = JSON.parse(readFileSync(resolve(path), 'utf8')); const payload = envelope?.payload;
  if (envelope?.integrity?.digest !== sha256(canonical(payload))) throw new Error('AUTHORIZATION_INTEGRITY_INVALID');
  if (payload?.schema !== 'indro.desktop.authorization/v1') throw new Error('AUTHORIZATION_SCHEMA_INVALID');
  if (Date.parse(payload.expires_at) <= Date.now()) throw new Error('AUTHORIZATION_EXPIRED');
  const current = inspectProcess(payload.identity.pid, dependencies.processRunner);
  for (const key of ['pid','process','path','start_time','package','version']) if (current[key] !== payload.identity[key]) throw new Error(`TARGET_IDENTITY_CHANGED:${key}`);
  return payload;
}

function within(root, candidate) { const rel = relative(root, resolve(candidate)); return rel === '' || (!rel.startsWith('..') && !isAbsolute(rel)); }

export function executeDesktopOperation({ authorization, operation, selector, value, authorizeMutation = false, timeoutMs = 10000 }, dependencies = {}) {
  const auth = loadAuthorization(authorization, dependencies);
  if (!auth.operations.includes(operation)) throw new Error('OPERATION_NOT_AUTHORIZED');
  const mutation = ['control.invoke','control.setValue','control.select','control.toggle','control.expand'].includes(operation);
  if (mutation && !authorizeMutation) throw new Error('EXPLICIT_MUTATION_AUTHORIZATION_REQUIRED');
  if (operation === 'control.setValue' && typeof value === 'string' && /^[A-Za-z]:[\\/]/.test(value) && !within(auth.workspace, value)) throw new Error('VALUE_PATH_OUTSIDE_WORKSPACE');
  const request = { pid: auth.identity.pid, operation, selector: selector ?? null, value: value ?? null };
  const started = new Date().toISOString(); const invoke = dependencies.uiaRunner ?? spawnSync;
  const result = invoke('pwsh', ['-NoProfile','-NonInteractive','-File',script,'-RequestJson',JSON.stringify(request)], { encoding:'utf8', timeout: Number(timeoutMs), windowsHide:true });
  if (result.error?.code === 'ETIMEDOUT') return { status:'UNCERTAIN', reason:'UIA_TIMEOUT', request, started_at:started, retry_permitted:false };
  let response; try { response = JSON.parse((result.stdout || '').trim()) } catch { response = { ok:false, error:'UIA_RESPONSE_INVALID' }; }
  if (!response.ok) return { status:'REJECTED', reason:response.error || result.stderr || 'UIA_FAILED', request, started_at:started, retry_permitted:false };
  const status = mutation && response.result?.status !== 'OBSERVED' ? 'SUBMITTED' : (mutation ? 'OBSERVED' : 'OBSERVED');
  return { status, request, observation:response.result, postcondition_confirmed:false, started_at:started, completed_at:new Date().toISOString(), authorization_id:auth.authorization_id };
}
