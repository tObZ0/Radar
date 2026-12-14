// Durable JSON file for the altar: atomic replace (write temp, fsync, rename),
// writes queued so they never interleave, bigints round-tripped.
import { open, readFile, rename, mkdir, unlink } from 'node:fs/promises';
import { dirname } from 'node:path';

const replacer = (_, v) => (typeof v === 'bigint' ? { $big: v.toString() } : v);
const reviver = (_, v) => (v && typeof v === 'object' && typeof v.$big === 'string' && Object.keys(v).length === 1 ? BigInt(v.$big) : v);

export const encode = (obj) => JSON.stringify(obj, replacer);
export const decode = (text) => JSON.parse(text, reviver);

export class FileStore {
  constructor(path) {
    this.path = path;
    this.queue = Promise.resolve();
  }

  async load() {
    try {
      return decode(await readFile(this.path, 'utf8'));
    } catch (e) {
      if (e.code === 'ENOENT') return null;
      throw new Error(`could not read ${this.path}: ${e.message}`);
    }
  }

  save(obj) {
    const text = encode(obj);
    const run = async () => {
      await mkdir(dirname(this.path), { recursive: true });
      const tmp = `${this.path}.${process.pid}.tmp`;
      const fh = await open(tmp, 'w', 0o600);
      try {
        await fh.writeFile(text);
        await fh.sync();
      } finally {
        await fh.close();
      }
      try { await rename(tmp, this.path); } catch (e) { await unlink(tmp).catch(() => {}); throw e; }
    };
    // Keep the chain alive after a failure, but report it to this caller.
    const p = this.queue.then(run, run);
    this.queue = p.catch(() => {});
    return p;
  }
}
