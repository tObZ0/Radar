import "server-only";
import { createHash } from "node:crypto";
import { LIMITS } from "@/lib/validation";
import { getDb } from "./db";
import { UserError } from "./http";

// The type comes from the file's own bytes, never from the client. SVG is excluded: it can carry script.
function sniff(b: Buffer): string | null {
  if (b.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) return "image/png";
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (b.toString("latin1", 0, 4) === "RIFF" && b.toString("latin1", 8, 12) === "WEBP") return "image/webp";
  return null;
}
export async function storeImage(bytes: Buffer): Promise<string> {
  if (bytes.length > LIMITS.imageBytes) throw new UserError("Use an image under 200 KB.", 413);
  const mime = sniff(bytes);
  if (!mime) throw new UserError("Use a PNG, JPEG or WebP image.");
  const hash = createHash("sha256").update(bytes).digest("hex");
  await (await getDb()).insertInto("images").values({ hash, mime, data: bytes.toString("base64"), created_at: Date.now() }).onConflict((c) => c.column("hash").doNothing()).execute();
  return hash;
}
