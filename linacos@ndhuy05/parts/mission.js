// Mission Control: every window of the desktop at once, and the desktops themselves.
import Clutter from 'gi://Clutter';
import Meta from 'gi://Meta';
import Shell from 'gi://Shell';
import St from 'gi://St';
import {BackgroundManager} from 'resource:///org/gnome/shell/ui/background.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {SwipeTracker} from 'resource:///org/gnome/shell/ui/swipeTracker.js';

import {appIcon} from '../lib/apps.js';
import {css, fill, inks, measure, MEDIUM, press, put, rect, text, WHITE} from '../lib/draw.js';
import {env} from '../lib/env.js';
import {later} from '../lib/later.js';
import {arrange} from '../lib/layout.js';
import {closeSheet, openSheet, Sheet} from '../lib/sheet.js';

const IN_MS = 280, OUT_MS = 200;
const {EASE_OUT_CUBIC, EASE_IN_CUBIC} = Clutter.AnimationMode;

export function openMission(shell) {
    const u = env.unit, {monitors, primaryIndex} = Main.layoutManager;
    const inPoints = a => rect(a.x / u, a.y / u, a.width / u, a.height / u);
    let shots = [], over = null, leaving = false;
    const gone = new Set();

    const sheet = new Sheet({
        name: 'mission', x: 0, y: 0, fade: 110, shade: 'menu', low: true,
        over(x, y) {
            hover(shotAt(x, y));
            return Clutter.EVENT_STOP;
        },
        outside(x, y) {
            if (shell.bar.outside(x, y))
                return true;
            const shot = shotAt(x, y);
            leave(shot);
            if (!shot)
                shell.dock.pressed(x, y);
            return true;
        },
        key(symbol) {
            const at = shots.indexOf(over);
            switch (symbol) {
            case Clutter.KEY_Escape: leave(null); return true;
            case Clutter.KEY_Return: case Clutter.KEY_KP_Enter: leave(over); return true;
            case Clutter.KEY_Right: case Clutter.KEY_Down: case Clutter.KEY_Tab: hover(shots[(at + 1) % shots.length]); return true;
            case Clutter.KEY_Left: case Clutter.KEY_Up: case Clutter.KEY_ISO_Left_Tab: hover(shots.at((Math.max(at, 0) - 1) % shots.length)); return true;
            }
            return false;
        },
        closed() {
            signals.forEach(([o, id]) => o.disconnect(id));
            root.connect('destroy', () => walls.forEach(w => w.destroy()));
        },
    });
    const {root, body, glass} = sheet;
    const wall = new St.Widget(), stage = new St.Widget();
    // A copy of the wallpaper on the screen would have holes where windows cover it.
    const walls = monitors.map((_, monitorIndex) => new BackgroundManager({container: wall, monitorIndex}));
    root.insert_child_below(wall, glass);
    root.insert_child_below(stage, glass);
    const ring = put(new St.Widget({opacity: 0, style: `border: 4px solid ${css(inks().accent)}; border-radius: 13px;`}), rect(0, 0, 0, 0));
    root.insert_child_above(ring, stage);

    const shotAt = (x, y) => shots.findLast(({to: r}) => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h);
    const hover = shot => {
        if (leaving || shot === over || !shot && !over)
            return;
        over = shot ?? null;
        body.destroy_all_children();
        glass.set([]);
        ring.remove_all_transitions();
        ring.opacity = 0;
        names();
        if (!shot)
            return;
        const {to, win, app} = shot;
        put(ring, rect(to.x - 5, to.y - 5, to.w + 10, to.h + 10));
        ring.ease({opacity: 255, duration: 80});
        const title = win.get_title() || app?.get_name() || '';
        const w = Math.min(Math.ceil(measure(title, 13, MEDIUM)[0]) + 54, Math.max(to.w, 200));
        const [x, y] = [Math.round(to.x + (to.w - w) / 2), Math.round(to.y + to.h + 10)];
        // Its own place decides on which screens it is drawn.
        glass.set_position(x * u, y * u);
        glass.set([{make: 'menu', ...rect(0, 0, w, 28), r: 14, round: true}], 'menu');
        appIcon(body, app, rect(x + 7, y + 1, 26, 26));
        text(body, title, rect(x + 38, y, w - 50, 28), 13, MEDIUM, inks('menu').text);
    };

    // The desktops by name, as a Mac shows them until the pointer comes near.
    const names = () => {
        const manager = global.workspace_manager, count = manager.n_workspaces;
        if (count < 2)
            return;
        const m = inPoints(monitors[primaryIndex]), wide = 96;
        for (let i = 0; i < count; i++) {
            const r = rect(m.x + (m.w - count * wide) / 2 + i * wide, m.y + 36, wide, 24);
            const on = i === manager.get_active_workspace_index();
            if (on)
                fill(body, rect(r.x + 4, r.y, r.w - 8, r.h), 12, [255, 255, 255, 0.22]);
            press(body, r, 12, `Desktop ${i + 1}`, () => manager.get_workspace_by_index(i).activate(global.get_current_time()));
            text(body, `Desktop ${i + 1}`, r, 12.5, MEDIUM, WHITE, 'center').style += 'text-shadow: 0 0.5px 3px rgba(0, 0, 0, 0.5);';
        }
    };

    const gather = ms => {
        stage.destroy_all_children();
        shots = [];
        over = null;
        const space = global.workspace_manager.get_active_workspace();
        const all = global.get_window_actors().map(a => [a, a.meta_window])
            .filter(([a, w]) => !gone.has(a) && w.located_on_workspace(space) && w.showing_on_its_workspace() && !w.skip_taskbar && w.get_window_type() !== Meta.WindowType.DESKTOP && !w.minimized);
        const spaces = global.workspace_manager.n_workspaces > 1 ? 24 : 0;
        monitors.forEach((monitor, i) => {
            const m = inPoints(monitor);
            const mine = all.filter(([, w]) => w.get_monitor() === i);
            const middle = ([, w]) => w.get_frame_rect().x + w.get_frame_rect().width / 2;
            mine.sort((a, b) => middle(a) - middle(b));
            const top = m.y + 48 + spaces, foot = i === primaryIndex ? shell.dock.roof : m.y + m.h;
            const places = arrange(mine.map(([, w]) => [w.get_frame_rect().width / u, w.get_frame_rect().height / u]), rect(m.x + 18, top, m.w - 36, foot - 38 - top), 13, 38);
            mine.forEach(([actor, win], n) => shots.push({actor, win, app: Shell.WindowTracker.get_default().get_window_app(win), to: places[n]}));
        });
        // They lie on each other as the windows do.
        const order = all.map(([a]) => a);
        for (const shot of [...shots].sort((a, b) => order.indexOf(a.actor) - order.indexOf(b.actor))) {
            const {actor, win, to} = shot;
            const frame = win.get_frame_rect(), whole = win.get_buffer_rect();
            const view = new Clutter.Actor({x: frame.x, y: frame.y, width: frame.width, height: frame.height});
            view.add_child(new Clutter.Clone({source: actor, x: whole.x - frame.x, y: whole.y - frame.y, width: whole.width, height: whole.height}));
            stage.add_child(view);
            shot.view = view;
            shot.home = frame;
            view.ease({x: to.x * u, y: to.y * u, scale_x: to.w * u / frame.width, scale_y: to.h * u / frame.height, duration: ms, mode: EASE_OUT_CUBIC});
        }
        body.destroy_all_children();
        glass.set([]);
        ring.opacity = 0;
        names();
    };

    const leave = shot => {
        if (leaving)
            return;
        hover(null);
        leaving = true;
        later(shots.length ? OUT_MS : 0, () => sheet.close(90));
        if (shot) {
            stage.set_child_above_sibling(shot.view, null);
            Main.activateWindow(shot.win);
        }
        body.ease({opacity: 0, duration: OUT_MS});
        for (const {view, home} of shots)
            view.ease({x: home.x, y: home.y, scale_x: 1, scale_y: 1, duration: OUT_MS, mode: EASE_IN_CUBIC});
    };
    sheet.leave = () => leave(null);
    const manager = global.workspace_manager;
    const signals = [
        [manager, manager.connect('active-workspace-changed', () => gather(0))],
        [manager, manager.connect('notify::n-workspaces', () => !leaving && gather(0))],
        [global.display, global.display.connect('window-created', () => leave(null))],
        [global.window_manager, global.window_manager.connect('destroy', (_, actor) => {
            gone.add(actor);
            if (!leaving)
                gather(0);
        })],
    ];
    gather(IN_MS);
    sheet.open();
    return sheet;
}

/** Three fingers up open it, down close it. */
export class Swipe {
    constructor(shell) {
        this.tracker = new SwipeTracker(global.stage, Clutter.Orientation.VERTICAL, Shell.ActionMode.NORMAL | Shell.ActionMode.POPUP, {allowDrag: false, allowScroll: false});
        const shown = () => openSheet()?.name === 'mission';
        this.tracker.connect('begin', t => {
            const at = shown() ? 1 : 0;
            t.confirmSwipe(global.screen_height, [0, 1], at, at);
        });
        this.tracker.connect('end', (_, _ms, to) => {
            if (to > 0.5 && !shown()) {
                closeSheet(0);
                openMission(shell);
            } else if (to < 0.5 && shown()) {
                openSheet().leave();
            }
        });
    }

    destroy() {
        this.tracker.destroy?.();
        this.tracker.enabled = false;
    }
}
