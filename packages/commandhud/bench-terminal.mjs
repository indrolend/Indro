import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { performance } from 'node:perf_hooks';

const [source, root, build, repeat='8'] = process.argv.slice(2);
if (!source || !root || !build || !/^\d+$/.test(repeat) || +repeat < 2)
  throw new Error('Usage: node terminal-benchmark.mjs <commandhud-source> <game-root> <game-build> [samples]');
const load = name => import(pathToFileURL(join(resolve(source), name)));
const {resolveProject, buildCurrentOperationContext, runById} = await load('core.mjs');
const {createShellSession} = await load('shell-session.mjs');
const {deliverShellResult} = await load('shell.mjs');
const {writeClipboard} = await load('clipboard-transport.mjs');
const quotedBuild=resolve(build).replaceAll("'", "''");
const workloads=[
  ['builtin', "Write-Output 'COMMANDHUD_BENCH'"],
  ['head', 'git rev-parse HEAD'],
  ['status', 'git status --short --branch'],
  ['narrow', 'rg -n -m 3 roomPlan game/RoomEnvironment.hpp'],
  ['large', 'rg --sort path -n -m 8 roomPlan game desktop'],
  ['game', `ctest --test-dir '${quotedBuild}' -C Release -R '^MenuNavigationTest$' --output-on-failure`],
];
const project=await resolveProject({root,env:{...process.env,HUD_STATE_ROOT:mkdtempSync(join(tmpdir(),'hud-bench-'))}});
const t0=performance.now();
const session=await createShellSession(project,{shell:'powershell'});
const coldSessionMs=performance.now()-t0;
const stats={};
const add=(name,key,value)=>((stats[name]??={})[key]??=[]).push(value);
const nativeCopy=process.env.HUD_BENCH_CLIPBOARD==='1';
for(let i=0;i<=+repeat;i++){
 const order=i%2?[...workloads].reverse():workloads;
 for(const [name,command] of order){
  const directStart=performance.now();
  const direct=spawnSync('pwsh',['-NoLogo','-NoProfile','-NonInteractive','-Command',command],{cwd:root,encoding:'utf8',windowsHide:true});
  const fresh=performance.now()-directStart;
  if(direct.status!==0)throw Error(direct.stderr||name);
  let childStart;
  const runStart=performance.now();
  const run=await session.execute(command,{onStart:()=>{childStart=performance.now()}});
  const executed=performance.now();
  if(run.exitCode!==0)throw Error(readFileSync(run.stderrPath,'utf8'));
  const normalize=text=>text.replaceAll('\r','').trim().replace(/\d+\.\d+\s+sec/g,'<elapsed> sec');
  if(normalize(direct.stdout)!==normalize(readFileSync(run.stdoutPath,'utf8')))throw Error(`Different stdout: ${name}`);
  let clipboardMs=0, rendered='';
  const delivery=await deliverShellResult(project,run,{write:text=>{rendered+=text}},text=>{
    const start=performance.now();
    const result=nativeCopy?writeClipboard(text):{state:'copied'};
    clipboardMs=performance.now()-start;
    return result;
  });
  if(!delivery.copied||!rendered.includes(run.id))throw Error('Result delivery failed');
  const delivered=performance.now();
  const historical=await runById(project,run.id);
  await buildCurrentOperationContext(project,historical);
  const retrieved=performance.now();
  if(i===0)continue;
  add(name,'freshPsMs',fresh);
  add(name,'dispatchToSpawnMs',childStart-runStart);
  add(name,'commandMs',run.durationMs);
  add(name,'finalizeMs',Math.max(0,executed-childStart-run.durationMs));
  add(name,'recordedMs',executed-runStart);
  add(name,'deliveryMs',delivered-executed);
  add(name,'clipboardMs',clipboardMs);
  add(name,'readyMs',delivered-runStart);
  add(name,'historicalMs',retrieved-delivered);
  add(name,'contextBytes',Buffer.byteLength(delivery.context));
  add(name,'rawBytes',statSync(run.stdoutPath).size+statSync(run.stderrPath).size);
 }
}
for(const [name,command] of workloads){
 const payload=`$ErrorActionPreference='Stop'; 0..${repeat} | ForEach-Object { $timer=[Diagnostics.Stopwatch]::StartNew(); $result=& { ${command} }; $elapsed=$timer.Elapsed.TotalMilliseconds; if($_ -gt 0){$elapsed} }`;
 const warm=spawnSync('pwsh',['-NoLogo','-NoProfile','-NonInteractive','-Command',payload],{cwd:root,encoding:'utf8',windowsHide:true});
 if(warm.status!==0)throw Error(warm.stderr||name);
 const rows=warm.stdout.trim().split(/\s+/).map(Number);
 if(rows.length!==+repeat||rows.some(n=>!Number.isFinite(n)))throw Error(`Invalid warm samples: ${name}`);
 stats[name].warmPsMs=rows;
}
const summarize=values=>{
 const sorted=[...values].sort((a,b)=>a-b), n=sorted.length;
 return {n,median:(sorted[Math.floor((n-1)/2)]+sorted[Math.floor(n/2)])/2,p95:sorted[Math.ceil(n*.95)-1],max:sorted.at(-1)};
};
console.log(JSON.stringify({source,root,build,evidenceStore:project.store,coldSessionMs,nativeCopy,workloads:Object.fromEntries(Object.entries(stats).map(([name,measures])=>[name,Object.fromEntries(Object.entries(measures).map(([key,value])=>[key,summarize(value)]))]))},null,2));
