"use client";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useConnectModal } from "@rainbow-me/rainbowkit";
import { Star } from "lucide-react";
import { getChain } from "@radar/chains";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/client/api";
import { useSession } from "./providers";

export interface WatchlistDto {
  id: string;
  name: string;
  position: number;
  items: { id: string; kind: "TOKEN" | "WALLET" | "POOL" | "DEPLOYER"; chainId: number; address: string; label: string | null; note: string | null; position: number; createdAt: string }[];
}

export function useWatchlists(enabled = true) {
  const { data: session } = useSession();
  return useQuery({ queryKey: ["watchlists"], queryFn: async () => (await api.get<WatchlistDto[]>("/api/watchlists")).data, enabled: enabled && !!session });
}

/** Toggle an address in the user's first watchlist. Prompts wallet sign-in if needed. */
export function WatchButton({ kind, chain, address, label }: { kind: WatchlistDto["items"][number]["kind"]; chain: string; address: string; label?: string | null }) {
  const { data: session } = useSession();
  const { openConnectModal } = useConnectModal();
  const qc = useQueryClient();
  const { data: lists } = useWatchlists();
  const chainId = getChain(chain)?.id;
  const existing = lists?.flatMap((l) => l.items).find((i) => i.kind === kind && i.chainId === chainId && i.address === address.toLowerCase());
  const m = useMutation({
    mutationFn: async () => {
      if (existing) return api.del(`/api/watchlists/items/${existing.id}`);
      const list = lists?.[0];
      if (!list) throw new Error("No watchlist");
      return api.post(`/api/watchlists/${list.id}/items`, { kind, chain, address, label: label ?? undefined });
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["watchlists"] }),
  });
  if (!session)
    return (
      <Button size="sm" variant="secondary" onClick={() => openConnectModal?.()} title="Sign in to use watchlists">
        <Star /> Watch
      </Button>
    );
  return (
    <Button size="sm" variant={existing ? "primary" : "secondary"} onClick={() => m.mutate()} disabled={m.isPending || !lists} aria-pressed={!!existing} data-testid="watch-toggle">
      <Star className={existing ? "fill-current" : ""} /> {existing ? "Watching" : "Watch"}
    </Button>
  );
}
