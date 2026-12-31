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
    if [ -e "$css" ] && [ ! -w "$css" ]; then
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

if [ -z "$(fc-list 'Inter Variable')" ]; then
    echo "Adding the font Inter"
    mkdir -p "$data/fonts/linacos"
    cp "$here"/fonts/* "$data/fonts/linacos/"
    fc-cache -f "$data/fonts/linacos"
fi

echo "Setting the look"
# The settings as they are now, unless an earlier install wrote them down already.
keys="org.gnome.desktop.wm.preferences button-layout
org.gnome.desktop.interface font-name
org.gnome.desktop.interface gtk-theme
org.gnome.desktop.interface icon-theme
org.gnome.desktop.interface accent-color
org.gnome.desktop.interface enable-hot-corners
org.gnome.shell disable-user-extensions
org.gnome.nautilus.icon-view default-zoom-level"
touch "$before"
while read -r schema key; do
    if ! grep -q "^$schema $key " "$before" && now=$(gsettings get "$schema" "$key" 2>/dev/null); then
        echo "$schema $key $now" >> "$before"
    fi
done <<< "$keys"
gsettings set org.gnome.desktop.wm.preferences button-layout ':minimize,maximize,close'
gsettings set org.gnome.desktop.interface font-name 'Inter Variable 10'
gsettings set org.gnome.desktop.interface accent-color blue
# Only in a corner of the screen does the pointer belong to the menu there.
gsettings set org.gnome.desktop.interface enable-hot-corners false
# Folders as large as in Finder. Files may not be there.
gsettings set org.gnome.nautilus.icon-view default-zoom-level medium 2>/dev/null || true
# Yaru is Ubuntu's own look.
for key in gtk-theme icon-theme; do
    now=$(gsettings get org.gnome.desktop.interface $key)
    # Icons from another set are the person's own choice.
    if [ $key = icon-theme ] && [[ $now != "'Yaru"* ]]; then
        continue
    fi
    case $now in
    *-dark\') name=Yaru-blue-dark ;;
    *) name=Yaru-blue ;;
    esac
    if [ -d "/usr/share/themes/$name" ]; then
        gsettings set org.gnome.desktop.interface $key $name
    fi
done

# Our folders lie over Yaru's under the same names, so they stay when dark mode changes the theme.
icons=$data/icons
# Icons that were there under these names come back with uninstall.sh.
if [ ! -d "$data/linacos/icons" ]; then
    mkdir "$data/linacos/icons"
    for name in Yaru Yaru-blue Yaru-blue-dark; do
        [ ! -d "$icons/$name" ] || cp -a "$icons/$name" "$data/linacos/icons/"
    done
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
