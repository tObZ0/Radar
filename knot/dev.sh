#!/usr/bin/env bash
# Local KNOT: starts anvil, deploys the contracts and two test tokens, and serves the website.
set -euo pipefail
cd "$(dirname "$0")"

# First default anvil account. Its key is public: never use it on a real network.
ACCOUNT=0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266

[ -d contracts/node_modules ] || (cd contracts && npm ci --ignore-scripts)
[ -d web/node_modules ] || (cd web && npm ci)

if cast chain-id --rpc-url http://127.0.0.1:8545 >/dev/null 2>&1; then
  echo "Something is already running on port 8545. Stop it first." >&2
  exit 1
fi

anvil --silent &
trap 'kill $(jobs -p) 2>/dev/null || true' EXIT
until cast chain-id --rpc-url http://127.0.0.1:8545 >/dev/null 2>&1; do sleep 0.2; done

touch web/.env.local
(cd contracts && forge script script/DeployLocal.s.sol --rpc-url http://127.0.0.1:8545 \
  --broadcast --unlocked --sender "$ACCOUNT")

echo "Local addresses are in web/.env.local"
if [ "${1:-}" != "--no-web" ]; then
  (cd web && exec node_modules/.bin/vite) &
fi
wait
