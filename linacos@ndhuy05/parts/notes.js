// Notification Center, and the glass under the notes that drop in.
import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Pango from 'gi://Pango';
import St from 'gi://St';
import {fixMarkup} from 'resource:///org/gnome/shell/misc/util.js';
import {NotificationMessage} from 'resource:///org/gnome/shell/ui/messageList.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import {appIcon} from '../lib/apps.js';
import {BOLD, box, EASE, fill, hex, icon, inks, measure, MEDIUM, mix, press, rect, REGULAR, SEMI, SIDE, text, TOP, WHITE} from '../lib/draw.js';
import {env} from '../lib/env.js';
import {glassUnder} from '../lib/glass.js';
import {later} from '../lib/later.js';
import {month} from '../lib/layout.js';
import {fence} from '../lib/motion.js';
import {Mover} from '../lib/mover.js';
import {Sheet} from '../lib/sheet.js';
import {sign} from '../lib/signs.js';
import {Spring} from '../lib/spring.js';

const WIDE = 344, GAP = 16, WIDGET = 164, RED = hex(0xff383c);

const notes = () => Main.messageTray.getSources().flatMap(s => s.notifications)
    .sort((a, b) => (b.datetime?.to_unix() ?? 0) - (a.datetime?.to_unix() ?? 0));

function words(note) {
    const body = (note.body ?? '').replace(/\s+/g, ' ');
    if (!note.useBodyMarkup)
        return body;
    const bare = body.replace(/<\/?[a-z][^>]*>/gi, '');
    try {
        return Pango.parse_markup(bare, -1, '')[2];
    } catch {
        return Pango.parse_markup(fixMarkup(bare, true), -1, '')[2];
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
    let soon = null, cards = new Map();
    const sheet = new Sheet({
        name: 'notes', x: mx + mw - WIDE - SIDE, y: my + TOP, fade: 230, shade: 'note', quiet: true,
        outside: (x, y) => shell.bar.outside(x, y),
        closed() {
            dark();
            soon?.();
            mover.stop();
            watching.forEach((ids, o) => ids.forEach(id => o.disconnect(id)));
        },
    });
    /** Puts a card at `r`. It moves there from where it was, and a new one comes in at the right. */
    const lay = (key, r, radius, first) => {
        const was = cards.get(key);
        was?.view.destroy();
        const card = {r, radius, gone: false, x: was?.x ?? new Spring(first ? r.x : WIDE + 40, 17, 1), y: was?.y ?? new Spring(r.y, 17, 1), view: box(sheet.body, r)};
        card.x.to(r.x);
        card.y.to(r.y);
        cards.set(key, card);
        return card.view;
    };
    const shape = () => {
        cards.forEach(({view, x, y}) => view.set_position(x.x * env.unit, y.x * env.unit));
        sheet.set([...cards.values()].map(({r, radius, x, y}) => ({make: 'note', ...rect(x.x, y.x, r.w, r.h), r: radius})), 'note');
    };
    const mover = new Mover(sheet.root, dt => {
        let moving = false;
        cards.forEach((c, key) => {
            for (const s of [c.x, c.y])
                moving = !s.still && s.step(dt) || moving;
            if (c.gone && c.x.still) {
                c.view.destroy();
                cards.delete(key);
            }
        });
        shape();
        return moving;
    });
    let head = null;
    const draw = first => {
        const {body} = sheet;
        head?.destroy();
        head = box(body, rect(0, 0, WIDE, 20));
        const list = notes(), shown = new Set(['day', 'days']);
        let y = 0;
        if (list.length) {
            text(head, 'Notification Center', rect(2, y, 240, 20), 16.3, BOLD, WHITE).style += 'text-shadow: 0 0.4px 3px rgba(0, 0, 0, 0.5);';
            cross(head, WIDE - 10, y + 10, 'Clear All', () => notes().forEach(n => n.destroy()));
            y += 28;
        }
        for (const note of list) {
            const says = words(note);
            const lines = says ? Math.min(Math.round(measure(says, 12.5, REGULAR, WIDE - 57.5 - 16)[1] / 15), 2) : 0;
            const high = lines > 1 ? 74.5 : 58, h = high + (note.actions.length ? 34 : 0);
            // What does not fit comes up when others are gone.
            if (my + TOP + y + h + GAP + WIDGET > my + mh - 16)
                break;
            shown.add(note);
            // What is seen here must not drop in later.
            note.acknowledged = true;
            const view = lay(note, rect(0, y, WIDE, h), 20.5, first);
            const b = press(view, rect(0, 0, WIDE, h), 20.5, note.title ?? '', () => {
                sheet.close();
                note.activate();
            });
            // A picture that came with it, such as a face, stays as it is.
            if (note.gicon instanceof Gio.FileIcon)
                icon(view, note.gicon, rect(12.5, high / 2 - 16, 32, 32));
            else
                appIcon(view, note.gicon ?? note.source?.icon, rect(8.5, high / 2 - 20, 40, 40));
            const from = note.source?.title ?? '';
            const w = Math.min(Math.ceil(measure(from, 11, REGULAR)[0]) + 1, WIDE * 0.4);
            text(view, from, rect(WIDE - 16 - w, 12.5, w, 16.5), 11, REGULAR, ink.dim, 'right');
            text(view, note.title ?? '', rect(57.5, 12.5, WIDE - 57.5 - 16 - 8 - w, 16.5), 12.5, SEMI, ink.text);
            text(view, says, rect(57.5, 29, WIDE - 57.5 - 16, high - 40), 12.5, REGULAR, ink.text, 'left', lines > 1);
            let right = WIDE - 12;
            for (const a of note.actions.slice(0, 3).toReversed()) {
                const wide = Math.min(Math.ceil(measure(a.label, 12.5, MEDIUM)[0]) + 24, 101), r = rect(right - wide, high - 4, wide, 26);
                fill(view, r, 13, ink.hover);
                press(view, r, 13, a.label, () => {
                    sheet.close();
                    a.activate();
                }, ink.hover);
                text(view, a.label, rect(r.x + 8, r.y, wide - 16, r.h), 12.5, MEDIUM, ink.text, 'center');
                right = r.x - 8;
            }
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
            f(lay(i ? 'days' : 'day', rect(i * (WIDGET + GAP), y, WIDGET, WIDGET), 27.8, first), now, ink);
        });
        cards.forEach((c, key) => {
            if (shown.has(key))
                return;
            c.gone = true;
            c.x.to(WIDE + 40);
            c.view.ease({opacity: 0, duration: 260});
        });
        shape();
        mover.go();
    };
    const again = () => {
        soon ??= later(30, () => {
            soon = null;
            draw();
        });
    };
    const watch = s => watching.set(s, [s.connect('notification-added', again), s.connect('notification-removed', again), s.connect('destroy', () => watching.delete(s))]);
    const watching = new Map([[Main.messageTray, [Main.messageTray.connect('queue-changed', again), Main.messageTray.connect('source-added', (_, s) => {
        watch(s);
        again();
    })]]]);
    Main.messageTray.getSources().forEach(watch);
    const dark = shell.bar.light('notes');
    draw(true);
    notes().forEach(n => (n.acknowledged = true));
    Main.messageTray._expireNotification();
    return sheet.open(420, {aside: WIDE + SIDE});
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
        // From the right, and back there. GNOME would drop it in from above.
        const {bin} = this;
        this.fence = fence(bin, () => bin.width);
        bin.ease = ({y, ...rest}) => {
            // GNOME's curve for this runs over, and what is over 255 starts again at 0.
            if (y === undefined)
                return Clutter.Actor.prototype.ease.call(bin, {...rest, mode: Clutter.AnimationMode.EASE_IN_OUT_QUAD});
            const far = bin.width;
            if (bin.y < 0)
                bin.set({y: 0, translation_x: far});
            bin.set_scale(1, 1);
            Clutter.Actor.prototype.ease.call(bin, {...rest, translation_x: y < 0 ? far : 0, duration: rest.duration && (y < 0 ? 230 : 420), mode: y < 0 ? Clutter.AnimationMode.EASE_IN_QUAD : EASE});
        };
        this.worn = new Map();
        const dress = banner => {
            if (!(banner instanceof NotificationMessage))
                return;
            let glass = glassUnder(banner, this.bin, 'note', 20.5);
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
        delete this.bin.ease;
        // GNOME waits for a banner that is still coming in.
        if (this.bin.get_transition('translation-x')?.interval.peek_final_value() !== 0)
            this.bin.translation_x = 0;
        this.bin.disconnect(this.fence);
        this.bin.remove_clip();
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
