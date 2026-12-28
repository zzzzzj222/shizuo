#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
DEST="${1:-$PWD/build}"
mkdir -p "$DEST"
OUT="$DEST/拾作.app"
if [[ -e "$OUT" ]]; then
  echo '目标已存在。请先选择另一个输出目录。' >&2
  exit 1
fi
TEMP=$(mktemp -d)
trap 'rm -rf "$TEMP"' EXIT
APP="$TEMP/拾作.app"
mkdir -p "$APP/Contents/MacOS" "$APP/Contents/Resources"
cp Info.plist "$APP/Contents/Info.plist"
cp -R UI "$APP/Contents/Resources/"
swift Tools/make-icon.swift UI/logo.svg "$APP/Contents/Resources/AppIcon.icns"
swiftc -O -whole-module-optimization -swift-version 5 -target arm64-apple-macos14.0 ./*.swift -o "$APP/Contents/MacOS/Shizuo"
codesign -s - --force --identifier local.shizuo.mac "$APP"
codesign --verify --strict "$APP"
mv "$APP" "$OUT"
echo "已生成 $OUT"
