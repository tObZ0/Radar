import { decodeEventLog, type Address, type Hex, type Log } from "viem";
import { erc5564AnnouncerAbi } from "./abi";
import { ANNOUNCEMENT_TOPIC, SCHEME_ID_SECP256K1 } from "./constants";
import type { ViewingKeys } from "./keys";
import { decodeMetadata, type DecodedMetadata } from "./metadata";
import { matchAnnouncement } from "./scheme1";

export interface Announcement {
  schemeId: bigint;
  stealthAddress: Address;
  caller: Address;
  ephemeralPublicKey: Hex;
  metadata: Hex;
  blockNumber: bigint;
  transactionHash: Hex;
  logIndex: number;
}

/** Decode a raw Announcement log. Returns null for anything that is not a well-formed one. */
export function parseAnnouncementLog(log: Pick<Log, "topics" | "data" | "blockNumber" | "transactionHash" | "logIndex">): Announcement | null {
  if (log.topics[0]?.toLowerCase() !== ANNOUNCEMENT_TOPIC) return null;
  try {
    const { args } = decodeEventLog({ abi: erc5564AnnouncerAbi, eventName: "Announcement", topics: log.topics as [Hex, ...Hex[]], data: log.data });
    if (log.blockNumber == null || log.transactionHash == null || log.logIndex == null) return null;
    return {
      schemeId: args.schemeId,
      stealthAddress: args.stealthAddress,
      caller: args.caller,
      ephemeralPublicKey: args.ephemeralPubKey,
      metadata: args.metadata,
      blockNumber: log.blockNumber,
      transactionHash: log.transactionHash,
      logIndex: log.logIndex,
    };
  } catch {
    return null;
  }
}

export interface MatchedAnnouncement extends Announcement {
  decoded: DecodedMetadata;
  sharedSecretHash: Hex;
}

/** Filter announcements down to those addressed to these viewing keys (scheme 1 only). */
export function findOwnAnnouncements(announcements: Announcement[], keys: ViewingKeys): MatchedAnnouncement[] {
  const out: MatchedAnnouncement[] = [];
  for (const a of announcements) {
    if (a.schemeId !== SCHEME_ID_SECP256K1) continue;
    const decoded = decodeMetadata(a.metadata);
    const h = matchAnnouncement(
      { stealthAddress: a.stealthAddress, ephemeralPublicKey: a.ephemeralPublicKey, viewTag: decoded.viewTag >= 0 ? decoded.viewTag : undefined },
      keys,
    );
    if (h) out.push({ ...a, decoded, sharedSecretHash: h });
  }
  return out;
}
