import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { discoverUiTarget, readUiPath, runUiPath } from './ui-path.mjs';

function fixture(overrides={}) {
  const file=join(mkdtempSync(join(tmpdir(),'indro-ui-path-')),'path.json');
  writeFileSync(file,JSON.stringify({schema:'indro.uai.path.v1',id:'fl.channel-rack',target:{process_name:'FL64',window_title_regex:'FL Studio'},steps:[{id:'open-rack',action:'key',key:'{F6}'},{id:'settle',action:'wait',ms:100},{id:'pick',action:'click',x:.5,y:.5}],...overrides}));
  return file;
}

test('validates a bounded portable UI path',()=>assert.equal(readUiPath(fixture()).steps.length,3));
test('rejects unsafe coordinates and unsupported actions',()=>{
  assert.throws(()=>readUiPath(fixture({steps:[{id:'x',action:'click',x:2,y:0}]})),/UI_PATH_INVALID/);
  assert.throws(()=>readUiPath(fixture({steps:[{id:'x',action:'shell'}]})),/UI_PATH_INVALID/);
  assert.throws(()=>readUiPath(fixture({steps:[{id:'x',action:'key',key:'Alt+F4'}]})),/UI_PATH_INVALID/);
});
test('accepts bounded text, scroll, right-click and rejects aggregate wait overflow',()=>{
  assert.equal(readUiPath(fixture({steps:[{id:'a',action:'text',text:'hello'},{id:'b',action:'scroll',x:.5,y:.5,delta:-120},{id:'c',action:'click',x:.2,y:.3,button:'right',count:1}]})).steps.length,3);
  assert.throws(()=>readUiPath(fixture({steps:[{id:'a',action:'wait',ms:10000},{id:'b',action:'wait',ms:10000},{id:'c',action:'wait',ms:10000},{id:'d',action:'wait',ms:1}]})),/UI_PATH_INVALID/);
});
test('discovery is observation-only and defines the normalized coordinate frame',()=>{
  const result=discoverUiTarget({processName:'FL64',windowTitleRegex:'FL Studio',outputDirectory:'x'},{runner:()=>({process_id:1,bounds:{width:800,height:600},screenshot:{path:'x.png',sha256:'a'}})});
  assert.equal(result.verdict,'DISCOVERED'); assert.equal(result.mutation,false); assert.equal(result.coordinate_contract.x,'normalized-0..1');
});
test('runner emits porcelain execution without claiming state or effect',()=>{
  const result=runUiPath(fixture(),{runner:()=>({executed:true,before:{window_title:'FL'},after:{window_title:'FL'},input_ledger:[{sequence:1}],evidence:{}})});
  assert.equal(result.verdict,'EXECUTED_UNVERIFIED'); assert.equal(result.milestones.STATE_CONFIRMED,false); assert.equal(result.milestones.EFFECT_VERIFIED,false);
});
test('runner failure remains a machine-readable non-success receipt',()=>{
  const result=runUiPath(fixture(),{runner:()=>{throw new Error('UI_PATH_TARGET_CHANGED:2')}});
  assert.equal(result.verdict,'EXECUTION_FAILED'); assert.equal(result.milestones.EXECUTED,false);
  assert.equal(result.failure.code,'UI_PATH_TARGET_CHANGED');
});
