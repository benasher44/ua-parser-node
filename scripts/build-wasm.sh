#!/bin/sh
# Build the wasm32 artifact that ships inside the package.
#
# Called by `yarn build:wasm` and directly by CI's publish job, so the command
# lives in exactly one place: the publish job has no node_modules and must not
# need them.
set -eu
cd "$(dirname "$0")/.."
cargo build --release --target wasm32-unknown-unknown --manifest-path wasm/Cargo.toml
cp wasm/target/wasm32-unknown-unknown/release/ua_parser_wasm.wasm ./ua-parser.wasm
echo "ua-parser.wasm $(wc -c < ./ua-parser.wasm) bytes"
