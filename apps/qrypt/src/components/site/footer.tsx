import Link from "next/link";
import { Logo } from "@/components/logo";

const columns: [string, [string, string][]][] = [
  ["Security Lab", [["Generate keys", "/lab/keys"], ["Sign", "/lab/sign"], ["Verify", "/lab/verify"], ["Playground", "/lab/playground"]]],
  ["X Layer", [["Network status", "/xlayer"], ["Read-only verification", "/xlayer/verify"], ["Record onchain", "/xlayer/record"]]],
  ["Developers", [["Getting started", "/docs"], ["File formats", "/docs/formats"], ["Solidity contract", "/docs/contract"], ["Security and limitations", "/security"]]],
  ["Sources", [["FIPS 204 (ML-DSA)", "https://csrc.nist.gov/pubs/fips/204/final"], ["FIPS 205 (SLH-DSA)", "https://csrc.nist.gov/pubs/fips/205/final"], ["X Layer PQC SDK", "https://github.com/okx/xlayer-sdk/tree/main/pqc"]]],
];

export function Footer() {
  return (
    <footer className="mt-24 border-t border-border">
      <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6">
        <div className="grid gap-10 lg:grid-cols-[1.3fr_3fr]">
          <div>
            <Logo />
            <p className="mt-4 max-w-xs text-sm leading-6 text-muted">Making post-quantum security usable. Free, with no account and no token needed.</p>
          </div>
          <div className="grid grid-cols-2 gap-8 sm:grid-cols-4">
            {columns.map(([title, links]) => (
              <nav key={title} aria-label={`Footer: ${title}`}>
                <h2 className="text-sm font-semibold">{title}</h2>
                <ul className="mt-2">
                  {links.map(([label, href]) => (
                    <li key={href}>
                      {href.startsWith("/") ? (
                        <Link href={href} className="block py-1.5 text-sm text-muted hover:text-fg">{label}</Link>
                      ) : (
                        <a href={href} target="_blank" rel="noreferrer" className="block py-1.5 text-sm text-muted hover:text-fg">{label}</a>
                      )}
                    </li>
                  ))}
                </ul>
              </nav>
            ))}
          </div>
        </div>
        <p className="mt-10 max-w-[75ch] text-[13px] leading-5 text-muted">QRYPT has not been independently audited and is not affiliated with OKX or NIST. It does not make ordinary wallets or accounts resistant to quantum attacks.</p>
      </div>
    </footer>
  );
}
