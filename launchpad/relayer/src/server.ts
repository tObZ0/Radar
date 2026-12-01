import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { RelayError, type Relayer } from "./relayer.js";

const MAX_BODY = 64 * 1024;

/**
 * HTTP API. Deliberately does not log requests, bodies, IPs or headers. Errors return a short reason
 * only. Put it behind a reverse proxy that also does not log client IPs (or serve it as an onion service).
 */
export function createRelayerServer(relayer: Relayer, corsOrigin: string): Server {
  return createServer(async (req, res) => {
    res.setHeader("access-control-allow-origin", corsOrigin);
    res.setHeader("access-control-allow-methods", "GET,POST,OPTIONS");
    res.setHeader("access-control-allow-headers", "content-type");
    res.setHeader("cache-control", "no-store");
    res.setHeader("referrer-policy", "no-referrer");
    if (req.method === "OPTIONS") return end(res, 204, null);
    try {
      const url = new URL(req.url ?? "/", "http://relayer");
      const path = url.pathname;
      if (req.method === "GET" && path === "/v1/health") return end(res, 200, { ok: true });
      if (req.method === "GET" && path === "/v1/info") return end(res, 200, await relayer.info());
      if (req.method === "GET" && path === "/v1/quote") {
        const kind = url.searchParams.get("kind") === "early-exit" ? "early-exit" : "launch";
        return end(res, 200, await relayer.quote(kind));
      }
      if (req.method === "GET" && path.startsWith("/v1/jobs/")) {
        const job = await relayer.store.get(path.slice("/v1/jobs/".length));
        if (!job) return end(res, 404, { error: "not found" });
        const { dedupeKey: _omit, ...pub } = job;
        return end(res, 200, pub);
      }
      if (req.method === "POST") {
        const body = await readJson(req);
        if (path === "/v1/launch") return end(res, 202, await relayer.submitLaunch(body).then(pub));
        if (path === "/v1/early-exit") return end(res, 202, await relayer.submitEarlyExit(body).then(pub));
        if (path === "/v1/release") return end(res, 202, await relayer.submitRelease(body).then(pub));
      }
      end(res, 404, { error: "not found" });
    } catch (e) {
      if (e instanceof RelayError) return end(res, e.status, { error: e.message });
      end(res, 500, { error: "internal error" });
    }
  });
}

function pub<T extends { dedupeKey?: unknown }>(job: T) {
  const { dedupeKey: _omit, ...rest } = job;
  return rest;
}

function end(res: ServerResponse, status: number, body: unknown) {
  res.statusCode = status;
  if (body === null) return res.end();
  res.setHeader("content-type", "application/json");
  res.end(JSON.stringify(body));
}

async function readJson(req: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    size += (chunk as Buffer).length;
    if (size > MAX_BODY) throw new RelayError(413, "body too large");
    chunks.push(chunk as Buffer);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    throw new RelayError(400, "invalid json");
  }
}
