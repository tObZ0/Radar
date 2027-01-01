"use client";
import { ShieldCheck } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/panel";
import { pqc } from "@/lib/pqc/client";
import { useOperation } from "@/lib/use-operation";
import { formatMs } from "@/lib/utils";
import { ToolHeader } from "./controls";
import { SignatureForm, useSignatureForm } from "./signature-form";

export function VerifyTool() {
  const op = useOperation<{ valid: boolean; ms: number }>();
  const form = useSignatureForm(op.reset);
  const verify = () =>
    op.start("Verify signature", form.fields.algorithm, async () => {
      const { algorithm, triple } = form.read();
      const { result: valid, ms } = await pqc.verify(algorithm, triple.publicKey, triple.payload, triple.signature);
      return { value: { valid, ms }, note: valid ? "Valid signature" : "Invalid signature" };
    });
  return (
    <>
      <ToolHeader title="Verify a signature">
        Check that a signature matches a message and a public key. Change a single character of the message and the check fails.
      </ToolHeader>
      <div className="space-y-5">
        <SignatureForm form={form} disabled={op.busy} />
        <Button busy={op.busy} onClick={verify}>{!op.busy && <ShieldCheck aria-hidden="true" />}{op.busy ? "Verifying…" : "Verify signature"}</Button>
        {op.error && <Notice tone="error" live title="Verification error">{op.error} No verdict was reached.</Notice>}
        {op.result?.valid === true && (
          <Notice tone="valid" live title="Valid signature">
            The holder of this key’s private half signed exactly this message. Checked in your browser in {formatMs(op.result.ms)}, not on a blockchain. <Link className="text-ice underline underline-offset-4" href="/xlayer/verify">Check it on X Layer Testnet</Link>
          </Notice>
        )}
        {op.result?.valid === false && (
          <Notice tone="invalid" live title="Invalid signature">
            The signature does not match this message and public key. The message may have been changed, the key may be someone else’s, or “Bytes to sign” may differ from what the signer chose.
          </Notice>
        )}
      </div>
    </>
  );
}
