import fs from "node:fs";
import {createRequire} from "node:module";
import {createHash} from "node:crypto";

const require=createRequire(process.env.HOME+"/package.json");
const acorn=require("acorn");
const file=process.argv[2];
const source=fs.readFileSync(file,"utf8");
const ast=acorn.parse(source,{
  ecmaVersion:"latest",
  sourceType:"module",
  locations:true
});

const state=ast.body
  .filter(n=>n.type==="VariableDeclaration"&&n.kind==="let")
  .flatMap(n=>n.declarations)
  .filter(n=>n.id.type==="Identifier")
  .map(n=>n.id.name);

const functions=["<module>"];
const reads=[new Set()];
const writes=[new Set()];
const calls=[new Set()];
const blocks=[];

function walk(n,scope=0,parent=null,key=""){
  if(!n||typeof n.type!=="string")return;

  if(/^(FunctionDeclaration|FunctionExpression|ArrowFunctionExpression)$/.test(n.type)){
    scope=functions.length;
    functions.push(n.id?.name||
      parent?.id?.name||
      "anonymous@"+n.loc.start.line);
    reads.push(new Set());
    writes.push(new Set());
    calls.push(new Set());
  }

  if(n.type==="BlockStatement")blocks.push(n.body);

  if(n.type==="CallExpression"&&n.callee.type==="Identifier")
    calls[scope].add(n.callee.name);

  if(n.type==="Identifier"&&state.includes(n.name)){
    const declaration=parent?.type==="VariableDeclarator"&&key==="id";
    const assignment=parent?.type==="AssignmentExpression"&&key==="left";
    const update=parent?.type==="UpdateExpression";

    if(assignment||update)writes[scope].add(n.name);

    if(!declaration&&(!assignment||parent.operator!=="="))
      reads[scope].add(n.name);
  }

  for(const [k,v] of Object.entries(n)){
    if(["loc","start","end"].includes(k))continue;
    if(Array.isArray(v))v.forEach(x=>walk(x,scope,n,k));
    else if(v&&typeof v==="object")walk(v,scope,n,k);
  }
}

walk(ast);

const matrix=(sets,columns)=>
  sets.map(s=>columns.map(c=>Number(s.has(c))));

const R=matrix(reads,state);
const W=matrix(writes,state);
const A=matrix(calls,functions);

const coupling=functions.map((_,i)=>
  functions.map((_,j)=>
    state.reduce((sum,_,k)=>
      sum+R[i][k]*W[j][k]+W[i][k]*R[j][k],0)));

const pairs=[];
for(let i=0;i<functions.length;i++)
  for(let j=i+1;j<functions.length;j++)
    if(coupling[i][j])
      pairs.push({
        a:functions[i],b:functions[j],
        weight:coupling[i][j]
      });

pairs.sort((a,b)=>b.weight-a.weight);

const normalize=n=>JSON.stringify(n,(k,v)=>
  ["start","end","loc","raw"].includes(k)?undefined:v);

const sequences=new Map();

for(const block of blocks){
  const tokens=block.map(normalize);
  for(let n=3;n<=Math.min(20,block.length);n++){
    for(let i=0;i+n<=block.length;i++){
      const key=tokens.slice(i,i+n).join("|");
      const row=sequences.get(key)||{length:n,sites:[]};
      row.sites.push({
        start:block[i].loc.start.line,
        end:block[i+n-1].loc.end.line
      });
      sequences.set(key,row);
    }
  }
}

const motifs=[...sequences.values()]
  .filter(x=>x.sites.length>1)
  .map(x=>({...x,
    grossSavings:(x.length-1)*x.sites.length}))
  .sort((a,b)=>b.grossSavings-a.grossSavings);

const result={
  sourceHash:createHash("sha256").update(source).digest("hex"),
  functions,state,R,W,A,coupling,
  unread:state.filter((_,j)=>R.every(r=>!r[j])),
  mutationAuthorities:state.map((name,j)=>({
    name,
    readers:R.reduce((n,r)=>n+r[j],0),
    writers:W.reduce((n,r)=>n+r[j],0)
  })).sort((a,b)=>b.writers-a.writers),
  strongestCoupling:pairs.slice(0,15),
  motifs:motifs.slice(0,15)
};

fs.writeFileSync(process.argv[3],JSON.stringify(result));

console.log(JSON.stringify({
  functions:functions.length,
  state:state.length,
  unread:result.unread,
  mutationAuthorities:result.mutationAuthorities.slice(0,10),
  strongestCoupling:result.strongestCoupling.slice(0,8),
  motifs:result.motifs.slice(0,5)
},null,2));
