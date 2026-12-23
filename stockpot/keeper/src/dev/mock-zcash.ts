/**
 * LOCAL TESTING ONLY: a stand-in for a Zcash wallet's JSON-RPC, so the full payout loop can run on anvil without
 * real ZEC. It accepts z_sendmany, records each payment to MOCK_ZCASH_LOG and returns a fake txid.
 * It does not create or send any Zcash transaction.
 */
import { createServer } from "node:http";
import { appendFileSync } from "node:fs";
import { randomBytes } from "node:crypto";

const port = Number(process.env.MOCK_ZCASH_PORT ?? "18232");
const log = process.env.MOCK_ZCASH_LOG ?? "./mock-zcash-payments.jsonl";
const ops = new Map<string, string>();

createServer((req, res) => {
  let body = "";
  req.on("data", (c) => (body += c));
  req.on("end", () => {
    const { id, method, params } = JSON.parse(body) as { id: string; method: string; params: unknown[] };
    let result: unknown = null;
    let error: { message: string } | null = null;
    if (method === "z_sendmany") {
      const [from, amounts, , , policy] = params as [string, { address: string; amount: number; memo?: string }[], number, null, string];
      if (policy !== "FullPrivacy") error = { message: "mock requires FullPrivacy" };
      else {
        const opid = `opid-${randomBytes(8).toString("hex")}`;
        const txid = randomBytes(32).toString("hex");
        ops.set(opid, txid);
        for (const a of amounts) appendFileSync(log, `${JSON.stringify({ from, ...a, txid })}\n`);
        result = opid;
      }
    } else if (method === "z_getoperationresult") {
      const [ids] = params as [string[]];
      result = ids.filter((o) => ops.has(o)).map((o) => ({ id: o, status: "success", result: { txid: ops.get(o) } }));
    } else if (method === "z_listunifiedreceivers") {
      result = { orchard: "mock", sapling: "mock" };
    } else error = { message: `mock does not implement ${method}` };
    res.setHeader("content-type", "application/json");
    res.end(JSON.stringify({ id, result, error }));
  });
}).listen(port, "127.0.0.1", () => console.log(`mock zcash rpc on 127.0.0.1:${port}`));
