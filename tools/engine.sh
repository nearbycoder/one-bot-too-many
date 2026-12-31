#!/usr/bin/env bash
# Content -> tables -> WebAssembly. Native tests use the system compiler; only
# the browser build uses the pinned WASI SDK Clang and LLD.
set -euo pipefail
cd "$(dirname "$0")/.."
sdk=$(echo .tools/wasm-kit/wasi-sdk-33.0-*/bin)
export BLOOD_CC=${BLOOD_CC:-"$PWD/$sdk/clang"} BLOOD_WASM_LD=${BLOOD_WASM_LD:-"$PWD/$sdk/wasm-ld"}
node tools/generate.mjs
mkdir -p public
tools/blood build otm --emit cdylib --target wasm32-unknown-unknown --opt 3 -o ../public/engine.wasm
ls -l public/engine.wasm
