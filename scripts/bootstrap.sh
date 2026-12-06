#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
if ! command -v xcodegen >/dev/null; then
  command -v brew >/dev/null || { echo "Install Homebrew first: https://brew.sh"; exit 1; }
  brew install xcodegen
fi
xcodegen generate
echo "Generated Chalchitra.xcodeproj. Open it with: open Chalchitra.xcodeproj"
