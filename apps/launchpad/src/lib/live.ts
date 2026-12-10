"use client";
import { useQuery } from "@tanstack/react-query";
import { usePublicClient } from "wagmi";
import { formatUnits, zeroAddress, type Address, type PublicClient } from "viem";
import { communityIndexAbi, launchFactoryAbi, launchSaleAbi } from "./abi";
import { LAUNCH_FACTORY, erc20Abi } from "./contracts";
import { LAUNCH_CHAIN } from "./chains";
import { assetByAddress } from "./assets";
import type { Project, LaunchStatus } from "./types";

const STATUS: LaunchStatus[] = ["upcoming", "live", "ended", "completed", "failed", "cancelled"];

export async function readSale(client: PublicClient, sale: Address, token: Address, creator?: Address): Promise<Project> {
  const r = <T,>(address: Address, abi: any, functionName: string, args: unknown[] = []) =>
    client.readContract({ address, abi, functionName, args }) as Promise<T>;
  const [p, raised, contributors, status, name, symbol, dec, supply] = await Promise.all([
    r<readonly unknown[]>(sale, launchSaleAbi, "params"),
    r<bigint>(sale, launchSaleAbi, "raised"),
    r<bigint>(sale, launchSaleAbi, "contributors"),
    r<number>(sale, launchSaleAbi, "status"),
    r<string>(token, erc20Abi, "name"),
    r<string>(token, erc20Abi, "symbol"),
    r<number>(token, erc20Abi, "decimals"),
    r<bigint>(token, erc20Abi, "totalSupply"),
  ]);
  const [quote, price, softCap, hardCap, minC, maxC, start, end, merkleRoot, liqBps, lpLock, tgeBps, vest] = p as [
    Address, bigint, bigint, bigint, bigint, bigint, bigint, bigint, string, number, bigint, number, bigint,
  ];
  const qa = assetByAddress(quote);
  const qd = qa?.decimals ?? 18;
  const n = (v: bigint) => Number(formatUnits(v, qd));
  const total = Number(formatUnits(supply, dec));
  const saleTokens = n(hardCap) / n(price);
  // Elysium Index (sales created by factories without an index return zero / revert on older code)
  let index: Project["index"];
  try {
    const [idx, idxTokens] = await Promise.all([r<Address>(sale, launchSaleAbi, "index"), r<bigint>(sale, launchSaleAbi, "indexTokens")]);
    if (idx !== zeroAddress && idxTokens > 0n) {
      const elig = await r<bigint>(idx, communityIndexAbi, "eligibleShares", [sale]);
      index = { share: Number(formatUnits(idxTokens, dec)) / Number(formatUnits(supply, dec)), eligible: elig > 0n, shares: Number(formatUnits(elig, 18)) };
    }
  } catch { /* pre-index sale */ }
  const idxShare = index?.share ?? 0;
  return {
    id: sale, source: "live", name, symbol,
    tagline: "On-chain launch", description: "Project metadata is not stored on-chain. Values below are read directly from the sale contract.",
    category: "—", hue: (parseInt(token.slice(2, 6), 16) % 360), status: STATUS[status] ?? "ended",
    featured: Boolean(index?.eligible), saleType: /^0x0+$/.test(merkleRoot) ? "public" : "private",
    quote: qa?.symbol ?? (quote === zeroAddress ? "HYPE" : "ERC20"), quoteDecimals: qd,
    price: n(price), raised: n(raised), softCap: n(softCap), hardCap: n(hardCap),
    minContribution: n(minC), maxContribution: n(maxC),
    start: Number(start) * 1000, end: Number(end) * 1000,
    liquidityBps: liqBps, lpLockDays: Math.round(Number(lpLock) / 86400), tgeBps, vestDays: Math.round(Number(vest) / 86400),
    totalSupply: total,
    allocation: [
      { label: "Sale", value: saleTokens / total },
      { label: "Liquidity reserve", value: (saleTokens * liqBps) / 10_000 / total },
      ...(idxShare > 0 ? [{ label: "Elysium Index", value: idxShare }] : []),
      { label: "Other (creator / treasury / community)", value: 1 - saleTokens / total - (saleTokens * liqBps) / 10_000 / total - idxShare },
    ],
    index,
    contributors: Number(contributors), links: [], team: [],
    tokenAddress: token, saleAddress: sale, creator,
  };
}

export function useLiveLaunches() {
  const client = usePublicClient({ chainId: LAUNCH_CHAIN.id });
  return useQuery({
    queryKey: ["live-launches", LAUNCH_FACTORY],
    enabled: Boolean(client && LAUNCH_FACTORY),
    refetchInterval: 20_000,
    queryFn: async () => {
      const c = client as PublicClient;
      const count = (await c.readContract({ address: LAUNCH_FACTORY!, abi: launchFactoryAbi, functionName: "launchCount" })) as bigint;
      if (count === 0n) return [] as Project[];
      const list = (await c.readContract({ address: LAUNCH_FACTORY!, abi: launchFactoryAbi, functionName: "getLaunches", args: [0n, count] })) as readonly { token: Address; sale: Address; creator: Address }[];
      return Promise.all(list.map((l) => readSale(c, l.sale, l.token, l.creator))).then((x) => x.reverse());
    },
  });
}
