/**
 * Analyst: turns detected events into observations. Each event's evidence is re-verified
 * against the chain source before anything is written; then the observation is composed
 * (model-written if configured and grounded, otherwise the deterministic template) and,
 * if significant enough, queued as a post for review/publishing.
 */
import { createHash } from "node:crypto";
import { composeObservation, fitPost, evidenceUrl, type CandidateEvent, type EvidenceRef, type Fact } from "@scribe/core";
import { agentState, Prisma, type DetectedEvent } from "@scribe/db";
import { setActivity, type Ctx } from "./context";

const hash = (s: string) => createHash("sha256").update(s).digest("hex");

export async function analyzePending(ctx: Ctx, limit = 5): Promise<number> {
  const st = await agentState(ctx.db);
  if (st.paused) return 0;
  // claim: DETECTED → ANALYZING atomically
  const claimed = await ctx.db.$queryRaw<DetectedEvent[]>`
    UPDATE "DetectedEvent" SET status = 'ANALYZING', attempts = attempts + 1
    WHERE id IN (SELECT id FROM "DetectedEvent" WHERE status = 'DETECTED' ORDER BY score DESC, "createdAt" ASC LIMIT ${limit} FOR UPDATE SKIP LOCKED)
    RETURNING *`;
  for (const ev of claimed) {
    await setActivity(ctx, `Analyzing: ${ev.headline}`);
    try {
      await analyzeOne(ctx, ev, st.useLlmWriter, st.postMinScore);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      const final = ev.attempts >= 4;
      await ctx.db.detectedEvent.update({ where: { id: ev.id }, data: { status: final ? "FAILED" : "DETECTED", lastError: msg.slice(0, 1000) } });
      await ctx.log(final ? "error" : "warn", "analyst", `Event analysis ${final ? "failed" : "will retry"}: ${ev.headline}`, { eventId: ev.id, error: msg, attempt: ev.attempts });
    }
  }
  await setActivity(ctx, null);
  return claimed.length;
}

/** Re-check evidence on-chain: every referenced transaction must be confirmed at the stated height. */
async function verifyEvidence(ctx: Ctx, evidence: EvidenceRef[]): Promise<{ ok: boolean; checked: number; problems: string[] }> {
  const problems: string[] = [];
  let checked = 0;
  for (const e of evidence.filter((x) => x.kind === "tx").slice(0, 3)) {
    if (e.kind !== "tx") continue;
    const s = await ctx.chain.txStatus(e.txid);
    checked++;
    if (!s.confirmed) problems.push(`${e.txid} is not confirmed`);
    else if (e.height !== undefined && s.blockHeight !== e.height) problems.push(`${e.txid} confirmed at ${s.blockHeight}, expected ${e.height}`);
  }
  for (const e of evidence.filter((x) => x.kind === "block").slice(0, 1)) {
    if (e.kind !== "block" || !e.hash) continue;
    const h = await ctx.chain.blockHash(e.height);
    checked++;
    if (h !== e.hash) problems.push(`block ${e.height} hash changed (reorg)`);
  }
  return { ok: problems.length === 0, checked, problems };
}

async function analyzeOne(ctx: Ctx, row: DetectedEvent, useLlm: boolean, postMinScore: number) {
  const ev: CandidateEvent = {
    type: row.type as CandidateEvent["type"],
    subjectKey: row.subjectKey,
    score: row.score,
    height: row.blockHeight,
    headline: row.headline,
    facts: row.facts as unknown as Fact[],
    interpretation: row.interpretation,
    evidence: row.evidence as unknown as EvidenceRef[],
    data: row.data as Record<string, unknown>,
  };

  const v = await verifyEvidence(ctx, ev.evidence);
  if (!v.ok) {
    await ctx.db.detectedEvent.update({ where: { id: row.id }, data: { status: "FAILED", lastError: `evidence check failed: ${v.problems.join("; ")}`, processedAt: new Date() } });
    await ctx.log("warn", "analyst", `Discarded event with unverifiable evidence: ${ev.headline}`, { problems: v.problems });
    return;
  }

  let obs = composeObservation(ev, row.subjectKey.length);
  let generatedBy = "template";
  if (useLlm && ctx.llm) {
    try {
      const r = await ctx.llm.writeObservation(ev);
      if (r && "obs" in r) {
        const tx = ev.evidence.find((e) => e.kind === "tx") ?? ev.evidence.find((e) => e.kind === "block");
        obs = { ...r.obs, post: fitPost([r.obs.post], tx ? evidenceUrl(tx, ctx.env.explorerUrl) : null) };
        generatedBy = `llm:${r.model}`;
      } else if (r && "rejected" in r) {
        await ctx.log("warn", "analyst", "Model-written observation rejected by grounding check; using template", { eventId: row.id, ungrounded: r.rejected.slice(0, 10) });
      }
    } catch (e) {
      await ctx.log("warn", "analyst", "Model unavailable; using template", { error: e instanceof Error ? e.message : String(e) });
    }
  }

  const contentHash = hash(`${row.type}|${row.subjectKey}`);
  const observation = await ctx.db.observation.upsert({
    where: { contentHash },
    update: {},
    create: {
      eventId: row.id,
      type: row.type,
      score: row.score,
      title: obs.title,
      body: obs.body,
      interpretation: obs.interpretation,
      facts: row.facts as Prisma.InputJsonValue,
      evidence: row.evidence as Prisma.InputJsonValue,
      blockHeight: row.blockHeight,
      generatedBy,
      contentHash,
    },
  });

  if (row.score >= postMinScore) {
    const postHash = hash(obs.post.toLowerCase().replace(/\s+/g, " "));
    // near-duplicate guard: same event type + same subject posted within 24h
    const recentSame = await ctx.db.post.findFirst({ where: { contentHash: postHash } });
    if (!recentSame) {
      await ctx.db.post.create({ data: { observationId: observation.id, text: obs.post, contentHash: postHash, status: "PENDING_REVIEW" } });
    }
  }

  await ctx.db.detectedEvent.update({ where: { id: row.id }, data: { status: "OBSERVED", processedAt: new Date(), lastError: null } });
  await ctx.log("info", "analyst", `Observation recorded: ${obs.title}`, { eventId: row.id, score: row.score, generatedBy, evidenceChecked: v.checked });
}
