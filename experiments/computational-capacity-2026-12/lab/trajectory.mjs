import fs from "node:fs";
import {createRequire} from "node:module";
import {createHash} from "node:crypto";

const require=createRequire(process.env.HOME+"/package.json");
const acorn=require("acorn");
const kernel=JSON.parse(fs.readFileSync("kernel.json"));
const source=fs.readFileSync(
  process.env.HOME+"/Projects/basic-browser-spa/main.js","utf8"
);
const hash=s=>createHash("sha256").update(s).digest("hex");

if(hash(source)!==kernel.sourceHash)
  throw Error("STALE KERNEL");

const ast=acorn.parse(source,{
  ecmaVersion:"latest",sourceType:"module",locations:true
});

const points=new Set();

function walk(n){
  if(!n||!n.type)return;

  if(n.type==="AssignmentExpression" &&
     n.left.type==="Identifier" &&
     kernel.state.includes(n.left.name))
    points.add(n.loc.start.line-1);

  for(const v of Object.values(n)){
    if(Array.isArray(v))v.forEach(walk);
    else if(v&&typeof v==="object")walk(v);
  }
}
walk(ast);

const base="http://127.0.0.1:9223";
const url="http://127.0.0.1:8791/";
const tab=await fetch(base+"/json/new?about:blank",{
  method:"PUT"
}).then(r=>r.json());

const ws=new WebSocket(tab.webSocketDebuggerUrl);
await new Promise((r,j)=>{ws.onopen=r;ws.onerror=j});

let id=0;
const pending=new Map();
const scripts=[];
const errors=[];
const sleep=ms=>new Promise(r=>setTimeout(r,ms));

ws.onmessage=e=>{
  const m=JSON.parse(e.data);
  if(m.id){
    pending.get(m.id)?.(m);
    pending.delete(m.id);
  }
  if(m.method==="Debugger.scriptParsed")
    scripts.push(m.params);
  if(m.method==="Runtime.exceptionThrown")
    errors.push(m.params);
};

async function call(method,params={}){
  const n=++id;
  const m=await new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>{
      pending.delete(n);
      reject(Error("Timeout: "+method));
    },10000);
    pending.set(n,m=>{clearTimeout(timer);resolve(m)});
    ws.send(JSON.stringify({id:n,method,params}));
  });
  if(m.error)throw Error(JSON.stringify(m.error));
  return m.result;
}

async function evaluate(expression){
  const r=await call("Runtime.evaluate",{
    expression,returnByValue:true
  });
  if(r.exceptionDetails)
    throw Error(JSON.stringify(r.exceptionDetails));
  return r.result.value;
}

try{
  await call("Runtime.enable");
  await call("Debugger.enable");
  await call("Network.enable");
  await call("Network.setCacheDisabled",{cacheDisabled:true});
  await call("Page.navigate",{url});

  for(let i=0;i<100;i++){
    if(await evaluate("Boolean(window.expressiveField)"))break;
    await sleep(50);
  }

  if(!await evaluate("Boolean(window.expressiveField)"))
    throw Error("Application not ready");

  const script=scripts.find(s=>s.url===url+"main.js");
  if(!script)throw Error("Missing runtime source");

  const loaded=await call("Debugger.getScriptSource",{
    scriptId:script.scriptId
  });

  if(hash(loaded.scriptSource)!==kernel.sourceHash)
    throw Error("Runtime source mismatch");

  await evaluate("globalThis.__indroTrace=[]");

  const fields=kernel.state.map(n=>
    `${JSON.stringify(n)}:(typeof ${n}==="object"
      ? (${n}===null?null:Object.prototype.toString.call(${n}))
      : ${n})`
  ).join(",");

  let installed=0;
  for(const line of points){
    const r=await call("Debugger.setBreakpointByUrl",{
      url:url+"main.js",
      lineNumber:line,
      condition:`(
        globalThis.__indroTrace.push({
          line:${line+1},
          time:performance.now(),
          input:globalThis.__indroInput,
          state:{${fields}}
        }),false)`
    });
    installed+=Number(r.locations.length>0);
  }

  const sections=["Home","Social","Dev","Music","Games"];
  const sequence=[];

  for(const a of sections)
    for(const b of sections)
      if(a!==b)sequence.push(a,b);

  for(const [i,name] of sequence.entries()){
    await evaluate(`(()=>{
      globalThis.__indroInput=${i};
      const b=[...document.querySelectorAll("button")]
        .find(b=>b.textContent.trim()===${JSON.stringify(name)});
      if(!b)throw Error("Missing navigation button");
      b.click();
    })()`);

    await sleep(1500);
  }

  const trace=await evaluate("globalThis.__indroTrace");

  fs.writeFileSync("trajectory.json",JSON.stringify({
    sourceHash:kernel.sourceHash,
    sequence,trace,errors,
    requestedPoints:points.size,installed
  }));

  console.log(JSON.stringify({
    requestedPoints:points.size,
    installed,
    inputs:sequence.length,
    observations:trace.length,
    runtimeErrors:errors.length
  }));
}finally{
  ws.close();
  await fetch(base+"/json/close/"+tab.id);
}
