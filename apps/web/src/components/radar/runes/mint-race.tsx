"use client";
import { useEffect, useRef, useState } from "react";
import { Play, RotateCcw } from "lucide-react";
import { formatAmount } from "@radar/runes";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { MAX_BIDS, MINT_VBYTES, YOU, isOver, mineBlock, newRace, standings, type Race } from "@/lib/mint-race";
import { cn } from "@/lib/utils";

const BLOCK_MS = 1_600;

interface Props {
  name: string;
  cap: bigint;
  perMint: bigint;
  divisibility: number;
}

export function MintRace({ name, cap, perMint, divisibility }: Props) {
  const mints = Number(cap > 1_000_000n ? 1_000_000n : cap);
  const [race, setRace] = useState<Race | null>(null);
  const [fee, setFee] = useState(14);
  const [bids, setBids] = useState(3);
  const controls = useRef({ fee, bids });
  controls.current = { fee, bids };

  const over = race !== null && isOver(race);
  const running = race !== null && !over;
  useEffect(() => {
    if (!running) return;
    const t = setInterval(() => setRace((r) => r && mineBlock(r, controls.current.fee, controls.current.bids)), BLOCK_MS);
    return () => clearInterval(t);
  }, [running]);

  const start = () => {
    setFee(14);
    setRace(newRace(Math.floor(Math.random() * 2 ** 31), mints));
  };
  const me = race?.racers.find((r) => r.id === YOU);
  const table = race ? standings(race) : [];
  const place = table.findIndex((r) => r.id === YOU) + 1;
  const pct = race ? (race.minted / race.cap) * 100 : 0;

  return (
    <Card>
      <CardHeader>
        <div>
          <CardTitle>Mint race</CardTitle>
          <CardDescription>Simulation with bots and play money. Outbid the others for block space before {name || "your rune"} mints out.</CardDescription>
        </div>
        {!running && (
          <Button size="sm" onClick={start} disabled={mints < 1} data-testid="race-start">
            {over ? <RotateCcw /> : <Play />} {over ? "Race again" : "Start race"}
          </Button>
        )}
      </CardHeader>
      <CardContent className="space-y-4">
        {!race || !me ? (
          <p className="text-sm text-muted">
            {mints < 1
              ? "Set a mint cap and an amount per mint to open a race."
              : `You and three bots each get 150,000 play sats. A block lands every ${BLOCK_MS / 1000} seconds and the highest fee rates get in. Set your fee and how many mints you send, and adjust as the going rate moves.`}
          </p>
        ) : (
          <>
            <div>
              <div className="mb-1 flex justify-between text-xs text-muted">
                <span>Block {race.block}</span>
                <span className="num">{race.minted} of {race.cap} mints gone</span>
              </div>
              <div className="h-2 overflow-hidden rounded-full bg-surface-2" role="progressbar" aria-label="Minted" aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100}>
                <div className="h-full bg-warn transition-[width] duration-500" style={{ width: `${pct}%` }} />
              </div>
            </div>

            {over ? (
              <div data-testid="race-result">
                <p className="text-lg font-semibold">{place === 1 ? "You won the mint." : `You placed ${place} of ${table.length}.`}</p>
                <p className="text-sm text-muted">
                  You minted {me.minted} times for {formatAmount(BigInt(me.minted) * perMint, divisibility)} {name}
                  {me.minted > 0 && `, paying ${Math.round((150_000 - me.budget) / me.minted).toLocaleString("en-US")} play sats per mint`}.
                </p>
              </div>
            ) : (
              <div className="grid gap-4 sm:grid-cols-2">
                <label className="block text-sm">
                  <span className="flex justify-between"><span>Your fee rate</span><span className="num font-medium">{fee} sat/vB</span></span>
                  <input type="range" min={1} max={100} value={fee} onChange={(e) => setFee(+e.target.value)} className="mt-2 w-full accent-[var(--warn)]" data-testid="race-fee" />
                  <span className="text-xs text-muted">Going rate <b className="num text-fg">{Math.round(race.market)}</b> · each mint costs {(fee * MINT_VBYTES).toLocaleString("en-US")} sats</span>
                </label>
                <label className="block text-sm">
                  <span className="flex justify-between"><span>Mints per block</span><span className="num font-medium">{bids}</span></span>
                  <input type="range" min={0} max={MAX_BIDS} value={bids} onChange={(e) => setBids(+e.target.value)} className="mt-2 w-full accent-[var(--warn)]" />
                  <span className="text-xs text-muted">
                    {race.last ? `Last block: ${race.last.won} of your ${race.last.bid} got in, lowest fee in was ${race.last.clearing}` : "Waiting for the first block"}
                  </span>
                </label>
              </div>
            )}

            <ol className="divide-y divide-border text-sm">
              {table.map((r) => (
                <li key={r.id} className={cn("flex items-center justify-between py-1.5", r.id === YOU ? "font-medium text-fg" : "text-muted")}>
                  <span>{r.label}</span>
                  <span className="num">{r.minted} mints · {r.budget.toLocaleString("en-US")} sats left</span>
                </li>
              ))}
            </ol>
          </>
        )}
      </CardContent>
    </Card>
  );
}
