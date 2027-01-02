import 'server-only';
import { randomUUID } from 'node:crypto';
import { mkdir, readdir, readFile, rename, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { Network } from '@sealpad/core';
import { Pool } from 'pg';

/** Published records and token metadata, kept as the exact text that was sent. */
export interface Store {
  getRecord(network: Network, mint: string): Promise<string | undefined>;
  putRecord(network: Network, mint: string, bundle: string): Promise<void>;
  /** Newest first. */
  listRecords(network: Network, limit: number): Promise<{ mint: string; bundle: string }[]>;
  getMetadata(id: string): Promise<string | undefined>;
  putMetadata(id: string, json: string): Promise<void>;
}

/** One file per record. Needs a disk that is kept, such as a Fly volume, and only one server. */
class FileStore implements Store {
  constructor(private readonly root: string) {}
  private async read(...p: string[]) {
    try {
      return await readFile(path.join(this.root, ...p), 'utf8');
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === 'ENOENT') return undefined;
      throw e;
    }
  }
  private async write(dir: string, file: string, text: string) {
    await mkdir(path.join(this.root, dir), { recursive: true });
    // Written aside first, so a restart cannot leave half a record
    const draft = path.join(this.root, dir, `${file}.${randomUUID()}.tmp`);
    await writeFile(draft, text);
    await rename(draft, path.join(this.root, dir, file));
  }
  getRecord = (network: Network, mint: string) => this.read(network, `${mint}.json`);
  putRecord = (network: Network, mint: string, bundle: string) =>
    this.write(network, `${mint}.json`, bundle);
  getMetadata = (id: string) => this.read('metadata', `${id}.json`);
  putMetadata = (id: string, json: string) => this.write('metadata', `${id}.json`, json);
  async listRecords(network: Network, limit: number) {
    const dir = path.join(this.root, network);
    const files = (await readdir(dir).catch(() => [])).filter((f) => f.endsWith('.json'));
    const dated = await Promise.all(
      files.map(async (f) => ({ f, at: (await stat(path.join(dir, f))).mtimeMs })),
    );
    dated.sort((a, b) => b.at - a.at);
    return Promise.all(
      dated.slice(0, limit).map(async ({ f }) => ({
        mint: f.slice(0, -5),
        bundle: await readFile(path.join(dir, f), 'utf8'),
      })),
    );
  }
}

class PostgresStore implements Store {
  private readonly pool: Pool;
  private ready?: Promise<unknown>;
  constructor(url: string) {
    this.pool = new Pool({ connectionString: url, max: 5 });
  }
  private async query<T extends object>(sql: string, args: unknown[]): Promise<T[]> {
    this.ready ??= this.pool
      .query(
        `CREATE TABLE IF NOT EXISTS sealpad_records (
           network text NOT NULL, mint text NOT NULL, bundle text NOT NULL,
           published_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY (network, mint));
         CREATE INDEX IF NOT EXISTS sealpad_records_newest ON sealpad_records (network, published_at DESC);
         CREATE TABLE IF NOT EXISTS sealpad_metadata (id text PRIMARY KEY, json text NOT NULL);`,
      )
      .catch((e) => {
        this.ready = undefined;
        throw e;
      });
    await this.ready;
    return (await this.pool.query<T>(sql, args)).rows;
  }
  async getRecord(network: Network, mint: string) {
    const rows = await this.query<{ bundle: string }>(
      'SELECT bundle FROM sealpad_records WHERE network = $1 AND mint = $2',
      [network, mint],
    );
    return rows[0]?.bundle;
  }
  async putRecord(network: Network, mint: string, bundle: string) {
    await this.query(
      `INSERT INTO sealpad_records (network, mint, bundle) VALUES ($1, $2, $3)
       ON CONFLICT (network, mint) DO UPDATE SET bundle = EXCLUDED.bundle`,
      [network, mint, bundle],
    );
  }
  listRecords(network: Network, limit: number) {
    return this.query<{ mint: string; bundle: string }>(
      'SELECT mint, bundle FROM sealpad_records WHERE network = $1 ORDER BY published_at DESC LIMIT $2',
      [network, limit],
    );
  }
  async getMetadata(id: string) {
    const rows = await this.query<{ json: string }>('SELECT json FROM sealpad_metadata WHERE id = $1', [id]);
    return rows[0]?.json;
  }
  async putMetadata(id: string, json: string) {
    await this.query(
      'INSERT INTO sealpad_metadata (id, json) VALUES ($1, $2) ON CONFLICT (id) DO NOTHING',
      [id, json],
    );
  }
}

const shared = globalThis as { sealpadStore?: Store };

export function store(): Store {
  if (shared.sealpadStore) return shared.sealpadStore;
  const url = process.env.SEALPAD_DATABASE_URL;
  // A published record that vanishes with the disk is worse than a refused one.
  if (!url && process.env.VERCEL) throw new Error('SEALPAD_DATABASE_URL must be set on this host.');
  return (shared.sealpadStore = url
    ? new PostgresStore(url)
    : new FileStore(process.env.SEALPAD_DATA_DIR ?? path.join(process.cwd(), '.data')));
}
