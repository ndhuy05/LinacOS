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

const IN_MS = 400, OUT_MS = 300, SLIDE_MS = 380;
const {EASE_OUT_QUART, EASE_OUT_QUINT, EASE_IN_OUT_CUBIC} = Clutter.AnimationMode;

/** With `held` it stays where `pull` puts it, from 0 to 1, until `land` tells where it goes. */
export function openMission(shell, held = false) {
    const u = env.unit, {monitors, primaryIndex} = Main.layoutManager;
    const inPoints = a => rect(a.x / u, a.y / u, a.width / u, a.height / u);
    let shots = [], over = null, leaving = false, lanes = [];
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
        if (leaving || held || shot === over || !shot && !over)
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
        root.accessible_name = title;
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

    const place = ({view, home, to}, p, ease) => {
        const at = (a, b) => a + (b - a) * p;
        const end = {x: at(home.x, to.x * u), y: at(home.y, to.y * u), scale_x: at(1, to.w * u / home.width), scale_y: at(1, to.h * u / home.height)};
        ease ? view.ease({...end, ...ease}) : view.set(end);
    };

    /** Finds the windows and their places, over `ms`. With `side` they come from the right, 1, or the left, -1. */
    const gather = (ms, side = 0) => {
        const was = new Map(shots.map(({actor, view}) => [actor, {x: view.x, y: view.y, scale_x: view.scale_x, scale_y: view.scale_y}]));
        const old = lanes;
        // One for each screen, as with GNOME only the main one may have several desktops.
        lanes = monitors.map((m, i) => {
            const slides = side && (i === primaryIndex || !Meta.prefs_get_workspaces_only_on_primary());
            const [frame, lane] = [new St.Widget(), new St.Widget()];
            frame.add_child(lane);
            stage.add_child(frame);
            if (!slides) {
                old[i]?.frame.destroy();
                return {frame, lane, slides};
            }
            const how = {duration: SLIDE_MS, mode: EASE_IN_OUT_CUBIC};
            // First, as a slide that is under way takes its clip along when it ends.
            old[i].lane.ease({translation_x: -side * m.width, ...how, onStopped: () => old[i].frame.destroy()});
            for (const {frame: f} of [old[i], {frame}])
                f.set_clip(m.x, m.y, m.width, m.height);
            lane.translation_x = side * m.width;
            lane.ease({translation_x: 0, ...how, onStopped: () => frame.remove_clip()});
            return {frame, lane, slides};
        });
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
            const top = m.y + 48 + spaces, foot = shell.dock.roof(i);
            const places = arrange(mine.map(([, w]) => [w.get_frame_rect().width / u, w.get_frame_rect().height / u]), rect(m.x + 18, top, m.w - 36, foot - 38 - top), 13, 38);
            mine.forEach(([actor, win], n) => shots.push({actor, win, on: i, app: Shell.WindowTracker.get_default().get_window_app(win), to: places[n]}));
        });
        // They lie on each other as the windows do.
        const order = all.map(([a]) => a);
        for (const shot of [...shots].sort((a, b) => order.indexOf(a.actor) - order.indexOf(b.actor))) {
            const {actor, win, on} = shot;
            const frame = win.get_frame_rect(), whole = win.get_buffer_rect();
            const view = new Clutter.Actor({x: frame.x, y: frame.y, width: frame.width, height: frame.height});
            view.add_child(new Clutter.Clone({source: actor, x: whole.x - frame.x, y: whole.y - frame.y, width: whole.width, height: whole.height}));
            lanes[on].lane.add_child(view);
            shot.view = view;
            shot.home = frame;
            if (was.has(actor))
                view.set(was.get(actor));
            place(shot, held ? 0 : 1, {duration: lanes[on].slides ? 0 : ms, mode: EASE_OUT_QUINT});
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
        // The windows are back in their places by then, and a fade would show through them.
        later(shots.length ? OUT_MS : 0, () => sheet.close(shots.length ? 0 : 90));
        if (shot) {
            lanes[shot.on].lane.set_child_above_sibling(shot.view, null);
            Main.activateWindow(shot.win);
        }
        body.ease({opacity: 0, duration: OUT_MS});
        shots.forEach(s => place(s, 0, {duration: OUT_MS, mode: EASE_OUT_QUART}));
    };
    sheet.leave = () => leave(null);
    sheet.pull = p => {
        if (leaving)
            return;
        held = true;
        ring.opacity = 0;
        body.opacity = glass.opacity = 255 * p;
        shots.forEach(s => place(s, p));
    };
    sheet.land = up => {
        if (leaving)
            return;
        if (!up) {
            leave(null);
            return;
        }
        held = false;
        if (!sheet.grab)
            sheet.seize();
        glass.opacity = 255;
        body.ease({opacity: 255, duration: OUT_MS});
        shots.forEach(s => place(s, 1, {duration: OUT_MS, mode: EASE_OUT_QUART}));
    };
    const manager = global.workspace_manager;
    let desktop = manager.get_active_workspace_index();
    const signals = [
        [manager, manager.connect('active-workspace-changed', () => {
            const from = desktop;
            desktop = manager.get_active_workspace_index();
            if (!leaving)
                gather(IN_MS, Math.sign(desktop - from));
        })],
        [manager, manager.connect('notify::n-workspaces', () => !leaving && gather(IN_MS))],
        [global.display, global.display.connect('window-created', () => leave(null))],
        [global.window_manager, global.window_manager.connect('destroy', (_, actor) => {
            gone.add(actor);
            if (!leaving)
                gather(IN_MS);
        })],
    ];
    // First, as nothing moves that is not on the stage.
    sheet.open(0, {free: held});
    gather(held ? 0 : IN_MS);
    if (held)
        sheet.pull(0);
    else
        shell.swipe?.own(sheet);
    return sheet;
}

/** Three fingers up open it, down close it, and it moves along with them. */
export class Swipe {
    constructor(shell) {
        this.shell = shell;
        this.tracker = this.follow(global.stage);
    }

    follow(actor) {
        const tracker = new SwipeTracker(actor, Clutter.Orientation.VERTICAL, Shell.ActionMode.NORMAL | Shell.ActionMode.POPUP, {allowDrag: false, allowScroll: false});
        tracker.connect('begin', t => {
            const shown = openSheet()?.name === 'mission', at = shown ? 1 : 0;
            if (!shown) {
                closeSheet(0);
                openMission(this.shell, true);
            }
            this.sheet = openSheet();
            t.confirmSwipe(global.screen_height, [0, 1], at, at);
        });
        tracker.connect('update', (_, p) => this.sheet === openSheet() && this.sheet?.pull(p));
        tracker.connect('end', (_, _ms, to) => {
            const {sheet} = this;
            if (!sheet || sheet !== openSheet())
                return;
            sheet.land(to > 0.5);
            if (to > 0.5 && !sheet.own)
                this.own(sheet);
        });
        return tracker;
    }

    /** Once it is open the stage does not hear of the fingers. Any sooner both would. */
    own(sheet) {
        sheet.own = this.follow(sheet.root);
        sheet.root.connect('destroy', () => sheet.own.destroy());
    }

    destroy() {
        this.tracker.destroy();
        this.tracker.enabled = false;
    }
}
