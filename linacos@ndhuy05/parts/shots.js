// The small picture of a new screenshot, which waits in the corner for a while.
import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import {press, put, rect} from '../lib/draw.js';
import {env} from '../lib/env.js';
import {later} from '../lib/later.js';
import {fence, swing} from '../lib/motion.js';

const WIDE = 176, HIGH = 132, AIR = 16, STAYS_MS = 5000;

export class Shots {
    constructor() {
        this.tray = Main.messageTray.connect('source-added', (_, source) => this.listen(source));
        Main.messageTray.getSources().forEach(s => this.listen(s));
    }

    listen(source) {
        if (source.icon?.names?.[0] !== 'screenshooter-symbolic')
            return;
        source.connectObject('notification-added', (_, note) => {
            // A film of the screen comes from there too, and has no picture.
            if (!(note.gicon instanceof St.ImageContent))
                return;
            // GNOME shows no banner for what has been seen.
            note.acknowledged = true;
            this.show(note);
        }, this);
        this.source = source;
    }

    show(note) {
        this.hide(0);
        const u = env.unit, m = Main.layoutManager.primaryMonitor;
        const [, pw, ph] = note.gicon.get_preferred_size(), k = Math.min(WIDE / pw, HIGH / ph);
        const [w, h] = [Math.max(pw * k, 24), Math.max(ph * k, 24)];
        const root = this.root = put(new St.Widget({name: 'linacos-shot', style_class: 'linacos linacos-shot'}), rect((m.x + m.width) / u - w - AIR, (m.y + m.height) / u - h - AIR, w, h));
        put(new Clutter.Actor({content: note.gicon, minification_filter: Clutter.ScalingFilter.TRILINEAR}), rect(3, 3, w - 6, h - 6), root);
        press(root, rect(0, 0, w, h), 0, 'Screenshot', () => {
            this.hide(0);
            note.activate();
        });
        Main.layoutManager.addTopChrome(root);
        this.note = note;
        this.far = (w + AIR) * u;
        fence(root, () => this.far);
        root.translation_x = this.far;
        root.ease({translation_x: 0, duration: 450});
        swing(root, 'translation-x');
        this.unwait = later(STAYS_MS, () => this.hide(300));
    }

    hide(ms) {
        const {root, note} = this;
        this.unwait?.();
        this.root = this.note = this.unwait = null;
        root?.ease({translation_x: this.far, duration: ms, mode: Clutter.AnimationMode.EASE_IN_QUAD, onStopped: () => root.destroy()});
        // Not while it is being opened, which is the end of it anyway.
        if (note && ms)
            note.destroy();
    }

    destroy() {
        Main.messageTray.disconnect(this.tray);
        this.source?.disconnectObject(this);
        this.hide(0);
    }
}
