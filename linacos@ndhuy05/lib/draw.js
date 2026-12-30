// Small pieces the parts are made of. All places and sizes are in points, colours [r, g, b, alpha].
import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import Pango from 'gi://Pango';
import St from 'gi://St';

import {env} from './env.js';
import {spring} from './motion.js';

export const REGULAR = 440, MEDIUM = 520, SEMI = 600, BOLD = 700;
// Whatever belongs to the bar opens this far below the top of the screen and from its sides.
export const TOP = 38, SIDE = 8;
export const WHITE = [255, 255, 255, 1], BLACK = [0, 0, 0, 1];
export const EASE = Clutter.AnimationMode.EASE_OUT_QUINT;
// For what goes away: with `EASE` most of it is gone after two pictures, and nobody sees it go.
export const LEAVE = Clutter.AnimationMode.EASE_IN_OUT_QUAD;
// By its file, as other sets of icons have a grid or a foot by this name.
export const LOGO = Gio.FileIcon.new(Gio.File.new_for_path('/usr/share/icons/Yaru/scalable/places/start-here-symbolic.svg'));

export const rect = (x, y, w, h) => ({x, y, w, h});
export const hex = (n, a = 1) => [n >> 16 & 255, n >> 8 & 255, n & 255, a];
export const css = ([r, g, b, a]) => `rgba(${Math.round(r)}, ${Math.round(g)}, ${Math.round(b)}, ${a})`;
export const fadeTo = ([r, g, b, a], by) => [r, g, b, a * by];
export const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);

/** The colours of writing on a kind of glass. */
export function inks(kind = 'menu') {
    const dark = kind === 'night' || kind === 'tile' || env.dark;
    const of = a => dark ? [255, 255, 255, a] : [0, 0, 0, a];
    if (kind === 'tile')
        return {text: WHITE, dim: of(0.8), faint: of(0.45), hover: of(0.13), line: of(0.12), accent: hex(0x007aff), dark};
    return {text: of(kind === 'night' ? 1 : 0.9), dim: of(0.72), faint: of(0.45), hover: of(0.10), line: of(0.12), accent: hex(dark ? 0x0a84ff : 0x007aff), dark};
}

export function put(actor, r, parent = null) {
    const u = env.unit;
    actor.set_position(r.x * u, r.y * u);
    actor.set_size(r.w * u, r.h * u);
    parent?.add_child(actor);
    return actor;
}

// Letters that start between two pixels are blurred.
export const whole = r => ({...r, x: Math.round(r.x * env.unit) / env.unit, y: Math.round(r.y * env.unit) / env.unit});

/** A place for other pieces. */
export const box = (parent, r, more = {}) => put(new St.Widget(more), whole(r), parent);

export const fill = (parent, r, radius, color) => put(new St.Widget({style: `background-color: ${css(color)}; border-radius: ${radius}px;`}), r, parent);

const ALIGN = {left: Clutter.ActorAlign.START, center: Clutter.ActorAlign.CENTER, right: Clutter.ActorAlign.END};

/** One line of writing, centred in the height of `r`. With `wrap` it is as many lines as fit. */
export function text(parent, words, r, size, weight, color, align = 'left', wrap = false) {
    // The large letters of Inter are made to stand closer together.
    const close = size > 20 ? `letter-spacing: ${-0.03 * size}px;` : '';
    const t = new St.Label({text: words, style: `font-size: ${size}px; font-weight: ${weight}; color: ${css(color)};${close}`});
    const c = t.clutter_text;
    c.x_align = wrap ? Clutter.ActorAlign.FILL : ALIGN[align];
    c.y_align = wrap ? Clutter.ActorAlign.START : Clutter.ActorAlign.CENTER;
    c.line_alignment = align === 'center' ? Pango.Alignment.CENTER : Pango.Alignment.LEFT;
    c.ellipsize = Pango.EllipsizeMode.END;
    c.line_wrap = wrap;
    c.line_wrap_mode = Pango.WrapMode.WORD_CHAR;
    return put(t, whole(r), parent);
}

/** How wide and high writing gets. */
export function measure(words, size, weight, width = -1) {
    const t = new St.Label({text: words, style_class: 'linacos', style: `font-size: ${size}px; font-weight: ${weight};`});
    t.clutter_text.line_wrap = width > 0;
    global.stage.add_child(t);
    const u = env.unit;
    const out = [t.get_preferred_width(-1)[1] / u, t.get_preferred_height(width > 0 ? width * u : -1)[1] / u];
    t.destroy();
    return out;
}

/** Something to press. It lights up in `hover` under the pointer and with the keyboard. */
export function press(parent, r, radius, name, act, hover = null) {
    const b = new St.Button({accessible_name: name, can_focus: true, track_hover: true, button_mask: St.ButtonMask.ONE});
    const show = () => {
        const lit = hover && (b.hover || b.has_key_focus());
        const back = b.pressed ? env.dark ? [255, 255, 255, 0.28] : [0, 0, 0, 0.25] : lit ? hover : null;
        b.style = `border-radius: ${radius}px;${back ? `background-color: ${css(back)};` : ''}`;
    };
    for (const s of ['notify::hover', 'notify::pressed', 'key-focus-in', 'key-focus-out'])
        b.connect(s, show);
    show();
    b.connect('clicked', () => act());
    // Round ones swell under the finger. A row of a list does not.
    if (r.w === r.h && r.w <= 60)
        spring(b, 1.12);
    return put(b, r, parent);
}

export function icon(parent, what, r, color = null) {
    const i = new St.Icon({icon_size: Math.round(r.w), style: color ? `color: ${css(color)};` : null, ...typeof what === 'string' ? {icon_name: what} : {gicon: what}});
    return put(i, r, parent);
}

/** A picture drawn with Cairo; `draw` works in points from the top left of `r`. */
export function canvas(parent, r, draw) {
    const a = new St.DrawingArea();
    a.connect('repaint', () => {
        const cr = a.get_context();
        const [w, h] = a.get_surface_size();
        cr.scale(w / r.w, h / r.h);
        draw(cr);
        cr.$dispose();
    });
    return put(a, r, parent);
}
