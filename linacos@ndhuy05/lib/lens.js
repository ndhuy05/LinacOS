// The magnification of the Dock. `d` is how far an icon rests from the pointer, `reach` how far the
// swelling goes.

const GROW = 0.7;

export const factor = (d, reach) => 1 + GROW * (0.5 + 0.5 * Math.cos(Math.PI * Math.min(Math.max(d, -reach), reach) / reach));

/** Where something that rests at `d` is shown. This is the integral of `factor`, so nothing overlaps. */
export function place(d, reach) {
    const u = Math.min(Math.max(d, -reach), reach);
    return d + GROW * (u / 2 + reach / (2 * Math.PI) * Math.sin(Math.PI * u / reach));
}
