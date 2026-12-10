/**
 * POST /api/ipfs — host the coin image and its Pump.fun-style metadata JSON,
 * returning the metadata URI that goes into the create transaction.
 *
 * Pump.fun retired its public upload endpoint (pump.fun/api/ipfs). Creators
 * now host the image and metadata themselves and pass the URI to create.
 * Two backends, chosen by which server-side secret is configured:
 *   - PINATA_JWT            → IPFS via Pinata (preferred; content-addressed)
 *   - BLOB_READ_WRITE_TOKEN → Vercel Blob public URLs (set automatically when a
 *                             Blob store is connected to the Vercel project)
 * The route keeps its historical path so the client pipeline is unchanged.
 */
import { NextResponse } from "next/server";
import { put } from "@vercel/blob";
import { LIMITS } from "@/lib/config";
import { sha256Hex } from "@/lib/seal";

export const runtime = "nodejs";

const IMAGE_TYPES: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/gif": "gif",
  "image/webp": "webp",
};
const IPFS_GATEWAY = process.env.IPFS_GATEWAY || "https://ipfs.io/ipfs/";

type Host = (data: Blob, filename: string, contentType: string) => Promise<string>;

function pinataHost(jwt: string): Host {
  return async (data, filename) => {
    const fd = new FormData();
    fd.append("network", "public");
    fd.append("file", data, filename);
    const res = await fetch("https://uploads.pinata.cloud/v3/files", {
      method: "POST",
      headers: { Authorization: `Bearer ${jwt}` },
      body: fd,
    });
    if (!res.ok) throw new Error(`Pinata upload failed (${res.status})`);
    const body = (await res.json()) as { data?: { cid?: string } };
    if (!body.data?.cid) throw new Error("Pinata response missing cid");
    return `${IPFS_GATEWAY}${body.data.cid}`;
  };
}

const blobHost: Host = async (data, filename, contentType) => {
  const res = await put(`qseal/${filename}`, data, {
    access: "public",
    contentType,
    addRandomSuffix: false,
    allowOverwrite: true,
    cacheControlMaxAge: 31536000,
  });
  return res.url;
};

function pickHost(): Host | null {
  if (process.env.PINATA_JWT) return pinataHost(process.env.PINATA_JWT);
  if (process.env.BLOB_READ_WRITE_TOKEN) return blobHost;
  return null;
}

const linkOrEmpty = (k: string, v: FormDataEntryValue | null) => {
  if (typeof v !== "string" || !v.trim()) return undefined;
  const s = v.trim().slice(0, 200);
  if (/^https?:\/\//i.test(s)) return s;
  if (k === "twitter" && /^@?\w{1,15}$/.test(s)) return `https://x.com/${s.replace(/^@/, "")}`;
  if (k === "telegram" && /^@?\w{4,32}$/.test(s)) return `https://t.me/${s.replace(/^@/, "")}`;
  return `https://${s}`;
};

export async function POST(req: Request) {
  const host = pickHost();
  if (!host) {
    return NextResponse.json(
      { error: "Metadata hosting is not configured on this deployment (set PINATA_JWT or connect a Vercel Blob store)." },
      { status: 503 },
    );
  }

  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return NextResponse.json({ error: "Expected multipart form data" }, { status: 400 });
  }

  const file = form.get("file");
  const name = String(form.get("name") ?? "").trim();
  const symbol = String(form.get("symbol") ?? "").trim();
  const description = String(form.get("description") ?? "").slice(0, 1000);

  if (!(file instanceof Blob)) return NextResponse.json({ error: "Image is required" }, { status: 400 });
  const ext = IMAGE_TYPES[file.type];
  if (!ext) return NextResponse.json({ error: "Image must be PNG, JPEG, GIF or WebP" }, { status: 400 });
  if (file.size > LIMITS.imageBytes) return NextResponse.json({ error: "Image must be 4 MB or smaller" }, { status: 400 });
  if (!name || name.length > LIMITS.name) return NextResponse.json({ error: "Invalid name" }, { status: 400 });
  if (!symbol || symbol.length > LIMITS.symbol) return NextResponse.json({ error: "Invalid ticker" }, { status: 400 });

  try {
    const bytes = new Uint8Array(await file.arrayBuffer());
    const imageHash = sha256Hex(bytes);
    const image = await host(new Blob([bytes], { type: file.type }), `${imageHash}.${ext}`, file.type);

    const metadata: Record<string, unknown> = {
      name,
      symbol,
      description,
      image,
      showName: true,
      createdOn: "https://pump.fun",
    };
    for (const k of ["twitter", "telegram", "website"] as const) {
      const v = linkOrEmpty(k, form.get(k));
      if (v) metadata[k] = v;
    }
    const json = JSON.stringify(metadata);
    const jsonHash = sha256Hex(new TextEncoder().encode(json));
    const metadataUri = await host(new Blob([json], { type: "application/json" }), `${jsonHash}.json`, "application/json");

    return NextResponse.json({ metadataUri, image });
  } catch (e) {
    return NextResponse.json({ error: `Metadata upload failed: ${(e as Error).message}` }, { status: 502 });
  }
}
