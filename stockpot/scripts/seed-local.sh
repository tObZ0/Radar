#!/usr/bin/env bash
# Seeds a running anvil (port 8545) with Stockpot + three demo projects, trades and one payout round.
# Prints the env vars for web/.env.local. Local devnet only.
set -euo pipefail
cd "$(dirname "$0")/.."
RPC=http://127.0.0.1:8545
PK0=0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80
K=(0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d 0x5de4111afa1a4b94908f83103eb1f1706367c2e68ca870fc3fb9a804cdab365a 0x7c852118294e51e653712a81e05800f419141751be58f605c371e15141b007a6 0x47e179ec197488593b187f80a00eb0da91f1b9d0b13f8733639f19c30a34926a)
A0=0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266

OUT=$(cd contracts && forge script script/DeployLocal.s.sol --rpc-url $RPC --private-key $PK0 --broadcast 2>&1)
addr() { echo "$OUT" | grep -E "^\s+$1 " | awk '{print $2}'; }
VAULT=$(addr StockpotVault); PAD=$(addr StockpotLaunchpad)
NVDA=$(addr NVDA); TSLA=$(addr TSLA); AAPL=$(addr AAPL); MSFT=$(addr MSFT); SPY=$(addr SPY); ETH=0x0000000000000000000000000000000000000000
meta() { echo -n "data:application/json;base64,$(printf '%s' "$1" | base64 -w0)"; }
SIG="launch((string,string,string,address,uint16,address,uint64,uint64,address[],uint16[]),uint256)"
launch() { # name sym json teamBps assets weights
  cast send -q --rpc-url $RPC --private-key $PK0 $PAD "$SIG" "(\"$1\",\"$2\",\"$(meta "$3")\",$A0,$4,$A0,7776000,31536000,$5,$6)" 0
}
launch "Relay Network" RELAY '{"description":"Payments API for onchain merchants. RELAY gives fee discounts and priority settlement to stakers.","category":"Payments","website":"https://example.com"}' 500 "[$NVDA,$TSLA,$ETH]" "[5000,3000,2000]"
launch "Lumen Data" LUMEN '{"description":"Verifiable market data feeds for Robinhood Chain apps. LUMEN pays for queries and secures node operators.","category":"Data","docs":"https://example.com/docs"}' 800 "[$SPY,$AAPL,$MSFT]" "[4000,3000,3000]"
launch "Atlas Agents" ATLAS '{"description":"Autonomous trading agents with on-chain risk limits. ATLAS is spent on agent compute and governs strategy listings.","category":"AI"}' 0 "[$NVDA,$MSFT]" "[7000,3000]"

for i in 0 1 2; do
  T=$(cast call --rpc-url $RPC $PAD "allTokens(uint256)(address)" $i)
  for k in 0 1 2; do cast send -q --rpc-url $RPC --private-key ${K[$k]} $PAD "buy(address,uint256)" $T 0 --value 0.$((3 + i + k))ether; done
done
cast rpc --rpc-url $RPC evm_increaseTime 3700 >/dev/null; cast rpc --rpc-url $RPC evm_mine >/dev/null
RPC_URL=$RPC CHAIN_ID=31337 LAUNCHPAD=$PAD VAULT=$VAULT KEEPER_PRIVATE_KEY=$PK0 ALLOW_UNPROTECTED_SWAPS=true ONCE=true CONFIRMATIONS=0 \
  pnpm --silent --filter @stockpot/keeper start >/dev/null
# more trading after the round so pots are refilling
for i in 0 1 2; do
  T=$(cast call --rpc-url $RPC $PAD "allTokens(uint256)(address)" $i)
  cast send -q --rpc-url $RPC --private-key ${K[3]} $PAD "buy(address,uint256)" $T 0 --value 0.8ether
done
echo "NEXT_PUBLIC_CHAIN_ID=31337"
echo "NEXT_PUBLIC_RPC_URL=$RPC"
echo "NEXT_PUBLIC_LAUNCHPAD=$PAD"
echo "NEXT_PUBLIC_VAULT=$VAULT"
