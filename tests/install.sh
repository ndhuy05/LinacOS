#!/bin/bash
# Tests install.sh and uninstall.sh in a made-up home folder, with stand-ins for the settings of the desktop.
set -euo pipefail
here=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
export HOME=$tmp/home
unset XDG_CONFIG_HOME XDG_DATA_HOME XDG_CACHE_HOME
failed=0
check() {
    if ! eval "$2"; then
        echo "FAILED: $1"
        failed=1
    fi
}

mkdir -p "$tmp"/{bin,set}
# One file for each setting. Those of LinacOS itself are not there.
cat > "$tmp/bin/gsettings" <<END
#!/bin/bash
case \$1 in
get) cat "$tmp/set/\$2.\$3" 2>/dev/null || echo "@as []" ;;
set) echo "\$4" > "$tmp/set/\$2.\$3" ;;
*) exit 1 ;;
esac
END
printf '#!/bin/bash\necho "GNOME Shell 50.1"\n' > "$tmp/bin/gnome-shell"
printf '#!/bin/bash\necho "Inter Variable"\n' > "$tmp/bin/fc-list"
printf '#!/bin/bash\n[ ! -e "%s/full" ] || exit 1\n[ ! -e "%s/full-icons" ] || [ "$1" != -aH ] || exit 1\nexec /usr/bin/cp "$@"\n' "$tmp" "$tmp" > "$tmp/bin/cp"
chmod +x "$tmp"/bin/*
export PATH=$tmp/bin:$PATH

echo "'Yaru-dark'" | tee "$tmp"/set/org.gnome.desktop.interface.{gtk,icon}-theme > /dev/null
echo "'prefer-dark'" > "$tmp/set/org.gnome.desktop.interface.color-scheme"
echo "['mine@me']" > "$tmp/set/org.gnome.shell.enabled-extensions"
mkdir -p "$HOME"/.config/gtk-{3,4}.0 "$HOME/dotfiles" "$HOME/.local/share/gnome-shell/extensions"
touch "$HOME/dotfiles/gtk.css"
ln -s ../../dotfiles/gtk.css "$HOME/.config/gtk-3.0/gtk.css"
echo 'button { color: red; }' > "$HOME/.config/gtk-4.0/gtk.css"
# Icons of the person under the same names, in a folder that is a link.
mkdir -p "$HOME/.local/share/icons" "$HOME/dotfiles/Yaru-blue/48x48/places"
echo mine > "$HOME/dotfiles/Yaru-blue/48x48/places/folder.svg"
ln -s ../../../dotfiles/Yaru-blue "$HOME/.local/share/icons/Yaru-blue"
cp -a "$HOME" "$tmp/before"
cp -a "$tmp/set" "$tmp/set-before"

shell=$HOME/.local/share/gnome-shell/extensions/linacos@ndhuy05
# Its first start stops in the middle of writing down the icons.
touch "$tmp/full-icons"
check "says so when the icons do not fit" '! "$here/install.sh" > /dev/null 2>&1'
rm "$tmp/full-icons"
for time in first second; do
    check "installs, $time time" '"$here/install.sh" > /dev/null'
    check "copies the shell, $time time" 'diff -rq -x gschemas.compiled "$here/linacos@ndhuy05" "$shell" && [ -f "$shell/schemas/gschemas.compiled" ]'
    for v in 3 4; do
        check "imports the style once for GTK $v, $time time" '[ "$(head -1 "$HOME/.config/gtk-$v.0/gtk.css")" = "@import url(\"linacos.css\");" ] && [ "$(grep -c linacos "$HOME/.config/gtk-$v.0/gtk.css")" = 1 ]'
    done
    check "turns itself on beside others, $time time" '[ "$(cat "$tmp/set/org.gnome.shell.enabled-extensions")" = "['\''mine@me'\'', '\''linacos@ndhuy05'\'']" ]'
done

echo "'green'" > "$tmp/set/org.gnome.desktop.interface.accent-color"
"$here/install.sh" > /dev/null
check "an update keeps what was chosen since" '[ "$(cat "$tmp/set/org.gnome.desktop.interface.accent-color")" = "'\''green'\''" ]'

touch "$tmp/full"
check "says so when the disk is full" '! "$here/install.sh" > /dev/null 2>&1'
rm "$tmp/full"
check "keeps the installed shell when the disk is full" '[ -f "$shell/extension.js" ] && [ -f "$shell/schemas/gschemas.compiled" ]'

check "uninstalls" '"$here/uninstall.sh" > /dev/null'
check "puts the files back" 'diff -r --no-dereference "$tmp/before" "$HOME"'
for key in desktop.interface.gtk-theme desktop.interface.icon-theme shell.enabled-extensions; do
    check "puts $key back" 'cmp "$tmp"/set{-before,}/org.gnome.$key'
done

"$here/uninstall.sh" > /dev/null
check "a second time touches nothing" 'diff -r --no-dereference "$tmp/before" "$HOME"'

rm "$tmp/set/org.gnome.desktop.interface.color-scheme"
echo "'Yaru-dark'" > "$tmp/set/org.gnome.desktop.interface.gtk-theme"
"$here/install.sh" > /dev/null
"$here/uninstall.sh" > /dev/null
check "goes back to light when light was chosen since" '[ "$(cat "$tmp/set/org.gnome.desktop.interface.gtk-theme")" = "'\''Yaru'\''" ]'

[ $failed = 0 ] && echo "install.sh: all passed"
exit $failed
