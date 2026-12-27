import type { PublicConfig } from "@/lib/types";
import { FIELD, Plant } from "./plant";

type State = "done" | "now" | "todo" | "failed";
/** The four stages of a launch, in the order they happen on-chain. */
export function PermitFlow({ config, states }: { config: PublicConfig; states?: [State, State, State, State] }) {
  const demo = config.mode === "demo";
  const steps = [
    ["Platform permit", "The platform signs your exact terms with ML-DSA-65. The permit works once and expires in 15 minutes."],
    ["Wallet transaction", demo ? "Your wallet sends the terms and the permit together. In demo mode this step is simulated." : "Your wallet sends the terms and the permit together in one transaction."],
    ["On-chain check", { "native-precompile": "The contract verifies the signature with X Layer's built-in ML-DSA-65 verifier.", solidity: "The contract verifies the signature with a Solidity ML-DSA-65 verifier.", "in-app": "The contract verifies the signature. In demo mode the app runs the same check itself." }[config.verifierKind]],
    ["Launch issued", "The token, its market and its pool address are created. If any term was changed, nothing is created."],
  ];
  const grown = [0.04, 0.36, 0.7, 1];
  return (
    <ol className="grid gap-x-3.5 gap-y-6 sm:grid-cols-2 lg:grid-cols-4" data-testid="permit-flow">
      {steps.map(([title, text], i) => {
        const s = states?.[i];
        return (
          <li key={title} aria-current={s === "now" ? "step" : undefined}>
            <div className={`${FIELD.taxed} rounded-[5px] h-28 overflow-hidden pt-3 transition-[filter,opacity] duration-500 ${s === "todo" ? "opacity-30 grayscale" : s === "now" ? "animate-pulse" : ""}`}>
              <Plant seed="permit stages" kind="taxed" progress={grown[i]} bloom={i === 3} rows={14} wilt={s === "failed"} className="mx-auto h-full" />
            </div>
            <h3 className="text-[16px] mt-3">{i + 1}. {title}{s && <span className={`font-normal text-[14px] ${s === "failed" ? "text-rust" : s === "done" ? "text-leaf" : "text-soft"}`}> {({ done: "Done", now: "In progress", todo: "Waiting", failed: "Failed" })[s]}</span>}</h3>
            <p className="text-soft text-[14px] mt-1">{text}</p>
          </li>
        );
      })}
    </ol>
  );
}
