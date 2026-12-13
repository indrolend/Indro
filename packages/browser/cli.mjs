import fs from "node:fs";
import {createHash} from "node:crypto";

const base=process.env.INDRO_BROWSER_URL || "http://127.0.0.1:9223";
const [action,...args]=process.argv.slice(2);
const get=async path=>{
  const r=await fetch(base+path);
  if(!r.ok)throw Error("HTTP "+r.status);
  return r.json();
};

const schema=await get("/json/protocol");
const commands=new Map(schema.domains.flatMap(d=>
  (d.commands||[]).map(c=>[d.domain+"."+c.name,c])
));

if(action==="schema"){
  console.log(JSON.stringify(schema));
}else if(action==="describe"){
  if(!commands.has(args[0]))throw Error("Unknown command");
  console.log(JSON.stringify(commands.get(args[0]),null,2));
}else if(action==="targets"){
  console.log(JSON.stringify(await get("/json/list")));
}else if(action==="replay"){
  const plan=JSON.parse(fs.readFileSync(args[0],"utf8"));
  const browser=await get("/json/version");
  const tab=await fetch(base+"/json/new?about:blank",{
    method:"PUT"
  }).then(r=>r.json());

  const ws=new WebSocket(tab.webSocketDebuggerUrl);
  await new Promise((resolve,reject)=>{
    ws.addEventListener("open",resolve,{once:true});
    ws.addEventListener("error",reject,{once:true});
  });

  let id=0;
  const pending=new Map();
  const emit=x=>console.log(JSON.stringify(x));
  const started=performance.now();
  const elapsed=()=>Math.round(performance.now()-started);

  ws.addEventListener("message",e=>{
    const m=JSON.parse(e.data);
    if(m.id){
      pending.get(m.id)?.(m);
      pending.delete(m.id);
    }else if(plan.events?.includes(m.method)){
      emit({type:"event",ms:elapsed(),...m});
    }
  });

  function call(method,params={}){
    if(!commands.has(method))throw Error("Unknown command: "+method);
    return new Promise((resolve,reject)=>{
      const n=++id;
      const timer=setTimeout(()=>{
        pending.delete(n);
        reject(Error("Timeout: "+method));
      },30000);
      pending.set(n,m=>{
        clearTimeout(timer);
        m.error?reject(Error(JSON.stringify(m.error))):resolve(m.result);
      });
      ws.send(JSON.stringify({id:n,method,params}));
    });
  }

  emit({
    type:"identity",
    browser:browser.Browser,
    target:tab.id,
    plan
  });

  try{
    for(const step of plan.steps){
      if(step.waitMs!==undefined){
        await new Promise(r=>setTimeout(r,step.waitMs));
        continue;
      }

      const ms=elapsed();
      const result=await call(step.method,step.params);
      if(result.exceptionDetails)
        throw Error(JSON.stringify(result.exceptionDetails));

      if(step.artifact){
        const bytes=Buffer.from(result.data,"base64");
        fs.writeFileSync(step.artifact,bytes);
        emit({
          type:"artifact",ms,method:step.method,
          path:step.artifact,bytes:bytes.length,
          sha256:createHash("sha256").update(bytes).digest("hex")
        });
      }else{
        emit({type:"result",ms,method:step.method,result});
      }
    }
  }finally{
    ws.close();
    await fetch(base+"/json/close/"+tab.id);
  }
}else{
  throw Error("Expected schema, describe, targets or replay");
}
