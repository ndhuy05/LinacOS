// What can be done with windows, and typing into the one in front.
import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import Meta from 'gi://Meta';
import Shell from 'gi://Shell';

import {FILES, lookup} from './apps.js';
import {EASE} from './draw.js';
import {later} from './later.js';

export const front = () => global.display.focus_window;
export const now = () => global.get_current_time();

/** The program in front. As on a Mac there always is one: with no window it is the file manager. */
export const frontApp = () => Shell.WindowTracker.get_default().focus_app ?? lookup(FILES);

/** Its windows a person can switch to. */
export const windowsOf = app => app?.get_windows().filter(w => !w.skip_taskbar && w.get_window_type() !== Meta.WindowType.DESKTOP) ?? [];

export const everyWindow = () => global.display.get_tab_list(Meta.TabList.NORMAL_ALL, null);

/** Has a window glide to where `move` puts it. */
function glide(win, move) {
    const actor = win.get_compositor_private(), from = win.get_frame_rect();
    // GNOME uses the actor itself as the owner of its own.
    const owner = {}, stop = () => win.disconnectObject(owner);
    const go = () => {
        const to = win.get_frame_rect(), all = win.get_buffer_rect();
        if (to.equal(from))
            return;
        stop();
        actor.set_pivot_point((to.x - all.x) / all.width, (to.y - all.y) / all.height);
        actor.set({translation_x: from.x - to.x, translation_y: from.y - to.y, scale_x: from.width / to.width, scale_y: from.height / to.height});
        actor.ease({translation_x: 0, translation_y: 0, scale_x: 1, scale_y: 1, duration: 350, mode: EASE, onStopped: () => actor.set_pivot_point(0, 0)});
    };
    // The program takes a moment to draw itself in another size.
    win.connectObject('size-changed', go, 'position-changed', go, owner);
    move();
    // One that is there already does not move, and must not glide when it is dragged later.
    later(1000, stop);
}

/** Moves a window to a part of its screen, given as shares of what the bar and the Dock leave free. */
export function snap(win, x, y, w, h) {
    const a = win.get_work_area_current_monitor();
    glide(win, () => {
        if (win.is_maximized())
            win.unmaximize();
        win.move_resize_frame(true, Math.round(a.x + a.width * x), Math.round(a.y + a.height * y), Math.round(a.width * w), Math.round(a.height * h));
    });
}
export function center(win) {
    const a = win.get_work_area_current_monitor(), r = win.get_frame_rect();
    glide(win, () => win.move_frame(true, Math.round(a.x + (a.width - r.width) / 2), Math.round(a.y + (a.height - r.height) / 2)));
}

let board = null;
/** Presses keys together, as if on the keyboard: `type('Control_L', 'c')`. */
export function type(...names) {
    board ??= global.stage.context.get_backend().get_default_seat().create_virtual_device(Clutter.InputDeviceType.KEYBOARD_DEVICE);
    const keys = names.map(n => Clutter[`KEY_${n}`]);
    keys.forEach(k => board.notify_keyval(GLib.get_monotonic_time(), k, Clutter.KeyState.PRESSED));
    keys.reverse().forEach(k => board.notify_keyval(GLib.get_monotonic_time(), k, Clutter.KeyState.RELEASED));
}
export const stopTyping = () => {
    board?.run_dispose();
    board = null;
};
