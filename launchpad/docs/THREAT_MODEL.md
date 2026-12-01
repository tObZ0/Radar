# Threat model

The privacy property is **unlinkability between a deposit and a launch, within the pool's anonymity set**. It is not anonymity, and it is not hiding the launch.

## What an ordinary chain observer learns

| Visible | Not visible |
| --- | --- |
| Every deposit: funding wallet, pool, time, commitment | Which deposit funded which launch (1-of-N among earlier, still-unspent deposits in the pool) |
| Every launch: all parameters, bond, lock, identity, payout, relayer, nullifier, time | The funding wallet of a launch |
| All launches signed by one identity (by design) | The note secret or the identity key |
| Payout movements after release | Anything letting them spend, redirect or front-run a note |

## Trusted components and assumptions

| Component | Trusted for | If malicious or compromised |
| --- | --- | --- |
| Semaphore v4 trusted setup | Soundness | Forged spends → theft from the pool. **Privacy is unaffected** (Groth16 is zero-knowledge regardless) |
| Our contracts | Custody and correctness | **Unaudited.** Bugs could lose funds. Audit before mainnet value |
| Relayer | Liveness only | Can censor, delay or log IP and timing. Can't steal, change parameters or raise its fee (all bound in the proof and signature) |
| RPC provider | Liveness and data | Sees IP and reads. False data → failed transactions, not loss (relayer and contract re-verify) |
| Web app build and browser | Secret handling | A malicious build could exfiltrate notes. Self-host for high value |
| Elysium sequencer (Nitro) | Ordering and inclusion | Sees transactions pre-inclusion and could censor them. Front-running is harmless because proofs are bound to the relayer and parameters |

## Deanonymization vectors and mitigations

| Vector | Risk | Mitigation in product |
| --- | --- | --- |
| Timing correlation | Deposit then launch shortly after | Warnings under the configured minimum note age (24 h default) and under 3 later deposits. Users are advised to wait longer |
| Small anonymity set | Few deposits = weak cover | Pool sizes shown everywhere. Fixed denominations concentrate deposits into 3 pools |
| Amounts | Unique amounts link deposits | Fixed denominations. The launch only reveals which pool was used |
| Gas funding | Funding the deployer or identity links you | The identity never needs gas. The relayer pays and is reimbursed from the note. Release is permissionless and relayed for free |
| Withdrawal patterns | Payout → primary wallet | Fresh payout per launch. Warnings in the UI. Payout keys held in the vault |
| RPC metadata | IP plus "which note am I checking" | The app downloads whole pools and matches locally, never querying by commitment or nullifier. Docs recommend your own node or a separate network path |
| Relayer metadata | IP and timing | No logs and no IP storage (operator promise). `referrerPolicy: no-referrer`, `credentials: omit`. Any relayer is usable, including over Tor |
| Identity reuse | Links launches together | Explicit choice. One-click rotation |
| Payout = connected wallet | Direct link | The review step warns about it |
| Browser fingerprinting / shared session | Same browser for deposit and launch | Docs: use separate profiles or networks for the high-value case |
| Off-chain signals | Socials, names, writing | Out of scope. Documented |
| Root-window correlation | Proving against a just-replaced root narrows the window | 1-hour window. Proofs normally use the current root |

## Abuse considerations

The pool can only be spent into launches (no withdraw-to-address), so it is not a general-purpose mixer. Funds leave only as a bond refund to a payout after a lock of 7 days or more, as liquidity (swap-able by anyone), or as a relayer fee. Operators of a public deployment should still assess regulatory exposure in their jurisdiction. An association-set design (privacy pools) is the natural extension for screening deposits.
