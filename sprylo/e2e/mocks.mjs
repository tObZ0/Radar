// Stand-ins for the AI API, the image API and Robinhood Chain, so the suite runs offline and free.
import http from "node:http";
import sharp from "sharp";
import { encodeAbiParameters } from "viem";

export const GOOD = "0x00000000000000000000000000000000000a11ce";
export const OTHER = "0x0000000000000000000000000000000000000b0b";
export const mock = { ai: [], images: [], onchain: { name: "", symbol: "" }, failAi: false };

const readJson = (req) => new Promise((ok) => { let s = ""; req.on("data", (d) => (s += d)); req.on("end", () => ok(JSON.parse(s || "{}"))); });
const str = (s) => encodeAbiParameters([{ type: "string" }], [s]);

function rpc({ id, method, params }) {
  const to = (params?.[0]?.to ?? params?.[0] ?? "").toString().toLowerCase();
  const token = to === GOOD ? mock.onchain : to === OTHER ? { name: "Someone Else", symbol: "ELSE" } : null;
  const result = {
    eth_chainId: () => "0x1237",
    eth_getCode: () => (token ? "0x6001" : "0x"),
    eth_call: () => (params[0].data.startsWith("0x06fdde03") ? str(token.name) : str(token.symbol)),
  }[method]?.();
  return { jsonrpc: "2.0", id, result };
}

function launch(over = {}) {
  return {
    name: "Mossy Merlin", ticker: "MOSS", tagline: "A frog wizard who misplaces his own spells.", story: "Mossy Merlin keeps his spell book in a puddle. Every page is wet, so every spell is a guess.",
    category: "animals", personality_traits: ["Chaotic", "Playful", "Mystical"], personality: "Talks in soggy spells.", avatar_description: "A green frog in a pointed violet hat",
    greeting: "Ribbit! I am Mossy Merlin.", suggested_questions: ["Cast a spell", "Where is your book?", "Who made you?"], ...over,
  };
}

function claude(body) {
  const last = body.messages.at(-1).content;
  if (!body.output_config.format) return `*splash* You said: ${last}`;
  const current = last.match(/<current_draft>(.*?)<\/current_draft>/s)[1];
  const message = last.match(/<creator_message>(.*?)<\/creator_message>/s)[1];
  const reply = (text, l = null, quick = [], redraw = false) => JSON.stringify({ reply: text, quick_replies: quick, redraw_avatar: redraw, launch: l });
  if (current === "none yet") return body.messages.length === 1
    ? reply("A frog wizard, nice. Mystical and wise, or silly and chaotic?", null, ["Mystical and wise", "Silly and chaotic", "Surprise me"])
    : reply("Done. I named it Mossy Merlin ($MOSS). Want to change anything?", launch());
  const draft = JSON.parse(current);
  if (/shorter/.test(message)) return reply("Shorter it is: Merlin.", { ...draft, name: "Merlin" });
  if (/funnier/.test(message)) return reply("Made it sillier.", { ...draft, story: `${draft.story} He once turned himself into a slightly damper frog.` });
  if (/avatar/.test(message)) return reply("Fresh avatar.", draft, [], true);
  return reply("Tell me more.");
}

export async function startMocks(port) {
  const picture = (await sharp(Buffer.from('<svg width="1024" height="1024"><circle cx="512" cy="540" r="330" fill="#5FD068" stroke="#10261A" stroke-width="40"/><rect x="380" y="420" width="70" height="70" fill="#10261A"/><rect x="570" y="420" width="70" height="70" fill="#10261A"/></svg>')).png().toBuffer()).toString("base64");
  const server = http.createServer(async (req, res) => {
    const body = await readJson(req);
    const send = (data, status = 200) => { res.writeHead(status, { "content-type": "application/json" }); res.end(JSON.stringify(data)); };
    if (req.url.startsWith("/v1/messages")) {
      mock.ai.push({ body, key: req.headers.authorization, beta: req.headers["anthropic-beta"] });
      if (mock.failAi) return send({ type: "error", error: { type: "invalid_request_error", message: "mock failure" } }, 400);
      return send({ id: "msg_1", type: "message", role: "assistant", model: body.model, stop_reason: "end_turn", stop_sequence: null, content: [{ type: "text", text: claude(body) }], usage: { input_tokens: 1, output_tokens: 1 } });
    }
    if (req.url === "/img/images/generations") { mock.images.push(body); return send({ data: [{ b64_json: picture }] }); }
    return send(Array.isArray(body) ? body.map(rpc) : rpc(body));
  });
  await new Promise((ok) => server.listen(port, "127.0.0.1", ok));
  return server;
}
