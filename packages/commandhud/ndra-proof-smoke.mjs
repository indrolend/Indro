import { proveBounded } from './ndra-proof.mjs';
import assert from 'node:assert/strict';

const equivalent = proveBounded({
  variables: { x: [-100, 100] },
  left: ['+', 'x', 'x'],
  right: ['*', 2, 'x']
});
assert.equal(equivalent.status, 'BOUNDED_EQUIVALENT');
assert.equal(equivalent.checked, 201);

const mutant = proveBounded({
  variables: { x: [-100, 100] },
  left: ['+', 'x', 'x'],
  right: ['+', ['*', 2, 'x'], 1]
});
assert.equal(mutant.status, 'COUNTEREXAMPLE');
assert.deepEqual(mutant.input, { x: -100 });
assert.equal(mutant.leftOutput, -200);
assert.equal(mutant.rightOutput, -199);

console.log('PASS: equivalence and counterexample assertions');
