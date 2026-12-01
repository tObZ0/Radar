"use client";

import { Download, Eye, EyeOff, Lock, Trash2, Upload } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { PageHeader } from "@/components/shell/page-header";
import { Panel, PanelBody, PanelHeader } from "@/components/ui/panel";
import { Badge, Notice } from "@/components/ui/states";
import { Button } from "@/components/ui/button";
import { CopyButton } from "@/components/ui/copy";
import { Dialog } from "@/components/ui/dialog";
import { Field, Select, Textarea } from "@/components/ui/field";
import { useToast } from "@/components/ui/toast";
import { useIdentity } from "@/hooks/use-identity";
import { lock, unlockWatchOnly } from "@/lib/vault/session";
import { forgetIdentityRecord, loadSettings, saveSettings, type Settings } from "@/lib/vault/settings";
import { decodeViewingKey, encodeViewingKey } from "@/lib/vault/viewing-key";
import { timeAgo } from "@/lib/format";
import type { Sealed } from "@/lib/vault/crypto";

function SessionPanel() {
  const { session, record } = useIdentity();
  const [settings, setSettings] = useState<Settings | null>(null);
  useEffect(() => setSettings(loadSettings()), []);
  const update = (patch: Partial<Settings>) => {
    const next = { ...loadSettings(), ...patch };
    saveSettings(next);
    setSettings(next);
  };
  return (
    <Panel>
      <PanelHeader eyebrow="Session" title="Key session" description="Keys exist only in this tab's memory. They are dropped when you lock, go idle, switch wallets or leave the page." />
      <PanelBody className="grid gap-5">
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-ink px-4 py-3.5">
          <div>
            <div className="text-sm">{session.status === "unlocked" ? (session.mode === "full" ? "Unlocked — full access" : "Unlocked — watch-only") : "Locked"}</div>
            <div className="mt-0.5 text-xs text-mist">
              {session.status === "unlocked" ? `since ${timeAgo(session.unlockedAt)} · ${session.fingerprint}` : session.reason === "idle" ? "Locked automatically after inactivity" : "No keys in memory"}
            </div>
          </div>
          {session.status === "unlocked" && (
            <Button size="sm" variant="secondary" onClick={() => lock("manual")}>
              <Lock className="size-3.5" /> Lock now
            </Button>
          )}
        </div>
        {settings && (
          <Field label="Auto-lock after inactivity" hint="Applies to this browser.">
            {(p) => (
              <Select {...p} value={settings.autoLockMinutes} onChange={(e) => update({ autoLockMinutes: Number(e.target.value) })}>
                {[5, 15, 30, 60].map((m) => (
                  <option key={m} value={m}>
                    {m} minutes
                  </option>
                ))}
                <option value={0}>Never (not recommended)</option>
              </Select>
            )}
          </Field>
        )}
        <div className="flex items-center justify-between text-sm">
          <span className="text-silver">Wallet determinism check</span>
          {record?.deterministic ? <Badge tone="ok" dot>verified on this device</Badge> : <Badge>pending first unlock</Badge>}
        </div>
      </PanelBody>
    </Panel>
  );
}

function WatchOnlyPanel() {
  const { session } = useIdentity();
  const toast = useToast();
  const [reveal, setReveal] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [importText, setImportText] = useState("");
  const [importError, setImportError] = useState<string>();
  const exported = session.status === "unlocked" ? encodeViewingKey(session.viewing) : "";

  return (
    <Panel>
      <PanelHeader
        eyebrow="Watch-only access"
        title="Viewing key"
        description="A viewing key finds your payments and decrypts your history, but cannot move funds. Use it on a second device or for an accountant. Anyone holding it can see every payment you receive."
      />
      <PanelBody className="grid gap-5">
        {session.status === "unlocked" ? (
          reveal ? (
            <div className="grid gap-3">
              <code className="break-all rounded-xl bg-ink p-4 font-mono text-xs leading-relaxed text-silver">{exported}</code>
              <div className="flex gap-2">
                <CopyButton value={exported} label="Copy viewing key" />
                <Button size="sm" variant="ghost" onClick={() => setReveal(false)}>
                  <EyeOff className="size-3.5" /> Hide
                </Button>
              </div>
            </div>
          ) : (
            <Button variant="outline" className="justify-self-start" onClick={() => setConfirm(true)}>
              <Eye className="size-4" /> Reveal viewing key
            </Button>
          )
        ) : (
          <div className="grid gap-3">
            <Field label="Unlock watch-only with a viewing key" error={importError}>
              {(p) => <Textarea {...p} value={importText} onChange={(e) => setImportText(e.target.value)} placeholder="shadeview1:…" className="font-mono text-xs" spellCheck={false} autoComplete="off" />}
            </Field>
            <Button
              className="justify-self-start"
              variant="secondary"
              disabled={!importText.trim()}
              onClick={async () => {
                try {
                  setImportError(undefined);
                  await unlockWatchOnly(decodeViewingKey(importText));
                  setImportText("");
                  toast({ title: "Watch-only session unlocked", tone: "ok" });
                } catch (e) {
                  setImportError(e instanceof Error ? e.message : String(e));
                }
              }}
            >
              <Eye className="size-4" /> Unlock watch-only
            </Button>
          </div>
        )}
      </PanelBody>
      <Dialog open={confirm} onClose={() => setConfirm(false)} title="Reveal viewing key?" description="Make sure no one can see your screen. This key exposes every payment you receive, forever — it cannot be rotated without moving to a new wallet.">
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={() => setConfirm(false)}>
            Cancel
          </Button>
          <Button
            onClick={() => {
              setReveal(true);
              setConfirm(false);
            }}
          >
            Reveal
          </Button>
        </div>
      </Dialog>
    </Panel>
  );
}

function DataPanel() {
  const { session, address } = useIdentity();
  const toast = useToast();
  const fileRef = useRef<HTMLInputElement>(null);
  const [wipe, setWipe] = useState(false);
  const [busy, setBusy] = useState(false);
  const unlocked = session.status === "unlocked" ? session : null;

  async function exportBackup() {
    if (!unlocked) return;
    const blobs = await unlocked.store.exportAll();
    const file = new Blob([JSON.stringify({ app: "shade", version: 1, fingerprint: unlocked.fingerprint, createdAt: new Date().toISOString(), blobs }, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(file);
    a.download = `shade-backup-${unlocked.fingerprint.replace(/·/g, "")}-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
    toast({ title: "Encrypted backup downloaded", description: `${Object.keys(blobs).length} collection(s)` });
  }

  async function importBackup(file: File) {
    if (!unlocked) return;
    try {
      const parsed = JSON.parse(await file.text()) as { app?: string; blobs?: Record<string, Sealed> };
      if (parsed.app !== "shade" || !parsed.blobs) throw new Error("Not a SHADE backup file");
      const n = await unlocked.store.importAll(parsed.blobs);
      toast({ title: "Backup restored", description: `${n} collection(s) imported`, tone: "ok" });
    } catch (e) {
      toast({ title: "Import failed", description: e instanceof Error ? e.message : String(e), tone: "bad" });
    }
  }

  return (
    <Panel>
      <PanelHeader eyebrow="Data" title="Backups and device data" description="History, invoices and requests are AES-256-GCM encrypted with a key derived from your viewing key, and stored only in this browser." />
      <PanelBody className="grid gap-3">
        {!unlocked && <Notice>Unlock to export, import or erase your encrypted data.</Notice>}
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" disabled={!unlocked} onClick={exportBackup}>
            <Download className="size-4" /> Export encrypted backup
          </Button>
          <Button variant="secondary" disabled={!unlocked} onClick={() => fileRef.current?.click()}>
            <Upload className="size-4" /> Import backup
          </Button>
          <input ref={fileRef} type="file" accept="application/json" className="hidden" onChange={(e) => e.target.files?.[0] && importBackup(e.target.files[0]).finally(() => (e.target.value = ""))} />
        </div>
        <div className="mt-4 border-t border-line pt-5">
          <Button variant="danger" disabled={!unlocked} onClick={() => setWipe(true)}>
            <Trash2 className="size-4" /> Forget this identity on this device
          </Button>
          <p className="mt-2 text-xs text-mist">Funds are not affected — they stay at their stealth addresses and can be found again by scanning.</p>
        </div>
      </PanelBody>
      <Dialog open={wipe} onClose={() => setWipe(false)} title="Erase local data?" description="Deletes encrypted history, invoices and requests for this identity from this browser and locks the session. Export a backup first if you want to keep them.">
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={() => setWipe(false)}>
            Cancel
          </Button>
          <Button
            variant="danger"
            loading={busy}
            onClick={async () => {
              if (!unlocked) return;
              setBusy(true);
              await unlocked.store.wipe();
              const owner = unlocked.owner ?? address;
              if (owner) forgetIdentityRecord(owner);
              lock("manual");
              setBusy(false);
              setWipe(false);
              toast({ title: "Local data erased" });
            }}
          >
            Erase
          </Button>
        </div>
      </Dialog>
    </Panel>
  );
}

export default function SecurityPage() {
  return (
    <>
      <PageHeader eyebrow="Account" title="Security" description="Control how long keys live in memory, export watch-only access and manage encrypted data on this device." />
      <div className="grid gap-5 lg:grid-cols-2">
        <div className="grid content-start gap-5">
          <SessionPanel />
          <DataPanel />
        </div>
        <div className="grid content-start gap-5">
          <WatchOnlyPanel />
          <Panel>
            <PanelHeader eyebrow="Model" title="What SHADE guarantees" />
            <PanelBody>
              <ul className="grid gap-3 text-sm leading-relaxed text-silver">
                <li>No server. The app talks only to the Elysium RPC configured for this deployment.</li>
                <li>Private keys are derived in memory and never written to storage, logs or the network.</li>
                <li>A strict Content-Security-Policy blocks third-party scripts and unexpected network destinations.</li>
                <li>Contracts are verified by bytecode before any feature that depends on them is enabled.</li>
                <li>Only sign the SHADE key message on a SHADE deployment you trust — that signature is your key.</li>
              </ul>
            </PanelBody>
          </Panel>
        </div>
      </div>
    </>
  );
}
