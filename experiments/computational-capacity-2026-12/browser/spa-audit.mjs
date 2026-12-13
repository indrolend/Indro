import fs from 'node:fs';
import readline from 'node:readline/promises';
import {execFileSync} from 'node:child_process';

const origin = 'http://localhost:8766';
const pages = await fetch('http://127.0.0.1:9222/json/list').then(r=>r.json());
const page = pages.find(p=>p.type==='page' && p.url.startsWith(origin));
if (!page) throw Error('Website tab not found');

const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((resolve,reject)=>{
  ws.onopen=resolve;
  ws.onerror=reject;
});

let id=0;
const pending=new Map();
const resources=new Set();
const styles=new Map();

ws.onmessage=({data})=>{
  const m=JSON.parse(data);
  if(pending.has(m.id)){
    const {resolve,reject}=pending.get(m.id);
    pending.delete(m.id);
    m.error ? reject(Error(m.error.message)) : resolve(m.result);
  }
  if(m.method==='Network.requestWillBeSent')
    resources.add(m.params.request.url);
  if(m.method==='CSS.styleSheetAdded')
    styles.set(m.params.header.styleSheetId,m.params.header.sourceURL);
};

function send(method,params={}){
  return new Promise((resolve,reject)=>{
    pending.set(++id,{resolve,reject});
    ws.send(JSON.stringify({id,method,params}));
  });
}

for(const domain of ['Page','Network','Debugger','DOM','CSS','Profiler'])
  await send(domain+'.enable');

await send('Profiler.startPreciseCoverage',{callCount:true,detailed:true});
await send('CSS.startRuleUsageTracking');
await send('Page.reload',{ignoreCache:true});

console.log('RECORDING — exercise website, then press Enter.');
const rl=readline.createInterface({input:process.stdin,output:process.stdout});
await rl.question('');
rl.close();

const js=await send('Profiler.takePreciseCoverage');
const css=await send('CSS.stopRuleUsageTracking');
await send('Profiler.stopPreciseCoverage');

const local=u=>u?.startsWith(origin+'/');
const scripts=js.result.filter(s=>local(s.url));
const loaded=[...resources].filter(local).map(u=>new URL(u).pathname).sort();
const report={
  resources:loaded,
  scripts,
  css:css.ruleUsage.map(r=>({...r,url:styles.get(r.styleSheetId)}))
};

fs.writeFileSync('/tmp/spa-coverage.json',JSON.stringify(report,null,2));

const root=process.env.HOME+'/Projects/basic-browser-spa-opt';
const tracked=execFileSync('git',['-C',root,'ls-files'],{encoding:'utf8'}).trim().split('\n');
const lines=['=== LOADED RESOURCES ===',...loaded];

lines.push('\n=== UNLOADED SOURCE FILES ===');
for(const f of tracked.filter(f=>/\.(js|mjs|css|html)$/.test(f)))
  if(!loaded.includes('/'+f) && !(f==='index.html' && loaded.includes('/')))
    lines.push(f);

lines.push('\n=== UNEXECUTED FUNCTIONS ===');
for(const s of scripts){
  const path=new URL(s.url).pathname;
  const dead=s.functions.filter(f=>f.ranges[0]?.count===0);
  lines.push(`${path}: ${dead.length}/${s.functions.length} unexecuted`);
  for(const f of dead)
    lines.push(`  ${f.functionName||'(anonymous)'} @${f.ranges[0].startOffset}`);
}

const summary=lines.join('\n');
fs.writeFileSync('/tmp/spa-coverage-summary.txt',summary);
console.log(summary);
execFileSync('pbcopy',{input:summary});
console.log('\nCOPIED — paste results into ChatGPT.');
ws.close();
