#!/bin/sh
set -eu
cd "$(dirname "$0")"
wasm-pack build --target web --release --out-name desk --out-dir target/web --no-pack -- --locked
mkdir -p ../public/rust-gpu
cp target/web/desk.js target/web/desk.d.ts target/web/desk_bg.wasm target/web/desk_bg.wasm.d.ts ../public/rust-gpu/
