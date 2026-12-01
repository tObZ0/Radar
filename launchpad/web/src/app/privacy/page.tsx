"use client";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { PageHeader, Card, CardHeader, Button, Field, Input, Notice, KV, Mono, Badge } from "@/components/ui";
import { RequireVault } from "@/components/gates";
import { useVault } from "@/lib/providers";
import { identityAccount, newIdentityKey } from "@/lib/identity";
import { config } from "@/lib/config";
import { relayer } from "@/lib/relayer";
import { destroyVault, exportVaultCiphertext, importVaultCiphertext, vaultExists } from "@/lib/vault";

export default function PrivacyPage() {
  return (
    <>
      <PageHeader eyebrow="Privacy settings" title="Keys, vault & infrastructure" description="Control what lives on this device and which infrastructure sees your requests." />
      <div className="grid gap-6 lg:grid-cols-2">
        <VaultCard />
        <InfraCard />
      </div>
      <div className="mt-6">
        <RequireVault purpose="Unlock to manage your launch identity and preferences.">
          <div className="grid gap-6 lg:grid-cols-2">
            <IdentityCard />
            <PrefsCard />
          </div>
        </RequireVault>
      </div>
    </>
  );
}

function VaultCard() {
  const v = useVault();
  const [msg, setMsg] = useState<string | null>(null);
  return (
    <Card>
      <CardHeader title="Local vault" subtitle="Encrypted with PBKDF2-SHA256 (600k) → AES-256-GCM. Auto-locks after 20 minutes idle." action={<Badge tone={v.status === "unlocked" ? "ok" : "neutral"}>{v.status}</Badge>} />
      <div className="flex flex-wrap gap-2">
        {v.status === "unlocked" && <Button size="sm" variant="secondary" onClick={v.lock}>Lock now</Button>}
        <Button
          size="sm"
          variant="secondary"
          disabled={!vaultExists()}
          onClick={() => {
            const ct = exportVaultCiphertext();
            if (!ct) return;
            const a = document.createElement("a");
            a.href = URL.createObjectURL(new Blob([ct], { type: "application/json" }));
            a.download = "vault-backup.encrypted.json";
            a.click();
          }}
        >
          Export encrypted backup
        </Button>
        <label className="inline-flex h-8 cursor-pointer items-center rounded-lg border border-line-strong bg-ink-750 px-3 text-[13px] font-medium text-fg hover:bg-ink-700">
          Import backup
          <input
            type="file"
            accept="application/json"
            className="hidden"
            onChange={async (e) => {
              const f = e.target.files?.[0];
              if (!f) return;
              if (vaultExists() && !confirm("Replace the vault on this device with the backup?")) return;
              try {
                importVaultCiphertext(await f.text());
                v.lock();
                v.refresh();
                setMsg("Backup imported. Unlock it with its passphrase.");
              } catch (x) {
                setMsg((x as Error).message);
              }
            }}
          />
        </label>
        <Button
          size="sm"
          variant="danger"
          disabled={!vaultExists()}
          onClick={() => {
            if (!confirm("Erase the vault from this browser? Notes not backed up elsewhere are lost permanently.")) return;
            destroyVault();
            v.lock();
            v.refresh();
          }}
        >
          Erase from this device
        </Button>
      </div>
      {msg && <div className="mt-3 text-[12.5px] text-fg-muted">{msg}</div>}
    </Card>
  );
}

function InfraCard() {
  const v = useVault();
  const url = v.data?.prefs.relayerUrl || config.relayerUrl;
  const info = useQuery({ queryKey: ["relayer-info-settings", url], enabled: !!url, retry: 0, queryFn: () => relayer.info(url) });
  return (
    <Card>
      <CardHeader title="Infrastructure" subtitle="Each of these can see some metadata. Choose them deliberately." />
      <KV
        rows={[
          ["RPC endpoint", <Mono key="r">{config.rpcUrl}</Mono>],
          ["Relayer", url ? <Mono key="u">{url}</Mono> : "not configured"],
          ["Relayer address", info.data ? <Mono key="a">{info.data.relayer.slice(0, 10)}…</Mono> : info.isError ? <span className="text-bad">unreachable</span> : "…"],
          ["Relayer chain check", info.data ? (info.data.chainIdMatches ? <Badge key="c" tone="ok">chain {info.data.chainId}</Badge> : <Badge key="c" tone="bad">mismatch</Badge>) : "—"],
          ["Proving artifacts", "Served from this app (/zk), never a third-party CDN"],
        ]}
      />
      <div className="mt-4">
        <Notice tone="violet">
          Your RPC provider sees your IP and every read this app makes. The app downloads whole pools instead of asking about your note, but for the strongest
          setup run your own Elysium node, or connect over Tor or a VPN that you don&apos;t also use for your funding wallet.
        </Notice>
      </div>
    </Card>
  );
}

function IdentityCard() {
  const v = useVault();
  const id = identityAccount(v.data);
  const [reveal, setReveal] = useState(false);
  return (
    <Card>
      <CardHeader title="Launch identity" subtitle="A signing-only key. It never sends transactions and never needs gas." />
      {id ? (
        <div className="space-y-4">
          <KV rows={[["Address", <Mono key="a" className="text-violet-300">{id.address}</Mono>]]} />
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="ghost" onClick={() => setReveal(!reveal)}>{reveal ? "Hide key" : "Reveal key"}</Button>
            <Button
              size="sm"
              variant="secondary"
              onClick={() => {
                if (!confirm("Rotate identity? New launches will not be linked to your previous ones. The old key is kept in your export only if you saved it first.")) return;
                v.update((d) => ({ ...d, identityKey: newIdentityKey() }));
              }}
            >
              Rotate identity
            </Button>
          </div>
          {reveal && <div className="break-all rounded-md border border-warn/30 bg-ink-950 p-2 font-mono text-[11.5px] text-warn">{v.data?.identityKey}</div>}
          <Notice>Keeping one identity builds a pseudonymous reputation across launches. Rotating it makes launches unlinkable to each other. Bond actions on old launches still need the old key.</Notice>
        </div>
      ) : (
        <Button onClick={() => v.update((d) => ({ ...d, identityKey: newIdentityKey() }))}>Create identity</Button>
      )}
    </Card>
  );
}

function PrefsCard() {
  const v = useVault();
  const [age, setAge] = useState(String(v.data?.prefs.minDepositAgeHours ?? 24));
  const [rurl, setRurl] = useState(v.data?.prefs.relayerUrl ?? "");
  const [saved, setSaved] = useState(false);
  return (
    <Card>
      <CardHeader title="Preferences" />
      <form
        className="space-y-5"
        onSubmit={async (e) => {
          e.preventDefault();
          await v.update((d) => ({ ...d, prefs: { ...d.prefs, minDepositAgeHours: Math.max(0, Number(age) || 0), relayerUrl: rurl.trim() || undefined } }));
          setSaved(true);
          setTimeout(() => setSaved(false), 1500);
        }}
      >
        <Field label="Minimum note age before launching" hint="The app warns if a note is younger than this. Longer waits make timing correlation harder.">
          <Input inputMode="numeric" value={age} onChange={(e) => setAge(e.target.value.replace(/[^0-9]/g, ""))} suffix="hours" />
        </Field>
        <Field label="Relayer override" hint={`Leave empty to use ${config.relayerUrl || "the build default"}. Any relayer works, because proofs are bound to the relayer you pick.`}>
          <Input value={rurl} onChange={(e) => setRurl(e.target.value)} placeholder="https://relayer.example" />
        </Field>
        <Button type="submit" size="sm">{saved ? "Saved" : "Save preferences"}</Button>
      </form>
    </Card>
  );
}
