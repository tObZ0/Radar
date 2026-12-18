import { randomUUID } from "node:crypto";
import { Prisma, type PrismaClient, type Job } from "../generated/client/index.js";

export async function agentState(db: PrismaClient) {
  return db.agentState.upsert({ where: { id: 1 }, create: { id: 1 }, update: {} });
}

export async function treasuryPolicyRow(db: PrismaClient) {
  return db.treasuryPolicy.upsert({ where: { id: 1 }, create: { id: 1 }, update: {} });
}

export type LogLevel = "debug" | "info" | "warn" | "error";

/** Structured agent log: persisted (visible in the UI) and mirrored to stdout as JSON. */
export async function agentLog(db: PrismaClient, level: LogLevel, component: string, message: string, data?: Record<string, unknown>) {
  const line = { t: new Date().toISOString(), level, component, message, ...(data ? { data } : {}) };
  (level === "error" ? console.error : console.log)(JSON.stringify(line, (_k, v) => (typeof v === "bigint" ? v.toString() : v)));
  if (level === "debug") return;
  try {
    await db.agentLog.create({ data: { level, component, message: message.slice(0, 2000), data: data ? (JSON.parse(JSON.stringify(data, (_k, v) => (typeof v === "bigint" ? v.toString() : v))) as Prisma.InputJsonValue) : undefined } });
  } catch {
    /* logging must never take the agent down */
  }
}

export async function audit(db: PrismaClient, actor: string, action: string, target: string | null, data?: Record<string, unknown>, ip?: string | null) {
  await db.auditLog.create({ data: { actor, action, target, data: data as Prisma.InputJsonValue | undefined, ip: ip ?? null } });
}

// ── Durable job queue ─────────────────────────────────────────────────────

export async function enqueueJob(db: PrismaClient, type: string, payload: Record<string, unknown>, opts: { dedupeKey?: string; runAfter?: Date; maxAttempts?: number; createdBy?: string } = {}): Promise<{ id: string } | null> {
  const id = `job_${randomUUID()}`;
  const rows = await db.$queryRaw<{ id: string }[]>`
    INSERT INTO "Job" (id, type, payload, status, attempts, "maxAttempts", "runAfter", "dedupeKey", "createdBy", "createdAt")
    VALUES (${id}, ${type}, ${JSON.stringify(payload)}::jsonb, 'PENDING', 0, ${opts.maxAttempts ?? 5}, ${opts.runAfter ?? new Date()}, ${opts.dedupeKey ?? null}, ${opts.createdBy ?? "agent"}, now())
    ON CONFLICT ("dedupeKey") DO NOTHING
    RETURNING id`;
  return rows[0] ?? null; // null = duplicate
}

/** Claim up to `n` due jobs atomically. Stale RUNNING jobs (worker died) are reclaimed after 10 minutes. */
export async function claimJobs(db: PrismaClient, workerId: string, n = 5): Promise<Job[]> {
  return db.$queryRaw<Job[]>`
    UPDATE "Job" SET status = 'RUNNING', "lockedAt" = now(), "lockedBy" = ${workerId}, attempts = attempts + 1
    WHERE id IN (
      SELECT id FROM "Job"
      WHERE (status = 'PENDING' AND "runAfter" <= now())
         OR (status = 'RUNNING' AND "lockedAt" < now() - interval '10 minutes')
      ORDER BY "runAfter" ASC
      LIMIT ${n}
      FOR UPDATE SKIP LOCKED
    )
    RETURNING *`;
}

export async function completeJob(db: PrismaClient, id: string, result?: Record<string, unknown>) {
  await db.job.update({ where: { id }, data: { status: "DONE", finishedAt: new Date(), lastError: null, result: result as Prisma.InputJsonValue | undefined } });
}

/** Retry with exponential backoff (30s, 1m, 2m, … capped at 30m) until maxAttempts, then FAILED. */
export async function failJob(db: PrismaClient, job: Pick<Job, "id" | "attempts" | "maxAttempts">, error: string) {
  const final = job.attempts >= job.maxAttempts;
  const delay = Math.min(30 * 60_000, 30_000 * 2 ** Math.max(0, job.attempts - 1));
  await db.job.update({
    where: { id: job.id },
    data: { status: final ? "FAILED" : "PENDING", lastError: error.slice(0, 2000), runAfter: new Date(Date.now() + delay), finishedAt: final ? new Date() : null, lockedAt: null, lockedBy: null },
  });
  return final;
}

// ── Settings (non-secret) ─────────────────────────────────────────────────

export async function getSetting<T>(db: PrismaClient, key: string, fallback: T): Promise<T> {
  const row = await db.setting.findUnique({ where: { key } });
  return row ? (row.value as T) : fallback;
}

export async function setSetting(db: PrismaClient, key: string, value: unknown, by: string) {
  await db.setting.upsert({ where: { key }, create: { key, value: value as Prisma.InputJsonValue, updatedBy: by }, update: { value: value as Prisma.InputJsonValue, updatedBy: by } });
}
