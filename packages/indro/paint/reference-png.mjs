import { readFileSync } from 'node:fs';
import { inflateSync, deflateSync } from 'node:zlib';

const signature = Buffer.from('89504e470d0a1a0a', 'hex');

function crc32(bytes) {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit += 1) crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function chunk(type, data = Buffer.alloc(0)) {
  const name = Buffer.from(type, 'ascii');
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0); name.copy(out, 4); data.copy(out, 8);
  out.writeUInt32BE(crc32(Buffer.concat([name, data])), 8 + data.length);
  return out;
}

export function createReferencePng(width, height, rgba = [255, 255, 255, 255]) {
  if (!Number.isInteger(width) || width < 1 || !Number.isInteger(height) || height < 1) throw new Error('INVALID_DIMENSIONS');
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0); ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; ihdr[9] = 6;
  const scanlines = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y += 1) {
    const row = y * (width * 4 + 1); scanlines[row] = 0;
    for (let x = 0; x < width; x += 1) Buffer.from(rgba).copy(scanlines, row + 1 + x * 4);
  }
  return Buffer.concat([signature, chunk('IHDR', ihdr), chunk('IDAT', deflateSync(scanlines)), chunk('IEND')]);
}

export function decodeReferencePng(input) {
  const bytes = Buffer.isBuffer(input) ? input : readFileSync(input);
  const issues = [];
  if (bytes.length < 8 || !bytes.subarray(0, 8).equals(signature)) return { valid: false, issues: ['PNG_SIGNATURE_INVALID'] };
  let offset = 8; let ihdr = null; const idat = []; let ended = false;
  while (offset < bytes.length) {
    if (offset + 12 > bytes.length) { issues.push('PNG_CHUNK_TRUNCATED'); break; }
    const length = bytes.readUInt32BE(offset); const end = offset + 12 + length;
    if (end > bytes.length) { issues.push('PNG_CHUNK_TRUNCATED'); break; }
    const type = bytes.toString('ascii', offset + 4, offset + 8);
    const data = bytes.subarray(offset + 8, offset + 8 + length);
    const expected = bytes.readUInt32BE(offset + 8 + length);
    if (crc32(Buffer.concat([Buffer.from(type), data])) !== expected) issues.push(`PNG_CRC_INVALID:${type}`);
    if (type === 'IHDR') ihdr = Buffer.from(data);
    else if (type === 'IDAT') idat.push(Buffer.from(data));
    else if (type === 'IEND') { ended = true; offset = end; break; }
    offset = end;
  }
  if (!ihdr || ihdr.length !== 13) issues.push('PNG_IHDR_INVALID');
  if (!idat.length) issues.push('PNG_IDAT_MISSING');
  if (!ended) issues.push('PNG_IEND_MISSING');
  if (offset !== bytes.length) issues.push('PNG_TRAILING_BYTES');
  let width = null; let height = null;
  if (ihdr?.length === 13) {
    width = ihdr.readUInt32BE(0); height = ihdr.readUInt32BE(4);
    if (ihdr[8] !== 8 || ihdr[9] !== 6 || ihdr[10] || ihdr[11] || ihdr[12]) issues.push('PNG_UNSUPPORTED_ENCODING');
  }
  if (idat.length && width && height) {
    try {
      const pixels = inflateSync(Buffer.concat(idat));
      if (pixels.length !== (width * 4 + 1) * height) issues.push('PNG_DECODED_SIZE_INVALID');
      for (let y = 0; y < height; y += 1) if (pixels[y * (width * 4 + 1)] !== 0) issues.push('PNG_FILTER_UNSUPPORTED');
    } catch { issues.push('PNG_DECODE_FAILED'); }
  }
  return { valid: issues.length === 0, issues, width, height, bytes: bytes.length };
}
