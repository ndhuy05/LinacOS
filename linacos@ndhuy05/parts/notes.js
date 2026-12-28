// Notification Center, and the glass under the notes that drop in.
import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Pango from 'gi://Pango';
import St from 'gi://St';
import {NotificationMessage} from 'resource:///org/gnome/shell/ui/messageList.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import {appIcon} from '../lib/apps.js';
import {BOLD, box, fill, hex, icon, inks, measure, MEDIUM, mix, press, rect, REGULAR, SEMI, text, WHITE} from '../lib/draw.js';
import {env} from '../lib/env.js';
import {glassUnder} from '../lib/glass.js';
import {later} from '../lib/later.js';
import {month} from '../lib/layout.js';
import {Sheet} from '../lib/sheet.js';
import {sign} from '../lib/signs.js';

const WIDE = 344, GAP = 16, WIDGET = 164, RED = hex(0xff383c);

const notes = () => Main.messageTray.getSources().flatMap(s => s.notifications)
    .sort((a, b) => (b.datetime?.to_unix() ?? 0) - (a.datetime?.to_unix() ?? 0));

function words(note) {
    const body = (note.body ?? '').replace(/\s+/g, ' ');
    if (!note.useBodyMarkup)
        return body;
    try {
        return Pango.parse_markup(body, -1, '')[2];
    } catch {
        return body.replace(/<[^>]*>/g, '');
    }
}

function day(tile, now, ink) {
    text(tile, now.format('%A').toUpperCase(), rect(18, 14, 128, 14), 10.5, BOLD, RED);
    text(tile, now.format('%-e').trim(), rect(16, 30, 128, 44), 38, REGULAR, ink.text);
    text(tile, now.format('%B %Y'), rect(18, 132, 128, 17), 12.5, REGULAR, ink.dim);
}

function days(tile, now, ink) {
    text(tile, now.format('%B').toUpperCase(), rect(18, 14, 128, 14), 10.5, BOLD, RED);
    const [first, count] = month(now.get_year(), now.get_month());
    // Weeks start where the person's country starts them.
    const start = (Number(Main.panel.statusArea.dateMenu?._calendar?._weekStart ?? 0) % 7 + 7) % 7;
    const cell = (column, row) => rect((WIDGET - 7 * 19.7) / 2 + column * 19.7, 31 + row * 19, 19.7, 19);
    const color = weekday => weekday === 0 || weekday === 6 ? ink.dim : ink.text;
    for (let i = 0; i < 7; i++) {
        const weekday = (start + i) % 7;
        text(tile, 'SMTWTFS'[weekday], cell(i, 0), 10, SEMI, color(weekday), 'center');
    }
    const lead = (first - start + 7) % 7;
    for (let d = 1; d <= count; d++) {
        const at = lead + d - 1, r = cell(at % 7, 1 + Math.floor(at / 7));
        const today = d === now.get_day_of_month();
        if (today)
            fill(tile, rect(r.x + r.w / 2 - 9, r.y + r.h / 2 - 9, 18, 18), 9, RED);
        text(tile, String(d), r, 10.5, today ? BOLD : MEDIUM, today ? WHITE : color((start + at) % 7), 'center');
    }
}

/** A round button that sends something away. */
function cross(parent, x, y, name, act) {
    const {text: color} = inks('menu');
    const back = env.dark ? hex(0x505052, 0.6) : [255, 255, 255, 0.6];
    const f = fill(parent, rect(x - 10, y - 10, 20, 20), 10, back);
    const b = press(parent, rect(x - 10, y - 10, 20, 20), 10, name, act, mix(back, color, 0.15));
    return [b, f, sign(parent, 'cross', x, y, color)];
}

export function openNotes(shell) {
    const {currentMonitor: m} = Main.layoutManager, u = env.unit;
    const [mx, my, mw, mh] = [m.x, m.y, m.width, m.height].map(v => v / u);
    const ink = inks('menu');
    let soon = null;
    const sheet = new Sheet({
        name: 'notes', x: mx + mw - WIDE - 16, y: my + 46, shade: 'note', quiet: true,
        outside: (x, y) => shell.bar.outside(x, y),
        closed() {
            dark();
            soon?.();
            watching.forEach((ids, o) => ids.forEach(id => o.disconnect(id)));
        },
    });
    const draw = () => {
        const {body} = sheet;
        body.destroy_all_children();
        const list = notes(), panes = [];
        let y = 0;
        if (list.length) {
            text(body, 'Notification Center', rect(2, y, 240, 20), 16.3, BOLD, WHITE).style += 'text-shadow: 0 0.4px 3px rgba(0, 0, 0, 0.5);';
            cross(body, WIDE - 10, y + 10, 'Clear All', () => notes().forEach(n => n.destroy()));
            y += 28;
        }
        for (const note of list) {
            const says = words(note);
            const lines = says ? Math.min(Math.round(measure(says, 12.5, REGULAR, WIDE - 57.5 - 16)[1] / 15), 2) : 0;
            const h = lines > 1 ? 74.5 : 58;
            // What does not fit comes up when others are gone.
            if (my + 46 + y + h + GAP + WIDGET > my + mh - 16)
                break;
            const card = rect(0, y, WIDE, h);
            panes.push({make: 'note', ...card, r: 19.5});
            const view = box(body, card);
            const b = press(view, rect(0, 0, WIDE, h), 19.5, note.title ?? '', () => {
                sheet.close();
                note.activate();
            });
            // A picture that came with it, such as a face, stays as it is.
            if (note.gicon instanceof Gio.FileIcon)
                icon(view, note.gicon, rect(12.5, h / 2 - 16, 32, 32));
            else
                appIcon(view, note.gicon ?? note.source?.icon, rect(8.5, h / 2 - 20, 40, 40));
            const from = note.source?.title ?? '';
            const w = Math.min(Math.ceil(measure(from, 11, REGULAR)[0]) + 1, WIDE * 0.4);
            text(view, from, rect(WIDE - 16 - w, 12.5, w, 16.5), 11, REGULAR, ink.dim, 'right');
            text(view, note.title ?? '', rect(57.5, 12.5, WIDE - 57.5 - 16 - 8 - w, 16.5), 12.5, SEMI, ink.text);
            text(view, says, rect(57.5, 29, WIDE - 57.5 - 16, h - 40), 12.5, REGULAR, ink.text, 'left', lines > 1);
            const away = cross(view, 3, 3, 'Clear', () => note.destroy());
            const show = () => away.forEach(a => (a.opacity = b.hover || away[0].hover || away[0].has_key_focus() ? 255 : 0));
            for (const a of [b, away[0]])
                a.connect('notify::hover', show);
            away[0].connect('key-focus-in', show);
            away[0].connect('key-focus-out', show);
            show();
            y += h + GAP;
        }
        const now = GLib.DateTime.new_now_local();
        [day, days].forEach((f, i) => {
            const tile = rect(i * (WIDGET + GAP), y, WIDGET, WIDGET);
            panes.push({make: 'note', ...tile, r: 27.8});
            f(box(body, tile), now, ink);
        });
        sheet.set(panes, 'note');
    };
    const again = () => {
        soon ??= later(30, () => {
            soon = null;
            draw();
        });
    };
    const watching = new Map([[Main.messageTray, [Main.messageTray.connect('queue-changed', again)]]]);
    for (const s of Main.messageTray.getSources())
        watching.set(s, [s.connect('notification-added', again), s.connect('notification-removed', again), s.connect('destroy', () => watching.delete(s))]);
    const dark = shell.bar.light('notes');
    draw();
    notes().forEach(n => (n.acknowledged = true));
    Main.messageTray._expireNotification();
    return sheet.open(200, 8);
}

/** The picture of a note, cut to fill its place. An St.Icon would shrink a wide one to a stripe. */
function picture(content) {
    const [, w, h] = content.get_preferred_size(), u = env.unit;
    const tall = 40 * u, wide = tall * Math.min(Math.max(w / h, 1), 1.6), by = Math.max(wide / w, tall / h);
    const place = new St.Widget({width: wide, height: tall, clip_to_allocation: true, y_align: Clutter.ActorAlign.CENTER});
    place.add_child(new Clutter.Actor({content, width: w * by, height: h * by, x: (wide - w * by) / 2, y: (tall - h * by) / 2}));
    // Its edge, or a dark picture is lost on dark glass.
    place.add_child(new St.Widget({width: wide, height: tall, style: 'border: 1px solid rgba(128, 128, 128, 0.45);'}));
    return place;
}

/** GNOME drops new notes in itself. They come at the right, on glass. */
export class Banners {
    constructor() {
        const tray = Main.messageTray;
        this.was = tray.bannerAlignment;
        tray.bannerAlignment = Clutter.ActorAlign.END;
        this.bin = tray._bannerBin;
        this.bin.add_style_class_name('linacos-banners');
        this.worn = new Map();
        const dress = banner => {
            if (!(banner instanceof NotificationMessage))
                return;
            // Late, or it loses the margins of the banner when that one opens under the pointer.
            let glass = glassUnder(banner, this.bin, 'note', 19.5, true);
            glass.connect('destroy', () => (glass = null));
            // As on a Mac: the icon, the title and the words, and a cross once the pointer is there.
            banner._header.hide();
            let shot = null;
            const paint = () => {
                shot?.destroy();
                banner._icon.gicon ??= banner.notification?.source.icon;
                const {gicon} = banner._icon;
                shot = gicon instanceof St.ImageContent ? picture(gicon) : null;
                banner._icon.visible = !shot;
                if (shot)
                    banner._icon.get_parent().insert_child_below(shot, banner._icon);
            };
            paint();
            // A player puts the next song into the same note.
            const drawn = banner.connect('notify::icon', paint);
            // Long words get their other lines at once, not only under the pointer.
            banner._bodyBin.layout_manager.expansion = 1;
            // A button is as wide as its words.
            banner._buttonBox?.set({x_align: Clutter.ActorAlign.END});
            const corner = new St.Widget({style_class: 'linacos', opacity: 0});
            corner.add_constraint(new Clutter.BindConstraint({source: glass,coordinate: Clutter.BindCoordinate.POSITION}));
            this.bin.add_child(corner);
            cross(corner, 3, 3, 'Clear', () => banner.close());
            const hover = this.bin.connect('notify::hover', () => (corner.opacity = this.bin.hover ? 255 : 0));
            const gone = banner.connect('destroy', () => this.worn.get(banner)());
            this.worn.set(banner, () => {
                this.worn.delete(banner);
                banner.disconnect(gone);
                banner.disconnect(drawn);
                this.bin.disconnect(hover);
                glass?.destroy();
                corner.destroy();
                shot?.destroy();
            });
        };
        this.id = this.bin.connect('child-added', (_, banner) => dress(banner));
        // One may be there already, such as after the lock screen.
        this.bin.get_children().forEach(dress);
    }

    destroy() {
        this.bin.disconnect(this.id);
        this.bin.remove_style_class_name('linacos-banners');
        this.worn.forEach((undress, banner) => {
            undress();
            banner._header.show();
            banner.icon = banner.notification?.gicon ?? null;
            banner._bodyBin.layout_manager.expansion = banner.expanded ? 1 : 0;
            banner._buttonBox?.set({x_align: Clutter.ActorAlign.FILL});
        });
        Main.messageTray.bannerAlignment = this.was;
    }
}
