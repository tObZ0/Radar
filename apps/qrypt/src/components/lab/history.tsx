"use client";
import { CircleCheck, CircleX, Trash2 } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/dialog";
import { Panel } from "@/components/ui/panel";
import { useSession } from "@/lib/session";
import { ToolHeader } from "./controls";

export function HistoryView() {
  const { history, clearHistory } = useSession();
  const [ask, setAsk] = useState(false);
  return (
    <>
      <ToolHeader title="Activity history">
        What you have done since opening this tab. The list exists only in memory: it is not saved or sent anywhere, and it disappears when you reload. Keys, messages and signatures are never recorded in it.
      </ToolHeader>
      {history.length === 0 ? (
        <Panel><p className="text-sm text-muted">Nothing yet. Generate a key pair or verify a signature, and it will be listed here.</p></Panel>
      ) : (
        <Panel>
          <div className="mb-2 flex items-center justify-between gap-3">
            <p className="text-sm text-muted">{history.length} {history.length === 1 ? "operation" : "operations"}</p>
            <Button variant="ghost" size="sm" onClick={() => setAsk(true)}><Trash2 aria-hidden="true" />Clear history</Button>
          </div>
          <ol className="divide-y divide-border">
            {history.map((h) => (
              <li key={h.id} className="flex gap-3 py-3.5 text-sm">
                {h.ok ? <CircleCheck className="mt-0.5 size-5 shrink-0 text-ice" aria-label="Succeeded" role="img" /> : <CircleX className="mt-0.5 size-5 shrink-0 text-danger" aria-label="Failed" role="img" />}
                <div className="min-w-0 flex-1">
                  <p className="font-medium">{h.operation}{h.algorithm && <span className="ml-2 font-normal text-muted">{h.algorithm}</span>}</p>
                  <p className="mt-0.5 break-words text-muted">{h.note}</p>
                </div>
                <time dateTime={h.at.toISOString()} className="shrink-0 font-mono text-[13px] text-muted">{h.at.toLocaleTimeString()}</time>
              </li>
            ))}
          </ol>
        </Panel>
      )}
      <ConfirmDialog open={ask} onOpenChange={setAsk} title="Clear the history?" confirmLabel="Clear" onConfirm={clearHistory}>
        <p>The list will be emptied. Your keys are not affected.</p>
      </ConfirmDialog>
    </>
  );
}
