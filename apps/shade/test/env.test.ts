import { describe, expect, it } from "vitest";
import { parsePublicEnv } from "@/config/env";

describe("parsePublicEnv", () => {
  it("accepts an empty environment", () => {
    expect(parsePublicEnv({})).toEqual({});
  });

  it("treats blank strings as unset", () => {
    expect(parsePublicEnv({ NEXT_PUBLIC_ELYSIUM_RPC_URL: "  ", NEXT_PUBLIC_ENABLE_TESTNET: "" })).toEqual({});
  });

  it("parses typed values", () => {
    const env = parsePublicEnv({
      NEXT_PUBLIC_ELYSIUM_RPC_URL: "https://rpc.example.org/",
      NEXT_PUBLIC_ENABLE_TESTNET: "true",
      NEXT_PUBLIC_DEFAULT_CHAIN_ID: "99801",
      NEXT_PUBLIC_ELYSIUM_ANNOUNCER_START_BLOCK: "781319",
    });
    expect(env.NEXT_PUBLIC_ELYSIUM_RPC_URL).toBe("https://rpc.example.org");
    expect(env.NEXT_PUBLIC_ENABLE_TESTNET).toBe(true);
    expect(env.NEXT_PUBLIC_DEFAULT_CHAIN_ID).toBe(99801);
    expect(env.NEXT_PUBLIC_ELYSIUM_ANNOUNCER_START_BLOCK).toBe(781319n);
  });

  it("reports every invalid variable in one error", () => {
    let message = "";
    try {
      parsePublicEnv({
        NEXT_PUBLIC_ELYSIUM_RPC_URL: "ftp://nope",
        NEXT_PUBLIC_ELYSIUM_ANNOUNCER_ADDRESS: "0x1234",
        NEXT_PUBLIC_ENABLE_TESTNET: "yes",
      });
    } catch (e) {
      message = (e as Error).message;
    }
    expect(message).toMatch(/^Invalid SHADE configuration/);
    expect(message).toContain("NEXT_PUBLIC_ELYSIUM_RPC_URL: must be an http(s) URL");
    expect(message).toContain("NEXT_PUBLIC_ELYSIUM_ANNOUNCER_ADDRESS: must be a 20-byte hex address");
    expect(message).toContain("NEXT_PUBLIC_ENABLE_TESTNET");
  });
});
