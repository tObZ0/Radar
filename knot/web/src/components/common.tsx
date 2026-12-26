import type { ReactNode } from "react";
import { chain, deployment, explorerUrl, isLocal } from "../config";
import { useDeployment } from "../hooks/data";
import type { TxState } from "../hooks/useTx";
import { errorMessage } from "../lib/errors";
import { shortHex } from "../lib/math";

export function Hex({ kind, value }: { kind: "tx" | "address"; value: string }) {
  const url = explorerUrl(kind, value);
  const text = <code title={value}>{shortHex(value)}</code>;
  return url ? <a href={url} target="_blank" rel="noreferrer">{text}</a> : text;
}

export const Loading = ({ what }: { what: string }) => <p role="status">Loading {what}…</p>;

export const Empty = ({ children }: { children: ReactNode }) => <div className="notice">{children}</div>;

export function ErrorNote({ error, retry }: { error: unknown; retry?: () => void }) {
  return (
    <div className="notice" role="alert">
      <p><strong>Error:</strong> {errorMessage(error)}</p>
      {retry && <button type="button" onClick={retry}>Try again</button>}
    </div>
  );
}

export function Facts({ rows }: { rows: [string, ReactNode][] }) {
  return (
    <dl className="facts">
      {rows.map(([term, value]) => (
        <div key={term}><dt>{term}</dt><dd>{value}</dd></div>
      ))}
    </dl>
  );
}

export function TxStatus({ state }: { state: TxState }) {
  if (state.status === "idle") return null;
  return (
    <div className="notice" role={state.status === "error" ? "alert" : "status"} data-tx={state.status}>
      {state.status === "error" ? (
        <p><strong>Failed:</strong> {state.message}</p>
      ) : (
        <p>{state.status === "success" && <strong>Confirmed: </strong>}{state.label}</p>
      )}
      {"hash" in state && state.hash && <p>Transaction <Hex kind="tx" value={state.hash} /></p>}
      {state.status === "success" && <p>Block {state.receipt.blockNumber.toString()}</p>}
    </div>
  );
}

/** Shown wherever contract data is needed but there is no live deployment to read. */
export function NotDeployed() {
  const check = useDeployment();
  if (check.data?.live) return null;
  if (deployment && check.isPending) return <Loading what="the KNOT contracts" />;
  if (check.error) return <ErrorNote error={check.error} retry={() => check.refetch()} />;
  return (
    <div className="notice" role="status">
      <p><strong>KNOT is not deployed on {chain.name} yet.</strong></p>
      <p>
        {deployment
          ? "The configured addresses have no contracts on this chain."
          : "No contract addresses are configured, so there are no knots to show, create or trade."}
      </p>
      {isLocal && <p>Start the local chain with <code>./dev.sh</code> in the <code>knot</code> folder.</p>}
    </div>
  );
}

export function useIsLive() {
  return useDeployment().data?.live === true;
}
