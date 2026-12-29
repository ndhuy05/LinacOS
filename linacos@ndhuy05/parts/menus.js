// Menus: how they look and move, and what is in the ones of the bar.
import Atk from 'gi://Atk';
import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {getDefault as systemActions} from 'resource:///org/gnome/shell/misc/systemActions.js';

import {FILES, lookup, open, settings} from '../lib/apps.js';
import {css, fill, icon, inks, measure, put, rect, REGULAR, text, WHITE} from '../lib/draw.js';
import {env} from '../lib/env.js';
import {later} from '../lib/later.js';
import {flip as press, flipDark, quick} from '../lib/quick.js';
import {Sheet} from '../lib/sheet.js';
import {sign} from '../lib/signs.js';
import {center, front, now, snap, type, windowsOf} from '../lib/windows.js';

const ROW = 24, LINE_ROW = 11, EDGE = 5;
export const LINE = {line: true};
/** A row: what it says and does. `more` is any of icon, key, check and live (false greys it out). */
export const r = (label, act, more = {}) => ({label, act, live: true, ...more});
const high = row => row.line ? LINE_ROW : ROW;

/**
 * Opens a menu on the screen `on` at `x`, `y`, or with its foot at `y` and around `x` when it is `above` something.
 * `step(by)` goes to the menu beside it. It fades in over `ms`.
 */
export function openMenu(rows, {on, x, y, above = false, ms = 0, quiet, step, over, outside, closed}) {
    rows = rows.filter(Boolean).filter((row, i, all) => !row.line || all[i + 1] && !all[i + 1].line && all.slice(0, i).some(r => !r.line));
    const ink = inks('menu');
    const ticks = rows.some(row => row.check);
    const left = row => row.icon ? 41.5 : ticks ? 28 : 16;
    const wide = row => row.line ? 0 : left(row) + measure(row.label, 12.5, REGULAR)[0] + (row.key ? measure(row.key, 12.5, REGULAR)[0] + 28 : 0);
    const w = Math.ceil(Math.max(150, ...rows.map(wide))) + 18;
    const h = rows.reduce((sum, row) => sum + high(row), 0) + 2 * EDGE;
    const area = Main.layoutManager.monitors[on];
    const [mx, my, mw, mh] = [area.x, area.y, area.width, area.height].map(v => v / env.unit);
    x = Math.min(Math.max(above ? x - w / 2 : x, mx + 5), mx + mw - w - 5);
    y = Math.min(Math.max(above ? y - h : y, my + 30), my + mh - h - 5);

    let pick = -1, done = false;
    const parts = [];
    const choose = i => {
        if (done || i === pick)
            return;
        const show = (n, on) => {
            const p = parts[n];
            if (!p)
                return;
            p.lit.visible = on;
            for (const [actor, color] of p.inks)
                actor.style = actor.style.replace(/color: rgba[^;]*;/, `color: ${css(on ? WHITE : color)};`);
            if (p.tick)
                [p.tick[0].visible, p.tick[1].visible] = [!on, on];
        };
        show(pick, false);
        pick = i;
        show(pick, true);
        parts[pick]?.row.grab_key_focus();
    };
    const act = () => {
        const row = rows[pick];
        if (done || !row?.act)
            return;
        done = true;
        const {lit} = parts[pick];
        lit.hide();
        later(70, () => {
            lit.show();
            later(45, () => {
                sheet.close();
                row.act();
            });
        });
    };
    const move = by => {
        const live = rows.map((row, i) => row.live && !row.line ? i : -1).filter(i => i >= 0);
        if (live.length)
            choose(by > 0 ? live.find(i => i > pick) ?? live[0] : live.findLast(i => i < pick) ?? live.at(-1));
        return true;
    };
    const rowAt = py => {
        let top = y + EDGE;
        return rows.findIndex(row => py >= top && py < (top += high(row)));
    };
    const sheet = new Sheet({
        quiet,
        name: 'menu', x, y, closed, outside, shade: 'menu', panes: [{make: 'menu', ...rect(0, 0, w, h), r: 12}],
        over(px, py, inside) {
            if (!inside && over?.(px, py))
                return Clutter.EVENT_STOP;
            const i = inside ? rowAt(py) : -1;
            choose(rows[i]?.live && !rows[i].line ? i : -1);
            return Clutter.EVENT_STOP;
        },
        key(symbol) {
            switch (symbol) {
            case Clutter.KEY_Down: return move(1);
            case Clutter.KEY_Up: return move(-1);
            case Clutter.KEY_Left: return step?.(-1) ?? false;
            case Clutter.KEY_Right: return step?.(1) ?? false;
            case Clutter.KEY_Return: case Clutter.KEY_KP_Enter: case Clutter.KEY_space:
                act();
                return true;
            }
            return false;
        },
    });
    sheet.root.connect('button-release-event', act);
    sheet.root.connect('touch-event', (_, e) => {
        if (e.type() !== Clutter.EventType.TOUCH_END)
            return Clutter.EVENT_PROPAGATE;
        choose(rowAt(e.get_coords()[1] / env.unit));
        act();
        return Clutter.EVENT_STOP;
    });
    let top = EDGE;
    for (const row of rows) {
        const q = rect(0, top, w, high(row));
        top += q.h;
        if (row.line) {
            fill(sheet.body, rect(16, q.y + q.h / 2 - 0.5, w - 32, 1), 0, ink.line);
            parts.push(null);
            continue;
        }
        const line = put(new St.Widget({accessible_role: Atk.Role.MENU_ITEM, accessible_name: row.label, can_focus: true}), q, sheet.body);
        const color = row.live ? ink.text : ink.faint;
        const p = {row: line, lit: fill(line, rect(5, 0, w - 10, q.h), 7.5, ink.accent), inks: []};
        p.lit.hide();
        if (row.check) {
            p.tick = [ink.text, WHITE].map(c => sign(line, 'check', 17, q.h / 2, c));
            p.tick[1].hide();
        }
        if (row.icon)
            p.inks.push([icon(line, row.icon, rect(17, (q.h - 16) / 2, 16, 16), color), color]);
        const x0 = left(row);
        p.inks.push([text(line, row.label, rect(x0, 0, w - x0 - 12, q.h), 12.5, REGULAR, color), color]);
        if (row.key)
            p.inks.push([text(line, row.key, rect(w / 2, 0, w / 2 - 18, q.h), 12.5, REGULAR, ink.faint, 'right'), ink.faint]);
        parts.push(p);
    }
    return sheet.open(ms);
}

const terminal = id => /terminal|ptyxis|console|kitty|alacritty|wezterm|xterm|tilix|ghostty/i.test(id);
const short = title => title.length > 48 ? `${title.slice(0, 48)}…` : title || 'Window';
export const closeAll = n => n > 1 ? 'Close All Windows' : 'Close Window';
/** What the program itself offers to start, like a private window. */
export const actionsOf = app => app?.app_info?.list_actions().map(a => r(app.app_info.get_action_name(a), () => app.launch_action(a, now(), -1))) ?? [];
const folder = name => {
    const path = GLib.get_user_special_dir(GLib.UserDirectory[`DIRECTORY_${name}`]);
    return path && GLib.filename_to_uri(path, null);
};

/** The titles between the logo and the right side. */
export const titles = app => ['app', 'File', 'Edit', 'View', ...app?.get_id() === FILES ? ['Go'] : [], 'Window', 'Help'];

/** What a menu of the bar holds. `shell` has the parts that some rows open. */
export function rowsOf(which, app, shell) {
    const id = app?.get_id() ?? '', win = front(), own = windowsOf(app);
    const some = own.includes(win), term = terminal(id), files = id === FILES;
    // The keys go to the window, which has the keyboard again a moment after the menu closed.
    const keys = (label, shown, ...names) => r(label, () => later(60, () => type(...names)), {key: shown, live: some});
    const ctrl = (label, k, name = k.toLowerCase()) => keys(label, `Ctrl+${k}`, 'Control_L', name);
    const shift = (label, k) => keys(label, `Ctrl+Shift+${k}`, 'Control_L', 'Shift_L', k.toLowerCase());
    const cfg = env.settings, size = cfg.get_int('dock-size');
    const flip = name => () => cfg.set_boolean(name, !cfg.get_boolean(name));
    const session = systemActions();
    switch (which) {
    case 'logo': {
        const store = ['snap-store_snap-store.desktop', 'org.gnome.Software.desktop'].map(lookup).find(Boolean);
        const monitor = ['org.gnome.SystemMonitor.desktop', 'gnome-system-monitor.desktop', 'net.nokyan.Resources.desktop'].map(lookup).find(Boolean);
        return [
            r('About This Computer', () => shell.about(), {icon: 'computer-symbolic'}),
            LINE,
            r('Settings', () => settings(), {icon: 'emblem-system-symbolic'}),
            store && r(store.get_name(), () => store.activate(), {icon: 'system-software-install-symbolic'}),
            LINE,
            r('Magnify Dock Icons', flip('magnify'), {check: cfg.get_boolean('magnify')}),
            r('Automatically Hide the Dock', flip('autohide'), {check: cfg.get_boolean('autohide')}),
            r('Automatically Hide the Menu Bar', flip('hide-bar'), {check: cfg.get_boolean('hide-bar')}),
            r('Larger Dock', () => cfg.set_int('dock-size', size + 8), {live: size < 96}),
            r('Smaller Dock', () => cfg.set_int('dock-size', size - 8), {live: size > 32}),
            LINE,
            monitor && r(monitor.get_name(), () => monitor.activate()),
            LINE,
            r('Suspend', () => session.activateSuspend(), {live: session.canSuspend}),
            r('Restart…', () => session.activateRestart(), {live: session.canRestart}),
            r('Power Off…', () => session.activatePowerOff(), {live: session.canPowerOff}),
            LINE,
            r('Lock Screen', () => session.activateLockScreen(), {live: session.canLockScreen}),
            r(`Log Out ${GLib.get_real_name() === 'Unknown' ? GLib.get_user_name() : GLib.get_real_name()}…`, () => session.activateLogout(), {live: session.canLogout}),
            LINE,
            r('Turn Off LinacOS', () => shell.quit()),
        ];
    }
    case 'app': return [
        ...actionsOf(app),
        LINE,
        r('Minimize', () => own.forEach(w => w.minimize()), {live: own.length > 0}),
        r('Minimize Other Apps', () => shell.others(app).forEach(w => w.minimize())),
        r('Restore All Windows', () => shell.everyone().forEach(w => w.unminimize())),
        LINE,
        r(closeAll(own.length), () => own.forEach(w => w.delete(now())), {live: own.length > 0}),
    ];
    case 'File': return [
        r('New Window', () => app.open_new_window(-1), {live: Boolean(app?.can_open_new_window())}),
        files && shift('New Folder', 'N'),
        !term && !files && ctrl('New', 'N'),
        !term && !files && ctrl('Open…', 'O'),
        LINE,
        r('Close Window', () => win?.delete(now()), {live: some}),
        !term && !files && ctrl('Save', 'S'),
        LINE,
        !term && !files && ctrl('Print…', 'P'),
    ];
    // In a terminal Ctrl+C would stop what is running.
    case 'Edit': return term
        ? [shift('Copy', 'C'), shift('Paste', 'V'), shift('Select All', 'A'), LINE, shift('Find…', 'F')]
        : [ctrl('Undo', 'Z'), shift('Redo', 'Z'), LINE, ctrl('Cut', 'X'), ctrl('Copy', 'C'), ctrl('Paste', 'V'), ctrl('Select All', 'A'), LINE, ctrl('Find…', 'F')];
    case 'View': return [
        ctrl('Actual Size', '0'), ctrl('Zoom In', '+', 'plus'), ctrl('Zoom Out', '−', 'minus'), LINE,
        r(win?.is_fullscreen() ? 'Exit Full Screen' : 'Full Screen', () => win.is_fullscreen() ? win.unmake_fullscreen() : win.make_fullscreen(), {live: some}),
    ];
    case 'Go': return [
        r('Home', () => open(GLib.filename_to_uri(GLib.get_home_dir(), null))),
        ...[['Documents', 'DOCUMENTS'], ['Desktop', 'DESKTOP'], ['Downloads', 'DOWNLOAD'], ['Pictures', 'PICTURES'], ['Music', 'MUSIC'], ['Videos', 'VIDEOS']]
            .map(([label, name]) => folder(name) && r(label, () => open(folder(name)))),
        r('Recent', () => open('recent:///')),
        r('Trash', () => open('trash:///')),
        LINE,
        r('All Apps', () => shell.apps()),
    ];
    case 'Window': {
        const to = (label, ...share) => r(label, () => snap(win, ...share), {live: some && win.allows_resize()});
        return [
            r('Minimize', () => win.minimize(), {live: some && win.can_minimize()}),
            r('Maximize or Restore', () => win.is_maximized() ? win.unmaximize() : win.maximize(), {live: some && win.can_maximize()}),
            r('Center', () => center(win), {live: some && win.allows_move()}),
            LINE,
            to('Left Half', 0, 0, 0.5, 1), to('Right Half', 0.5, 0, 0.5, 1), to('Top Half', 0, 0, 1, 0.5), to('Bottom Half', 0, 0.5, 1, 0.5),
            LINE,
            r('Mission Control', () => shell.mission()),
            LINE,
            ...own.slice(0, 12).map(w => r(short(w.get_title() ?? ''), () => Main.activateWindow(w), {check: w === win})),
        ];
    }
    case 'Help': return [keys(`${app?.get_name() ?? 'App'} Help`, 'F1', 'F1'), LINE, r('Ubuntu Help', () => open('help:ubuntu-help'))];
    case 'battery': {
        const b = quick.battery;
        // As UPower counts them: 1 charges, 2 runs down, 4 is full.
        const source = b?.State === 1 ? 'Plugged in, charging' : b?.State === 2 ? 'On battery' : 'Plugged in';
        return [
            r(b ? `Battery: ${Math.round(b.Percentage)}%` : 'No battery', null, {live: false}),
            b && r(source, null, {live: false}),
            LINE,
            ...[...quick.power?._profileItems ?? []].map(([name, item]) => r(item.label.text, () => item.activate(null), {check: name === quick.power._proxy.ActiveProfile})),
            LINE,
            r('Power Settings', () => settings('power')),
        ];
    }
    case 'wifi': {
        const wifi = quick.wifi?.visible ? quick.wifi : null;
        return [
            wifi && r('Wi-Fi', () => press(wifi), {check: wifi.checked}),
            LINE,
            ...wifi?.checked ? quick.networks.slice(0, 10).map(n => r(n.name, n.join, {check: n.active})) : [],
            LINE,
            r('Network Settings', () => settings(wifi ? 'wifi' : 'network')),
        ];
    }
    case 'bluetooth': {
        const {bluetooth} = quick;
        return [
            bluetooth?.visible && r('Bluetooth', () => press(bluetooth), {check: bluetooth.checked}),
            LINE,
            ...bluetooth?.checked ? quick.devices.map(d => r(d.name, d.join, {check: d.active})) : [],
            LINE,
            r('Bluetooth Settings', () => settings('bluetooth')),
        ];
    }
    case 'focus': return [
        quick.focus && r('Do Not Disturb', () => press(quick.focus), {check: quick.focus.checked}),
        LINE,
        r('Notification Settings', () => settings('notifications')),
    ];
    case 'display': return [
        quick.dark && r('Dark Mode', flipDark, {check: quick.dark.checked}),
        quick.night?.visible && r('Night Light', () => press(quick.night), {check: quick.night.checked}),
        LINE,
        r('Display Settings', () => settings('display')),
    ];
    case 'sound': return [
        ...quick.outputs.map(o => r(o.name, o.join, {check: o.active})),
        LINE,
        r('Sound Settings', () => settings('sound')),
    ];
    }
    return [];
}
