// The newest things in Downloads, fanned out above its icon in the Dock.
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import {open} from '../lib/apps.js';
import {box, inks, measure, press, put, rect, REGULAR, text} from '../lib/draw.js';
import {env} from '../lib/env.js';
import {fan} from '../lib/layout.js';
import {Mover} from '../lib/mover.js';
import {openSheet, Sheet} from '../lib/sheet.js';
import {Spring} from '../lib/spring.js';

const STEP = 54, SIZE = 44, LAG_S = 0.022, WIDEST = 260;
const WHAT = 'standard::name,standard::display-name,standard::icon,standard::is-hidden,thumbnail::path,time::modified';

/** What is in `folder`, the newest first, or null when it cannot be read. */
async function newest(folder) {
    const ask = (o, what, ...args) => new Promise((done, fail) => o[`${what}_async`](...args, GLib.PRIORITY_DEFAULT, null, (_, res) => {
        try {
            done(o[`${what}_finish`](res));
        } catch (e) {
            fail(e);
        }
    }));
    try {
        const list = await ask(folder, 'enumerate_children', WHAT, Gio.FileQueryInfoFlags.NONE);
        const all = [];
        for (let some; (some = await ask(list, 'next_files', 200)).length;)
            all.push(...some.map(i => ({i, file: list.get_child(i)})));
        list.close_async(GLib.PRIORITY_LOW, null, null);
        const age = i => i.get_attribute_uint64('time::modified');
        return all.filter(({i}) => !i.get_is_hidden()).sort((a, b) => age(b.i) - age(a.i));
    } catch {
        return null;
    }
}

/** `x`, `y` is the middle of the icon in the Dock, `foot` where the fan starts and `room` how high it may be. */
export async function openStack(uri, {x, y, foot, room, left, outside, there, opened, closed}) {
    const folder = Gio.File.new_for_uri(uri), before = openSheet(), all = await newest(folder), other = openSheet();
    // The person may have opened something else meanwhile, or locked the screen.
    if (other && other !== before || !there() || Main.sessionMode.isLocked || Main.screenShield?.active)
        return;
    if (!all?.length) {
        open(uri);
        return;
    }
    const places = fan(all.length + 1, room, STEP), shown = all.slice(0, places.length - 1), rest = all.length - shown.length;
    const things = shown.map(({i, file}) => {
        const small = i.get_attribute_byte_string('thumbnail::path');
        return [i.get_display_name(), small ? Gio.FileIcon.new(Gio.File.new_for_path(small)) : i.get_icon(), file.get_uri()];
    });
    things.push([rest ? `${rest} More in Files` : 'Open in Files', new Gio.ThemedIcon({name: 'go-up-symbolic'}), uri]);
    const ink = inks('menu');
    const sheet = new Sheet({name: 'stack', x: 0, y: 0, outside, closed: () => {
        items.forEach(i => i.go.to(0));
        mover.go();
        closed();
    }});
    const items = things.map(([name, gicon, to], n) => {
        const at = {x: x + places[n].x, y: foot - SIZE / 2 + places[n].y};
        const wide = Math.min(Math.ceil(measure(name, 12.5, REGULAR)[0]) + 25, at.x - SIZE / 2 - 10 - left, WIDEST);
        const view = box(sheet.body, rect(0, 0, wide + 10 + SIZE, SIZE));
        text(view, name, rect(12, 9, wide - 24, 26), 12.5, REGULAR, ink.text);
        const last = to === uri, pic = last ? 24 : SIZE;
        put(new St.Icon({icon_size: pic, gicon, style: last ? 'color: white;' : null}), rect(wide + 10 + (SIZE - pic) / 2, (SIZE - pic) / 2, pic, pic), view);
        press(view, rect(0, 0, wide + 10 + SIZE, SIZE), 13, name, () => {
            sheet.close();
            open(to);
        }, ink.hover);
        return {view, at, wide, go: new Spring(0, 19, 1)};
    });
    let time = 0;
    const shape = () => {
        const panes = items.map(({view, at, wide, go: {x: k}}) => {
            const [px, py] = [x + (at.x - x) * k - SIZE / 2 - 10 - wide, y + (at.y - y) * k - SIZE / 2];
            view.set_position(px * env.unit, py * env.unit);
            return {make: 'menu', ...rect(px, py + 9, wide, 26), r: 13, round: true};
        });
        sheet.set(panes);
    };
    const mover = new Mover(sheet.root, dt => {
        time += dt;
        let moving = false;
        items.forEach(({go}, n) => {
            if (!go.still)
                moving = (time < n * LAG_S || go.step(dt)) || moving;
        });
        shape();
        return moving;
    });
    shape();
    sheet.root.connect('destroy', () => mover.stop());
    sheet.open(260);
    opened(sheet);
    items.forEach(i => i.go.to(1));
    mover.go();
}
