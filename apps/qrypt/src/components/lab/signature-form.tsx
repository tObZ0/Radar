"use client";
import { History } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { TextArea } from "@/components/ui/form";
import { Panel } from "@/components/ui/panel";
import { ALGORITHMS, type AlgorithmId } from "@/lib/pqc/algorithms";
import { decodeFixed, toHex } from "@/lib/pqc/encoding";
import { errorMessage } from "@/lib/pqc/errors";
import { assertAlgorithm, parseQryptFile } from "@/lib/pqc/files";
import { preparePayload, type MessageInput } from "@/lib/pqc/payload";
import { useSession, type SignedMessage } from "@/lib/session";
import type { SignedTriple } from "@/lib/xlayer/precompile";
import { AlgorithmPicker, describeFixed, FileButton, MessageFields } from "./controls";

interface Fields {
  algorithm: AlgorithmId;
  input: MessageInput;
  publicKey: string;
  signature: string;
}

const fromSigned = (s: SignedMessage): Fields => ({ algorithm: s.algorithm, input: s.input, publicKey: toHex(s.publicKey), signature: toHex(s.signature) });

/** Inputs shared by local verification and both X Layer modes. */
export function useSignatureForm(onChange: () => void) {
  const { signed } = useSession();
  const [fields, setFields] = useState<Fields>(() =>
    signed ? fromSigned(signed) : { algorithm: "ML-DSA-65", input: { text: "", encoding: "utf8", mode: "sha256" }, publicKey: "", signature: "" },
  );
  const [fileError, setFileError] = useState<string | null>(null);

  const update = (patch: Partial<Fields>) => {
    setFields((f) => ({ ...f, ...patch }));
    setFileError(null);
    onChange();
  };
  /** Accepts a raw value or the contents of a QRYPT file in either box. */
  const setFixed = (field: "publicKey" | "signature", text: string) => {
    try {
      const file = parseQryptFile(text);
      if (!file) return update({ [field]: text });
      if (file.format === "qrypt-private-key") throw new Error("This is a private key file. It is not needed here, and its contents were not loaded.");
      if (file.format === "qrypt-public-key") {
        assertAlgorithm(file.algorithm, fields.algorithm);
        return update({ publicKey: file.publicKey });
      }
      update({ algorithm: file.algorithm, publicKey: file.publicKey, signature: file.signature, input: { ...fields.input, mode: file.payloadMode } });
    } catch (e) {
      onChange();
      setFileError(errorMessage(e));
    }
  };
  const read = (): { algorithm: AlgorithmId; triple: SignedTriple } => {
    const info = ALGORITHMS[fields.algorithm];
    return {
      algorithm: fields.algorithm,
      triple: {
        payload: preparePayload(fields.algorithm, fields.input).payload,
        publicKey: decodeFixed(fields.publicKey, info.publicKeyBytes, "Public key").bytes,
        signature: decodeFixed(fields.signature, info.signatureBytes, "Signature").bytes,
      },
    };
  };
  return { fields, update, setFixed, read, fileError, useLast: signed ? () => update(fromSigned(signed)) : null };
}

export function SignatureForm({ form, disabled }: { form: ReturnType<typeof useSignatureForm>; disabled?: boolean }) {
  const { fields, update, setFixed, fileError, useLast } = form;
  const info = ALGORITHMS[fields.algorithm];
  const pk = describeFixed(fields.publicKey, info.publicKeyBytes, "Public key");
  const sig = describeFixed(fields.signature, info.signatureBytes, "Signature");
  return (
    <Panel className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <AlgorithmPicker value={fields.algorithm} disabled={disabled} onChange={(algorithm) => update({ algorithm })} />
        {useLast && <Button variant="secondary" size="sm" disabled={disabled} onClick={useLast}><History aria-hidden="true" />Use my last signature</Button>}
      </div>
      <MessageFields algorithm={fields.algorithm} value={fields.input} disabled={disabled} onChange={(input) => update({ input })} />
      <TextArea label="Public key" mono rows={3} value={fields.publicKey} disabled={disabled} onChange={(v) => setFixed("publicKey", v)} {...pk} action={<FileButton label="Open public key file" onText={(t) => setFixed("publicKey", t)} />} />
      <TextArea label="Signature" mono rows={4} value={fields.signature} disabled={disabled} onChange={(v) => setFixed("signature", v)} {...sig} action={<FileButton label="Open signature file" onText={(t) => setFixed("signature", t)} />} />
      {fileError && <p role="alert" className="text-sm text-danger">{fileError}</p>}
    </Panel>
  );
}
