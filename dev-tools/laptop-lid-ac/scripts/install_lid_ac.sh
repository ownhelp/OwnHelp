#!/usr/bin/env bash
# Install the lid-on-AC policy so the stack keeps serving with the lid closed while plugged in.
#
#   sudo bash scripts/install_lid_ac.sh            install the logind drop-in
#   sudo bash scripts/install_lid_ac.sh --remove   remove it again
#
# This only touches /etc/systemd/logind.conf.d/ownhelp-lid-ac.conf. It does not restart
# systemd-logind (that can end your desktop session); reboot or run the printed command.
set -euo pipefail

if [[ $EUID -ne 0 ]]; then
    echo "Run as root: sudo bash $0 [--remove]" >&2
    exit 1
fi

SRC="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)/deployment/systemd/ownhelp-lid-ac.conf"
DEST_DIR="/etc/systemd/logind.conf.d"
DEST="${DEST_DIR}/ownhelp-lid-ac.conf"

if [[ "${1:-}" == "--remove" ]]; then
    rm -f "$DEST"
    echo "Removed $DEST"
else
    [[ -f "$SRC" ]] || { echo "Missing $SRC" >&2; exit 1; }
    install -d -m 0755 "$DEST_DIR"
    install -m 0644 "$SRC" "$DEST"
    echo "Installed $DEST"
fi

echo
echo "Apply it with a reboot, or (saves nothing, may end your session):"
echo "    sudo systemctl restart systemd-logind"
