#!/usr/bin/env bash
# Build the lyrics helper (macOS, Xcode command line tools) into build/kosmik-lyrics.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
mkdir -p "$ROOT/build"
PLIST="$ROOT/build/kosmik-lyrics.plist"
cat > "$PLIST" <<'P'
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>CFBundleIdentifier</key><string>com.kosmik.lyrics</string>
<key>NSMicrophoneUsageDescription</key><string>Recognises the song that is playing, to show its lyrics.</string>
</dict></plist>
P
swiftc -O -suppress-warnings "$ROOT/tools/kosmik-lyrics/kosmik-lyrics.swift" -o "$ROOT/build/kosmik-lyrics" \
  -Xlinker -sectcreate -Xlinker __TEXT -Xlinker __info_plist -Xlinker "$PLIST"
echo "built build/kosmik-lyrics"
