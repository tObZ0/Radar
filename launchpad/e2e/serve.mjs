// Starts processes for the end-to-end run and stops exactly those processes afterwards.
import { spawn } from "node:child_process";
import { rmSync } from "node:fs";
const kids = [];
export function start(cmd, args, env = {}, name = cmd) {
  const p = spawn(cmd, args, { env: { ...process.env, ...env }, stdio: ["ignore", "pipe", "pipe"], detached: true });
  let log = ""; for (const s of [p.stdout, p.stderr]) s.on("data", (d) => { log = (log + d).slice(-20_000); });
  const k = { p, name, log: () => log, stop: () => { try { process.kill(-p.pid, "SIGTERM"); } catch { /* already gone */ } } };
  kids.push(k); return k;
}
export const stopAll = () => kids.forEach((k) => k.stop());
process.on("exit", stopAll);
for (const s of ["SIGINT", "SIGTERM"]) process.on(s, () => process.exit(1));
export async function waitFor(fn, what, ms = 40_000) {
  const end = Date.now() + ms; let last;
  while (Date.now() < end) { try { const v = await fn(); if (v) return v; } catch (e) { last = e; } await new Promise((r) => setTimeout(r, 200)); }
  throw new Error(`Timed out waiting for ${what}${last ? `: ${last.message}` : ""}`);
}
export async function app(port, env) {
  const k = start("node", ["node_modules/next/dist/bin/next", "start", "-p", String(port)], { INSECURE_COOKIES: "1", ...env }, "app");
  const r = await waitFor(() => fetch(`http://localhost:${port}/api/config`), "the app", 20_000).catch((e) => { throw new Error(`${e.message}\n${k.log().slice(-2000)}`); });
  if (!r.ok) throw new Error(`The app answered ${r.status}\n${k.log().slice(-2000)}`);
  return { url: `http://localhost:${port}`, ...k };
}
export const freshDb = (name) => { const f = `.data/${name}.db`; for (const x of ["", "-wal", "-shm"]) rmSync(f + x, { force: true }); return `file:./${f}`; };
