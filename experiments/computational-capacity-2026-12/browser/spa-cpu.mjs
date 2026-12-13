import fs from 'node:fs';
import readline from 'node:readline/promises';
import {execFileSync} from 'node:child_process';

const pages = await fetch('http://127.0.0.1:9222/json/list').then(r=>r.json());
const page = pages.find(p=>p.type==='page' && p.url.startsWith('http://localhost:8766/'));
if (!page) throw Error('Website tab not found');

const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise(r=>ws.onopen=r);

let id=0;
const pending=new Map();
ws.onmessage=({data})=>{
  const m=JSON.parse(data);
  if(pending.has(m.id)){
    const {resolve,reject}=pending.get(m.id);
    pending.delete(m.id);
    m.error ? reject(Error(m.error.message)) : resolve(m.result);
  }
};

function send(method,params={}){
  return new Promise((resolve,reject)=>{
    pending.set(++id,{resolve,reject});
    ws.send(JSON.stringify({id,method,params}));
  });
}

await send('Profiler.enable');
await send('Profiler.setSamplingInterval',{interval:1000});

const rl=readline.createInterface({input:process.stdin,output:process.stdout});
const reports=[];

for(const phase of ['IDLE','CAROUSEL','GAME']){
  await rl.question(`Prepare ${phase}, then press Enter: `);
  await send('Profiler.start');
  await rl.question(`Recording ${phase}. Press Enter when finished: `);
  const {profile}=await send('Profiler.stop');
  fs.writeFileSync(`/tmp/spa-${phase.toLowerCase()}.cpuprofile`,JSON.stringify(profile));

  const times=new Map();
  profile.samples.forEach((id,i)=>{
    times.set(id,(times.get(id)||0)+(profile.timeDeltas[i]||0));
  });

  const total=profile.endTime-profile.startTime;
  const rows=profile.nodes.map(n=>({
    name:n.callFrame.functionName||'(anonymous)',
    file:n.callFrame.url.replace('http://localhost:8766/',''),
    line:n.callFrame.lineNumber+1,
    ms:(times.get(n.id)||0)/1000
  })).filter(n=>n.ms>0).sort((a,b)=>b.ms-a.ms);

  reports.push(`\n=== ${phase}: ${(total/1e6).toFixed(2)}s ===`);
  for(const n of rows.slice(0,25))
    reports.push(`${n.ms.toFixed(1)}ms ${(n.ms*100000/total).toFixed(1)}% ${n.name} ${n.file}:${n.line}`);
}

rl.close();
const report=reports.join('\n');
console.log(report);
execFileSync('pbcopy',{input:report});
ws.close();
