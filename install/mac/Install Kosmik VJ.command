#!/bin/bash
# Kosmik VJ Pack for Resolume Arena (macOS): copies the plugins into Arena's "Extra Effects" folder, the compositions
# into "Compositions" and the Hercules MIDI preset into "Shortcuts/MIDI". A file it would replace is first copied to
# "Kosmik backups/<date>". Run it again to update. Nothing else on the Mac is changed.
cd "$(dirname "$0")" || exit 1
HERE="$PWD"
ARENA="$HOME/Documents/Resolume Arena"
BACKUP="$ARENA/Kosmik backups/$(date +%Y-%m-%d_%H%M%S)"

finish() {
  echo
  read -r -p "Press Return to close this window. " _
  exit "$1"
}

if ! ls "$HERE"/plugins/Kosmik.bundle >/dev/null 2>&1; then
  echo "The plugins are not next to this installer. Unzip the download first (double-click the zip),"
  echo "then run the installer inside the unzipped folder."
  finish 1
fi

if pgrep -xq Arena; then
  echo "Resolume Arena is running. Quit Arena first, then run this again."
  finish 1
fi

# Files from a downloaded zip are quarantined; clear the flag so Arena may load the plugins.
xattr -dr com.apple.quarantine "$HERE" 2>/dev/null

install_into() {  # install_into DEST FILE...: back up what would be replaced, then copy
  local dest="$1"; shift
  mkdir -p "$dest" || return 1
  local f name
  for f in "$@"; do
    [ -e "$f" ] || continue
    name=$(basename "$f")
    if [ -e "$dest/$name" ]; then
      mkdir -p "$BACKUP" && cp -R "$dest/$name" "$BACKUP/" || return 1
      rm -rf "$dest/$name"
    fi
    cp -R "$f" "$dest/" || return 1
  done
}

echo "Installing into \"$ARENA\""
if ! install_into "$ARENA/Extra Effects" "$HERE"/plugins/*.bundle; then
  echo "Copying the plugins failed. Is the folder \"$ARENA/Extra Effects\" writable?"
  finish 1
fi
install_into "$ARENA/Compositions" "$HERE"/composition/*.avc
install_into "$ARENA/Shortcuts/MIDI" "$HERE"/midi/*.xml
xattr -dr com.apple.quarantine "$ARENA/Extra Effects/"Kosmik*.bundle 2>/dev/null

echo
echo "Done. Installed:"
ls -d "$ARENA/Extra Effects/"Kosmik*.bundle | sed 's|.*/||'
[ -d "$BACKUP" ] && echo "Your previous files are in \"$BACKUP\"."
echo
echo "Next: start Resolume Arena and follow the guide that came with this folder."
finish 0
