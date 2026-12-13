import {spawn,execFileSync} from 'node:child_process';

const chrome=spawn(
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  [
    '--headless',
    '--remote-debugging-port=9223',
    '--user-data-dir=/tmp/spa-step-profile',
    '--no-first-run',
    'about:blank'
  ],{stdio:'ignore'}
);

let ws;
try {
  let pages;
  for(let i=0;i<100;i++){
    try {
      pages=await fetch('http://127.0.0.1:9223/json/list').then(r=>r.json());
      break;
    } catch {
      await new Promise(r=>setTimeout(r,50));
    }
  }

  const page=pages?.find(p=>p.type==='page');
  if(!page) throw Error('No headless page');

  ws=new WebSocket(page.webSocketDebuggerUrl);
  await new Promise(r=>ws.onopen=r);

  let id=0;
  const pending=new Map();

  ws.onmessage=({data})=>{
    const m=JSON.parse(data);
    if(!pending.has(m.id)) return;
    const {resolve,reject}=pending.get(m.id);
    pending.delete(m.id);
    m.error ? reject(Error(m.error.message)) : resolve(m.result);
  };

  function send(method,params={}){
    return new Promise((resolve,reject)=>{
      pending.set(++id,{resolve,reject});
      ws.send(JSON.stringify({id,method,params}));
    });
  }

  async function evaluate(expression){
    const r=await send('Runtime.evaluate',{
      expression,returnByValue:true,awaitPromise:true
    });
    if(r.exceptionDetails) throw Error(JSON.stringify(r.exceptionDetails));
    return r.result.value;
  }

  await send('Page.enable');

  await send('Page.addScriptToEvaluateOnNewDocument',{
    source:`(()=>{
      let time=0, id=0, seed=42;
      const queue=new Map();
      const counts={};
      const count=k=>counts[k]=(counts[k]||0)+1;

      Math.random=()=>{
        seed=(Math.imul(seed,1664525)+1013904223)>>>0;
        return seed/4294967296;
      };

      performance.now=()=>time;

      window.requestAnimationFrame=fn=>{
        queue.set(++id,fn);
        count('raf.request');
        return id;
      };

      window.cancelAnimationFrame=id=>queue.delete(id);

      for(const name of [
        'drawImage','getImageData','putImageData',
        'clearRect','fillRect','arc','fill','stroke'
      ]){
        const original=CanvasRenderingContext2D.prototype[name];
        CanvasRenderingContext2D.prototype[name]=function(...args){
          count(name);
          return original.apply(this,args);
        };
      }

      window.__step=async(n=1)=>{
        for(let i=0;i<n;i++){
          time+=1000/60;
          const batch=[...queue];
          for(const [key,fn] of batch){
            if(!queue.delete(key)) continue;
            count('raf.execute');
            fn(time);
            await Promise.resolve();
          }
        }
        return window.__observe();
      };

      window.__observe=()=>({
        time,
        pendingFrames:queue.size,
        counts:{...counts},
        text:document.body?.innerText.slice(0,300),
        canvases:[...document.querySelectorAll('canvas')]
          .map(c=>({width:c.width,height:c.height}))
      });

      window.__resetCounts=()=>{
        for(const k of Object.keys(counts)) delete counts[k];
      };
    })();`
  });

  await send('Page.navigate',{url:'http://localhost:8766/'});

  let ready=false;
  for(let i=0;i<100;i++){
    ready=await evaluate(
      'document.readyState==="complete" && !!window.__step && !!document.querySelector("#spa-hero-container")'
    ).catch(()=>false);
    if(ready) break;
    await new Promise(r=>setTimeout(r,50));
  }
  if(!ready) throw Error('Website initialization incomplete');


  const report=[];
  for(const section of ['Social','Dev','Music','Games','Home']){
    await evaluate('__resetCounts()');

    await evaluate(`(()=>{
      const button=[...document.querySelectorAll('button')]
        .find(b=>b.innerText.trim()===${JSON.stringify(section)});
      if(!button) throw Error('Missing section');
      button.click();
    })()`);

    for(let i=0;i<12;i++){
      await evaluate('__step(30)');
      await new Promise(r=>setImmediate(r));
    }

    report.push([section,await evaluate('__observe()')]);
  }

  const output=JSON.stringify(report,null,2);
  console.log(output);
  execFileSync('pbcopy',{input:output});
} finally {
  ws?.close();
  chrome.kill();
}
