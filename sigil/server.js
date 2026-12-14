// SIGIL altar server: real HTTP 402 endpoints for every etched rune.
//   node server.js            -> simulation altar (sim chain + sim Lightning), seeded
//   ANTHROPIC_API_KEY=… node server.js -> oracle spells answer with Claude
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomBytes } from 'node:crypto';
import { Altar, seed } from './public/lib/altar.js';

const here = fileURLToPath(new URL('.', import.meta.url));
const PORT = Number(process.env.PORT ?? 8402);
const rootKey = process.env.SIGIL_ROOT_KEY ?? randomBytes(32).toString('hex');

async function makeOracle() {
  if (!process.env.ANTHROPIC_API_KEY && !process.env.ANTHROPIC_AUTH_TOKEN) return null;
  let Anthropic;
  try { ({ default: Anthropic } = await import('@anthropic-ai/sdk')); } catch { console.warn('oracle: @anthropic-ai/sdk not installed, oracles stay offline'); return null; }
  const client = new Anthropic();
  return async ({ system, input }) => {
    const res = await client.beta.messages.create({
      model: process.env.SIGIL_MODEL ?? 'claude-opus-5-5',
      max_tokens: 1024,
      output_config: { effort: 'low' },
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      system,
      messages: [{ role: 'user', content: input || 'Speak.' }],
    });
    if (res.stop_reason === 'refusal') return 'The oracle declines to answer that.';
    return res.content.filter((b) => b.type === 'text').map((b) => b.text).join('\n');
  };
}

const altar = new Altar({ rootKey, oracle: await makeOracle(), sim: true });
await seed(altar);

const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml' };

http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://${req.headers.host ?? 'localhost'}`);
    if (/^\/(api|s|mcp)(\/|$)/.test(url.pathname)) {
      const chunks = [];
      for await (const c of req) chunks.push(c);
      const request = new Request(url, {
        method: req.method,
        headers: Object.entries(req.headers).filter(([, v]) => typeof v === 'string'),
        body: ['GET', 'HEAD'].includes(req.method) ? undefined : Buffer.concat(chunks),
      });
      const response = await altar.handle(request);
      res.writeHead(response.status, Object.fromEntries(response.headers));
      res.end(Buffer.from(await response.arrayBuffer()));
      return;
    }
    const rel = normalize(url.pathname === '/' ? '/index.html' : url.pathname).replace(/^(\.\.[/\\])+/, '');
    const file = join(here, 'public', rel);
    if (!file.startsWith(join(here, 'public'))) { res.writeHead(403).end(); return; }
    const data = await readFile(file);
    res.writeHead(200, { 'content-type': types[extname(file)] ?? 'application/octet-stream' });
    res.end(data);
  } catch (e) {
    res.writeHead(e.code === 'ENOENT' ? 404 : 500, { 'content-type': 'text/plain' }).end(e.code === 'ENOENT' ? 'not found' : 'error');
  }
}).listen(PORT, () => {
  console.log(`SIGIL altar on http://localhost:${PORT}  (block ${altar.chain.tip()}, oracle ${altar.oracle ? 'live' : 'offline'})`);
});
