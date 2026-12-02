#!/usr/bin/env bash
# Build the Kosmik plugins for macOS (universal: Apple Silicon + Intel) with the Xcode command line tools.
# Usage: plugin/build_mac.sh [--dev] [--install]
#   --dev      live shader reload from this repo's visuals/ folder (for development only, never for releases)
#   --install  copy the bundles into ~/Documents/Resolume Arena/Extra Effects (restart Arena to load them)
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
SDK="$ROOT/third_party/ffgl/source/lib"
OUT="$ROOT/build/mac"
DEV=0; INSTALL=0
for a in "$@"; do case "$a" in --dev) DEV=1 ;; --install) INSTALL=1 ;; esac; done
python3 "$ROOT/tools/embed_shaders.py"
mkdir -p "$OUT"
DEFS=(-DTARGET_OS_MAC=1 -DNDEBUG=1)
[ "$DEV" = 1 ] && DEFS+=("-DKOSMIK_DEV_DIR=\"$ROOT/visuals\"")
build() {  # $1 = source file stem, $2 = bundle name
  local B="$OUT/$2.bundle"
  mkdir -p "$B/Contents/MacOS"   # binary and Info.plist are overwritten below
  clang++ -std=c++17 -O2 -arch arm64 -arch x86_64 -mmacosx-version-min=12.0 -bundle \
    -Wno-deprecated-declarations -I"$SDK" -I"$ROOT/plugin/src" "${DEFS[@]}" \
    "$ROOT/plugin/src/$1.cpp" "$SDK/FFGLSDK.cpp" \
    -framework OpenGL -framework Carbon -framework AppKit -o "$B/Contents/MacOS/$2"
  cat > "$B/Contents/Info.plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>CFBundleDevelopmentRegion</key><string>English</string>
<key>CFBundleExecutable</key><string>$2</string>
<key>CFBundleIdentifier</key><string>com.kosmik.ffgl.$1</string>
<key>CFBundleInfoDictionaryVersion</key><string>6.0</string>
<key>CFBundlePackageType</key><string>BNDL</string>
<key>CFBundleVersion</key><string>0.1</string>
</dict></plist>
PLIST
  codesign --force --sign - "$B" >/dev/null
  echo "built $B ($(lipo -archs "$B/Contents/MacOS/$2"))"
}
build Kosmik "Kosmik"
build KosmikLook "Kosmik Look"
build KosmikRouter "Kosmik Router"
build KosmikFX "Kosmik FX"
if [ "$INSTALL" = 1 ]; then
  DEST="$HOME/Documents/Resolume Arena/Extra Effects"
  mkdir -p "$DEST"
  for b in "Kosmik" "Kosmik Look" "Kosmik Router" "Kosmik FX"; do
    # ditto replaces the bundle's files in place (no recursive delete needed)
    ditto "${OUT:?}/$b.bundle" "${DEST:?}/$b.bundle"
  done
  echo "installed into $DEST (restart Arena)"
fi
