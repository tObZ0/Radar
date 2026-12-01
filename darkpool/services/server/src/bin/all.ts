/** Dev convenience: runs api, matcher, relayer and indexer as SEPARATE processes (key isolation preserved). */
import { spawn } from "node:child_process";
const roles = ["api", "matcher", "relayer", "indexer"];
const kids = roles.map((r) => {
  const p = spawn(process.execPath, ["--import", "tsx", new URL(`./${r}.ts`, import.meta.url).pathname], { stdio: "inherit", env: process.env });
  p.on("exit", (code) => console.log(JSON.stringify({ service: r, msg: "exited", code })));
  return p;
});
for (const s of ["SIGINT", "SIGTERM"] as const) process.on(s, () => { kids.forEach((k) => k.kill(s)); process.exit(0); });
