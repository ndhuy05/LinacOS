#!/bin/bash
# Gives the login screen the look of LinacOS, with the wallpaper of the person who runs this.
#   sudo ./login-screen.sh            adds it, or updates it
#   sudo ./login-screen.sh --remove   takes it away again
set -euo pipefail
here=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
id=linacos@ndhuy05
share=/usr/local/share
settings=/usr/share/gdm/dconf/95-linacos
# For everybody who has not chosen a scale, and at the login screen nobody has.
scale=/etc/xdg/monitors.xml

# A rescue console has no sudo, but must be able to take it away.
if [ "$(id -u)" != 0 ] || { [ -z "${SUDO_USER:-}" ] && [ "${1:-}" != --remove ]; }; then
    echo "The login screen belongs to the whole computer. Run this with sudo." >&2
    exit 1
fi

remove() {
    # Only the one put there by this script.
    if cmp -s "$scale" "$share/linacos/monitors.xml"; then
        rm "$scale"
    fi
    rm -rf "$settings" "$share/gnome-shell/extensions/$id" "$share/linacos" "$share/fonts/linacos"
}
if [ "${1:-}" = --remove ]; then
    remove
    rm -rf "$share/linacos.new"
    echo "The login screen is Ubuntu's own again from the next start of the computer."
    exit
fi

version=$(gnome-shell --version 2>/dev/null | awk '{print int($3)}' || true)
if [ "$version" != 50 ] || [ ! -d /usr/share/gdm/dconf ]; then
    echo "This needs GNOME 50 and its login screen, which come with Ubuntu 26.04. Nothing was changed." >&2
    exit 1
fi

them() {
    runuser -u "$SUDO_USER" -- "$@"
}
# sudo hides which desktop this is, and with it Ubuntu's own wallpaper.
theirs() {
    them env HOME="$(getent passwd "$SUDO_USER" | cut -d: -f6)" \
        XDG_RUNTIME_DIR="/run/user/$(id -u "$SUDO_USER")" XDG_CURRENT_DESKTOP=ubuntu:GNOME \
        gsettings get "$1" "$2" 2>/dev/null | sed "s/^['\"]//; s/['\"]\$//"
}

umask 022
# The look that is there stays until the new one is whole.
new=$share/linacos.new
rm -rf "$new"
mkdir -p "$new/fonts"
cp -r "$here/$id" "$new/"
cp "$here"/fonts/* "$new/fonts/"
chmod -R u=rwX,go=rX "$new"
glib-compile-schemas "$new/$id/schemas"
remove
mkdir -p "$share/gnome-shell/extensions" "$share/linacos" "$share/fonts"
mv "$new/$id" "$share/gnome-shell/extensions/"
mv "$new/fonts" "$share/fonts/linacos"
rmdir "$new"
fc-cache -f "$share/fonts/linacos"

# A copy, because the login screen may not look into anybody's folders.
key=picture-uri
[ "$(theirs org.gnome.desktop.interface color-scheme)" != prefer-dark ] || key=picture-uri-dark
picture=$(theirs org.gnome.desktop.background $key)
picture=${picture#file://}
picture=$(printf '%b' "${picture//%/\\x}")
wallpaper=
# Read as that person, so that nothing only root may see ends up where everybody can.
if [ "${picture##*.}" != xml ] && them test -f "$picture" && them cat -- "$picture" > "$share/linacos/wallpaper"; then
    wallpaper=file://$share/linacos/wallpaper
else
    echo "Your wallpaper is not a single picture, so the login screen gets a plain colour."
fi
screens=$(getent passwd "$SUDO_USER" | cut -d: -f6)/.config/monitors.xml
if [ -e "$scale" ]; then
    echo "$scale is there already, so the login screen keeps the scale that it sets."
elif them test -f "$screens" && them cat -- "$screens" > "$share/linacos/monitors.xml"; then
    cp "$share/linacos/monitors.xml" "$scale"
fi
clock=24h
[ "$(theirs org.gnome.desktop.interface clock-format)" != 12h ] || clock=12h

cat > "$settings" <<END
[org/gnome/shell]
enabled-extensions=['$id']

[org/gnome/desktop/interface]
clock-format='$clock'

[com/ubuntu/login-screen]
background-picture-uri='$wallpaper'
background-repeat='no-repeat'
background-size='cover'
END
# The login screen does not start with settings that cannot be read.
if ! dconf compile "$share/linacos/check" /usr/share/gdm/dconf; then
    remove
    echo "The settings of the login screen could not be read, so everything was put back." >&2
    exit 1
fi
rm "$share/linacos/check"

echo "Done. You see it the next time you start the computer."
