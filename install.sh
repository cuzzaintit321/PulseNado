#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
if [[ $(id -u) == 0 ]]; then echo "Run as your desktop user." >&2; exit 1; fi
if ! /usr/bin/python3 -c 'import gi,psutil; gi.require_version("WebKit","6.0"); gi.require_version("Adw","1"); gi.require_version("Gtk","4.0")' 2>/dev/null; then
  sudo dnf install python3-gobject python3-psutil gtk4 libadwaita webkitgtk6.0 openssh-clients
fi
base="$HOME/.local/share"
dest="$base/pulsenado"
app=io.github.cuzzaintit321.PulseNado
install -d "$dest" "$base/applications" "$HOME/.local/bin"
install -m644 collector.py pulse.py index.html app.js style.css icon.svg "$dest/"
cat > "$HOME/.local/bin/pulsenado" <<'LAUNCH'
#!/bin/sh
exec /usr/bin/python3 "$HOME/.local/share/pulsenado/pulse.py" "$@"
LAUNCH
chmod 755 "$HOME/.local/bin/pulsenado"
cat > "$base/applications/$app.desktop" <<DESKTOP
[Desktop Entry]
Type=Application
Name=PulseNado
Comment=Monitor CPU, memory, storage and network activity
Exec="$HOME/.local/bin/pulsenado"
Icon=$dest/icon.svg
Terminal=false
Categories=System;Monitor;
Keywords=cpu;memory;processes;network;
DESKTOP
echo 'PulseNado installed. Open it from Activities.'
