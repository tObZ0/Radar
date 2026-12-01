import pg from "pg";
import { randomUUID } from "node:crypto";

/**
 * Job records contain only data that becomes public on-chain anyway (kind, status, tx hash, launch id,
 * nullifier). No IP address, user agent, note, identity key or request body is ever stored.
 */
export type JobStatus = "pending" | "submitted" | "confirmed" | "failed";
export interface Job {
  id: string;
  kind: "launch" | "early-exit" | "release";
  status: JobStatus;
  txHash: string | null;
  launchId: string | null;
  error: string | null;
  dedupeKey: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface JobStore {
  init(): Promise<void>;
  create(kind: Job["kind"], dedupeKey: string | null): Promise<Job>;
  update(id: string, patch: Partial<Pick<Job, "status" | "txHash" | "launchId" | "error">>): Promise<void>;
  get(id: string): Promise<Job | null>;
  close(): Promise<void>;
}

export class DuplicateJobError extends Error {}

export class MemoryStore implements JobStore {
  private jobs = new Map<string, Job>();
  async init() {}
  async create(kind: Job["kind"], dedupeKey: string | null) {
    if (dedupeKey) {
      for (const j of this.jobs.values()) {
        if (j.dedupeKey === dedupeKey && j.status !== "failed") throw new DuplicateJobError("already relayed");
      }
    }
    const now = new Date().toISOString();
    const job: Job = { id: randomUUID(), kind, status: "pending", txHash: null, launchId: null, error: null, dedupeKey, createdAt: now, updatedAt: now };
    this.jobs.set(job.id, job);
    return { ...job };
  }
  async update(id: string, patch: Partial<Job>) {
    const j = this.jobs.get(id);
    if (j) Object.assign(j, patch, { updatedAt: new Date().toISOString() });
  }
  async get(id: string) {
    const j = this.jobs.get(id);
    return j ? { ...j } : null;
  }
  async close() {}
}

export class PgStore implements JobStore {
  private pool: pg.Pool;
  constructor(url: string) {
    this.pool = new pg.Pool({ connectionString: url, max: 5 });
  }
  async init() {
    await this.pool.query(`
      create table if not exists relay_jobs (
        id uuid primary key,
        kind text not null,
        status text not null,
        tx_hash text,
        launch_id text,
        error text,
        dedupe_key text,
        created_at timestamptz not null default now(),
        updated_at timestamptz not null default now()
      );
      create unique index if not exists relay_jobs_dedupe on relay_jobs (dedupe_key) where status <> 'failed';
    `);
  }
  async create(kind: Job["kind"], dedupeKey: string | null) {
    try {
      const r = await this.pool.query(
        `insert into relay_jobs (id, kind, status, dedupe_key) values ($1,$2,'pending',$3) returning *`,
        [randomUUID(), kind, dedupeKey],
      );
      return row(r.rows[0]);
    } catch (e) {
      if ((e as { code?: string }).code === "23505") throw new DuplicateJobError("already relayed");
      throw e;
    }
  }
  async update(id: string, p: Partial<Job>) {
    await this.pool.query(
      `update relay_jobs set status = coalesce($2, status), tx_hash = coalesce($3, tx_hash),
         launch_id = coalesce($4, launch_id), error = coalesce($5, error), updated_at = now() where id = $1`,
      [id, p.status ?? null, p.txHash ?? null, p.launchId ?? null, p.error ?? null],
    );
  }
  async get(id: string) {
    if (!/^[0-9a-f-]{36}$/.test(id)) return null;
    const r = await this.pool.query(`select * from relay_jobs where id = $1`, [id]);
    return r.rows[0] ? row(r.rows[0]) : null;
  }
  async close() {
    await this.pool.end();
  }
}

function row(r: Record<string, unknown>): Job {
  return {
    id: r.id as string,
    kind: r.kind as Job["kind"],
    status: r.status as JobStatus,
    txHash: (r.tx_hash as string) ?? null,
    launchId: (r.launch_id as string) ?? null,
    error: (r.error as string) ?? null,
    dedupeKey: (r.dedupe_key as string) ?? null,
    createdAt: new Date(r.created_at as string).toISOString(),
    updatedAt: new Date(r.updated_at as string).toISOString(),
  };
}
