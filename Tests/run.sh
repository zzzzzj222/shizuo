#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
temp=$(mktemp -d -t shizuo-index-test)
temp=$(cd "$temp" && pwd -P)
trap 'rm -rf "$temp"' EXIT
swiftc -swift-version 5 src/Library.swift src/Lettering.swift src/Profiles.swift Tests/main.swift -o "$temp/test"
mkdir "$temp/shizuo-index-test-home"
CFFIXED_USER_HOME="$temp/shizuo-index-test-home" "$temp/test"
