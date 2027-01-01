// Frosted glass behind the side lists of app windows and behind the menus of GTK 3 apps, such as the
// one of the desktop. apps/gtk-4.css and apps/gtk-3.css leave a hole for it there.
import Clutter from 'gi://Clutter';
import Meta from 'gi://Meta';

import {env} from '../lib/env.js';
import {Glass} from '../lib/glass.js';

// As wide as a side list gets, with room for its blur. What lies under the rest of a window is never seen.
// The radius is --window-radius in apps/gtk-4.css.
const WIDE = 360, RADIUS = 16;
const MENUS = [Meta.WindowType.DROPDOWN_MENU, Meta.WindowType.POPUP_MENU, Meta.WindowType.COMBO];

const thin = (actor, glass, opacity) => actor.get_children().forEach(c => c !== glass && (c.opacity = opacity));

export class Frost {
    constructor() {
        this.panes = new Map();
        this.made = global.display.connect('window-created', (_, win) => this.add(win));
        global.get_window_actors().forEach(a => this.add(a.meta_window));
        this.unwatch = env.watch(() => this.panes.forEach(p => p.fit()));
    }

    add(win) {
        const actor = win.get_compositor_private();
        const menu = MENUS.includes(win.get_window_type()), x11 = win.get_client_type() === Meta.WindowClientType.X11;
        if (!actor || this.panes.has(actor) || (!menu && win.get_window_type() !== Meta.WindowType.NORMAL))
            return;
        const glass = new Glass([], menu ? 'popup' : null);
        actor.insert_child_at_index(glass, 0);
        let thinned = false;
        const fit = () => {
            const frame = win.get_frame_rect(), whole = win.get_buffer_rect(), u = env.unit;
            if (menu) {
                // Only menus with our style leave 16 at the sides, 12 above and 20 below for their shadow.
                // One of X11 does not tell, but this lies hidden under any other.
                glass.visible = x11 || (frame.x - whole.x === 16 && frame.y - whole.y === 12);
                glass.set_position(16, 12);
                glass.set([{make: 'popup', x: 0, y: 0, w: (whole.width - 32) / u, h: (whole.height - 32) / u, r: 12}]);
                return;
            }
            const w = Math.min(frame.width / u, WIDE);
            const right = Clutter.get_default_text_direction() === Clutter.TextDirection.RTL;
            glass.set_position(frame.x - whole.x + (right ? frame.width - w * u : 0), frame.y - whole.y);
            // Only GTK tells this name, and only its windows wear our style. The window of the desktop
            // icons becomes a desktop only after it is made.
            glass.visible = Boolean(win.gtk_application_id) && win.get_window_type() === Meta.WindowType.NORMAL && !win.is_fullscreen();
            // The shell does not draw what lies under solid parts of a window. The glass would then
            // blur what stood there before. A hair of transparency makes it draw all.
            // Others keep what they set themselves.
            if (glass.visible || thinned)
                thin(actor, glass, (thinned = glass.visible) ? 254 : 255);
            glass.set([{make: 'side', x: 0, y: 0, w, h: frame.height / u, r: win.is_maximized() ? 0 : RADIUS, round: true}]);
        };
        const ids = ['size-changed', 'notify::fullscreen', 'notify::gtk-application-id', 'notify::window-type'].map(s => win.connect(s, fit));
        const gone = actor.connect('destroy', () => {
            ids.forEach(id => win.disconnect(id));
            this.panes.delete(actor);
        });
        this.panes.set(actor, {fit, undo() {
            ids.forEach(id => win.disconnect(id));
            actor.disconnect(gone);
            if (thinned)
                thin(actor, glass, 255);
            glass.destroy();
        }});
        fit();
    }

    destroy() {
        this.unwatch();
        global.display.disconnect(this.made);
        this.panes.forEach(p => p.undo());
        this.panes.clear();
    }
}
