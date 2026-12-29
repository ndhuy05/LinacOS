// The panels behind the signs of the bar and the tiles of Control Center: a title, often with a
// switch, and rows with round signs. Measured on pictures of the ones of macOS.
import Atk from 'gi://Atk';
import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import {settings} from '../lib/apps.js';
import {BOLD, box, EASE, fadeTo, fill, hex, icon, inks, press, rect, REGULAR, SEMI, text, WHITE} from '../lib/draw.js';
import {env} from '../lib/env.js';
import {later} from '../lib/later.js';
import {flip, flipDark, quick} from '../lib/quick.js';
import {Sheet} from '../lib/sheet.js';
import {sign, waves} from '../lib/signs.js';
import {brightness, tie, track} from '../lib/slider.js';

const WIDE = 300, SIDE = 14.5, EDGE = 5, IN = 7;
const HIGH = {head: 31, note: 16.5, line: 12, label: 21, item: 31, slide: 30, link: 22};
const LINE = {kind: 'line'};

const head = (name, toggle, note) => toggle && !toggle.reactive ? {kind: 'head', name, note: 'Not Available'}
    : {kind: 'head', name, note, on: toggle?.checked, act: toggle && (() => flip(toggle)), stays: true};
const note = name => ({kind: 'note', name});
const label = name => ({kind: 'label', name});
const item = (name, what, on, act, more) => ({kind: 'item', name, what, on: Boolean(on), act, ...more});
const link = (name, page) => ({kind: 'link', name, act: () => settings(page)});
const pick = (list, what) => list.map(o => item(o.name, o.icon ?? what, o.active, o.join, {stays: true}));

/** What each of them holds. `open` tells whether the networks nobody joined before are listed too. */
const PANELS = {
    battery() {
        const b = quick.battery, state = b?.State;
        // As UPower counts them: 1 charges, 2 runs down, 4 is full.
        return [
            head('Battery', null, b ? `${Math.round(b.Percentage)}%` : 'None'),
            b && note(`Power Source: ${state === 2 ? 'Battery' : 'Power Adapter'}`),
            state === 1 && note('Charging'), state === 4 && note('Fully Charged'),
            LINE, label('Energy Mode'), ...pick(quick.profiles),
            LINE, link('Battery Settings…', 'power'),
        ];
    },
    wifi(open) {
        const wifi = quick.wifi?.visible ? quick.wifi : null, all = wifi?.checked ? quick.networks : [];
        const [known, others] = [true, false].map(want => all.filter(n => n.known === want)
            .map(n => item(n.name, n.bars, n.active, n.join, {lock: n.secure})));
        return [
            head(wifi ? 'Wi‑Fi' : 'Network', wifi),
            !wifi && quick.wired?.visible && item('Wired', 'wired', quick.wired.checked, () => flip(quick.wired), {stays: true}),
            LINE, known.length && label(known.length > 1 ? 'Known Networks' : 'Known Network'), ...known,
            LINE, others.length && {kind: 'link', name: 'Other Networks', fold: open, act: null, stays: true}, ...open ? others : [],
            LINE, link(wifi ? 'Wi‑Fi Settings…' : 'Network Settings…', wifi ? 'wifi' : 'network'),
        ];
    },
    bluetooth() {
        const blue = quick.bluetooth?.visible ? quick.bluetooth : null;
        return [
            head('Bluetooth', blue, blue ? null : 'Not Available'),
            LINE, label('Devices'), ...blue?.checked ? pick(quick.devices, 'bluetooth') : [],
            LINE, link('Bluetooth Settings…', 'bluetooth'),
        ];
    },
    focus: () => [
        head('Focus'), quick.focus?.checked && note('On'), LINE,
        quick.focus && item('Do Not Disturb', 'moon', quick.focus.checked, () => flip(quick.focus), {stays: true, tint: 0x5e5ce6}),
        LINE, link('Focus Settings…', 'notifications'),
    ],
    display: () => [
        head('Display'), {kind: 'slide', name: 'Display'},
        LINE,
        quick.dark && item('Dark Mode', 'half', quick.dark.checked, flipDark, {stays: true}),
        quick.night?.visible && item('Night Light', 'sun', quick.night.checked, () => flip(quick.night), {stays: true}),
        LINE, link('Display Settings…', 'display'),
    ],
    sound: () => [
        head('Sound'), quick.sound?.visible && {kind: 'slide', name: 'Sound'},
        LINE, label('Output'), ...pick(quick.outputs, 'loud'),
        LINE, link('Sound Settings…', 'sound'),
    ],
};
export const isPanel = which => which in PANELS;

/** Without what is missing, and lines and labels that have nothing after them. */
function tidy(rows) {
    rows = rows.filter(Boolean);
    rows = rows.filter((row, i) => row.kind !== 'label' || rows[i + 1]?.kind === 'item');
    return rows.filter((row, i) => row.kind !== 'line' || rows[i + 1]?.kind !== 'line');
}
const tall = rows => rows.reduce((sum, row) => sum + HIGH[row.kind], 2 * EDGE);

/** Opens one on the screen `on`, with its right side at `right` where `x` leaves it no room. The rest is as for a menu. */
export function openPanel(which, {on, x, right = Infinity, y, ms = 0, quiet, step, over, outside, closed}) {
    const area = Main.layoutManager.monitors[on];
    const [mx, my, mw, mh] = [area.x, area.y, area.width, area.height].map(v => v / env.unit);
    const foot = my + mh - 5;
    let ink, open = false, seen = '', was = null, gone = false, unwait = null;

    const sheet = new Sheet({
        quiet, name: 'panel', shade: 'menu', outside,
        x: Math.max(x + WIDE + 5 > mx + mw ? Math.min(right, mx + mw - 5) - WIDE : x, mx + 5),
        y: Math.max(Math.min(y, foot - tall(tidy(PANELS[which](false)))), my + 30),
        over: (px, py, inside) => !inside && over?.(px, py) ? Clutter.EVENT_STOP : Clutter.EVENT_PROPAGATE,
        key(symbol) {
            const {TAB_FORWARD, TAB_BACKWARD} = St.DirectionType;
            switch (symbol) {
            case Clutter.KEY_Down: return sheet.body.navigate_focus(global.stage.key_focus, TAB_FORWARD, true);
            case Clutter.KEY_Up: return sheet.body.navigate_focus(global.stage.key_focus, TAB_BACKWARD, true);
            case Clutter.KEY_Left: return step?.(-1) ?? false;
            case Clutter.KEY_Right: return step?.(1) ?? false;
            }
            return false;
        },
        closed() {
            gone = true;
            unwait?.();
            signals.forEach(([o, id]) => o.disconnect(id));
            if (which === 'wifi')
                quick.look(false);
            closed?.();
        },
    });
    sheet.root.add_style_class_name('linacos-panel');

    const button = (r, row, hover) => {
        const said = [row.name, row.lock && 'secure', typeof row.what === 'number' && `signal ${row.what} of 3`, row.fold !== undefined && (row.fold ? 'expanded' : 'collapsed')];
        const b = press(sheet.body, r, 7.5, said.filter(Boolean).join(', '), () => act(row), hover);
        b.row = row.name;
        return b;
    };
    const act = row => {
        if (row.fold !== undefined)
            open = !open;
        // A question for a password needs the keyboard.
        if (!row.stays)
            sheet.close();
        row.act?.();
        // GNOME marks a new output a moment after it was chosen.
        if (row.stays)
            [0, 200].forEach(ms => later(ms, draw));
    };
    const DRAW = {
        head(row, top) {
            text(sheet.body, row.name, rect(SIDE, top, 200, 30), 13, BOLD, ink.text);
            if (row.note)
                text(sheet.body, row.note, rect(WIDE - SIDE - 100, top, 100, 30), 13, REGULAR, ink.dim, 'right');
            if (!row.act)
                return;
            const r = rect(WIDE - SIDE - 38, top + 5, 38, 20), at = lit => r.x + (lit ? 14 : 2);
            const b = button(r, row);
            b.set({checked: row.on, accessible_role: Atk.Role.TOGGLE_BUTTON});
            const ring = fill(sheet.body, rect(r.x - 3, r.y - 3, r.w + 6, r.h + 6), 13, fadeTo(ink.accent, 0.45));
            ring.hide();
            b.connect('key-focus-in', () => ring.show());
            b.connect('key-focus-out', () => ring.hide());
            fill(sheet.body, r, 10, row.on ? ink.accent : ink.faint);
            const knob = fill(sheet.body, rect(at(was ?? row.on), r.y + 2, 22, 16), 8, WHITE);
            if (was !== null && was !== row.on)
                knob.ease({x: at(row.on) * env.unit, duration: 180, mode: EASE});
            was = row.on;
        },
        note: (row, top) => text(sheet.body, row.name, rect(SIDE, top, WIDE - 2 * SIDE, HIGH.note), 12.5, REGULAR, ink.dim),
        line: (_, top) => fill(sheet.body, rect(SIDE, top + 6, WIDE - 2 * SIDE, 1), 0, ink.line),
        label: (row, top) => text(sheet.body, row.name, rect(SIDE, top, 200, HIGH.label), 12.5, SEMI, ink.dim),
        item(row, top) {
            const {body} = sheet, y0 = top + HIGH.item / 2, color = !row.on ? ink.text : row.tint ? hex(row.tint) : WHITE;
            button(rect(IN, top, WIDE - 2 * IN, HIGH.item), row, ink.hover).checked = row.on;
            fill(body, rect(SIDE, y0 - 13, 26, 26), 13, !row.on ? ink.hover : row.tint ? WHITE : ink.accent);
            if (typeof row.what === 'number')
                waves(body, SIDE + 13, y0, row.what, color, 0.75);
            else if (/[- ]/.test(row.what))
                icon(body, Gio.icon_new_for_string(row.what), rect(SIDE + 5, y0 - 8, 16, 16), color);
            else
                sign(body, row.what, SIDE + 13, y0, color, color, 0.75);
            text(body, row.name, rect(SIDE + 34, top, WIDE - 2 * SIDE - 34 - (row.lock ? 20 : 0), HIGH.item), 12.5, REGULAR, ink.text);
            if (row.lock)
                sign(body, 'lock', WIDE - SIDE - 6, y0, ink.dim);
        },
        slide(row, top) {
            // Of its own, so that an answer that comes after it was drawn again finds it gone.
            const y0 = 13, body = box(sheet.body, rect(0, top, WIDE, HIGH.slide)), sound = row.name === 'Sound';
            const make = value => {
                sign(body, sound ? 'quiet' : 'dim', SIDE + 8, y0, ink.dim);
                sign(body, sound ? 'loud' : 'bright', WIDE - SIDE - 9, y0, ink.dim);
                return track(body, value, SIDE + 22, WIDE - SIDE - 24, y0, row.name);
            };
            if (sound)
                tie(make(0), quick.sound.slider);
            else
                brightness(body, on, make, () => text(body, 'Not available for this device', rect(SIDE, 0, 250, 24), 12.5, REGULAR, ink.dim));
        },
        link(row, top) {
            button(rect(IN, top, WIDE - 2 * IN, HIGH.link), row, ink.hover);
            const fold = row.fold !== undefined;
            text(sheet.body, row.name, rect(SIDE, top, 240, HIGH.link), 12.5, fold ? SEMI : REGULAR, fold ? ink.dim : ink.text);
            if (fold)
                sign(sheet.body, row.fold ? 'down' : 'right', WIDE - SIDE - 6, top + HIGH.link / 2, ink.dim);
        },
    };

    const parts = () => sheet.body.get_children().flatMap(c => [c, ...c.get_children()]).filter(c => c.can_focus);
    /** Draws it again if anything in it is new, but not under a finger. */
    function draw() {
        if (gone || parts().some(c => c.pressed || c._grab))
            return;
        let rows = tidy(PANELS[which](open));
        // On a low screen the last ones are left out, but never the way to the settings.
        for (let i = rows.length; i-- && sheet.y + tall(rows) > foot;) {
            if (rows[i].kind === 'item')
                rows.splice(i, 1);
        }
        rows = tidy(rows);
        const now = `${env.dark}${JSON.stringify(rows)}`;
        if (now === seen)
            return;
        seen = now;
        ink = inks('menu');
        const id = c => c.row ?? c.accessible_name, twins = c => parts().filter(o => id(o) === id(c));
        const at = parts().find(c => c === global.stage.key_focus), name = at && id(at), nth = at && twins(at).indexOf(at);
        sheet.root.grab_key_focus();
        sheet.body.destroy_all_children();
        let top = EDGE;
        for (const row of rows) {
            DRAW[row.kind](row, top);
            top += HIGH[row.kind];
        }
        sheet.set([{make: 'menu', ...rect(0, 0, WIDE, top + EDGE), r: 13}], 'menu');
        if (at)
            parts().filter(c => id(c) === name)[nth]?.grab_key_focus();
    }
    const signals = [quick.wifi, quick.wired, quick.bluetooth, quick.focus, quick.dark, quick.night].filter(Boolean)
        .map(t => [t, t.connect('notify::checked', () => later(0, draw))]);
    // Networks and devices come and go.
    const wait = () => {
        unwait = later(1000, () => {
            draw();
            wait();
        });
    };
    if (which === 'wifi')
        quick.look(true);
    draw();
    wait();
    return sheet.open(ms);
}
