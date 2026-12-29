// Slides the menu bar of one screen away, and back while the pointer is at the top.
import Clutter from 'gi://Clutter';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import {put, rect} from '../lib/draw.js';
import {env} from '../lib/env.js';
import {Glass} from '../lib/glass.js';
import {later} from '../lib/later.js';
import {Mover} from '../lib/mover.js';
import {Spring} from '../lib/spring.js';

export class Tuck {
    /** `busy` tells whether something that belongs to the `bar` is open. It starts `from` points up. */
    constructor(index, bar, high, busy, from = 0) {
        const m = Main.layoutManager.monitors[index], u = env.unit;
        this.index = index;
        this.bar = bar;
        this.high = high;
        this.area = rect(m.x / u, m.y / u, m.width / u, high);
        this.slide = new Spring(from, 18, 1);
        // The bar comes back above windows, where its writing needs something behind it.
        this.back = put(new St.Widget({name: 'linacos-bar-back'}), this.area);
        // The rims at the sides and at the top are off the screen.
        this.glass = new Glass([{make: 'menu', ...rect(-20, -20, this.area.w + 40, high + 20), r: 1}]);
        this.back.add_child(this.glass);
        this.edge = put(new St.Widget({name: 'linacos-bar-edge', reactive: true}), {...this.area, h: 0});
        this.pieces = [this.back, this.edge];
        this.pieces.forEach(p => Main.layoutManager.addChrome(p, {trackFullscreen: true}));
        Main.uiGroup.set_child_below_sibling(this.back, bar);
        this.mover = new Mover(this.back, dt => this.step(dt));
        this.edge.connect('enter-event', () => {
            this.soon?.();
            this.soon = later(200, () => this.to(0));
        });
        this.edge.connect('leave-event', () => this.soon?.());
        this.edge.connect('button-press-event', () => this.to(0));
        // A finger does not stay on the bar as a pointer does.
        this.edge.connect('touch-event', (_, e) => e.type() === Clutter.EventType.TOUCH_BEGIN && this.to(0, 4000));
        const wait = (ms = 300) => {
            this.unwait = later(ms, () => {
                const [x, y] = global.get_pointer(), {area} = this;
                const over = x >= area.x * u && x < (area.x + area.w) * u && y >= area.y * u && y < (area.y + high) * u;
                over || busy() ? wait() : this.to(high);
            });
        };
        this.wait = wait;
        this.to(from < high ? 0 : high);
    }

    to(up, ms) {
        this.slide.to(up);
        // GNOME looks for a bar above its screen on another one, and hides it with that one's full screen window.
        if (!up)
            this.bar.visible = this.back.visible = !Main.layoutManager.monitors[this.index].inFullscreen;
        this.edge.height = up ? 2 * env.unit : 0;
        this.unwait?.();
        if (!up)
            this.wait(ms);
        this.mover.go();
    }

    step(dt) {
        const moving = !this.slide.still && this.slide.step(dt), up = this.slide.x * env.unit;
        this.glass.visible = this.slide.x < this.high;
        for (const a of [this.bar, this.back]) {
            a.translation_y = -up;
            // Another screen may lie above this one.
            a.set_clip(0, up, a.width, Math.max(this.high * env.unit - up, 0));
        }
        return moving;
    }

    destroy() {
        this.soon?.();
        this.unwait?.();
        this.mover.stop();
        this.bar.translation_y = 0;
        this.bar.remove_clip();
        this.pieces.forEach(p => p.destroy());
    }
}
