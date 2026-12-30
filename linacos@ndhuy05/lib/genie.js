// The way of a window into its icon: its foot is there first, and pulls the rest through a neck.
const hold = v => Math.min(Math.max(v, 0), 1);
const soft = v => v * v * (3 - 2 * v);
const mix = (a, b, t) => a * (1 - t) + b * t;
const part = (t, from, to) => soft(hold((t - from) / (to - from)));

/**
 * How far it is at `t`, from 0 to 1: where its top and its foot are, how narrow the neck is, and
 * how much of the whole has gone.
 */
export function way(t, win, icon) {
    const head = part(t, 0.35, 1), top = mix(win.y, icon.y, head);
    return [top, Math.max(mix(win.y + win.h, icon.y + icon.h, part(t, 0, 0.6)), top), part(t, 0, 0.4), head];
}

/** Draws each point from where it is in the window that has not left. All in pixels of a picture of `size`. */
export const SHADER = `
uniform vec2 size;
uniform vec4 win, icon, way;
vec4 pour(vec2 p) {
    float down = (p.y - way.x) / max(way.y - way.x, 0.001);
    float deep = max(smoothstep(win.y, max(icon.y, win.y + 1.0), p.y) * way.z, way.w);
    float along = (p.x - mix(win.x, icon.x, deep)) / mix(win.z, icon.z, deep);
    vec2 q = (win.xy + vec2(along, down) * win.zw) / size;
    return q == clamp(q, 0.0, 1.0) ? texture2D(cogl_sampler0, q) : vec4(0.0);
}`;
