// The menu bar: GNOME's own bar without its look, with the titles of the program in front on the left
// and what is going on in the computer on the right.
import Atk from 'gi://Atk';
import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import GnomeDesktop from 'gi://GnomeDesktop';
import Shell from 'gi://Shell';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import {BLACK, BOLD, EASE, fill, hex, icon, LOGO, measure, MEDIUM, put, rect, text, TOP, WHITE} from '../lib/draw.js';
import {env} from '../lib/env.js';
import {later} from '../lib/later.js';
import {moves} from '../lib/motion.js';
import {quick} from '../lib/quick.js';
import {settle} from '../lib/screens.js';
import {closeSheet, openSheet} from '../lib/sheet.js';
import {battery, sign, waves} from '../lib/signs.js';
import {frontApp} from '../lib/windows.js';
import {openMenu, rowsOf, titles} from './menus.js';
import {isPanel, openPanel} from './panel.js';
import {Tuck} from './tuck.js';

const HIGH = 30;
const SIGNAL = {none: 0, weak: 1, ok: 2, good: 2, excellent: 3};

export class Bar {
    constructor(shell) {
        this.shell = shell;
        this.white = true;
        this.items = [];
        this.tucks = [];
        this.room = true;
        this.lit = null;
        const {panel} = Main;
        const area = panel.statusArea;
        panel.add_style_class_name('linacos-bar');
        this.strips = [this.strip()];
        panel._leftBox.insert_child_at_index(this.strips[0].left, 0);
        panel._rightBox.add_child(this.strips[0].right);
        this.hidden = [area.activities, area.dateMenu].filter(Boolean).map(b => b.container);
        this.hidden.forEach(c => c.hide());
        this.clock = new GnomeDesktop.WallClock();
        const tracker = Shell.WindowTracker.get_default();
        const backdrop = new Gio.Settings({schema_id: 'org.gnome.desktop.background'});
        this.signals = [
            [tracker, tracker.connect('notify::focus-app', () => this.drawLeft())],
            [this.clock, this.clock.connect('notify::clock', () => this.drawRight())],
            [backdrop, backdrop.connect('changed', () => this.look())],
            [Main.layoutManager, Main.layoutManager.connect('monitors-changed', () => this.spread())],
            [Main.layoutManager, Main.layoutManager.connect('startup-complete', () => this.look())],
            [global.display, global.display.connect('in-fullscreen-changed', () => this.look())],
            [global.stage, global.stage.connect('notify::key-focus', () => this.focused && this.tucks[0]?.to(0))],
            [Main.sessionMode, Main.sessionMode.connect('updated', () => this.hidden.forEach(c => c.hide()))],
        ];
        this.unwatch = env.watch(() => this.spread());
        this.spread();
        this.join();
        // It comes down after the lock screen. After the login GNOME sees to that.
        const {_startingUp: early} = Main.layoutManager;
        // What lies in the bars moves, as windows leave room for where the bars themselves are.
        for (const a of early || this.tucks.length ? [] : [panel, ...this.strips.slice(1).flatMap(s => [s.left, s.right])]) {
            a.translation_y = -HIGH * env.unit;
            a.ease({translation_y: 0, duration: 500, mode: EASE});
        }
    }

    strip(on, root) {
        const [left, right] = [0, 1].map(() => new St.Widget({style_class: 'linacos', height: HIGH * env.unit}));
        return {on, root, left, right};
    }

    /** GNOME has a bar on the main screen only. The others get one that is ours alone. */
    spread() {
        const from = this.tucks.splice(0).map(t => {
            t.destroy();
            return t.slide.x;
        });
        for (const {root, left, right} of this.strips.splice(1)) {
            [left, right].forEach(side => this.wipe(side));
            root.destroy();
        }
        const {monitors, primaryIndex} = Main.layoutManager, u = env.unit;
        this.strips[0].on = primaryIndex;
        const hides = env.settings.get_boolean('hide-bar');
        this.hold(!hides);
        monitors.forEach((m, on) => {
            if (on === primaryIndex)
                return;
            const root = put(new St.Widget({name: 'linacos-bar'}), rect(m.x / u, m.y / u, m.width / u, HIGH));
            const strip = this.strip(on, root);
            root.add_child(strip.left);
            root.add_child(strip.right);
            Main.layoutManager.addChrome(root, {affectsStruts: !hides, trackFullscreen: true});
            this.strips.push(strip);
        });
        if (hides) {
            this.tucks = this.strips.filter(({on}) => monitors[on]).map(({on, root}, i) => new Tuck(on, root ?? Main.layoutManager.panelBox, HIGH,
                () => this.lit?.on === on || !root && Boolean(this.focused || Main.panel.menuManager.activeMenu), from[i]));
        }
        settle([...this.strips.slice(1).map(s => s.root), ...this.tucks.flatMap(t => t.pieces)]);
        this.draw();
        if (!this.items.includes(this.lit))
            this.lit = null;
        this.look();
    }

    /** Whether windows leave room for GNOME's own bar. */
    hold(room) {
        if (room === this.room)
            return;
        this.room = room;
        const {layoutManager: all} = Main;
        all.untrackChrome(all.panelBox);
        all.trackChrome(all.panelBox, {affectsStruts: room, trackFullscreen: true});
    }

    /** Whether the keyboard is in GNOME's own bar. */
    get focused() {
        const at = global.stage.key_focus;
        return Boolean(at) && Main.panel.contains(at);
    }

    // GNOME loads its quick settings a moment after it starts.
    join() {
        if (!quick.ready) {
            this.tries = (this.tries ?? 0) + 1;
            if (this.tries < 300)
                this.unwait = later(200, () => this.join());
            return;
        }
        this.restore = quick.strip();
        const home = Main.panel.statusArea.quickSettings;
        home.reactive = false;
        const box = quick.indicators;
        const show = () => {
            home.container.visible = box.get_children().some(c => c.visible);
        };
        for (const c of box.get_children())
            this.signals.push([c, c.connect('notify::visible', show)]);
        this.signals.push([Main.sessionMode, Main.sessionMode.connect('updated', show)]);
        show();
        const again = () => {
            this.soon ||= later(50, () => {
                this.soon = null;
                this.drawRight();
            });
        };
        for (const toggle of [quick.wifi, quick.wired].filter(Boolean)) {
            for (const what of ['icon-name', 'checked', 'visible'])
                this.signals.push([toggle, toggle.connect(`notify::${what}`, again)]);
        }
        const power = Main.panel.statusArea.quickSettings._system?.quickSettingsItems[0]?.powerToggle;
        if (power)
            this.signals.push([power, power.connect('notify::title', again)], [power, power.connect('notify::gicon', again)], [power, power.connect('notify::visible', again)]);
        this.drawRight();
    }

    /** Black or white, whichever can be read on the wallpaper. */
    look() {
        this.unlook?.();
        // A new wallpaper takes a second to fade in.
        this.unlook = later(1200, () => {
            const m = Main.layoutManager.primaryMonitor;
            // A window over all of it says nothing about the wallpaper.
            if (!m || m.inFullscreen)
                return;
            const lumas = [];
            for (let i = 0; i < 12; i++) {
                // One of them remembers only the last place it was asked for.
                const shot = new Shell.Screenshot();
                shot.pick_color(Math.round(m.x + m.width * (i + 0.5) / 12), m.y + 2, (_, res) => {
                    const [, c] = shot.pick_color_finish(res);
                    lumas.push((0.299 * c.red + 0.587 * c.green + 0.114 * c.blue) / 255);
                    const white = lumas.reduce((a, b) => a + b, 0) / lumas.length < 0.62;
                    if (lumas.length === 12 && white !== this.white && this.strips) {
                        this.white = white;
                        this.draw();
                    }
                });
            }
        });
    }

    get ink() {
        const white = this.tucks.length ? env.dark : this.white;
        return white ? WHITE : [...BLACK.slice(0, 3), 0.88];
    }

    draw() {
        // The signs of other programs.
        Main.panel[this.tucks.length && !env.dark ? 'add_style_class_name' : 'remove_style_class_name']('linacos-bar-black');
        this.drawLeft();
        this.drawRight();
    }

    // `kind` is `menu`, or the name of the panel that the place opens. `lit` is how wide it lights up.
    place(side, on, x, w, which, name, kind = 'menu', lit = w) {
        const actor = put(new St.Widget({reactive: true, can_focus: true, accessible_name: name, accessible_role: Atk.Role.MENU}), rect(Math.round(x), 0, w, HIGH), side);
        const back = fill(actor, rect((w - lit) / 2, 3, lit, HIGH - 6), 12, [...this.ink.slice(0, 3), 0.12]);
        back.visible = this.lit?.which === which && this.lit.on === on;
        const item = {actor, back, which, kind, side, on};
        const down = () => {
            this.press(item);
            return Clutter.EVENT_STOP;
        };
        actor.connect('button-press-event', down);
        actor.connect('key-press-event', (_, e) => {
            if (![Clutter.KEY_Return, Clutter.KEY_KP_Enter, Clutter.KEY_space, Clutter.KEY_Down].includes(e.get_key_symbol()))
                return Clutter.EVENT_PROPAGATE;
            // The rows act on the window in front, which is to have the keyboard again after the menu.
            global.display.focus_default_window(e.get_time());
            // That draws the titles again, and another program may not have this one.
            const fresh = this.items.find(i => i.which === which && i.on === on);
            if (fresh)
                this.press(fresh);
            return Clutter.EVENT_STOP;
        });
        actor.connect('key-focus-in', () => back.set({opacity: 255, visible: true}));
        actor.connect('key-focus-out', () => (back.visible = this.lit === item));
        actor.connect('touch-event', (_, e) => e.type() === Clutter.EventType.TOUCH_BEGIN ? down() : Clutter.EVENT_PROPAGATE);
        this.items.push(item);
        if (back.visible)
            this.lit = item;
        return actor;
    }

    /** Empties a side for `again` to draw it. The keyboard stays where it was. */
    wipe(side, again) {
        const at = this.items.find(i => i.side === side && i.actor.has_key_focus())?.which;
        if (at)
            global.stage.set_key_focus(null);
        side.destroy_all_children();
        this.items = this.items.filter(i => i.side !== side);
        again?.();
        if (at)
            this.items.find(i => i.side === side && i.which === at)?.actor.grab_key_focus();
    }

    drawLeft() {
        this.app = frontApp();
        this.strips.forEach(s => this.wipe(s.left, () => this.fillLeft(s)));
    }

    fillLeft({left, on}) {
        const logo = this.place(left, on, 10, 34, 'logo', 'System');
        icon(logo, LOGO, rect(7.5, 5.5, 19, 19), this.ink);
        let x = 43.5;
        for (const which of titles(this.app)) {
            const name = which === 'app' ? this.app?.get_name() ?? 'Desktop' : which;
            const weight = which === 'app' ? BOLD : MEDIUM;
            const w = Math.round((measure(name, 12.5, weight)[0] + 21) * 2) / 2;
            text(this.place(left, on, x, w, which, name), name, rect(0, 0, w, HIGH), 12.5, weight, this.ink, 'center');
            x += w;
        }
        left.width = x * env.unit;
    }

    drawRight() {
        // The waves run up while it looks for its network.
        const joins = quick.wifi?.visible && /acquiring/.test(quick.wifi.icon_name ?? '');
        this.wave = joins ? ((this.wave ?? 0) + 1) % 4 : undefined;
        if (joins && moves()) {
            this.beat ??= later(350, () => {
                this.beat = null;
                this.drawRight();
            });
        }
        this.strips.forEach(s => this.wipe(s.right, () => this.fillRight(s)));
    }

    fillRight({root, right, on}) {
        const c = this.ink;
        let x = 0;
        const add = (w, which, name, kind, lit = 45) => {
            const actor = this.place(right, on, x, w, which, name, kind, lit);
            x += w;
            return actor;
        };
        const b = quick.battery;
        if (b) {
            const [level, plugged] = [b.Percentage / 100, b.State !== 2];
            battery(add(43.5, 'battery', `Battery, ${Math.round(b.Percentage)}%`), 20.75, 15, level, plugged, !plugged && level <= 0.2 ? hex(0xff3b30) : c, c);
        }
        const {wired} = quick;
        if (quick.wifi || wired?.visible) {
            // It keeps its last state when its device is pulled out.
            const wifi = quick.wifi?.visible ? quick.wifi : null, name = wifi?.icon_name ?? '';
            const signal = /signal-(\w+)/.exec(name)?.[1];
            // GNOME has another sign for a network without the internet, and for one that is shared from here.
            const bars = () => SIGNAL[signal] ?? (/hotspot/.test(name) ? 3 : quick.networks.find(n => n.active)?.bars ?? 0);
            const spot = add(36.5, 'wifi', 'Network');
            if (wired?.checked && !(wifi?.checked && SIGNAL[signal]))
                sign(spot, 'wired', 18.25, 15, c);
            else
                waves(spot, 18.25, 15, this.wave ?? (wifi?.checked ? bars() : 0), c);
        }
        sign(add(32, 'search', 'Search', 'search'), 'search', 16, 15, c);
        sign(add(38.6, 'control', 'Control Center', 'control'), 'switches', 19.3, 15, c);
        const now = GLib.DateTime.new_now_local();
        const half = env.desktop.get_string('clock-format') === '12h';
        const words = `${now.format('%a %b %-e')}  ${now.format(half ? '%-l:%M %p' : '%H:%M')}`;
        const w = Math.round((measure(words, 12.5, MEDIUM)[0] + 21) * 2) / 2;
        text(add(w, 'notes', words, 'notes', w), words, rect(0, 0, w, HIGH), 12.5, MEDIUM, c, 'center');
        right.width = (x + 10) * env.unit;
        // GNOME puts the one in its own bar to the right itself.
        if (root)
            right.x = root.width - right.width;
    }

    /** The title at a point of the stage. */
    at(x, y) {
        const [sx, sy] = [x * env.unit, y * env.unit];
        return this.items.find(({actor, on}) => {
            if (this.tucks.some(t => t.index === on && t.slide.end))
                return false;
            const e = actor.get_transformed_extents();
            return sx >= e.get_x() && sx < e.get_x() + e.get_width() && sy >= e.get_y() && sy < e.get_y() + e.get_height();
        });
    }

    press(item) {
        const same = this.lit === item && openSheet();
        closeSheet(same ? undefined : 0);
        if (!same)
            this.open(item);
    }

    /** Lights up a title for as long as the sheet that belongs to it is open. */
    light(which, on = Main.layoutManager.currentMonitor.index) {
        const item = this.items.find(i => i.which === which && i.on === on);
        this.lit?.back.hide();
        this.lit = item ?? null;
        item?.back.remove_all_transitions();
        item?.back.set({opacity: 255, visible: true});
        return () => {
            if (this.lit?.which === which) {
                const {back} = this.lit;
                back.ease({opacity: 0, duration: 200, onComplete: () => back.hide()});
                this.lit = null;
            }
        };
    }

    /** Opens what belongs to a title. The next one beside it is there at once, as on a Mac. */
    open(item, ms = isPanel(item.which) ? 220 : 150) {
        if (item.kind !== 'menu') {
            this.shell[item.kind]();
            return;
        }
        const beside = by => {
            const menus = this.items.filter(i => i.kind === 'menu' && i.on === item.on).sort((a, b) => a.actor.get_transformed_position()[0] - b.actor.get_transformed_position()[0]);
            const next = menus[(menus.findIndex(i => i.which === item.which) + by + menus.length) % menus.length];
            closeSheet(0);
            this.open(next, 0);
            return true;
        };
        // A title that was drawn a moment ago has no place of its own on the screen yet.
        const x = item.side.get_transformed_position()[0] + item.actor.x;
        const dark = this.light(item.which, item.on);
        const how = {
            on: item.on, ms, x: x / env.unit, right: (x + item.actor.width) / env.unit, y: Main.layoutManager.monitors[item.on].y / env.unit + TOP, step: beside, closed: dark, outside: (px, py) => this.outside(px, py),
            over: (px, py) => {
                const other = this.at(px, py);
                if (!other || other.kind !== 'menu' || other.which === item.which && other.on === item.on)
                    return false;
                closeSheet(0);
                this.open(other, 0);
                return true;
            },
        };
        if (isPanel(item.which))
            openPanel(item.which, how);
        else
            openMenu(rowsOf(item.which, this.app, this.shell), how);
    }

    /** For sheets: a press on the bar goes to the bar. */
    outside(x, y) {
        const item = this.at(x, y);
        if (item)
            this.press(item);
        return Boolean(item);
    }

    destroy() {
        this.unwatch();
        this.unwait?.();
        this.unlook?.();
        this.soon?.();
        this.beat?.();
        this.signals.forEach(([o, id]) => o.disconnect(id));
        this.restore?.();
        this.tucks.forEach(t => t.destroy());
        this.hold(true);
        const {panel} = Main;
        const home = panel.statusArea.quickSettings;
        if (home) {
            home.reactive = true;
            home.container.show();
        }
        this.strips.forEach(({root, left, right}) => [left, right, root].forEach(a => a?.destroy()));
        this.strips = null;
        panel.remove_style_class_name('linacos-bar');
        panel.remove_style_class_name('linacos-bar-black');
        panel._updatePanel();
    }
}
