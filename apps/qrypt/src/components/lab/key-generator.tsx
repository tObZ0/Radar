"use client";
import { ArrowRight, Download, Eye, EyeOff, KeyRound, Trash2 } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { CopyButton } from "@/components/ui/copy-button";
import { ConfirmDialog } from "@/components/ui/dialog";
import { Segmented } from "@/components/ui/form";
import { Notice, Panel } from "@/components/ui/panel";
import { Term } from "@/components/ui/term";
import { ALGORITHMS, type AlgorithmId } from "@/lib/pqc/algorithms";
import { pqc } from "@/lib/pqc/client";
import { encodeBytes, type ByteEncoding } from "@/lib/pqc/encoding";
import { privateKeyFile, publicKeyFile } from "@/lib/pqc/files";
import { useSession } from "@/lib/session";
import { useOperation } from "@/lib/use-operation";
import { downloadJson, formatBytes, formatMs } from "@/lib/utils";
import { AlgorithmPicker, ToolHeader } from "./controls";

type Ask = "replace" | "reveal" | "download" | "wipe" | null;

export function KeyGenerator() {
  const { keys, setKeys, wipe } = useSession();
  const [algorithm, setAlgorithm] = useState<AlgorithmId>("ML-DSA-65");
  const [encoding, setEncoding] = useState<ByteEncoding>("hex");
  const [revealed, setRevealed] = useState(false);
  const [ask, setAsk] = useState<Ask>(null);
  const op = useOperation<number>();
  const pair = keys[algorithm];
  const info = ALGORITHMS[algorithm];
  const fileStem = `qrypt-${algorithm.toLowerCase()}`;

  const generate = () => {
    setRevealed(false);
    void op.start("Generate keys", algorithm, async () => {
      const { result, ms } = await pqc.generate(algorithm);
      setKeys(algorithm, result);
      return { value: ms, note: `New key pair in ${formatMs(ms)}` };
    });
  };
  const text = (b: Uint8Array) => encodeBytes(b, encoding);

  return (
    <>
      <ToolHeader title="Generate keys">
        Create a matching pair: a private key that signs, and a public key that anyone can use to check your signatures. Keys are made in your browser from its secure random generator.
      </ToolHeader>
      <div className="space-y-5">
        <Panel className="space-y-5">
          <AlgorithmPicker value={algorithm} disabled={op.busy} onChange={(a) => { setAlgorithm(a); setRevealed(false); op.reset(); }} />
          <p className="max-w-[62ch] text-sm leading-6 text-muted">{info.summary}</p>
          <div className="flex flex-wrap items-center gap-3">
            <Button busy={op.busy} onClick={() => (pair ? setAsk("replace") : generate())}>
              {!op.busy && <KeyRound aria-hidden="true" />}
              {op.busy ? "Generating…" : pair ? "Generate a new pair" : "Generate key pair"}
            </Button>
            {op.result !== null && <span role="status" className="text-sm text-muted">Key pair ready in {formatMs(op.result)}.</span>}
          </div>
          {op.error && <Notice tone="error" live>{op.error}</Notice>}
        </Panel>

        {!pair ? (
          <Panel><p className="text-sm text-muted">No {algorithm} keys yet. They will appear here once generated, and stay in this tab’s memory only.</p></Panel>
        ) : (
          <>
            <Segmented legend="Show keys as" value={encoding} onChange={setEncoding} options={[{ value: "hex", label: "Hex" }, { value: "base64", label: "Base64" }]} />
            <Panel>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="font-semibold">Public key <span className="ml-1 font-normal text-muted">{formatBytes(info.publicKeyBytes)}</span></h2>
                <div className="flex flex-wrap gap-2">
                  <CopyButton value={text(pair.publicKey)} label="Copy public key" />
                  <Button variant="secondary" size="sm" onClick={() => downloadJson(`${fileStem}-public.json`, publicKeyFile(algorithm, pair.publicKey))}>
                    <Download aria-hidden="true" />Download
                  </Button>
                </div>
              </div>
              <p className="mt-1 text-sm text-muted">Safe to share with anyone.</p>
              <KeyText label="Public key" value={text(pair.publicKey)} />
            </Panel>
            <Panel className="border-warn/35">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="font-semibold">Private key <span className="ml-1 font-normal text-muted">{formatBytes(info.secretKeyBytes)}</span></h2>
                <div className="flex flex-wrap gap-2">
                  {revealed && <CopyButton value={text(pair.secretKey)} label="Copy private key" />}
                  <Button variant="secondary" size="sm" onClick={() => (revealed ? setRevealed(false) : setAsk("reveal"))}>
                    {revealed ? <EyeOff aria-hidden="true" /> : <Eye aria-hidden="true" />}
                    {revealed ? "Hide" : "Reveal"}
                  </Button>
                  <Button variant="secondary" size="sm" onClick={() => setAsk("download")}>
                    <Download aria-hidden="true" />Download private key
                  </Button>
                </div>
              </div>
              <p className="mt-1 text-sm text-warn">Keep this secret. Anyone who has it can sign as you, and it cannot be revoked.</p>
              {revealed ? <KeyText label="Private key" value={text(pair.secretKey)} /> : <p className="mt-4 rounded-lg border border-border bg-bg px-3.5 py-3 text-sm text-muted">Hidden</p>}
            </Panel>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <Button asChild><Link href="/lab/sign">Sign a message<ArrowRight aria-hidden="true" /></Link></Button>
              <Button variant="ghost" onClick={() => setAsk("wipe")}><Trash2 aria-hidden="true" />Erase all keys from this tab</Button>
            </div>
          </>
        )}
        <p className="max-w-[62ch] text-[13px] leading-6 text-muted">
          These are <Term hint="A key pair made only for post-quantum signatures. It has no address, holds no funds and is unrelated to MetaMask, OKX Wallet or any other wallet.">signature keys, not a wallet</Term>. They hold no funds and do not protect an existing wallet.
        </p>
      </div>

      <ConfirmDialog open={ask === "replace"} onOpenChange={(o) => !o && setAsk(null)} title="Replace this key pair?" confirmLabel="Replace" onConfirm={generate}>
        <p>The current {algorithm} private key will be erased from this tab. If you have not downloaded it, it cannot be recovered.</p>
      </ConfirmDialog>
      <ConfirmDialog open={ask === "wipe"} onOpenChange={(o) => !o && setAsk(null)} title="Erase all keys?" confirmLabel="Erase" onConfirm={() => { wipe(); setRevealed(false); op.reset(); }}>
        <p>Every key pair and the last signature will be erased from this tab. Keys you have not downloaded cannot be recovered.</p>
      </ConfirmDialog>
      <ConfirmDialog open={ask === "reveal"} onOpenChange={(o) => !o && setAsk(null)} title="Show the private key?" confirmLabel="Show private key" onConfirm={() => setRevealed(true)}>
        <p>Anyone who can see your screen, or a recording of it, could copy the key. Browser extensions can read it too.</p>
      </ConfirmDialog>
      <ConfirmDialog
        open={ask === "download"}
        onOpenChange={(o) => !o && setAsk(null)}
        title="Download the private key?"
        confirmLabel="Download unencrypted file"
        onConfirm={() => downloadJson(`${fileStem}-PRIVATE.json`, privateKeyFile(algorithm, pair!.publicKey, pair!.secretKey))}
      >
        <p>The file is <strong className="text-fg">not encrypted</strong>. Anyone who opens it can sign as you. Move it somewhere safe, and keep it out of shared folders, chats and Git repositories.</p>
      </ConfirmDialog>
    </>
  );
}

function KeyText({ label, value }: { label: string; value: string }) {
  return (
    <pre tabIndex={0} aria-label={label} className="mt-4 max-h-44 overflow-y-auto rounded-lg border border-border bg-bg p-3.5 font-mono text-[13px] leading-6 break-all whitespace-pre-wrap text-muted">
      {value}
    </pre>
  );
}
