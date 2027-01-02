# Sealpad seal format, version 1

Everything needed to make or check a seal without Sealpad's code. Once coins exist under
version 1 its rules never change; any change gets a new version tag.

"Base58" is the Bitcoin and Solana alphabet `123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz`
(no `0`, `O`, `I`, `l`), with each leading zero byte written as `1`. "Base64" is RFC 4648
standard base64 with padding.

## 1. Launch record

UTF-8 bytes of one JSON object, with no byte order mark and no whitespace between tokens, with
exactly these keys in this order. Every value is a string.

| Key | Value |
| --- | --- |
| `v` | `sealpad-record-v1` |
| `name` | Coin name, 1 to 32 UTF-8 bytes |
| `ticker` | Ticker, 1 to 10 UTF-8 bytes |
| `supply` | Whole tokens, decimal digits, no leading zero, at most 18446744073709. Always `1000000000` for pump.fun |
| `creator` | Creator wallet, base58 of 32 bytes |
| `publicKey` | ML-DSA-44 public key, base64 of 1312 bytes |
| `venue` | `pump.fun` or `meteora` |

`name` and `ticker` are in Unicode NFC, have no leading or trailing whitespace, and contain no
character of general category C (control, format, surrogate, private use, unassigned), Zl or Zp.
In strings only `"` and `\` are escaped, as `\"` and `\\`; every other character is written as is.

The mint address is left out because it is not known when the record is signed.

A reader parses the bytes, rebuilds them by these rules, and rejects the record unless the result
is identical. This makes duplicate keys, extra keys and alternative spellings invalid.

## 2. Signature

ML-DSA-44 as in FIPS 204, "pure" mode (`ML-DSA.Sign`, not HashML-DSA), with an **empty context
string**, over the record bytes. The signature is 2420 bytes. Hedged or deterministic signing
are both allowed; a verifier cannot tell them apart.

## 3. Fingerprint

    fingerprint = first 6 characters of base58( SHA-256( signature bytes ) )

The input is the raw 2420 signature bytes, not text. The comparison with the contract address is
case-sensitive: the address must end with the fingerprint.

The fingerprint carries about 33 bits (the first character of a 44-character base58 hash is not
uniform), and finding an address for a given one takes 58^6, about 38 billion, tries on average.
Both are within reach of ordinary hardware. The fingerprint points to a signature; it does not
replace checking it.

## 4. Wallet statement (optional)

After the address is found, the creator wallet signs this text with Ed25519 (Solana
`signMessage`, the raw UTF-8 bytes, no prefix). Lines are joined with a single `\n`, with none at the end.

    Sealpad wallet statement v1

    I control this ML-DSA-44 signing key and used it to seal the coin below.
    Signing this message does not move funds.

    Coin: <mint address, base58>
    Wallet: <creator, base58>
    ML-DSA-44 public key SHA-256: <64 lowercase hex digits, over the 1312 key bytes>

It is published beside the record, not inside it. It covers two gaps in the record alone:

* The record names a wallet, but nothing in it shows that the wallet agreed.
* The record does not name the address, so a published record could be reused for another address
  with the same ending.

## 5. Published file

JSON. Whitespace and key order do not matter here; only the decoded bytes do.

| Key | Value |
| --- | --- |
| `format` | `sealpad-bundle-v1` |
| `record` | base64 of the exact record bytes |
| `signature` | base64 of the 2420 signature bytes |
| `publicKey` | base64 of the 1312 public key bytes |
| `walletSignature` | optional, base58 of the 64-byte signature from section 4 |
| `mint`, `network`, `pool` | optional hints for where to look. Unsigned, so never evidence |

The token's metadata JSON also carries `sealpad.recordSha256`, the SHA-256 of the record bytes in
hex, so a record found anywhere can be matched to the coin.

## 6. Checks

Each gives Pass, Failed or Not checked. Not checked never counts as a pass. The seal is valid only if all
five pass.

1. **Record.** The `record` bytes load and satisfy section 1.
2. **Signature.** Section 2 holds for the published signature, record bytes and public key.
3. **Signer.** The published public key equals the one in the record. If a wallet statement is present it must
   verify for this address, otherwise the step fails. Without one the step can pass, but must say
   the key is not tied to the wallet.
4. **Fingerprint.** The contract address ends with the fingerprint recomputed from the signature.
5. **Solana.** On chain, all of these match the record:
   * the address is an SPL Token or Token-2022 mint with 6 decimals;
   * the name and ticker, from Metaplex metadata or the mint's own metadata extension, exactly;
   * the venue and creator, from the pump.fun bonding curve or the Meteora Dynamic Bonding Curve pool;
   * the supply is no more than recorded. Less is allowed, because tokens can be burned.

   Anything unreadable makes the step Not checked, unless something else already differs. If the venue now lists a
   different *program-derived* address as creator, the original creator is unreadable.

## 7. Test vector

`test/vectors/sealpad-v1.json` holds a private seed, the record, a signature and the
fingerprint `8ZPw9Z`. The key, signature and fingerprint were also confirmed with a separate
implementation (`dilithium-py`, Python `hashlib` and `base58`).
