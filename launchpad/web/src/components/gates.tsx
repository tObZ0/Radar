"use client";
import Link from "next/link";
import { useState, type ReactNode } from "react";
import { config } from "@/lib/config";
import { useVault } from "@/lib/providers";
import { Button, Card, Empty, Field, Input, Notice } from "./ui";

export function RequireDeployment({ children }: { children: ReactNode }) {
  if (!config.deployment)
    return (
      <div className="relative overflow-hidden rounded-2xl border border-line bg-ink-850 px-6 py-16 text-center">
        <div aria-hidden className="pointer-events-none absolute left-1/2 top-0 h-48 w-[520px] -translate-x-1/2 rounded-full bg-violet-600/15 blur-[90px]" />
        <div className="relative">
          <svg viewBox="0 0 24 24" className="mx-auto h-8 w-8 animate-twinkle drop-shadow-[0_0_10px_rgba(164,150,255,0.6)]">
            <path d="M12 2c.8 6 1.9 7.2 8 8-6.1.8-7.2 2-8 8-.8-6-1.9-7.2-8-8 6.1-.8 7.2-2 8-8z" fill="#A496FF" transform="translate(0 2)" />
          </svg>
          <div className="mt-5 text-[18px] font-semibold text-fg">Opening with mainnet launch</div>
          <p className="mx-auto mt-2 max-w-md text-[14px] leading-relaxed text-fg-muted">
            This part of Nocturne goes live once the contracts are deployed on Elysium. Nothing here is simulated, so it stays closed until then.
          </p>
          <div className="mt-6 flex justify-center gap-3">
            <Link href="/docs" className="inline-flex h-10 items-center rounded-lg border border-line-strong bg-ink-750 px-4 text-sm font-medium text-fg hover:bg-ink-700">How it works</Link>
            <Link href="/" className="inline-flex h-10 items-center rounded-lg px-4 text-sm font-medium text-fg-muted hover:text-fg">Back home</Link>
          </div>
        </div>
      </div>
    );
  return <>{children}</>;
}

/** Secrets (notes, identity key, payout keys) are only available after the local vault is unlocked. */
export function RequireVault({ children, purpose }: { children: ReactNode; purpose: string }) {
  const v = useVault();
  const [pass, setPass] = useState("");
  const [pass2, setPass2] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  if (v.status === "unlocked") return <>{children}</>;
  if (v.status === "loading") return null;
  const creating = v.status === "none";
  return (
    <div className="mx-auto max-w-md">
      <Card>
        <div className="mb-5">
          <h3 className="text-[16px] font-semibold text-fg">{creating ? "Create your local vault" : "Unlock your vault"}</h3>
          <p className="mt-1.5 text-[13px] leading-relaxed text-fg-muted">
            {purpose} Secrets are encrypted on this device with your passphrase (PBKDF2 → AES-256-GCM) and are never sent anywhere.
          </p>
        </div>
        <form
          className="space-y-4"
          onSubmit={async (e) => {
            e.preventDefault();
            setErr(null);
            if (creating && pass !== pass2) return setErr("Passphrases do not match");
            setBusy(true);
            try {
              if (creating) await v.create(pass);
              else await v.unlock(pass);
            } catch (x) {
              setErr((x as Error).message);
            } finally {
              setBusy(false);
            }
          }}
        >
          <Field label="Passphrase" error={err}>
            <Input type="password" autoComplete={creating ? "new-password" : "current-password"} value={pass} onChange={(e) => setPass(e.target.value)} autoFocus />
          </Field>
          {creating && (
            <Field label="Confirm passphrase" hint="At least 10 characters. It cannot be recovered.">
              <Input type="password" autoComplete="new-password" value={pass2} onChange={(e) => setPass2(e.target.value)} />
            </Field>
          )}
          <Button type="submit" className="w-full" loading={busy}>
            {creating ? "Create vault" : "Unlock"}
          </Button>
        </form>
      </Card>
      {creating && (
        <div className="mt-4">
          <Notice tone="warn">Losing the passphrase or clearing browser storage without a backup loses every note in the vault. Export a backup from Privacy settings.</Notice>
        </div>
      )}
    </div>
  );
}
