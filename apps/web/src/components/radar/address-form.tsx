"use client";
import { useEffect, useState } from "react";
import { Search } from "lucide-react";
import { parseAddress } from "@radar/chains";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ChainSelect } from "./chain-select";
import { useNetwork } from "./network";

/** Chain + address input with strict client-side validation. */
export function AddressForm({
  onSubmit,
  placeholder = "0x… contract or wallet address",
  cta = "Scan",
  initialAddress = "",
  initialChain,
  testId,
}: {
  onSubmit: (chain: string, address: string) => void;
  placeholder?: string;
  cta?: string;
  initialAddress?: string;
  initialChain?: string;
  testId?: string;
}) {
  const { chain, setChain } = useNetwork();
  const [slug, setSlug] = useState(initialChain ?? chain.slug);
  const [value, setValue] = useState(initialAddress);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!initialChain) setSlug(chain.slug);
  }, [chain.slug, initialChain]);
  useEffect(() => setValue(initialAddress), [initialAddress]);
  return (
    <form
      data-testid={testId}
      className="flex flex-col gap-2 sm:flex-row"
      onSubmit={(e) => {
        e.preventDefault();
        const a = parseAddress(value);
        if (!a) {
          setError(/^0x[0-9a-fA-F]{40}$/.test(value.trim()) ? "Checksum is invalid — check the address for typos." : "Enter a valid EVM address (0x followed by 40 hex characters).");
          return;
        }
        setError(null);
        setChain(slug);
        onSubmit(slug, a);
      }}
    >
      <ChainSelect value={slug} onChange={setSlug} />
      <div className="flex-1">
        <Input aria-label="Address" aria-invalid={!!error} value={value} onChange={(e) => setValue(e.target.value)} placeholder={placeholder} className="font-mono" spellCheck={false} autoComplete="off" />
        {error && (
          <p className="mt-1 text-xs text-danger" role="alert">
            {error}
          </p>
        )}
      </div>
      <Button type="submit">
        <Search /> {cta}
      </Button>
    </form>
  );
}
