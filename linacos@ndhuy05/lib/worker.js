// gjs -m worker.js < list. Every line is an icon file, a tab and where to put its tile.
import GdkPixbuf from 'gi://GdkPixbuf';
import GioUnix from 'gi://GioUnix';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

import {tile} from './tile.js';

const OUT = 256;
const input = new Gio.DataInputStream({base_stream: GioUnix.InputStream.new(0, false)});

/** Whether hardly anything but white can be seen: it would vanish on a white tile. */
function pale(px) {
    let seen = 0, light = 0;
    for (let i = 0; i < px.length; i += 16) {
        if (px[i + 3] > 128) {
            seen++;
            light += Math.min(px[i], px[i + 1], px[i + 2]) > 215;
        }
    }
    return light > 0.8 * seen;
}

for (let line; ([line] = input.read_line_utf8(null))[0] !== null;) {
    const [from, to] = line.split('\t');
    try {
        const whole = GdkPixbuf.Pixbuf.new_from_file_at_size(from, OUT, OUT);
        const square = GdkPixbuf.Pixbuf.new(GdkPixbuf.Colorspace.RGB, true, 8, OUT, OUT);
        square.fill(0);
        const [w, h] = [whole.width, whole.height];
        whole.composite(square, (OUT - w) >> 1, (OUT - h) >> 1, w, h, (OUT - w) >> 1, (OUT - h) >> 1, 1, 1, GdkPixbuf.InterpType.BILINEAR, 255);
        const px = square.get_pixels();
        const done = GdkPixbuf.Pixbuf.new_from_bytes(new GLib.Bytes(tile(px, OUT, OUT, pale(px))), GdkPixbuf.Colorspace.RGB, true, 8, OUT, OUT, OUT * 4);
        done.savev(`${to}.part`, 'png', ['compression'], ['3']);
        GLib.rename(`${to}.part`, to);
    } catch (e) {
        printerr(`${from}: ${e.message}`);
    }
    // Also when it failed, so that nobody waits for it.
    print(to);
}
