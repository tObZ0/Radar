// SIGIL altar server: real HTTP 402 endpoints for every etched rune.
//   node server.js            -> simulation altar (sim chain + sim Lightning), seeded
//   SIGIL_LIGHTNING=lnd|cln|lnbits node server.js -> real BOLT11 invoices from your node (see README)
//   ANTHROPIC_API_KEY=… node server.js -> oracle spells answer with Claude
//   SIGIL_NETWORK=mainnet node server.js -> real chain; spells bound from confirmed reveals only
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomBytes } from 'node:crypto';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { FileStore } from './store.js';
import { seed } from './public/lib/altar.js';
import { makeAltar } from './make.js';

const here = fileURLToPath(new URL('.', import.meta.url));
const PORT = Number(process.env.PORT ?? 8402);
const dataDir = process.env.SIGIL_DATA_DIR ?? join(here, 'data');

// The macaroon signing key: env wins, else a private key file created once.
function loadRootKey() {
  if (process.env.SIGIL_ROOT_KEY) return process.env.SIGIL_ROOT_KEY;
  const file = join(dataDir, 'root.key');
  try { return readFileSync(file, 'utf8').trim(); } catch (e) { if (e.code !== 'ENOENT') throw e; }
  mkdirSync(dataDir, { recursive: true, mode: 0o700 });
  const key = randomBytes(32).toString('hex');
  writeFileSync(file, key + '\n', { mode: 0o600, flag: 'wx' });
  console.log(`created ${file} (keep it private; it signs every L402 token)`);
  return key;
}
const rootKey = loadRootKey();

// One state file per network and Lightning backend, so simulated spells never mix with real-money ones.
const net = process.env.SIGIL_NETWORK && process.env.SIGIL_NETWORK !== 'sim' ? process.env.SIGIL_NETWORK : null;
const ln = (process.env.SIGIL_LIGHTNING || (net ? 'none' : 'sim')).toLowerCase();
const store = new FileStore(join(dataDir, `altar-${net ? `${net}-` : ''}${ln}.json`));
const { altar, lightning, chain, sim, network } = await makeAltar({ rootKey, store });
if (!sim && !altar.adminToken && !network) console.warn('SIGIL_ADMIN_TOKEN is not set: anyone can etch spells on this altar');
if (altar.restore(await store.load())) {
  console.log(`restored ${altar.spells.size} spells and ${altar.tokens.size} live tokens from ${store.path}`);
} else if (!network && process.env.SIGIL_SEED !== '0') {
  await seed(altar);
  await altar.persist();
}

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
  console.log(`SIGIL altar on http://localhost:${PORT}  (${network ?? 'simulation'}, block ${altar.chain.tip()} via ${chain.name}, lightning ${lightning.name}${lightning.simulated ? ' (simulated)' : ''}, holders ${altar.holders?.name ?? 'off'}, oracle ${altar.oracle ? 'live' : 'offline'})`);
});
