#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
temp=$(mktemp -d -t shizuo-app-test)
temp=$(cd "$temp" && pwd -P)
trap 'rm -rf "$temp"' EXIT
home="$temp/shizuo-app-test-home"
root="$home/LibraryFixture"
group="$root/2026-06-28/island/outputs"
app="$temp/拾作.app"
mkdir -p "$group" "$app/Contents/MacOS" "$app/Contents/Resources"
cp -R src/UI "$app/Contents/Resources/"
cp src/Info.plist "$app/Contents/"
plutil -replace CFBundleIdentifier -string "local.shizuo.tests.$(uuidgen)" "$app/Contents/Info.plist"
cp src/UI/logo.svg "$group/版式.svg"
cp src/UI/logo.svg "$group/配色.svg"
printf '%s\n' '# 设计说明' '海鸥飞过栈桥 <img id="unsafe">' > "$group/手记.md"
swiftc -swift-version 5 -target arm64-apple-macos14.0 -D QA src/*.swift Tests/AppSmoke.swift -o "$app/Contents/MacOS/Shizuo"
codesign -s - --force "$app"
for pass in create reopen exitCheck; do
  CFFIXED_USER_HOME="$home" SHIZUO_TEST_PASS="$pass" "$app/Contents/MacOS/Shizuo" -sourcePath "$root"
  if [[ "$pass" == create ]]; then mv "$group/手记.md" "$group/笔记.md"; fi
done
