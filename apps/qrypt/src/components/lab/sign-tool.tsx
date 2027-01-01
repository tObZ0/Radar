"use client";
import { ArrowRight, Download, PenLine } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { CopyButton } from "@/components/ui/copy-button";
import { Segmented, TextArea } from "@/components/ui/form";
import { Facts, Notice, Panel } from "@/components/ui/panel";
import { ALGORITHMS, type AlgorithmId } from "@/lib/pqc/algorithms";
import { pqc } from "@/lib/pqc/client";
import { encodeBytes, equalBytes, toHex, type ByteEncoding } from "@/lib/pqc/encoding";
import { QryptError } from "@/lib/pqc/errors";
import { readPrivateKey, signatureFile } from "@/lib/pqc/files";
import { preparePayload, type MessageInput } from "@/lib/pqc/payload";
import { useSession, type SignedMessage } from "@/lib/session";
import { useOperation } from "@/lib/use-operation";
import { downloadJson, formatBytes, formatMs, shorten } from "@/lib/utils";
import { AlgorithmPicker, FileButton, MessageFields, ToolHeader } from "./controls";

export function SignTool() {
  const { keys, setKeys, setSigned } = useSession();
  const [algorithm, setAlgorithm] = useState<AlgorithmId>(() => (!keys["ML-DSA-65"] && keys["SLH-DSA-SHA2-128s"] ? "SLH-DSA-SHA2-128s" : "ML-DSA-65"));
  const [input, setInput] = useState<MessageInput>({ text: "", encoding: "utf8", mode: "sha256" });
  const [importing, setImporting] = useState(false);
  const [importText, setImportText] = useState("");
  const [encoding, setEncoding] = useState<ByteEncoding>("hex");
  const signing = useOperation<{ signed: SignedMessage; ms: number }>();
  const importer = useOperation<true>();
  const pair = keys[algorithm];
  const showImport = importing || !pair;
  const busy = signing.busy || importer.busy;

  const importKey = () =>
    importer.start("Import key", algorithm, async () => {
      const { secretKey, declaredPublicKey } = readPrivateKey(importText, algorithm);
      const { result: publicKey } = await pqc.publicKeyOf(algorithm, secretKey);
      if (declaredPublicKey && !equalBytes(declaredPublicKey, publicKey)) {
        throw new QryptError("KEY_MISMATCH", "The public key in this file does not belong to its private key. The file may have been altered.");
      }
      setKeys(algorithm, { publicKey, secretKey });
      setImportText("");
      setImporting(false);
      signing.reset();
      return { value: true as const, note: "Private key checked and loaded" };
    });

  const sign = () =>
    signing.start("Sign message", algorithm, async () => {
      if (!pair) throw new QryptError("NO_KEY", "Generate or import a private key first.");
      const prepared = preparePayload(algorithm, input);
      const { result: signature, ms } = await pqc.sign(algorithm, pair.secretKey, prepared.payload);
      const signed = { algorithm, input, prepared, publicKey: pair.publicKey, signature };
      setSigned(signed);
      return { value: { signed, ms }, note: `${formatBytes(signature.length)} in ${formatMs(ms)}` };
    });

  const done = signing.result;
  return (
    <>
      <ToolHeader title="Sign a message">
        Use your private key to produce a signature that proves the message came from the key’s owner and has not been changed. Signing happens in your browser; the key never leaves it.
      </ToolHeader>
      <div className="space-y-5">
        <Panel><AlgorithmPicker value={algorithm} disabled={busy} onChange={(a) => { setAlgorithm(a); setImporting(false); setImportText(""); signing.reset(); importer.reset(); }} /></Panel>

        <Panel className="space-y-4">
          <h2 className="font-semibold">Private key</h2>
          {pair && (
            <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
              <p className="text-muted">Using the key in this tab. Public key <span className="font-mono text-[13px] text-fg">{shorten(toHex(pair.publicKey))}</span></p>
              <Button variant="ghost" size="sm" disabled={busy} onClick={() => { setImporting(!importing); setImportText(""); importer.reset(); }}>{importing ? "Cancel import" : "Import a different key"}</Button>
            </div>
          )}
          {showImport && (
            <div className="space-y-3">
              {!pair && <p className="text-sm text-muted">There is no {algorithm} key in this tab. <Link href="/lab/keys" className="text-ice underline underline-offset-4">Generate one</Link>, or import one below.</p>}
              <TextArea
                label="Import a private key"
                rows={3}
                mono
                value={importText}
                disabled={importer.busy}
                onChange={(v) => { setImportText(v); importer.reset(); }}
                hint={`A QRYPT private key file, or ${formatBytes(ALGORITHMS[algorithm].secretKeyBytes)} as hex or Base64`}
                error={importer.error}
                action={<FileButton label="Open key file" onText={(t) => { setImportText(t); importer.reset(); }} />}
              />
              <Button variant="secondary" busy={importer.busy} disabled={!importText.trim()} onClick={importKey}>{importer.busy ? "Checking key…" : "Check and use this key"}</Button>
            </div>
          )}
        </Panel>

        <Panel className="space-y-5">
          <MessageFields algorithm={algorithm} value={input} disabled={signing.busy} onChange={(v) => { setInput(v); signing.reset(); }} />
          <div className="flex flex-wrap items-center gap-3">
            <Button busy={signing.busy} disabled={!pair} onClick={sign}>
              {!signing.busy && <PenLine aria-hidden="true" />}
              {signing.busy ? "Signing…" : "Sign message"}
            </Button>
            {signing.busy && algorithm === "SLH-DSA-SHA2-128s" && <span className="text-sm text-muted">SLH-DSA signing takes a few seconds.</span>}
            {!pair && <span className="text-sm text-muted">A private key is needed first.</span>}
          </div>
          {signing.error && <Notice tone="error" live title="Not signed">{signing.error}</Notice>}
        </Panel>

        {done && (
          <Panel className="space-y-5">
            <Notice tone="valid" live title={`Signed in ${formatMs(done.ms)}`}>Share the message, the signature and your public key. All three are needed to verify it.</Notice>
            <div className="flex flex-wrap items-end justify-between gap-4">
              <Segmented legend="Show signature as" value={encoding} onChange={setEncoding} options={[{ value: "hex", label: "Hex" }, { value: "base64", label: "Base64" }]} />
              <div className="flex flex-wrap gap-2">
                <CopyButton value={encodeBytes(done.signed.signature, encoding)} label="Copy signature" />
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() =>
                    downloadJson(`qrypt-${algorithm.toLowerCase()}-signature.json`, signatureFile({ algorithm, payloadMode: done.signed.input.mode, digest: done.signed.prepared.digest, publicKey: done.signed.publicKey, signature: done.signed.signature }))
                  }
                >
                  <Download aria-hidden="true" />Download
                </Button>
              </div>
            </div>
            <pre tabIndex={0} aria-label="Signature" className="max-h-44 overflow-y-auto rounded-lg border border-border bg-bg p-3.5 font-mono text-[13px] leading-6 break-all whitespace-pre-wrap text-muted">
              {encodeBytes(done.signed.signature, encoding)}
            </pre>
            <Facts
              rows={[
                ["Signature size", formatBytes(done.signed.signature.length)],
                ["Message SHA-256", toHex(done.signed.prepared.digest)],
                ["Bytes signed", done.signed.input.mode === "sha256" ? "The SHA-256 digest above" : `The raw message, ${formatBytes(done.signed.prepared.payload.length)}`],
              ]}
            />
            <div className="flex flex-wrap gap-3">
              <Button asChild><Link href="/lab/verify">Verify it<ArrowRight aria-hidden="true" /></Link></Button>
              <Button asChild variant="secondary"><Link href="/xlayer/verify">Check it on X Layer Testnet</Link></Button>
            </div>
          </Panel>
        )}
      </div>
    </>
  );
}
