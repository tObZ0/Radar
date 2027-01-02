import 'server-only';
import { MAX_BUNDLE_CHARS } from '@sealpad/core';

export const problem = (status: number, error: string) =>
  Response.json({ error }, { status, headers: { 'cache-control': 'no-store' } });

/** Read a JSON body, refusing anything oversized before parsing it. */
export async function readJson(req: Request, maxChars = MAX_BUNDLE_CHARS * 2): Promise<unknown> {
  if (Number(req.headers.get('content-length') ?? 0) > maxChars) return undefined;
  const text = await req.text();
  if (text.length > maxChars) return undefined;
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}
