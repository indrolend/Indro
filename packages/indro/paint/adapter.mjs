import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';
import { verifyPng } from './artifact.mjs';

export const PAINT_DRIVER_SCHEMA = 'indro.paint.driver.v1';

export function createPaintDriver({ command = process.env.INDRO_PAINT_DRIVER, spawn = spawnSync } = {}) {
  if (!command) throw new Error('PAINT_DRIVER_UNAVAILABLE');
  return {
    name: 'indro-paint-external-driver',
    request(operation, arguments_) {
      const request = { schema: PAINT_DRIVER_SCHEMA, operation, arguments: arguments_ };
      const result = spawn(command, [], { input: `${JSON.stringify(request)}\n`, encoding: 'utf8', windowsHide: true });
      if (result.error || result.status !== 0) throw new Error(`PAINT_DRIVER_FAILED:${result.error?.message ?? result.stderr?.trim() ?? result.status}`);
      let response;
      try { response = JSON.parse(result.stdout); } catch { throw new Error('PAINT_DRIVER_INVALID_RESPONSE'); }
      if (response?.schema !== PAINT_DRIVER_SCHEMA || response.operation !== operation) throw new Error('PAINT_DRIVER_IDENTITY_MISMATCH');
      if (response.error) throw new Error(response.error);
      return response;
    },
  };
}

export function resizeExport({ width, height, output, driver }) {
  const destination = resolve(output);
  const response = driver.request('resize-export', { width, height, output: destination, format: 'png', overwrite: false });
  const verification = verifyPng(destination, { width, height });
  return {
    valid: response.executed === true && verification.valid,
    driver: driver.name,
    request: { width, height, output: destination, overwrite: false },
    response,
    verification,
    limitations: ['UI-driver execution is not native headless execution', 'Visual or semantic image quality is not verified'],
  };
}
