// The row of apps while Alt and Tab are pressed.
import Clutter from 'gi://Clutter';
import Meta from 'gi://Meta';
import Shell from 'gi://Shell';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import {appIcon, system} from '../lib/apps.js';
import {box, EASE, fill, inks, measure, put, rect, SEMI, text} from '../lib/draw.js';
import {env} from '../lib/env.js';
import {Sheet} from '../lib/sheet.js';
import {now, windowsOf} from '../lib/windows.js';

const KEYS = ['switch-applications', 'switch-applications-backward', 'switch-windows', 'switch-windows-backward'];
const NEXT = [Meta.KeyBindingAction.SWITCH_APPLICATIONS, Meta.KeyBindingAction.SWITCH_WINDOWS];
const BACK = [Meta.KeyBindingAction.SWITCH_APPLICATIONS_BACKWARD, Meta.KeyBindingAction.SWITCH_WINDOWS_BACKWARD];

export class Switcher {
    constructor() {
        for (const key of KEYS)
            Main.wm.setCustomKeybindingHandler(key, Shell.ActionMode.NORMAL, (_display, _window, _event, binding) => this.open(binding.is_reversed(), binding.get_mask()));
    }

    open(back, mask) {
        let apps = system().get_running().filter(a => windowsOf(a).length);
        if (!apps.length)
            return;
        const {currentMonitor: m} = Main.layoutManager, u = env.unit;
        const [mx, my, mw, mh] = [m.x, m.y, m.width, m.height].map(v => v / u);
        const ink = inks('switcher');
        const hold = mask & ~Clutter.ModifierType.SHIFT_MASK;
        const held = () => global.get_pointer()[2] & hold;
        let pick = 0, z, w, h;

        const sheet = new Sheet({
            name: 'switcher', x: mx, y: my, fade: 110, shade: 'switcher',
            over(x, y, inside) {
                const i = inside ? Math.floor((x - mx - left() - 21 * z) / (134 * z)) : -1;
                if (apps[i] && i !== pick)
                    choose(i);
                return Clutter.EVENT_STOP;
            },
            key(symbol, e) {
                const action = global.display.get_keybinding_action(e.get_key_code(), e.get_state());
                if (BACK.includes(action) || symbol === Clutter.KEY_Left || symbol === Clutter.KEY_ISO_Left_Tab)
                    choose(pick - 1);
                else if (NEXT.includes(action) || symbol === Clutter.KEY_Right || symbol === Clutter.KEY_Tab)
                    choose(pick + 1);
                else if (symbol === Clutter.KEY_q || symbol === Clutter.KEY_Q)
                    drop(true);
                else if (symbol === Clutter.KEY_h || symbol === Clutter.KEY_H)
                    windowsOf(apps[pick]).forEach(win => win.minimize());
                else if (symbol === Clutter.KEY_Return)
                    finish();
                else
                    return false;
                return true;
            },
        });
        const left = () => (mw - w) / 2;
        const draw = () => {
            const n = apps.length;
            z = Math.min(1, (mw - 40) / (134 * n + 42));
            [w, h] = [(134 * n + 42) * z, 176 * z];
            const {body} = sheet;
            body.destroy_all_children();
            put(body, rect(Math.round(mx + left()), Math.round(my + (mh - h) / 2), w, h));
            sheet.lit = fill(body, rect(0, 0, 120 * z, 120 * z), 33 * z, ink.dark ? [255, 255, 255, 0.16] : [0, 0, 0, 0.25]);
            apps.forEach((app, i) => appIcon(body, app, rect((24 + 134 * i) * z, 24 * z, 128 * z, 128 * z)));
            sheet.label = box(body, rect(0, 0, 0, 0));
            const at = rect(left(), (mh - h) / 2, w, h);
            sheet.set([{make: 'switcher', ...at, r: 56 * z}], 'switcher');
        };
        const choose = i => {
            pick = (i + apps.length) % apps.length;
            const x = (24 + 134 * pick) * z;
            // It glides from one icon to the next, but is at the first at once.
            sheet.lit.ease({x: (x + 4 * z) * u, y: 28 * z * u, duration: sheet.lit.y ? 180 : 0, mode: EASE});
            sheet.label.destroy_all_children();
            const name = apps[pick].get_name();
            sheet.root.accessible_name = name;
            const wide = Math.min(measure(name, 12.5, SEMI)[0] + 16, w - 48 * z);
            const from = Math.min(Math.max(x + 64 * z - wide / 2, 24 * z), w - 24 * z - wide);
            fill(sheet.label, rect(from, 151.5 * z, wide, 18), 9, ink.dark ? [0, 0, 0, 0.3] : [255, 255, 255, 0.3]);
            text(sheet.label, name, rect(from, 151.5 * z, wide, 18), 12.5, SEMI, ink.text, 'center');
        };
        const drop = () => {
            apps[pick].request_quit();
            apps = apps.filter((_, i) => i !== pick);
            if (!apps.length) {
                sheet.close();
                return;
            }
            draw();
            choose(Math.min(pick, apps.length - 1));
        };
        const finish = () => {
            sheet.close();
            // As on a Mac every window of the app comes to the front.
            apps[pick].activate_window(null, now());
        };
        sheet.root.connect('key-release-event', () => {
            if (hold && !held())
                finish();
            return Clutter.EVENT_STOP;
        });
        sheet.root.connect('button-release-event', finish);
        draw();
        choose(back ? -1 : Math.min(1, apps.length - 1));
        sheet.open(130, {x: mx + mw / 2, y: my + mh / 2, k: 0.96, shows: 80});
        // The keys may be up again before the keyboard was ours.
        if (hold && !held())
            finish();
    }

    destroy() {
        for (const key of KEYS)
            Main.wm.setCustomKeybindingHandler(key, Shell.ActionMode.NORMAL, Main.wm._startSwitcher.bind(Main.wm));
    }
}
