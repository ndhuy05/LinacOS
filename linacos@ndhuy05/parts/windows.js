// How windows come and go: they grow into place, and pour into their icon in the Dock.
import Clutter from 'gi://Clutter';
import Cogl from 'gi://Cogl';
import GObject from 'gi://GObject';
import Meta from 'gi://Meta';
import Shell from 'gi://Shell';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import {EASE, LEAVE} from '../lib/draw.js';
import {SHADER, way} from '../lib/genie.js';
import {later} from '../lib/later.js';
import {moves} from '../lib/motion.js';
import {Mover} from '../lib/mover.js';

const POUR_S = 0.45, ASIDE_MS = 380;

const Genie = GObject.registerClass(class Genie extends Shell.GLSLEffect {
    vfunc_build_pipeline() {
        this.add_glsl_snippet(Cogl.SnippetHook.FRAGMENT, SHADER, 'cogl_color_out = cogl_color_in * pour(cogl_tex_coord_in[0].xy * size);', false);
    }

    tell(name, ...values) {
        this.set_uniform_float(this.get_uniform_location(name), values.length, values);
    }
});

export class Windows {
    constructor() {
        this.flights = new Map();
        // Where in it each preview came from.
        this.looks = new WeakMap();
        const wm = global.window_manager;
        this.signals = [
            wm.connect('map', (_, actor) => this.open(actor)),
            wm.connect('destroy', (_, actor) => this.close(actor)),
            wm.connect('minimize', (_, actor) => this.fly(actor, 1)),
            wm.connect('unminimize', (_, actor) => this.fly(actor, -1)),
        ];
        const spaces = global.workspace_manager, on = () => spaces.get_active_workspace();
        this.space = on();
        this.bare = [
            spaces.connect('showing-desktop-changed', () => this.space === on() && this.aside()),
            // Going to another desktop can bare or fill it too. GNOME slides that in, for 250 ms.
            spaces.connect('active-workspace-changed', () => {
                this.space = null;
                later(300, () => (this.space = on()));
            }),
        ];
    }

    async open(actor) {
        // GNOME starts its own animation a moment after it hears of a window.
        await null;
        if (!this.signals || !actor.get_transition('scale-y'))
            return;
        // It is told that this one is over.
        actor.remove_all_transitions();
        // A preview grows out of its file.
        const looks = actor.meta_window.get_wm_class() === 'org.gnome.NautilusPreviewer';
        const of = looks && global.display.get_tab_list(Meta.TabList.NORMAL, null).find(w => w.get_wm_class() === 'org.gnome.Nautilus')?.get_frame_rect();
        const [px, py] = global.get_pointer();
        const file = of && px >= of.x && py >= of.y && px < of.x + of.width && py < of.y + of.height, k = file ? 0.3 : 0.94;
        const at = file ? [(px - actor.x) / actor.width, (py - actor.y) / actor.height] : [0.5, 0.5];
        actor.set_pivot_point(...at);
        if (file)
            this.looks.set(actor, at);
        actor.set({scale_x: k, scale_y: k, opacity: 0});
        actor.ease({opacity: 255, duration: 140, mode: Clutter.AnimationMode.EASE_OUT_QUAD});
        actor.ease({scale_x: 1, scale_y: 1, duration: file ? 320 : 240, mode: EASE, onStopped: () => actor.set_pivot_point(0, 0)});
    }

    close(actor) {
        this.flights.get(actor)?.end(false, true);
        const high = actor.get_transition('scale-y');
        if (!high)
            return;
        // A preview goes back into its file, and all else shrinks a little. GNOME squeezes a question flat.
        const to = this.looks.get(actor), k = to ? 0.3 : 0.94, duration = to ? 200 : 150;
        // For a question GNOME moves only the height, so the way in may still run.
        if (actor.get_transition('scale-x')?.interval.peek_final_value() === 1)
            ['scale-x', 'opacity'].forEach(name => actor.remove_transition(name));
        actor.set_pivot_point(...to ?? [0.5, 0.5]);
        if (!actor.get_transition('scale-x'))
            actor.ease({scale_x: k, opacity: 0, duration, mode: LEAVE});
        for (const [name, end] of [['scale-x', k], ['scale-y', k], ['opacity', 0]]) {
            const t = actor.get_transition(name);
            t?.set_to(end);
            t?.set({duration, progress_mode: LEAVE});
        }
    }

    /** To show the desktop the windows go over the sides of their screen, and come back from there. */
    aside() {
        const space = global.workspace_manager.get_active_workspace();
        for (const actor of moves() ? global.get_window_actors() : []) {
            const {meta_window: win, visible: goes} = actor, m = Main.layoutManager.monitors[win.get_monitor()];
            if (!m || win.minimized || !win.located_on_workspace(space) || win.get_window_type() === Meta.WindowType.DESKTOP)
                continue;
            this.flights.get(actor)?.end();
            const all = win.get_buffer_rect(), left = all.x + all.width / 2 < m.x + m.width / 2;
            // Another screen may lie beside this one.
            const view = new St.Widget({x: m.x, y: m.y, width: m.width, height: m.height, clip_to_allocation: true});
            const here = all.x - m.x, away = left ? -all.width : m.width;
            const copy = new Clutter.Clone({source: actor, x: goes ? here : away, y: all.y - m.y, width: all.width, height: all.height});
            view.add_child(copy);
            Main.uiGroup.insert_child_below(view, Main.layoutManager.panelBox);
            const flight = this.begin(actor, view, !goes);
            copy.ease({x: goes ? away : here, duration: ASIDE_MS, mode: Clutter.AnimationMode.EASE_IN_OUT_CUBIC, onComplete: () => flight.end()});
        }
    }

    /** Has `view` stand for a window until its `end`. The window itself is not seen meanwhile if it `hides`. */
    begin(actor, view, hides) {
        const gone = actor.connect('destroy', () => flight.end(true));
        const flight = {end: (lost, fades) => {
            this.flights.delete(actor);
            flight.stop?.();
            view.destroy();
            if (lost)
                return;
            actor.disconnect(gone);
            // This would end the fade that GNOME waits for.
            if (!fades)
                actor.opacity = 255;
        }};
        if (hides)
            actor.opacity = 0;
        this.flights.set(actor, flight);
        return flight;
    }

    /** Sends a window into its icon with `by` 1, and has it come out again with -1. */
    fly(actor, by) {
        const [aimed, icon] = actor.meta_window.get_icon_geometry(), under = this.flights.get(actor);
        // Without animations nothing moves, and a window that fills the screen only fades.
        if (!aimed || !actor.get_transition('scale-x')) {
            under?.end();
            return;
        }
        actor.remove_all_transitions();
        const frame = actor.meta_window.get_frame_rect(), all = actor.meta_window.get_buffer_rect();
        actor.set_position(all.x, all.y);
        if (under?.by) {
            under.by = by;
            actor.opacity = by < 0 ? 0 : 255;
            return;
        }
        under?.end();
        const room = all.union(icon);
        const view = new Clutter.Actor({x: room.x, y: room.y, width: room.width, height: room.height, clip_to_allocation: true});
        view.add_child(new Clutter.Clone({source: actor, x: all.x - room.x, y: all.y - room.y, width: all.width, height: all.height}));
        const genie = new Genie();
        view.add_effect(genie);
        Main.uiGroup.insert_child_above(view, global.window_group);
        const box = r => ({x: r.x - room.x, y: r.y - room.y, w: r.width, h: r.height}), [from, to] = [box(frame), box(icon)];
        const flight = Object.assign(this.begin(actor, view, by < 0), {by, t: by > 0 ? 0 : 1});
        genie.tell('size', room.width, room.height);
        genie.tell('win', ...Object.values(from));
        genie.tell('icon', ...Object.values(to));
        const shape = () => {
            genie.tell('way', ...way(flight.t, from, to));
            genie.queue_repaint();
            // Its last bit fades on the icon.
            view.opacity = 255 * Math.min((1 - flight.t) * 8, 1);
        };
        const mover = new Mover(view, dt => {
            flight.t = Math.min(Math.max(flight.t + flight.by * dt / POUR_S, 0), 1);
            shape();
            const moving = flight.t !== (flight.by > 0 ? 1 : 0);
            if (!moving)
                flight.end();
            return moving;
        });
        flight.stop = () => mover.stop();
        shape();
        mover.go();
    }

    destroy() {
        this.signals.forEach(id => global.window_manager.disconnect(id));
        this.signals = null;
        this.bare.forEach(id => global.workspace_manager.disconnect(id));
        [...this.flights.values()].forEach(f => f.end());
    }
}
