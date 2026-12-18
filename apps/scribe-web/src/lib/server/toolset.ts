import "server-only";
import type { Toolset, EvidenceRef } from "@scribe/core";
import { prisma } from "./db";
import { plain } from "./serialize";
import { addressDetail, agentStatus, blockDetail, inscriptionBreakdown, inscriptionDetail, listInscriptions, networkNow, notableMovements, runeActivity, runeDetail, txDetail } from "./queries";

const unwrap = (m: { status: string; value?: unknown; reason?: string }) => (m.status === "live" ? m.value : { unavailable: m.reason });

/** Read-only tool implementations backed by Scribe's index and providers. */
export const scribeToolset: Toolset = {
  async network_status() {
    const [net, agent, latest] = await Promise.all([networkNow(), agentStatus(), prisma.block.findFirst({ orderBy: { height: "desc" } })]);
    return {
      data: plain({ chainTip: unwrap(net.tip), fees_sat_per_vb: unwrap(net.fees), mempool: unwrap(net.mempool), difficultyAdjustment: unwrap(net.adj), hashrate: unwrap(net.hashrate), latestIndexedBlock: latest, scribe: { state: agent.state, indexedHeight: agent.indexedHeight } }),
      evidence: latest ? [{ kind: "block", height: latest.height, hash: latest.hash }, { kind: "source", name: "mempool.space" }] : [{ kind: "source", name: "mempool.space" }],
    };
  },
  async recent_blocks({ limit }) {
    const rows = await prisma.block.findMany({ orderBy: { height: "desc" }, take: limit ?? 6 });
    return { data: plain(rows), evidence: rows.map((b) => ({ kind: "block" as const, height: b.height, hash: b.hash })) };
  },
  async get_block({ block }) {
    const d = await blockDetail(block);
    if (!d) throw new Error("block not found");
    return { data: plain({ summary: d.summary, scribeIndex: d.indexed ?? "this block is outside Scribe's indexed window", etchings: d.etchings.map((r) => ({ id: r.id, name: r.spacedName })), topRunes: d.topRunes, inscriptionTypes: d.inscriptionTypes, notable: d.notable }), evidence: [{ kind: "block", height: d.summary.height, hash: d.summary.hash }] };
  },
  async get_transaction({ txid }) {
    const d = await txDetail(txid.toLowerCase());
    return {
      data: plain({ status: d.tx.status, feeSats: d.tx.feeSats, size: d.tx.size, weight: d.tx.weight, inputs: d.tx.vin.slice(0, 20), outputs: d.tx.vout.slice(0, 20).map((o) => ({ n: o.n, address: o.address, type: o.type, valueSats: o.valueSats })), inputCount: d.tx.vin.length, outputCount: d.tx.vout.length, runestone: d.runestone, runeEvents: d.runeEvents, etching: d.etching, runeNames: d.runeMeta, inscriptions: d.envelopes }),
      evidence: [{ kind: "tx", txid: d.tx.txid, height: d.tx.status.blockHeight ?? undefined }],
    };
  },
  async rune_activity({ window_blocks, limit }) {
    const a = await runeActivity(window_blocks ?? 12, limit ?? 10);
    return {
      data: plain({ window: a.window, totals: a.totals, runes: a.runes.map((r) => ({ id: r.rune.id, name: r.rune.spacedName, divisibility: r.rune.divisibility, mints: r.mints, transfers: r.transfers, burns: r.burns, mintsPreviousWindow: r.prevMints })), note: "Counts cover only blocks Scribe has indexed." }),
      evidence: [...(a.window ? [{ kind: "block" as const, height: a.window.to }] : []), ...a.runes.slice(0, 5).map((r) => ({ kind: "rune" as const, runeId: r.rune.id, name: r.rune.spacedName }))],
    };
  },
  async recent_etchings({ limit }) {
    const rows = await prisma.rune.findMany({ where: { observedEtching: true }, orderBy: [{ etchingHeight: "desc" }, { id: "desc" }], take: limit ?? 10 });
    return { data: plain(rows), evidence: rows.flatMap((r) => [{ kind: "rune" as const, runeId: r.id, name: r.spacedName }, { kind: "tx" as const, txid: r.etchingTxid, height: r.etchingHeight }]) };
  },
  async get_rune({ query }) {
    const d = await runeDetail(query);
    if (!d) throw new Error(`no rune named or numbered "${query}" in Scribe's index`);
    return {
      data: plain({ rune: d.rune, observedEventCounts: d.eventCounts, recentEvents: d.events.slice(0, 15), recentBlockStats: d.stats.slice(-12), indexer: d.enrichment, holders: d.holders, scribeIndexedFromHeight: d.indexedFrom }),
      evidence: [{ kind: "rune", runeId: d.rune.id, name: d.rune.spacedName }, ...(d.rune.etchingTxid.startsWith("0000000000000000000000") ? [] : [{ kind: "tx" as const, txid: d.rune.etchingTxid, height: d.rune.etchingHeight }])],
    };
  },
  async recent_events({ limit, min_score }) {
    const rows = await prisma.detectedEvent.findMany({ where: { score: { gte: min_score ?? 0 } }, orderBy: { createdAt: "desc" }, take: limit ?? 10 });
    return { data: plain(rows.map((r) => ({ type: r.type, score: r.score, status: r.status, headline: r.headline, facts: r.facts, interpretation: r.interpretation, blockHeight: r.blockHeight, detectedAt: r.createdAt }))), evidence: rows.flatMap((r) => (r.evidence as unknown as EvidenceRef[]).slice(0, 2)) };
  },
  async recent_inscriptions({ limit, content_type, protocol }) {
    const [list, breakdown] = await Promise.all([listInscriptions({ limit: limit ?? 10, type: content_type, protocol }), inscriptionBreakdown(12)]);
    return { data: plain({ recent: list.items.map((i) => ({ id: i.id, blockHeight: i.blockHeight, contentType: i.contentType, bytes: i.contentLength, protocol: i.protocol, op: i.protocolOp, tick: i.protocolTick, number: i.number })), breakdownLast12Blocks: breakdown }), evidence: list.items.slice(0, 5).map((i) => ({ kind: "inscription" as const, id: i.id })) };
  },
  async get_inscription({ id }) {
    const d = await inscriptionDetail(id.toLowerCase());
    if (!d) throw new Error("inscription not found");
    return { data: plain(d), evidence: [{ kind: "inscription", id }, { kind: "tx", txid: id.slice(0, 64) }] };
  },
  async notable_movements({ limit }) {
    const rows = await notableMovements(limit ?? 8);
    return { data: plain(rows), evidence: rows.map((r) => ({ kind: "tx" as const, txid: r.txid, height: r.blockHeight })) };
  },
  async address_activity({ address }) {
    const d = await addressDetail(address);
    if (!d) throw new Error("invalid Bitcoin address");
    return { data: plain({ summary: unwrap(d.summary), recentTxs: d.txs.status === "live" ? d.txs.value.slice(0, 15) : unwrap(d.txs), runes: d.runes }), evidence: [{ kind: "address", address }] };
  },
};
