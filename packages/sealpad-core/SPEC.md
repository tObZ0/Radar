# Sealpad seal format, version 3

Everything needed to make or check a seal without Sealpad's code. Once coins exist under
version 3 its rules never change; any change gets a new version tag. Versions 1 and 2 tied a seal to
a coin through a six-character address ending. Version 3 names the address in the signed record
instead. No coin was launched under the earlier versions, and a version 3 reader rejects them.

"Base58" is the Bitcoin and Solana alphabet `123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz`
(no `0`, `O`, `I`, `l`), with each leading zero byte written as `1`. "Base64" is RFC 4648
standard base64 with padding.

## 1. Launch record

UTF-8 bytes of one JSON object, with no byte order mark and no whitespace between tokens, with
exactly these keys in this order. Every value is a string.

| Key | Value |
| --- | --- |
| `v` | `sealpad-record-v3` |
| `name` | Coin name, 1 to 32 UTF-8 bytes |
| `ticker` | Ticker, 1 to 10 UTF-8 bytes |
| `supply` | Whole tokens, decimal digits, no leading zero, at most 18446744073709. Always `1000000000` for pump.fun |
| `creator` | Creator wallet, base58 of 32 bytes |
| `mint` | Contract address, base58 of 32 bytes |
| `publicKey` | The public key of section 2, base64 of 1312 or 1344 bytes |
| `venue` | `pump.fun` or `meteora` |

`name` and `ticker` are in Unicode NFC, have no leading or trailing whitespace, and contain no
character of general category C (control, format, surrogate, private use, unassigned), Zl or Zp.
In strings only `"` and `\` are escaped, as `\"` and `\\`; every other character is written as is.

A reader parses the bytes, rebuilds them by these rules, and rejects the record unless the result
is identical. This makes duplicate keys, extra keys and alternative spellings invalid.

## 2. Signatures

Every seal has an ML-DSA-44 signature over the record bytes. The creator can add an SLH-DSA one.

| Order | Scheme | Public key | Signature | |
| --- | --- | --- | --- | --- |
| 1 | ML-DSA-44 (FIPS 204) | 1312 bytes | 2420 bytes | always |
| 2 | SLH-DSA-SHA2-128s (FIPS 205) | 32 bytes | 7856 bytes | optional |

Where there are two, "public key" and "signature" in this document mean the two values joined in that order, with
nothing between them: 1344 and 10276 bytes. The length of the public key says which
schemes apply, and **every** one of them must verify. Any other length is invalid.

Both use "pure" mode (`ML-DSA.Sign` and `slh_sign`, not the pre-hash variants) with an **empty context
string**. Hedged or deterministic signing are both allowed; a verifier cannot tell them apart.

ML-DSA rests on lattice problems and SLH-DSA only on SHA-256, so with both, breaking one is not
enough to forge the seal. The signed record holds the whole public key, so the second signature cannot be
dropped without failing the Signer check.

## 3. Wallet statement

The creator wallet signs this text with Ed25519 (Solana `signMessage`, the raw UTF-8 bytes, no
prefix). Lines are joined with a single `\n`, with none at the end.

    Sealpad wallet statement v3

    I control this post-quantum signing key and used it to seal the coin below.
    Signing this message does not move funds.

    Coin: <mint>
    Wallet: <creator>
    <schemes> public key SHA-256: <64 lowercase hex digits, over the public key bytes>

`<schemes>` is `ML-DSA-44` or `ML-DSA-44 + SLH-DSA-128s`. The statement is published beside the record. It is
required: anyone can make a key and sign a record that names someone else's wallet and coin.

## 4. Published file

JSON. Whitespace and key order do not matter here; only the decoded bytes do.

| Key | Value |
| --- | --- |
| `format` | `sealpad-bundle-v3` |
| `record` | base64 of the exact record bytes |
| `signature` | base64 of the signature bytes |
| `publicKey` | base64 of the public key bytes |
| `walletSignature` | base58 of the 64-byte signature from section 3 |
| `mint`, `network`, `pool` | optional hints for where to look. Unsigned, so never evidence |

For coins launched on Sealpad the token's metadata JSON also carries `sealpad.recordSha256`, the SHA-256 of the
record bytes in hex. The metadata link on Solana ends in the SHA-256 of that JSON.

## 5. Checks

Each gives Pass, Failed or Not checked. Not checked never counts as a pass. The seal is valid only if all
five pass.

1. **Record.** The `record` bytes load and satisfy section 1.
2. **Signature.** Every signature of section 2 is valid for the published record bytes and public key.
3. **Signer.** The published public key equals the one in the record, and the wallet statement is present and
   valid for the record's creator.
4. **Address.** The contract address being checked is the record's `mint`.
5. **Solana.** On chain, all of these match the record:
   * the address is an SPL Token or Token-2022 mint with 6 decimals;
   * the name and ticker, from Metaplex metadata or the mint's own metadata extension, exactly;
   * the venue and creator, from the pump.fun bonding curve or the Meteora Dynamic Bonding Curve pool;
   * the supply is no more than recorded. Less is allowed, because tokens can be burned.

   Anything unreadable makes the step Not checked, unless something else already differs. If the venue now lists a
   different *program-derived* address as creator, the original creator is unreadable.

The checks do not show *when* a record was signed. A creator can seal a coin after launching it.

## 6. Test vector

`test/vectors/sealpad-v3.json` holds a private seed (32 bytes for ML-DSA-44, then the 48 bytes SK.seed, SK.prf and
PK.seed for SLH-DSA), the record, both signatures, and the wallet statement with its signature. They
were also confirmed with separate implementations (`dilithium-py`, `slh-dsa` and PyNaCl).
