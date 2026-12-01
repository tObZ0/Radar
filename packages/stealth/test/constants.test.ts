import { describe, expect, it } from "vitest";
import { getAddress, keccak256, toEventSelector, toFunctionSelector, toHex } from "viem";
import {
  ANNOUNCEMENT_TOPIC,
  CANONICAL_ANNOUNCER_ADDRESS,
  CANONICAL_REGISTRY_ADDRESS,
  ERC20_TRANSFER_SELECTOR,
  NATIVE_TOKEN_ADDRESS,
  STEALTH_META_ADDRESS_SET_TOPIC,
  VERIFIED_DEPLOYMENTS,
  erc5564AnnouncerAbi,
  erc6538RegistryAbi,
} from "../src";

describe("protocol constants", () => {
  it("event topics are keccak256 of the canonical signatures", () => {
    expect(ANNOUNCEMENT_TOPIC).toBe(keccak256(toHex("Announcement(uint256,address,address,bytes,bytes)")));
    expect(STEALTH_META_ADDRESS_SET_TOPIC).toBe(keccak256(toHex("StealthMetaAddressSet(address,uint256,bytes)")));
  });

  it("ABIs produce the same selectors as the constants", () => {
    const ann = erc5564AnnouncerAbi.find((x) => x.type === "event" && x.name === "Announcement")!;
    expect(toEventSelector(ann)).toBe(ANNOUNCEMENT_TOPIC);
    const set = erc6538RegistryAbi.find((x) => x.type === "event" && x.name === "StealthMetaAddressSet")!;
    expect(toEventSelector(set)).toBe(STEALTH_META_ADDRESS_SET_TOPIC);
    expect(toFunctionSelector("transfer(address,uint256)")).toBe(ERC20_TRANSFER_SELECTOR);
  });

  it("addresses are valid and checksummed", () => {
    for (const a of [CANONICAL_ANNOUNCER_ADDRESS, CANONICAL_REGISTRY_ADDRESS, NATIVE_TOKEN_ADDRESS]) {
      expect(getAddress(a)).toBe(a);
    }
  });

  it("only Elysium mainnet has a verified deployment, at the verified start blocks", () => {
    expect(Object.keys(VERIFIED_DEPLOYMENTS)).toEqual(["99901"]);
    expect(VERIFIED_DEPLOYMENTS[99901]!.announcer).toEqual({ address: CANONICAL_ANNOUNCER_ADDRESS, startBlock: 781319n });
    expect(VERIFIED_DEPLOYMENTS[99901]!.registry).toEqual({ address: CANONICAL_REGISTRY_ADDRESS, startBlock: 781450n });
  });
});
