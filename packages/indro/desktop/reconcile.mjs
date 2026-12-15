import { createHash, randomUUID } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { decodeReferencePng } from '../paint/reference-png.mjs';
import { executeDesktopOperation, loadAuthorization } from './adapter.mjs';

const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');

export function reconcileState({ processIdentityVerified, targetArtifact, explicitRejection, affirmativePending }) {
  if (processIdentityVerified && targetArtifact?.correlated && targetArtifact?.valid) return 'SAVED';
  if (explicitRejection?.observed === true) return 'REJECTED';
  if (affirmativePending?.observed === true) return 'PENDING';
  return 'UNKNOWN';
}
export const RECONCILIATION_OPERATIONS = Object.freeze(['window.inspect','control.list']);

export function hypothesisTable(observations) {
  const artifact = observations.artifact;
  return [
    { id:'H_SAVED', claim:'Save completed at the intended path', support:artifact?.valid ? ['valid correlated artifact'] : [], contradiction:artifact?.exists === false ? ['target absent at observation time'] : [], probe:'observe target path and validate bytes', risk:'READ_ONLY', cost:1 },
    { id:'H_REJECTED', claim:'Paint explicitly rejected the save', support:observations.explicit_rejection?.observed ? ['explicit rejection control'] : [], contradiction:[], probe:'inspect current modal controls for rejection text', risk:'READ_ONLY', cost:1 },
    { id:'H_PENDING', claim:'Save remains in progress', support:observations.affirmative_pending?.observed ? ['affirmative pending state'] : [], contradiction:[], probe:'bounded process/window/filesystem observation', risk:'READ_ONLY', cost:2 },
    { id:'H_UIA_BOUNDARY', claim:'UIA timed out without establishing application outcome', support:['recorded UIA timeout'], contradiction:artifact?.valid ? ['artifact proves completion'] : [], probe:'compare UIA responsiveness with process and filesystem state', risk:'READ_ONLY', cost:1 },
  ];
}

export function inspectReconciliationArtifact(path, width, height, attemptedAt) {
  if (!existsSync(path)) return { path:resolve(path), exists:false, valid:false, correlated:false, issues:['ARTIFACT_MISSING'] };
  const bytes=readFileSync(path); const decoded=decodeReferencePng(bytes); const stat=statSync(path);
  const issues=[...decoded.issues]; if(decoded.width!==width)issues.push('WIDTH_MISMATCH'); if(decoded.height!==height)issues.push('HEIGHT_MISMATCH');
  const correlated=stat.mtimeMs >= Date.parse(attemptedAt);
  if(!correlated)issues.push('ARTIFACT_PREDATES_ATTEMPT');
  return { path:resolve(path), exists:true, bytes:bytes.length, sha256:sha256(bytes), width:decoded.width, height:decoded.height,
    created_at:stat.birthtime.toISOString(), modified_at:stat.mtime.toISOString(), correlated, valid:decoded.valid && issues.length===0, issues };
}

export function reconcileDesktop(input, dependencies={}) {
  const observedAt=new Date().toISOString(); let auth; let identityVerified=false; let identityIssue=null;
  try { auth=loadAuthorization(input.authorization, dependencies); identityVerified=true; } catch(error) { identityIssue=error.message; }
  const workspace=auth?.workspace ?? dirname(resolve(input.target));
  const directory=readdirSync(workspace,{withFileTypes:true}).filter(x=>x.isFile()).map(x=>{const p=join(workspace,x.name),s=statSync(p);return {name:x.name,bytes:s.size,modified_at:s.mtime.toISOString()};});
  let window=null, controls=null;
  if(identityVerified){
    window=executeDesktopOperation({authorization:input.authorization,operation:'window.inspect',timeoutMs:input.timeoutMs??5000},dependencies);
    controls=executeDesktopOperation({authorization:input.authorization,operation:'control.list',timeoutMs:input.timeoutMs??5000},dependencies);
  }
  const names=(controls?.observation?.controls??[]).map(x=>x.name).filter(Boolean);
  const explicitRejection={observed:names.some(x=>/access denied|invalid|cannot save|save failed|error/i.test(x)),source:'uia-control-name'};
  const pendingSignals=names.filter(x=>/saving|please wait|progress|confirm save as|already exists[\s\S]*replace/i.test(x));
  const affirmativePending={observed:pendingSignals.length>0,source:'uia-control-name',signals:pendingSignals};
  const artifact=inspectReconciliationArtifact(input.target,Number(input.width),Number(input.height),input.attemptedAt);
  const observations={process_identity:{verified:identityVerified,issue:identityIssue},window,controls:controls?{status:controls.status,count:controls.observation?.count??null,names:[...new Set(names)].sort()}:null,
    directory:{path:workspace,files:directory},artifact,explicit_rejection:explicitRejection,affirmative_pending:affirmativePending,observed_at:observedAt};
  const outcome=reconcileState({processIdentityVerified:identityVerified,targetArtifact:artifact,explicitRejection,affirmativePending});
  const result={schema:'indro.reconciliation/v1',reconciliation_id:randomUUID(),transaction_id:input.transactionId,target:{process_id:auth?.identity?.pid??null,process_identity_verified:identityVerified,artifact:resolve(input.target)},
    mutation_attempted:false,observations,outcome,confidence:outcome==='UNKNOWN'?'INSUFFICIENT_EVIDENCE':'PREDICATE_SATISFIED',retry_permitted:false,
    next_action:outcome==='UNKNOWN'?'READ_ONLY_COUNTERFACTUAL_IN_NEW_SESSION':outcome==='PENDING'?'EXPLICIT_USER_OR_AUTHORIZED_POLICY_DECISION':'NONE',hypotheses:hypothesisTable(observations)};
  if(input.out)writeFileSync(resolve(input.out),`${JSON.stringify(result,null,2)}\n`,{flag:'wx'});
  return result;
}
