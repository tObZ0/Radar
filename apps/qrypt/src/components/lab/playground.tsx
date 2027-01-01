"use client";
import { Check, RotateCcw, X, Zap } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Segmented, TextArea } from "@/components/ui/form";
import { Notice, Panel } from "@/components/ui/panel";
import { ALGORITHMS, ALGORITHM_IDS, type AlgorithmId } from "@/lib/pqc/algorithms";
import { pqc } from "@/lib/pqc/client";
import { encodeBytes, type ByteEncoding } from "@/lib/pqc/encoding";
import { preparePayload } from "@/lib/pqc/payload";
import { useOperation } from "@/lib/use-operation";
import { formatBytes, formatMs } from "@/lib/utils";
import { ByteMap } from "./byte-map";
import { AlgorithmPicker, ToolHeader } from "./controls";

interface Run {
  message: string;
  publicKey: Uint8Array;
  signature: Uint8Array;
  timings: { keygen: number; sign: number; verify: number };
}

export function Playground() {
  const [algorithm, setAlgorithm] = useState<AlgorithmId>("ML-DSA-65");
  const [message, setMessage] = useState("Meet me at the bridge at nine.");
  const [flipped, setFlipped] = useState<number | null>(null);
  const [encoding, setEncoding] = useState<ByteEncoding>("hex");
  const [preview, setPreview] = useState<"publicKey" | "signature">("signature");
  const experiment = useOperation<Run>();
  const check = useOperation<boolean>();
  const run = experiment.result;
  const payloadOf = (text: string) => preparePayload(algorithm, { text, encoding: "utf8", mode: "sha256" }).payload;

  const start = () => {
    setFlipped(null);
    check.reset();
    void experiment.start("Sign message", algorithm, async () => {
      const payload = payloadOf(message);
      const keys = await pqc.generate(algorithm);
      const sig = await pqc.sign(algorithm, keys.result.secretKey, payload);
      keys.result.secretKey.fill(0); // the playground never needs the private key again
      const ok = await pqc.verify(algorithm, keys.result.publicKey, payload, sig.result);
      if (!ok.result) throw new Error("The new signature failed its own verification. Please report this.");
      return {
        value: { message, publicKey: keys.result.publicKey, signature: sig.result, timings: { keygen: keys.ms, sign: sig.ms, verify: ok.ms } },
        note: "Playground run: keys, signature and check",
      };
    });
  };
  const signature = run && flipped !== null ? run.signature.map((b, i) => (i === flipped ? b ^ 1 : b)) : run?.signature;
  const recheck = () =>
    check.start("Verify signature", algorithm, async () => {
      const { result } = await pqc.verify(algorithm, run!.publicKey, payloadOf(message), signature!);
      return { value: result, note: `Playground: ${result ? "valid" : "invalid"} signature` };
    });
  const pick = (i: number | null) => {
    setFlipped(i);
    check.reset();
  };
  const messageChanged = run !== null && message !== run.message;
  const sample = run && (preview === "signature" ? signature! : run.publicKey);

  return (
    <>
      <ToolHeader title="Playground">
        Run a whole signature life cycle with throwaway keys, then try to break it. Everything is computed for real in your browser, including the timings.
      </ToolHeader>
      <div className="space-y-5">
        <Panel className="space-y-5">
          <AlgorithmPicker value={algorithm} disabled={experiment.busy} onChange={(a) => { setAlgorithm(a); experiment.reset(); pick(null); }} />
          <TextArea label="Message" rows={2} value={message} disabled={experiment.busy} onChange={(v) => { setMessage(v); check.reset(); }} hint="Signed as its SHA-256 digest" />
          <div className="flex flex-wrap items-center gap-3">
            <Button busy={experiment.busy} onClick={start}>{!experiment.busy && <Zap aria-hidden="true" />}{experiment.busy ? "Running…" : run ? "Start over with new keys" : "Generate, sign and verify"}</Button>
            {experiment.busy && algorithm === "SLH-DSA-SHA2-128s" && <span className="text-sm text-muted">SLH-DSA takes a few seconds.</span>}
          </div>
          {experiment.error && <Notice tone="error" live>{experiment.error}</Notice>}
          {run && (
            <dl className="grid grid-cols-3 divide-x divide-border rounded-xl border border-border" aria-label="Timings on this device">
              {([["Generate keys", run.timings.keygen], ["Sign", run.timings.sign], ["Verify", run.timings.verify]] as const).map(([k, v]) => (
                <div key={k} className="px-3 py-3 sm:px-4"><dt className="text-[13px] text-muted">{k}</dt><dd className="mt-0.5 font-mono sm:text-lg">{formatMs(v)}</dd></div>
              ))}
            </dl>
          )}
        </Panel>

        {run && signature && (
          <Panel className="space-y-5">
            <div>
              <h2 className="text-lg font-semibold">Now try to break it</h2>
              <p className="mt-1 max-w-[62ch] text-sm leading-6 text-muted">Each square is one byte of your signature. Click one to flip a single bit in it, or edit the message above. Then check the signature again.</p>
            </div>
            <ByteMap bytes={signature} flipped={flipped} onPick={pick} label={`The signature drawn as ${signature.length} coloured squares`} />
            <div className="flex flex-wrap items-center gap-3">
              <Button onClick={recheck} busy={check.busy}>Check again</Button>
              <Button variant="secondary" onClick={() => pick(Math.floor(Math.random() * signature.length))}>Flip a random bit</Button>
              {(flipped !== null || messageChanged) && <Button variant="ghost" onClick={() => { pick(null); setMessage(run.message); }}><RotateCcw aria-hidden="true" />Undo changes</Button>}
            </div>
            <p className="text-sm text-muted">
              {flipped === null && !messageChanged && "Nothing has been changed yet."}
              {flipped !== null && `Bit flipped in byte ${(flipped + 1).toLocaleString("en")} of ${signature.length.toLocaleString("en")}. `}
              {messageChanged && "The message is different from the one that was signed."}
            </p>
            {check.error && <Notice tone="error" live title="Verification error">{check.error}</Notice>}
            {check.result !== null && (
              <Notice tone={check.result ? "valid" : "invalid"} live title={check.result ? "Valid signature" : "Invalid signature"}>
                {check.result ? "Nothing has been altered since signing." : "The change was detected. There is no such thing as a slightly valid signature."}
              </Notice>
            )}
          </Panel>
        )}

        {sample && (
          <Panel className="space-y-4">
            <h2 className="text-lg font-semibold">Same bytes, different writing</h2>
            <p className="max-w-[62ch] text-sm leading-6 text-muted">Keys and signatures are raw bytes. Hex and Base64 are two ways to write them as text, and the text is always longer than the data.</p>
            <div className="flex flex-wrap gap-x-8 gap-y-4">
              <Segmented legend="Value" value={preview} onChange={setPreview} options={[{ value: "signature", label: "Signature" }, { value: "publicKey", label: "Public key" }]} />
              <Segmented legend="Encoding" value={encoding} onChange={setEncoding} options={[{ value: "hex", label: "Hex" }, { value: "base64", label: "Base64" }]} />
            </div>
            <pre tabIndex={0} aria-label="Encoded value" className="max-h-28 overflow-y-auto rounded-lg border border-border bg-bg p-3.5 font-mono text-[13px] leading-6 break-all whitespace-pre-wrap text-muted">{encodeBytes(sample, encoding)}</pre>
            <p className="text-sm text-muted">{formatBytes(sample.length)} of data, written in {encodeBytes(sample, encoding).length.toLocaleString("en")} characters.</p>
          </Panel>
        )}

        <Panel>
          <h2 className="text-lg font-semibold">What post-quantum costs</h2>
          <p className="mt-1 max-w-[62ch] text-sm leading-6 text-muted">Sizes in bytes. ECDSA is the signature most blockchains use today. It is shown for scale only; QRYPT does not use it for signing messages.</p>
          <SizeTable />
        </Panel>
      </div>
    </>
  );
}

export function SizeTable() {
  const rows = [
    { name: "ECDSA secp256k1", pk: 33, sk: 32, sig: 64, safe: false },
    ...ALGORITHM_IDS.map((id) => ({ name: id, pk: ALGORITHMS[id].publicKeyBytes, sk: ALGORITHMS[id].secretKeyBytes, sig: ALGORITHMS[id].signatureBytes, safe: true })),
  ];
  return (
    <div className="mt-4 overflow-x-auto" tabIndex={0} role="region" aria-label="Size comparison">
      <table className="w-full min-w-[36rem] text-left text-sm">
        <thead className="text-muted">
          <tr className="border-b border-border">{["Algorithm", "Public key", "Private key", "Signature", "Designed to resist quantum attack"].map((h) => <th key={h} className="py-2.5 pr-4 font-medium">{h}</th>)}</tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.name} className="border-b border-border last:border-0">
              <th scope="row" className="py-3 pr-4 font-medium">{r.name}</th>
              {[r.pk, r.sk, r.sig].map((n, i) => <td key={i} className="py-3 pr-4 font-mono tabular-nums">{n.toLocaleString("en")}</td>)}
              <td className="py-3">{r.safe ? <span className="inline-flex items-center gap-1.5 text-ice"><Check className="size-4" aria-hidden="true" />Yes</span> : <span className="inline-flex items-center gap-1.5 text-muted"><X className="size-4" aria-hidden="true" />No</span>}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
