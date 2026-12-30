// Small live pictures of an app's windows, above its icon in the Dock.
import Clutter from 'gi://Clutter';
import Shell from 'gi://Shell';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import {EASE, inks, LEAVE, press, put, rect, REGULAR, text} from '../lib/draw.js';
import {env} from '../lib/env.js';
import {Glass} from '../lib/glass.js';
import {later} from '../lib/later.js';
import {strip} from '../lib/layout.js';
import {sign} from '../lib/signs.js';
import {now, windowsOf} from '../lib/windows.js';

// On its way from the icon to the pictures the pointer may cross the icon beside, or nothing.
const REST_MS = 400, GRACE_MS = 200;
const AIR = 8, HEAD = 30, MOST = 12;

export class Peek {
    /** `place` tells where the pictures of an icon go, `changed` hears when they come and go. */
    constructor(place, changed) {
        Object.assign(this, {place, changed});
        this.root = new St.Widget({name: 'linacos-peek', style_class: 'linacos', reactive: true, track_hover: true, visible: false});
        this.glass = new Glass([], 'menu');
        this.body = new St.Widget();
        this.root.add_child(this.glass);
        this.root.add_child(this.body);
        this.root.connect('notify::hover', () => this.item && this.point(this.root.hover ? this.item : null));
        Main.layoutManager.addChrome(this.root);
    }

    /** The pointer is on this icon of the Dock now, or on none. */
    point(item) {
        if (item === this.want)
            return;
        this.want = item;
        this.wait?.();
        this.wait = null;
        const some = item?.app && windowsOf(item.app).length;
        if (some && item === this.item)
            return;
        if (some || this.item)
            this.wait = later(this.item ? GRACE_MS : REST_MS, () => some ? this.open(item) : this.close());
    }

    open(item) {
        const all = windowsOf(item.app);
        // A new window has no size until it is drawn.
        const own = all.filter(w => w.get_compositor_private() && w.get_frame_rect().width).slice(0, MOST);
        if (!own.length) {
            this.close();
            this.want = null;
            return;
        }
        const fresh = !this.item, other = !fresh && this.item !== item, u = env.unit, ink = inks('menu');
        const was = this.root.x + this.root.translation_x + this.root.width / 2;
        this.item = item;
        const {middle, left, right, foot} = this.place(item);
        const cells = strip(own.map(w => [w.get_frame_rect().width / u, w.get_frame_rect().height / u]), right - left - 2 * AIR);
        const last = cells.at(-1), w = last.x + last.w + 2 * AIR, h = HEAD + last.high + 10 + 2 * AIR;
        put(this.root, rect(Math.round(Math.min(Math.max(middle - w / 2, left), right - w)), Math.round(foot - h), w, h));
        this.glass.set([{make: 'menu', ...rect(0, 0, w, h), r: 18}]);
        this.body.destroy();
        this.body = new St.Widget();
        this.root.add_child(this.body);
        all.forEach(win => win.connectObject('size-changed', () => this.item && this.open(this.item), this.body));
        own.forEach((win, i) => this.picture(win, cells[i], ink));
        Shell.util_set_hidden_from_pick(this.root, false);
        this.root.show();
        if (fresh) {
            this.root.set({opacity: 0, translation_y: 8 * u});
            this.root.ease({opacity: 255, translation_y: 0, duration: 220, mode: EASE});
            this.changed();
        } else if (other) {
            // From the icon before it glides over.
            this.root.translation_x = was - this.root.x - this.root.width / 2;
            this.root.ease({translation_x: 0, duration: 260, mode: EASE});
            this.body.opacity = 0;
            this.body.ease({opacity: 255, duration: 160, mode: EASE});
        }
    }

    picture(win, {x, w, high, pic}, ink) {
        const {body, item: {app}} = this, u = env.unit, title = () => win.get_title() || app.get_name();
        const cell = press(body, rect(AIR + x, AIR, w, HEAD + high + 10), 10, title(), () => {
            this.close();
            this.want = null;
            Main.activateWindow(win);
        }, ink.hover);
        const name = text(body, title(), rect(AIR + x + 10, AIR, w - 42, HEAD), 12, REGULAR, ink.text);
        win.connectObject('notify::title', () => {
            name.text = cell.accessible_name = title();
        }, name);
        const frame = win.get_frame_rect(), whole = win.get_buffer_rect(), k = pic.w * u / frame.width;
        put(new Clutter.Clone({source: win.get_compositor_private()}), rect(0, 0, 0, 0), body).set({
            x: (AIR + pic.x) * u + (whole.x - frame.x) * k, y: (AIR + HEAD + pic.y) * u + (whole.y - frame.y) * k,
            width: whole.width * k, height: whole.height * k,
        });
        if (win.can_close()) {
            press(body, rect(AIR + x + w - 27, AIR + 4, 22, 22), 11, `Close ${title()}`, () => win.delete(now()), ink.hover);
            sign(body, 'cross', AIR + x + w - 16, AIR + 15, ink.dim);
        }
    }

    /** After windows came or went. */
    again(items) {
        if (this.item)
            items.includes(this.item) ? this.open(this.item) : this.close();
    }

    close() {
        this.wait?.();
        this.wait = null;
        if (!this.item)
            return;
        this.item = null;
        Shell.util_set_hidden_from_pick(this.root, true);
        this.root.ease({opacity: 0, translation_y: 8 * env.unit, duration: 150, mode: LEAVE, onComplete: () => {
            this.root.hide();
            this.body.destroy_all_children();
        }});
        this.changed();
    }

    destroy() {
        this.wait?.();
        this.item = null;
        this.root.destroy();
    }
}
