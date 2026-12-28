#!/bin/bash
# macOS universal ilovasi, sayt uchun DMG va yangilash uchun tar.gz.
# Yopiq yangilash kaliti faqat reliz kompyuterida ishlatiladi.
set -euo pipefail
cd "$(dirname "$0")"
version=$(python3 -c 'import json; print(json.load(open("tauri.conf.json"))["version"])')
out=${KR_DIST:-"$(cd .. && pwd)/dist"}
mkdir -p "$out"
out=$(cd "$out" && pwd)
export MACOSX_DEPLOYMENT_TARGET=12.0
export CARGO_TARGET_DIR=${CARGO_TARGET_DIR:-"$PWD/target"}
target="$CARGO_TARGET_DIR/universal-apple-darwin/release"
name="Kawaii Radio.app"
prefix="KawaiiRadio-$version-universal"
if [[ ${KR_LOCAL_TEST:-0} != 1 ]]; then
  : "${APPLE_SIGNING_IDENTITY:?Developer ID Application sertifikati kerak}"
  : "${KR_NOTARY_PROFILE:?notarytool uchun Keychain profili kerak}"
fi
for f in ui/*.js; do node --check "$f"; done
host=$(rustc -vV | awk '/^host: / {print $2}')
cargo test --locked --release --target "$host" --features tauri/custom-protocol
cargo build --locked --release --features tauri/custom-protocol --target aarch64-apple-darwin --target x86_64-apple-darwin
mkdir -p "$target"
lipo -create "$CARGO_TARGET_DIR"/{aarch64,x86_64}-apple-darwin/release/kawaii-radio -output "$target/kawaii-radio"
if [[ -n ${TAURI_CLI_JS:-} ]]; then cli=(node "$TAURI_CLI_JS"); else cli=(cargo tauri); fi
"${cli[@]}" bundle --target universal-apple-darwin --bundles app --ci
stage=$(mktemp -d "$out/.stage-XXXXXXXX")
mkdir "$stage/disk" "$stage/verify" "$stage/mount"
app="$stage/disk/$name"
dmg="$stage/$prefix.dmg"
archive="$stage/$prefix.app.tar.gz"
ditto "$target/bundle/macos/$name" "$app"
ln -s /Applications "$stage/disk/Applications"
[[ "$(plutil -extract CFBundleShortVersionString raw "$app/Contents/Info.plist")" == "$version" ]]
[[ "$(plutil -extract CFBundleIdentifier raw "$app/Contents/Info.plist")" == uz.kawaii.radio.desk ]]
archs=$(lipo -archs "$app/Contents/MacOS/kawaii-radio")
[[ " $archs " == *" arm64 "* && " $archs " == *" x86_64 "* ]]
if [[ ${KR_LOCAL_TEST:-0} == 1 ]]; then
  codesign --force --sign - --timestamp=none "$app"
else
  codesign --force --options runtime --timestamp --sign "$APPLE_SIGNING_IDENTITY" "$app"
  ditto -c -k --keepParent "$app" "$stage/submit.zip"
  xcrun notarytool submit "$stage/submit.zip" --keychain-profile "$KR_NOTARY_PROFILE" --wait
  xcrun stapler staple "$app"
  spctl --assess --type execute "$app"
fi
codesign --verify --deep --strict --all-architectures "$app"
COPYFILE_DISABLE=1 tar -czf "$archive" -C "$stage/disk" "$name"
tar -xzf "$archive" -C "$stage/verify"
codesign --verify --deep --strict --all-architectures "$stage/verify/$name"
hdiutil create -volname "Kawaii Radio" -srcfolder "$stage/disk" -fs HFS+ -format UDZO "$dmg"
if [[ ${KR_LOCAL_TEST:-0} != 1 ]]; then
  codesign --timestamp --sign "$APPLE_SIGNING_IDENTITY" "$dmg"
  xcrun notarytool submit "$dmg" --keychain-profile "$KR_NOTARY_PROFILE" --wait
  xcrun stapler staple "$dmg"
  xcrun stapler validate "$dmg"
fi
hdiutil verify "$dmg" >/dev/null
hdiutil attach -readonly -nobrowse -mountpoint "$stage/mount" "$dmg"
trap 'hdiutil detach "$stage/mount"' EXIT
codesign --verify --deep --strict --all-architectures "$stage/mount/$name"
cmp "$stage/mount/$name/Contents/MacOS/kawaii-radio" "$stage/verify/$name/Contents/MacOS/kawaii-radio"
hdiutil detach "$stage/mount"
trap - EXIT
mv "$dmg" "$archive" "$out/"
if [[ -n ${KR_PREVIEW_DIR:-} ]]; then ditto "$app" "$KR_PREVIEW_DIR/$name"; fi
python3 -c 'import shutil,sys; shutil.rmtree(sys.argv[1])' "$stage"
cd "$out"
checks="$prefix.sha256"
if [[ ${KR_LOCAL_TEST:-0} == 1 ]]; then checks="$prefix.local.sha256"; fi
shasum -a 256 "$prefix.dmg" "$prefix.app.tar.gz" > "$checks"
shasum -a 256 -c "$checks"
