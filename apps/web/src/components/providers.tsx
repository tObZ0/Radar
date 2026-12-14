"use client";
import { QueryClient, QueryClientProvider, useQuery, useQueryClient } from "@tanstack/react-query";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { api, ApiError } from "@/lib/client";
import type { Me } from "@/lib/types";

interface Live { height: number | null; time: string | null; unread: number; connected: boolean; recentEtchings: { id: string; spacedName: string; symbol: string | null; block: number; mintable: boolean }[] }
const LiveCtx = createContext<Live>({ height: null, time: null, unread: 0, connected: false, recentEtchings: [] });
export const useLive = () => useContext(LiveCtx);

function LiveProvider({ children }: { children: ReactNode }) {
  const qc = useQueryClient();
  const [live, setLive] = useState<Live>({ height: null, time: null, unread: 0, connected: false, recentEtchings: [] });
  useEffect(() => {
    const es = new EventSource("/api/stream");
    let first = true;
    es.onopen = () => setLive((l) => ({ ...l, connected: true }));
    es.onerror = () => setLive((l) => ({ ...l, connected: false }));
    es.addEventListener("tip", (e) => {
      const d = JSON.parse((e as MessageEvent).data) as { height: number; time: string | null; etchings: Live["recentEtchings"] };
      setLive((l) => ({ ...l, height: d.height, time: d.time, connected: true, recentEtchings: [...d.etchings, ...l.recentEtchings].slice(0, 50) }));
      // A new block changes every derived figure: refetch what is on screen.
      if (!first) void qc.invalidateQueries({ predicate: (q) => q.queryKey[0] !== "me" && q.queryKey[0] !== "analyst" });
      first = false;
    });
    es.addEventListener("notifications", (e) => {
      const d = JSON.parse((e as MessageEvent).data) as { unread: number };
      setLive((l) => ({ ...l, unread: d.unread }));
      void qc.invalidateQueries({ queryKey: ["notifications"] });
    });
    return () => es.close();
  }, [qc]);
  return <LiveCtx.Provider value={live}>{children}</LiveCtx.Provider>;
}

export function Providers({ children }: { children: ReactNode }) {
  const [qc] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 15_000,
            refetchOnWindowFocus: false,
            retry: (n, e) => !(e instanceof ApiError && e.status >= 400 && e.status < 500) && n < 2,
          },
        },
      }),
  );
  return (
    <QueryClientProvider client={qc}>
      <LiveProvider>{children}</LiveProvider>
    </QueryClientProvider>
  );
}

export function useMe() {
  return useQuery({ queryKey: ["me"], queryFn: () => api<Me>("/api/me"), staleTime: 60_000 });
}
