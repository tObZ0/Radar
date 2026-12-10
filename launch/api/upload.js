// POST /api/upload
// Uploads a coin's logo and metadata to IPFS (Pinata) for a pump.fun launch.
// pump.fun no longer accepts direct uploads, so the Pinata key lives here,
// server-side, in the PINATA_JWT environment variable. It never reaches the browser.

const MAX_IMAGE = 2 * 1024 * 1024;
const ALLOWED_ORIGINS = /^https:\/\/((www\.)?usebloom\.fun|bloom-launchpad[a-z0-9-]*\.vercel\.app)$|^http:\/\/localhost(:\d+)?$/;

const clean = (v, max) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const link = v => { const s = clean(v, 200); return /^https:\/\/[^\s"<>]+$/.test(s) ? s : ""; };

async function pin(jwt, blob, filename) {
  const fd = new FormData();
  fd.append("network", "public");
  fd.append("file", blob, filename);
  const r = await fetch("https://uploads.pinata.cloud/v3/files", {
    method: "POST", headers: { Authorization: `Bearer ${jwt}` }, body: fd,
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j?.data?.cid) throw new Error("IPFS upload failed (" + r.status + ")");
  return `https://ipfs.io/ipfs/${j.data.cid}`;
}

module.exports = async function handler(req, res) {
  const origin = req.headers.origin || "";
  if (origin && !ALLOWED_ORIGINS.test(origin)) return res.status(403).json({ error: "Origin not allowed" });
  if (req.method !== "POST") return res.status(405).json({ error: "POST only" });
  const jwt = process.env.PINATA_JWT;
  if (!jwt) return res.status(503).json({ error: "Coin creation isn't switched on yet (missing PINATA_JWT on the server)." });

  try {
    const b = typeof req.body === "string" ? JSON.parse(req.body) : (req.body || {});
    const name = clean(b.name, 32), symbol = clean(b.symbol, 10).replace(/^\$/, "").toUpperCase();
    const description = clean(b.description, 500);
    if (!name || !symbol) return res.status(400).json({ error: "Name and ticker are required." });

    const m = /^data:(image\/(png|jpeg|gif|webp));base64,([A-Za-z0-9+/=]+)$/.exec(b.image || "");
    if (!m) return res.status(400).json({ error: "Logo must be a PNG, JPG, GIF or WEBP image." });
    const bytes = Buffer.from(m[3], "base64");
    if (bytes.length > MAX_IMAGE) return res.status(400).json({ error: "Logo is too large (max 2 MB)." });

    const image = await pin(jwt, new Blob([bytes], { type: m[1] }), "logo." + (m[2] === "jpeg" ? "jpg" : m[2]));
    const metadata = {
      name, symbol, description, image, showName: true, createdOn: "https://usebloom.fun",
      twitter: link(b.twitter), telegram: link(b.telegram), website: link(b.website),
    };
    const uri = await pin(jwt, new Blob([JSON.stringify(metadata)], { type: "application/json" }), "metadata.json");
    return res.status(200).json({ uri, image, name, symbol });
  } catch (e) {
    return res.status(502).json({ error: e.message || "Upload failed" });
  }
};
