// Vercel function: the whole altar API (/api/*, /s/*, /mcp) behind one handler.
// vercel.json rewrites those paths here with the original path in ?__p=.
// State lives in a private Vercel Blob store (BLOB_READ_WRITE_TOKEN), so any
// number of instances share it: spends are claimed in a create-only ledger,
// the snapshot is written with If-Match and rebased on conflicts.
import * as blob from '@vercel/blob';
import { makeAltar } from '../make.js';
import { BlobStore, BlobLedger, blobRootKey } from '../blobstore.js';

let ready = null;

async function boot() {
  const store = new BlobStore(blob);
  const rootKey = await blobRootKey(blob);
  const { altar } = await makeAltar({ rootKey, store });
  altar.ledger = new BlobLedger(blob);
  store.onRebase = (snapshot) => altar.restore(snapshot);
  return { altar, store };
}

async function handle(request) {
  try {
    ready ??= boot().catch((e) => { ready = null; throw e; });
    const { altar, store } = await ready;
    const [snapshot] = await Promise.all([
      store.load(), // undefined: unchanged since this instance last looked
      Date.now() - (altar.chain.at ?? 0) > 20_000 ? altar.chain.refresh?.() : null,
    ]);
    if (snapshot) altar.restore(snapshot);
    const url = new URL(request.url);
    const path = url.searchParams.get('__p');
    if (path) { url.pathname = path; url.searchParams.delete('__p'); }
    const body = ['GET', 'HEAD'].includes(request.method) ? undefined : await request.arrayBuffer();
    return await altar.handle(new Request(url, { method: request.method, headers: request.headers, body }));
  } catch (e) {
    console.error(e);
    return Response.json({ error: e.code ?? 'altar_unavailable', detail: e.message }, { status: e.status ?? 500 });
  }
}

export const GET = handle;
export const POST = handle;
export const OPTIONS = handle;
