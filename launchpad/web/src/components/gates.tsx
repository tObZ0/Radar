"use client";
import { useState, type ReactNode } from "react";
import { config } from "@/lib/config";
import { useVault } from "@/lib/providers";
import { Button, Card, Empty, Field, Input, Notice } from "./ui";

export function RequireDeployment({ children }: { children: ReactNode }) {
  if (!config.deployment)
    return (
      <Empty title="Protocol not deployed on this network">
        This build has no contract addresses configured. Nothing here is simulated: deploy the contracts (see Docs → Deployment) and set NEXT_PUBLIC_DEPLOYMENT.
      </Empty>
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
