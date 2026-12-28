// The glass itself. Everything is in pixels of the picture that was copied from behind it. `area` is
// what gets painted, `box` the glass (left, top, width, height), `unit` how many pixels a point has.

const NUMBERS = `
uniform vec4 area;
uniform vec4 box;
uniform vec2 size;
uniform float radius;
uniform float power;
uniform vec2 light;
uniform vec2 own;
uniform vec2 dark;
uniform float most;
uniform float shine;
uniform float glow;
uniform float colour;
uniform float blur;
uniform float between;
uniform float tail;
uniform float unit;
uniform float fade;
`;

const declare = points => `${NUMBERS}
// How far outside a point is. With a power above 2 the corners start to bend earlier than a circle.
float edge(vec2 p) {
    vec2 q = abs(p - box.xy - box.zw / 2.0) - box.zw / 2.0 + radius;
    vec2 m = pow(max(q, 0.0001), vec2(power));
    float d = min(max(q.x, q.y), 0.0) + pow(m.x + m.y, 1.0 / power) - radius;
    // A tip that points down from the middle of the lower edge.
    float x = tail > 0.0 ? (p.x - box.x - box.z / 2.0) / tail : 9.0;
    if (abs(x) < 1.6 && p.y > box.y + box.w / 2.0) {
        float slope = 1.5708 / 1.6 * sin(3.14159 * x / 1.6);
        float low = box.y + box.w + tail * (0.5 + 0.5 * cos(3.14159 * x / 1.6));
        d = min(d, (p.y - low) / sqrt(1.0 + slope * slope));
    }
    return d;
}
// Which way is out.
vec2 facing(vec2 p) {
    vec2 slope = vec2(edge(p + vec2(0.5, 0.0)) - edge(p - vec2(0.5, 0.0)), edge(p + vec2(0.0, 0.5)) - edge(p - vec2(0.0, 0.5)));
    return slope / max(length(slope), 0.001);
}
// A spiral of points is a soft blur already; the smaller pictures fill the gaps between them.
vec3 soft(vec2 at, float wide) {
    vec3 c = vec3(0.0);
    float all = 0.0;
    for (int i = 0; i < ${points}; i++) {
        float r = sqrt((float(i) + 0.5) / ${points}.0) * 2.0;
        float w = exp(-r * r / 2.0);
        float turn = float(i) * 2.399963;
        vec2 uv = (at + vec2(cos(turn), sin(turn)) * r * wide) / size;
        c += w * mix(texture2D(cogl_sampler0, uv).rgb, texture2D(cogl_sampler1, uv).rgb, between);
        all += w;
    }
    return c / all;
}
`;

export const GLASS = {
    declare: declare(24),
    body: `
    vec2 p = area.xy + cogl_tex_coord_in[0].st * area.zw;
    float d = -edge(p);
    vec2 out_ = facing(p);
    // The rim is round like a quarter of a circle, so it bends hardest at its very edge.
    float bezel = min(14.0 * unit, min(box.z, box.w) / 2.0);
    float t = clamp(1.0 - d / bezel, 0.0, 1.0);
    vec3 c = soft(p - out_ * 78.0 * unit * (1.0 - sqrt(1.0 - t * t)), blur);
    float down = clamp((p.y - box.y) / box.w, 0.0, 1.0);
    float grey = dot(c, vec3(0.299, 0.587, 0.114));
    c = mix(light.x, light.y, down) * (grey + colour * (c - grey)) + mix(own.x, own.y, down);
    // Never brighter than this, or white words are lost over a white window.
    grey = dot(c, vec3(0.299, 0.587, 0.114));
    float knee = 0.7 * most;
    if (grey > knee)
        c *= (knee + (most - knee) * (1.0 - exp((knee - grey) / (most - knee)))) / grey;
    // Light catches where the edge faces up or down: a soft glow, and a line one point wide.
    float up = out_.y * out_.y;
    c += up * (glow * exp(-max(d, 0.0) / (2.0 * unit)) + shine * clamp(d + 0.5, 0.0, 1.0) * clamp(unit - d + 0.5, 0.0, 1.0));
    c = clamp(c, 0.0, 1.0);
    // A thin dark line around it.
    float line_ = clamp(0.5 - d, 0.0, 1.0) * clamp(d + 0.5 * unit + 0.5, 0.0, 1.0);
    float side = 1.0 - abs(out_.y);
    float inside = clamp(d + 0.5, 0.0, 1.0);
    float black = (1.0 - inside) * line_ * clamp(dark.x + dark.y * side * sqrt(side), 0.0, 1.0);
    cogl_color_out = vec4(c * inside, inside + black) * fade;
`,
};

/** Frost behind a side list: no rim, and so wide a blur that half the points do. It lies in every window. */
export const SIDE = {
    declare: declare(12),
    body: `
    vec2 p = area.xy + cogl_tex_coord_in[0].st * area.zw;
    float inside = clamp(0.5 - edge(p), 0.0, 1.0);
    vec3 c = soft(p, blur);
    float grey = dot(c, vec3(0.299, 0.587, 0.114));
    c = clamp(light.x * (grey + colour * (c - grey)) + own.x, 0.0, 1.0);
    cogl_color_out = vec4(c * inside, inside) * fade;
`,
};

/** The soft shadow of a box. */
export const SHADE = {
    declare: NUMBERS,
    body: `
    vec2 p = area.xy + cogl_tex_coord_in[0].st * area.zw;
    vec2 in_ = 1.0 / (1.0 + exp(1.7 * (box.xy - p) / blur)) - 1.0 / (1.0 + exp(1.7 * (box.xy + box.zw - p) / blur));
    // So few steps of grey over such a distance would show as stripes.
    float grain = fract(52.9829 * fract(dot(p, vec2(0.06711, 0.00584)))) - 0.5;
    float a = light.x * in_.x * in_.y;
    cogl_color_out = vec4(0.0, 0.0, 0.0, clamp(a + grain * step(0.002, a) / 255.0, 0.0, 1.0) * fade);
`,
};

/** Half the size, every pixel the average of four. */
export const HALF = {declare: '', body: 'cogl_color_out = texture2D(cogl_sampler0, cogl_tex_coord_in[0].st);'};
