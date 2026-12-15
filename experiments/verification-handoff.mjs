import { existsSync } from 'node:fs';
import { join } from 'node:path';

// Transfer the behavioral check, then rediscover the current runner.
export function probePlan(root, expected) {
  if (existsSync(join(root, 'package.json'))) {
    return {
      command: process.execPath,
      args: ['--test', '--test-isolation=none', '--test-reporter=tap', '--test-name-pattern=^' + expected + '$', 'test/*.test.cjs'],
    };
  }
  if (existsSync(join(root, 'tests', 'test_qbench.py'))) {
    return { command: 'python', args: ['-m', 'unittest', 'discover', '-s', 'tests', '-k', expected, '-v'] };
  }
  return null;
}
