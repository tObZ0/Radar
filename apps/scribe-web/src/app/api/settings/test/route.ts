import { z } from "zod";
import { audit, getSetting, setSetting } from "@scribe/db";
import { firstIndexer } from "@scribe/core";
import { route, body } from "@/lib/server/http";
import { prisma } from "@/lib/server/db";
import { llm, sources, indexers } from "@/lib/server/providers";
import { signerHealth } from "@/lib/server/signer";
import { verifyX } from "@/lib/server/x";

export const dynamic = "force-dynamic";
/** Runs a real request against an integration and records the outcome. */
export const POST = route(async ({ req, admin, ip }) => {
  const { target } = await body(req, z.object({ target: z.enum(["chain", "indexer", "llm", "x", "signer"]) }));
  let result: { ok: boolean; message: string };
  switch (target) {
    case "chain": {
      const s = sources().primary;
      result = await s.tipHeight().then((h) => ({ ok: true, message: `${s.name}: tip ${h}` }), (e: Error) => ({ ok: false, message: e.message }));
      break;
    }
    case "indexer": {
      const r = await firstIndexer(indexers(), (i) => i.runeInfo("840000:3"));
      result = r.ok ? { ok: true, message: `${r.source}: ${r.value.spacedName}, holders ${r.value.holders ?? "n/a"}` } : { ok: false, message: r.reason };
      break;
    }
    case "llm": {
      const c = await llm();
      if (!c) result = { ok: false, message: "ANTHROPIC_API_KEY is not set" };
      else {
        const p = await c.ping();
        result = p.ok ? { ok: true, message: `Model ${p.model} reachable` } : { ok: false, message: p.error };
      }
      break;
    }
    case "x": {
      const v = await verifyX(admin!.username);
      result = v.ok ? { ok: true, message: `Authenticated as @${v.username}` } : { ok: false, message: v.error ?? "failed" };
      break;
    }
    case "signer": {
      const h = await signerHealth();
      result = h.ok ? { ok: true, message: `${h.enabled ? `key loaded for ${h.address} (${h.network})` : "running without a key"} · broadcast ${h.broadcast ? "on" : "off (dry run)"}` } : { ok: false, message: h.error ?? "unreachable" };
      break;
    }
  }
  const all = await getSetting<Record<string, unknown>>(prisma, "integration.tests", {});
  await setSetting(prisma, "integration.tests", { ...all, [target]: { ...result, at: new Date().toISOString() } }, admin!.username);
  await audit(prisma, admin!.username, "settings.test", target, result, ip);
  return result;
}, { admin: true, limit: { key: "settings-test", max: 20, windowSec: 60 } });
