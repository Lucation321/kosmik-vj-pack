#!/bin/bash
# Build the release zips for friends from a CI run's plugins.
#
# Usage: tools/make_release.sh RUN_ID [OUT_DIR]
#   RUN_ID   a successful run of the "build" workflow (gh run list); its Windows and Mac plugins are downloaded
#   OUT_DIR  default dist/release-v<VERSION>
# Writes kosmik-vj-pack-v<VERSION>-windows.zip and -mac.zip: plugins, composition (regenerated from the manifests),
# MIDI preset, installer, START HERE.txt, controller map, licences. Needs gh, python3, zip, ditto (macOS).
set -euo pipefail
cd "$(dirname "$0")/.."
ROOT="$PWD"
RUN="${1:?usage: tools/make_release.sh RUN_ID [OUT_DIR]}"
VER=$(tr -d '[:space:]' < VERSION)
SHORT="v${VER%.0}"                      # 0.1.0 -> v0.1
OUT="${2:-$ROOT/dist/release-$SHORT}"
NAME="Kosmik VJ Pack $SHORT"
TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT

SHA=$(gh run view "$RUN" --json headSha,conclusion -q 'select(.conclusion=="success") | .headSha')
[ -n "$SHA" ] || { echo "run $RUN did not succeed"; exit 1; }
[ "$SHA" = "$(git rev-parse HEAD)" ] || echo "note: run $RUN built ${SHA:0:7}, this checkout is $(git rev-parse --short HEAD)"
gh run download "$RUN" -n kosmik-plugins-windows -D "$TMP/win-plugins"
gh run download "$RUN" -n kosmik-plugins-mac -D "$TMP/mac-dl"
ditto -x -k "$TMP/mac-dl/kosmik-plugins-mac.zip" "$TMP/mac-dl"

python3 -I -B tools/make_composition.py "$TMP/Kosmik Themes.avc" >/dev/null

common() {  # common DIR: the files both zips share
  local d="$1"
  mkdir -p "$d/composition" "$d/midi" "$d/licences"
  cp "$TMP/Kosmik Themes.avc" "$d/composition/"
  cp "midi/Kosmik Hercules.xml" "$d/midi/"
  cp "midi/README.md" "$d/midi/Controller map.md"
  cp LICENSE "$d/LICENSE.txt"
  cp assets/fonts/OFL-*.txt "$d/licences/"
  cp third_party/ffgl/LICENSE.md "$d/licences/FFGL-SDK-BSD-3.txt"
  cp assets/liquid/LICENSE.txt "$d/licences/studio-hdri-CC0.txt"
  printf 'Kosmik VJ Pack %s\ncommit %s\n' "$VER" "$SHA" > "$d/VERSION.txt"
}

rm -rf "$OUT"; mkdir -p "$OUT"

W="$TMP/win/$NAME"
common "$W"
mkdir -p "$W/plugins"
cp "$TMP/win-plugins/"*.dll "$W/plugins/"
cp "install/windows/Install Kosmik VJ.bat" "$W/"
cp "install/START HERE.txt" "$W/"
# Windows wants CRLF in the batch file and the text files people open in Notepad.
for f in "$W/Install Kosmik VJ.bat" "$W/START HERE.txt" "$W/VERSION.txt" "$W/LICENSE.txt" "$W/licences/"*.txt; do
  perl -pi -e 's/\r?\n/\r\n/' "$f"
done
(cd "$TMP/win" && zip -qrX "$OUT/kosmik-vj-pack-$SHORT-windows.zip" "$NAME")

M="$TMP/mac/$NAME"
common "$M"
mkdir -p "$M/plugins"
cp -R "$TMP/mac-dl/kosmik-plugins-mac/"*.bundle "$M/plugins/"
cp "install/mac/Install Kosmik VJ.command" "install/START HERE.txt" "$M/"
chmod +x "$M/Install Kosmik VJ.command"
ditto -c -k --norsrc --keepParent "$M" "$OUT/kosmik-vj-pack-$SHORT-mac.zip"

ls -la "$OUT"
