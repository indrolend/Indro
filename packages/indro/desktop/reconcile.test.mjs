import assert from 'node:assert/strict';
import test from 'node:test';
import { RECONCILIATION_OPERATIONS, reconcileState } from './reconcile.mjs';

test('late valid correlated completion is saved',()=>assert.equal(reconcileState({processIdentityVerified:true,targetArtifact:{valid:true,correlated:true}}),'SAVED'));
test('misleading existing artifact remains unknown',()=>assert.equal(reconcileState({processIdentityVerified:true,targetArtifact:{valid:true,correlated:false}}),'UNKNOWN'));
test('wrong or missing artifact alone is not rejection',()=>assert.equal(reconcileState({processIdentityVerified:true,targetArtifact:{valid:false,correlated:true}}),'UNKNOWN'));
test('explicit rejection is rejected',()=>assert.equal(reconcileState({explicitRejection:{observed:true}}),'REJECTED'));
test('affirmative progress is pending',()=>assert.equal(reconcileState({affirmativePending:{observed:true}}),'PENDING'));
test('pending never overrides a valid correlated artifact',()=>assert.equal(reconcileState({processIdentityVerified:true,targetArtifact:{valid:true,correlated:true},affirmativePending:{observed:true}}),'SAVED'));
test('absence of affirmative evidence remains unknown',()=>assert.equal(reconcileState({processIdentityVerified:false}),'UNKNOWN'));
test('reconciliation operation alphabet is read-only',()=>assert.deepEqual(RECONCILIATION_OPERATIONS,['window.inspect','control.list']));
