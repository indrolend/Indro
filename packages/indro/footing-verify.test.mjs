import test from 'node:test';
import assert from 'node:assert/strict';
import { judgeFooting } from './footing-verify.mjs';

test('full trace finds the first loss after stable footing', () => {
  assert.deepEqual(judgeFooting('0011110110', 10), { armed: 5, violation: 7 });
  assert.deepEqual(judgeFooting('1110', 4), { armed: 3, violation: 4 });
});

test('unarmed and stable traces report distinct observations', () => {
  assert.deepEqual(judgeFooting('010110', 6), { armed: 0, violation: 0 });
  assert.deepEqual(judgeFooting('011111', 6), { armed: 4, violation: 0 });
});

test('full replay cannot certify an incomplete or malformed trace', () => {
  assert.throws(() => judgeFooting('111', 5), /declared trace/);
  assert.throws(() => judgeFooting('111x', 4), /declared trace/);
});
