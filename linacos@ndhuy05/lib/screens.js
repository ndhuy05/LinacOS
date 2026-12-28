// What lies on a screen for good, such as the Dock.
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

/** Has GNOME hide new pieces under a full screen window. It takes the wrong screen for what has no place yet, and hidden pieces get none. */
export function settle(pieces) {
    for (const piece of pieces) {
        piece.show();
        piece.get_allocation_box();
    }
    Main.layoutManager._updateVisibility();
}
