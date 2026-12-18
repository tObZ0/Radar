import { createServer, type IncomingMessage } from "node:http";
import { chainSources, protocolIndexers } from "@scribe/core";
import { prisma } from "@scribe/db";
import { SignerError, SignerService } from "./service";
import { TreasuryKey, type AddressType, type SignerNetwork } from "./wallet";

const env = process.env;
const secret = env.SIGNER_SHARED_SECRET;
if (!secret || secret.length < 32) throw new Error("SIGNER_SHARED_SECRET (≥ 32 chars) is required");

const NETWORKS: SignerNetwork[] = ["mainnet", "testnet", "signet", "regtest"];
const network = (env.SIGNER_NETWORK ?? "mainnet") as SignerNetwork;
if (!NETWORKS.includes(network)) throw new Error(`SIGNER_NETWORK must be one of ${NETWORKS.join(", ")}`);
const addressType = (env.SIGNER_ADDRESS_TYPE ?? "p2tr") as AddressType;
if (addressType !== "p2tr" && addressType !== "p2wpkh") throw new Error("SIGNER_ADDRESS_TYPE must be p2tr or p2wpkh");
const key = env.SIGNER_WIF ? TreasuryKey.fromWif(env.SIGNER_WIF, addressType, network) : null;
// The key is held only in this process; drop it from the environment so child processes and dumps cannot see it.
delete process.env.SIGNER_WIF;

const { primary, esplora } = chainSources(env);
const service = new SignerService({ db: prisma, esplora, broadcaster: primary, indexers: protocolIndexers(env), key, secret, broadcast: env.SIGNER_BROADCAST === "true" });

const readBody = (req: IncomingMessage) =>
  new Promise<string>((resolve, reject) => {
    let s = "";
    req.on("data", (c) => {
      s += c;
      if (s.length > 10_000) reject(new SignerError(413, "body too large"));
    });
    req.on("end", () => resolve(s));
    req.on("error", reject);
  });

const host = env.SIGNER_HOST ?? "127.0.0.1";
const port = Number(env.SIGNER_PORT ?? 8789);

createServer(async (req, res) => {
  const send = (status: number, body: unknown) => {
    res.writeHead(status, { "content-type": "application/json" });
    res.end(JSON.stringify(body));
  };
  try {
    if (req.method === "GET" && req.url === "/health") return send(200, service.health());
    if (req.method !== "POST") return send(405, { error: "method not allowed" });
    const body = await readBody(req);
    service.authorize(req.headers["x-scribe-timestamp"] as string | undefined, req.headers["x-scribe-signature"] as string | undefined, body);
    const { proposalId, actor } = JSON.parse(body) as { proposalId?: string; actor?: string };
    if (!proposalId || !actor) return send(400, { error: "proposalId and actor are required" });
    if (req.url === "/simulate") return send(200, await service.simulate(proposalId));
    if (req.url === "/execute") return send(200, await service.execute(proposalId, actor));
    return send(404, { error: "not found" });
  } catch (e) {
    const status = e instanceof SignerError ? e.status : 500;
    send(status, { error: e instanceof Error ? e.message : String(e) });
  }
}).listen(port, host, () => {
  console.log(JSON.stringify({ level: "info", component: "signer", message: `listening on ${host}:${port}`, ...service.health() }));
});
