#!/bin/bash
# Tests firefox.sh in a made-up home folder, with a small stand-in for the download.
set -euo pipefail
here=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)
tmp=$(mktemp -d)
trap 'chmod -R u+w "$tmp"; rm -rf "$tmp"' EXIT
export HOME=$tmp/home
unset XDG_CONFIG_HOME
failed=0
check() {
    if ! eval "$2"; then
        echo "FAILED: $1"
        failed=1
    fi
}

theme=$tmp/theme-1/other/firefox
mkdir -p "$theme"/MacTahoe/{pages,parts} "$tmp/bin"
echo a > "$theme/MacTahoe/theme.css"
echo '/*@import "MacTahoe/solid-menus.css"; /**/' > "$theme/userChrome.css"
echo b > "$theme/userContent.css"
echo d > "$theme/MacTahoe/parts/tabsbar.css"
echo c | tee "$theme/MacTahoe/pages/common.css" > "$theme/MacTahoe/pages/reader.css"
tar -czf "$tmp/theme.tar.gz" -C "$tmp" theme-1
printf '#!/bin/bash\n[ ! -e "%s/offline" ] || exit 4\ncat "%s/theme.tar.gz"\n' "$tmp" "$tmp" > "$tmp/bin/wget"
chmod +x "$tmp/bin/wget"
export PATH=$tmp/bin:$PATH

snap=$HOME/snap/firefox/common/.mozilla/firefox/a.default
new=$HOME/.config/mozilla/firefox/b.default-release
own=$HOME/.mozilla/firefox/c.default
linked=$HOME/.mozilla/firefox/e.default
locked=$HOME/.mozilla/firefox/f.default
unused=$HOME/.mozilla/firefox/d.default
sealed=$HOME/.mozilla/firefox/g.default
shut=$HOME/.mozilla/firefox/h.default
mkdir -p "$snap" "$new" "$own/chrome" "$linked" "$locked" "$unused" "$sealed/chrome" "$shut"
touch {"$snap","$new","$own","$linked","$locked","$sealed","$shut"}/prefs.js
ln -s "$tmp/gone" "$linked/chrome"
echo mine > "$locked/user.js"
echo mine > "$sealed/chrome/customChrome.css"
chmod a-w "$locked/user.js" "$sealed/chrome" "$shut"
printf 'user_pref("mine", 1);' > "$new/user.js"
echo mine > "$own/chrome/userChrome.css"
cp -a "$HOME" "$tmp/before"

touch "$tmp/offline"
check "says so when the download fails" '! "$here/firefox.sh" > /dev/null 2>&1'
check "changes nothing when the download fails" 'diff -r --no-dereference "$tmp/before" "$HOME"'
rm "$tmp/offline"

for time in first second; do
    check "installs, $time time" '"$here/firefox.sh" > /dev/null 2>&1'
    for profile in "$snap" "$new"; do
        check "copies the theme, $time time" '[ -f "$profile/chrome/MacTahoe/theme.css" ] && [ -f "$profile/chrome/userContent.css" ]'
        check "turns solid menus on, $time time" 'grep -q "^@import \"MacTahoe/solid-menus.css\"" "$profile/chrome/userChrome.css"'
        for page in common reader; do
            check "keeps $page.css off websites, $time time" '[ "$(cat "$profile/chrome/MacTahoe/pages/$page.css")" = "$(printf "@-moz-document url-prefix(\"about:\"), url-prefix(\"chrome:\"), url-prefix(\"resource:\") {\nc\n}")" ]'
        done
        check "lets tabs grow and shrink, $time time" '[ "$(head -1 "$profile/chrome/MacTahoe/parts/tabsbar.css")" = d ] && [ "$(grep -c "tab-width-transition: flex-grow" "$profile/chrome/MacTahoe/parts/tabsbar.css")" = 1 ]'
        check "lets buttons swell, $time time" '[ "$(grep -c "titlebar-button:active" "$profile/chrome/MacTahoe/parts/tabsbar.css")" = 1 ]'
        check "keeps buttons that open panels in place, $time time" '! grep -A2 "toolbarbutton-1.*:active" "$profile/chrome/MacTahoe/parts/tabsbar.css" | grep -q scale'
        check "sets each setting once, $time time" '[ "$(grep -c "^user_pref.*true); // LinacOS$" "$profile/user.js")" = 2 ]'
    done
    check "keeps other settings, $time time" 'grep -qx "user_pref(\"mine\", 1);" "$new/user.js"'
    check "leaves another style alone, $time time" 'diff -r --no-dereference "$tmp/before/.mozilla" "$HOME/.mozilla"'
    echo mine > "$snap/chrome/customChrome.css"
done
check "removes" '"$here/firefox.sh" --remove > /dev/null'
check "keeps a style file of the person" '[ "$(ls "$snap/chrome")" = customChrome.css ]'

check "installs again beside that file" '"$here/firefox.sh" > /dev/null 2>&1 && [ -f "$snap/chrome/userChrome.css" ]'
echo mine > "$new/chrome/userChrome.css"
"$here/firefox.sh" > /dev/null 2>&1 || true
check "leaves a style alone that came later" '[ "$(cat "$new/chrome/userChrome.css")" = mine ]'
"$here/firefox.sh" --remove > /dev/null || true
check "keeps a style that came later" '[ "$(ls "$new/chrome")" = userChrome.css ] && [ "$(cat "$new/chrome/userChrome.css")" = mine ]'
rm -rf "$new/chrome"
rm -rf "$snap/chrome"
echo >> "$tmp/before/.config/mozilla/firefox/b.default-release/user.js"
check "puts everything back" 'diff -r --no-dereference "$tmp/before" "$HOME"'

[ $failed = 0 ] && echo "firefox.sh: all passed"
exit $failed
