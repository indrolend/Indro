import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { compileRecipes } from './recipe-compiler.mjs';

test('compiles, redacts, deduplicates and incrementally retains transcript tool calls', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'indro-recipes-')), input = path.join(root, 'transcript.jsonl'), output = path.join(root, 'skill');
  const call = { type: 'function_call', call_id: '1', name: 'exec_command', arguments: JSON.stringify({ cmd: 'db test', yield_time_ms: 30000, api_key: 'sk-secretsecretsecret' }) };
  await writeFile(input, [call, { type: 'function_call_output', call_id: '1', output: 'PASS' }, { ...call, call_id: '2' }, { type: 'function_call_output', call_id: '2', output: 'PASS' }].map(JSON.stringify).join('\n'));
  const first = await compileRecipes([input], output), second = await compileRecipes([input], output);
  assert.deepEqual({ calls: first.calls, retained: first.retained, added: first.addedSources }, { calls: 2, retained: 1, added: 1 });
  assert.equal(second.addedSources, 0);
  const index = JSON.parse(await readFile(path.join(output, 'references', 'recipes.json'), 'utf8'));
  assert.equal(index.recipes[0].uses, 2);
  assert.equal(index.recipes[0].arguments.yield_time_ms, undefined);
  assert.equal(index.recipes[0].arguments.api_key, '<redacted>');
  assert.match(await readFile(path.join(output, 'SKILL.md'), 'utf8'), /db test/);
  assert.match(await readFile(path.join(output, 'AGENTS.indro.md'), 'utf8'), /revalidate or escalate/);
});

test('extracts native commands from Codex custom calls and rejects polling noise', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'indro-codex-')), input = path.join(root, 'rollout.jsonl'), output = path.join(root, 'skill');
  const rows = [
    { payload: { type: 'custom_tool_call', call_id: 'c1', name: 'exec', input: 'await tools.exec_command({"cmd":"db status","max_output_tokens":2000})' } },
    { payload: { type: 'custom_tool_call_output', call_id: 'c1', output: 'PASS' } },
    { payload: { type: 'custom_tool_call', call_id: 'c3', name: 'exec', input: 'await tools.exec_command({"cmd":"db status","max_output_tokens":4000})' } },
    { payload: { type: 'custom_tool_call_output', call_id: 'c3', output: 'PASS' } },
    { payload: { type: 'function_call', call_id: 'c2', name: 'wait', arguments: '{"max_tokens":2000}' } },
    { payload: { type: 'function_call_output', call_id: 'c2', output: 'done' } },
  ];
  await writeFile(input, rows.map(JSON.stringify).join('\n'));
  const result = await compileRecipes([input], output);
  const index = JSON.parse(await readFile(path.join(output, 'references', 'recipes.json'), 'utf8'));
  assert.equal(result.calls, 2);
  assert.equal(index.recipes[0].tool, 'exec_command');
  assert.equal(index.recipes[0].arguments.cmd, 'db status');
});

test('retains candidates across incremental imports with exact nested identity', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'indro-incremental-'));
  const files = [];
  for (const [id, target, reverse] of [
    ['1', { tile: 'Field', settings: [1, 2] }, false],
    ['2', { settings: [1, 2], tile: 'Field' }, true],
    ['3', { tile: 'City', settings: [1, 2] }, false],
    ['4', { tile: 'Field', settings: [2, 1] }, false]
  ]) {
    const file = path.join(root, id + '.json');
    const params = reverse ? { target, action: 'capture' } : { action: 'capture', target };
    await writeFile(file, JSON.stringify([
      { type: 'function_call', name: 'fixture', call_id: id, arguments: params },
      { type: 'function_call_output', call_id: id, output: 'PASS' }
    ]));
    files.push(file);
  }
  const incremental = path.join(root, 'incremental'), batch = path.join(root, 'batch');
  assert.equal((await compileRecipes([files[0]], incremental)).retained, 0);
  assert.equal((await compileRecipes([files[1]], incremental)).retained, 1);
  assert.equal((await compileRecipes(files, incremental)).calls, 2);
  await compileRecipes(files, batch);
  const readIndex = async directory => JSON.parse(await readFile(path.join(directory, 'references', 'recipes.json'), 'utf8'));
  const index = await readIndex(incremental);
  assert.deepEqual(index, await readIndex(batch));
  assert.equal(index.recipes.length, 1);
  assert.equal(index.recipes[0].uses, 2);
  assert.equal(index.candidates.length, 2);
});

test('rejects an old index without overwriting its retained evidence', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'indro-old-index-'));
  const references = path.join(root, 'references');
  await mkdir(references);
  const file = path.join(references, 'recipes.json');
  const legacy = '{"schema":"indro.recipe-index/v1","sources":{},"recipes":[]}';
  await writeFile(file, legacy);
  await assert.rejects(compileRecipes([], root), /replay the original transcripts/);
  assert.equal(await readFile(file, 'utf8'), legacy);
});
