import { readFileSync } from 'node:fs';

function evaluate(node, env) {
  if (typeof node === 'number') {
    if (!Number.isSafeInteger(node)) throw new Error('Unsafe integer literal');
    return node;
  }
  if (typeof node === 'string') {
    if (!(node in env)) throw new Error(`Unknown variable: ${node}`);
    return env[node];
  }
  if (!Array.isArray(node) || node.length !== 3) {
    throw new Error('Unsupported expression');
  }

  const [op, a, b] = node;
  const x = evaluate(a, env);
  const y = evaluate(b, env);

  let result;
  switch (op) {
    case '+': result = x + y; break;
    case '-': result = x - y; break;
    case '*': result = x * y; break;
    case '==': return x === y;
    case '<': return x < y;
    case '<=': return x <= y;
    case '>': return x > y;
    case '>=': return x >= y;
    default: throw new Error(`Unsupported operator: ${op}`);
  }

  if (!Number.isSafeInteger(result)) {
    throw new Error('Integer overflow or unsupported arithmetic');
  }
  return result;
}

export function proveBounded(spec) {
  const { variables, left, right } = spec;
  if (!variables || !left || !right) throw new Error('Invalid specification');

  const names = Object.keys(variables);
  const env = {};
  let checked = 0;
  const MAX_CASES = 100000;

  function visit(index) {
    if (index === names.length) {
      if (++checked > MAX_CASES) throw new Error('Domain exceeds 100000 cases');
      const a = evaluate(left, env);
      const b = evaluate(right, env);

      if (a !== b) {
        return {
          status: 'COUNTEREXAMPLE',
          input: { ...env },
          leftOutput: a,
          rightOutput: b,
          checked
        };
      }
      return null;
    }

    const name = names[index];
    const [min, max] = variables[name];

    if (!Number.isSafeInteger(min) ||
        !Number.isSafeInteger(max) ||
        min > max) {
      throw new Error(`Invalid domain for ${name}`);
    }

    for (let value = min; value <= max; value++) {
      env[name] = value;
      const failure = visit(index + 1);
      if (failure) return failure;
    }
    return null;
  }

  const failure = visit(0);
  return failure ?? {
    status: 'BOUNDED_EQUIVALENT',
    checked,
    scope: 'Exhaustive finite-domain comparison of declared expressions'
  };
}

if (process.argv[1] &&
    import.meta.url === new URL(`file:///${process.argv[1].replaceAll('\\', '/')}`).href) {
  const spec = JSON.parse(readFileSync(process.argv[2], 'utf8'));
  console.log(JSON.stringify(proveBounded(spec), null, 2));
}
