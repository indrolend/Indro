import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
const host='127.0.0.1';
const port=Number(process.env.INDRO_FIELD_PORT || 8787);
const origin='http://'+host+':'+port;
const publicFiles = new Map([['/',['index.html','text/html']],['/field.css',['field.css','text/css']],['/field.mjs',['field.mjs','text/javascript']]]
  .map(([path,[file,type]])=>[path,{type,body:readFileSync(new URL(file,import.meta.url))}]));
const clients=new Set();
const signals=new Set(['compile','execute','complete','fail']);
const server=createServer(async (req,res)=>{
  if(req.headers.host!==host+':'+port) {res.writeHead(403).end();return;}
  const path=new URL(req.url,origin).pathname;
  if(req.method==='GET' && publicFiles.has(path)){
    const {body,type}=publicFiles.get(path);
    res.writeHead(200,{'Content-Type':type,'Content-Security-Policy':"default-src 'self'; frame-ancestors 'none'"}).end(body);
  }else if(req.method==='GET' && path==='/events'){
    res.writeHead(200,{'Content-Type':'text/event-stream','Cache-Control':'no-cache'});
    res.write(': connected\n\n'); clients.add(res);
    res.on('close',()=>clients.delete(res));
  }else if(req.method==='POST' && path==='/activity' && !req.headers.origin && req.headers['content-type']==='application/json'){
    let size=0, body='';
    try {
      for await(const chunk of req){
        size+=chunk.length;
        if(size>128){res.writeHead(413).end();return;}
        body+=chunk;
      }
      const {phase}=JSON.parse(body);
      if(!signals.has(phase))throw Error('unknown phase');
      for(const client of clients) if(!client.writableNeedDrain) client.write('data: '+JSON.stringify({phase})+'\n\n');
      res.writeHead(204).end();
    } catch { if(!res.headersSent)res.writeHead(400).end(); }
  }else res.writeHead(404).end();
});
server.listen(port,host,()=>console.log(origin));
