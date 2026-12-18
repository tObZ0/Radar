/**
 * The only place a private key exists. Loaded from the signer's own environment; never
 * written to the database, never returned by any endpoint, never visible to the web app or AI.
 */
import * as bitcoin from "bitcoinjs-lib";
import * as ecc from "@bitcoinerlab/secp256k1";
import { ECPairFactory, type ECPairInterface } from "ecpair";

bitcoin.initEccLib(ecc);
const ECPair = ECPairFactory(ecc);

export type SignerNetwork = "mainnet" | "testnet" | "signet" | "regtest";
export const networkOf = (n: SignerNetwork) => (n === "mainnet" ? bitcoin.networks.bitcoin : n === "regtest" ? bitcoin.networks.regtest : bitcoin.networks.testnet);

export type AddressType = "p2tr" | "p2wpkh";

export class TreasuryKey {
  readonly address: string;
  readonly output: Uint8Array;
  private readonly tweaked: ECPairInterface | null;
  constructor(
    private readonly pair: ECPairInterface,
    readonly type: AddressType,
    readonly network: SignerNetwork,
  ) {
    const net = networkOf(network);
    if (type === "p2tr") {
      const internal = bitcoin.toXOnly(pair.publicKey);
      const p = bitcoin.payments.p2tr({ internalPubkey: internal, network: net });
      this.address = p.address!;
      this.output = p.output!;
      this.tweaked = pair.tweak(bitcoin.crypto.taggedHash("TapTweak", internal));
    } else {
      const p = bitcoin.payments.p2wpkh({ pubkey: pair.publicKey, network: net });
      this.address = p.address!;
      this.output = p.output!;
      this.tweaked = null;
    }
  }

  static fromWif(wif: string, type: AddressType, network: SignerNetwork) {
    return new TreasuryKey(ECPair.fromWIF(wif, networkOf(network)), type, network);
  }
  static random(type: AddressType, network: SignerNetwork) {
    return new TreasuryKey(ECPair.makeRandom({ network: networkOf(network) }), type, network);
  }

  /** Input fields needed to spend one of this key's outputs. */
  inputFields(valueSats: bigint) {
    return this.type === "p2tr"
      ? { witnessUtxo: { script: this.output, value: valueSats }, tapInternalKey: bitcoin.toXOnly(this.pair.publicKey) }
      : { witnessUtxo: { script: this.output, value: valueSats } };
  }

  signAll(psbt: bitcoin.Psbt) {
    const signer = this.type === "p2tr" ? this.tweaked! : this.pair;
    psbt.signAllInputs(signer);
    psbt.finalizeAllInputs();
  }
}
