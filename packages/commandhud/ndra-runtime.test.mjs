import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('./fixtures/ndra-residue/', import.meta.url));
const load = name => readFileSync(root + name, 'utf8')
  .trim().split(/\r?\n/).map(JSON.parse);

function compare(a, b) {
  assert.equal(a.length, b.length);
  const differences = [];
  for (let i = 0; i < a.length; i++) {
    assert.equal(a[i].case, b[i].case);
    assert.equal(a[i].tick, b[i].tick);
    for (const field of ['velocity', 'position', 'life', 'surface_flags']) {
      if (JSON.stringify(a[i].post[field]) !== JSON.stringify(b[i].post[field]))
        differences.push({ case: a[i].case, tick: a[i].tick, field: `post.${field}` });
    }
    if (a[i].native_attracted !== b[i].native_attracted)
      differences.push({ case: a[i].case, tick: a[i].tick, field: 'native_attracted' });
  }
  return differences;
}

test('paired native traces reproduce known counterexample', () => {
  const differences = compare(load('original.jsonl'), load('migrated.jsonl'));
  assert.deepEqual(differences, [
    { case: 'B_airborne', tick: 0, field: 'post.velocity' },
    { case: 'B_airborne', tick: 0, field: 'native_attracted' },
    { case: 'C_grounded_to_airborne', tick: 1, field: 'post.velocity' },
    { case: 'C_grounded_to_airborne', tick: 1, field: 'native_attracted' }
  ]);
});

test('reversed traces preserve counterexample locations', () => {
  const forward = compare(load('original.jsonl'), load('migrated.jsonl'));
  const reverse = compare(load('migrated.jsonl'), load('original.jsonl'));
  assert.deepEqual(reverse, forward);
});

test('identical traces have no differences', () => {
  const trace = load('original.jsonl');
  assert.deepEqual(compare(trace, trace), []);
});

