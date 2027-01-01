"use client";
import { Radio } from "lucide-react";
import { SignatureForm, useSignatureForm } from "@/components/lab/signature-form";
import { ToolHeader } from "@/components/lab/controls";
import { Button } from "@/components/ui/button";
import { Facts, Notice, Panel } from "@/components/ui/panel";
import { ALGORITHMS } from "@/lib/pqc/algorithms";
import { useOperation } from "@/lib/use-operation";
import { formatBytes, formatMs } from "@/lib/utils";
import { xlayerTestnet } from "@/lib/xlayer/chains";
import { readClient, verifyReadOnly, type ReadOnlyResult } from "@/lib/xlayer/precompile";

export function ReadOnlyVerify() {
  const op = useOperation<ReadOnlyResult>();
  const form = useSignatureForm(op.reset);
  const verify = () =>
    op.start("Verify on testnet (read-only)", form.fields.algorithm, async () => {
      const { algorithm, triple } = form.read();
      const value = await verifyReadOnly(readClient(xlayerTestnet), xlayerTestnet, algorithm, triple);
      return { value, note: `${value.valid ? "Accepted" : "Rejected"} at block ${value.blockNumber}` };
    });
  const r = op.result;
  return (
    <>
      <ToolHeader title="Read-only verification">
        Ask an X Layer Testnet node to check a signature with the network’s built-in verifier. It is free and needs no wallet. No transaction is created, and nothing is stored on the blockchain.
      </ToolHeader>
      <div className="space-y-5">
        <SignatureForm form={form} disabled={op.busy} />
        <div className="space-y-2">
          <Button busy={op.busy} onClick={verify}>{!op.busy && <Radio aria-hidden="true" />}{op.busy ? "Asking the network…" : "Verify on X Layer Testnet"}</Button>
          <p className="max-w-[62ch] text-[13px] leading-5 text-muted">This sends the public key, the signature and the signed bytes to the RPC endpoint. With “Raw message” selected, that includes the message itself.</p>
        </div>
        {op.error && <Notice tone="error" live title="Verification error">{op.error}</Notice>}
        {r && (
          <Panel className="space-y-4">
            <Notice tone={r.valid ? "valid" : "invalid"} live title={r.valid ? "Accepted by X Layer Testnet" : "Rejected by X Layer Testnet"}>
              {r.valid ? "The network’s verifier says the signature is valid." : "The network’s verifier says the signature does not match this message and public key."} This was a read-only call, so there is no transaction hash.
            </Notice>
            <Facts
              rows={[
                ["Raw result", r.raw],
                ["At block", r.blockNumber.toString()],
                ["Precompile", ALGORITHMS[form.fields.algorithm].precompile],
                ["Input layout", ALGORITHMS[form.fields.algorithm].precompileLayout],
                ["Input size", formatBytes(r.inputBytes)],
                ["Round trip", formatMs(r.ms)],
              ]}
            />
          </Panel>
        )}
      </div>
    </>
  );
}
