#!/bin/bash
# Takes LinacOS away and puts the settings back as they were before install.sh.
set -euo pipefail
id=linacos@ndhuy05
data=${XDG_DATA_HOME:-$HOME/.local/share}
config=${XDG_CONFIG_HOME:-$HOME/.config}
cache=${XDG_CACHE_HOME:-$HOME/.cache}
before=$data/linacos/before

if [ "$(id -u)" = 0 ]; then
    echo "Run this as yourself, without sudo." >&2
    exit 1
fi

drop() {
    gsettings set org.gnome.shell "$1" "$(gsettings get org.gnome.shell "$1" | sed "s/'$2'\(, \)\?//; s/, \]/]/")"
}
own() {
    gsettings --schemadir "$data/gnome-shell/extensions/$id/schemas" "$1" org.gnome.shell.extensions.linacos "${@:2}" 2>/dev/null || true
}
# LinacOS notes here that it took the place of Ubuntu's dock.
dock=$(own get other-dock)
drop enabled-extensions $id
drop disabled-extensions $id
[ "$dock" != true ] || drop disabled-extensions ubuntu-dock@ubuntu.com

if [ -f "$before" ]; then
    dark=
    [ "$(gsettings get org.gnome.desktop.interface color-scheme)" != "'prefer-dark'" ] || dark=-dark
    while read -r schema key value; do
        # Light or dark may have been switched since.
        if [[ $key = *-theme && $value = "'Yaru"* ]]; then
            value=${value%\'}
            value=${value%-dark}$dark\'
        fi
        gsettings set "$schema" "$key" "$value" || echo "Could not put back $key, its app may be gone." >&2
    done < "$before"
fi
for v in 3 4; do
    css=$config/gtk-$v.0/gtk.css
    rm -f "$config/gtk-$v.0/linacos.css"
    if [ -f "$css" ]; then
        sed -i --follow-symlinks '/^@import url("linacos.css");$/d' "$css"
        [ -s "$css" ] || [ -L "$css" ] || rm "$css"
    fi
    rmdir "$config/gtk-$v.0" 2>/dev/null || true
done
icons=$data/icons
# Without LinacOS all icons are the person's own.
if [ -d "$data/linacos" ]; then
    for name in folder{,-documents,-download,-music,-open,-pictures,-publicshare,-remote,-templates,-videos} inode-directory user-desktop user-home; do
        rm -f "$icons"/Yaru-blue{,-dark}/*/places/$name.svg
    done
    rm -f "$icons"/Yaru/scalable/{actions/{open-menu,view-more,view-list,document-open-recent},places/{folder-documents,folder-download},org.gnome.Nautilus/network-computer,ui/pan-down}-symbolic.svg
    find -H "$icons"/Yaru{,-blue,-blue-dark} -type d -empty -delete 2>/dev/null || true
    for name in Yaru Yaru-blue Yaru-blue-dark; do
        if [ -d "$data/linacos/icons/$name" ]; then
            mkdir -p "$icons/$name"
            cp -a --update=none "$data/linacos/icons/$name/." "$icons/$name/"
        fi
    done
    rmdir "$icons" 2>/dev/null || true
fi
# The shell lets go of the extension before its files leave.
sleep 1
own reset-recursively
rm -rf "$data/gnome-shell/extensions/$id" "$data/fonts/linacos" "$data/linacos" "$cache/linacos"
"$(dirname "${BASH_SOURCE[0]}")/firefox.sh" --remove || echo "Firefox kept its look." >&2

if [ -e /usr/share/gdm/dconf/95-linacos ]; then
    echo "The login screen still has its look. Take that away with: sudo ./login-screen.sh --remove"
fi
echo "LinacOS is gone. Log out and in again to be sure everything is as before."
