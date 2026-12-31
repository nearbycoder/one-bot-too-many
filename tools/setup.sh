#!/usr/bin/env bash
# Fetch the pinned tools into .tools/. Only needed to change the engine or the
# models: the built files are in public/, so the game runs without any of this.
#   npm run setup             Blood compiler and WASI SDK, for the engine
#   npm run setup -- --all    also wgpu-native, for Bloodshot models
set -euo pipefail
cd "$(dirname "$0")/.."
bash tools/install-blood.sh
mkdir -p .tools/wasm-kit
case "$(uname -sm)" in
  'Linux x86_64') host=x86_64-linux sum=0ba8b5bfaeb2adf3f29bab5841d76cf5318ab8e1642ea195f88baba1abd47bce ;;
  'Linux aarch64') host=arm64-linux sum=4f98ee738c7abb45c81a94d1461fc53cc569d1cd01498951c8184d841a027844 ;;
  'Darwin arm64') host=arm64-macos sum=85c997a2665ead91673b5bb88b7d0df3fc8900df3bfa244f720d478187bbdc78 ;;
  'Darwin x86_64') host=x86_64-macos sum=18f3f201ba9734e6a4455b0b6410690395a55e9ffa9f6f5066f66083a94b93b3 ;;
  *) echo "No pinned WASI SDK for this machine. Set BLOOD_CC and BLOOD_WASM_LD yourself." >&2; exit 1 ;;
esac
kit=.tools/wasm-kit/wasi-sdk-33.0-$host
if [[ ! -x "$kit/bin/wasm-ld" ]]; then
  file=.tools/wasm-kit/wasi-sdk-33.tar.gz
  curl -fsSL --retry 3 "https://github.com/WebAssembly/wasi-sdk/releases/download/wasi-sdk-33/wasi-sdk-33.0-$host.tar.gz" -o "$file"
  if command -v sha256sum >/dev/null; then echo "$sum  $file" | sha256sum --check --quiet; else echo "$sum  $file" | shasum -a 256 --check --quiet; fi
  tar -xzf "$file" -C .tools/wasm-kit
  rm -f "$file"
fi

if [[ ${1:-} != --all ]]; then exit 0; fi
shot=c3226e3b375bb0b9acabe508093c81f6b97066c8
shot_compiler=f3fc22cb0beab5bef698feaf274a7d472deb61af
home=.tools/bloodshot
if [[ ! -d "$home/.git" ]]; then
  git init --quiet "$home"
  git -C "$home" remote add origin https://github.com/anomalyco/bloodshot.git
  git -C "$home" fetch --depth=1 origin "$shot"
  git -C "$home" checkout --quiet --detach FETCH_HEAD
fi
[[ $(git -C "$home" rev-parse HEAD) == "$shot" ]] || { echo "Bloodshot is not at $shot" >&2; exit 1; }
[[ $(cat "$home/scripts/BLOOD_SHA") == "$shot_compiler" ]] || { echo "Bloodshot expects another Blood" >&2; exit 1; }
(cd "$home" && ./scripts/install-toolchain.sh --no-pkg)

if [[ ! -d .tools/wgpu-29/include ]]; then
  [[ $(uname -sm) == 'Linux x86_64' ]] || { echo "Set WGPU_HOME to a wgpu-native 29 build for this machine." >&2; exit 1; }
  curl -fsSL --retry 3 https://github.com/gfx-rs/wgpu-native/releases/download/v29.0.1.1/wgpu-linux-x86_64-release.zip -o .tools/wgpu.zip
  echo "95a4d90c071005a98d03eab348beaa6b07e16eb00d1dcdb9f8348f75eb97ec5a  .tools/wgpu.zip" | sha256sum --check --quiet
  mkdir -p .tools/wgpu-29 && unzip -q -o .tools/wgpu.zip -d .tools/wgpu-29
fi
