import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const cli=fileURLToPath(new URL('../../packages/indro/cli.mjs',import.meta.url));
const args=process.argv.slice(2);
if(args[0]==='--') args.shift();
if(!args.length){console.error('Usage: node live.mjs -- <Indro arguments>');process.exit(2);}
const endpoint='http://127.0.0.1:'+(process.env.INDRO_FIELD_PORT || 8787)+'/activity';
async function signal(phase) {
  try {
    await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({phase}),signal:AbortSignal.timeout(120)});
  } catch { /* Viewer is optional. */ }
}
const start=signal(args[0]==='compile' || (args[0]==='lang' && !args.includes('--eval'))?'compile':'execute');
const child=spawn(process.execPath,[cli,...args],{stdio:'inherit'});
const code=await new Promise(resolve=>{
  child.once('error',error=>{console.error(error.message);resolve(1);});
  child.once('close',status=>resolve(status??1));
});
await start;
await signal(code===0?'complete':'fail');
process.exitCode=code;
