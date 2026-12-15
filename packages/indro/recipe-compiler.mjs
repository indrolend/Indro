import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, readFile, readdir, rename, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';

const OMIT = /^(?:yield_time_ms|max_(?:output_)?tokens|timeout_ms|session_id|cell_id)$/i;
const SECRET = /(?:password|secret|authorization|cookie|api[_-]?key|access[_-]?token|bearer)/i;
const NOISE = /^(?:wait|write_stdin|functions\.wait)$/i;
const sha = value => createHash('sha256').update(value).digest('hex');
const stable = value => JSON.stringify(value);

function clean(value, key = '') {
  if (SECRET.test(key)) return '<redacted>';
  if (typeof value === 'string') return value.replace(/\bsk-[A-Za-z0-9_-]{12,}\b/g, '<redacted>');
  if (Array.isArray(value)) return value.map(item => clean(item));
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value)
    .filter(([name]) => !OMIT.test(name)).sort(([a], [b]) => a.localeCompare(b))
    .map(([name, item]) => [name, clean(item, name)]));
  return value;
}

function args(value) {
  if (!value) return {};
  if (typeof value === 'object') return clean(value);
  try { return clean(JSON.parse(value)); } catch { return { value: clean(String(value)) }; }
}

function callsFrom(document) {
  const calls = [], outputs = new Map(), visited = new Set();
  function walk(node) {
    if (!node || typeof node !== 'object' || visited.has(node)) return;
    visited.add(node);
    if ((node.type === 'function_call_output' || node.type === 'custom_tool_call_output' || node.type === 'tool_result') && (node.call_id || node.tool_call_id)) {
      const observed = JSON.stringify(node.output ?? node.content ?? '');
      outputs.set(node.call_id || node.tool_call_id, !node.is_error && !node.isError
        && !/Script failed|"exit_code"\s*:\s*[1-9]|Process exited with code [1-9]/i.test(observed));
    }
    if (node.type === 'function_call' && node.name) calls.push({ tool: node.name, arguments: args(node.arguments), callId: node.call_id });
    if (node.type === 'custom_tool_call' && node.name) {
      const input = String(node.input || '');
      if (/tools\.(?:write_stdin|wait)\s*\(/.test(input)) return;
      const commands = [...input.matchAll(/(?:"cmd"|cmd)\s*:\s*("(?:\\.|[^"\\])*")/g)].map(match => JSON.parse(match[1]));
      if (commands.length) for (const cmd of commands) calls.push({ tool: 'exec_command', arguments: { cmd }, callId: node.call_id });
      else calls.push({ tool: node.name, arguments: args(node.input), callId: node.call_id });
    }
    if (node.recipient_name && node.parameters) calls.push({ tool: node.recipient_name, arguments: args(node.parameters), callId: node.call_id });
    if (Array.isArray(node.tool_calls)) for (const item of node.tool_calls) {
      const fn = item.function || item;
      if (fn.name) calls.push({ tool: fn.name, arguments: args(fn.arguments), callId: item.id });
    }
    for (const value of Object.values(node)) walk(value);
  }
  walk(document);
  return calls.filter(call => !NOISE.test(call.tool)).map(call => ({ ...call, success: outputs.has(call.callId) ? outputs.get(call.callId) : null }));
}

async function filesAt(location) {
  const info = await stat(location);
  if (info.isFile()) return [location];
  const found = [];
  for (const entry of await readdir(location, { withFileTypes: true })) {
    const child = path.join(location, entry.name);
    if (entry.isDirectory()) found.push(...await filesAt(child));
    else if (/\.(?:json|jsonl|md)$/i.test(entry.name)) found.push(child);
  }
  return found.sort();
}

function parse(text, filename) {
  if (/\.jsonl$/i.test(filename)) return text.split(/\r?\n/).filter(Boolean).map(line => JSON.parse(line));
  return [JSON.parse(text)];
}

function recipeKey(call) { return sha(`${call.tool}\0${stable(call.arguments)}`); }
function leverage(recipe) {
  const native = /(?:exec_command|shell|terminal|command)/i.test(recipe.tool) ? 2 : 0;
  return recipe.successes * 3 + recipe.uses + native - recipe.failures * 4;
}

async function atomic(filename, content) {
  const temporary = `${filename}.${process.pid}.tmp`;
  await writeFile(temporary, content, 'utf8');
  await rename(temporary, filename);
}

function skill(recipes) {
  const rows = recipes.slice(0, 20).map((recipe, index) => {
    const payload = recipe.arguments.cmd || recipe.arguments.command || JSON.stringify(recipe.arguments);
    return `${index + 1}. **${recipe.tool}** — observed ${recipe.uses} time(s), success ${recipe.successes}, failure ${recipe.failures}\n   \`${String(payload).replace(/`/g, '\\`')}\``;
  }).join('\n');
  return `---\nname: indro-recipes\ndescription: Reuse locally observed, deduplicated tool recipes when repository or workstation work matches a retained operation.\n---\n\n# Indro recipes\n\nPrefer a matching retained native recipe before exploratory UI control or new agent reasoning. Revalidate repository, executable, and input assumptions before consequential execution. Treat missing or failed observations as unknown, never success.\n\n## Highest-leverage observed recipes\n\n${rows || 'No successful recipes retained yet.'}\n\nDetailed normalized arguments and counts are in \`references/recipes.json\`.\n`;
}

export async function compileRecipes(inputs, output) {
  const directory = path.resolve(output), indexFile = path.join(directory, 'references', 'recipes.json');
  const previous = existsSync(indexFile) ? JSON.parse(await readFile(indexFile, 'utf8')) : { schema: 'indro.recipe-index/v1', sources: {}, recipes: [] };
  const recipes = new Map((previous.candidates || previous.recipes).map(recipe => [recipe.id, recipe]));
  const sources = { ...previous.sources };
  let files = 0, calls = 0, addedSources = 0;
  for (const input of inputs) for (const filename of await filesAt(path.resolve(input))) {
    const text = await readFile(filename, 'utf8'), digest = sha(text);
    files += 1;
    if (sources[digest]) continue;
    const extracted = /\.md$/i.test(filename)
      ? markdownCalls(text)
      : callsFrom(parse(text, filename));
    for (const call of extracted) {
      const id = recipeKey(call), current = recipes.get(id) || { id, tool: call.tool, arguments: call.arguments, uses: 0, successes: 0, failures: 0, unknown: 0 };
      current.sources = [...new Set([...(current.sources || []), digest])];
      current.uses += 1;
      if (call.success === true) current.successes += 1;
      else if (call.success === false) current.failures += 1;
      else current.unknown += 1;
      recipes.set(id, current); calls += 1;
    }
    sources[digest] = { filename: path.basename(filename), bytes: Buffer.byteLength(text), calls: extracted.length };
    addedSources += 1;
  }
  const retained = [...recipes.values()].filter(recipe => recipe.uses > 1 && recipe.successes > recipe.failures)
    .map(recipe => ({ ...recipe, leverage: leverage(recipe) }))
    .sort((a, b) => b.leverage - a.leverage || b.uses - a.uses || a.id.localeCompare(b.id));
  const index = { schema: 'indro.recipe-index/v1', sources, candidates: [...recipes.values()], recipes: retained };
  await mkdir(path.join(directory, 'references'), { recursive: true });
  await atomic(indexFile, JSON.stringify(index, null, 2) + '\n');
  await atomic(path.join(directory, 'references', 'tools.json'), JSON.stringify([...new Set(retained.map(row => row.tool))].sort(), null, 2) + '\n');
  await atomic(path.join(directory, 'SKILL.md'), skill(retained));
  await atomic(path.join(directory, 'AGENTS.indro.md'), '# Indro competence include\n\nBefore inventing a workflow, consult `SKILL.md` and `references/recipes.json`. Use a retained recipe only when its assumptions match current state; otherwise revalidate or escalate.\n');
  return { files, addedSources, calls, candidates: recipes.size, retained: retained.length, output: directory };
}

export async function runCompileCli(argv) {
  const outputAt = argv.indexOf('--output'), inputs = argv.filter((value, index) => !value.startsWith('--') && index !== outputAt + 1);
  if (outputAt < 0 || !argv[outputAt + 1] || inputs.length === 0) {
    console.error('INDRO_COMPILE FAIL Usage: indro compile <transcript.json|transcript.md|directory>... --output <skill-directory>'); return 2;
  }
  try { console.log(JSON.stringify(await compileRecipes(inputs, argv[outputAt + 1]))); return 0; }
  catch (error) { console.error(`INDRO_COMPILE FAIL ${error.message}`); return 1; }
}


function markdownCalls(text) {
  const allowed = new Set([
    'bash', 'sh', 'zsh', 'shell', 'powershell', 'ps1',
    'pwsh', 'python', 'py', 'javascript', 'js',
    'typescript', 'ts', 'cmd', 'bat'
  ]);

  const calls = [];
  const pattern = /^\x60{3}([^\n\x60]*)\n([\s\S]*?)^\x60{3}[ \t]*$/gm;

  for (const match of text.matchAll(pattern)) {
    const language = match[1].trim().toLowerCase().split(/\s+/)[0];
    const cmd = match[2].trim();

    if (!allowed.has(language) || !cmd) continue;

    calls.push({
      tool: 'code_block',
      arguments: clean({ language, cmd }),
      success: null
    });
  }

  return calls;
}
