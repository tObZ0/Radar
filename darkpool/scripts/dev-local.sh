#!/usr/bin/env bash
# Local DARKPOOL stack (DEV-MOCK): anvil → contracts → api/matcher/relayer/indexer → web.
# Requires: foundry (anvil, forge), Postgres (DATABASE_URL), pnpm install done.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
DEV="$ROOT/.dev"; mkdir -p "$DEV"
export PATH="$HOME/.foundry/bin:$PATH"
export DATABASE_URL="${DATABASE_URL:-postgres://darkpool:darkpool@127.0.0.1:5432/darkpool}"
RPC="http://127.0.0.1:8545"

pkill -f "anvil --port 8545" 2>/dev/null || true
anvil --port 8545 --chain-id 31337 --block-time 1 --silent > "$DEV/anvil.log" 2>&1 &
for i in $(seq 1 50); do cast block-number --rpc-url "$RPC" >/dev/null 2>&1 && break; sleep 0.2; done

# Matcher keys (dev only; in production generate inside the enclave / secret manager).
KEYS="$(cd "$ROOT/services/server" && pnpm -s keygen)"
export MATCHER_SEED="$(echo "$KEYS" | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>console.log(JSON.parse(s).secret.MATCHER_SEED))')"
export MATCHER_SIGNER_KEY="$(echo "$KEYS" | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>console.log(JSON.parse(s).secret.MATCHER_SIGNER_KEY))')"
MATCHER_SIGNER="$(echo "$KEYS" | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>console.log(JSON.parse(s).public.MATCHER_SIGNER))')"
MATCHER_ENC_KEY="$(echo "$KEYS" | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>console.log(JSON.parse(s).public.MATCHER_ENC_KEY))')"

# anvil account #0 deploys; #9 relays. Public dev keys only.
DEPLOYER_PK=0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80
export RELAYER_PRIVATE_KEY=0x2a871d0798f97d79848a013d4936a73bf4cc922c825d33c1cf7073dff6d409c6
(cd "$ROOT/contracts" && MATCHER_SIGNER="$MATCHER_SIGNER" MATCHER_ENC_KEY="$MATCHER_ENC_KEY" \
  forge script script/Deploy.s.sol --rpc-url "$RPC" --broadcast --private-key "$DEPLOYER_PK" --slow > "$DEV/deploy.log" 2>&1)
echo "contracts deployed: $(cat "$ROOT/contracts/deployments/31337.json" | tr -d '\n' | head -c 200)…"

export CHAIN_ID=31337 RPC_URL="$RPC" BATCH_MS=1000 API_PORT=8787
cd "$ROOT/services/server"
pnpm -s migrate
for role in api matcher relayer indexer; do
  pnpm -s "$role" > "$DEV/$role.log" 2>&1 &
  echo "$role started (pid $!)"
done
echo "services up. logs in $DEV"
