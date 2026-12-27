// Icons in one shape. Those that do not fill the shape are put on a tile, as macOS does. Pixels are
// RGBA, not premultiplied.

/** Share of the canvas the tile takes; the rest is air, as in macOS icons. */
export const TILE = 0.8;
const INNER = 0.74;

/** How much of a pixel at `x`, `y` (0 to 1 across the tile) belongs to the tile: a superellipse. */
function squircle(x, y, soft) {
    const d = (Math.abs(x * 2 - 1) ** 5 + Math.abs(y * 2 - 1) ** 5) ** 0.2;
    return Math.min(Math.max((1 - d) / soft + 0.5, 0), 1);
}

/** The square around everything that can be seen. */
function bounds(px, n) {
    let l = n, t = n, r = 0, b = 0;
    for (let y = 0; y < n; y++) {
        for (let x = 0; x < n; x++) {
            if (px[(y * n + x) * 4 + 3] > 40) {
                l = Math.min(l, x);
                r = Math.max(r, x + 1);
                t = Math.min(t, y);
                b = Math.max(b, y + 1);
            }
        }
    }
    const side = Math.max(r - l, b - t);
    return side > 0 ? [(l + r - side) / 2, (t + b - side) / 2, side] : [0, 0, n];
}

/** Whether the picture fills this square, so that only its corners need cutting. */
function fills(px, n, [x, y, side]) {
    const spots = [[.5, .03], [.5, .97], [.03, .5], [.97, .5], [.12, .12], [.88, .12], [.12, .88], [.88, .88], [.3, .03], [.7, .03], [.03, .3], [.97, .3], [.3, .95], [.7, .95]];
    return spots.every(([u, v]) => {
        const at = (Math.min(Math.floor(y + v * side), n - 1) * n + Math.min(Math.floor(x + u * side), n - 1)) * 4;
        return px[at + 3] > 230;
    });
}

/** An n×n icon as an out×out one: tile, air around it and all. */
export function tile(px, n, out, dark) {
    const box = bounds(px, n);
    const part = fills(px, n, box) ? 1 : INNER;
    const [bx, by, side] = box;
    const [top, foot] = dark ? [[58, 60, 64], [34, 35, 38]] : [[255, 255, 255], [230, 232, 236]];
    const res = new Uint8Array(out * out * 4);
    const step = side / (out * TILE * part);
    // Average several points when the picture gets smaller, or thin lines fall apart.
    const taps = Math.min(Math.max(Math.ceil(step), 1), 4);
    const p = [0, 0, 0, 0];
    const add = (i, j, w) => {
        if (w <= 0 || i < 0 || j < 0 || i >= n || j >= n)
            return;
        const at = (j * n + i) * 4, a = px[at + 3] / 255 * w;
        p[0] += px[at] * a;
        p[1] += px[at + 1] * a;
        p[2] += px[at + 2] * a;
        p[3] += a;
    };
    for (let y = 0; y < out; y++) {
        for (let x = 0; x < out; x++) {
            const u = ((x + 0.5) / out - 0.5) / TILE + 0.5, v = ((y + 0.5) / out - 0.5) / TILE + 0.5;
            const cover = squircle(u, v, 2.4 / (out * TILE));
            if (cover <= 0)
                continue;
            p.fill(0);
            for (let j = 0; j < taps; j++) {
                for (let i = 0; i < taps; i++) {
                    const sx = bx + ((u - 0.5) / part + 0.5) * side + ((i + 0.5) / taps - 0.5) * step - 0.5;
                    const sy = by + ((v - 0.5) / part + 0.5) * side + ((j + 0.5) / taps - 0.5) * step - 0.5;
                    const x0 = Math.floor(sx), y0 = Math.floor(sy), fx = sx - x0, fy = sy - y0, w = 1 / (taps * taps);
                    add(x0, y0, (1 - fx) * (1 - fy) * w);
                    add(x0 + 1, y0, fx * (1 - fy) * w);
                    add(x0, y0 + 1, (1 - fx) * fy * w);
                    add(x0 + 1, y0 + 1, fx * fy * w);
                }
            }
            const at = (y * out + x) * 4, down = Math.min(Math.max(v, 0), 1);
            for (let c = 0; c < 3; c++)
                res[at + c] = Math.round(p[c] + (top[c] + (foot[c] - top[c]) * down) * (1 - p[3]));
            res[at + 3] = Math.round(255 * cover);
        }
    }
    return res;
}
