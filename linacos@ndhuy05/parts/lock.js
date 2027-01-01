// The lock screen and the login screen, laid out like those of a Mac. GNOME's own code still asks for
// the password and checks it: here its pieces only get another place and look.
import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import GnomeDesktop from 'gi://GnomeDesktop';
import GObject from 'gi://GObject';
import Meta from 'gi://Meta';
import {InjectionManager} from 'resource:///org/gnome/shell/extensions/extension.js';
import {LoginDialog} from 'resource:///org/gnome/shell/gdm/loginDialog.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {UnlockDialog} from 'resource:///org/gnome/shell/ui/unlockDialog.js';
import {Avatar} from 'resource:///org/gnome/shell/ui/userWidget.js';

import {box, put, rect, SEMI, text, WHITE} from '../lib/draw.js';
import {env} from '../lib/env.js';
import {Glass} from '../lib/glass.js';

const FACE = 48;
// How far the top of the person's picture is from the lower edge of the screen.
const UP = 164.5;
const UNDER_CLOCK = 262;

// Where `actor` lies in `root`, in points. It works while things are being laid out.
function within(actor, root) {
    const b = actor.get_allocation_box(), u = env.unit;
    let [x, y] = [b.x1, b.y1];
    for (let a = actor.get_parent(); a && a !== root; a = a.get_parent()) {
        const p = a.get_allocation_box();
        x += p.x1;
        y += p.y1;
    }
    return {x: x / u, y: y / u, w: (b.x2 - b.x1) / u, h: (b.y2 - b.y1) / u};
}

const area = (x, y, w, h) => new Clutter.ActorBox({x1: Math.floor(x), y1: Math.floor(y), x2: Math.floor(x + w), y2: Math.floor(y + h)});

const Places = GObject.registerClass(class LinacPlaces extends Clutter.LayoutManager {
    _init(place) {
        super._init();
        this.place = place;
    }

    vfunc_get_preferred_width() {
        return [0, 0];
    }

    vfunc_get_preferred_height() {
        return [0, 0];
    }

    vfunc_allocate(_, b) {
        this.place(...b.get_size());
    }
});

// How much of the screen the keyboard on it takes, in pixels.
function keyboard() {
    const {keyboardBox, keyboardMonitor, primaryMonitor} = Main.layoutManager;
    return Main.keyboard.visible && keyboardMonitor === primaryMonitor ? keyboardBox.height : 0;
}

// What both screens share: the date and the time, and the glass under the pieces of `root`.
class Screen {
    constructor(dialog, root) {
        this.dialog = dialog;
        this.root = root;
        this.glass = [];
    }

    dress() {
        const {dialog, root} = this;
        root.add_style_class_name('linacos-lock');
        this.glass = ['field', 'other'].map(() => new Glass([], 'label'));
        this.face = new Clutter.Actor();
        [...this.glass, this.face].reverse().forEach(a => root.insert_child_at_index(a, 0));
        this.clock = new GnomeDesktop.WallClock();
        this.ticks = this.clock.connect('notify::clock', () => this.draw());
        this.unwatch = env.watch(() => this.draw());
        Main.layoutManager.connectObject('monitors-changed', () => this.draw(), this);
        Main.keyboard.connectObject('visibility-changed', () => {
            this.draw();
            root.queue_relayout();
        }, this);
        this.gone = dialog.connect('destroy', () => this.stop());
    }

    draw() {
        this.face.destroy_all_children();
        this.hint = null;
        const m = Main.layoutManager.primaryMonitor;
        if (!m)
            return;
        const [w, h] = [m.width / env.unit, (m.height - keyboard()) / env.unit];
        const all = box(this.face, rect(0, 0, w, h), {style_class: 'linacos linacos-face'});
        const now = GLib.DateTime.new_now_local();
        text(all, now.format('%a %b %-e'), rect(0, 82, w, 40), 27, SEMI, [255, 255, 255, 0.9], 'center');
        text(all, now.format(env.desktop.get_string('clock-format') === '12h' ? '%-l:%M' : '%H:%M').trim(), rect(0, 104, w, 152), 132, 650, [255, 255, 255, 0.72], 'center');
        this.person(all, w, h);
    }

    person() {
    }

    // An error may not leave half a screen, so `failed` hears of it.
    lay(w, h) {
        try {
            this.place(w, h - keyboard());
        } catch (e) {
            this.failed(e);
        }
    }

    /** Puts everything in its place on a screen of `w` by `h` pixels. */
    place(w, h) {
        this.face.allocate(area(0, 0, w, h));
        this.glass.forEach(g => g.allocate(area(0, 0, 1, 1)));
    }

    // Centred, with the picture of the person where it always is, unless there is much to say below it.
    placePrompt(actor, w, h, opacity) {
        const [, , pw, ph] = actor.get_preferred_size();
        actor.allocate(area((w - pw) / 2, Math.min(h - UP * env.unit, h - ph - 8 * env.unit), pw, ph));
        const entry = this.dialog._authPrompt?._entry;
        if (entry?.visible && this.dialog._authPrompt.visible) {
            this.field(within(entry, this.root));
            this.fade(opacity);
        } else {
            this.ready(w, h);
        }
        if (entry && entry !== this.entry) {
            this.shake?.unbind();
            this.shake = entry.bind_property('translation-x', this.glass[0], 'translation-x', GObject.BindingFlags.SYNC_CREATE);
        }
        this.entry = entry;
    }

    field(r) {
        this.glass[0].set([{make: 'tile', ...r, r: 15, round: true}]);
    }

    /**
     * Has the glass of the field drawn before anybody sees it. The first time can take so long that
     * the first key of a password would count as held down.
     */
    ready(w, h) {
        const u = env.unit;
        this.field({x: w / u / 2 - 96, y: h / u - 78, w: 192, h: 30});
        this.fade(0);
    }

    fade(opacity) {
        this.glass[0].opacity = Math.max(opacity, 1);
    }

    // Glass right under `actor`, or none when it is not to be seen.
    under(actor, r) {
        const at = within(actor, this.root);
        this.glass[1].set(actor.visible && at.h > 1 ? [{make: 'tile', ...at, r}] : []);
    }

    stop() {
        this.unwatch?.();
        this.clock?.disconnect(this.ticks);
        this.clock?.run_dispose();
        this.unwatch = this.clock = null;
        Main.layoutManager.disconnectObject(this);
        Main.keyboard.disconnectObject(this);
    }

    undress() {
        this.stop();
        if (this.gone)
            this.dialog.disconnect(this.gone);
        this.root.remove_style_class_name('linacos-lock');
        [...this.glass, this.face].forEach(a => a?.destroy());
        this.dialog.queue_relayout();
    }
}

class LockScreen extends Screen {
    constructor(dialog) {
        super(dialog, dialog._stack.get_parent());
        this.layout = this.root.layout_manager;
    }

    dress() {
        super.dress();
        const {dialog} = this;
        this.root.layout_manager = new Places((w, h) => this.lay(w, h));
        dialog._user.connectObject('notify::is-loaded', () => this.draw(), 'changed', () => this.draw(), this);
        dialog._updateBackgroundEffects();
        this.draw();
    }

    person(all, w, h) {
        const user = this.dialog._user;
        const a = new Avatar(user, {iconSize: FACE});
        put(a, rect((w - FACE) / 2, h - UP, FACE, FACE), all);
        a.update();
        text(all, user.get_real_name() || user.get_user_name() || '', rect(0, h - 102, w, 20), 14.5, SEMI, WHITE, 'center');
        this.hint = text(all, 'Enter Password', rect(0, h - 72, w, 16), 11.5, SEMI, [255, 255, 255, 0.85], 'center');
        this.progress(this.dialog._adjustment.value);
    }

    progress(p) {
        const {_promptBox: prompt, _clock: clock, _otherUserButton: other, _menuButtons: buttons} = this.dialog;
        clock.hide();
        prompt.set({visible: p > 0, opacity: 255 * p, scale_x: 1, scale_y: 1, translation_y: 0});
        buttons.set({opacity: 255 * p, scale_x: 1, scale_y: 1});
        other.set({reactive: p > 0, can_focus: p > 0});
        // The person is there already.
        this.dialog._authPrompt?._userWell.set_opacity(0);
        this.hint?.set_opacity(255 * (1 - p));
        this.fade(this.dialog._authPrompt?._entry.visible ? 255 * p : 0);
    }

    place(w, h) {
        super.place(w, h);
        const {_stack: stack, _notificationsBox: notes, _menuButtons: buttons} = this.dialog, u = env.unit;
        this.placePrompt(stack, w, h, 255 * this.dialog._adjustment.value);
        const [, , nw, nh] = notes.get_preferred_size();
        const most = h - (UNDER_CLOCK + UP + 20) * u;
        notes.allocate(area((w - nw) / 2, UNDER_CLOCK * u, nw, Math.max(Math.min(nh, most), 0)));
        this.under(notes, 20.5);
        const [, , bw, bh] = buttons.get_preferred_size();
        buttons.allocate(area(w - bw, h - bh, bw, bh));
    }

    undress() {
        this.root.layout_manager = this.layout;
        this.dialog._authPrompt?._userWell.set_opacity(255);
        super.undress();
    }

    stop() {
        this.dialog._user?.disconnectObject(this);
        super.stop();
    }
}

class LoginScreen extends Screen {
    constructor(dialog) {
        super(dialog, dialog);
        this.logo = dialog._logoBin.visible;
    }

    dress() {
        super.dress();
        const {dialog} = this;
        dialog._logoBin.hide();
        dialog._authPrompt.connectObject('notify::opacity', () => this.fade(dialog._authPrompt.opacity), this);
        this.draw();
        dialog.queue_relayout();
    }

    place(w, h) {
        super.place(w, h);
        const {_authPrompt: prompt, _userSelectionBox: users, _notListedButton: more, _bannerView: banner} = this.dialog;
        const u = env.unit;
        if (prompt.visible)
            this.placePrompt(prompt, w, h, prompt.opacity);
        else
            this.ready(w, h);
        let top = h - UP * u;
        if (users.visible) {
            const [, , uw, uh] = users.get_preferred_size();
            const end = Math.min(h - (UP - FACE - 7) * u + (more.visible ? more.get_preferred_height(-1)[1] : 0), h - 8 * u);
            top = Math.max(end - uh, UNDER_CLOCK * u);
            users.allocate(area((w - uw) / 2, top, uw, end - top));
        }
        // What the owner of the computer wants to say goes right above the person.
        if (banner.visible) {
            const [, , bw, bh] = banner.get_preferred_size();
            const high = Math.min(bh, top - UNDER_CLOCK * u);
            banner.allocate(area((w - bw) / 2, top - high, bw, Math.max(high, 0)));
        }
    }

    undress() {
        this.dialog._logoBin.visible = this.logo;
        this.dialog._authPrompt.disconnectObject(this);
        super.undress();
    }
}

// The wallpaper comes to rest while the lock screen leaves.
function calm() {
    for (const {backgroundActor: a} of Main.layoutManager._bgManagers) {
        // Another screen may lie beside this one.
        const cut = a.connect('notify::scale-x', () => {
            const [w, h] = a.get_size(), k = a.scale_x;
            a.set_clip(w * (1 - 1 / k) / 2, h * (1 - 1 / k) / 2, w / k, h / k);
        });
        a.set_pivot_point(0.5, 0.5);
        a.set_scale(1.12, 1.12);
        a.ease({scale_x: 1, scale_y: 1, duration: 1600, mode: Clutter.AnimationMode.EASE_OUT_CUBIC, onStopped: () => {
            a.disconnect(cut);
            a.remove_clip();
        }});
    }
}

export class Lock {
    constructor() {
        this.screens = new Map();
        this.ways = new InjectionManager();
        const self = this;
        for (const kind of [UnlockDialog, LoginDialog]) {
            this.ways.overrideMethod(kind.prototype, 'open', open => function (...args) {
                self.dress(this);
                return open.apply(this, args);
            });
        }
        this.ways.overrideMethod(UnlockDialog.prototype, '_setTransitionProgress', was => function (p) {
            try {
                if (self.screens.has(this))
                    return self.screens.get(this).progress(p);
            } catch (e) {
                self.leave(this, e);
            }
            was.call(this, p);
        });
        this.ways.overrideMethod(UnlockDialog.prototype, '_updateBackgroundEffects', was => function () {
            was.call(this);
            for (const widget of this._backgroundGroup)
                widget.get_effect('blur')?.set_enabled(!self.screens.has(this));
        });
        this.ways.overrideMethod(LoginDialog.prototype, 'vfunc_allocate', was => function (b) {
            was.call(this, b);
            self.screens.get(this)?.lay(...b.get_size());
        });
        // It fades in and out, where GNOME pulls a curtain.
        const group = this.group = Main.screenShield?._lockDialogGroup;
        if (group) {
            // As one picture, or the black below its wallpaper would shine through.
            group.offscreen_redirect = Clutter.OffscreenRedirect.AUTOMATIC_FOR_OPACITY;
            const ease = Clutter.Actor.prototype.ease.bind(group);
            group.ease = ({translation_y: y, onComplete, ...rest}) => {
                if (y === undefined)
                    return ease({onComplete, ...rest});
                const comes = y === 0;
                // After the password GNOME first takes it away at once, and then again slowly.
                if (!comes && !rest.duration && !Main.sessionMode.isGreeter)
                    return onComplete?.();
                if (comes) {
                    // GNOME has hidden the desktop by now, so the wallpaper is there at once. The group only counts the time.
                    group.set({translation_y: 0, opacity: 254});
                    const root = this.screens.get(Main.screenShield._dialog)?.root;
                    root?.set({opacity: 0});
                    root?.ease({opacity: 255, duration: rest.duration && 350, mode: Clutter.AnimationMode.EASE_IN_OUT_QUAD});
                } else if (rest.duration)
                    calm();
                return ease({
                    opacity: comes ? 255 : 0, duration: rest.duration && 350, mode: Clutter.AnimationMode.EASE_IN_OUT_QUAD,
                    onComplete() {
                        group.set({translation_y: y, opacity: 255});
                        onComplete?.();
                    },
                });
            };
            // Nobody may see through it, whatever stopped the fade.
            Main.screenShield.connectObject('lock-screen-shown', () => (group.opacity = 255), this);
        }
        // At the login screen GNOME is quicker than its extensions.
        if (Main.screenShield?._dialog)
            this.dress(Main.screenShield._dialog);
        this.mode = Main.sessionMode.connect('updated', () => this.bar());
        this.bar();
    }

    dress(dialog) {
        if (this.screens.has(dialog))
            return;
        try {
            const screen = dialog instanceof UnlockDialog ? new LockScreen(dialog) : new LoginScreen(dialog);
            // Nothing can be taken away while it is being laid out.
            screen.failed = e => global.compositor.get_laters().add(Meta.LaterType.BEFORE_REDRAW, () => {
                this.leave(dialog, e);
                return GLib.SOURCE_REMOVE;
            });
            this.screens.set(dialog, screen);
            dialog.connectObject('destroy', () => this.screens.delete(dialog), this);
            screen.dress();
        } catch (e) {
            this.leave(dialog, e);
        }
    }

    // Gives a screen back to GNOME. Nobody may be kept out of their computer by its looks.
    leave(dialog, error) {
        if (error)
            console.error(error, 'LinacOS leaves this screen to GNOME');
        const screen = this.screens.get(dialog);
        if (!screen)
            return;
        this.screens.delete(dialog);
        dialog.disconnectObject(this);
        try {
            screen.undress();
        } catch (e) {
            console.error(e);
        }
        dialog._updateBackgroundEffects?.();
        dialog._setTransitionProgress?.(dialog._adjustment.value);
    }

    // The bar above these screens has no clock, because there is a large one below it.
    bar() {
        const {isLocked, isGreeter} = Main.sessionMode;
        if (!isLocked && !isGreeter)
            return;
        Main.panel.add_style_class_name('linacos-bar');
        if (isGreeter)
            Main.panel.statusArea.dateMenu?.container.hide();
    }

    destroy() {
        Main.sessionMode.disconnect(this.mode);
        [...this.screens.keys()].forEach(dialog => this.leave(dialog));
        this.ways.clear();
        delete this.group?.ease;
        this.group?.set_offscreen_redirect(0);
        Main.screenShield?.disconnectObject(this);
        Main.panel.remove_style_class_name('linacos-bar');
        if (Main.sessionMode.isGreeter)
            Main.panel.statusArea.dateMenu?.container.show();
    }
}
