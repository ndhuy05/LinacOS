// Everything that pops up: panes of glass with writing on them, which take the keyboard and close when
// something else is pressed. There is only one at a time.
import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import Shell from 'gi://Shell';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import {EASE, LEAVE, put, rect} from './draw.js';
import {env} from './env.js';
import {Glass} from './glass.js';
import {fence, swing} from './motion.js';

let current = null;
export const openSheet = () => current;
export const closeSheet = ms => current?.close(ms);

// Where the last press on one was, for what opens because of it.
let spot = null;
export const pressedAt = () => spot && GLib.get_monotonic_time() - spot.when < 2e6 ? spot.at : null;

export class Sheet {
    /**
     * `x`, `y` is where the panes and the writing start, in points of the stage. `outside(x, y)` hears
     * of presses beside the panes (`low` puts it below the bar and the Dock), `over(x, y)` of the pointer there, `key(symbol, event)` of keys.
     * `quiet` is for panels in the place of the banners, which wait meanwhile.
     */
    constructor({name, x, y, panes = [], shade = null, fade = 225, outside, over, key, closed, scroll, low = false, quiet = false}) {
        [x, y] = [x, y].map(v => Math.round(v * env.unit) / env.unit);
        Object.assign(this, {name, x, y, fade, closed, low, quiet});
        this.root = new St.Widget({name: `linacos-${name}`, style_class: 'linacos', reactive: true, can_focus: true, accessible_name: name});
        put(this.root, rect(0, 0, global.screen_width / env.unit, global.screen_height / env.unit));
        this.glass = new Glass();
        this.body = new St.Widget();
        for (const a of [this.glass, this.body]) {
            a.set_position(x * env.unit, y * env.unit);
            this.root.add_child(a);
        }
        this.set(panes, shade);
        const point = event => event.get_coords().map(v => v / env.unit);
        const inside = ([px, py]) => this.panes.some(p => px >= this.x + p.x && px <= this.x + p.x + p.w && py >= this.y + p.y && py <= this.y + p.y + p.h);
        const down = event => {
            const at = point(event);
            // A button may lie beside the panes.
            const actor = global.stage.get_event_actor(event);
            if (inside(at) || actor !== this.root && this.root.contains(actor))
                return Clutter.EVENT_PROPAGATE;
            if (!outside?.(...at))
                this.close();
            return Clutter.EVENT_STOP;
        };
        this.root.connect('captured-event', (_, e) => {
            if ([Clutter.EventType.BUTTON_RELEASE, Clutter.EventType.TOUCH_END].includes(e.type()))
                spot = {at: e.get_coords(), when: GLib.get_monotonic_time()};
            return Clutter.EVENT_PROPAGATE;
        });
        this.root.connect('button-press-event', (_, e) => down(e));
        this.root.connect('touch-event', (_, e) => e.type() === Clutter.EventType.TOUCH_BEGIN ? down(e) : Clutter.EVENT_PROPAGATE);
        if (over)
            this.root.connect('motion-event', (_, e) => over(...point(e), inside(point(e))) ?? Clutter.EVENT_PROPAGATE);
        if (scroll)
            this.root.connect('scroll-event', (_, e) => scroll(e) ?? Clutter.EVENT_STOP);
        this.root.connect('key-press-event', (_, e) => {
            const symbol = e.get_key_symbol();
            if (key?.(symbol, e))
                return Clutter.EVENT_STOP;
            if (symbol === Clutter.KEY_Escape)
                this.close();
            else if (symbol === Clutter.KEY_Tab || symbol === Clutter.KEY_ISO_Left_Tab)
                this.body.navigate_focus(global.stage.key_focus, symbol === Clutter.KEY_Tab ? St.DirectionType.TAB_FORWARD : St.DirectionType.TAB_BACKWARD, true);
            else
                return Clutter.EVENT_PROPAGATE;
            return Clutter.EVENT_STOP;
        });
    }

    set(panes, shade) {
        this.panes = panes;
        this.glass.set(panes, shade);
    }

    /**
     * Shows it over `ms`. It grows from `k` of its size at the point `x`, `y` of the stage, or comes
     * from `aside` points at its right, and goes back there when it closes. With `free` the keyboard and the pointer are not its own before `seize()`.
     */
    open(ms = 0, {x = 0, y = 0, k = 1, aside = 0, shows = ms * 0.7, free = false} = {}) {
        current?.close(0);
        current = this;
        Main.messageTray.bannerBlocked = this.quiet;
        if (this.low)
            Main.uiGroup.insert_child_above(this.root, global.window_group);
        else
            Main.layoutManager.addTopChrome(this.root);
        if (!free)
            this.seize();
        this.k = k;
        this.aside = aside * env.unit;
        if (aside) {
            const m = Main.layoutManager.currentMonitor;
            fence(this.root, () => m.x + m.width, true);
        }
        this.root.set_pivot_point(x * env.unit / this.root.width, y * env.unit / this.root.height);
        this.moved = Main.layoutManager.connect('monitors-changed', () => this.close(0));
        if (ms) {
            this.root.set({opacity: 0, scale_x: k, scale_y: k, translation_x: this.aside});
            this.root.ease({opacity: 255, duration: shows, mode: EASE});
            this.root.ease({scale_x: 1, scale_y: 1, translation_x: 0, duration: ms});
            swing(this.root, 'scale-x', 'scale-y', 'translation-x');
        }
        return this;
    }

    seize() {
        this.grab = Main.pushModal(this.root, {actionMode: Shell.ActionMode.POPUP});
        this.root.grab_key_focus();
    }

    close(ms = this.fade) {
        if (current !== this)
            return;
        current = null;
        if (this.grab)
            Main.popModal(this.grab);
        Main.messageTray.bannerBlocked = false;
        Main.layoutManager.disconnect(this.moved);
        // A second click must not press a button again while it fades.
        Shell.util_set_hidden_from_pick(this.root, true);
        this.closed?.();
        const {root} = this, k = (1 + this.k) / 2;
        if (ms) {
            root.ease({scale_x: k, scale_y: k, translation_x: this.aside, duration: ms, mode: LEAVE});
            root.ease({opacity: 0, duration: ms, mode: LEAVE, onComplete: () => root.destroy()});
        } else {
            root.destroy();
        }
    }
}
