// Where windows go in Mission Control and icons in the Dock, and the days of a month.

/** Where among icons that end at `ends` one dragged to `x` goes: at `first`, or up to `pins` places after it. */
export function placeAt(x, ends, first, pins) {
    const at = ends.findIndex(end => end > x);
    return Math.min(Math.max(at < 0 ? ends.length : at, first), first + pins);
}

/** The size, `most` if possible, at which `n` icons and the line of half an icon fit on a screen this `wide`. */
export const fit = (most, n, wide, gap, end) => Math.max(Math.min(most, Math.floor((wide - 2 * end - 16 - n * gap) / (n + 0.5))), 16);

/** How many columns this wide fit into `room`. */
export const columns = (room, wide, most) => Math.min(Math.max(Math.floor(room / wide), 1), most);

/**
 * Places for windows of these [width, height] inside `area`, in rows, all at one scale and as large
 * as possible but never larger than they are. Neighbours keep `gap` apart, and rows `below`.
 */
export function arrange(sizes, area, gap, below) {
    const n = sizes.length;
    const split = count => {
        const per = Math.ceil(n / count), rows = [];
        for (let i = 0; i < n; i += per)
            rows.push(sizes.slice(i, i + per));
        return rows;
    };
    const wide = r => r.reduce((sum, s) => sum + s[0], 0);
    const high = r => Math.max(...r.map(s => s[1]));
    const scale = rows => {
        const tall = (area.h - below * (rows.length - 1)) / rows.reduce((sum, r) => sum + high(r), 0);
        return Math.max(Math.min(tall, 1, ...rows.map(r => (area.w - gap * (r.length - 1)) / wide(r))), 0.01);
    };
    let rows = [], k = 0;
    for (let count = 1; count <= n; count++) {
        const next = split(count);
        if (scale(next) > k)
            [rows, k] = [next, scale(next)];
    }
    const total = rows.reduce((sum, r) => sum + high(r) * k, 0) + below * (rows.length - 1);
    const out = [];
    let y = area.y + (area.h - total) / 2;
    for (const r of rows) {
        let x = area.x + (area.w - wide(r) * k - gap * (r.length - 1)) / 2;
        for (const [w, h] of r) {
            out.push({x, y: y + (high(r) - h) * k / 2, w: w * k, h: h * k});
            x += w * k + gap;
        }
        y += high(r) * k + below;
    }
    return out;
}

/** Day of the week of the first of the month (Sunday is 0), and how many days it has. */
export const month = (year, m) => [new Date(year, m - 1, 1).getDay(), new Date(year, m, 0).getDate()];

/** Small pictures of windows of these [width, height] beside each other: the cell and the picture of each, in at most `wide`. */
export function strip(sizes, wide) {
    const [W, H, AIR, LEAST] = [232, 132, 20, 120];
    const cells = sizes.map(([w, h]) => Math.max(w * Math.min(W / w, H / h, 1), LEAST) + AIR);
    const k = Math.min(wide / cells.reduce((sum, c) => sum + c, 0), 1);
    let end = 0;
    return sizes.map(([w, h], i) => {
        const x = end, cell = cells[i] * k, s = Math.min((cell - AIR) / w, H * k / h, 1);
        end += cell;
        return {x, w: cell, high: H * k, pic: {x: x + (cell - w * s) / 2, y: (H * k - h * s) / 2, w: w * s, h: h * s}};
    });
}

/** Places above each other from 0, 0 for as many of `n` things as fit into `room`, bending to the right. */
export const fan = (n, room, step) => Array.from({length: Math.min(n, Math.floor(room / step), 10)}, (_, i) => ({x: 1.1 * i * i, y: i && -i * step}));
