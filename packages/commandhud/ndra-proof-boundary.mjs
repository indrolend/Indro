import { proveBounded } from './ndra-proof.mjs';

const cases = [
  {
    name: 'Multiple variables',
    spec: {
      variables: { x: [-2, 2], y: [-2, 2] },
      left: ['+', 'x', 'y'],
      right: ['+', 'y', 'x']
    }
  },
  {
    name: 'Unsupported operator',
    spec: {
      variables: { x: [0, 1] },
      left: ['/', 'x', 2],
      right: 'x'
    }
  },
  {
    name: 'Unsafe arithmetic',
    spec: {
      variables: { x: [9007199254740991, 9007199254740991] },
      left: ['+', 'x', 1],
      right: 'x'
    }
  },
  {
    name: 'Excessive domain',
    spec: {
      variables: { x: [0, 100000] },
      left: 'x',
      right: 'x'
    }
  },
  {
    name: 'Invalid domain',
    spec: {
      variables: { x: [5, 0] },
      left: 'x',
      right: 'x'
    }
  }
];

for (const test of cases) {
  try {
    const result = proveBounded(test.spec);
    console.log(JSON.stringify({ test: test.name, result }));
  } catch (error) {
    console.log(JSON.stringify({
      test: test.name,
      status: 'REJECTED',
      reason: error.message
    }));
  }
}
