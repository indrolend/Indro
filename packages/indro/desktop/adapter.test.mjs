import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { createAuthorization, executeDesktopOperation } from './adapter.mjs';

const identity = { pid:77, process:'mspaint', title:'Untitled - Paint', handle:1, path:'C:\\Paint\\mspaint.exe', start_time:'2026-10-27T00:00:00.000Z', package:'Microsoft.Paint_1_x64__8wekyb3d8bbwe', version:'1' };
function fixture(operations) { const root=mkdtempSync(join(tmpdir(),'indro-desktop-')); const workspace=join(root,'workspace'); mkdirSync(workspace); const out=join(root,'auth.json');
  createAuthorization({ pid:77, workspace, operations, out }, { processRunner:()=>JSON.stringify(identity) }); return { root, workspace, out }; }

test('authorization binds Paint identity and rejects mutation without explicit decision', () => {
  const f=fixture(['control.invoke']); assert.throws(()=>executeDesktopOperation({ authorization:f.out, operation:'control.invoke', selector:{name:'Resize'} }, { processRunner:()=>JSON.stringify(identity) }), /EXPLICIT_MUTATION/);
});
test('ambiguous controls fail closed', () => { const f=fixture(['control.invoke']); const result=executeDesktopOperation({ authorization:f.out, operation:'control.invoke', selector:{name:'Resize'}, authorizeMutation:true },
  { processRunner:()=>JSON.stringify(identity), uiaRunner:()=>({ status:1, stdout:JSON.stringify({ok:false,error:'AMBIGUOUS_CONTROL:2'}) }) }); assert.equal(result.status,'REJECTED'); assert.match(result.reason,/AMBIGUOUS/); });
test('timeout preserves uncertainty and prohibits retry', () => { const f=fixture(['control.setValue']); const result=executeDesktopOperation({ authorization:f.out, operation:'control.setValue', selector:{automationId:'Width'}, value:'320', authorizeMutation:true },
  { processRunner:()=>JSON.stringify(identity), uiaRunner:()=>({ error:{code:'ETIMEDOUT'}, stdout:'' }) }); assert.equal(result.status,'UNCERTAIN'); assert.equal(result.retry_permitted,false); });
test('path-shaped values cannot escape authorized workspace', () => { const f=fixture(['control.setValue']); assert.throws(()=>executeDesktopOperation({ authorization:f.out, operation:'control.setValue', selector:{name:'File name:'}, value:'C:\\elsewhere\\x.png', authorizeMutation:true }, { processRunner:()=>JSON.stringify(identity) }), /OUTSIDE_WORKSPACE/); });
