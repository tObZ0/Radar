#!/usr/bin/env node
// SHADE — Elysium feasibility verifier (Milestone 1).
//
// Re-checks, against live RPCs, every on-chain fact SHADE depends on:
//   * chain IDs of Elysium mainnet / testnet
//   * presence of the canonical ERC-5564 Announcer, ERC-6538 Registry and Multicall3
//   * that deployed runtime bytecode matches the canonical implementation
//     (fingerprint = sha256 of runtime code with PUSH32 immediates zeroed, because
//      the ERC-6538 registry embeds chain-specific immutables; pinned values are
//      cross-checked in packages/stealth/test/bytecode.test.ts by deploying the
//      canonical creation bytecode to a local EVM)
//   * deployment blocks (used as the scan start block)
//   * eth_getLogs range support and the Announcement events already on chain
//
// Zero dependencies. Usage:
//   node scripts/shade/verify-elysium.mjs
//   ELYSIUM_RPC_URL=... ELYSIUM_TESTNET_RPC_URL=... node scripts/shade/verify-elysium.mjs
// Behind an HTTPS proxy on Node >= 22.21 add NODE_USE_ENV_PROXY=1.

import { createHash } from 'node:crypto'

const NETWORKS = [
  {
    name: 'Elysium mainnet',
    rpc: process.env.ELYSIUM_RPC_URL ?? 'https://rpc.elysium.kinetiq.xyz',
    chainId: 99901,
  },
  {
    name: 'Elysium testnet',
    rpc: process.env.ELYSIUM_TESTNET_RPC_URL ?? 'https://testnet-rpc.elysium.kinetiq.xyz',
    chainId: 99801,
  },
]

// Canonical CREATE2 singletons (ScopeLift reference deployment, same address on every chain).
const CONTRACTS = [
  {
    name: 'ERC5564Announcer',
    address: '0x55649E01B5Df198D18D95b5cc5051630cfD45564',
    fingerprint: 'a0fdc774599c4a211395a8e51c376268a8c13c46e7cb81c5269d5c29269d6196',
  },
  {
    name: 'ERC6538Registry',
    address: '0x6538E6bf4B0eBd30A8Ea093027Ac2422ce5d6538',
    fingerprint: '81c5a18fbb0ad226f880d8259e0bfec87fedb63895165cdb70a004d77f3c1def',
  },
  { name: 'Multicall3', address: '0xcA11bde05977b3631167028862bE2a173976CA11' },
]

// keccak256("Announcement(uint256,address,address,bytes,bytes)")
const ANNOUNCEMENT_TOPIC = '0x5f0eab8057630ba7676c49b4f21a0231414e79474595be8e4c432fbf6bf0f4e7'

let id = 0
async function rpc(url, method, params) {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: ++id, method, params }),
    signal: AbortSignal.timeout(30_000),
  })
  const body = await res.json()
  if (body.error) throw new Error(`${method}: ${JSON.stringify(body.error)}`)
  return body.result
}

const hex = (n) => `0x${n.toString(16)}`

// Same algorithm as bytecodeFingerprint() in packages/stealth/src/bytecode.ts: walk opcodes,
// zero PUSH32 immediates (where immutables live), sha256 the result.
function fingerprint(code) {
  const b = Buffer.from(code.slice(2), 'hex')
  for (let i = 0; i < b.length; i++) {
    const op = b[i]
    if (op >= 0x60 && op <= 0x7f) {
      const n = op - 0x5f
      if (op === 0x7f) b.fill(0, i + 1, Math.min(b.length, i + 1 + n))
      i += n
    }
  }
  return createHash('sha256').update(b).digest('hex')
}

async function deploymentBlock(url, address, head) {
  let lo = 0
  let hi = head
  while (lo < hi) {
    const mid = Math.floor((lo + hi) / 2)
    const code = await rpc(url, 'eth_getCode', [address, hex(mid)])
    if (code.length > 2) hi = mid
    else lo = mid + 1
  }
  return lo
}

function decodeAnnouncement(log) {
  const data = log.data.slice(2)
  const word = (i) => data.slice(i * 64, i * 64 + 64)
  const readBytes = (offsetWord) => {
    const off = parseInt(word(offsetWord), 16) * 2
    const len = parseInt(data.slice(off, off + 64), 16)
    return `0x${data.slice(off + 64, off + 64 + len * 2)}`
  }
  const metadata = readBytes(1)
  const m = metadata.slice(2)
  return {
    block: parseInt(log.blockNumber, 16),
    tx: log.transactionHash,
    schemeId: parseInt(log.topics[1], 16),
    stealthAddress: `0x${log.topics[2].slice(26)}`,
    caller: `0x${log.topics[3].slice(26)}`,
    ephemeralPubKey: readBytes(0),
    viewTag: `0x${m.slice(0, 2)}`,
    selector: `0x${m.slice(2, 10)}`,
    token: m.length >= 50 ? `0x${m.slice(10, 50)}` : null,
    amount: m.length >= 114 ? BigInt(`0x${m.slice(50, 114)}`).toString() : null,
    metadataBytes: m.length / 2,
  }
}

let failures = 0
const check = (ok, msg) => {
  console.log(`  ${ok ? 'PASS' : 'FAIL'}  ${msg}`)
  if (!ok) failures++
}

for (const net of NETWORKS) {
  console.log(`\n== ${net.name} (${net.rpc})`)
  let chainId
  try {
    chainId = parseInt(await rpc(net.rpc, 'eth_chainId', []), 16)
  } catch (e) {
    check(false, `RPC unreachable: ${e.message}`)
    continue
  }
  check(chainId === net.chainId, `eth_chainId = ${chainId} (expected ${net.chainId})`)
  const head = parseInt(await rpc(net.rpc, 'eth_blockNumber', []), 16)
  const block = await rpc(net.rpc, 'eth_getBlockByNumber', ['latest', false])
  console.log(`  INFO  head block ${head}, baseFee ${parseInt(block.baseFeePerGas, 16)} wei`)

  for (const c of CONTRACTS) {
    const code = await rpc(net.rpc, 'eth_getCode', [c.address, 'latest'])
    const deployed = code.length > 2
    if (!deployed) {
      console.log(`  ----  ${c.name} ${c.address}: NOT DEPLOYED`)
      continue
    }
    let line = `${c.name} ${c.address}: deployed (${(code.length - 2) / 2} bytes)`
    if (c.fingerprint) {
      const fp = fingerprint(code)
      check(fp === c.fingerprint, `${line}, bytecode ${fp === c.fingerprint ? 'matches canonical' : `MISMATCH ${fp}`}`)
    } else {
      check(true, line)
    }
    if (c.name !== 'Multicall3') {
      const from = await deploymentBlock(net.rpc, c.address, head)
      console.log(`  INFO  ${c.name} deployment block ${from}`)
      if (c.name === 'ERC5564Announcer') {
        try {
          const logs = await rpc(net.rpc, 'eth_getLogs', [
            { address: c.address, topics: [ANNOUNCEMENT_TOPIC], fromBlock: hex(from), toBlock: hex(head) },
          ])
          check(true, `eth_getLogs over ${head - from} blocks in one request: ${logs.length} announcements`)
          for (const log of logs) console.log('       ', JSON.stringify(decodeAnnouncement(log)))
        } catch (e) {
          console.log(`  INFO  full-range eth_getLogs refused (${e.message.slice(0, 120)}); scanner must chunk`)
        }
      }
    }
  }
}

console.log(failures ? `\n${failures} check(s) failed` : '\nAll checks passed')
process.exit(failures ? 1 : 0)
