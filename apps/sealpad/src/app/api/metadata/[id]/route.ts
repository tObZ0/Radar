import { problem } from '@/server/http';
import { store } from '@/server/store';

/** The address is the SHA-256 of the content, so it can never change. */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const json = /^[0-9a-f]{64}$/.test(id) ? await store().getMetadata(id) : undefined;
  if (!json) return problem(404, 'Not found.');
  return new Response(json, {
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'access-control-allow-origin': '*',
      'cache-control': 'public, max-age=31536000, immutable',
    },
  });
}
