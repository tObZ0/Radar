#!/bin/sh
# Rebuild the search module the browser loads. Needs: rustup target add wasm32-unknown-unknown
set -e
cd "$(dirname "$0")"
cargo build --release --lib --target wasm32-unknown-unknown
cp target/wasm32-unknown-unknown/release/sealpad_grind.wasm ../../apps/sealpad/public/sealpad-grind.wasm
