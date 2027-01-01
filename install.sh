#!/bin/bash
# Installs LinacOS for the person who runs it. It needs no administrator rights, and uninstall.sh
# puts everything back.
set -euo pipefail
here=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
id=linacos@ndhuy05
data=${XDG_DATA_HOME:-$HOME/.local/share}
config=${XDG_CONFIG_HOME:-$HOME/.config}
before=$data/linacos/before

if [ "$(id -u)" = 0 ]; then
    echo "Run this as yourself, without sudo." >&2
    exit 1
fi
version=$(gnome-shell --version 2>/dev/null | awk '{print int($3)}' || true)
if [ "$version" != 50 ]; then
    echo "LinacOS needs GNOME 50, which comes with Ubuntu 26.04. Here is ${version:-no GNOME at all}." >&2
    exit 1
fi

for css in "$config/gtk-3.0/gtk.css" "$config/gtk-4.0/gtk.css"; do
    if { [ -e "$css" ] || [ -L "$css" ]; } && [ ! -w "$css" ]; then
        echo "$css cannot be written, so app windows would not get their look. Nothing was changed." >&2
        exit 1
    fi
done

echo "Copying the shell"
to=$data/gnome-shell/extensions/$id
# The one that is there stays until the new one is whole.
new=$data/linacos/new
mkdir -p "$data/linacos" "$(dirname "$to")"
rm -rf "$new"
cp -r "$here/$id" "$new"
glib-compile-schemas "$new/schemas"
rm -rf "$to"
mv "$new" "$to"

# The one of the login screen goes when that is taken away.
if [ -z "$(fc-list 'Inter Variable' file | grep -v '^/usr/local/share/fonts/linacos/')" ]; then
    echo "Adding the font Inter"
    mkdir -p "$data/fonts/linacos"
    cp "$here"/fonts/* "$data/fonts/linacos/"
    fc-cache -f "$data/fonts/linacos"
fi

echo "Setting the look"
# Yaru is Ubuntu's own look.
dark=
[ "$(gsettings get org.gnome.desktop.interface color-scheme)" != "'prefer-dark'" ] || dark=-dark
theme=
[ ! -d "/usr/share/themes/Yaru-blue$dark" ] || theme=Yaru-blue$dark
# Icons from another set are the person's own choice.
set=$theme
[[ $(gsettings get org.gnome.desktop.interface icon-theme) = "'Yaru"* ]] || set=
# What there is to set and our value for it. The hot corner goes, as only in a corner of the screen does the
# pointer belong to the menu there. Folders are as large as in Finder.
keys="org.gnome.desktop.wm.preferences button-layout :minimize,maximize,close
org.gnome.desktop.interface font-name Inter Variable 10
org.gnome.desktop.interface gtk-theme $theme
org.gnome.desktop.interface icon-theme $set
org.gnome.desktop.interface accent-color blue
org.gnome.desktop.interface enable-hot-corners false
org.gnome.shell disable-user-extensions
org.gnome.nautilus.icon-view default-zoom-level medium"
touch "$before"
# An update leaves what the person has chosen since.
while read -r schema key ours; do
    if ! grep -q "^$schema $key " "$before" && now=$(gsettings get "$schema" "$key" 2>/dev/null); then
        echo "$schema $key $now" >> "$before"
        [ -z "$ours" ] || gsettings set "$schema" "$key" "$ours"
    fi
done <<< "$keys"

# Our folders lie over Yaru's under the same names, so they stay when dark mode changes the theme.
icons=$data/icons
# Icons that were there under these names come back with uninstall.sh.
if [ ! -d "$data/linacos/icons" ]; then
    rm -rf "$data/linacos/icons.part"
    mkdir "$data/linacos/icons.part"
    # With -H for a folder that is a link, as ours are written through it.
    for name in Yaru Yaru-blue Yaru-blue-dark; do
        [ ! -d "$icons/$name" ] || cp -aH "$icons/$name" "$data/linacos/icons.part/"
    done
    mv "$data/linacos/icons.part" "$data/linacos/icons"
fi
for name in Yaru-blue Yaru-blue-dark; do
    for size in 16x16 24x24 32x32 48x48 256x256; do
        for to in "$icons/$name/$size/places" "$icons/$name/$size@2x/places"; do
            mkdir -p "$to"
            cp --remove-destination "$here"/apps/icons/places/*.svg "$to"
            for same in folder-open inode-directory; do
                cp --remove-destination "$here/apps/icons/places/folder.svg" "$to/$same.svg"
            done
        done
    done
done
cp -r --remove-destination "$here/apps/icons/Yaru" "$icons"

for v in 3 4; do
    css=$config/gtk-$v.0/gtk.css
    mkdir -p "$(dirname "$css")"
    cp "$here/apps/gtk-$v.css" "$config/gtk-$v.0/linacos.css"
    touch "$css"
    # An import only counts at the very top.
    if ! head -n 1 "$css" | awk '/linacos\.css/{f=1} END{exit !f}'; then
        { echo '@import url("linacos.css");'; cat "$css"; } > "$css.part"
        cat "$css.part" > "$css"
        rm "$css.part"
    fi
done

add() {
    local now
    now=$(gsettings get org.gnome.shell "$1")
    case $now in
    *"'$2'"*) return ;;
    *\[\]) now="['$2']" ;;
    *) now="${now%]}, '$2']" ;;
    esac
    gsettings set org.gnome.shell "$1" "$now"
}
drop() {
    gsettings set org.gnome.shell "$1" "$(gsettings get org.gnome.shell "$1" | sed "s/'$2'\(, \)\?//; s/, \]/]/")"
}
add enabled-extensions $id
drop disabled-extensions $id
gsettings set org.gnome.shell disable-user-extensions false

echo
echo "Done. Log out and in again, and LinacOS is there."
