/** ERC-5564 Announcer ABI (canonical singleton). */
export const erc5564AnnouncerAbi = [
  {
    type: "event",
    name: "Announcement",
    anonymous: false,
    inputs: [
      { name: "schemeId", type: "uint256", indexed: true },
      { name: "stealthAddress", type: "address", indexed: true },
      { name: "caller", type: "address", indexed: true },
      { name: "ephemeralPubKey", type: "bytes", indexed: false },
      { name: "metadata", type: "bytes", indexed: false },
    ],
  },
  {
    type: "function",
    name: "announce",
    stateMutability: "nonpayable",
    inputs: [
      { name: "schemeId", type: "uint256" },
      { name: "stealthAddress", type: "address" },
      { name: "ephemeralPubKey", type: "bytes" },
      { name: "metadata", type: "bytes" },
    ],
    outputs: [],
  },
] as const;

/** ERC-6538 Stealth Meta-Address Registry ABI (canonical singleton). */
export const erc6538RegistryAbi = [
  { type: "error", name: "ERC6538Registry__InvalidSignature", inputs: [] },
  {
    type: "event",
    name: "StealthMetaAddressSet",
    anonymous: false,
    inputs: [
      { name: "registrant", type: "address", indexed: true },
      { name: "schemeId", type: "uint256", indexed: true },
      { name: "stealthMetaAddress", type: "bytes", indexed: false },
    ],
  },
  {
    type: "event",
    name: "NonceIncremented",
    anonymous: false,
    inputs: [
      { name: "registrant", type: "address", indexed: true },
      { name: "newNonce", type: "uint256", indexed: false },
    ],
  },
  { type: "function", name: "DOMAIN_SEPARATOR", stateMutability: "view", inputs: [], outputs: [{ name: "", type: "bytes32" }] },
  { type: "function", name: "ERC6538REGISTRY_ENTRY_TYPE_HASH", stateMutability: "view", inputs: [], outputs: [{ name: "", type: "bytes32" }] },
  { type: "function", name: "incrementNonce", stateMutability: "nonpayable", inputs: [], outputs: [] },
  { type: "function", name: "nonceOf", stateMutability: "view", inputs: [{ name: "registrant", type: "address" }], outputs: [{ name: "", type: "uint256" }] },
  {
    type: "function",
    name: "registerKeys",
    stateMutability: "nonpayable",
    inputs: [
      { name: "schemeId", type: "uint256" },
      { name: "stealthMetaAddress", type: "bytes" },
    ],
    outputs: [],
  },
  {
    type: "function",
    name: "registerKeysOnBehalf",
    stateMutability: "nonpayable",
    inputs: [
      { name: "registrant", type: "address" },
      { name: "schemeId", type: "uint256" },
      { name: "signature", type: "bytes" },
      { name: "stealthMetaAddress", type: "bytes" },
    ],
    outputs: [],
  },
  {
    type: "function",
    name: "stealthMetaAddressOf",
    stateMutability: "view",
    inputs: [
      { name: "registrant", type: "address" },
      { name: "schemeId", type: "uint256" },
    ],
    outputs: [{ name: "", type: "bytes" }],
  },
] as const;

/** Minimal ERC-20 ABI used by SHADE (metadata, balances, transfers). */
export const erc20Abi = [
  { type: "function", name: "name", stateMutability: "view", inputs: [], outputs: [{ type: "string" }] },
  { type: "function", name: "symbol", stateMutability: "view", inputs: [], outputs: [{ type: "string" }] },
  { type: "function", name: "decimals", stateMutability: "view", inputs: [], outputs: [{ type: "uint8" }] },
  { type: "function", name: "balanceOf", stateMutability: "view", inputs: [{ name: "owner", type: "address" }], outputs: [{ type: "uint256" }] },
  {
    type: "function",
    name: "transfer",
    stateMutability: "nonpayable",
    inputs: [
      { name: "to", type: "address" },
      { name: "amount", type: "uint256" },
    ],
    outputs: [{ type: "bool" }],
  },
  {
    type: "event",
    name: "Transfer",
    anonymous: false,
    inputs: [
      { name: "from", type: "address", indexed: true },
      { name: "to", type: "address", indexed: true },
      { name: "value", type: "uint256", indexed: false },
    ],
  },
] as const;
