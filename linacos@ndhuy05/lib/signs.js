// The symbols. Drawn here, in points around their middle, so none is borrowed.
import Cairo from 'cairo';

import {canvas, fadeTo, hex, mix, rect, WHITE} from './draw.js';
import {trace} from './path.js';

const WIFI = 'M-9.89 -3.2 C-4.32 -8.4 4.32 -8.4 9.89 -3.2 L8.05 -1.23 C3.51 -5.46 -3.51 -5.46 -8.05 -1.23 Z M-6.48 0.45 C-2.83 -2.95 2.83 -2.95 6.48 0.45 L4.64 2.43 C2.03 -0.01 -2.03 -0.01 -4.64 2.43 Z M-3.21 3.96 C-1.4 2.28 1.4 2.28 3.21 3.96 L0 7.4 Z';
const BLUETOOTH = 'M-5.2 -3.6 L4.1 4.2 L-0.7 8 L-0.7 -7.9 L4.1 -4.1 L-5.2 3.7';
const MOON = 'M-2.97 -7.82 C-6.6 -6.43 -8.86 -2.8 -8.52 1.07 C-8.17 4.94 -5.3 8.12 -1.48 8.85 C2.34 9.57 6.17 7.68 7.92 4.21 Q8.23 3.52 7.41 3.59 C4.58 3.71 1.85 2.57 -0.04 0.48 C-1.94 -1.62 -2.8 -4.45 -2.4 -7.25 Q-2.25 -8.06 -2.97 -7.82 Z';
const BEHIND = 'M7.35 -6.9 L7.35 -7.5 Q7.35 -10.1 4.75 -10.1 L-9.75 -10.1 Q-12.35 -10.1 -12.35 -7.5 L-12.35 2.5 Q-12.35 5.1 -9.75 5.1 L-8.9 5.1';
const HALF = 'M11.2 0 C11.2 -6.19 6.19 -11.2 0 -11.2 C-6.19 -11.2 -11.2 -6.19 -11.2 0 C-11.2 6.19 -6.19 11.2 0 11.2 C6.19 11.2 11.2 6.19 11.2 0 Z M0 -8.6 C-4.75 -8.6 -8.6 -4.75 -8.6 0 C-8.6 4.75 -4.75 8.6 0 8.6 L0 4.3 C2.37 4.3 4.3 2.37 4.3 0 C4.3 -2.37 2.37 -4.3 0 -4.3 Z M0 -4.3 C-2.37 -4.3 -4.3 -2.37 -4.3 0 C-4.3 2.37 -2.37 4.3 0 4.3 Z';
const AROUND_BOLT = 'M2.6 -9.2 L-7.2 1.3 L-6.6 2.5 L-2.4 2.5 L-4.6 8.4 L-2.6 9.2 L7.2 -1.3 L6.6 -2.5 L2.4 -2.5 L4.6 -8.4 Z';
const BOLT = 'M2.3 -6.8 L-4.7 0.7 Q-5.1 1.2 -4.4 1.2 L-0.6 1.2 L-2.6 6.4 Q-2.8 7.2 -2.2 6.7 L4.8 -0.8 Q5.2 -1.3 4.5 -1.3 L0.7 -1.3 L2.7 -6.5 Q2.9 -7.3 2.3 -6.8 Z';
const SPEAKER = 'M-3.8 -1.15 Q-3.8 -2.35 -2.6 -2.35 L-1.1 -2.35 Q-0.6 -2.35 -0.23 -2.68 L2.93 -5.47 Q3.75 -6.2 3.75 -5.1 L3.75 5.1 Q3.75 6.2 2.93 5.47 L-0.23 2.68 Q-0.6 2.35 -1.1 2.35 L-2.6 2.35 Q-3.8 2.35 -3.8 1.15 Z';
const PLAY = 'M-8 -8.6 Q-8 -11 -5.94 -9.76 L8.24 -1.24 Q10.3 0 8.24 1.24 L-5.94 9.76 Q-8 11 -8 8.6 Z';
const BACK = 'M-0.84 -6.2 Q0.2 -6.8 0.2 -5.6 L0.2 5.6 Q0.2 6.8 -0.84 6.2 L-10.46 0.6 Q-11.5 0 -10.46 -0.6 Z M10.16 -6.2 Q11.2 -6.8 11.2 -5.6 L11.2 5.6 Q11.2 6.8 10.16 6.2 L0.54 0.6 Q-0.5 0 0.54 -0.6 Z';
const FOOT = 'M-0.45 1.64 Q0 1.1 0.45 1.64 L4.15 6.06 Q4.6 6.6 3.9 6.6 L-3.9 6.6 Q-4.6 6.6 -4.15 6.06 Z';

const ink = (cr, [r, g, b, a]) => cr.setSourceRGBA(r / 255, g / 255, b / 255, a);

function round(cr, r, q) {
    const [l, t, e, b] = [r.x, r.y, r.x + r.w, r.y + r.h];
    q = Math.min(q, r.w / 2, r.h / 2);
    cr.newSubPath();
    cr.arc(e - q, t + q, q, -Math.PI / 2, 0);
    cr.arc(e - q, b - q, q, 0, Math.PI / 2);
    cr.arc(l + q, b - q, q, Math.PI / 2, Math.PI);
    cr.arc(l + q, t + q, q, Math.PI, Math.PI * 1.5);
    cr.closePath();
}
const fill = (cr, r, q, c) => {
    ink(cr, c);
    round(cr, r, q);
    cr.fill();
};
// As in the original, the line lies inside the box.
const stroke = (cr, r, q, width, c) => {
    ink(cr, c);
    cr.setLineWidth(width);
    round(cr, rect(r.x + width / 2, r.y + width / 2, r.w - width, r.h - width), q - width / 2);
    cr.stroke();
};
const circle = (cr, x, y, r, c) => {
    ink(cr, c);
    cr.newSubPath();
    cr.arc(x, y, r, 0, Math.PI * 2);
    cr.fill();
};
// `from` and `to` are turns, clockwise from the top.
const arc = (cr, x, y, r, width, from, to, c) => {
    ink(cr, c);
    cr.setLineWidth(width);
    cr.newSubPath();
    cr.arc(x, y, r, (from - 0.25) * Math.PI * 2, (to - 0.25) * Math.PI * 2);
    cr.stroke();
};
const area = (cr, d, c) => {
    ink(cr, c);
    cr.newPath();
    trace(cr, d);
    // Shapes inside of others are holes.
    cr.setFillRule(Cairo.FillRule.EVEN_ODD);
    cr.fill();
    cr.setFillRule(Cairo.FillRule.WINDING);
};
const line = (cr, d, width, c) => {
    ink(cr, c);
    cr.setLineWidth(width);
    cr.setLineCap(Cairo.LineCap.ROUND);
    cr.setLineJoin(Cairo.LineJoin.ROUND);
    cr.newPath();
    trace(cr, d);
    cr.stroke();
};
const around = n => Array.from({length: n}, (_, i) => [Math.sin(i / n * Math.PI * 2), Math.cos(i / n * Math.PI * 2)]);
const shifted = (cr, x, y, k, f) => {
    cr.save();
    cr.translate(x, y);
    cr.scale(k, k);
    f();
    cr.restore();
};

const cell = (cr, c, soft, inside) => {
    stroke(cr, rect(-10, -5, 18, 10), 3.4, 1.3, soft);
    fill(cr, rect(9, -1.7, 1.4, 3.4), 0.7, soft);
    inside();
};

// `soft` is for the parts of some that matter less.
const SIGNS = {
    wifi: (cr, c) => area(cr, WIFI, c),
    wired: (cr, c) => line(cr, 'M-7.6 0 L-3.8 -3.8 M-7.6 0 L-3.8 3.8 M7.6 0 L3.8 -3.8 M7.6 0 L3.8 3.8 M-2.2 0 L-2.1 0 M0 0 L0.1 0 M2.2 0 L2.3 0', 1.6, c),
    bluetooth: (cr, c) => line(cr, BLUETOOTH, 1.8, c),
    moon: (cr, c) => area(cr, MOON, c),
    sun: (cr, c) => {
        cr.scale(1.15, 1.15);
        SIGNS.bright(cr, c);
    },
    windows: (cr, c, soft) => {
        for (let i = 0; i < 3; i++)
            fill(cr, rect(-13.9, -9 + 7.2 * i, 4.4, 4.4), 1, c);
        stroke(cr, rect(-6.2, -8.8, 20.4, 18.4), 3.4, 2.35, soft);
    },
    cast: (cr, c) => {
        line(cr, BEHIND, 2.3, c);
        stroke(cr, rect(-7.9, -5.9, 22, 17.4), 3.6, 2.3, c);
    },
    half: (cr, c) => area(cr, HALF, c),
    camera: (cr, c, soft) => {
        for (const [x, y] of [[1, 1], [1, -1], [-1, 1], [-1, -1]])
            line(cr, `M${x * 10} ${y * 5.4} L${x * 10} ${y * 7.4} Q${x * 10} ${y * 10} ${x * 7.4} ${y * 10} L${x * 5.4} ${y * 10}`, 2, soft);
        cr.setFillRule(Cairo.FillRule.EVEN_ODD);
        ink(cr, c);
        round(cr, rect(-6.8, -4.4, 13.6, 9.6), 2);
        cr.newSubPath();
        cr.arc(0, 0.5, 2.7, 0, Math.PI * 2);
        cr.fill();
        fill(cr, rect(-2.8, -5.8, 5.6, 2.4), 0.9, c);
        circle(cr, 0, 0.5, 1.6, c);
    },
    dim: (cr, c) => {
        circle(cr, 0, 0, 3.95, c);
        around(8).forEach(([s, k]) => circle(cr, s * 6.75, k * 6.75, 0.85, c));
    },
    bright: (cr, c) => {
        circle(cr, 0, 0, 3.95, c);
        around(8).forEach(([s, k]) => line(cr, `M${(s * 6.1).toFixed(3)} ${(k * 6.1).toFixed(3)} L${(s * 7.6).toFixed(3)} ${(k * 7.6).toFixed(3)}`, 1.5, c));
    },
    clear: (cr, c) => stroke(cr, rect(-6.6, -5, 13.2, 10), 3.2, 1.5, c),
    solid: (cr, c) => fill(cr, rect(-7.3, -5.7, 14.6, 11.4), 3.9, c),
    quiet: (cr, c) => shifted(cr, 0, 0, 1.18, () => area(cr, SPEAKER, c)),
    loud: (cr, c) => {
        shifted(cr, -5.9, 0, 1.18, () => area(cr, SPEAKER, c));
        [3, 6.3, 9.8].forEach(r => arc(cr, -0.2, 0, r, 0.95, 0.13, 0.37, c));
    },
    output: (cr, c) => {
        [2.5, 4.2, 5.95].forEach(r => arc(cr, 0, 0, r, 0.95, 0.625, 1.375, c));
        area(cr, FOOT, c);
    },
    play: (cr, c) => area(cr, PLAY, c),
    pause: (cr, c) => [-7, 1.6].forEach(x => fill(cr, rect(x, -9.5, 5.4, 19), 1.6, c)),
    back: (cr, c) => area(cr, BACK, c),
    next: (cr, c) => {
        cr.scale(-1, 1);
        area(cr, BACK, c);
    },
    search: (cr, c) => {
        cr.setLineCap(Cairo.LineCap.ROUND);
        arc(cr, -1.2, -1.2, 5.1, 1.6, 0, 1, c);
        line(cr, 'M2.6 2.6 L6.3 6.3', 1.8, c);
    },
    grid: (cr, c) => {
        for (let i = 0; i < 9; i++)
            fill(cr, rect(-7.5 + i % 3 * 5.7, -7.5 + Math.floor(i / 3) * 5.7, 3.6, 3.6), 1, c);
    },
    cross: (cr, c) => line(cr, 'M-3.3 -3.3 L3.3 3.3 M3.3 -3.3 L-3.3 3.3', 1.4, c),
    check: (cr, c) => line(cr, 'M-3.8 0.4 L-1.2 3.2 L3.8 -3.4', 1.7, c),
    right: (cr, c) => line(cr, 'M-1.8 -4 L2.2 0 L-1.8 4', 1.6, c),
    down: (cr, c) => line(cr, 'M-4 -1.8 L0 2.2 L4 -1.8', 1.6, c),
    lock: (cr, c) => {
        fill(cr, rect(-4, -0.8, 8, 6.4), 1.5, c);
        line(cr, 'M-2.4 -1 L-2.4 -2.9 C-2.4 -6.1 2.4 -6.1 2.4 -2.9 L2.4 -1', 1.3, c);
    },
    // Batteries, for how much energy to use.
    auto: (cr, c, soft) => cell(cr, c, soft, () => fill(cr, rect(-8, -3, 14, 6), 1.6, c)),
    low: (cr, c, soft) => cell(cr, c, soft, () => fill(cr, rect(-8, -3, 3.4, 6), 1.4, c)),
    high: (cr, c, soft) => cell(cr, c, soft, () => [-7.4, -2.9, 1.6].forEach(x => area(cr, `M${x} -2.6 L${x + 4.2} 0 L${x} 2.6 Z`, c))),
    // Two switches, one off and one on: a hole shows where the knob of the lower one is.
    switches: (cr, c) => {
        stroke(cr, rect(-6.6, -6.8, 13.2, 6.6), 3.3, 1.2, c);
        fill(cr, rect(-4.8, -5.1, 5, 3.2), 1.6, c);
        cr.setFillRule(Cairo.FillRule.EVEN_ODD);
        ink(cr, c);
        round(cr, rect(-6.6, 0.7, 13.2, 5.8), 2.9);
        round(cr, rect(-0.1, 2, 5.4, 3.2), 1.6);
        cr.fill();
    },
};

const AIR = 18;
/** A symbol around `x`, `y`, `k` times its size. */
export const sign = (parent, name, x, y, c, soft = c, k = 1) => canvas(parent, rect(x - AIR * k, y - AIR * k, 2 * AIR * k, 2 * AIR * k), cr => {
    cr.scale(k, k);
    cr.translate(AIR, AIR);
    SIGNS[name](cr, c, soft);
});

/** The waves in the menu bar. The outer ones are dim when the signal is weak. */
export const waves = (parent, x, y, lit, c, k = 0.83) => canvas(parent, rect(x - 10, y - 10, 20, 20), cr => {
    cr.translate(10, 10);
    cr.scale(k, k);
    WIFI.split(/(?<=Z) /).reverse().forEach((part, i) => area(cr, part, i < lit ? c : fadeTo(c, 0.35)));
});

/** As full as it is; the rest is dim. */
export const battery = (parent, x, y, level, charging, full, c) => canvas(parent, rect(x - 16, y - 10, 32, 20), cr => {
    cr.translate(16, 10);
    const r = rect(-11.5, -6, 23, 12);
    for (const [from, to, col] of [[0, level, full], [level, 1, fadeTo(c, 0.4)]]) {
        cr.save();
        cr.rectangle(r.x + r.w * from, r.y, r.w * (to - from), r.h);
        cr.clip();
        cr.setFillRule(Cairo.FillRule.EVEN_ODD);
        ink(cr, col);
        round(cr, r, 3.9);
        if (charging)
            trace(cr, AROUND_BOLT);
        cr.fill();
        cr.restore();
    }
    if (charging)
        area(cr, BOLT, c);
    fill(cr, rect(12.4, -1.9, 1.5, 3.8), 0.75, fadeTo(c, 0.4));
});

function gradient(cr, y0, y1, a, b) {
    const g = new Cairo.LinearGradient(0, y0, 0, y1);
    g.addColorStopRGBA(0, ...a.slice(0, 3).map(v => v / 255), a[3]);
    g.addColorStopRGBA(1, ...b.slice(0, 3).map(v => v / 255), b[3]);
    cr.setSource(g);
}
const POINTER = 'M1.2 1.2 L1.2 15.6 L4.6 12.5 L7 18.3 L9.4 17.3 L7 11.6 L11.6 11.4 Z';
const CAN = 'M19 24 L81 24 L74 85 Q73.5 90 68 90 L32 90 Q26.5 90 26 85 Z';
// Icons of our own, for the things every Dock has, on a canvas of 100.
const ICONS = {
    apps: cr => {
        cr.newPath();
        for (let i = 0; i <= 200; i++) {
            const [c, s] = [Math.cos(i / 100 * Math.PI), Math.sin(i / 100 * Math.PI)];
            cr.lineTo(50 + 40 * Math.sign(c) * Math.abs(c) ** 0.4, 50 + 40 * Math.sign(s) * Math.abs(s) ** 0.4);
        }
        gradient(cr, 10, 90, hex(0xfafafc), hex(0xd4d6dc));
        cr.fill();
        [0xff5f57, 0xff9f0a, 0xffd60a, 0x30d158, 0x40c8e0, 0x0a84ff, 0x5e5ce6, 0xbf5af2, 0xff375f].forEach((n, i) => {
            const r = rect(22.6 + i % 3 * 19.7, 22.6 + Math.floor(i / 3) * 19.7, 15.5, 15.5);
            round(cr, r, 4.2);
            gradient(cr, r.y, r.y + r.h, mix(hex(n), WHITE, 0.25), hex(n));
            cr.fill();
        });
    },
    downloads: cr => {
        fill(cr, rect(10, 18, 36, 24), 7, hex(0x3aa0e8));
        round(cr, rect(10, 26, 80, 58), 9);
        gradient(cr, 26, 84, hex(0x7fd0ff), hex(0x46aef0));
        cr.fill();
        line(cr, 'M50 40 L50 66 M39 56 L50 67 L61 56', 5, hex(0x1c75b8));
    },
    trash: (cr, full) => {
        const edge = hex(0xf4f6f8);
        if (full) {
            area(cr, 'M30 26 L42 10 L52 18 L64 9 L72 26 Z', fadeTo(WHITE, 0.95));
            line(cr, 'M42 10 L47 24 M64 9 L58 24', 1.2, hex(0xb8bec6));
        }
        area(cr, CAN, hex(0xdfe5ea, 0.62));
        for (let i = 0; i < 5; i++)
            line(cr, `M${29 + i * 10.5} 30 L${33.5 + i * 8.25} 84`, 1.6, fadeTo(WHITE, 0.75));
        line(cr, CAN, 1.6, fadeTo(edge, 0.9));
        fill(cr, rect(15, 20, 70, 7), 3.5, edge);
    },
};
/** The pointer. */
export const arrow = (parent, r) => canvas(parent, r, cr => {
    cr.scale(r.w / 14, r.h / 20);
    line(cr, POINTER, 2.2, WHITE);
    area(cr, POINTER, [0, 0, 0, 1]);
});
export const ownIcon = (parent, name, r, full = false) => canvas(parent, r, cr => {
    cr.scale(r.w / 100, r.h / 100);
    ICONS[name](cr, full);
});
