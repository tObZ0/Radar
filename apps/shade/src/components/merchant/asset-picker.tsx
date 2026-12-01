"use client";

import { isAddress, type Address } from "viem";
import { Field, Input } from "@/components/ui/field";
import { Segmented } from "@/components/ui/segmented";
import { useTokenInfo } from "@/hooks/use-token";

export interface AssetChoice {
  kind: "native" | "erc20";
  tokenText: string;
}

/** HYPE or an ERC-20 read from chain. Returns decimals/symbol once known. */
export function useAssetChoice(chainId: number, choice: AssetChoice, nativeSymbol: string) {
  const token = useTokenInfo(chainId, choice.kind === "erc20" ? choice.tokenText.trim() : undefined);
  if (choice.kind === "native") return { asset: "native" as const, decimals: 18, symbol: nativeSymbol, error: undefined, loading: false };
  return {
    asset: token.data ? (token.data.address as Address) : undefined,
    decimals: token.data?.decimals,
    symbol: token.data?.symbol,
    error: choice.tokenText && !isAddress(choice.tokenText.trim()) ? "Not an address" : token.error?.message,
    loading: token.isLoading,
  };
}

export function AssetPicker({ value, onChange, chainId, nativeSymbol }: { value: AssetChoice; onChange: (v: AssetChoice) => void; chainId: number; nativeSymbol: string }) {
  const info = useAssetChoice(chainId, value, nativeSymbol);
  return (
    <div className="grid gap-3">
      <div className="text-[13px] font-medium text-silver">Asset</div>
      <Segmented value={value.kind} onChange={(kind) => onChange({ ...value, kind })} options={[{ value: "native", label: nativeSymbol }, { value: "erc20", label: "ERC-20 token" }]} />
      {value.kind === "erc20" && (
        <Field label="Token contract" error={info.error} hint={info.symbol ? `${info.symbol} · ${info.decimals} decimals` : "Read from the chain; no token list is trusted."}>
          {(p) => <Input {...p} value={value.tokenText} onChange={(e) => onChange({ ...value, tokenText: e.target.value })} placeholder="0x…" className="font-mono text-[13px]" spellCheck={false} />}
        </Field>
      )}
    </div>
  );
}
