#!/usr/bin/env bash
# Fetch the pinned tools into .tools/. Only needed to change the engine or the
# models: the built files are in public/, so the game runs without any of this.
#   npm run setup             Blood compiler and WASI SDK, for the engine
#   npm run setup -- --all    also wgpu-native, for Bloodshot models
set -euo pipefail
cd "$(dirname "$0")/.."
shot=c3226e3b375bb0b9acabe508093c81f6b97066c8
compiler=f3fc22cb0beab5bef698feaf274a7d472deb61af
home=.tools/bloodshot
mkdir -p .tools/wasm-kit
if [[ ! -d "$home/.git" ]]; then
  git init --quiet "$home"
  git -C "$home" remote add origin https://github.com/anomalyco/bloodshot.git
  git -C "$home" fetch --depth=1 origin "$shot"
  git -C "$home" checkout --quiet --detach FETCH_HEAD
fi
[[ $(git -C "$home" rev-parse HEAD) == "$shot" ]] || { echo "Bloodshot is not at $shot" >&2; exit 1; }
[[ $(cat "$home/scripts/BLOOD_SHA") == "$compiler" ]] || { echo "Bloodshot expects another Blood" >&2; exit 1; }
(cd "$home" && ./scripts/install-toolchain.sh --no-pkg)

case "$(uname -sm)" in
  'Linux x86_64') host=x86_64-linux sum=92848e3c1e3ba924d88489232ab916af7e7ff143ae9dd5f0e437ee0ba4e88d72 ;;
  'Linux aarch64') host=arm64-linux sum=9f80f1cf1a9fcbcd205a9ac1f0a73b3e979b1f21a91838969429a4fd6401c76d ;;
  'Darwin arm64') host=arm64-macos sum=257b6c4cf1fa06006418c59e7c53a5ccf7d7020a8f18698ddef5550c17db3109 ;;
  'Darwin x86_64') host=x86_64-macos sum=6499bc021cfe4d9130505ea54e3fa2334c994db8839051fb400eefbbe55f3b52 ;;
  *) echo "No pinned WASI SDK for this machine. Set BLOOD_CC and BLOOD_WASM_LD yourself." >&2; exit 1 ;;
esac
kit=.tools/wasm-kit/wasi-sdk-35.0-$host
if [[ ! -x "$kit/bin/wasm-ld" ]]; then
  file=.tools/wasm-kit/wasi-sdk-35.tar.gz
  curl -fsSL --retry 3 "https://github.com/WebAssembly/wasi-sdk/releases/download/wasi-sdk-35/wasi-sdk-35.0-$host.tar.gz" -o "$file"
  if command -v sha256sum >/dev/null; then echo "$sum  $file" | sha256sum --check --quiet; else echo "$sum  $file" | shasum -a 256 --check --quiet; fi
  tar -xzf "$file" -C .tools/wasm-kit
fi

if [[ ${1:-} == --all && ! -d .tools/wgpu-29/include ]]; then
  [[ $(uname -sm) == 'Linux x86_64' ]] || { echo "Set WGPU_HOME to a wgpu-native 29 build for this machine." >&2; exit 1; }
  curl -fsSL --retry 3 https://github.com/gfx-rs/wgpu-native/releases/download/v29.0.1.1/wgpu-linux-x86_64-release.zip -o .tools/wgpu.zip
  echo "95a4d90c071005a98d03eab348beaa6b07e16eb00d1dcdb9f8348f75eb97ec5a  .tools/wgpu.zip" | sha256sum --check --quiet
  mkdir -p .tools/wgpu-29 && unzip -q -o .tools/wgpu.zip -d .tools/wgpu-29
fi
tools/blood --version
