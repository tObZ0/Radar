import { afterEach, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { middleware } from "@/middleware";

const go = (path: string) => middleware(new NextRequest(`http://x.test${path}`));
afterEach(() => void delete process.env.BEAST_SITE);

it("leaves RADAR alone by default", () => expect(go("/app/tokens").headers.get("x-middleware-next")).toBe("1"));

it("serves only the beast when BEAST_SITE is set", () => {
  process.env.BEAST_SITE = "1";
  expect(go("/").headers.get("x-middleware-rewrite")).toBe("http://x.test/beast");
  expect(go("/beast").headers.get("location")).toBe("http://x.test/");
  for (const p of ["/api/beast/game", "/beast/opengraph-image"]) expect(go(p).headers.get("x-middleware-next")).toBe("1");
  for (const p of ["/app", "/api/health", "/api/beastly", "/api/auth/nonce"]) expect(go(p).status).toBe(404);
});
