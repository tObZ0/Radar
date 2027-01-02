import { decodeBundle, runChecks, toHex, type Bundle } from '@sealpad/core';
import { createHash } from 'node:crypto';
import { problem, readJson } from '@/server/http';
import { store } from '@/server/store';

/**
 * Create the JSON that the token's metadata link points to. The name and ticker
 * come from a validly signed record, and the file carries the record's hash.
 */
export async function POST(req: Request) {
  const body = (await readJson(req)) as
    | { bundle?: unknown; description?: unknown; image?: unknown }
    | undefined;
  let bundle: Bundle;
  try {
    bundle = decodeBundle(JSON.stringify(body?.bundle) ?? '');
  } catch (e) {
    return problem(400, (e as Error).message);
  }
  const report = runChecks({ bundle });
  if (!report.record || report.checks.some((c) => c.status === 'failed'))
    return problem(422, 'The record is not validly sealed.');
  const description = typeof body?.description === 'string' ? body.description.trim() : '';
  const image = typeof body?.image === 'string' ? body.image.trim() : '';
  if (description.length > 1000) return problem(400, 'The description is longer than 1000 characters.');
  if (image && (image.length > 300 || !URL.canParse(image) || new URL(image).protocol !== 'https:'))
    return problem(400, 'The image must be an https link.');

  const json = JSON.stringify({
    name: report.record.name,
    symbol: report.record.ticker,
    ...(description && { description }),
    ...(image && { image }),
    sealpad: {
      format: 'sealpad-metadata-v1',
      recordSha256: toHex(createHash('sha256').update(bundle.record).digest()),
      fingerprint: report.fingerprint,
    },
  });
  const id = createHash('sha256').update(json).digest('hex');
  await store().putMetadata(id, json);
  const origin = process.env.SEALPAD_URL || new URL(req.url).origin;
  return Response.json({ uri: `${origin.replace(/\/$/, '')}/api/metadata/${id}` }, { status: 201 });
}
