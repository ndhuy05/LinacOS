// Spotlight, and the panel with every app: a field to type in, and a pane of what fits below it.
import Atk from 'gi://Atk';
import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import St from 'gi://St';
import {getDefault as systemActions} from 'resource:///org/gnome/shell/misc/systemActions.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {loadRemoteSearchProviders} from 'resource:///org/gnome/shell/ui/remoteSearch.js';

import {appIcon, installed, open, system} from '../lib/apps.js';
import {evaluate} from '../lib/calc.js';
import {box, css, fill, hex, icon, inks, MEDIUM, mix, press, put, rect, REGULAR, text, WHITE, whole} from '../lib/draw.js';
import {env} from '../lib/env.js';
import {later} from '../lib/later.js';
import {columns} from '../lib/layout.js';
import {moves} from '../lib/motion.js';
import {Mover} from '../lib/mover.js';
import {flipDark, quick} from '../lib/quick.js';
import {best} from '../lib/search.js';
import {Sheet} from '../lib/sheet.js';
import {sign} from '../lib/signs.js';
import {Spring} from '../lib/spring.js';

const ROW = 56, CELL = [114.75, 102], SIDE = 20.1, HEM = 4.75;
const GREY = 0x8e8e93, BLUE = 0x64a8ff;

// A white sign on a coloured tile, as things have that are not apps.
const glyph = (name, color) => (parent, r) => {
    const top = css(mix(hex(color), WHITE, 0.22)), foot = css(hex(color));
    const t = box(parent, r, {style: `border-radius: 7px; background-gradient-direction: vertical; background-gradient-start: ${top}; background-gradient-end: ${foot};`});
    icon(t, name, rect(r.w / 2 - 8, r.h / 2 - 8, 16, 16), WHITE);
};
const appPicture = app => (parent, r) => appIcon(parent, app, rect(r.x - 3.75, r.y - 3.75, r.w + 7.5, r.h + 7.5));

function commands(shell) {
    const session = systemActions();
    return [
        ['All Apps', 'view-app-grid-symbolic', () => shell.apps()],
        ['Mission Control', 'focus-windows-symbolic', () => shell.mission()],
        ['Downloads', 'folder-download-symbolic', () => open(GLib.filename_to_uri(GLib.get_user_special_dir(GLib.UserDirectory.DIRECTORY_DOWNLOAD) ?? GLib.get_home_dir(), null))],
        ['Empty Trash…', 'user-trash-symbolic', () => shell.dock.empty()],
        ['Dark Mode', 'weather-clear-night-symbolic', flipDark],
        ['Lock Screen', 'system-lock-screen-symbolic', () => session.activateLockScreen(), session.canLockScreen],
        ['Suspend', 'media-playback-pause-symbolic', () => session.activateSuspend(), session.canSuspend],
        ['Restart…', 'system-reboot-symbolic', () => session.activateRestart(), session.canRestart],
        ['Power Off…', 'system-shutdown-symbolic', () => session.activatePowerOff(), session.canPowerOff],
        ['Log Out…', 'system-log-out-symbolic', () => session.activateLogout(), session.canLogout],
    ].filter(([, , , can = true]) => can).map(([name, sign_, act]) => ({name, sub: 'Command', picture: glyph(sign_, 0x5e5ce6), act}));
}

/** What is known at once about what was typed. */
function known(shell, query) {
    const start = app => () => {
        shell.dock.bounce(app);
        app.activate();
    };
    const out = best(query, installed(), a => a.get_name(), 6).map(([s, app]) => [s, {name: app.get_name(), sub: 'App', picture: appPicture(app), act: start(app)}]);
    const pages = system().get_installed().filter(i => /^gnome-.*-panel\.desktop$/.test(i.get_id()));
    out.push(...best(query, pages, i => i.get_name(), 3).map(([s, i]) => [s - 50, {name: i.get_name(), sub: 'Settings', picture: glyph('emblem-system-symbolic', GREY), act: () => i.launch([], global.create_app_launch_context(0, -1))}]));
    // Some act at once, so a loose fit is not enough: `send` is in `Suspend`.
    out.push(...best(query, commands(shell), c => c.name, 2).filter(([s]) => s > 400).map(([s, c]) => [s - 60, c]));
    const rows = out.sort((a, b) => b[0] - a[0]).slice(0, 6).map(([, row]) => row);
    const sum = evaluate(query);
    if (sum !== null)
        rows.unshift({name: sum, sub: 'Calculator, press Enter to copy', picture: glyph('accessories-calculator-symbolic', 0xff9f0a), act: () => St.Clipboard.get_default().set_text(St.ClipboardType.CLIPBOARD, sum)});
    return rows;
}

const web = query => ({name: `Search the web for “${query}”`, sub: 'Web', picture: glyph('web-browser-symbolic', 0x30b0c7), act: () => open(`https://www.google.com/search?q=${encodeURIComponent(query)}`)});

/** Asks the programs that GNOME lets search, the file manager above all. */
class Others {
    constructor() {
        this.all = loadRemoteSearchProviders(new Gio.Settings({schema_id: 'org.gnome.desktop.search-providers'}))
            .filter(p => !/Settings|Calculator|Clocks|Weather|Characters/i.test(p.appInfo.get_id()));
    }

    stop() {
        this.cancel?.cancel();
        this.cancel = null;
    }

    ask(query, room, tell) {
        this.stop();
        const cancel = this.cancel = new Gio.Cancellable();
        const terms = query.split(/\s+/);
        for (const p of this.all) {
            const files = p.appInfo.get_id() === 'org.gnome.Nautilus.desktop';
            const most = files ? room : 2;
            p.getInitialResultSet(terms, cancel)
                .then(ids => ids.length ? p.getResultMetas(ids.slice(0, most), cancel) : [])
                .then(metas => {
                    if (!cancel.is_cancelled() && metas.length)
                        tell(metas.map(m => ({name: m.name, sub: m.description?.replace(/\s+/g, ' ') || p.appInfo.get_name(), picture: (parent, r) => {
                            const i = m.createIcon?.(30);
                            i ? put(i, r, parent) : glyph('text-x-generic-symbolic', BLUE)(parent, r);
                        }, act: () => p.activateResult(m.id, terms)})));
                }).catch(e => {
                    if (!cancel.is_cancelled())
                        console.debug(`LinacOS: ${p.appInfo.get_id()} did not answer: ${e.message}`);
                });
        }
    }
}

let others = null;
export const stopFinder = () => {
    others?.stop();
    others = null;
};

export function openFinder(shell, apps) {
    const {currentMonitor: m} = Main.layoutManager, u = env.unit;
    const [mx, my, mw, mh] = [m.x, m.y, m.width, m.height].map(v => v / u);
    const cols = apps ? columns(mw - 24 - 2 * SIDE, CELL[0], 7) : 1;
    const w = apps ? Math.max(cols * CELL[0] + 2 * SIDE, 520) : Math.min(640, mw - 24);
    const y0 = Math.round((apps ? 0.157 : 0.225) * mh);
    const field = apps ? 61 : 58, round = apps ? 35.3 : field / 2;
    const most = Math.min(apps ? 519.5 : 410, shell.dock.roof(m.index) - my - 12 - y0 - field);
    const make = env.dark ? 'night' : 'menu', ink = inks(make);
    const every = apps ? installed() : [];
    others = new Others();

    let items = [], pick = 0, wait = null, chosen = null;
    const high = new Spring(0, 17, 1), roll = new Spring(0, 28, 1);
    const sheet = new Sheet({
        name: apps ? 'apps' : 'search', x: mx + (mw - w) / 2, y: my + y0, fade: 140, shade: 'note',
        outside: (x, y) => shell.bar.outside(x, y),
        key: symbol => keys(symbol),
        scroll(e) {
            const by = {[Clutter.ScrollDirection.UP]: -90, [Clutter.ScrollDirection.DOWN]: 90}[e.get_scroll_direction()]
                ?? (e.get_scroll_direction() === Clutter.ScrollDirection.SMOOTH ? e.get_scroll_delta()[1] * 90 : 0);
            const to = roll.end + by;
            reach(to);
            // Past its end the list gives a little, and comes back.
            if (to !== roll.end && moves())
                roll.v = Math.min(Math.max(roll.v + (to - roll.end) * 14, -2600), 2600);
        },
        closed() {
            wait?.();
            others.stop();
            mover.stop();
            dark?.();
        },
    });
    const {body} = sheet;
    const lead = apps ? 66 : 60.5;
    if (apps)
        sign(body, 'grid', 38, field / 2, ink.text, undefined, 1.3);
    else
        sign(body, 'search', 32, field / 2, ink.dim, undefined, 1.6);
    const under = fill(body, rect(SIDE, field - 1, w - 2 * SIDE, 1), 0, ink.line);
    const hint = text(body, apps ? 'Applications' : 'Search', rect(lead, 0, w - lead - 38, field), 22, REGULAR, ink.faint);
    const glow = [[0x40c8ff, 0, 0.3], [0xff9f0a, 0.3, 0]].map(([c, from, to]) => box(body, rect(0, 0, 10, 25.5), {
        style: `background-gradient-direction: horizontal; background-gradient-start: ${css(hex(c, from))}; background-gradient-end: ${css(hex(c, to))};`,
    }));
    const entry = put(new St.Entry({style_class: 'linacos-field', style: `color: ${css(ink.text)}; caret-color: ${css(ink.text)};`, can_focus: true, accessible_name: apps ? 'Applications' : 'Search'}), rect(lead, field / 2 - 20, w - lead - 38, 40), body);
    const typed = entry.clutter_text;
    const caret = () => {
        const r = typed.get_cursor_rect();
        const x = lead + (typed.x + Math.min(Math.max(r.origin.x, 0), typed.width)) / u;
        glow[0].x = (x - 10) * u;
        glow[1].x = (x + 2) * u;
        glow.forEach(g => (g.y = (field / 2 - 12.75) * u));
    };
    typed.connect('cursor-changed', caret);
    typed.connect('notify::allocation', caret);
    typed.connect('key-press-event', (_, e) => keys(e.get_key_symbol()) ? Clutter.EVENT_STOP : Clutter.EVENT_PROPAGATE);
    // Vietnamese and other input methods compose a word before it counts as text. Only the layout has it all.
    let said = '';
    const read = () => {
        const now = typed.get_layout().get_text();
        if (now === said)
            return;
        said = now;
        hint.visible = !said;
        ask();
    };
    typed.connect('text-changed', read);
    typed.connect('cursor-changed', read);

    const clip = put(new St.Widget({clip_to_allocation: true}), whole(rect(0, field, w, 0)), body);
    const list = put(new St.Widget(), rect(0, 0, w, 10), clip);
    const lit = fill(list, rect(0, 0, 0, 0), apps ? 16 : 14, ink.hover);

    const place = i => apps
        ? rect((w - cols * CELL[0]) / 2 + i % cols * CELL[0], HEM + Math.floor(i / cols) * CELL[1], ...CELL)
        : rect(10, 8 + i * ROW, w - 20, ROW);
    const full = () => !items.length ? 0 : apps ? Math.ceil(items.length / cols) * CELL[1] + HEM + 12 : items.length * ROW + 18;
    const reach = to => {
        roll.to(Math.min(Math.max(to, 0), Math.max(full() - high.end, 0)));
        mover.go();
    };
    const choose = (i, still = false) => {
        pick = Math.min(Math.max(i, 0), items.length - 1);
        // Apps show where the keyboard is only once it is used.
        lit.visible = items.length > 0 && (!apps || Boolean(said) || i > 0);
        if (!items.length)
            return;
        const r = place(pick);
        put(lit, apps ? rect(r.x + 8, r.y + 2, r.w - 16, r.h - 2) : r);
        if (still)
            return;
        if (r.y - 12 < roll.end)
            reach(r.y - 12);
        else if (r.y + r.h + 12 > roll.end + high.end)
            reach(r.y + r.h + 12 - high.end);
    };
    const run = i => {
        const item = items[i];
        if (!item)
            return;
        // Closing first gives the keyboard back to the window.
        sheet.close();
        item.act();
    };
    const go = i => {
        chosen = 'key';
        choose(i);
        // The keyboard stays in the field, so a screen reader has to be told.
        if (items[pick])
            entry.get_accessible()?.emit('notification', items[pick].name, Atk.Live.POLITE);
        return true;
    };
    function keys(symbol) {
        switch (symbol) {
        case Clutter.KEY_Down: return go(pick + cols);
        case Clutter.KEY_Up: return go(pick - cols);
        case Clutter.KEY_Page_Down: return go(pick + 4 * cols);
        case Clutter.KEY_Page_Up: return go(pick - 4 * cols);
        case Clutter.KEY_Tab: return go((pick + 1) % Math.max(items.length, 1));
        case Clutter.KEY_ISO_Left_Tab: return go((pick - 1 + items.length) % Math.max(items.length, 1));
        case Clutter.KEY_Left: case Clutter.KEY_Right:
            if (!apps || said)
                return false;
            return go(pick + (symbol === Clutter.KEY_Left ? -1 : 1));
        case Clutter.KEY_Return: case Clutter.KEY_KP_Enter: case Clutter.KEY_ISO_Enter: run(pick); return true;
        }
        return false;
    }

    const show = next => {
        items.filter(i => !next.includes(i)).forEach(i => i.view.destroy());
        // What comes late joins the rows that are there, as one of them may be chosen or held already.
        const late = next.some(i => i.view), on = late && chosen ? items[pick] : next[0];
        items = next;
        items.forEach((item, i) => {
            const r = place(i);
            if (item.view) {
                put(item.view, r);
                return;
            }
            const view = item.view = box(list, r), at = () => items.indexOf(item);
            if (apps) {
                press(view, rect(8, 4, r.w - 16, r.h - 8), 16, item.name, () => run(at()));
                item.picture(view, rect(r.w / 2 - 38, 7, 76, 76));
                text(view, item.name, rect(4, 83, r.w - 8, 18), 12.5, MEDIUM, ink.text, 'center');
                return;
            }
            press(view, rect(0, 0, r.w, r.h), 14, item.name, () => run(at())).connect('motion-event', () => {
                chosen = 'pointer';
                if (at() !== pick)
                    choose(at());
                return Clutter.EVENT_PROPAGATE;
            });
            const wide = w - 71.5 - 20;
            item.picture(view, rect(11, r.h / 2 - 15, 30, 30));
            text(view, item.name, rect(61.5, r.h / 2 - 22.3, wide, 22), 15.7, REGULAR, ink.text);
            text(view, item.sub, rect(61.5, r.h / 2 + 0.3, wide, 22), 14.4, REGULAR, ink.dim);
        });
        high.to(Math.min(full(), most));
        if (!late) {
            chosen = null;
            roll.jump(0);
        }
        choose(items.indexOf(on), late && chosen !== 'key');
        mover.go();
    };
    const ask = () => {
        const query = said.trim();
        wait?.();
        others.stop();
        if (apps) {
            const found = query ? best(query, every, a => a.get_name(), 35).map(([, a]) => a) : every;
            show(found.map(app => ({
                name: app.get_name(), picture: (parent, r) => appIcon(parent, app, r), act() {
                    shell.dock.bounce(app);
                    app.activate();
                },
            })));
            return;
        }
        if (!query) {
            show([]);
            return;
        }
        const rows = known(shell, query), last = web(query);
        show([...rows, last]);
        wait = later(120, () => others.ask(query, Math.max(2, 8 - rows.length), found => {
            rows.push(...found);
            show([...rows, last]);
        }));
    };

    const mover = new Mover(sheet.root, dt => {
        const moving = [high, roll].map(s => !s.still && s.step(dt)).some(Boolean);
        const h = Math.max(high.x, 0);
        // While it is still flat its corners cannot be rounder than that.
        sheet.set([{make, ...rect(0, 0, w, field + h), r: Math.min(round, (field + h) / 2)}], 'note');
        under.visible = h > 1;
        clip.height = h * u;
        list.translation_y = -Math.round(roll.x * u);
        return moving;
    });
    const dark = apps ? null : shell.bar.light('search');
    sheet.open(apps ? 260 : 200, {x: mx + mw / 2, y: my + y0 + field / 2, k: 0.94});
    entry.grab_key_focus();
    ask();
    // Apps come with their panel, and only a search makes it shorter or longer.
    if (apps)
        high.jump(high.end);
    mover.go();
    return sheet;
}
