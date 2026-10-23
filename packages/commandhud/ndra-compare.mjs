import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { extname, join, relative, resolve } from 'node:path';

const EXTENSIONS = new Set(['.cpp', '.cc', '.c', '.hpp', '.h', '.gd', '.js', '.mjs']);
const IGNORE = new Set(['.git', 'node_modules', 'build', 'dist', '.godot', '.venv', 'vendor']);

function digest(value) {
  return createHash('sha256').update(value).digest('hex');
}

function scan(root) {
  const files = [];
  function walk(dir) {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (
        IGNORE.has(entry.name) ||
        /^build(?:[-_].*)?$/i.test(entry.name) ||
        /^cmake-build(?:[-_].*)?$/i.test(entry.name) ||
        ['_deps', 'godot-cpp', '__pycache__', 'third_party', 'third-party'].includes(entry.name.toLowerCase())
      ) continue;
      const path = join(dir, entry.name);
      if (entry.isDirectory()) walk(path);
      else if (entry.isFile() && EXTENSIONS.has(extname(entry.name).toLowerCase())) {
        const source = readFileSync(path, 'utf8');
        files.push({
          path: relative(root, path).replaceAll('\\', '/'),
          language: extname(entry.name).toLowerCase(),
          hash: digest(source),
          bytes: Buffer.byteLength(source),
          lines: source.split(/\r?\n/).length,
          source
        });
      }
    }
  }
  walk(root);
  return files.sort((a, b) => a.path.localeCompare(b.path));
}

function normalize(source) {
  return source
    .replace(/\r\n/g, '\n')
    .replace(/[ \t]+/g, ' ')
    .trim();
}

function extract(file) {
  const normalized = normalize(file.source);
  return {
    schema: 'ndra.semantic-model/v1',
    path: file.path,
    language: file.language,
    sourceHash: file.hash,
    normalizedHash: digest(normalized),
    properties: {
      bytes: file.bytes,
      lines: file.lines
    },
    extraction: {
      method: 'text-normalization',
      semanticCompleteness: false
    }
  };
}

function compare(left, right) {
  if (!left || !right) return { status: 'UNKNOWN', reason: 'No corresponding source file' };
  if (left.sourceHash === right.sourceHash) {
    return { status: 'IDENTICAL_SOURCE', reason: 'Exact source bytes match' };
  }
  if (left.normalizedHash === right.normalizedHash) {
    return { status: 'NORMALIZED_TEXT_MATCH', reason: 'Whitespace-normalized text matches; semantic equivalence not established' };
  }
  return { status: 'UNKNOWN', reason: 'Different source text; semantic equivalence not established' };
}

export function compareRepositories(leftPath, rightPath, outputPath) {
  const leftRoot = resolve(leftPath);
  const rightRoot = resolve(rightPath);
  const out = resolve(outputPath);

  if (!existsSync(leftRoot) || !existsSync(rightRoot)) {
    throw new Error('Both source directories must exist');
  }
  if (existsSync(out)) {
    throw new Error(`Refusing to overwrite existing evidence: ${out}`);
  }

  const left = scan(leftRoot).map(extract);
  const right = scan(rightRoot).map(extract);
  const leftMap = new Map(left.map(x => [x.path, x]));
  const rightMap = new Map(right.map(x => [x.path, x]));
  const paths = [...new Set([...leftMap.keys(), ...rightMap.keys()])].sort();

  const rightByHash = new Map();
  for (const file of right) {
    const matches = rightByHash.get(file.sourceHash) ?? [];
    matches.push(file.path);
    rightByHash.set(file.sourceHash, matches);
  }

  const matchedRight = new Set();
  const results = [];

  for (const file of left) {
    const samePath = rightMap.get(file.path);
    if (samePath) {
      matchedRight.add(samePath.path);
      results.push({
        path: file.path,
        rightPath: samePath.path,
        ...compare(file, samePath)
      });
      continue;
    }

    const candidates = rightByHash.get(file.sourceHash) ?? [];
    const match = candidates.find(path => !matchedRight.has(path));
    if (match) {
      matchedRight.add(match);
      results.push({
        path: file.path,
        rightPath: match,
        status: 'IDENTICAL_SOURCE',
        reason: 'Exact source bytes match across different paths'
      });
    } else {
      results.push({
        path: file.path,
        status: 'UNKNOWN',
        reason: 'No matched source file'
      });
    }
  }

  for (const file of right) {
    if (!matchedRight.has(file.path)) {
      results.push({
        path: null,
        rightPath: file.path,
        status: 'UNKNOWN',
        reason: 'No matched source file'
      });
    }
  }

  const counts = {};
  for (const result of results) counts[result.status] = (counts[result.status] || 0) + 1;

  const report = {
    schema: 'ndra.repository-comparison/v1',
    generatedAt: new Date().toISOString(),
    left: leftRoot,
    right: rightRoot,
    summary: counts,
    files: results,
    limitations: [
      'This initial engine compares source identity, not program behavior.',
      'Different filenames are not automatically matched by function or semantic role.',
      'No solver-backed equivalence or counterexample proof is performed.'
    ]
  };

  mkdirSync(out, { recursive: true });
  writeFileSync(join(out, 'report.json'), JSON.stringify(report, null, 2));
  writeFileSync(join(out, 'left-model.json'), JSON.stringify(left, null, 2));
  writeFileSync(join(out, 'right-model.json'), JSON.stringify(right, null, 2));

  return { output: out, summary: counts };
}


