"use client";
import { FileUp } from "lucide-react";
import { useRef, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Segmented, TextArea } from "@/components/ui/form";
import { Term } from "@/components/ui/term";
import { ALGORITHMS, ALGORITHM_IDS, type AlgorithmId } from "@/lib/pqc/algorithms";
import { decodeFixed } from "@/lib/pqc/encoding";
import { errorMessage } from "@/lib/pqc/errors";
import { decodeMessage, type MessageInput } from "@/lib/pqc/payload";
import { formatBytes } from "@/lib/utils";

export function ToolHeader({ title, children }: { title: string; children: ReactNode }) {
  return (
    <header className="mb-6">
      <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">{title}</h1>
      <p className="mt-2 max-w-[62ch] leading-7 text-muted">{children}</p>
    </header>
  );
}

export function AlgorithmPicker(props: { value: AlgorithmId; onChange: (a: AlgorithmId) => void; disabled?: boolean }) {
  return (
    <Segmented
      legend="Algorithm"
      value={props.value}
      onChange={props.onChange}
      disabled={props.disabled}
      options={ALGORITHM_IDS.map((id) => ({ value: id, label: id, note: ALGORITHMS[id].tradeoff }))}
    />
  );
}

/** Message text plus the two choices that decide which bytes are signed. */
export function MessageFields({ algorithm, value, onChange, disabled }: { algorithm: AlgorithmId; value: MessageInput; onChange: (v: MessageInput) => void; disabled?: boolean }) {
  let hint = "Any text works.";
  let error: string | null = null;
  if (value.text) {
    try {
      hint = formatBytes(decodeMessage(value.text, value.encoding).length);
    } catch (e) {
      error = errorMessage(e);
    }
  }
  const fixed = ALGORITHMS[algorithm].fixedMessageBytes;
  return (
    <div className="space-y-5">
      <TextArea label="Message" rows={4} value={value.text} onChange={(text) => onChange({ ...value, text })} hint={hint} error={error} mono={value.encoding !== "utf8"} disabled={disabled} placeholder="Type or paste a message" />
      <div className="flex flex-wrap gap-x-8 gap-y-5">
        <Segmented
          legend={<Term hint="How the text above is turned into bytes. Use Text unless you are pasting binary data.">Message is written as</Term>}
          value={value.encoding}
          onChange={(encoding) => onChange({ ...value, encoding })}
          disabled={disabled}
          options={[{ value: "utf8", label: "Text" }, { value: "hex", label: "Hex" }, { value: "base64", label: "Base64" }]}
        />
        <Segmented
          legend={<Term hint="A digest is a fixed 32-byte fingerprint of the message. Signing the digest works for messages of any length and with both X Layer precompiles. The signer and the verifier must make the same choice.">Bytes to sign</Term>}
          value={value.mode}
          onChange={(mode) => onChange({ ...value, mode })}
          disabled={disabled}
          options={[{ value: "sha256", label: "SHA-256 digest" }, { value: "raw", label: fixed ? `Raw (${fixed} bytes only)` : "Raw message" }]}
        />
      </div>
    </div>
  );
}

/** Live feedback for a pasted key or signature: what it was read as, or what is wrong with it. */
export function describeFixed(text: string, expected: number, what: string): { hint: string; error: string | null } {
  const wanted = `${formatBytes(expected)}, as hex or Base64`;
  if (!text.trim()) return { hint: wanted, error: null };
  try {
    const { encoding } = decodeFixed(text, expected, what);
    return { hint: `${formatBytes(expected)}, read as ${encoding === "hex" ? "hex" : "Base64"}`, error: null };
  } catch (e) {
    return { hint: wanted, error: errorMessage(e) };
  }
}

/** Reads a local file into memory. The file is never uploaded. */
export function FileButton({ label, onText }: { label: string; onText: (text: string) => void }) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <Button variant="ghost" size="sm" onClick={() => input.current?.click()}>
        <FileUp aria-hidden="true" />
        {label}
      </Button>
      <input
        ref={input}
        type="file"
        accept=".json,.txt,application/json,text/plain"
        className="hidden"
        aria-label={label}
        onChange={async (e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          // The largest valid file is under 50 KB. Oversized files are cut short and then fail validation.
          if (file) onText(await file.slice(0, 1_000_000).text());
        }}
      />
    </>
  );
}
