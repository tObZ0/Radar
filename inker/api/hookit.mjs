/* Inker helper. hookit.fun lets any website read its token list, but not its quote prices,
   ETH price or module counts, so browsers block those. This file relays them, read-only.
   Local:  node api/hookit.mjs   then open http://localhost:8787
   Vercel: deployed as is, this becomes the /api/hookit function. No dependencies, no keys. */
import http from "node:http";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

const SITE = "https://www.hookit.fun";
const ROUTES = {
  quotes: () => "/api/launch-quotes",
  stats: () => "/api/protocol-stats",
  explore: () => "/explore",
  launch: a => /^0x[0-9a-fA-F]{40}$/.test(a || "") ? "/api/launches/" + a : null
};
const cache = new Map();

/* Visitors share one request to hookit.fun per 20 seconds, however many there are. */
function load(path) {
  const hit = cache.get(path);
  if (hit && Date.now() - hit.at < 20000) return hit.job;
  if (cache.size > 300) cache.clear();
  const job = read(path);
  cache.set(path, { at: Date.now(), job });
  job.catch(() => cache.delete(path));
  return job;
}
async function read(path) {
  const r = await fetch(SITE + path, { signal: AbortSignal.timeout(20000) });
  if (!r.ok) throw Error(`hookit.fun answered with error ${r.status}`);
  let body = await r.text(), type = "application/json; charset=utf-8";
  if (path === "/explore") {           // a 5 MB page: keep only the module cards
    body = (body.match(/<button[^>]*class="hk-hook-card[\s\S]*?<\/button>/g) || []).join("\n");
    type = "text/html; charset=utf-8";
  }
  return { body, type };
}

export default async function handler(req, res) {
  const q = new URL(req.url, "http://x").searchParams, what = q.get("what");
  const send = (code, type, body) => {
    res.writeHead(code, { "content-type": type, "x-inker": "1", "x-content-type-options": "nosniff",
      "content-security-policy": "default-src 'none'; sandbox", "cache-control": code === 200 ? "public, max-age=15" : "no-store" });
    res.end(body);
  };
  const path = Object.hasOwn(ROUTES, what || "") ? ROUTES[what](q.get("token")) : null;
  if (req.method !== "GET" || !path) return send(400, "application/json", '{"error":"unknown request"}');
  try { const r = await load(path); send(200, r.type, r.body); }
  catch (e) {
    const why = e.name === "TimeoutError" ? "hookit.fun did not answer in 20 seconds" : /answered/.test(e.message) ? e.message : "hookit.fun could not be reached";
    send(502, "application/json", JSON.stringify({ error: why }));
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT) || 8787, host = process.env.HOST || "127.0.0.1";   // HOST=0.0.0.0 when hosted
  http.createServer(async (req, res) => {
    const p = new URL(req.url, "http://x").pathname;
    if (p === "/api/hookit") return handler(req, res);
    if (p !== "/" && p !== "/index.html") { res.writeHead(404); return res.end("Not found"); }
    res.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-cache", "x-content-type-options": "nosniff", "x-frame-options": "DENY", "referrer-policy": "strict-origin-when-cross-origin" });
    res.end(req.method === "HEAD" ? undefined : await readFile(new URL("../index.html", import.meta.url)));
  }).listen(port, host, () => console.log(`Inker is open at http://localhost:${port}`));
}
