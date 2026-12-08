import http from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { blockedAddressReason, guardedLookup, validateWebhookUrl } from "../src/server/ssrf";
import { DeliveryError, newWebhookSecret, postWebhook, signPayload, verifySignature, webhookPolicy } from "../src/server/webhook";
import { backoffMs, matchesFilters } from "../src/server/delivery";

describe("webhook signing", () => {
  it("produces t=<ts>,v1=<hex HMAC-SHA256 of ts.body>", () => {
    // Reference value computed independently: printf '1700000000.{"a":1}' | openssl dgst -sha256 -hmac whsec_test
    expect(signPayload("whsec_test", '{"a":1}', 1700000000)).toBe("t=1700000000,v1=38877139021993b830af32feea6e18a8da83eb2f6e49ee50bd9e4cf4ca4d3789");
  });

  it("verifies its own signatures and rejects tampering, wrong secrets and stale timestamps", () => {
    const secret = newWebhookSecret();
    expect(secret).toMatch(/^whsec_[A-Za-z0-9_-]{43}$/);
    const body = JSON.stringify({ alert: { id: "x" } });
    const now = 1_800_000_000;
    const h = signPayload(secret, body, now);
    expect(verifySignature(secret, body, h, 300, now)).toBe(true);
    expect(verifySignature(secret, body + " ", h, 300, now)).toBe(false);
    expect(verifySignature(newWebhookSecret(), body, h, 300, now)).toBe(false);
    expect(verifySignature(secret, body, h, 300, now + 301)).toBe(false);
    expect(verifySignature(secret, body, "t=abc,v1=zz", 300, now)).toBe(false);
  });
});

describe("SSRF guard", () => {
  it.each([
    "10.1.2.3",
    "172.16.0.1",
    "172.31.255.255",
    "192.168.1.1",
    "127.0.0.1",
    "127.9.9.9",
    "169.254.169.254",
    "100.64.0.1",
    "0.0.0.0",
    "224.0.0.1",
    "::1",
    "::",
    "fc00::1",
    "fd12:3456::1",
    "fe80::1",
    "::ffff:127.0.0.1",
    "::ffff:7f00:1",
    "::ffff:10.0.0.1",
    "64:ff9b::a9fe:a9fe",
  ])("blocks %s", (ip) => {
    expect(blockedAddressReason(ip)).not.toBeNull();
  });

  it.each(["1.1.1.1", "8.8.8.8", "172.32.0.1", "192.169.0.1", "2606:4700:4700::1111"])("allows public %s", (ip) => {
    expect(blockedAddressReason(ip)).toBeNull();
  });

  it("allows loopback only with the explicit policy flag, and never private ranges", () => {
    expect(blockedAddressReason("127.0.0.1", { allowLoopback: true })).toBeNull();
    expect(blockedAddressReason("::1", { allowLoopback: true })).toBeNull();
    expect(blockedAddressReason("10.0.0.1", { allowLoopback: true })).not.toBeNull();
    expect(blockedAddressReason("169.254.169.254", { allowLoopback: true })).not.toBeNull();
  });

  it("never allows loopback in production, and requires https there", () => {
    expect(webhookPolicy({ NODE_ENV: "production", allowLoopback: true })).toEqual({ requireHttps: true, allowLoopback: false });
    expect(webhookPolicy({ NODE_ENV: "test", allowLoopback: true })).toEqual({ requireHttps: false, allowLoopback: true });
  });

  it("validates URLs statically", () => {
    expect(validateWebhookUrl("https://hooks.example.com/x").hostname).toBe("hooks.example.com");
    expect(() => validateWebhookUrl("http://hooks.example.com/x", { requireHttps: true })).toThrow(/https/);
    expect(() => validateWebhookUrl("ftp://example.com")).toThrow();
    expect(() => validateWebhookUrl("https://user:pw@example.com")).toThrow(/credentials/);
    expect(() => validateWebhookUrl("http://169.254.169.254/latest/meta-data")).toThrow(/not allowed/);
    expect(() => validateWebhookUrl("http://[::1]:8080/")).toThrow(/not allowed/);
    expect(() => validateWebhookUrl("http://localhost:3000/")).toThrow(/public domain/);
    expect(() => validateWebhookUrl("http://metadata.internal/")).toThrow(/public domain/);
    expect(() => validateWebhookUrl("http://intranet/")).toThrow(/public domain/);
    expect(validateWebhookUrl("http://127.0.0.1:9/", { allowLoopback: true }).port).toBe("9");
  });

  it("rejects host names that resolve to a blocked address (any of them)", async () => {
    const fake = (answers: { address: string; family: number }[]) => ((_h: string, _o: unknown, cb: (e: Error | null, a: unknown) => void) => cb(null, answers)) as never;
    const run = (answers: { address: string; family: number }[]) =>
      new Promise<string>((resolve, reject) => guardedLookup({}, fake(answers))("evil.example", { all: false }, (err, addr) => (err ? reject(err) : resolve(addr as string))));
    await expect(run([{ address: "93.184.216.34", family: 4 }])).resolves.toBe("93.184.216.34");
    await expect(run([{ address: "10.0.0.5", family: 4 }])).rejects.toThrow(/resolves to 10\.0\.0\.5/);
    await expect(run([{ address: "93.184.216.34", family: 4 }, { address: "::1", family: 6 }])).rejects.toThrow(/not allowed/);
  });
});

describe("webhook transport", () => {
  let server: http.Server;
  let base = "";
  beforeAll(async () => {
    server = http.createServer((req, res) => {
      if (req.url === "/redirect") {
        res.writeHead(302, { location: "http://169.254.169.254/" });
        return res.end();
      }
      if (req.url === "/slow") return; // never answers
      if (req.url === "/bad") {
        res.writeHead(400);
        return res.end("nope");
      }
      if (req.url === "/down") {
        res.writeHead(503);
        return res.end();
      }
      res.writeHead(204);
      res.end();
    });
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });
  afterAll(() => {
    server.closeAllConnections();
    server.close();
  });
  const loop = { allowLoopback: true };

  it("refuses loopback targets without the test flag", async () => {
    await expect(postWebhook(`${base}/ok`, "{}", {}, {})).rejects.toMatchObject({ permanent: true });
  });
  it("posts when allowed", async () => {
    await expect(postWebhook(`${base}/ok`, "{}", {}, loop)).resolves.toEqual({ status: 204 });
  });
  it("does not follow redirects", async () => {
    await expect(postWebhook(`${base}/redirect`, "{}", {}, loop)).rejects.toThrow(/redirects are not followed/);
  });
  it("classifies 4xx as permanent and 5xx as retryable", async () => {
    await expect(postWebhook(`${base}/bad`, "{}", {}, loop)).rejects.toMatchObject({ permanent: true, message: expect.stringContaining("400: nope") });
    await expect(postWebhook(`${base}/down`, "{}", {}, loop)).rejects.toMatchObject({ permanent: false });
  });
  it("times out", async () => {
    const e = await postWebhook(`${base}/slow`, "{}", {}, loop, 300).catch((x) => x);
    expect(e).toBeInstanceOf(DeliveryError);
    expect(e.message).toMatch(/timed out/);
    expect(e.permanent).toBe(false);
  });
});

describe("delivery rules", () => {
  it("backs off exponentially with a cap", () => {
    expect([1, 2, 3, 4, 5].map((n) => backoffMs(n, 0))).toEqual([30_000, 120_000, 480_000, 1_920_000, 7_680_000]);
    expect(backoffMs(20, 0)).toBe(6 * 3600_000);
    expect(backoffMs(1, 1)).toBe(33_000);
  });
  it("filters by minimum severity and kinds", () => {
    expect(matchesFilters({ minSeverity: "notable", kinds: [] }, { severity: "info", kind: "LARGE_TX" })).toBe(false);
    expect(matchesFilters({ minSeverity: "notable", kinds: [] }, { severity: "high", kind: "LARGE_TX" })).toBe(true);
    expect(matchesFilters({ minSeverity: "info", kinds: ["NEW_TOKEN"] }, { severity: "high", kind: "LARGE_TX" })).toBe(false);
  });
});
