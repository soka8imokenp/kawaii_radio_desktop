#!/usr/bin/env bash
# Linux yoki WSL2 da x86_64 uchun uchta paket. Imzolash reliz kompyuterida bajariladi.
set -euo pipefail
[[ $(uname -sm) == "Linux x86_64" ]]
src=$(cd "$(dirname "$0")" && pwd)
dist="$(dirname "$src")/dist"
mkdir -p "$dist"
build=$(mktemp -d)
trap 'python3 -c "import shutil,sys; shutil.rmtree(sys.argv[1])" "$build"' EXIT
rsync -a --exclude target --exclude gen "$src/" "$build/"
cd "$build"
export NO_STRIP=true CARGO_TARGET_DIR="$build/target"
cargo tauri build --bundles deb,appimage,rpm --config '{"bundle":{"createUpdaterArtifacts":false}}'
v=$(python3 -c 'import json; print(json.load(open("tauri.conf.json"))["version"])')
cd target/release/bundle
cp deb/*_"$v"_amd64.deb "$dist/KawaiiRadio-${v}_amd64.deb"
cp appimage/*_"$v"_amd64.AppImage "$dist/KawaiiRadio-${v}_amd64.AppImage"
cp rpm/*"$v"*.x86_64.rpm "$dist/KawaiiRadio-${v}.x86_64.rpm"
