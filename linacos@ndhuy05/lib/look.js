// How each kind of glass looks. The Dock, the switcher and the tiles are fitted to pictures of
// macOS 27 that show the same place with and without the glass.

const both = (light, own) => ({light: [light, light], own: [own, own]});
const BASE = {blur: 4, colour: 1.25, shine: 0, glow: 0.05, dark: [0, 0], tail: 0, most: 9};
const PANEL = {shine: 0.25, glow: 0.10, dark: [0.1, 0.35]};
const KINDS = {
    dock: d => ({...both(...d ? [0.62, 0.10] : [0.73, 0.156]), shine: d ? 0.30 : 0.55, dark: [0, 0.28]}),
    switcher: d => ({...both(...d ? [0.62, 0.10] : [0.73, 0.156]), blur: 5, shine: 0.25, dark: [0, 0.45]}),
    tile: () => ({...both(0.61, 0.127), shine: 0.42, glow: 0.148, dark: [0, 0.45], most: 0.54}),
    // A tile in light mode. It stays light until its black writing is drawn again.
    day: () => ({...KINDS.menu(false), ...both(0.46, 0.52), shine: 0.42}),
    menu: d => ({...both(...d ? [0.47, 0.07] : [0.56, 0.41]), ...PANEL, blur: 6}),
    label: d => ({...both(...d ? [0.47, 0.07] : [0.56, 0.41]), shine: 0.20, dark: [0.1, 0.2], tail: 6.2}),
    note: d => ({...both(...d ? [0.47, 0.07] : [0.56, 0.41]), ...PANEL, blur: 10}),
    // The style of the app tints it, so this only blurs.
    side: () => ({...both(1, 0), blur: 24, colour: 1.4}),
    // The style of the app tints this one too.
    popup: () => ({...both(1, 0), ...PANEL, blur: 6}),
    night: () => ({light: [0.46, 0.52], own: [0.04, 0.05], ...PANEL, blur: 5}),
};
KINDS.dialog = KINDS.menu;

// Light, own light, share of the blur, colour.
function clearest(make, dark) {
    switch (make) {
    case 'dock': return [0.94, 0.01, 0.1, 1];
    case 'tile': return [0.72, 0.015, 0.1, 1];
    case 'side': return [1.1, 0, 0.6, 1.4];
    case 'popup': return [1, 0, 0.5, 1];
    case 'day': return [0.50, 0.47, 0.5, 1];
    // Any clearer, and writing could not be read over the worst that may be behind it.
    case 'switcher': return dark ? [0.74, 0.03, 0.5, 1] : [0.85, 0.10, 0.5, 1];
    case 'night': return [0.56, 0, 0.5, 1];
    default: return dark ? [0.50, 0.03, 0.5, 1] : [0.61, 0.37, 0.5, 1];
    }
}
function densest(make, dark) {
    switch (make) {
    case 'tile': return [0.08, 0.17, 1, 1.25];
    case 'day': return [0.08, 0.90, 1, 1.25];
    case 'night': return [0.08, 0.10, 1, 1.25];
    case 'dock': case 'switcher': return dark ? [0.08, 0.13, 1, 1.25] : [0.08, 0.70, 1, 1.25];
    default: return dark ? [0.08, 0.13, 1, 1.25] : [0.08, 0.90, 1, 1.25];
    }
}

/** `solid` is the Liquid Glass setting: at 0 glass is as clear as can be, at 1 almost solid. */
export function look(make, dark, solid) {
    const l = {...BASE, ...KINDS[make](dark)};
    const [light, own, blur, colour] = (solid < 0.5 ? clearest : densest)(make, dark);
    const far = Math.min(Math.abs(2 * solid - 1), 1);
    const to = (from, end) => from + (end - from) * far;
    return {
        ...l,
        light: l.light.map(v => to(v, light)),
        own: l.own.map(v => to(v, own)),
        blur: to(l.blur, l.blur * blur),
        colour: to(l.colour, colour),
    };
}

const shade = (blur, black, drop, grow = 0) => ({blur, black, drop, grow});
const DEEP = shade(21, 0.38, 21);
/** The soft shadow around everything in one panel. The Dock has none. */
export const SHADES = {
    tile: shade(48, 0.098, 0, 41), menu: shade(9, 0.22, 4), label: shade(5, 0.12, 2), switcher: shade(20, 0.10, 6),
    note: shade(36, 0.25, 4), dialog: DEEP, night: DEEP,
};
SHADES.popup = SHADES.menu;

/** The radius to draw and the exponent of a corner that bends earlier than a circle, as Apple's do. */
export function corner(r, w, h) {
    const most = Math.min(w, h) / 2;
    const drawn = Math.min(1.285 * r, most);
    return [drawn, -1 / Math.log2(1 - 0.2929 * Math.min(r, most) / drawn)];
}
