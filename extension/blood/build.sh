#!/bin/sh
# Build the tweed Blood core to WebAssembly and embed it for the content script.
set -eu
cd "$(dirname "$0")"
export PATH="/opt/homebrew/opt/lld/bin:$HOME/.blood/bin:$PATH"

blood load .
blood test .
blood check
blood lint
blood build tweed_blood.main --target wasm32-unknown-unknown --emit cdylib -o tweed.wasm
printf 'globalThis.__TWEED_WASM_BASE64__ = "%s";\n' "$(base64 -i tweed.wasm | tr -d '\n')" > ../tweed-wasm.js
