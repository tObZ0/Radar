"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Copy, MessageSquareLock, Plus } from "lucide-react";
import { parseUnits, type Address, type Hex } from "viem";
import { useAccount, useReadContract, useSignTypedData, useWriteContract } from "wagmi";
import { settlementAbi } from "@darkpool/chain";
import { fromB64, fromHex, generateKeyPair, openJson, otcInfo, randomBytes, sealJson, toB64, toHex, type RawKeyPair } from "@darkpool/crypto";
import { orderFromWire, orderHash, orderToWire, orderTypedData, type Order, type WireOrder } from "@darkpool/sdk";
import { api } from "@/lib/api";
import { useDeployment, useProtocolParams } from "@/lib/hooks";
import { useOrders } from "@/lib/orders";
import { short } from "@/lib/format";
import { Badge, Button, Empty, Input, KV, Notice, Panel, PanelHeader, Segmented, cx } from "@/components/ui";
import { ChainGate, UnlockGate } from "@/components/gates";
import { TxStatus } from "@/components/trade/tx";

type Msg =
  | { t: "hello"; address: Address; key: string }
  | { t: "chat"; text: string }
  | { t: "proposal"; id: string; seller: Address; buyer: Address; base: string; quote: string; expiry: number }
  | { t: "signed"; proposalId: string; order: WireOrder; signature: Hex };

interface Line { seq: number; mine: boolean; msg: Msg; at: string }
interface Room { id: string; mine: RawKeyPair; peerKey?: string; peerAddress?: Address; creator: boolean }

const OTC_PAD = 4096;
const ROOM_KEY = (id: string) => `dp:otc:${id}`;

function saveRoom(r: Room) {
  try { sessionStorage.setItem(ROOM_KEY(r.id), JSON.stringify({ ...r, mine: { publicKey: toHex(r.mine.publicKey), privateKey: toHex(r.mine.privateKey) } })); } catch { /* ignore */ }
}
function loadRoom(id: string): Room | null {
  try {
    const raw = sessionStorage.getItem(ROOM_KEY(id));
    if (!raw) return null;
    const r = JSON.parse(raw);
    return { ...r, mine: { publicKey: fromHex(r.mine.publicKey), privateKey: fromHex(r.mine.privateKey) } };
  } catch { return null; }
}

export function OtcDesk() {
  return (
    <ChainGate>
      <UnlockGate>
        <Desk />
      </UnlockGate>
    </ChainGate>
  );
}

function Desk() {
  const { address } = useAccount();
  const { dep, tokens, chainId } = useDeployment();
  const [room, setRoom] = useState<Room | null>(null);
  const [lines, setLines] = useState<Line[]>([]);
  const [err, setErr] = useState<string | null>(null);
  const seqRef = useRef(0);
  const sentRef = useRef(new Map<number, Msg>());

  // Join from invite fragment: #room=<id>&k=<creatorPubKey>
  useEffect(() => {
    const h = new URLSearchParams(window.location.hash.slice(1));
    const id = h.get("room");
    if (!id) return;
    const existing = loadRoom(id);
    if (existing) { setRoom(existing); return; }
    const k = h.get("k");
    if (!k || !/^0x[0-9a-f]{64}$/.test(k)) { setErr("Invalid invite link"); return; }
    void generateKeyPair().then((mine) => {
      const r: Room = { id, mine, peerKey: k, creator: false };
      saveRoom(r);
      setRoom(r);
    });
  }, []);

  const send = useCallback(async (msg: Msg, r = room) => {
    if (!r?.peerKey || !dep) throw new Error("waiting for counterparty to join");
    const sealed = await sealJson(fromHex(r.peerKey), msg, { info: otcInfo(dep.chainId, dep.settlement), aad: new TextEncoder().encode(r.id), padTo: OTC_PAD });
    const res = await api.post<{ seq: number }>(`/v1/otc/rooms/${r.id}/messages`, { enc: toB64(sealed.enc), ct: toB64(sealed.ct) });
    sentRef.current.set(res.seq, msg);
    setLines((l) => [...l, { seq: res.seq, mine: true, msg, at: new Date().toISOString() }]);
  }, [room, dep]);

  // Joiner announces itself once.
  useEffect(() => {
    if (!room || room.creator || !address || !dep) return;
    const flag = `dp:otc:hello:${room.id}`;
    if (sessionStorage.getItem(flag)) return;
    sessionStorage.setItem(flag, "1");
    void send({ t: "hello", address, key: toHex(room.mine.publicKey) }, room).catch((e) => setErr(String(e)));
  }, [room, address, dep, send]);

  // Poll and decrypt.
  useEffect(() => {
    if (!room || !dep) return;
    let stop = false;
    const tick = async () => {
      try {
        const { messages } = await api.get<{ messages: { seq: number; enc: string; ct: string; created_at: string }[] }>(`/v1/otc/rooms/${room.id}/messages?after=${seqRef.current}`);
        for (const m of messages) {
          seqRef.current = Math.max(seqRef.current, m.seq);
          if (sentRef.current.has(m.seq)) continue;
          try {
            const msg = await openJson<Msg>(room.mine, { enc: fromB64(m.enc), ct: fromB64(m.ct) }, { info: otcInfo(dep.chainId, dep.settlement), aad: new TextEncoder().encode(room.id) });
            if (msg.t === "hello" && room.creator && !room.peerKey) {
              const r2 = { ...room, peerKey: msg.key, peerAddress: msg.address };
              saveRoom(r2);
              setRoom(r2);
            }
            if (!stop) setLines((l) => (l.some((x) => x.seq === m.seq) ? l : [...l, { seq: m.seq, mine: false, msg, at: m.created_at }]));
          } catch { /* our own earlier message from a previous session, or not for us */ }
        }
      } catch { /* transient */ }
    };
    const id = setInterval(tick, 2000);
    void tick();
    return () => { stop = true; clearInterval(id); };
  }, [room, dep]);

  const create = async () => {
    setErr(null);
    try {
      const { roomId } = await api.post<{ roomId: string }>("/v1/otc/rooms", {});
      const mine = await generateKeyPair();
      const r: Room = { id: roomId, mine, creator: true };
      saveRoom(r);
      setRoom(r);
      window.history.replaceState(null, "", `#room=${roomId}`);
    } catch (e) { setErr(e instanceof Error ? e.message : String(e)); }
  };

  const peerAddress = room?.peerAddress ?? (lines.find((l) => !l.mine && l.msg.t === "hello")?.msg as { address?: Address } | undefined)?.address;
  const invite = room?.creator && typeof window !== "undefined" ? `${window.location.origin}/otc#room=${room.id}&k=${toHex(room.mine.publicKey)}` : null;

  if (!room) {
    return (
      <Panel>
        <Empty icon={<MessageSquareLock className="size-4" />} title="No active negotiation" action={<Button variant="primary" onClick={create}><Plus className="size-4" /> Open encrypted room</Button>}>
          The invite link carries your room key in the URL fragment, which browsers never send to servers. Share it only with your counterparty, over a channel you trust.
          {err && <span className="mt-2 block text-sell">{err}</span>}
        </Empty>
      </Panel>
    );
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_380px]">
      <Panel className="flex min-h-[520px] flex-col">
        <PanelHeader title={<span className="flex items-center gap-2"><MessageSquareLock className="size-3.5 text-accent" /> Room {room.id.slice(0, 8)}</span>}
          subtitle={peerAddress ? <>Counterparty <span className="num">{short(peerAddress)}</span> (proven when they sign)</> : "Waiting for counterparty…"}
          right={<Badge tone="accent">E2E encrypted</Badge>} />
        {invite && !peerAddress && (
          <div className="border-b border-line p-4">
            <div className="mb-1.5 text-xs text-muted">Invite link (share privately)</div>
            <div className="flex gap-2">
              <code className="num min-w-0 flex-1 truncate rounded-md border border-line-2 bg-panel-2 px-3 py-2 text-xs">{invite}</code>
              <Button size="sm" onClick={() => navigator.clipboard.writeText(invite)}><Copy className="size-3.5" /></Button>
            </div>
          </div>
        )}
        <Transcript lines={lines} me={address} />
        <Composer disabled={!room.peerKey} onSend={(text) => send({ t: "chat", text }).catch((e) => setErr(String(e)))} />
        {err && <p className="px-4 pb-3 text-xs text-sell">{err}</p>}
      </Panel>
      <Terms room={room} lines={lines} peer={peerAddress} send={send} tokens={tokens} chainId={chainId} />
    </div>
  );
}

function Transcript({ lines, me }: { lines: Line[]; me?: Address }) {
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => end.current?.scrollIntoView({ block: "end" }), [lines.length]);
  return (
    <div className="flex-1 space-y-2 overflow-y-auto p-4">
      {lines.length === 0 && <p className="text-center text-xs text-faint">Messages are sealed with HPKE to the other party&apos;s room key. The server relays ciphertext only.</p>}
      {lines.map((l) => (
        <div key={l.seq} className={cx("max-w-[85%] rounded-lg border px-3 py-2 text-[13px]", l.mine ? "ml-auto border-accent-line bg-accent-soft" : "border-line-2 bg-panel-2")}>
          {l.msg.t === "chat" && <span>{l.msg.text}</span>}
          {l.msg.t === "hello" && <span className="text-muted">{l.mine ? "You joined" : <>Joined as <span className="num">{short(l.msg.address)}</span></>}</span>}
          {l.msg.t === "proposal" && (
            <span><Badge tone="accent">Proposal</Badge> <span className="num">{l.msg.base}</span> WHYPE for <span className="num">{l.msg.quote}</span> USDC · seller {l.msg.seller.toLowerCase() === me?.toLowerCase() ? "you" : short(l.msg.seller)}</span>
          )}
          {l.msg.t === "signed" && <span><Badge tone="buy">Signed</Badge> order for proposal {l.msg.proposalId.slice(0, 6)}</span>}
        </div>
      ))}
      <div ref={end} />
    </div>
  );
}

function Composer({ onSend, disabled }: { onSend: (t: string) => void; disabled?: boolean }) {
  const [t, setT] = useState("");
  return (
    <form className="flex gap-2 border-t border-line p-3" onSubmit={(e) => { e.preventDefault(); if (t.trim()) { onSend(t.trim().slice(0, 1000)); setT(""); } }}>
      <input value={t} onChange={(e) => setT(e.target.value)} disabled={disabled} placeholder={disabled ? "Waiting for counterparty" : "Message"} className="h-10 min-w-0 flex-1 rounded-md border border-line-2 bg-panel-2 px-3 text-sm outline-none focus:border-accent-line disabled:opacity-50" />
      <Button type="submit" disabled={disabled || !t.trim()}>Send</Button>
    </form>
  );
}

function Terms({ room, lines, peer, send, tokens, chainId }: { room: Room; lines: Line[]; peer?: Address; send: (m: Msg) => Promise<void>; tokens: ReturnType<typeof useDeployment>["tokens"]; chainId: number }) {
  const { address } = useAccount();
  const { dep } = useDeployment();
  const params = useProtocolParams();
  const { addOtc } = useOrders();
  const epoch = useReadContract({ address: dep?.settlement, abi: settlementAbi, functionName: "makerEpoch", args: address ? [address] : undefined, query: { enabled: Boolean(dep && address) } });
  const { signTypedDataAsync } = useSignTypedData();
  const { writeContractAsync, isPending } = useWriteContract();
  const [side, setSide] = useState<"sell" | "buy">("sell");
  const [base, setBase] = useState("");
  const [quote, setQuote] = useState("");
  const [hash, setHash] = useState<Hex>();
  const [err, setErr] = useState<string | null>(null);
  const fee = params.data?.[0]?.status === "success" ? BigInt(Number(params.data[0].result)) : 0n;

  const proposal = useMemo(() => [...lines].reverse().find((l) => l.msg.t === "proposal")?.msg as Extract<Msg, { t: "proposal" }> | undefined, [lines]);
  const signed = lines.filter((l) => l.msg.t === "signed" && (l.msg as Extract<Msg, { t: "signed" }>).proposalId === proposal?.id).map((l) => ({ mine: l.mine, m: l.msg as Extract<Msg, { t: "signed" }> }));
  const mineSigned = signed.find((s) => s.mine);
  const theirSigned = signed.find((s) => !s.mine);

  const propose = async () => {
    if (!address || !peer) return;
    setErr(null);
    try {
      parseUnits(base, 18); parseUnits(quote, 6);
      await send({ t: "proposal", id: toHex(randomBytes(8)), seller: side === "sell" ? address : peer, buyer: side === "sell" ? peer : address, base, quote, expiry: Math.floor(Date.now() / 1000) + 3600 });
    } catch (e) { setErr(e instanceof Error ? e.message : String(e)); }
  };

  const buildMine = (): Order | null => {
    if (!proposal || !address || !tokens) return null;
    const b = parseUnits(proposal.base, 18), q = parseUnits(proposal.quote, 6);
    const iSell = proposal.seller.toLowerCase() === address.toLowerCase();
    const other = iSell ? proposal.buyer : proposal.seller;
    const net = (x: bigint) => x - (x * fee) / 10_000n; // limit is checked net of the protocol fee
    return {
      maker: address,
      sellToken: iSell ? tokens.base.address : tokens.quote.address,
      buyToken: iSell ? tokens.quote.address : tokens.base.address,
      sellAmount: iSell ? b : q,
      minBuyAmount: iSell ? net(q) : net(b),
      maxBuyAmount: iSell ? q : b,
      minFillSell: iSell ? b : q,
      maxFillPerBatch: 0n, minFillInterval: 0, validAfter: 0n, expiry: BigInt(proposal.expiry),
      epoch: (epoch.data as bigint | undefined) ?? 0n, counterparty: other, salt: toHex(randomBytes(32)),
    };
  };

  const signMine = async () => {
    if (!dep) return;
    setErr(null);
    try {
      const o = buildMine();
      if (!o) return;
      const signature = await signTypedDataAsync(orderTypedData(o, dep.chainId, dep.settlement) as never);
      await send({ t: "signed", proposalId: proposal!.id, order: orderToWire(o), signature });
    } catch (e) { setErr(e instanceof Error ? (e as { shortMessage?: string }).shortMessage ?? e.message.split("\n")[0]! : String(e)); }
  };

  const settle = async () => {
    if (!dep || !mineSigned || !theirSigned || !address) return;
    setErr(null);
    try {
      const a = orderFromWire(mineSigned.m.order as unknown as Record<string, unknown>);
      const b = orderFromWire(theirSigned.m.order as unknown as Record<string, unknown>);
      if (b.counterparty.toLowerCase() !== address.toLowerCase()) throw new Error("counterparty order does not name you");
      const tx = await writeContractAsync({
        address: dep.settlement, abi: settlementAbi, functionName: "settleOtc",
        args: [
          { order: a, signature: mineSigned.m.signature, sellFilled: a.sellAmount, buyFilled: b.sellAmount },
          { order: b, signature: theirSigned.m.signature, sellFilled: b.sellAmount, buyFilled: a.sellAmount },
        ] as never,
      });
      setHash(tx);
      addOtc({ handle: `otc-${room.id}-${proposal!.id}`, orderHash: orderHash(a), chainId, side: a.sellToken.toLowerCase() === tokens!.base.address.toLowerCase() ? "sell" : "buy", kind: "otc", order: mineSigned.m.order, signature: mineSigned.m.signature, createdAt: Date.now(), lastStatus: { v: 1, handle: "", orderHash: orderHash(a), state: "filled", sold: a.sellAmount.toString(), received: (b.sellAmount - (b.sellAmount * fee) / 10_000n).toString(), lastTxHash: tx, updatedAt: Date.now() } });
    } catch (e) { setErr(e instanceof Error ? (e as { shortMessage?: string }).shortMessage ?? e.message.split("\n")[0]! : String(e)); }
  };

  return (
    <Panel>
      <PanelHeader title="Terms" subtitle="Atomic settlement from both vaults" />
      <div className="space-y-3 p-4">
        <Segmented value={side} onChange={setSide} options={[{ value: "sell", label: "I sell WHYPE", tone: "sell" }, { value: "buy", label: "I buy WHYPE", tone: "buy" }]} />
        <Input name="otc-base" label="WHYPE amount" value={base} onChange={(e) => setBase(e.target.value.replace(/[^0-9.]/g, ""))} placeholder="0.00" suffix="WHYPE" />
        <Input name="otc-quote" label="USDC total" value={quote} onChange={(e) => setQuote(e.target.value.replace(/[^0-9.]/g, ""))} placeholder="0.00" suffix="USDC" />
        <Button className="w-full" onClick={propose} disabled={!peer || !base || !quote}>Send proposal</Button>
        {proposal && (
          <div className="rounded-lg border border-line bg-bg/60 px-3 py-1.5">
            <KV k="Latest proposal" v={`${proposal.base} WHYPE ⇄ ${proposal.quote} USDC`} />
            <KV k="Price" v={`${(Number(proposal.quote) / Number(proposal.base)).toFixed(4)} USDC`} />
            <KV k="Seller" v={short(proposal.seller)} />
            <KV k="Your signature" v={mineSigned ? <span className="text-buy">signed</span> : "pending"} mono={false} />
            <KV k="Their signature" v={theirSigned ? <span className="text-buy">received</span> : "pending"} mono={false} />
          </div>
        )}
        {proposal && !mineSigned && <Button className="w-full" variant="primary" onClick={signMine}>Sign my side</Button>}
        {mineSigned && theirSigned && <Button className="w-full" variant="primary" loading={isPending} onClick={settle}>Settle on-chain</Button>}
        <TxStatus hash={hash} />
        {err && <p className="text-xs text-sell">{err}</p>}
        <Notice>Each order names the other wallet as its only valid counterparty, so a leaked signature cannot be used by anyone else. Both sides need vault balances. The settlement is public: both addresses, amounts and price become visible on-chain.</Notice>
        {fee > 0n && <p className="text-[11px] text-faint">Protocol fee {Number(fee) / 100}% is deducted from what each side receives.</p>}
      </div>
    </Panel>
  );
}
