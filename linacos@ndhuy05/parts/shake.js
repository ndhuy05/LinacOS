// Shaking the pointer makes it large for a moment, so that it can be found.
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import {put, rect} from '../lib/draw.js';
import {env} from '../lib/env.js';
import {later} from '../lib/later.js';
import {moves} from '../lib/motion.js';
import {Mover} from '../lib/mover.js';
import {Turns} from '../lib/turns.js';
import {arrow} from '../lib/signs.js';
import {Spring} from '../lib/spring.js';

const LARGE = 5;

export class Shake {
    constructor() {
        this.tracker = global.backend.get_cursor_tracker();
        this.turns = new Turns();
        this.size = new Spring(1, 18, 0.8);
        this.signal = this.tracker.connect('position-invalidated', () => this.moved());
    }

    moved() {
        const [x, y] = global.get_pointer();
        this.root?.set_position(x, y);
        if (!this.turns.add(x / env.unit, Date.now()) || !moves())
            return;
        this.open(x, y);
        this.unwait?.();
        this.unwait = later(350, () => {
            this.size.to(1);
            this.mover.go();
        });
    }

    open(x, y) {
        this.size.to(LARGE);
        if (!this.root) {
            this.root = put(new St.Widget({name: 'linacos-pointer'}), rect(0, 0, 14 * LARGE, 20 * LARGE));
            this.root.set_position(x, y);
            arrow(this.root, rect(0, 0, 14 * LARGE, 20 * LARGE));
            Main.uiGroup.add_child(this.root);
            this.tracker.inhibit_cursor_visibility();
            this.mover = new Mover(this.root, dt => this.step(dt));
        }
        this.mover.go();
    }

    step(dt) {
        const moving = this.size.step(dt), k = this.size.x / LARGE;
        this.root.set_scale(k, k);
        if (!moving && this.size.end === 1)
            this.close();
        return moving;
    }

    close() {
        if (!this.root)
            return;
        this.mover.stop();
        this.root.destroy();
        this.root = null;
        this.size.jump(1);
        this.tracker.uninhibit_cursor_visibility();
    }

    destroy() {
        this.tracker.disconnect(this.signal);
        this.unwait?.();
        this.close();
    }
}
