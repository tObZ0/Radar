# Architecture

## Components

```
 funding wallet ──deposit(commitment)──▶ ShieldedPool (1 / 10 / 100 HYPE)
                                              │  spend(proof, digest)  [only Launchpad]
 browser: note + identity key                 ▼
   ├─ rebuild LeanIMT from Deposit events   Launchpad ──deploy──▶ LaunchDeployer ──▶ LaunchToken + LaunchPair
   ├─ sign EIP-712 Launch (identity key)      │  custody: bond (HYPE), 100% LP shares, dev allocation
   └─ Semaphore proof (message = digest) ──▶ relayer ──launch(...)──▶ Launchpad
                                              │
                         release (after unlock, permissionless) ──▶ payout address
                         earlyExit (identity-signed, before unlock) ──▶ bond → holder compensation
```

| Layer | Path | Responsibility |
| --- | --- | --- |
| Contracts | `contracts/src` | All custody, verification and enforcement. No owner, no admin, no upgrades |
| SDK | `sdk/src` | Chain config, note format, EIP-712 types, proof wrapper, ABIs, tree reader |
| Relayer | `relayer/src` | Untrusted transaction submitter: validate → simulate → price → submit → track |
| Indexing | `web/src/lib/*` + RPC logs | Reads launches and pool events directly from chain (no trusted indexer). Relayer job status is kept in Postgres |
| Web | `web/src/app` | 10 pages. Proving and signing happen in the browser |

## Identities

* **Funding wallet**: any EOA; only calls `deposit`.
* **Note**: a Semaphore v4 identity (Baby Jubjub key). The commitment `Poseidon(pubkey)` goes on-chain at deposit. The nullifier `Poseidon(hash(scope), secret)` with `scope = pool address` appears on spend.
* **Launch identity**: a secp256k1 key that only signs EIP-712 data. It has nonces on-chain (`identityNonce`), never transacts, and serves as the persistent pseudonym.
* **Payout address**: receives everything at release. By default a fresh key generated in the vault.

## Launch authorization (no new cryptography)

1. `digest = EIP712("NocturneLaunchpad","1", chainId, launchpad).hash(Launch{name,symbol,totalSupply,devAllocationBps,bondAmount,lockDuration,payout,identity,identityNonce,pool,relayer,relayerFee,deadline})`
2. `signature = ECDSA_sign(identityKey, digest)`
3. `proof = Semaphore.prove(note, group(pool leaves), message = uint256(digest), scope = uint256(pool))`
4. `Launchpad.launch(config, auth, proof, signature)` checks, in order: `msg.sender == auth.relayer`, deadline, config bounds, `identityNonce`, the ECDSA signer, then `pool.spend(proof, digest)`. The pool checks that the root is known (current, or replaced < 1 h ago), the nullifier is unspent, and the Groth16 proof is valid against `[root, nullifier, hash(digest), hash(scope)]`.

Replay protection: the nullifier is single-use per pool (on-chain), the identity nonce increments per action, the deadline is bounded, the relayer de-duplicates by nullifier, and the EIP-712 domain binds chain ID and contract.

## Splitting the note

`note = bond + liquidity + relayerFee`, with `bond ≥ 10% of note`, `liquidity ≥ 25% of note`. The note size is fixed per pool, so amounts never vary between deposits.

## Bond mechanism

The Launchpad mints the full token supply to itself:
* `supply × (1 − devBps)` plus `liquidity` HYPE go into the new `LaunchPair`. LP shares are minted **to the Launchpad**.
* `supply × devBps` (≤ 10%) stays in the Launchpad.
* `bond` HYPE stays in the Launchpad.

| Action | When | Who | Effect |
| --- | --- | --- | --- |
| `release(id)` | `now ≥ unlockAt` | anyone | LP shares, dev allocation and bond → payout |
| `earlyExit(id, …, sig)` | `now < unlockAt` | relayer named in the identity signature | remove all LP, send HYPE side → payout (minus fee), **burn** token side + dev allocation, bond → compensation pool |
| `claimCompensation(id, amt)` | after slash | any holder | burn `amt`, receive `amt × bond ÷ circulatingAtSlash` (capped by the remaining pool) |

There is no other code path that moves LP shares, the bond or the allocation. Unauthorized early withdrawal is impossible by construction. The only early path is the slashing one.

## LaunchPair

A minimal x·y=k pool (0.30% fee), native HYPE ↔ token, with internal reserve accounting (donations can't move the price) and `MINIMUM_LIQUIDITY` sent to `0xdead`. It is its own LP token. A fuzz test checks that `k` never decreases and that reserves are always backed by balances.

## Relayer

* Stateless with respect to secrets: it never sees notes or identity keys.
* `POST /v1/launch`: parse and validate types → check that the relayer is bound in the authorization and the pool is known → `eth_estimateGas` (full on-chain simulation, so a failing proof or nullifier costs nothing) → require `relayerFee ≥ gas × gasPrice × (1 + margin)` → reserve a dedupe key (nullifier) → submit serially → track the receipt and decode `LaunchCreated`.
* Also `/v1/early-exit`, `/v1/release` (free), `/v1/quote`, `/v1/info`, `/v1/jobs/:id`.
* Postgres table `relay_jobs` holds only public data: id, kind, status, tx hash, launch id, error, dedupe key. It stores no IPs or bodies, and the server logs nothing per request.
* Anyone can run a relayer. The user's proof is bound to the relayer they chose.

## Extensibility

`LaunchDeployer` is separate from the Launchpad. A new launch template (a different token standard, curve or vesting) is a new deployer plus a new Launchpad version reusing the same pools. Pools accept a single immutable spender, so new versions need new pools, which keeps old notes' guarantees unchanged.
