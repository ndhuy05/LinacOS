// gjs -m tests/test.js
import System from 'system';
import {evaluate} from '../linacos@ndhuy05/lib/calc.js';
import {score, best} from '../linacos@ndhuy05/lib/search.js';
import {arrange, columns, fan, fit, month, placeAt, strip} from '../linacos@ndhuy05/lib/layout.js';
import {way} from '../linacos@ndhuy05/lib/genie.js';
import {factor, place} from '../linacos@ndhuy05/lib/lens.js';
import {look, corner} from '../linacos@ndhuy05/lib/look.js';
import {tile} from '../linacos@ndhuy05/lib/tile.js';
import {Turns} from '../linacos@ndhuy05/lib/turns.js';
import {Spring} from '../linacos@ndhuy05/lib/spring.js';
import {parse} from '../linacos@ndhuy05/lib/path.js';
import {buses, level} from '../linacos@ndhuy05/lib/light.js';

let failed = 0, passed = 0;
const same = (got, want, what) => {
    const [g, w] = [JSON.stringify(got), JSON.stringify(want)];
    if (g === w)
        passed++;
    else {
        failed++;
        print(`FAIL ${what}: got ${g}, want ${w}`);
    }
};
const near = (got, want, by, what) => same(Math.abs(got - want) <= by, true, `${what} (${got} near ${want})`);

for (const [q, a] of [['2+2*3', '8'], ['(2+2)*3', '12'], ['2^3^2', '512'], ['-2^2', '-4'], ['10/4', '2.5'], ['0.1+0.2', '0.3'], ['200*15%', '30'], ['7 × 6 =', '42'], ['3/3000000000', '1e-9'], ['1234567*1234567', '1524155677489'], ['1000000000000+1', '1000000000001'], ['4.35*100', '435'], ['(0.1+0.2)*20000000000000000', '6000000000000000']])
    same(evaluate(q), a, q);
for (const q of ['', '42', '-5', 'c++', '1/0', '(1+2', '2+', 'win-r', '1.2.3+1', '('.repeat(5000), `1+${'-'.repeat(5000)}1`])
    same(evaluate(q), null, q.slice(0, 20));

const names = ['Text Editor', 'Text Editor Plus', 'My Text', 'Visual Studio Code', 'Photos', 'Video Editor'];
const top = q => best(q, names, n => n, 9).map(b => b[1]);
same(top('text').slice(0, 2), ['Text Editor', 'Text Editor Plus'], 'starts with it');
for (const q of ['vsc', 'studio', 'vis cod'])
    same(top(q)[0], 'Visual Studio Code', q);
same([top('zzz').length, top(' ').length, top('photos')[0]], [0, 0, 'Photos'], 'nothing and all');
same(best('term', ['Character Map', 'Terminal'], n => n, 9).length, 1, 'loose fits give way');
for (const [typed, name] of [['dơnloads', 'Downloads'], ['rétart', 'Restart'], ['tai lieu', 'Tài liệu'], ['tài', 'Tài liệu'], ['đia', 'Dia']])
    same(score(typed, name) !== null, true, typed);
same(score('ệ', 'Tai lia'), null, 'other letters');

same([1920, 720, 60, -5].map(w => columns(w, 114.75, 7)), [7, 6, 1, 1], 'columns');
// Files and Apps end at 40 and 80, two pins at 120 and 160, the line, Downloads and the trash after them.
const ends = [40, 80, 120, 160, 180, 220, 260];
same([0, 100, 130, 200, 259, 300].map(x => placeAt(x, ends, 2, 2)), [2, 2, 3, 4, 4, 4], 'where a dragged icon goes');
same([[11, 1536], [11, 300], [40, 1536], [400, 1536]].map(([n, w]) => {
    const size = fit(42, n, w, 3.7, 7.5);
    return [size, n * (size + 3.7) + size / 2 + 15 <= w || size === 16];
}), [[42, true], [19, true], [33, true], [16, true]], 'the Dock fits its screen');
const area = {x: 100, y: 50, w: 1700, h: 900};
for (let n = 1; n < 14; n++) {
    const sizes = Array.from({length: n}, (_, i) => [400 + 300 * (i % 4), 300 + 200 * (i % 3)]);
    const out = arrange(sizes, area, 13, 38);
    const inside = out.every(a => a.x >= 99.5 && a.x + a.w <= 1800.5 && a.y >= 49.5 && a.y + a.h <= 950.5);
    const apart = out.every((a, i) => out.slice(i + 1).every(b => a.x + a.w + 12.9 <= b.x || a.y + a.h + 37.9 <= b.y));
    const shaped = out.every((a, i) => Math.abs(a.w / a.h - sizes[i][0] / sizes[i][1]) < 0.01);
    same([out.length, inside, apart, shaped], [n, true, true, true], `${n} windows`);
}
same(arrange([[200, 100]], area, 13, 38)[0].w, 200, 'never enlarged');
same(arrange([], area, 13, 38), [], 'no windows');
same([month(2026, 12), month(2024, 2), month(2100, 2)[1], month(2027, 1)], [[2, 31], [4, 29], 28, [5, 31]], 'months');

const [win, dot] = [{x: 40, y: 30, w: 800, h: 500}, {x: 700, y: 900, w: 42, h: 42}];
same([way(0, win, dot), way(1, win, dot)], [[30, 530, 0, 0], [900, 942, 1, 1]], 'a window before and in its icon');
for (const icon of [dot, {...dot, y: 200}, {...dot, y: 10}]) {
    for (let t = 0; t <= 1; t += 0.05) {
        const [top, foot, neck, gone] = way(t, win, icon);
        same(top <= foot && neck >= gone, true, `not folded at ${t.toFixed(2)} on its way to ${icon.y}`);
    }
}
const shaken = (wide, ms) => {
    const turns = new Turns();
    return Array.from({length: 60}, (_, i) => turns.add(Math.abs(i % 10 - 5) * wide / 5, i * ms / 5)).some(Boolean);
};
same([shaken(200, 80), shaken(20, 80), shaken(200, 400)], [true, false, false], 'only wide and quick turns are a shake');
same(new Turns().add(500, 0), false, 'one place is none');
near(factor(0, 144), 1.7, 1e-9, 'largest under the pointer');
near(factor(144, 144), 1, 1e-9, 'ends at its reach');
near(factor(900, 144), 1, 1e-9, 'and beyond');
near(place(0, 144), 0, 1e-9, 'stays under the pointer');
near(place(200, 144) - 200, place(900, 144) - 900, 1e-9, 'the rest moves as one');
for (let d = -200; d < 200; d += 10)
    near((place(d + 0.01, 144) - place(d, 144)) / 0.01, factor(d, 144), 0.01, `no gaps at ${d}`);

near(look('dock', false, 0.5).light[0], 0.73, 1e-9, 'dock light');
near(look('dock', true, 0).light[0], 0.94, 1e-9, 'dock at its clearest');
near(look('menu', false, 1).own[0], 0.90, 1e-9, 'menu almost solid');
near(look('tile', false, 0).blur, 0.4, 1e-9, 'clear tiles hardly blur');
near(look('side', false, 0).blur, look('side', false, 1).blur, 1e-9, 'a side list stays blurred however clear');
near(look('day', false, 0).own[0], 0.47, 1e-9, 'even the clearest light tile is light enough for black writing');
for (const solid of [0, 0.5, 1])
    near(look('day', true, solid).own[0], look('day', false, solid).own[0], 1e-9, 'a light tile stays light until its writing turns too');
for (const make of ['dock', 'switcher', 'tile', 'day', 'menu', 'dialog', 'label', 'note', 'night', 'side']) {
    for (const dark of [false, true]) {
        const l = [0, 0.25, 0.5, 0.75, 1].map(s => look(make, dark, s).light[0]);
        same(l.every((v, i) => !i || v < l[i - 1]), true, `${make} gets more solid`);
    }
}
near(corner(35.3, 520, 300)[1], 2.68, 0.01, 'continuous corner');
near(corner(32, 140, 64)[1], 2, 0.001, 'a capsule is round');

const px = (n, f) => {
    const out = new Uint8Array(n * n * 4);
    for (let y = 0; y < n; y++) {
        for (let x = 0; x < n; x++)
            out.set(f((x + 0.5) / n, (y + 0.5) / n), (y * n + x) * 4);
    }
    return out;
};
const at = (p, n, x, y) => [...p.slice((Math.floor(y * n) * n + Math.floor(x * n)) * 4, (Math.floor(y * n) * n + Math.floor(x * n)) * 4 + 4)];
const red = [255, 0, 0, 255], none = [0, 0, 0, 0];
const wall = strip([[1920, 1080], [360, 616], [100, 60]], 1000);
same(wall.map(c => [c.x, c.w, c.pic.w, c.pic.h].map(Math.round)), [[0, 252, 232, 131], [252, 140, 77, 132], [392, 140, 100, 60]], 'small pictures: a wide, a high and a tiny window');
const crowd = strip(Array(12).fill([1920, 1080]), 1000);
same([Math.round(crowd[11].x + crowd[11].w), crowd.every(c => c.pic.w > 0 && c.pic.x >= c.x && c.pic.x + c.pic.w <= c.x + c.w)], [1000, true], 'many small pictures stay on the screen');
const few = fan(3, 700, 52), much = fan(40, 300, 52);
same([few[0], few[2].x > 2 * few[1].x, few[2].y], [{x: 0, y: 0}, true, -104], 'a fan bends more the higher it goes');
same([much.length, fan(40, 9999, 52).length], [5, 10], 'a fan ends below the bar, and holds ten at most');
const disc = tile(px(64, (x, y) => Math.hypot(x - .5, y - .5) < .5 ? red : none), 64, 100);
same([at(disc, 100, .5, .5), at(disc, 100, .5, .12), at(disc, 100, .18, .18)], [red, red, none], 'a disc is as large as a tile, with nothing behind it');
same(disc.every((v, i) => i % 4 === 3 || !disc[i - i % 4 + 3] || v === red[i % 4]), true, 'its soft edge has no other colour');
const card = tile(px(64, () => red), 64, 100);
same([at(card, 100, .5, .12), at(card, 100, .11, .11)[3]], [red, 0], 'a square only loses its corners');
const small = tile(px(64, (x, y) => Math.max(Math.abs(x - .5), Math.abs(y - .5)) < .4 ? red : none), 64, 100);
same(at(small, 100, .5, .13), red, 'a square with air around it fills the tile too');
same(tile(px(64, () => none), 64, 100).length, 40000, 'an empty picture');

for (const [w, z] of [[18, .86], [26, 1], [17, 1]]) {
    const s = new Spring(0, w, z);
    s.to(1);
    let most = 0, ms = 0;
    while (s.step(1 / 60) && ms < 3000) {
        most = Math.max(most, s.x);
        ms += 1000 / 60;
    }
    same([s.x, ms < 1500, most < 1.05], [1, true, true], `spring ${w} ${z}`);
}
same(parse('M1 -2 L3.5 4 C1 2 3 4 5 6 Q1 1 2 2 Z').map(s => s.length), [3, 3, 7, 5, 1], 'path');
const found = `Invalid display
   I2C bus:          /dev/i2c-12
   DRM connector:    card1-eDP-1
   drm_connector_id: 507
   Monitor:          AUO::

Display 1
   I2C bus:          /dev/i2c-17
   DRM connector:    card2-HDMI-A-5
   drm_connector_id: 0
   Monitor:          GSM:LG ULTRAGEAR:1

Display 2
   I2C bus:          /dev/i2c-4
   DRM connector:    card1-DP-2
`;
same([...buses(found)], [['HDMI-5', '17'], ['DP-2', '4']], 'screens that can be dimmed');
same([...buses('')], [], 'no such screen');
same([level('VCP 10 C 70 100\n'), level('VCP 10 ERR\n'), level('')], [[70, 100], null, null], 'how bright one is');
print(`${passed} passed, ${failed} failed`);
System.exit(failed ? 1 : 0);
