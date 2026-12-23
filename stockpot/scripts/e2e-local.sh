#!/usr/bin/env bash
# End-to-end on a local anvil chain with a mock Zcash wallet:
#   deploy -> launch a token -> trade from three wallets -> one holder registers a sealed shielded address
#   -> advance an hour -> sniper buys -> keeper runs once
# and checks: the round settled the pot to the ZEC desk, only the registered loyal holder was paid (shielded, via
# the mock wallet), the unregistered holder is still owed, the sniper got nothing, and the ZEC receipt is on-chain.
set -euo pipefail
cd "$(dirname "$0")/.."
RPC=http://127.0.0.1:8545
WORK=$(mktemp -d)
# anvil's well-known dev keys (public, test-only)
PK0=0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80
A1=0x70997970C51812dc3A010C7d01b50e0d17dc79C8; K1=0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d
A2=0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC; K2=0x5de4111afa1a4b94908f83103eb1f1706367c2e68ca870fc3fb9a804cdab365a
A3=0x90F79bf6EB2c4f870365E785982E1f101E93b906; K3=0x7c852118294e51e653712a81e05800f419141751be58f605c371e15141b007a6
DESK=0x15d34AAf54267DB7D7c367839AAf71A00a2C6A65 # anvil account 4: the ZEC payout desk's Robinhood Chain address

anvil --silent --port 8545 & ANVIL=$!
MOCK_ZCASH_LOG=$WORK/payments.jsonl pnpm --silent --filter @stockpot/keeper exec tsx src/dev/mock-zcash.ts & ZC=$!
trap 'kill $ANVIL $ZC 2>/dev/null; rm -rf "$WORK"' EXIT
sleep 3

KEYS=$(pnpm --silent --filter @stockpot/keeper desk-keygen)
DESK_PUB=$(echo "$KEYS" | grep ^DESK_ENCRYPTION_KEY= | cut -d= -f2)
DESK_PRIV=$(echo "$KEYS" | grep ^DESK_PRIVATE_KEYS= | cut -d= -f2-)

OUT=$(cd contracts && PAYOUT_DESK=$DESK DESK_ENCRYPTION_KEY=$DESK_PUB forge script script/DeployLocal.s.sol --rpc-url $RPC --private-key $PK0 --broadcast 2>&1)
addr() { echo "$OUT" | grep -E "^\s+$1 " | awk '{print $2}'; }
VAULT=$(addr StockpotVault); PAD=$(addr StockpotLaunchpad); REG=$(addr ShieldedAddressRegistry)
echo "vault=$VAULT launchpad=$PAD registry=$REG"

PARAMS="(\"Relay Network\",\"RELAY\",\"ipfs://relay\",$A1,500,$A1,7776000,31536000)"
cast send -q --rpc-url $RPC --private-key $PK0 $PAD "launch((string,string,string,address,uint16,address,uint64,uint64),uint256)" "$PARAMS" 0
TOKEN=$(cast call --rpc-url $RPC $PAD "allTokens(uint256)(address)" 0)
echo "token=$TOKEN"

cast send -q --rpc-url $RPC --private-key $K1 $PAD "buy(address,uint256)" $TOKEN 0 --value 1ether
cast send -q --rpc-url $RPC --private-key $K2 $PAD "buy(address,uint256)" $TOKEN 0 --value 0.5ether

# A1 adds a shielded address (sealed exactly as the Rewards page does); A2 never does
read -r ZADDR SEALED < <(pnpm --silent --filter @stockpot/keeper exec tsx src/dev/seal.ts $DESK_PUB $A1 --sample)
cast send -q --rpc-url $RPC --private-key $K1 $REG "setShieldedAddress(bytes)" $SEALED
echo "A1 registered $ZADDR"

cast rpc --rpc-url $RPC evm_increaseTime 3700 >/dev/null; cast rpc --rpc-url $RPC evm_mine >/dev/null
# A3 snipes right before the round: must get nothing
cast send -q --rpc-url $RPC --private-key $K3 $PAD "buy(address,uint256)" $TOKEN 0 --value 2ether
POT=$(cast call --rpc-url $RPC $VAULT "potBalance(address)(uint256)" $TOKEN | awk '{print $1}')
DESK_BEFORE=$(cast balance --rpc-url $RPC $DESK)
echo "pot before round: $POT"

RPC_URL=$RPC CHAIN_ID=31337 LAUNCHPAD=$PAD VAULT=$VAULT REGISTRY=$REG KEEPER_PRIVATE_KEY=$PK0 ONCE=true CONFIRMATIONS=0 \
  DESK_PRIVATE_KEYS=$DESK_PRIV ZCASH_RPC_URL=http://127.0.0.1:18232 ZCASH_FROM=mock-desk-account ZEC_PER_ETH=12.5 \
  LEDGER_PATH=$WORK/ledger.json pnpm --silent --filter @stockpot/keeper start

ROUNDS=$(cast call --rpc-url $RPC $VAULT "roundCount(address)(uint256)" $TOKEN)
DESK_AFTER=$(cast balance --rpc-url $RPC $DESK)
ZAT=$(cast call --rpc-url $RPC $VAULT "totalZecPaidZat(address)(uint256)" $TOKEN | awk '{print $1}')
echo "rounds=$ROUNDS desk +$(python3 -c "print(($DESK_AFTER-$DESK_BEFORE)/1e18)") ETH, receipt total $ZAT zat"
echo "mock zcash payments:"; cat $WORK/payments.jsonl
node -e '
const l = require(process.argv[1]).entries;
const by = (a) => l.filter((e) => e.holder.toLowerCase() === a.toLowerCase());
const [a1, a2, a3] = process.argv.slice(2);
const ok = by(a1).every((e) => e.status === "paid") && by(a1).length === 1 && by(a2).every((e) => e.status === "owed") && by(a2).length === 1 && by(a3).length === 0;
console.log("ledger:", l.map((e) => `${e.holder.slice(0, 6)} ${e.status}`).join(", "));
process.exit(ok ? 0 : 1);
' $WORK/ledger.json $A1 $A2 $A3 || { echo "E2E FAIL (ledger)"; exit 1; }
PAID_TO=$(node -e 'const fs=require("fs");const p=fs.readFileSync(process.argv[1],"utf8").trim().split("\n").map(JSON.parse);console.log(p.length===1?p[0].address:"bad")' $WORK/payments.jsonl)
[ "$ROUNDS" = "1" ] && [ "$(python3 -c "print($DESK_AFTER-$DESK_BEFORE)")" = "$POT" ] && [ "$PAID_TO" = "$ZADDR" ] && [ "$ZAT" != "0" ] \
  && echo "E2E PASS" || { echo "E2E FAIL"; exit 1; }
