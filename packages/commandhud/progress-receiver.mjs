import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

const inbox = process.argv[2];
if (!inbox || process.argv.length !== 3) throw new Error('Usage: node progress-receiver.mjs INBOX');

// This local adapter only reads the producer's compact inbox. It has no home
// executor binding. The inbox must be writable only by the trusted producer.
const server = createServer(async (request, response) => {
  const match = /^\/progress\/([a-f0-9]{64})$/.exec(request.url);
  if (request.method !== 'GET' || !match) {
    response.writeHead(request.method === 'GET' ? 404 : 405).end();
    return;
  }
  try {
    const row = JSON.parse(await readFile(join(inbox, match[1] + '.json'), 'utf8'));
    const { id, observedUtc, checkoutHead, localMain, githubMain, status } = row;
    if (id !== match[1] || ![checkoutHead, localMain, githubMain].every(value =>
      typeof value === 'string' && /^[a-f0-9]{40}$/.test(value)) ||
      !['aligned', 'different-revisions'].includes(status)) {
      response.writeHead(422).end();
      return;
    }
    const age = Date.now() - Date.parse(observedUtc);
    const fresh = age >= 0 && age <= 5 * 60_000;
    response.writeHead(fresh ? 200 : 410, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' })
      .end(JSON.stringify({ schema: 'commandhud.progress/v1', project: 'Digital Breakdown',
        authority: 'indrolend/data-game:refs/heads/main', id, observedUtc, checkoutHead, localMain, githubMain,
        status: fresh ? status : 'stale', check: 'unmeasured', job: 'unmeasured' }));
  } catch (error) {
    response.writeHead(error.code === 'ENOENT' ? 404 : 500).end();
  }
});
server.listen(0, '127.0.0.1', () => console.log(server.address().port));
