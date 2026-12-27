// What can be done with windows, and typing into the one in front.
import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import Meta from 'gi://Meta';
import Shell from 'gi://Shell';

import {FILES, lookup} from './apps.js';

export const front = () => global.display.focus_window;
export const now = () => global.get_current_time();

/** The program in front. As on a Mac there always is one: with no window it is the file manager. */
export const frontApp = () => Shell.WindowTracker.get_default().focus_app ?? lookup(FILES);

/** Its windows a person can switch to. */
export const windowsOf = app => app?.get_windows().filter(w => !w.skip_taskbar && w.get_window_type() !== Meta.WindowType.DESKTOP) ?? [];

export const everyWindow = () => global.display.get_tab_list(Meta.TabList.NORMAL_ALL, null);

/** Moves a window to a part of its screen, given as shares of what the bar and the Dock leave free. */
export function snap(win, x, y, w, h) {
    const a = win.get_work_area_current_monitor();
    if (win.is_maximized())
        win.unmaximize();
    win.move_resize_frame(true, Math.round(a.x + a.width * x), Math.round(a.y + a.height * y), Math.round(a.width * w), Math.round(a.height * h));
}
export function center(win) {
    const a = win.get_work_area_current_monitor(), r = win.get_frame_rect();
    win.move_frame(true, Math.round(a.x + (a.width - r.width) / 2), Math.round(a.y + (a.height - r.height) / 2));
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
