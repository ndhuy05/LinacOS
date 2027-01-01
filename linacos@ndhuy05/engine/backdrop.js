// What is behind a glass, copied from the stage while it is painted. Taken from Glass Shell
// (https://github.com/mzslav/glass-shell, MIT, see LICENSE), cut down to GNOME 50 and to what
// LinacOS needs.
import Clutter from 'gi://Clutter';
import Cogl from 'gi://Cogl';
import GLib from 'gi://GLib';
import GObject from 'gi://GObject';
import Graphene from 'gi://Graphene';
import Meta from 'gi://Meta';
import Mtk from 'gi://Mtk';
import Shell from 'gi://Shell';
import System from 'system';

export const coglContext = () => global.stage.context.get_backend().get_cogl_context();

const UnpickableActor = GObject.registerClass(class LinacUnpickableActor extends Clutter.Actor {
    _init(params) {
        super._init(params);
        Shell.util_set_hidden_from_pick(this, true);
    }

    vfunc_pick(_pickContext) {
    }
});

// Setting the same value again would still ask for a redraw, and so for another frame. Clutter keeps places as
// 32-bit numbers, so what it gives back is not what was set unless that was rounded alike.
function setTranslationIfChanged(actor, x, y) {
    [x, y] = [Math.fround(x), Math.fround(y)];
    if (actor.translation_x !== x)
        actor.translation_x = x;
    if (actor.translation_y !== y)
        actor.translation_y = y;
}

function setScaleIfChanged(actor, x, y) {
    if (actor.scale_x !== x || actor.scale_y !== y)
        actor.set_scale(x, y);
}

/**
 * Counts the paints of its actor before which a redraw was queued on the actor or below it. A glass's relays are
 * below it, so the count moves whenever something behind the glass changed, and stays while only what is in front
 * of it did.
 */
export const RedrawCounter = GObject.registerClass(class LinacRedrawCounter extends Clutter.Effect {
    _init() {
        super._init();
        this.count = 0;
    }

    vfunc_paint_node(node, paintContext, flags) {
        if (!paintingView)
            freeSoon();
        if (flags & Clutter.EffectPaintFlags.ACTOR_DIRTY)
            this.count++;
        super.vfunc_paint_node(node, paintContext, flags);
    }
});

// Relays keep a reused backdrop copy correct. Every actor painted before a
// glass gets an invisible clone (a relay) whose paint volume is the glass's
// sample area, so a redraw anywhere in that actor, which Clutter forwards to
// its clones, puts the whole sample area into the same frame's redraw clip,
// and the glass copies its backdrop again.
// Room around the sample rect, so the rect can shift a little at paint time
// (the live geometry hook) and still be inside the redrawn area.
export const SAMPLE_MARGIN = 32;
// The fixed size of the sample area actor and of every relay. The area is
// fitted to the sample rect by translation and scale only: moving or resizing
// an actor through its position or size goes through a relayout, and
// redrawing an actor whose relayout is still pending redraws the whole stage.
const SAMPLE_BASE = 256;
// Room for a server-side shadow around a window that moved this frame, whose
// paint volume is not known yet (see windowReaches()).
const WINDOW_SHADOW_MARGIN = 80;
// A relay is hidden only once its source is this much further away than it
// had to come to be shown, so a source on the edge of a growing or moving
// area does not toggle every frame. Kept small: a source inside the margin
// still costs a copy whenever it redraws.
const RELAY_KEEP_MARGIN = 16;

/**
 * Its paint volume is its own box (the sample area), not the source's: a
 * redraw anywhere in the source then damages exactly the sample area,
 * whatever happens to the source's size in that frame.
 */
const BackdropRelay = GObject.registerClass(class LinacBackdropRelay extends Clutter.Clone {
    _init(params) {
        super._init(params);
        Shell.util_set_hidden_from_pick(this, true);
        this._allocated = false;
    }

    vfunc_allocate(box) {
        super.vfunc_allocate(box);
        this._allocated = true;
    }

    // A clone is relaid out whenever its source is, every frame for a
    // dragged window, and the request climbs to the glass, which then waits
    // for an allocation in every frame. A relay's box never changes, so once
    // it has one the requests stop here.
    vfunc_queue_relayout() {
        if (!this._allocated)
            super.vfunc_queue_relayout();
    }

    vfunc_pick(_pickContext) {
    }

    vfunc_get_paint_volume(volume) {
        return volume.set_from_allocation(this);
    }
});

export class RelaySet {
    _owner;
    _holder;
    // Parent of the relays, covering the sample rect (see SAMPLE_BASE). It
    // draws nothing itself; it is painted (opacity 255) so that its children
    // are visited and Clutter keeps forwarding their sources' redraws.
    area;
    _relays = new Map();

    constructor(_owner, _holder = _owner) {
        this._owner = _owner;
        this._holder = _holder;
        this.area = new UnpickableActor({ name: 'linacos-sample-area', width: SAMPLE_BASE, height: SAMPLE_BASE });
        _holder.add_child(this.area);
    }

    /**
     * Fits the sample area to `rect` [x, y, w, h] in the holder's coordinates
     * and updates the relays. Returns whether the set of relayed actors
     * changed, which changes the backdrop without necessarily redrawing all
     * of it; the caller then redraws the area.
     */
    sync(rect) {
        const [x, y, w, h] = rect;
        setTranslationIfChanged(this.area, x, y);
        setScaleIfChanged(this.area, w / SAMPLE_BASE, h / SAMPLE_BASE);
        // A relay out of reach is hidden rather than destroyed, and shown again
        // when its source comes back: Clutter redraws the whole stage for an
        // actor's first frame on stage, since it has no previous paint volume to
        // damage.
        const near = this._localToStage(x, y, x + w, y + h);
        const m = RELAY_KEEP_MARGIN;
        const keep = [near[0] - m, near[1] - m, near[2] + m, near[3] + m];
        const sources = this._collectSources(near, keep);
        let changed = false;
        for (const [source, relay] of this._relays) {
            const reach = sources.get(source);
            if (reach === undefined) {
                if (relay.visible)
                    changed = true;
                relay.destroy();
                this._relays.delete(source);
                continue;
            }
            const show = (relay.visible ? reach.keep : reach.near);
            if (relay.visible !== show) {
                relay.visible = show;
                changed = true;
            }
        }
        for (const [source, reach] of sources) {
            if (this._relays.has(source) || !reach.near)
                continue;
            const relay = new BackdropRelay({ source, opacity: 0, width: SAMPLE_BASE, height: SAMPLE_BASE });
            this.area.add_child(relay);
            this._relays.set(source, relay);
            changed = true;
        }
        return changed;
    }

    redrawArea() {
        this.area.queue_redraw();
    }

    // The relays go with the owner when it is destroyed; at shell shutdown they
    // can already be gone by the time the owner is cleaned up.
    clear() {
        this._relays.clear();
    }

    _localToStage(x0, y0, x1, y1) {
        return localToStage(this._holder, x0, y0, x1, y1);
    }

    // Everything painted before the owner, and whether it reaches the sample
    // area (`near`) or the wider area a shown relay is kept for (`keep`): the
    // earlier siblings of the owner and of each of its ancestors, and the
    // children of the window group. Never an ancestor itself, whose paint
    // volume would contain the relays. A window's glass meets the windows
    // below it as earlier siblings of its own window.
    _collectSources(near, keep) {
        const wanted = new Map();
        let child = this._owner;
        let parent = child.get_parent();
        while (parent) {
            for (let s = parent.get_first_child(); s && s !== child; s = s.get_next_sibling()) {
                if (!s.mapped || s.opacity === 0)
                    continue;
                if (s === global.window_group)
                    this._collectWindowGroup(s, near, keep, wanted);
                else
                    wanted.set(s, sourceReach(s, near, keep));
            }
            child = parent;
            parent = parent.get_parent();
        }
        return wanted;
    }

    _collectWindowGroup(group, near, keep, wanted) {
        for (let a = group.get_first_child(); a; a = a.get_next_sibling()) {
            if (!a.mapped || a.opacity === 0)
                continue;
            wanted.set(a, sourceReach(a, near, keep));
        }
    }
}

function sourceReach(actor, near, keep) {
    if (actor instanceof Meta.WindowActor)
        return { near: windowReaches(actor, near), keep: windowReaches(actor, keep) };
    return { near: actorReaches(actor, near), keep: actorReaches(actor, keep) };
}

// The stage rect [x0, y0, x1, y1] of a rect in `actor`'s coordinates.
export function localToStage(actor, x0, y0, x1, y1) {
    const a = actor.apply_transform_to_point(new Graphene.Point3D({ x: x0, y: y0, z: 0 }));
    const b = actor.apply_transform_to_point(new Graphene.Point3D({ x: x1, y: y1, z: 0 }));
    return [Math.min(a.x, b.x), Math.min(a.y, b.y), Math.max(a.x, b.x), Math.max(a.y, b.y)];
}

// Moving an actor queues its redraw at once but changes its allocation only
// in the coming relayout, so an actor waiting for one may be about to enter
// the area and counts as reaching it. Otherwise its paint volume (which
// already includes this frame's transitions) tells.
function actorReaches(actor, area) {
    if (!actor.has_allocation())
        return true;
    const pv = actor.get_transformed_paint_volume(global.stage);
    return !pv || volumeReaches(pv, area);
}

function volumeReaches(pv, area) {
    const o = pv.get_origin();
    return o.x < area[2] && o.x + pv.get_width() > area[0] &&
        o.y < area[3] && o.y + pv.get_height() > area[1];
}

// A window's paint volume includes the shadow mutter draws around it. A
// window moved this frame has last frame's volume until the relayout, so
// its buffer rect, already moved, decides, with room for a shadow.
function windowReaches(actor, area) {
    if (actor.has_allocation()) {
        const pv = actor.get_transformed_paint_volume(global.stage);
        if (pv)
            return volumeReaches(pv, area);
    }
    const r = actor.get_meta_window()?.get_buffer_rect();
    if (!r)
        return true;
    const m = WINDOW_SHADOW_MARGIN;
    return r.x - m < area[2] && r.x + r.width + m > area[0] &&
        r.y - m < area[3] && r.y + r.height + m > area[1];
}

// Copies a rect of a stage view's framebuffer while the stage is painted.
// Everything painted before the copying actor is in the framebuffer by the
// time its paint nodes run. Only the frame's redraw clip holds current pixels,
// though; outside it the framebuffer still has the previous frame. So a copy
// is taken only when the clip contains the whole rect, and reused otherwise.
//
// A clip may also hold the rect because of what is in front of it: a window that
// grows over a glass, or, where the stage cannot redraw part of a view (no buffer
// age), a video anywhere on the monitor. A new copy is therefore taken only if a
// redraw was queued behind the glass since the last one (see RedrawCounter).
// How long a copy may be spared like that before it is taken again.
const SPARED_COPY_REFRESH_MS = 250;

// An offscreen texture to render or blit into. A blit needs both sides fixed
// point or both floating point, so `format` follows the source when that is
// an offscreen (rotated or HDR views); null is the default RGBA8888_PRE.
export function createTarget(width, height, format = null) {
    const ctx = coglContext();
    const texture = format === null
        ? Cogl.Texture2D.new_with_size(ctx, width, height)
        : Cogl.Texture2D.new_with_format(ctx, width, height, format);
    const framebuffer = Cogl.Offscreen.new_with_texture(texture);
    try {
        framebuffer.allocate();
    }
    catch (e) {
        console.error(`[LinacOS] ${width}x${height} offscreen could not be allocated: ${e}`);
        return null;
    }
    return { texture, framebuffer };
}

// Queues a blit of `rect` [x, y, w, h] of `source` to the origin of `target`.
// A RootNode makes the target the blit's destination and, with no clear
// flags, leaves it alone otherwise. Its color state must be the source's.
export function addBlit(root, source, target, colorState, rect) {
    const node = Clutter.RootNode.new(target, colorState, new Cogl.Color(), 0);
    root.add_child(node);
    const blit = Clutter.BlitNode.new(source);
    blit.add_blit_rectangle(rect[0], rect[1], 0, 0, rect[2], rect[3]);
    node.add_child(blit);
}

// The stage view being painted, between the stage's before-paint and
// after-paint. Outside them a paint goes to a screenshot, whose framebuffer
// is not fetched: holding it from JS keeps it alive until a garbage
// collection, and mutter 46 only flushes a screenshot's drawing when its
// framebuffer is freed, so the picture would come out empty.
let paintingView = null;
let paintSignalIds = [];

// A recorded or shared screen is painted into a new buffer every frame. JS holds each one until a garbage
// collection, and does not count their size, so without this they fill the memory of the computer. So do the
// copies behind a glass that changes its size.
const FREE_MS = 500;
let freeing = 0;

function freeSoon() {
    freeing ||= GLib.timeout_add(GLib.PRIORITY_DEFAULT, FREE_MS, () => {
        freeing = 0;
        System.gc();
        return GLib.SOURCE_REMOVE;
    });
}

export function trackViewPaints() {
    paintSignalIds = [
        global.stage.connect('before-paint', (_stage, view) => {
            paintingView = view;
        }),
        global.stage.connect('after-paint', () => {
            paintingView = null;
        }),
    ];
}


export function untrackViewPaints() {
    for (const id of paintSignalIds)
        global.stage.disconnect(id);
    paintSignalIds = [];
    paintingView = null;
    if (freeing)
        GLib.source_remove(freeing);
    freeing = 0;
}

export class StageCopier {
    _copies = new Map();
    _serial = 0;
    // The copy an off-stage paint (screenshot, clone) draws with.
    lastCopy = null;

    // The view a paint of `actor` draws to directly, or null for a paint that
    // goes elsewhere (a clone, a screenshot, an ancestor's offscreen), where
    // the framebuffer does not hold what is behind the actor.
    static liveView(actor, paintContext) {
        const view = paintingView;
        if (!view || actor.is_in_clone_paint() || !actor.peek_stage_views().includes(view))
            return null;
        return paintContext.get_framebuffer() === view.get_framebuffer() ? view : null;
    }

    /**
     * The copy to draw with for this paint of `actor`: a new one of the stage
     * rect `stageRect` [x0, y0, x1, y1] when the clip covers it, otherwise the
     * last one taken on this view. `missed` is set when there is nothing to
     * draw with yet; the caller should get the rect redrawn in a later frame.
     * `fresh` is set when this paint took a new copy. With `keep`, the last
     * copy is drawn with even when the clip covers the rect. `redraws` is the
     * owner's RedrawCounter count; with it, a copy nothing was redrawn behind is
     * kept, and `spared` is set.
     */
    take(actor, root, paintContext, stageRect, keep = false, redraws = -1) {
        const view = StageCopier.liveView(actor, paintContext);
        if (!view) {
            return { copy: this.lastCopy, missed: false, fresh: false };
        }
        const fb = view.get_framebuffer();
        let copy = this._copies.get(view) ?? null;
        if (keep && copy?.rect) {
            return { copy, missed: false, fresh: false };
        }
        const layout = view.layout;
        const x0 = Math.max(stageRect[0], layout.x);
        const y0 = Math.max(stageRect[1], layout.y);
        const x1 = Math.min(stageRect[2], layout.x + layout.width);
        const y1 = Math.min(stageRect[3], layout.y + layout.height);
        if (!(x1 > x0) || !(y1 > y0))
            return { copy, missed: false, fresh: false };
        // Stage to framebuffer pixels, as Clutter lays the stage out on a view.
        const scale = view.get_scale();
        const ox = Math.round(-layout.x * scale);
        const oy = Math.round(-layout.y * scale);
        // A fractional scale is stored a little above its value (1.3333334), so the
        // view's far edge would round up to a pixel past the framebuffer, and past the clip.
        const fx0 = Math.max(Math.floor(x0 * scale) + ox, 0);
        const fy0 = Math.max(Math.floor(y0 * scale) + oy, 0);
        // One size wherever the rect lies, or a glass that moves would need new textures in every frame.
        // In steps, or one that grows would need them too.
        const up = v => Math.ceil((v * scale - 0.01) / 16) * 16 + 1;
        const fx1 = Math.min(fx0 + up(x1 - x0), fb.get_width());
        const fy1 = Math.min(fy0 + up(y1 - y0), fb.get_height());
        if (!(fx1 > fx0) || !(fy1 > fy0))
            return { copy, missed: false, fresh: false };
        const rect = [(fx0 - ox) / scale, (fy0 - oy) / scale, (fx1 - ox) / scale, (fy1 - oy) / scale];
        // A scale stored a little below its value (5/3 as 1.6666666) puts the view's far edge a hair past the
        // layout, and rounding that up would ask for a pixel the clip never holds.
        const clip = paintContext.get_redraw_clip();
        const clipX = Math.max(Math.floor(rect[0]), layout.x);
        const clipY = Math.max(Math.floor(rect[1]), layout.y);
        const clipX1 = Math.min(Math.ceil(rect[2]), layout.x + layout.width);
        const clipY1 = Math.min(Math.ceil(rect[3]), layout.y + layout.height);
        const inClip = !clip || clip.contains_rectangle(new Mtk.Rectangle({
            x: clipX, y: clipY, width: clipX1 - clipX, height: clipY1 - clipY,
        })) === Mtk.RegionOverlap.IN;
        if (!inClip) {
            if (copy?.rect) {
                return { copy, missed: false, fresh: false };
            }
            return { copy: null, missed: true, fresh: false };
        }
        const nowUs = GLib.get_monotonic_time();
        if (copy?.rect && redraws >= 0 && copy.redraws === redraws && copy.rect.every((v, i) => v === rect[i]) &&
            nowUs - copy.takenUs < SPARED_COPY_REFRESH_MS * 1000) {
            return { copy, missed: false, fresh: false, spared: true };
        }
        const format = fb instanceof Cogl.Offscreen ? fb.get_texture().get_format() : null;
        copy = this._target(view, copy, fx1 - fx0, fy1 - fy0, format);
        if (!copy)
            return { copy: null, missed: false, fresh: false };
        addBlit(root, fb, copy.framebuffer, view.color_state, [fx0, fy0, fx1 - fx0, fy1 - fy0]);
        copy.rect = rect;
        copy.redraws = redraws;
        copy.takenUs = nowUs;
        copy.serial = ++this._serial;
        this.lastCopy = copy;
        return { copy, missed: false, fresh: true };
    }

    _target(view, copy, width, height, format) {
        if (copy && copy.width === width && copy.height === height && copy.format === format)
            return copy;
        if (copy)
            freeSoon();
        const target = createTarget(width, height, format);
        if (!target)
            return null;
        const next = { ...target, view, width, height, format, rect: null, serial: 0, redraws: -1, takenUs: 0 };
        this._copies.set(view, next);
        return next;
    }

    // Drops the copies of views the actor is no longer on.
    prune(views) {
        for (const view of this._copies.keys()) {
            if (!views.includes(view))
                this._copies.delete(view);
        }
    }

    clear() {
        this._copies.clear();
        this.lastCopy = null;
    }
}
