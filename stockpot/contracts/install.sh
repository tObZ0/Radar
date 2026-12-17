#!/usr/bin/env bash
# Installs pinned Solidity dependencies into lib/ (not committed).
set -euo pipefail
cd "$(dirname "$0")"
forge install foundry-rs/forge-std@v1.18.0 --no-git
forge install OpenZeppelin/openzeppelin-contracts@v5.1.0 --no-git
