import test from 'node:test';
import assert from 'node:assert/strict';
import { proveBounded } from './ndra-proof.mjs';

test('exhaustive equivalent expressions', () => {
  const r = proveBounded({
    variables: { x: [-100, 100] },
    left: ['+', 'x', 'x'],
    right: ['*', 2, 'x']
  });
  assert.equal(r.status, 'BOUNDED_EQUIVALENT');
  assert.equal(r.checked, 201);
});

test('mutant produces concrete counterexample', () => {
  const r = proveBounded({
    variables: { x: [-100, 100] },
    left: ['+', 'x', 'x'],
    right: ['+', ['*', 2, 'x'], 1]
  });
  assert.equal(r.status, 'COUNTEREXAMPLE');
  assert.deepEqual(r.input, { x: -100 });
  assert.equal(r.leftOutput, -200);
  assert.equal(r.rightOutput, -199);
});

test('two-dimensional finite domain', () => {
  const r = proveBounded({
    variables: { x: [-2, 2], y: [-2, 2] },
    left: ['+', 'x', 'y'],
    right: ['+', 'y', 'x']
  });
  assert.equal(r.status, 'BOUNDED_EQUIVALENT');
  assert.equal(r.checked, 25);
});

test('unsupported operators are rejected', () => {
  assert.throws(() => proveBounded({
    variables: { x: [0, 1] },
    left: ['/', 'x', 2],
    right: 'x'
  }), /Unsupported operator/);
});

test('unsafe arithmetic is rejected', () => {
  assert.throws(() => proveBounded({
    variables: { x: [Number.MAX_SAFE_INTEGER, Number.MAX_SAFE_INTEGER] },
    left: ['+', 'x', 1],
    right: 'x'
  }), /Integer overflow/);
});

test('oversized domains are rejected', () => {
  assert.throws(() => proveBounded({
    variables: { x: [0, 100000] },
    left: 'x',
    right: 'x'
  }), /Domain exceeds/);
});

test('invalid domain bounds are rejected', () => {
  assert.throws(() => proveBounded({
    variables: { x: [5, 0] },
    left: 'x',
    right: 'x'
  }), /Invalid domain/);
});

test('unknown variables are rejected', () => {
  assert.throws(() => proveBounded({
    variables: { x: [0, 1] },
    left: 'missing',
    right: 'x'
  }), /Unknown variable/);
});
