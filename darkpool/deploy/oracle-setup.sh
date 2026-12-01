#!/usr/bin/env bash
# DARKPOOL one-command server setup for an Oracle Cloud "Always Free" Ubuntu VM (ARM or x86).
#   curl -fsSL https://raw.githubusercontent.com/tObZ0/Radar/claude/funny-heisenberg-wm36ij/darkpool/deploy/oracle-setup.sh | bash
# Safe to re-run: it never overwrites existing keys or passwords.
set -euo pipefail
BRANCH="claude/funny-heisenberg-wm36ij"
SRC="$HOME/darkpool-src"
say() { printf '\n\033[1;35m==> %s\033[0m\n' "$*"; }

say "1/6 Installing Docker"
if ! command -v docker >/dev/null 2>&1; then
  curl -fsSL https://get.docker.com | sudo sh
fi
sudo systemctl enable --now docker >/dev/null 2>&1 || true

say "2/6 Opening ports 80 and 443 in the VM firewall"
for p in 80 443; do
  sudo iptables -C INPUT -p tcp --dport "$p" -j ACCEPT 2>/dev/null || sudo iptables -I INPUT 1 -p tcp --dport "$p" -j ACCEPT
done
if command -v netfilter-persistent >/dev/null 2>&1; then sudo netfilter-persistent save >/dev/null 2>&1 || true; fi

say "3/6 Downloading DARKPOOL"
if [ -d "$SRC/.git" ]; then git -C "$SRC" pull --ff-only; else git clone --depth 1 -b "$BRANCH" https://github.com/tObZ0/Radar.git "$SRC"; fi
cd "$SRC/darkpool/deploy"
mkdir -p env && chmod 700 env

say "4/6 Writing configuration"
IP="$(curl -fsS https://checkip.amazonaws.com | tr -d '[:space:]')"
DOMAIN="${IP//./-}.sslip.io"
if [ ! -f env/postgres.env ]; then
  PW="$(openssl rand -hex 24)"
  printf 'POSTGRES_USER=darkpool\nPOSTGRES_PASSWORD=%s\nPOSTGRES_DB=darkpool\n' "$PW" > env/postgres.env
  printf 'CHAIN_ID=99901\nRPC_URL=https://rpc.elysium.kinetiq.xyz\nDATABASE_URL=postgres://darkpool:%s@postgres:5432/darkpool\nBATCH_MS=1000\n' "$PW" > env/common.env
fi
[ -f env/api.env ] || printf 'API_HOST=0.0.0.0\nAPI_PORT=8787\nCORS_ORIGIN=*\n' > env/api.env
printf 'API_DOMAIN=%s\n' "$DOMAIN" > env/caddy.env
chmod 600 env/*.env

say "5/6 Building services (first run takes a few minutes)"
sudo docker compose build

if [ ! -f env/matcher.env ]; then
  say "Generating matcher and relayer keys (secrets stay on this server)"
  sudo docker compose run --rm --no-deps --user root -v "$PWD/env:/envout" --entrypoint node keygen \
    --import tsx src/bin/provision.ts /envout > /tmp/darkpool-public.json
  sudo chmod 600 env/matcher.env env/relayer.env
fi

say "6/6 Starting DARKPOOL"
sudo docker compose up -d

API="https://$DOMAIN"
for i in $(seq 1 30); do curl -fsS "$API/health" >/dev/null 2>&1 && break; sleep 5; done
echo
echo "================================================================"
echo " DARKPOOL services are running."
echo " API: $API   (health: $(curl -fsS "$API/health" 2>/dev/null || echo 'starting…'))"
echo
echo " Send these PUBLIC values to Claude (they are safe to share):"
cat /tmp/darkpool-public.json 2>/dev/null || echo " (keys already existed; see the earlier output, or ask Claude)"
echo " API_URL: $API"
echo
echo " Also send ~0.05 HYPE (Elysium mainnet) to RELAYER_ADDRESS above; it pays settlement gas."
echo " Never share env/matcher.env or env/relayer.env."
echo "================================================================"
