"use client";
import * as DM from "@radix-ui/react-dropdown-menu";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Bell } from "lucide-react";
import { api } from "@/lib/client/api";
import { timeAgo } from "@/lib/utils";
import { useSession } from "./providers";
import { ChainBadge } from "./address";

interface Inbox {
  unread: number;
  items: { id: string; readAt: string | null; createdAt: string; alertEvent: { id: string; title: string; body: string; payload: { url?: string }; rule: { name: string; type: string; chainId: number } } }[];
}

export function NotificationCenter() {
  const { data: session } = useSession();
  const qc = useQueryClient();
  const { data, error } = useQuery({ queryKey: ["notifications"], queryFn: async () => (await api.get<Inbox>("/api/notifications")).data, enabled: !!session, refetchInterval: 30_000 });
  const read = useMutation({ mutationFn: () => api.post("/api/notifications", { all: true }), onSuccess: () => qc.invalidateQueries({ queryKey: ["notifications"] }) });
  return (
    <DM.Root>
      <DM.Trigger className="relative rounded-md p-2 text-muted hover:bg-surface-2 hover:text-fg" aria-label="Notifications" data-testid="notifications">
        <Bell className="size-4" />
        {!!data?.unread && <span className="absolute right-1 top-1 min-w-4 rounded-full bg-primary px-1 text-center text-[10px] font-bold leading-4 text-primary-fg">{data.unread > 99 ? "99+" : data.unread}</span>}
      </DM.Trigger>
      <DM.Portal>
        <DM.Content align="end" sideOffset={8} className="z-50 w-[min(24rem,calc(100vw-2rem))] rounded-md border border-border bg-surface shadow-xl">
          <div className="flex items-center justify-between border-b border-border px-3 py-2">
            <span className="text-sm font-semibold">Notifications</span>
            {!!data?.unread && (
              <button className="text-xs text-primary hover:underline" onClick={() => read.mutate()}>
                Mark all read
              </button>
            )}
          </div>
          <div className="max-h-96 overflow-y-auto">
            {!session && <p className="p-4 text-xs text-muted">Sign in with your wallet to receive alert notifications.</p>}
            {error && <p className="p-4 text-xs text-danger">{(error as Error).message}</p>}
            {session && data && !data.items.length && <p className="p-4 text-xs text-muted">No notifications yet. Create an alert rule to start monitoring.</p>}
            {data?.items.map((n) => (
              <div key={n.id} className={`border-b border-border px-3 py-2.5 last:border-0 ${n.readAt ? "" : "bg-primary-soft/40"}`}>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-medium">{n.alertEvent.title}</span>
                  <span className="shrink-0 text-[11px] text-muted">{timeAgo(n.createdAt)}</span>
                </div>
                <p className="mt-0.5 text-xs text-muted">{n.alertEvent.body}</p>
                <div className="mt-1 flex items-center gap-3 text-[11px] text-muted">
                  <ChainBadge chain={n.alertEvent.rule.chainId} />
                  <span>{n.alertEvent.rule.name}</span>
                  {n.alertEvent.payload?.url && (
                    <a href={n.alertEvent.payload.url} target="_blank" rel="noreferrer noopener" className="text-primary hover:underline">
                      Explorer
                    </a>
                  )}
                </div>
              </div>
            ))}
          </div>
          <DM.Item asChild>
            <Link href="/app/alerts?tab=history" className="block border-t border-border px-3 py-2 text-center text-xs text-primary hover:bg-surface-2">
              View alert history
            </Link>
          </DM.Item>
        </DM.Content>
      </DM.Portal>
    </DM.Root>
  );
}
