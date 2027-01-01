"use client";
import { CircleCheck, CircleX, KeyRound, PenLine, ShieldCheck } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { ByteMap } from "@/components/lab/byte-map";
import { pqc } from "@/lib/pqc/client";
import { toHex } from "@/lib/pqc/encoding";
import { errorMessage } from "@/lib/pqc/errors";
import { preparePayload } from "@/lib/pqc/payload";
import { cn, formatMs, shorten } from "@/lib/utils";

const ORIGINAL = "Transfer 10 OKB to Alice";
const payload = (text: string) => preparePayload("ML-DSA-65", { text, encoding: "utf8", mode: "sha256" }).payload;

/** The hero demonstration: a real signature, re-verified on every keystroke. */
export function LiveProof() {
  const [message, setMessage] = useState(ORIGINAL);
  const [proof, setProof] = useState<{ publicKey: Uint8Array; signature: Uint8Array; ms: number } | null>(null);
  const [valid, setValid] = useState<boolean | null>(null);
  const [error, setError] = useState<string | null>(null);
  const latest = useRef(0);

  useEffect(() => {
    let live = true;
    void (async () => {
      try {
        const keys = await pqc.generate("ML-DSA-65");
        const sig = await pqc.sign("ML-DSA-65", keys.result.secretKey, payload(ORIGINAL));
        keys.result.secretKey.fill(0);
        if (live) setProof({ publicKey: keys.result.publicKey, signature: sig.result, ms: keys.ms + sig.ms });
      } catch (e) {
        if (live) setError(errorMessage(e));
      }
    })();
    return () => { live = false; };
  }, []);

  useEffect(() => {
    if (!proof) return;
    const mine = ++latest.current;
    if (!message) return setValid(false);
    pqc.verify("ML-DSA-65", proof.publicKey, payload(message), proof.signature).then(
      ({ result }) => mine === latest.current && setValid(result),
      (e) => mine === latest.current && setError(errorMessage(e)),
    );
  }, [message, proof]);

  return (
    <div className="rounded-2xl border border-border-strong/60 bg-surface p-5 sm:p-6">
      <ol>
        <Step icon={<KeyRound />} title="Generate" detail={proof ? <>Public key <code className="font-mono">{shorten(toHex(proof.publicKey), 8, 6)}</code></> : "Making a key pair…"} />
        <Step icon={<PenLine />} title="Sign" detail={proof ? `“${ORIGINAL}”, ${formatMs(proof.ms)} on your device` : "Waiting for the key…"}>
          <div className="min-h-[74px]">{proof && <ByteMap bytes={proof.signature.subarray(0, 900)} label="The first 900 bytes of the signature, drawn as coloured squares" />}</div>
        </Step>
        <Step icon={<ShieldCheck />} title="Verify" last detail="Change the message. Even one character breaks the match.">
          <label className="block">
            <span className="sr-only">Message to verify</span>
            <input value={message} onChange={(e) => setMessage(e.target.value)} maxLength={200} spellCheck={false} autoComplete="off" className="min-h-11 w-full rounded-lg border border-border-strong bg-bg px-3.5 font-mono text-base sm:text-sm" />
          </label>
          <p role="status" className={cn("mt-3 flex min-h-6 items-center gap-2 font-semibold", error ? "text-danger" : valid === null ? "text-muted" : valid ? "text-ice" : "text-danger")}>
            {error ?? (valid === null ? "Checking…" : valid ? <><CircleCheck className="size-5" aria-hidden="true" />Valid signature</> : <><CircleX className="size-5" aria-hidden="true" />Invalid: this is not what was signed</>)}
          </p>
        </Step>
      </ol>
    </div>
  );
}

function Step({ icon, title, detail, children, last }: { icon: ReactNode; title: string; detail: ReactNode; children?: ReactNode; last?: boolean }) {
  return (
    <li className={cn("relative flex gap-4", !last && "pb-6")}>
      {!last && <span aria-hidden="true" className="absolute top-10 bottom-0 left-[17px] w-px bg-gradient-to-b from-violet to-violet/20" />}
      <span aria-hidden="true" className="grid size-9 shrink-0 place-items-center rounded-lg border border-violet/60 bg-violet/15 text-violet-text [&_svg]:size-4">{icon}</span>
      <div className="min-w-0 flex-1">
        <h2 className="leading-5 font-semibold">{title}</h2>
        <p className="mt-0.5 text-sm break-words text-muted">{detail}</p>
        {children && <div className="mt-3">{children}</div>}
      </div>
    </li>
  );
}
