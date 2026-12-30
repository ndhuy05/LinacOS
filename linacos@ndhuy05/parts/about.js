// About This Computer.
import GLib from 'gi://GLib';
import {PACKAGE_VERSION} from 'resource:///org/gnome/shell/misc/config.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import {settings} from '../lib/apps.js';
import {BOLD, fill, hex, icon, inks, LOGO, MEDIUM, press, rect, REGULAR, SEMI, text} from '../lib/draw.js';
import {env} from '../lib/env.js';
import {Sheet} from '../lib/sheet.js';
import {sign} from '../lib/signs.js';

const WIDE = 300, HIGH = 380;

function read(path, pattern) {
    try {
        return pattern.exec(new TextDecoder().decode(GLib.file_get_contents(path)[1]))?.[1];
    } catch {
        return null;
    }
}

export function openAbout(shell) {
    const {currentMonitor: m} = Main.layoutManager, u = env.unit;
    const ink = inks('dialog');
    const sheet = new Sheet({
        name: 'about', x: (m.x + (m.width - WIDE * u) / 2) / u, y: (m.y + (m.height - HIGH * u) / 2.6) / u, fade: 120, shade: 'dialog',
        panes: [{make: 'dialog', ...rect(0, 0, WIDE, HIGH), r: 26}],
        outside: (x, y) => shell.bar.outside(x, y),
    });
    const {body} = sheet;
    [hex(0xff5f57), ink.faint, ink.faint].forEach((c, i) => fill(body, rect(WIDE - 28 - 23 * i, 14, 14, 14), 7, c));
    const close = press(body, rect(WIDE - 28, 14, 14, 14), 7, 'Close', () => sheet.close());
    const x = sign(body, 'cross', WIDE - 21, 21, [0, 0, 0, 0.6], undefined, 0.8);
    x.hide();
    close.connect('notify::hover', () => (x.visible = close.hover));
    icon(body, LOGO, rect((WIDE - 84) / 2, 34, 84, 84), ink.text);
    text(body, GLib.get_host_name(), rect(16, 138, WIDE - 32, 30), 21, BOLD, ink.text, 'center');
    const memory = Number(read('/proc/meminfo', /MemTotal:\s+(\d+)/)) / 1024 / 1024;
    const rows = [
        ['Processor', read('/proc/cpuinfo', /model name\s*:\s*(.+)/)?.replace(/\((R|TM)\)|CPU | @.*| with .*/g, '')],
        ['Memory', memory && `${Math.round(memory)} GB`],
        ['System', GLib.get_os_info('PRETTY_NAME')],
        ['Desktop', `GNOME ${PACKAGE_VERSION}`],
        ['Look', 'LinacOS'],
    ];
    rows.filter(([, value]) => value).forEach(([name, value], i) => {
        text(body, name, rect(14, 184 + 26 * i, 72, 18), 12, SEMI, ink.text, 'right');
        text(body, value, rect(94, 184 + 26 * i, WIDE - 94 - 14, 18), 12, REGULAR, ink.dim);
    });
    fill(body, rect((WIDE - 110) / 2, HIGH - 50, 110, 28), 14, ink.hover);
    press(body, rect((WIDE - 110) / 2, HIGH - 50, 110, 28), 14, 'More Info', () => {
        sheet.close();
        settings('system');
    }, [255, 255, 255, 0.1]);
    text(body, 'More Info…', rect((WIDE - 110) / 2, HIGH - 50, 110, 28), 13, MEDIUM, ink.text, 'center');
    return sheet.open(110, {x: (m.x + m.width / 2) / u, y: (m.y + m.height / 2.3) / u, k: 0.95});
}
