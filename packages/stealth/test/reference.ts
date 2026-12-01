/** Thin typed wrapper over the ScopeLift reference implementation, used as a test oracle only. */
// @ts-expect-error -- the SDK's published types resolve extension-less paths; runtime import is fine under Vite.
import * as sdk from "@scopelift/stealth-address-sdk";
import { hexToBytes, type Hex } from "viem";

const S1 = 1;

export const ref = {
  generateKeysFromSignature: (sig: Hex) =>
    sdk.generateKeysFromSignature(sig) as { spendingPublicKey: Hex; spendingPrivateKey: Hex; viewingPublicKey: Hex; viewingPrivateKey: Hex },
  generateStealthAddress: (uri: string, ephemeralPrivateKey: Hex) =>
    // The SDK silently replaces a 0x-prefixed ephemeral key with a random one (noble v2 rejects the
    // prefix in isValidPrivateKey), so hand it raw bytes.
    sdk.generateStealthAddress({ stealthMetaAddressURI: uri, schemeId: S1, ephemeralPrivateKey: hexToBytes(ephemeralPrivateKey) }) as { stealthAddress: Hex; ephemeralPublicKey: Hex; viewTag: Hex },
  computeStealthKey: (a: { ephemeralPublicKey: Hex; spendingPrivateKey: Hex; viewingPrivateKey: Hex }) =>
    sdk.computeStealthKey({ ...a, schemeId: S1 }) as Hex,
  checkStealthAddress: (a: { ephemeralPublicKey: Hex; spendingPublicKey: Hex; userStealthAddress: Hex; viewingPrivateKey: Hex; viewTag: Hex }) =>
    sdk.checkStealthAddress({ ...a, schemeId: S1 }) as boolean,
  buildMetadataForETH: (a: { viewTag: Hex; amount: bigint }) => sdk.buildMetadataForETH(a) as Hex,
  buildMetadataForERC20: (a: { viewTag: Hex; tokenAddress: Hex; amount: bigint }) => sdk.buildMetadataForERC20(a) as Hex,
};
