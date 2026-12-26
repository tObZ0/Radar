import { getAddress, isAddress, type Address } from "viem";
import { localTokens } from "../config";
import { useToken } from "../hooks/data";
import { errorMessage } from "../lib/errors";

export function toAddress(text: string): Address | undefined {
  const t = text.trim();
  return isAddress(t, { strict: false }) ? getAddress(t.toLowerCase() as Address) : undefined;
}

export function TokenField({ label, hint, value, onChange }: {
  label: string; hint: string; value: string; onChange: (value: string) => void;
}) {
  const address = toAddress(value);
  const token = useToken(address);
  const id = label.replace(/\W+/g, "-").toLowerCase();
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <input id={id} value={value} onChange={(e) => onChange(e.target.value)} placeholder="Token address, 0x…"
        list={localTokens.length ? "local-tokens" : undefined} autoComplete="off" spellCheck={false}
        aria-describedby={`${id}-info`} />
      <small id={`${id}-info`} role="status">
        {!value.trim() ? hint
          : !address ? "This is not a valid address."
          : token.isPending ? "Reading token…"
          : token.error ? errorMessage(token.error)
          : `${token.data.symbol}${token.data.name ? ` (${token.data.name})` : ""}, ${token.data.decimals} decimals`}
      </small>
    </div>
  );
}

export function LocalTokenOptions() {
  if (!localTokens.length) return null;
  return <datalist id="local-tokens">{localTokens.map((t) => <option key={t} value={t}>Local test token</option>)}</datalist>;
}
