#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
cargo build --locked --manifest-path geo/Cargo.toml --release --target wasm32-unknown-unknown
node_modules/.bin/wasm-opt geo/target/wasm32-unknown-unknown/release/atlas_burin.wasm \
  -Oz --strip-debug --strip-dwarf --llvm-nontrapping-fptoint-lowering \
  --llvm-memory-copy-fill-lowering --signext-lowering -o geo/burin.wasm
