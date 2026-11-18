import { verifyPng } from './artifact.mjs';
import { createPaintDriver, resizeExport } from './adapter.mjs';

const USAGE = `indro paint doctor --json
indro paint resize-export --width N --height N --output PATH --json
indro paint verify --file PATH --width N --height N --json`;

export async function runPaintCli(argv, out = console.log, dependencies = {}) {
  const option = name => { const index = argv.indexOf(name); return index >= 0 ? argv[index + 1] : undefined; };
  try {
    if (!argv.includes('--json')) throw new Error('JSON_REQUIRED');
    if (argv[0] === 'doctor') {
      const driver = dependencies.driver ?? createPaintDriver(dependencies);
      const response = driver.request('doctor', {});
      out(JSON.stringify({ connected: true, driver: driver.name, response, native_headless: false }, null, 2));
      return 0;
    }
    if (argv[0] === 'resize-export') {
      const width = Number(option('--width'));
      const height = Number(option('--height'));
      const output = option('--output');
      if (!output) throw new Error('OUTPUT_PATH_REQUIRED');
      if (!Number.isInteger(width) || width < 1 || !Number.isInteger(height) || height < 1) throw new Error('INVALID_EXPECTED_DIMENSIONS');
      const driver = dependencies.driver ?? createPaintDriver(dependencies);
      const result = resizeExport({ width, height, output, driver });
      out(JSON.stringify(result, null, 2));
      return result.valid ? 0 : 1;
    }
    if (argv[0] !== 'verify') throw new Error('UNSUPPORTED_PAINT_COMMAND');
    const file = option('--file');
    const width = Number(option('--width'));
    const height = Number(option('--height'));
    if (!file) throw new Error('ARTIFACT_PATH_REQUIRED');
    if (!Number.isInteger(width) || width < 1 || !Number.isInteger(height) || height < 1) throw new Error('INVALID_EXPECTED_DIMENSIONS');
    const result = verifyPng(file, { width, height });
    out(JSON.stringify(result, null, 2));
    return result.valid ? 0 : 1;
  } catch (error) {
    out(JSON.stringify({ error: error.message, usage: USAGE }, null, 2));
    return 1;
  }
}
