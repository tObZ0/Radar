"use client";
import { ExternalLink, FileCheck2, Send } from "lucide-react";
import { useEffect, useState } from "react";
import { isAddress, type Address, type TransactionReceipt } from "viem";
import { useAccount, useWalletClient } from "wagmi";
import { ToolHeader } from "@/components/lab/controls";
import { SignatureForm, useSignatureForm } from "@/components/lab/signature-form";
import { Button } from "@/components/ui/button";
import { Facts, Notice, Panel } from "@/components/ui/panel";
import type { AlgorithmId } from "@/lib/pqc/algorithms";
import { QryptError } from "@/lib/pqc/errors";
import { useOperation } from "@/lib/use-operation";
import { explorerAddress, explorerTx, FAUCET_URL, xlayerTestnet } from "@/lib/xlayer/chains";
import { assertChain, readClient } from "@/lib/xlayer/precompile";
import { CONFIGURED_VERIFIER, explainTxError, isGenuineVerifier, readVerificationEvent, verifierArgs, type VerificationRecord } from "@/lib/xlayer/verifier";
import { qryptVerifierAbi, qryptVerifierBytecode } from "@/lib/xlayer/verifier-artifact";
import { WalletPanel } from "./wallet-panel";

const STORAGE_KEY = "qrypt.verifier-address"; // a public contract address, nothing else
const client = readClient(xlayerTestnet);

async function confirm(hash: `0x${string}`): Promise<TransactionReceipt> {
  try {
    return await client.waitForTransactionReceipt({ hash, timeout: 120_000 });
  } catch {
    throw new QryptError("NOT_CONFIRMED", "The transaction was sent, but no receipt arrived within two minutes. It may still be confirmed. Follow it in the explorer before sending another.");
  }
}

function TxLink({ hash }: { hash: string }) {
  return (
    <a href={explorerTx(hash)} target="_blank" rel="noreferrer" className="text-ice underline underline-offset-4">
      {hash} <ExternalLink className="inline size-3.5" aria-label="(opens the explorer)" role="img" />
    </a>
  );
}

function useWriteAccess() {
  const { address, chainId } = useAccount();
  const { data: wallet } = useWalletClient({ chainId: xlayerTestnet.id });
  return address && wallet && chainId === xlayerTestnet.id ? { address, wallet } : null;
}

function ContractPanel({ address, onAddress }: { address: Address | null; onAddress: (a: Address) => void }) {
  const access = useWriteAccess();
  const deploy = useOperation<{ hash: string; address: Address }>();
  const check = useOperation<true>();
  const [hash, setHash] = useState<string | null>(null);
  const [custom, setCustom] = useState("");

  const run = () => {
    setHash(null);
    return deploy.start("Deploy contract", null, async () => {
      try {
        await assertChain(client, xlayerTestnet);
        const hash = await access!.wallet.deployContract({ abi: qryptVerifierAbi, bytecode: qryptVerifierBytecode, account: access!.address, chain: xlayerTestnet });
        setHash(hash);
        const receipt = await confirm(hash);
        if (receipt.status !== "success" || !receipt.contractAddress) throw new QryptError("REVERTED", "The deployment transaction failed.");
        onAddress(receipt.contractAddress);
        return { value: { hash, address: receipt.contractAddress }, note: `QryptVerifier deployed in block ${receipt.blockNumber}` };
      } catch (e) {
        throw explainTxError(e);
      }
    });
  };
  const checkCustom = () =>
    check.start("Check contract", null, async () => {
      const a = custom.trim();
      if (!isAddress(a)) throw new QryptError("INVALID_ADDRESS", "That is not a valid contract address.");
      let genuine: boolean;
      try {
        genuine = await isGenuineVerifier(client, a);
      } catch {
        throw new QryptError("RPC_UNREACHABLE", "Could not reach X Layer Testnet to check that address.");
      }
      if (!genuine) throw new QryptError("NOT_GENUINE", "The code at that address is not this version of QryptVerifier, so it will not be used.");
      onAddress(a);
      return { value: true as const, note: "Existing QryptVerifier checked" };
    });

  return (
    <Panel className="space-y-4">
      <h2 className="text-lg font-semibold">2. Verifier contract</h2>
      {address ? (
        <Facts rows={[["QryptVerifier", <a key="a" href={explorerAddress(address)} target="_blank" rel="noreferrer" className="text-ice underline underline-offset-4">{address}</a>]]} />
      ) : (
        <p className="max-w-[62ch] text-sm leading-6 text-muted">
          No contract is configured for this site yet. Deploy your own copy from here with test OKB. It has no owner, holds no funds and stores nothing, so anyone can use the same one.
        </p>
      )}
      {address !== CONFIGURED_VERIFIER || !address ? (
        <div className="space-y-4">
          <Button variant="secondary" busy={deploy.busy} disabled={!access} onClick={run}>{deploy.busy ? (hash ? "Waiting for confirmation…" : "Confirm in your wallet…") : address ? "Deploy another copy" : "Deploy QryptVerifier to testnet"}</Button>
          {!access && <p className="text-[13px] text-muted">Connect a wallet on X Layer Testnet to deploy.</p>}
          <details className="text-sm">
            <summary className="w-fit text-muted hover:text-fg">Use a contract that is already deployed</summary>
            <form className="mt-3 flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); void checkCustom(); }}>
              <input aria-label="Contract address" value={custom} onChange={(e) => { setCustom(e.target.value); check.reset(); }} placeholder="0x…" spellCheck={false} className="min-h-11 min-w-0 flex-1 basis-64 rounded-lg border border-border-strong/70 bg-bg px-3.5 font-mono text-base sm:text-[13px]" />
              <Button type="submit" variant="secondary" busy={check.busy}>Check and use</Button>
            </form>
          </details>
        </div>
      ) : null}
      {hash && <Facts rows={[["Deployment", <TxLink key="t" hash={hash} />]]} />}
      {deploy.error && <Notice tone="error" live title="Not deployed">{deploy.error}</Notice>}
      {check.error && <Notice tone="error" live>{check.error}</Notice>}
      {deploy.result && <Notice tone="valid" live title="Contract deployed">It is now used for step 3.</Notice>}
    </Panel>
  );
}

interface Recorded {
  hash: `0x${string}`;
  receipt: TransactionReceipt;
  record: VerificationRecord;
  algorithm: AlgorithmId;
}

export function RecordTool() {
  const access = useWriteAccess();
  const [contract, setContract] = useState<Address | null>(CONFIGURED_VERIFIER);
  const [hash, setHash] = useState<`0x${string}` | null>(null);
  const op = useOperation<Recorded>();
  const form = useSignatureForm(() => { op.reset(); setHash(null); });

  // Restore a contract this browser deployed earlier, after re-checking its code.
  useEffect(() => {
    if (CONFIGURED_VERIFIER) return;
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved && isAddress(saved)) isGenuineVerifier(client, saved).then((ok) => ok && setContract((c) => c ?? saved), () => {});
  }, []);
  const choose = (a: Address) => {
    setContract(a);
    localStorage.setItem(STORAGE_KEY, a);
  };

  const submit = () => {
    setHash(null);
    return op.start("Record on testnet", form.fields.algorithm, async () => {
      const { algorithm, triple } = form.read();
      try {
        await assertChain(client, xlayerTestnet);
        const call = { address: contract!, abi: qryptVerifierAbi, functionName: "verifyAndRecord", args: verifierArgs(algorithm, triple), account: access!.address } as const;
        await client.simulateContract(call); // a bad signature stops here, before any gas is spent
        const hash = await access!.wallet.writeContract({ ...call, chain: xlayerTestnet });
        setHash(hash);
        const receipt = await confirm(hash);
        if (receipt.status !== "success") throw new QryptError("REVERTED", `The transaction was mined in block ${receipt.blockNumber} but failed. No record was created.`);
        const record = readVerificationEvent(receipt, contract!, algorithm, triple);
        if (!record) throw new QryptError("NO_EVENT", "The transaction succeeded, but its receipt has no matching verification event. Do not treat it as a record.");
        return { value: { hash, receipt, record, algorithm }, note: `Recorded in block ${receipt.blockNumber}` };
      } catch (e) {
        throw explainTxError(e);
      }
    });
  };
  const r = op.result;

  return (
    <>
      <ToolHeader title="Record a verification">
        Have a contract on X Layer Testnet verify a signature and leave a public, timestamped event. This is a real transaction: it needs a wallet and a little test OKB for gas, and it is permanent.
      </ToolHeader>
      <p className="-mt-2 mb-6 text-sm text-muted">
        Need test OKB? Get some from the <a href={FAUCET_URL} target="_blank" rel="noreferrer" className="text-ice underline underline-offset-4">official X Layer faucet</a>. It has no real value.
      </p>
      <div className="space-y-5">
        <WalletPanel />
        <ContractPanel address={contract} onAddress={choose} />
        <h2 className="pt-3 text-lg font-semibold">3. Signature to record</h2>
        <SignatureForm form={form} disabled={op.busy} />
        <div className="space-y-2">
          <Button busy={op.busy} disabled={!access || !contract} onClick={submit}>
            {!op.busy && <Send aria-hidden="true" />}
            {op.busy ? (hash ? "Waiting for confirmation…" : "Checking, then confirm in your wallet…") : "Verify and record on testnet"}
          </Button>
          <p className="max-w-[62ch] text-[13px] leading-5 text-muted">
            {!access ? "Connect a wallet on X Layer Testnet first. " : !contract ? "Deploy or choose a contract first. " : ""}
            The public key, the signature and the signed bytes become public forever. Use “SHA-256 digest” to keep the message itself private, unless it is short enough to guess.
          </p>
        </div>
        {hash && !r && <Panel><Facts rows={[["Transaction", <TxLink key="t" hash={hash} />], ["Status", op.busy ? "Sent, waiting for confirmation" : "See below"]]} /></Panel>}
        {op.error && <Notice tone="error" live title="Not recorded">{op.error}</Notice>}
        {r && (
          <Panel className="space-y-4">
            <Notice tone="valid" live title="Verified and recorded onchain">The contract accepted the signature and emitted an event. These values come from the transaction receipt.</Notice>
            <Facts
              rows={[
                ["Transaction", <TxLink key="t" hash={r.hash} />],
                ["Status", "Success"],
                ["Block", r.receipt.blockNumber.toString()],
                ["Gas used", r.receipt.gasUsed.toLocaleString("en")],
                [<span key="e" className="inline-flex items-center gap-1.5"><FileCheck2 className="size-4" aria-hidden="true" />Event</span>, "SignatureVerified"],
                ["Algorithm", `${r.record.algorithm} (${r.algorithm})`],
                ["Submitted by", r.record.submitter],
                ["Message hash", r.record.messageHash],
                ["Public key hash", r.record.publicKeyHash],
              ]}
            />
            <p className="max-w-[62ch] text-[13px] leading-5 text-muted">Both hashes are keccak256. “Submitted by” is whoever paid for the transaction, which is not proof that they own the signing key.</p>
          </Panel>
        )}
      </div>
    </>
  );
}
