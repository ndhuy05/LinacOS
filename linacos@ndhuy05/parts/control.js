// Control Center, and the small slider that shows up when a key changes the sound or the light.
import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import GdkPixbuf from 'gi://GdkPixbuf';
import GObject from 'gi://GObject';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {InjectionManager} from 'resource:///org/gnome/shell/extensions/extension.js';
import {Slider} from 'resource:///org/gnome/shell/ui/slider.js';

import {settings} from '../lib/apps.js';
import {box, EASE, fill, icon, inks, measure, MEDIUM, press, put, rect, REGULAR, SEMI, text, WHITE} from '../lib/draw.js';
import {env} from '../lib/env.js';
import {Glass} from '../lib/glass.js';
import {later} from '../lib/later.js';
import {dial, forget} from '../lib/light.js';
import {Mover} from '../lib/mover.js';
import {flip, flipDark, quick} from '../lib/quick.js';
import {openSheet, Sheet} from '../lib/sheet.js';
import {sign} from '../lib/signs.js';
import {Spring} from '../lib/spring.js';
import {openMenu, rowsOf} from './menus.js';

const STEP = 76, AIR = 12, WIDE = 4 * STEP + AIR;
const cell = (x, y, w, h) => rect(AIR + x * STEP, AIR + y * STEP, w * STEP - AIR, h * STEP - AIR);
const LINE_AT = 42;
const twoWay = GObject.BindingFlags.BIDIRECTIONAL | GObject.BindingFlags.SYNC_CREATE;

/** A line to drag, between two signs, tied to a slider of GNOME. */
function track(tile, value, from, to, name) {
    const s = put(new Slider(value), rect(from, LINE_AT - 12, to - from, 24), tile);
    s.accessible_name = name;
    return s;
}
function tie(slider, source) {
    const ties = ['maximum-value', 'overdrive-start', 'value'].map(p => source.bind_property(p, slider, p, twoWay));
    slider.connect('destroy', () => ties.forEach(t => t.unbind()));
    slider.connect('drag-end', () => source.emit('drag-end'));
}

let fetched = null, sized = {};

/** How large a picture is, read once because the song is drawn again for every change. */
function sizeOf(path) {
    if (sized.path !== path) {
        const [, w, h] = GdkPixbuf.Pixbuf.get_file_info(path);
        sized = {path, w, h};
    }
    return sized;
}

/** Shows the picture of a song. One from the web is fetched first, so that nothing waits for it. */
function cover(uri, show, art) {
    const file = Gio.File.new_for_uri(uri), here = file.get_path();
    if (here) {
        show(Gio.File.new_for_path(here));
        return;
    }
    const to = Gio.File.new_for_path(`${GLib.get_user_runtime_dir()}/linacos-cover-${GLib.compute_checksum_for_string(GLib.ChecksumType.SHA1, uri, -1)}`);
    if (fetched?.equal(to)) {
        show(to);
        return;
    }
    const cancel = new Gio.Cancellable();
    const id = art.connect('destroy', () => cancel.cancel());
    file.load_contents_async(cancel, (_, res) => {
        try {
            const [, bytes] = file.load_contents_finish(res);
            GLib.file_set_contents(to.get_path(), bytes);
            fetched?.delete(null);
            fetched = to;
            art.disconnect(id);
            show(to);
        } catch (e) {
            if (!cancel.is_cancelled())
                console.debug(`LinacOS: no picture for the song: ${e.message}`);
        }
    });
}

export function openControl(shell) {
    const {currentMonitor: m} = Main.layoutManager, u = env.unit;
    const [mx, my, mw] = [m.x / u, m.y / u, m.width / u];
    const ink = inks('tile');
    const signals = [], cfg = env.settings;
    const wifi = quick.wifi?.visible || !quick.wired?.visible;

    // The whole tile gives way, whichever part of it is pressed.
    const button = (tile, r, radius, name, act) => {
        const b = press(tile, r, radius, name, act, ink.hover);
        b.connect('notify::pressed', () => bulge(views.indexOf(tile), b.pressed ? 1 : 0));
        return b;
    };
    /** What there is to choose, in the place of the tile. */
    const more = (r, which) => () => {
        sheet.close();
        openMenu(rowsOf(which, null, shell), {
            on: m.index, x: sheet.x + r.x, y: sheet.y + r.y, ms: 200, quiet: true, closed: shell.bar.light('control'), outside: (x, y) => shell.bar.outside(x, y),
        });
    };

    // With the name of what it is and whether it is on. Its sign switches it, the rest shows more.
    const pill = (r, what, name, toggle, which) => tile => {
        const live = Boolean(toggle?.visible && toggle.reactive), on = live && toggle.checked;
        const state = on ? toggle.subtitle || 'On' : live ? 'Off' : 'Not available';
        button(tile, rect(0, 0, r.w, r.h), 32, `${name}, ${state}`, more(r, which));
        fill(tile, rect(14, 14, 36, 36), 18, on ? WHITE : [255, 255, 255, 0.24]);
        const b = button(tile, rect(14, 14, 36, 36), 18, name, () => live && flip(toggle));
        b.checked = on;
        sign(b, what, 18, 18, on ? ink.accent : WHITE);
        const wide = r.w - 64, lines = measure(state, 11, MEDIUM)[0] > wide ? 2 : 1;
        text(tile, name, rect(56, r.h / 2 - 9.5 - 7 * lines, wide, 16.5), 12.5, SEMI, WHITE);
        text(tile, state, rect(56, r.h / 2 + 7 - 7 * lines, wide, lines > 1 ? 28 : 16.5), 11, MEDIUM, WHITE, 'left', lines > 1);
    };
    const round = (r, what, name, act, on = false) => tile => {
        if (on)
            fill(tile, rect(0, 0, r.w, r.h), 32, WHITE);
        button(tile, rect(0, 0, r.w, r.h), 32, name, act).checked = on;
        sign(tile, what, r.w / 2, r.h / 2, on ? ink.accent : WHITE, ink.faint);
    };
    const missing = tile => text(tile, 'Not available for this device', rect(17, LINE_AT - 9, 250, 18), 11, REGULAR, ink.dim);
    const line = (r, name, fillIn, which) => tile => {
        if (which)
            button(tile, rect(0, 0, r.w, r.h), 25, `${name} Options`, more(r, which));
        text(tile, name, rect(16, 9.5, 200, 17), 12.5, SEMI, WHITE);
        if (!fillIn(tile))
            missing(tile);
    };
    const light = tile => {
        const slider = value => {
            sign(tile, 'dim', 23.4, LINE_AT, WHITE);
            sign(tile, 'bright', 267.5, LINE_AT, WHITE);
            return track(tile, value, 37, 254, 'Display');
        };
        // GNOME has one slider for the screens it can change, whichever one this is.
        const screens = global.backend.get_monitor_manager().get_logical_monitors().find(l => l.get_number() === m.index)?.get_monitors() ?? [];
        if (screens.some(s => s.get_backlight())) {
            if (quick.light?.visible)
                tie(slider(0), quick.light.slider);
            return Boolean(quick.light?.visible);
        }
        let there = true;
        tile.connect('destroy', () => (there = false));
        dial(screens[0]?.get_connector(), found => {
            if (!there)
                return;
            if (!found) {
                missing(tile);
                return;
            }
            const s = slider(found.value);
            s.connect('notify::value', () => found.set(s.value));
        });
        return true;
    };
    const sound = tile => {
        if (!quick.sound?.visible)
            return false;
        sign(tile, 'quiet', 21, LINE_AT, WHITE);
        sign(tile, 'loud', 231, LINE_AT, WHITE);
        tie(track(tile, 0, 34, 214, 'Sound'), quick.sound.slider);
        const to = rect(292 - 40, LINE_AT - 13, 26, 26);
        fill(tile, to, 13, [255, 255, 255, 0.2]);
        button(tile, to, 13, 'Sound Output', more(at.sound, 'sound'));
        sign(tile, 'output', 292 - 27, LINE_AT, WHITE);
        return true;
    };
    const glass = tile => {
        sign(tile, 'clear', 23.4, LINE_AT, ink.dim);
        sign(tile, 'solid', 267.5, LINE_AT, ink.dim);
        const s = track(tile, env.solid, 37, 254, 'Liquid Glass');
        s.addMark(0.5);
        s.connect('notify::value', () => cfg.set_double('glass', s.value));
        fill(tile, rect((37 + 254) / 2 - 1.3, LINE_AT + 7.7, 2.6, 2.6), 1.3, ink.dim);
        return true;
    };
    const media = tile => {
        const all = quick.players, player = all.find(p => p.status === 'Playing') ?? all[0];
        if (player?.app || player?._mprisProxy?.CanRaise)
            button(tile, rect(0, 0, 140, 140), 32.9, 'Open Player', go(() => player.raise()));
        const art = fill(tile, rect(14, 14, 40, 40), 9, ink.hover);
        if (player?.trackCoverUrl) {
            cover(player.trackCoverUrl, file => {
                // All of it, as wide or as high as there is room.
                const {w, h} = sizeOf(file.get_path()), k = 40 / Math.max(w, h);
                if (!(w > 0 && h > 0))
                    return;
                put(art, rect(14 + (40 - w * k) / 2, 14 + (40 - h * k) / 2, w * k, h * k));
                art.style = `border-radius: ${Math.min(9, 0.225 * Math.min(w, h) * k)}px; background-image: url("${file.get_uri()}"); background-size: cover;`;
            }, art);
        }
        const artist = player?.trackArtists?.join(', ');
        const y = artist ? 62 : 71.5;
        text(tile, player?.trackTitle || 'Not Playing', rect(14, y, 112, 16.5), 12.5, SEMI, WHITE);
        if (artist)
            text(tile, artist, rect(14, y + 16.5, 112, 16.5), 11, MEDIUM, ink.dim);
        const buttons = [
            ['back', 'Previous', player?.canGoPrevious, () => player.previous()],
            [player?.status === 'Playing' ? 'pause' : 'play', 'Play or Pause', Boolean(player), () => player.playPause()],
            ['next', 'Next', player?.canGoNext, () => player.next()],
        ];
        buttons.forEach(([what, name, live, act], i) => {
            const x = 70 - 56.8 + i * 40.8;
            if (live)
                button(tile, rect(x, 95, 32, 32), 16, name, act);
            sign(tile, what, x + 16, 111, live ? WHITE : i === 1 ? ink.dim : ink.faint, undefined, i === 1 ? 1 : 0.9);
        });
    };

    const capsule = (r, f) => ({r, radius: r.h / 2, draw: f(r)});
    const at = {
        net: cell(0, 0, 2, 1), blue: cell(0, 1, 2, 1), night: cell(0, 2, 2, 1), focus: cell(2, 3, 2, 1),
        windows: cell(2, 2, 1, 1), cast: cell(3, 2, 1, 1), half: cell(0, 3, 1, 1), shot: cell(1, 3, 1, 1),
        display: cell(0, 4, 4, 1), sound: cell(0, 5, 4, 1), glass: cell(0, 6, 4, 1),
    };
    const go = act => () => {
        sheet.close(0);
        act();
    };
    const tiles = () => [
        capsule(at.net, r => wifi ? pill(r, 'wifi', 'Wi-Fi', quick.wifi, 'wifi') : pill(r, 'wired', 'Network', quick.wired, 'wifi')),
        capsule(at.blue, r => pill(r, 'bluetooth', 'Bluetooth', quick.bluetooth, 'bluetooth')),
        capsule(at.night, r => pill(r, 'sun', 'Night Light', quick.night, 'display')),
        capsule(at.focus, r => pill(r, 'moon', 'Focus', quick.focus, 'focus')),
        capsule(at.windows, r => round(r, 'windows', 'Mission Control', go(() => shell.mission()))),
        capsule(at.cast, r => round(r, 'cast', 'Displays', go(() => settings('display')))),
        capsule(at.half, r => round(r, 'half', 'Dark Mode', flipDark, quick.dark?.checked)),
        capsule(at.shot, r => round(r, 'camera', 'Screenshot', go(() => Main.screenshotUI.open()))),
        {r: cell(2, 0, 2, 2), radius: 32.9, draw: media},
        {r: at.display, radius: 25, draw: line(at.display, 'Display', light, 'display')},
        {r: at.sound, radius: 25, draw: line(at.sound, 'Sound', sound, 'sound')},
        ...my + 38 + 544 <= shell.dock.roof(m.index) ? [{r: at.glass, radius: 25, draw: line(at.glass, 'Liquid Glass', glass)}] : [],
    ];
    const places = tiles();
    const swell = places.map(() => new Spring(0, 24, 0.45));
    // Its longer side gets 5 points longer.
    const size = i => 1 + 5 * swell[i].x / Math.max(places[i].r.w, places[i].r.h);
    const panes = () => places.map(({r, radius}, i) => {
        const k = size(i), [w, h] = [r.w * k, r.h * k];
        return {make: 'tile', ...rect(r.x + (r.w - w) / 2, r.y + (r.h - h) / 2, w, h), r: radius * k};
    });
    const sheet = new Sheet({
        name: 'control', x: mx + mw - 2 - WIDE, y: my + 30, shade: 'tile', quiet: true, panes: panes(),
        outside: (x, y) => shell.bar.outside(x, y),
        closed() {
            dark();
            mover.stop();
            soon?.();
            signals.forEach(([o, id]) => o.disconnect(id));
        },
    });
    const views = places.map(({r}) => box(sheet.body, r));
    views.forEach(v => v.set_pivot_point(0.5, 0.5));
    const mover = new Mover(sheet.root, dt => {
        const moving = swell.map(s => !s.still && s.step(dt)).some(Boolean);
        sheet.set(panes(), 'tile');
        views.forEach((v, i) => {
            const k = size(i);
            v.set_scale(k, k);
            // Writing holds still: letters that are drawn larger show slivers of each other.
            for (const t of v.get_children().filter(c => c instanceof St.Label))
                t.set({scale_x: 1 / k, scale_y: 1 / k, translation_x: (t.x - v.width / 2) * (1 / k - 1), translation_y: (t.y - v.height / 2) * (1 / k - 1)});
        });
        return moving;
    });
    const bulge = (i, to) => {
        swell[i]?.to(to);
        mover.go();
    };
    // The sliders stay, or drawing them again would end a drag.
    const draw = () => tiles().forEach((t, i) => {
        if (i > 8 && views[i].get_n_children())
            return;
        views[i].destroy_all_children();
        bulge(i, 0);
        t.draw(views[i]);
    });
    let soon = null;
    const again = () => {
        soon ??= later(30, () => {
            soon = null;
            draw();
        });
    };
    for (const t of [quick.wifi, quick.wired, quick.bluetooth, quick.night, quick.focus, quick.dark].filter(Boolean)) {
        for (const what of ['checked', 'subtitle', 'visible'])
            signals.push([t, t.connect(`notify::${what}`, again)]);
    }
    for (const p of quick.players)
        signals.push([p, p.connect('changed', again)]);
    if (quick.music)
        signals.push([quick.music, quick.music.connect('player-removed', again)]);
    const dark = shell.bar.light('control');
    draw();
    return sheet.open(200, 8);
}

/** The tile that shows for a moment how loud or bright it is now. */
export class Level {
    constructor() {
        this.ways = new InjectionManager();
        const way = (name, f) => this.ways.overrideMethod(Main.osdWindowManager, name, () => f);
        way('showAll', (what, label, level, most) => this.show(what, label, level, most));
        way('showOne', (on, what, label, level, most) => this.show(what, label, level, most, on));
        way('show', (what, label, levels) => {
            const [on, {level, maxLevel} = {}] = Object.entries(levels)[0] ?? [];
            this.show(what, label, level, maxLevel, on);
        });
        way('hideAll', () => this.hide(0));
        this.signal = Main.layoutManager.connect('monitors-changed', forget);
    }

    show(what, label, level, most = 1, on = Main.layoutManager.primaryIndex) {
        const {primaryMonitor, monitors: {[on]: m}} = Main.layoutManager, u = env.unit;
        // Control Center lies in the same corner and shows it already.
        if (!m || openSheet()?.name === 'control')
            return;
        const names = what?.get_names?.()[0] ?? '';
        const name = label || (/brightness/.test(names) ? 'Display' : /microphone|audio-input/.test(names) ? 'Microphone' : /audio|volume/.test(names) ? 'Sound' : '');
        const bar = level !== null && level !== undefined;
        this.unhide?.();
        const fresh = !this.root;
        if (fresh) {
            this.root = new St.Widget({name: 'linacos-level', style_class: 'linacos'});
            this.root.add_child(new Glass([{make: 'tile', ...rect(0, 0, 292, 64), r: 25}], 'tile'));
            this.body = box(this.root, rect(0, 0, 292, 64));
            Main.layoutManager.addTopChrome(this.root);
            this.root.opacity = 0;
        }
        // Below a notification, which comes to the same corner.
        const {_banner: note, _bannerBin: bin} = Main.messageTray;
        const top = note && m === primaryMonitor ? Main.messageTray.get_transformed_position()[1] + bin.height : m.y;
        put(this.root, rect((m.x + m.width) / u - 306, Math.max(m.y / u + 42, top / u + 8), 292, 64));
        this.body.destroy_all_children();
        const dim = inks('tile').dim;
        text(this.body, name, rect(16, 9.5, 260, 17), 12.5, SEMI, WHITE);
        if (what)
            icon(this.body, what, rect(16, LINE_AT - 8, 16, 16), WHITE);
        if (bar) {
            const wide = 232, share = Math.min(Math.max(level / Math.max(most > 0 ? most : 1, 1), 0), 1);
            fill(this.body, rect(42, LINE_AT - 2, wide, 4), 2, [255, 255, 255, 0.22]);
            const now = fill(this.body, rect(42, LINE_AT - 2, wide * (fresh ? share : this.share), 4), 2, WHITE);
            now.ease({width: wide * share * u, duration: 100, mode: Clutter.AnimationMode.EASE_OUT_QUAD});
            this.share = share;
        } else {
            text(this.body, label ? '' : 'Changed', rect(42, LINE_AT - 9, 200, 18), 11, REGULAR, dim);
        }
        this.root.remove_all_transitions();
        this.root.ease({opacity: 255, duration: 120, mode: EASE});
        this.unhide = later(1500, () => this.hide(225));
    }

    hide(ms) {
        this.unhide?.();
        const {root} = this;
        root?.ease({opacity: 0, duration: ms, mode: EASE, onComplete: () => {
            root.destroy();
            if (this.root === root)
                this.root = null;
        }});
    }

    destroy() {
        Main.layoutManager.disconnect(this.signal);
        this.ways.clear();
        this.unhide?.();
        this.root?.destroy();
        this.root = null;
    }
}
