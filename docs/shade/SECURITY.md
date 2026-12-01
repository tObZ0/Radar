# SHADE — Security model

## Assets and keys

| Secret | Where it lives | Lifetime |
| --- | --- | --- |
| Wallet private key | The user's wallet. SHADE never sees it. | — |
| Key-derivation signature | Memory, only during derivation | Discarded immediately |
| Spending private key | Tab memory (`lib/vault/session.ts`) | Until lock, idle timeout, account switch or `pagehide` |
| Viewing private key | Tab memory. Optionally exported by the user as a watch-only key. | Same as above |
| Stealth private keys | Computed per sweep and passed to a local viem account | Only for the duration of the sweep |
| History, invoices, requests, scan state | IndexedDB, AES-256-GCM with an HKDF key from the viewing key, AAD bound to the identity namespace and collection | Until the user erases them |

Persisted in plaintext (localStorage): the public meta-address and fingerprint per wallet, a "deterministic signature verified" flag, auto-lock preference, and the last merchant name. These are public or non-sensitive by design.

## Threats and mitigations

- **Key-message phishing.** A site that obtains the signature of `KEY_DERIVATION_MESSAGE` can derive the keys. The message says so explicitly. Users are told to sign only on trusted SHADE deployments.
- **Non-deterministic wallets.** On first use SHADE signs twice and refuses a wallet whose signatures differ. It also refuses if a later unlock derives a different identity than the one recorded on that device.
- **Wrong or malicious contracts.** Features are gated on live verification: the RPC chain id must match, and the announcer and registry runtime bytecode must fingerprint-match canonical code. No address is ever invented.
- **Hostile announcements.** Matching never throws on malformed data (tested), and only scheme 1 is processed.
- **Tampered requests or invoices.** They are signed with the identity's spending key, and verification recomputes the signer from the meta-address inside the payload. The payer UI blocks payment when verification fails.
- **Privacy footguns at collection.** Warnings with an explicit acknowledgement cover collecting to a linked wallet, collecting several addresses to one destination, and collecting within 30 minutes of payment.
- **Pay-by-address misuse.** A plain address without an ERC-6538 entry is refused rather than paid publicly.
- **Partial payments.** Value moves before the announcement. If the announcement fails, the sender gets a receipt, and the recipient can import it after it is verified against the viewing key.
- **Browser hardening.** The CSP limits `connect-src` to the configured RPC origins. The app sets `frame-ancestors 'none'`, sends no referrer, loads no third-party scripts or fonts, and uses URL fragments for links so payloads never reach servers.

## Known limitations

- **Unaudited beta software.** The cryptography uses audited `@noble/curves` and is cross-checked against the reference SDK.
- **No key zeroisation.** JavaScript cannot reliably zero strings; SHADE drops references instead.
- **Inline scripts.** Next.js requires `'unsafe-inline'` in `script-src`. A nonce-based CSP via middleware would tighten this.
- **What stays public.** The sender address, amounts and timing remain public, as in ERC-5564 generally.
- **Gas dust.** Sweeps leave gas-refund dust of about 0.000002 HYPE on Elysium, because unused gas headroom is refunded to the stealth address.
- **Gas allowance linkage.** Token payments need a HYPE gas allowance from the sender. If the sender omits it, collecting the tokens requires funding the stealth address, which can link it to the funder.
- **Visible extension bytes.** The SHADE metadata extension (`SHD` + version + 8-byte tag) is visible on-chain. It reveals that the payment carried an invoice tag, but not which invoice it was.
