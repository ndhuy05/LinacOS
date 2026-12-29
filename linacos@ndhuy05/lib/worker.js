// gjs -m worker.js < list. Every line is an icon file, a tab and where to put the icon made of it.
import GdkPixbuf from 'gi://GdkPixbuf';
import GioUnix from 'gi://GioUnix';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

import {tile} from './tile.js';

const OUT = 256;
const input = new Gio.DataInputStream({base_stream: GioUnix.InputStream.new(0, false)});

for (let line; ([line] = input.read_line_utf8(null))[0] !== null;) {
    const [from, to] = line.split('\t');
    try {
        const whole = GdkPixbuf.Pixbuf.new_from_file_at_size(from, OUT, OUT);
        const square = GdkPixbuf.Pixbuf.new(GdkPixbuf.Colorspace.RGB, true, 8, OUT, OUT);
        square.fill(0);
        const [w, h] = [whole.width, whole.height];
        whole.composite(square, (OUT - w) >> 1, (OUT - h) >> 1, w, h, (OUT - w) >> 1, (OUT - h) >> 1, 1, 1, GdkPixbuf.InterpType.BILINEAR, 255);
        const done = GdkPixbuf.Pixbuf.new_from_bytes(new GLib.Bytes(tile(square.get_pixels(), OUT, OUT)), GdkPixbuf.Colorspace.RGB, true, 8, OUT, OUT, OUT * 4);
        done.savev(`${to}.part`, 'png', ['compression'], ['3']);
        GLib.rename(`${to}.part`, to);
    } catch (e) {
        printerr(`${from}: ${e.message}`);
    }
    // Also when it failed, so that nobody waits for it.
    print(to);
}
