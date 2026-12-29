#!/usr/bin/env bash
# Bloodshot sources -> one glTF scene of named parts.
set -euo pipefail
cd "$(dirname "$0")/.."
root=$PWD
export WGPU_HOME=${WGPU_HOME:-"$root/.tools/wgpu-29"}
src=.tools/bloodshot/src/examples/flagship/onebot
mkdir -p "$src" build
cp bloodshot/onebot/*.blood "$src/"
for f in "$src"/*.blood; do
  [[ -f "bloodshot/onebot/$(basename "$f")" ]] || { echo "Stale source in the Bloodshot checkout: $f" >&2; exit 1; }
done
cd .tools/bloodshot
./scripts/bloodshot build onebot
./target/onebot --export-glb "$root/build/onebot.glb" --at f0
