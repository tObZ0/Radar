#!/usr/bin/env bash
# End-to-end on a local anvil chain: deploy with mock Stock Tokens, launch a project token,
# trade from three wallets, advance an hour, run the keeper once, and check holders got paid.
set -euo pipefail
cd "$(dirname "$0")/.."
RPC=http://127.0.0.1:8545
# anvil's well-known dev keys (public, test-only)
PK0=0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80
PK1=0x59c34d1b1e7d30b4dc6a7bac2ad6c5a9ab9ea0f7c1e0ab5c7b5c50a5a5c8e5a5
A1=0x70997970C51812dc3A010C7d01b50e0d17dc79C8; K1=0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d
A2=0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC; K2=0x5de4111afa1a4b94908f83103eb1f1706367c2e68ca870fc3fb9a804cdab365a
A3=0x90F79bf6EB2c4f870365E785982E1f101E93b906; K3=0x7c852118294e51e653712a81e05800f419141751be58f605c371e15141b007a6

anvil --silent --port 8545 & ANVIL=$!
trap 'kill $ANVIL' EXIT
sleep 2

OUT=$(cd contracts && forge script script/DeployLocal.s.sol --rpc-url $RPC --private-key $PK0 --broadcast 2>&1)
addr() { echo "$OUT" | grep -E "^\s+$1 " | awk '{print $2}'; }
VAULT=$(addr StockpotVault); PAD=$(addr StockpotLaunchpad); NVDA=$(addr NVDA); TSLA=$(addr TSLA)
echo "vault=$VAULT launchpad=$PAD NVDA=$NVDA TSLA=$TSLA"

ZERO=0x0000000000000000000000000000000000000000
PARAMS="(\"Relay Network\",\"RELAY\",\"ipfs://relay\",$A1,500,$A1,7776000,31536000,[$NVDA,$TSLA,$ZERO],[5000,3000,2000])"
cast send -q --rpc-url $RPC --private-key $PK0 $PAD \
  "launch((string,string,string,address,uint16,address,uint64,uint64,address[],uint16[]),uint256)" "$PARAMS" 0
TOKEN=$(cast call --rpc-url $RPC $PAD "allTokens(uint256)(address)" 0)
echo "token=$TOKEN"

cast send -q --rpc-url $RPC --private-key $K1 $PAD "buy(address,uint256)" $TOKEN 0 --value 1ether
cast send -q --rpc-url $RPC --private-key $K2 $PAD "buy(address,uint256)" $TOKEN 0 --value 0.5ether
cast rpc --rpc-url $RPC evm_increaseTime 3700 >/dev/null; cast rpc --rpc-url $RPC evm_mine >/dev/null
# A3 snipes right before the round: must get nothing
cast send -q --rpc-url $RPC --private-key $K3 $PAD "buy(address,uint256)" $TOKEN 0 --value 2ether
POT=$(cast call --rpc-url $RPC $VAULT "potBalance(address)(uint256)" $TOKEN)
echo "pot before round: $POT"

RPC_URL=$RPC CHAIN_ID=31337 LAUNCHPAD=$PAD VAULT=$VAULT KEEPER_PRIVATE_KEY=$PK0 ALLOW_UNPROTECTED_SWAPS=true \
  ONCE=true CONFIRMATIONS=0 pnpm --silent --filter @stockpot/keeper start

for who in A1:$A1 A2:$A2 A3:$A3; do
  n=${who%%:*}; a=${who#*:}
  echo "$n NVDA=$(cast call --rpc-url $RPC $NVDA 'balanceOf(address)(uint256)' $a) TSLA=$(cast call --rpc-url $RPC $TSLA 'balanceOf(address)(uint256)' $a)"
done
ROUNDS=$(cast call --rpc-url $RPC $VAULT "roundCount(address)(uint256)" $TOKEN)
A3N=$(cast call --rpc-url $RPC $NVDA 'balanceOf(address)(uint256)' $A3)
A1N=$(cast call --rpc-url $RPC $NVDA 'balanceOf(address)(uint256)' $A1)
[ "$ROUNDS" = "1" ] && [ "$A3N" = "0" ] && [ "$A1N" != "0" ] && echo "E2E PASS" || { echo "E2E FAIL"; exit 1; }
