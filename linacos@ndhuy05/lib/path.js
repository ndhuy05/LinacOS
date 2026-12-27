/** An SVG path of absolute M, L, C, Q and Z as [letter, ...numbers]. */
export const parse = d => [...d.matchAll(/([MLCQZ])([^MLCQZ]*)/g)].map(m => [m[1], ...(m[2].match(/-?[\d.]+/g) ?? []).map(Number)]);

/** Adds the path to a Cairo context. */
export function trace(cr, d) {
    let x = 0, y = 0;
    for (const [c, ...n] of parse(d)) {
        if (c === 'M')
            cr.moveTo(...n);
        else if (c === 'L')
            cr.lineTo(...n);
        else if (c === 'C')
            cr.curveTo(...n);
        else if (c === 'Q')
            cr.curveTo(x + (n[0] - x) * 2 / 3, y + (n[1] - y) * 2 / 3, n[2] + (n[0] - n[2]) * 2 / 3, n[3] + (n[1] - n[3]) * 2 / 3, n[2], n[3]);
        else
            cr.closePath();
        [x, y] = n.slice(-2);
    }
}
