// Panes of liquid glass. They bend and blur what is behind them, live.
import Clutter from 'gi://Clutter';
import Cogl from 'gi://Cogl';
import GLib from 'gi://GLib';
import GObject from 'gi://GObject';
import Graphene from 'gi://Graphene';
import Meta from 'gi://Meta';
import Shell from 'gi://Shell';

import {coglContext, createTarget, localToStage, RedrawCounter, RelaySet, SAMPLE_MARGIN, StageCopier, trackViewPaints, untrackViewPaints} from '../engine/backdrop.js';
import {env} from './env.js';
import {corner, look, SHADES} from './look.js';
import {GLASS, HALF, SHADE, SIDE} from './shader.js';

const COPY_REFRESH_MS = 260;
const alive = new Set();
let base = null, frame = 0, unwatch = null;

export function startGlass() {
    trackViewPaints();
    // Before the picture is painted, so that it is already right in this one.
    frame = global.stage.connect('before-update', () => alive.forEach(g => g.mapped && g.follow()));
    unwatch = env.watch(() => alive.forEach(g => g.queue_redraw()));
}

export function stopGlass() {
    untrackViewPaints();
    global.stage.disconnect(frame);
    unwatch();
    base = null;
}

function pipeline(ctx, {declare, body}, layers) {
    const p = Cogl.Pipeline.new(ctx);
    p.set_blend('RGBA = ADD(SRC_COLOR, DST_COLOR * (1 - SRC_COLOR[A]))');
    for (let i = 0; i < layers; i++) {
        p.set_layer_null_texture(i);
        p.set_layer_wrap_mode(i, Cogl.PipelineWrapMode.CLAMP_TO_EDGE);
        p.set_layer_filters(i, Cogl.PipelineFilter.LINEAR, Cogl.PipelineFilter.LINEAR);
    }
    const s = Cogl.Snippet.new(Cogl.SnippetHook.FRAGMENT, declare, null);
    s.set_replace(body);
    p.add_snippet(s);
    return p;
}

function set(p, numbers) {
    for (const [name, v] of Object.entries(numbers)) {
        const at = p.get_uniform_location(name);
        if (Array.isArray(v))
            p.set_uniform_float(at, v.length, 1, v);
        else
            p.set_uniform_1f(at, v);
    }
}

const around = rects => {
    const [x, y] = [Math.min(...rects.map(r => r.x)), Math.min(...rects.map(r => r.y))];
    return {x, y, w: Math.max(...rects.map(r => r.x + r.w)) - x, h: Math.max(...rects.map(r => r.y + r.h)) - y};
};
const grow = (r, by) => ({x: r.x - by, y: r.y - by, w: r.w + 2 * by, h: r.h + 2 * by});

export const Glass = GObject.registerClass(class LinacGlass extends Clutter.Actor {
    _init(panes = [], shade = null) {
        super._init({name: 'linacos-glass'});
        Shell.util_set_hidden_from_pick(this, true);
        this._relays = new RelaySet(this);
        this._copier = new StageCopier();
        this._redraws = new RedrawCounter();
        this.add_effect(this._redraws);
        this._refresh = 0;
        this._seen = '';
        this._pens = [];
        this.set(panes, shade);
        alive.add(this);
        this.connect('destroy', () => {
            alive.delete(this);
            if (this._refresh)
                GLib.source_remove(this._refresh);
            this._relays.clear();
            this._copier.clear();
        });
    }

    /**
     * `panes` are {make, x, y, w, h, r} in points; `round` in one keeps its corners circles. `shade`
     * names the shadow around all of them.
     */
    set(panes, shade = this._shade) {
        this._panes = panes.filter(p => p.w > 0.5 && p.h > 0.5);
        this._shade = shade;
        this.queue_redraw();
    }

    vfunc_pick(_context) {
    }

    // What the panes look through to, in the units of the stage.
    _behind() {
        const u = env.unit;
        const wide = Math.max(...this._panes.map(p => look(p.make, env.dark, env.solid).blur)) * 2 + 2;
        const r = grow(around(this._panes), wide + 7);
        return [r.x * u, r.y * u, r.w * u, r.h * u];
    }

    _shadow() {
        const s = SHADES[this._shade];
        if (!s || !this._panes.length)
            return null;
        const r = grow(around(this._panes), s.grow);
        return {...s, box: {...r, y: r.y + s.drop}};
    }

    vfunc_get_paint_volume(volume) {
        if (!this._panes.length)
            return volume.set_from_allocation(this);
        const u = env.unit, s = this._shadow();
        let r = grow(around(this._panes), 8);
        if (s)
            r = around([r, grow(s.box, s.blur * 4)]);
        volume.set_origin(new Graphene.Point3D({x: r.x * u, y: r.y * u, z: 0}));
        volume.set_width(r.w * u);
        volume.set_height(r.h * u);
        return true;
    }

    /** Has what is behind the glass drawn again wherever something in it changed. */
    follow() {
        if (!this._panes.length)
            return;
        const [x, y, w, h] = this._behind();
        const changed = this._relays.sync([x - SAMPLE_MARGIN, y - SAMPLE_MARGIN, w + 2 * SAMPLE_MARGIN, h + 2 * SAMPLE_MARGIN]);
        const now = `${localToStage(this, x, y, x + w, y + h)} ${this.get_paint_opacity() > 0} ${this._covers()}`;
        if (changed || now !== this._seen)
            this._relays.redrawArea();
        this._seen = now;
        this._copier.prune(this.peek_stage_views());
    }

    // The solid windows in front of a side list. What they hide is not drawn, so it is missing from the copy.
    _covers() {
        const places = [];
        for (let a = this.get_parent(); a instanceof Meta.WindowActor; a = a.get_next_sibling()) {
            if (a.mapped && a.get_last_child()?.opacity === 255)
                places.push(localToStage(a, 0, 0, a.width, a.height), a.opacity);
        }
        return places;
    }

    vfunc_map() {
        super.vfunc_map();
        this._seen = '';
    }

    vfunc_paint_node(root, context) {
        const fade = this.get_paint_opacity() / 255;
        if (!this._panes.length || !fade)
            return;
        const ctx = coglContext();
        base ??= {glass: pipeline(ctx, GLASS, 2), side: pipeline(ctx, SIDE, 2), shade: pipeline(ctx, SHADE, 1), half: pipeline(ctx, HALF, 1)};
        const [x, y, w, h] = this._behind();
        const {copy, missed, spared} = this._copier.take(this, root, context, localToStage(this, x, y, x + w, y + h), false, this._redraws.count);
        // Something no relay follows may have changed in a frame that kept the old copy.
        if (missed || spared)
            this._again();
        if (!copy?.rect)
            return;
        if (!this._shrink(ctx, root, copy))
            return;
        const k = copy.width / (copy.rect[2] - copy.rect[0]);
        const unit = env.unit * k, size = [copy.width, copy.height];
        // From points here to pixels of the copy.
        const pixels = r => {
            const [l, t, e, b] = localToStage(this, r.x * env.unit, r.y * env.unit, (r.x + r.w) * env.unit, (r.y + r.h) * env.unit);
            return [(l - copy.rect[0]) * k, (t - copy.rect[1]) * k, (e - l) * k, (b - t) * k];
        };
        let n = 0;
        const draw = (kind, area, numbers) => {
            const pen = (this._pens[n] ??= {});
            n++;
            if (pen.from !== base[kind])
                Object.assign(pen, {from: base[kind], p: base[kind].copy()});
            if (kind !== 'shade') {
                // The two copies whose pixels are about as large as the gaps in the blur.
                const level = Math.min(Math.max(Math.log2(Math.max(numbers.blur, 0.01)) - 0.5, 0), 6), low = Math.min(Math.floor(level), 5);
                const all = [copy.texture, ...copy.small.map(s => s.texture)];
                [all[low], all[low + 1]].forEach((t, i) => pen.p.set_layer_texture(i, t));
                numbers.between = level - low;
            }
            set(pen.p, {area: pixels(area), size, unit, fade, ...numbers});
            const node = Clutter.PipelineNode.new(pen.p);
            root.add_child(node);
            const u = env.unit;
            node.add_texture_rectangle(new Clutter.ActorBox({x1: area.x * u, y1: area.y * u, x2: (area.x + area.w) * u, y2: (area.y + area.h) * u}), 0, 0, 1, 1);
        };
        const s = this._shadow();
        if (s)
            draw('shade', grow(s.box, s.blur * 4), {box: pixels(s.box), blur: s.blur * unit, light: [s.black, 0]});
        for (const p of this._panes) {
            const l = look(p.make, env.dark, env.solid);
            const [radius, power] = p.round ? [p.r, 2] : corner(p.r, p.w, p.h);
            draw(p.make === 'side' ? 'side' : 'glass', grow(p, 1.5 + l.tail), {
                box: pixels(p), radius: radius * unit, power, light: l.light, own: l.own, dark: l.dark, most: l.most,
                shine: l.shine, glow: l.glow, colour: l.colour, blur: l.blur * unit, tail: l.tail * unit,
            });
        }
    }

    // The copy at a half down to a 64th of its size, for the wider blurs. False if there is no room for them.
    _shrink(ctx, root, copy) {
        if (copy.shrunk === copy.serial)
            return true;
        let [w, h, from] = [copy.width, copy.height, copy.texture];
        if (!copy.small) {
            const small = [];
            while (small.length < 6) {
                [w, h] = [Math.max(w >> 1, 1), Math.max(h >> 1, 1)];
                const target = createTarget(w, h, copy.format);
                if (!target)
                    return false;
                small.push({...target, w, h, pen: null});
            }
            copy.small = small;
        }
        for (const s of copy.small) {
            if (s.pen === null) {
                s.pen = base.half.copy();
                s.pen.set_blend('RGBA = ADD(SRC_COLOR, 0)');
            }
            s.pen.set_layer_texture(0, from);
            s.framebuffer.orthographic(0, 0, s.w, s.h, -1, 1);
            const layer = Clutter.LayerNode.new_to_framebuffer(s.framebuffer, s.pen);
            root.add_child(layer);
            const node = Clutter.PipelineNode.new(s.pen);
            layer.add_child(node);
            node.add_texture_rectangle(new Clutter.ActorBox({x1: 0, y1: 0, x2: s.w, y2: s.h}), 0, 0, 1, 1);
            from = s.texture;
        }
        copy.shrunk = copy.serial;
        return true;
    }

    _again() {
        this._refresh ||= GLib.timeout_add(GLib.PRIORITY_DEFAULT, COPY_REFRESH_MS, () => {
            this._refresh = 0;
            this._relays.redrawArea();
            return GLib.SOURCE_REMOVE;
        });
    }
});

/**
 * Glass that lies in `parent` below everything, and is always as large as `shape` beside it. It goes to
 * its place after `shape` did: while things are laid out again, `shape` would tell it 0, 0.
 */
export function glassUnder(shape, parent, make, r) {
    const glass = new Glass([], make);
    // Its size must not stretch `parent`, but something without a size is not drawn.
    glass.set_size(1, 1);
    parent.insert_child_at_index(glass, 0);
    let there = true;
    const draw = (x, y) => glass.set([{make, x: x / env.unit, y: y / env.unit, w: shape.width / env.unit, h: shape.height / env.unit, r}]);
    const go = () => {
        if (there) {
            // Asking for the box has `shape` laid out first. One that opens where it was before
            // says nothing about its place.
            const box = shape.get_allocation_box();
            glass.set_position(box.x1, box.y1);
            glass.set_size(box.get_width(), box.get_height());
            draw(0, 0);
        }
        return GLib.SOURCE_REMOVE;
    };
    const soon = () => global.compositor.get_laters().add(Meta.LaterType.BEFORE_REDRAW, go);
    shape.connectObject('notify::allocation', () => {
        // The glass itself can move only in the next frame.
        const {x1, y1} = shape.get_allocation_box();
        draw(x1 - glass.x, y1 - glass.y);
        soon();
    }, glass);
    glass.connect('destroy', () => (there = false));
    draw(0, 0);
    soon();
    return glass;
}
