#!/bin/bash
# Gives Firefox the look of Safari, with the theme of MacTahoe, which this downloads from GitHub.
#   ./firefox.sh            adds it, or updates it
#   ./firefox.sh --remove   takes it away again
set -euo pipefail
# The version that was tried with LinacOS and Firefox 154.
version=1e45e19f510edb8cde18fa84d6cd5319f60b086b

if [ "$(id -u)" = 0 ]; then
    echo "Run this as yourself, without sudo." >&2
    exit 1
fi

# Every profile that was used, of Firefox from Ubuntu, Mozilla or Flathub.
shopt -s nullglob
used=("$HOME"/{snap/firefox/common/.mozilla,.mozilla,.var/app/org.mozilla.firefox/.mozilla,.var/app/org.mozilla.firefox/config/mozilla}/firefox/*/prefs.js
    "${XDG_CONFIG_HOME:-$HOME/.config}"/mozilla/firefox/*/prefs.js)

if [ ${#used[@]} = 0 ] && [ "${1:-}" != --remove ]; then
    echo "There is no Firefox to change. If it is new, open it once first." >&2
    exit 1
fi

# Everything this script writes says LinacOS, and it touches nothing else.
ours() {
    grep -qsE '(//|/\*) LinacOS' "$@"
}
remove() {
    local css
    for css in "$1"/chrome/user{Chrome,Content}.css; do
        if ours "$css"; then
            rm -rf "$css" "$1/chrome/MacTahoe"
        fi
    done
    rmdir "$1/chrome" 2>/dev/null || true
    if ours "$1/user.js"; then
        sed -i --follow-symlinks '/ \/\/ LinacOS$/d' "$1/user.js"
        [ -s "$1/user.js" ] || [ -L "$1/user.js" ] || rm "$1/user.js"
    fi
}

if [ "${1:-}" = --remove ]; then
    for prefs in "${used[@]}"; do
        profile=${prefs%/*}
        if ours "$profile"/{user.js,chrome/user{Chrome,Content}.css}; then
            remove "$profile"
            echo "Firefox has its own look again from its next start."
        fi
    done
    exit
fi

# Whether the person has a style there, or something that cannot be written.
taken() {
    local css
    for css in "$1"/chrome/user{Chrome,Content}.css; do
        if [ -e "$css" ] && ! ours "$css"; then
            return 0
        fi
    done
    [ ! -w "$1" ] || [ -L "$1/chrome" ] || { [ -e "$1/chrome" ] && [ ! -w "$1/chrome" ]; } || { [ -e "$1/user.js" ] && [ ! -w "$1/user.js" ]; }
}
profiles=()
for prefs in "${used[@]}"; do
    profile=${prefs%/*}
    if taken "$profile"; then
        echo "$profile has its own style or is locked, so it stays as it is." >&2
    else
        profiles+=("$profile")
    fi
done
[ ${#profiles[@]} != 0 ] || exit 1

theme=$(mktemp -d)
trap 'rm -rf "$theme"' EXIT
echo "Downloading the theme"
if ! wget -qO- "https://github.com/vinceliuice/MacTahoe-gtk-theme/archive/$version.tar.gz" |
    tar -xz -C "$theme" --strip-components=3 --wildcards '*/other/firefox/MacTahoe' '*/other/firefox/user*.css'; then
    echo "The theme could not be downloaded. Nothing was changed." >&2
    exit 1
fi
# See-through menus show the page behind their words.
sed -i 's|^/\*\(@import "MacTahoe/solid-menus.css";\)|\1|' "$theme/userChrome.css"
# These would style every website too, such as the chat field of YouTube.
sed -i -e '1i @-moz-document url-prefix("about:"), url-prefix("chrome:"), url-prefix("resource:") {' -e '$a }' "$theme"/MacTahoe/pages/{common,reader}.css
# Its tabs share the whole width, so Firefox's change of their upper limit would hardly be seen.
cat >> "$theme/MacTahoe/parts/tabsbar.css" <<'EOF'

/* LinacOS: motion */
@media (prefers-reduced-motion: no-preference) {
	#tabbrowser-tabs[orient="horizontal"] {
		--tab-width-transition: flex-grow 200ms ease-out, min-width 200ms ease-out, max-width 200ms ease-out !important;

		.tabbrowser-tab:not([pinned], [fadein]) {
			flex-grow: .001 !important;
			max-width: .1px !important;
		}
	}

	/* Buttons swell under the finger and swing back, and panels grow in. Menus are there at once, as on a Mac. */
	.titlebar-button {
		transition: scale 280ms cubic-bezier(.3, 1.5, .5, 1), background-color 200ms, box-shadow 200ms !important;
	}
	.titlebar-button:active {
		scale: 1.25;
	}
	/* An outline, as a panel flickers when the button it belongs to moves. #hack outranks the rules of the theme. */
	.toolbarbutton-1 {
		transition: outline-width 280ms cubic-bezier(.3, 1.5, .5, 1), background-color 200ms, box-shadow 200ms !important;
	}
	.toolbarbutton-1:not(#hack):not(#hack):not(#hack):not(:focus-visible) {
		outline: 0 solid var(--gnome-headerbar-button-active-background) !important;
	}
	.toolbarbutton-1:not(#hack):not(#hack):not(#hack):not([disabled]):active {
		outline: 3px solid var(--gnome-headerbar-button-active-background) !important;
	}
	panel[panelopen="true"] {
		animation: linacos-pop 200ms cubic-bezier(.2, .9, .3, 1) !important;
		transform-origin: 50% 0 !important;
	}
}
@keyframes linacos-pop {
	from {
		scale: .92;
	}
}
EOF
sed -i '1i /* LinacOS replaces this file on every update. */' "$theme"/user{Chrome,Content}.css

for profile in "${profiles[@]}"; do
    remove "$profile"
    if [ -s "$profile/user.js" ] && [ -n "$(tail -c 1 "$profile/user.js")" ]; then
        echo >> "$profile/user.js"
    fi
    for key in toolkit.legacyUserProfileCustomizations.stylesheets svg.context-properties.content.enabled; do
        echo "user_pref(\"$key\", true); // LinacOS"
    done >> "$profile/user.js"
    mkdir -p "$profile/chrome"
    cp -r "$theme"/{userChrome.css,userContent.css,MacTahoe} "$profile/chrome/"
done
echo "Done. Close Firefox and open it again to see it."
