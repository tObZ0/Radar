/**
 * POST /api/ipfs — relay image + metadata to Pump.fun's IPFS endpoint.
 * Proxied server-side because the upstream does not allow browser CORS.
 */
import { NextResponse } from "next/server";
import { LIMITS } from "@/lib/config";

export const runtime = "nodejs";

const IPFS = process.env.PUMP_IPFS_ENDPOINT || "https://pump.fun/api/ipfs";
const IMAGE_TYPES = new Set(["image/png", "image/jpeg", "image/gif", "image/webp"]);

export async function POST(req: Request) {
  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return NextResponse.json({ error: "Expected multipart form data" }, { status: 400 });
  }

  const file = form.get("file");
  const name = String(form.get("name") ?? "").trim();
  const symbol = String(form.get("symbol") ?? "").trim();
  const description = String(form.get("description") ?? "");

  if (!(file instanceof Blob)) return NextResponse.json({ error: "Image is required" }, { status: 400 });
  if (!IMAGE_TYPES.has(file.type)) return NextResponse.json({ error: "Image must be PNG, JPEG, GIF or WebP" }, { status: 400 });
  if (file.size > LIMITS.imageBytes) return NextResponse.json({ error: "Image must be 4 MB or smaller" }, { status: 400 });
  if (!name || name.length > LIMITS.name) return NextResponse.json({ error: "Invalid name" }, { status: 400 });
  if (!symbol || symbol.length > LIMITS.symbol) return NextResponse.json({ error: "Invalid ticker" }, { status: 400 });

  const out = new FormData();
  out.append("file", file, (file as File).name || "image");
  out.append("name", name);
  out.append("symbol", symbol);
  out.append("description", description.slice(0, 1000));
  for (const k of ["twitter", "telegram", "website"]) {
    const v = form.get(k);
    if (typeof v === "string" && v) out.append(k, v.slice(0, 200));
  }
  out.append("showName", "true");

  try {
    const res = await fetch(IPFS, { method: "POST", body: out });
    if (!res.ok) {
      return NextResponse.json({ error: `IPFS upload failed (${res.status})` }, { status: 502 });
    }
    const body = (await res.json()) as { metadataUri?: string; metadata?: { image?: string } };
    if (!body.metadataUri) return NextResponse.json({ error: "IPFS response missing metadataUri" }, { status: 502 });
    return NextResponse.json({ metadataUri: body.metadataUri, image: body.metadata?.image });
  } catch (e) {
    return NextResponse.json({ error: `IPFS upload unreachable: ${(e as Error).message}` }, { status: 502 });
  }
}
