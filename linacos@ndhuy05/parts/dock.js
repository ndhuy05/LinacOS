// The Dock.
import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Mtk from 'gi://Mtk';
import Shell from 'gi://Shell';
import St from 'gi://St';
import {getAppFavorites} from 'resource:///org/gnome/shell/ui/appFavorites.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import {appIcon, FILES, lookup, open, placeIcon, system} from '../lib/apps.js';
import {css, inks, LEAVE, measure, put, rect, REGULAR, text, TOP} from '../lib/draw.js';
import {env} from '../lib/env.js';
import {Glass} from '../lib/glass.js';
import {later} from '../lib/later.js';
import {fit, placeAt} from '../lib/layout.js';
import {factor, place} from '../lib/lens.js';
import {swing} from '../lib/motion.js';
import {Mover} from '../lib/mover.js';
import {settle} from '../lib/screens.js';
import {openSheet} from '../lib/sheet.js';
import {Spring} from '../lib/spring.js';
import {now, windowsOf} from '../lib/windows.js';
import {actionsOf, closeAll, LINE, openMenu, r} from './menus.js';
import {Peek} from './peek.js';
import {openStack} from './stack.js';

const GAP = 3.7, END = 7.5, BELOW = 5.2, LARGEST = 1.7;
const HOP_MS = 700, HOPS = 14, HOLD_MS = 350;
const TRASH = 'trash:///';

class Dock {
    constructor(shell, index) {
        this.shell = shell;
        this.index = index;
        this.items = [];
        this.leaving = [];
        this.first = true;
        this.pointer = null;
        this.swell = new Spring(0, 26, 1);
        this.slide = new Spring(0, 19, 1);
        // How large the name of a held icon is.
        this.pop = new Spring(1, 22, 0.7);
        this.root = new St.Widget({name: 'linacos-dock', style_class: 'linacos'});
        this.glass = new Glass();
        this.hit = new St.Widget({reactive: true, accessible_name: 'Dock', name: 'linacos-dock-hit'});
        this.tip = new Glass([], 'label');
        this.name = new St.Widget();
        this.tip.opacity = this.name.opacity = 0;
        this.strut = new St.Widget({name: 'linacos-dock-room'});
        this.edge = new St.Widget({name: 'linacos-dock-edge', reactive: true});
        this.icons = new St.Widget();
        for (const a of [this.glass, this.icons, this.hit, this.tip, this.name])
            this.root.add_child(a);
        Main.layoutManager.addChrome(this.root, {trackFullscreen: true});
        Main.layoutManager.addChrome(this.strut, {affectsStruts: true, trackFullscreen: true});
        Main.layoutManager.addChrome(this.edge, {trackFullscreen: true});
        // The Dock that came up has the pointer there.
        Main.uiGroup.set_child_below_sibling(this.edge, this.root);
        this.mover = new Mover(this.root, dt => this.step(dt));
        this.peek = new Peek(i => this.above(i), () => {
            this.hideSoon(400);
            this.mover.go();
        });
        // A full screen window hides the Dock, which then never hears that the button is let go.
        this.root.connect('notify::visible', () => {
            if (this.root.visible || this.gone)
                return;
            this.peek.close();
            this.letGo();
            this.leave();
            again();
        });
        this.listen();

        this.trash = Gio.File.new_for_uri(TRASH);
        try {
            this.bin = this.trash.monitor_directory(Gio.FileMonitorFlags.NONE, null);
            this.bin.connect('changed', () => this.lookInTrash());
        } catch (e) {
            console.warn(`LinacOS: cannot watch the trash: ${e.message}`);
        }
        // When GNOME ends it takes the Dock away first, and tells of the programs after that.
        this.root.connect('destroy', () => {
            this.gone = true;
            // GNOME has ended the drag itself.
            this.drag = this.held = null;
            this.mover.stop();
        });
        const again = () => {
            this.soon ||= later(20, () => {
                this.soon = null;
                if (!this.gone)
                    this.refresh();
            });
        };
        const [favorites, tracker] = [getAppFavorites(), Shell.WindowTracker.get_default()];
        this.signals = [
            [favorites, favorites.connect('changed', again)], [system(), system().connect('app-state-changed', again)],
            [system(), system().connect('installed-changed', again)], [tracker, tracker.connect('tracked-windows-changed', again)],
            [global.display, global.display.connect('window-entered-monitor', () => this.aim())],
        ];
        this.unwatch = env.watch(() => this.build());
        try {
            this.build();
        } catch (e) {
            this.destroy();
            throw e;
        }
        this.lookInTrash();
    }

    /** Everything that depends on the settings and the screen. */
    build(wanted = this.wanted()) {
        const m = Main.layoutManager.monitors[this.index], u = env.unit;
        if (!m)
            return;
        this.screen = rect(m.x / u, m.y / u, m.width / u, m.height / u);
        this.letGo();
        const was = this.size;
        this.size = this.fitting(wanted);
        this.hides = env.settings.get_boolean('autohide');
        this.high = this.size + 20;
        // Room for the largest icon and a name above it.
        this.room = Math.ceil(this.size * LARGEST + 90);
        this.top = Math.round(this.screen.h - this.high - BELOW) - (this.screen.h - this.room);
        this.base = this.top + this.high - 10;
        put(this.root, rect(this.screen.x, this.screen.y + this.screen.h - this.room, this.screen.w, this.room));
        put(this.edge, rect(this.screen.x, this.screen.y + this.screen.h - 2, this.screen.w, this.hides ? 2 : 0));
        [...this.items, ...this.leaving].forEach(i => i.actor.destroy());
        this.items = [];
        this.leaving = [];
        this.refresh(true, wanted);
        // It comes up from below after the login and the lock screen.
        if (this.first)
            this.slide.jump(this.away);
        this.first = false;
        // It grows or shrinks to another size.
        if (was && was !== this.size) {
            this.root.set_pivot_point(0.5, 1);
            this.root.set_scale(was / this.size, was / this.size);
            this.root.ease({scale_x: 1, scale_y: 1, duration: 320});
            swing(this.root, 'scale-x', 'scale-y');
        }
        this.rise();
        put(this.strut, rect(this.screen.x + this.screen.w / 2 - 20, this.screen.y + this.screen.h - this.room + this.top, 40, this.hides ? 0 : this.room - this.top));
        this.mover.go();
    }

    rise() {
        this.slide.to(this.hides && !this.used || Main.layoutManager._startingUp ? this.away : 0);
        this.mover.go();
    }

    get used() {
        return this.pointer !== null || this.drag || this.peek.item || this.sheet && this.sheet === openSheet();
    }

    get away() {
        return this.room - this.top + 40;
    }

    fitting(wanted) {
        return fit(env.settings.get_int('dock-size'), wanted.length - 1, this.screen.w, GAP, END);
    }

    /** What belongs into the Dock now, in order. */
    wanted() {
        const live = system().get_running();
        // After an update GNOME finds a new object by the name, while the old one keeps the windows.
        const own = a => live.find(l => l.get_id() === a?.get_id()) ?? a;
        const pins = getAppFavorites().getFavorites().filter(a => a.get_id() !== FILES).map(own);
        const files = own(lookup(FILES));
        const taken = new Set([files, ...pins].map(a => a?.get_id()));
        const running = live.filter(a => !taken.has(a.get_id()) && windowsOf(a).length && taken.add(a.get_id()))
            .sort((a, b) => a.get_pids()[0] - b.get_pids()[0]);
        const app = a => ({key: a.get_id(), kind: 'app', app: a});
        // Those that ran before keep their places.
        const at = a => {
            const i = this.items.findIndex(x => x.key === a.get_id());
            return i < 0 ? 999 : i;
        };
        running.sort((a, b) => at(a) - at(b));
        return [
            ...files ? [app(files)] : [], {key: 'apps', kind: 'apps'}, ...pins.map(app), ...running.map(app),
            {key: 'line', kind: 'line'}, {key: 'downloads', kind: 'downloads'}, {key: 'trash', kind: 'trash'},
        ];
    }

    refresh(first = false, wanted = this.wanted()) {
        const old = new Map(this.items.map(i => [i.key, i]));
        this.items = wanted.map(w => {
            const item = old.get(w.key);
            old.delete(w.key);
            return item ? Object.assign(item, w) : this.make(w, first);
        });
        for (const item of old.values()) {
            if ([this.drag?.item, this.held?.item, this.over].includes(item))
                this.letGo();
            item.grow.to(0);
            this.leaving.push(item);
            item.actor.ease({opacity: 0, duration: 260, onStopped: () => {
                this.leaving = this.leaving.filter(i => i !== item);
                item.actor.destroy();
            }});
        }
        // A drag ends first, and then this comes again.
        if (!first && !this.drag && this.fitting(wanted) !== this.size) {
            this.build(wanted);
            return;
        }
        for (const i of this.items) {
            const open_ = i.app && windowsOf(i.app).length > 0;
            if (i.dot && i.dot.opacity !== (open_ ? 255 : 0))
                i.dot.ease({opacity: open_ ? 255 : 0, duration: first ? 0 : 200});
            if (open_ && i.hop)
                i.hop.last = Math.min(i.hop.last, Math.floor(i.hop.ms / HOP_MS));
        }
        this.settle(first);
        this.peek.again(this.items);
    }

    make(w, first) {
        const {size} = this, big = size * LARGEST;
        const ink = inks('menu').dark ? [255, 255, 255] : [0, 0, 0];
        const item = {...w, x: new Spring(0, 18, 0.86), y: new Spring(0, 18, 0.86), grow: new Spring(first ? 1 : 0.2, 18, 0.86), fresh: true};
        item.actor = new St.Widget({opacity: first ? 255 : 0});
        this.icons.add_child(item.actor);
        if (w.kind === 'line') {
            item.pic = put(new St.Widget({style: `background-color: ${css([...ink, 0.42])};`}), rect(-0.5, this.base - size, 1, size), item.actor);
        } else {
            const r1 = rect(-big / 2, this.base - big, big, big);
            item.pic = w.kind === 'app' ? appIcon(item.actor, w.app, r1) : placeIcon(item.actor, w.kind, r1, this.full);
            item.pic.set_pivot_point(0.5, 1);
        }
        if (w.kind === 'app')
            item.dot = put(new St.Widget({opacity: 0, style: `background-color: ${css([...ink, 0.85])}; border-radius: 3px;`}), rect(-2.15, this.top + this.high - 5.8 - 2.15, 4.3, 4.3), item.actor);
        item.actor.ease({opacity: 255, duration: 160});
        return item;
    }

    /** Works out where everything rests, and sends it there. */
    settle(first = false) {
        const slot = i => i.kind === 'line' ? this.size / 2 : this.size + GAP;
        const wide = this.items.reduce((sum, i) => sum + slot(i), 0);
        let x = (this.screen.w - wide) / 2;
        this.ends = [x - END, x + wide + END].map((end, i) => {
            const s = this.ends?.[i] ?? new Spring(end, 18, 0.86);
            first ? s.jump(end) : s.to(end);
            return s;
        });
        for (const i of this.items) {
            i.slot = slot(i);
            const at = x + i.slot / 2;
            first || i.fresh ? i.x.jump(at) : i.x.to(at);
            i.fresh = false;
            i.grow.to(1);
            x += i.slot;
        }
        this.aim();
        this.mover.go();
    }

    /** Tells the windows on this screen where they shrink to. */
    aim() {
        const u = env.unit, y = this.screen.y + this.screen.h - this.room + this.base - this.size;
        for (const i of this.items) {
            const r1 = new Mtk.Rectangle({x: Math.round((this.screen.x + i.x.end - this.size / 2) * u), y: Math.round(y * u), width: Math.round(this.size * u), height: Math.round(this.size * u)});
            for (const w of i.app ? windowsOf(i.app).filter(own => own.get_monitor() === this.index) : [])
                w.set_icon_geometry(r1);
        }
    }

    step(dt) {
        const reach = 3 * this.size, p = this.pointer ?? this.last ?? 0;
        let moving = false;
        for (const s of [this.swell, this.slide, this.pop, ...this.ends, ...this.items.flatMap(i => [i.x, i.y, i.grow]), ...this.leaving.map(i => i.grow)])
            moving = !s.still && s.step(dt) || moving;
        const k = this.swell.x;
        const shown = x => x + k * (place(x - p, reach) - (x - p));
        for (const i of [...this.items, ...this.leaving]) {
            let [x, y] = [shown(i.x.x), i.y.x];
            i.scale = i.kind === 'line' ? 1 : (1 + k * (factor(i.x.x - p, reach) - 1)) * i.grow.x;
            if (i.hop) {
                i.hop.ms += dt * 1000;
                const t = i.hop.ms % HOP_MS / HOP_MS;
                y -= 4 * t * (1 - t) * i.slot * i.scale * 0.24;
                moving = true;
                // It lands before it stops.
                if (Math.floor(i.hop.ms / HOP_MS) > i.hop.last)
                    i.hop = null;
            }
            if (i === this.drag?.item) {
                x = this.drag.x;
                y = this.drag.y;
            }
            i.at = x;
            i.actor.translation_x = x * env.unit;
            i.pic.translation_y = y * env.unit;
            if (i.kind !== 'line')
                i.pic.set_scale(i.scale / LARGEST, i.scale / LARGEST);
        }
        const [left, right] = this.ends.map(s => shown(s.x));
        this.plate = rect(left, this.top, right - left, this.high);
        this.glass.set([{make: 'dock', ...this.plate, r: Math.round(this.high * 0.31), round: true}]);
        this.root.translation_y = this.slide.x * env.unit;
        // Another screen may lie below this one.
        if (this.slide.x)
            this.root.set_clip(0, 0, this.root.width, Math.max(this.room - this.slide.x, 0) * env.unit);
        else
            this.root.remove_clip();
        const up = this.pointer !== null && env.settings.get_boolean('magnify') ? this.size * 0.7 : 0;
        put(this.hit, rect(left, this.top - up, right - left, this.room - this.top + up));
        this.drawName();
        return moving;
    }

    itemAt(x) {
        return this.items.find(i => i.kind !== 'line' && Math.abs(x - i.x.end) <= i.slot / 2);
    }

    /** From where the pointer is to where that rests, or the icon under it would be another one. */
    listen() {
        const {hit} = this;
        const at = e => {
            const [x, y] = e.get_coords();
            return [x / env.unit - this.screen.x, y / env.unit - (this.screen.y + this.screen.h - this.room)];
        };
        const move = e => {
            const [x, y] = at(e);
            if (this.held && !this.drag && Math.hypot(x - this.held.x, y - this.held.y) > 6 && this.held.item.kind === 'app' && this.held.item.key !== FILES)
                this.lift(x, y);
            if (this.drag) {
                this.carry(x, y);
                return Clutter.EVENT_STOP;
            }
            this.pointer = this.last = x;
            this.swell.to(env.settings.get_boolean('magnify') ? 1 : 0);
            this.over = this.itemAt(x);
            // Above the icon it is on its way to the pictures.
            if (!this.held && (!this.peek.item || y >= this.tipOf(this.over ?? {})))
                this.peek.point(this.over);
            this.mover.go();
            return Clutter.EVENT_PROPAGATE;
        };
        hit.connect('enter-event', (_, e) => {
            // While a button is held it hears of the pointer elsewhere too.
            if (!hit.has_pointer)
                return Clutter.EVENT_PROPAGATE;
            this.unhide?.();
            this.slide.to(0);
            return move(e);
        });
        hit.connect('motion-event', (_, e) => this.drag || hit.has_pointer ? move(e) : Clutter.EVENT_PROPAGATE);
        hit.connect('leave-event', () => {
            if (!this.drag)
                this.leave();
        });
        hit.connect('button-press-event', (_, e) => {
            if (this.drag)
                return Clutter.EVENT_STOP;
            const item = this.itemAt(at(e)[0]);
            this.peek.close();
            if (!item)
                return Clutter.EVENT_PROPAGATE;
            if (e.get_button() === 3) {
                this.menu(item);
            } else {
                const [x, y] = at(e);
                this.held = {item, x, y, button: e.get_button()};
                item.pic.opacity = 153;
                this.hold(this.held);
            }
            return Clutter.EVENT_STOP;
        });
        hit.connect('button-release-event', (_, e) => {
            const {held} = this;
            this.held = null;
            if (this.drag) {
                this.drop();
            } else if (held) {
                this.free(held);
                if (this.itemAt(at(e)[0]) === held.item)
                    this.choose(held.item, held.button === 2 || Boolean(e.get_state() & Clutter.ModifierType.CONTROL_MASK));
            }
            return Clutter.EVENT_STOP;
        });
        hit.connect('touch-event', (_, e) => {
            const item = this.itemAt(at(e)[0]);
            if (e.type() !== Clutter.EventType.TOUCH_END || !item)
                return Clutter.EVENT_PROPAGATE;
            this.choose(item);
            return Clutter.EVENT_STOP;
        });
        hit.connect('scroll-event', () => Clutter.EVENT_STOP);
        this.edge.connect('enter-event', () => {
            this.unhide?.();
            this.unhide = later(280, () => {
                this.slide.to(0);
                this.mover.go();
                this.hideSoon(1200);
            });
        });
        this.edge.connect('leave-event', () => this.hideSoon(400));
    }

    leave() {
        this.pointer = null;
        this.over = null;
        this.peek.point(null);
        if (this.held)
            this.free(this.held);
        this.held = null;
        this.swell.to(0);
        this.hideSoon(400);
        this.mover.go();
    }

    /** Ends what the pointer does with an icon that goes away. */
    letGo() {
        const {drag, held} = this;
        if (held)
            this.free(held);
        this.drag = this.held = this.over = null;
        if (drag) {
            Main.popModal(drag.grab);
            this.leave();
        }
    }

    hideSoon(ms) {
        if (!this.hides)
            return;
        this.unhide?.();
        this.unhide = later(ms, () => {
            if (this.hides && !this.used) {
                this.slide.to(this.away);
                this.mover.go();
            }
        });
    }

    free({item}) {
        item.pic.opacity = 255;
        item.grow.to(1);
        this.mover.go();
    }

    /** An icon swells while it is held, shows its name after a while, and then its menu. */
    hold(held) {
        const still = () => this.held === held && !this.drag;
        held.item.grow.to(1.08);
        this.mover.go();
        later(HOLD_MS, () => {
            if (!still())
                return;
            held.named = true;
            held.item.grow.to(1.22);
            this.pop.jump(0.3);
            this.pop.to(1);
            this.mover.go();
            later(HOLD_MS, () => {
                if (!still())
                    return;
                this.free(held);
                this.held = null;
                this.menu(held.item);
            });
        });
    }

    lift(x, y) {
        // Keys that open something would take the pointer away in the middle of it.
        this.drag = {item: this.held.item, x, y: 0, from: x, grab: Main.pushModal(this.hit), pinned: getAppFavorites().isFavorite(this.held.item.key)};
        this.icons.set_child_above_sibling(this.drag.item.actor, null);
        this.carry(x, y);
    }

    carry(x, y) {
        const d = this.drag;
        d.x = x;
        d.y = y - (this.base - this.size / 2);
        this.pointer = this.last = x;
        d.out = y <= this.top - this.size;
        // Its place among the pins is where the pointer is.
        const others = this.items.filter(i => i !== d.item);
        const first = others.findIndex(i => i.kind === 'apps') + 1;
        const pins = others.filter(i => i.kind === 'app' && i.key !== FILES && getAppFavorites().isFavorite(i.key)).length;
        const to = placeAt(x, others.map(i => i.x.end + i.slot / 2), first, pins);
        others.splice(to, 0, d.item);
        d.pos = to - first;
        if (others.some((i, n) => i !== this.items[n])) {
            this.items = others;
            this.settle();
        }
        this.mover.go();
    }

    drop() {
        const {item, grab, out, pos, pinned, x, y, from} = this.drag;
        this.drag = null;
        Main.popModal(grab);
        const pins = getAppFavorites();
        this.free({item});
        item.x.jump(item.at);
        // It flies back from where it was let go. One that is taken out goes there.
        item.y.jump(y);
        if (!out || !pinned || windowsOf(item.app).length)
            item.y.to(0);
        if (out && pinned)
            pins._removeFavorite(item.key);
        else if (!out && pinned)
            pins.moveFavoriteToPos(item.key, this.pinAt(pos, item.key));
        // A click that slips a little is no wish to keep it.
        else if (!out && Math.abs(x - from) > this.size / 2)
            pins._addFavorite(item.key, this.pinAt(pos, item.key));
        pins.emit('changed');
        this.settle();
        if (!this.hit.has_pointer || y + this.base - this.size / 2 < this.top || !this.itemAt(x))
            this.leave();
    }

    // The file manager may be among the pins, but is not shown there.
    pinAt(pos, key) {
        const ids = getAppFavorites()._getIds().filter(id => id !== key);
        const files = ids.indexOf(FILES);
        return files >= 0 && files <= pos ? pos + 1 : pos;
    }

    /** For Mission Control, which lies below the Dock but has the pointer. */
    pressed(x, y) {
        if (this.slide.end || !this.root.visible)
            return;
        const p = this.plate, item = this.itemAt(x - this.screen.x);
        if (item && y >= this.screen.y + this.screen.h - this.room + p.y && y < this.screen.y + this.screen.h)
            this.choose(item);
    }

    choose(item, fresh = false) {
        switch (item.kind) {
        case 'apps':
            this.shell.apps();
            break;
        case 'downloads':
            this.downloads(item, fresh);
            break;
        case 'trash':
            open(TRASH);
            break;
        default:
            this.start(item, fresh);
        }
    }

    downloads(item, whole) {
        const uri = GLib.filename_to_uri(GLib.get_user_special_dir(GLib.UserDirectory.DIRECTORY_DOWNLOAD) ?? GLib.get_home_dir(), null);
        const {x, y, h} = this.screen, top = y + h - this.room, foot = this.above(item).foot;
        if (whole)
            open(uri);
        else
            openStack(uri, {opened: sheet => (this.sheet = sheet), closed: () => this.hideSoon(400), x: x + item.at, y: top + this.base - this.size / 2, foot, room: foot - y - TOP, left: x + 8, there: () => !this.gone,
                outside: (...at) => this.shell.bar.outside(...at)});
    }

    start(item, fresh) {
        // Every screen has its own Dock, which hides and shows the windows of that screen.
        const {app} = item, own = windowsOf(app), here = own.filter(w => w.get_monitor() === this.index);
        const mine = here.length ? here : own, shown = mine.filter(w => !w.minimized && w.can_minimize());
        if (!own.length)
            this.bounce(app);
        if (fresh && app.can_open_new_window()) {
            app.open_new_window(-1);
        } else if (!fresh && here.length && !openSheet() && Shell.WindowTracker.get_default().focus_app === app &&
                shown.some(w => w.located_on_workspace(global.workspace_manager.get_active_workspace()))) {
            shown.forEach(w => w.minimize());
        } else {
            if (!shown.length)
                mine.forEach(w => w.unminimize());
            if (here.length)
                app.activate_window(here[0], now());
            else
                app.activate();
        }
    }

    /** Has the icon of a program hop until it has a window, or `hops` times. */
    bounce(app, hops = HOPS) {
        const item = this.items.find(i => i.app === app);
        if (!item || !St.Settings.get().enable_animations)
            return;
        item.hop = {ms: 0, last: hops - 1};
        this.mover.go();
    }

    /** Where the pictures of its windows go: clear of the icon at its largest. */
    above(item) {
        const {x, y, w, h} = this.screen, icon = this.base - this.size * (env.settings.get_boolean('magnify') ? LARGEST : 1);
        return {middle: x + item.x.end, left: x + 8, right: x + w - 8, foot: y + h - this.room + Math.min(this.top, icon) - 10};
    }

    tipOf(item) {
        return Math.min(this.base - this.size * (item.scale ?? 1) * 0.9, this.top);
    }

    menu(item) {
        const {app} = item;
        const pins = getAppFavorites();
        const own = app ? windowsOf(app) : [];
        let rows;
        if (item.kind === 'trash') {
            rows = [r('Open', () => open(TRASH)), LINE, r('Empty Trash…', () => this.empty(), {icon: 'user-trash-symbolic', live: this.full})];
        } else if (!app) {
            rows = [r('Open', () => this.choose(item, true))];
        } else {
            const pinned = pins.isFavorite(item.key);
            rows = [
                ...own.slice(0, 12).map(w => r((w.get_title() || app.get_name()).slice(0, 48), () => Main.activateWindow(w), {check: w === global.display.focus_window})),
                LINE,
                r('New Window', () => this.start(item, true), {live: !own.length || app.can_open_new_window()}),
                ...actionsOf(app).filter(a => a.label !== 'New Window'),
                LINE,
                item.key !== FILES && r(pinned ? 'Remove from Dock' : 'Keep in Dock', () => pinned ? pins._removeFavorite(item.key) && pins.emit('changed') : pins._addFavorite(item.key, -1) && pins.emit('changed')),
                LINE,
                own.length > 0 && r('Minimize', () => own.forEach(w => w.minimize())),
                own.length > 0 && r(closeAll(own.length), () => own.forEach(w => w.delete(now()))),
                own.length > 0 && r('Quit', () => app.request_quit()),
            ];
        }
        this.over = null;
        this.sheet = openMenu(rows, {closed: () => this.hideSoon(400), on: this.index, x: this.screen.x + item.at, y: this.screen.y + this.screen.h - this.room + this.tipOf(item) - 12, ms: 150, above: true, outside: (x, y) => this.shell.bar.outside(x, y)});
        this.drawName();
    }

    empty() {
        Gio.DBus.session.call('org.gnome.Nautilus', '/org/gnome/Nautilus/FileOperations2', 'org.gnome.Nautilus.FileOperations2', 'EmptyTrash',
            new GLib.Variant('(ba{sv})', [true, {}]), null, Gio.DBusCallFlags.NONE, -1, null, (bus, res) => {
                try {
                    bus.call_finish(res);
                } catch (e) {
                    Main.notifyError('The trash could not be emptied', e.message);
                }
            });
    }

    lookInTrash() {
        this.trash.query_info_async('trash::item-count', Gio.FileQueryInfoFlags.NONE, GLib.PRIORITY_LOW, null, (file, res) => {
            let full = false;
            try {
                full = file.query_info_finish(res).get_attribute_uint32('trash::item-count') > 0;
            } catch {
                // Without a trash there is nothing in it.
            }
            const item = this.items?.find(i => i.kind === 'trash');
            if (!item || full === Boolean(this.full))
                return;
            this.full = full;
            const {pic} = item;
            item.pic = placeIcon(item.actor, 'trash', rect(-this.size * LARGEST / 2, this.base - this.size * LARGEST, this.size * LARGEST, this.size * LARGEST), full);
            item.pic.set_pivot_point(0.5, 1);
            pic.destroy();
            this.mover.go();
        });
    }

    drawName() {
        const item = this.drag || this.held && !this.held.named || this.peek.item ? null : this.over;
        if (item !== this.named) {
            // The first one fades in and the last one out. On the way along the Dock they change at once.
            if (!item || !this.named)
                [this.tip, this.name].forEach(a => a.ease_property('opacity', item ? 255 : 0, {duration: 120, mode: LEAVE, onComplete: () => item || this.tip.set([])}));
            this.named = item;
            if (item) {
                this.name.destroy_all_children();
                const words = {apps: 'Apps', downloads: 'Downloads', trash: 'Trash'}[item.kind] ?? item.app.get_name();
                this.wide = Math.ceil(measure(words, 12.5, REGULAR)[0]) + 27;
                text(this.name, words, rect(0, 0, this.wide, 26.3), 12.5, REGULAR, inks('menu').text, 'center');
            }
        }
        if (!item)
            return;
        const [x, y] = [item.at - this.wide / 2, this.tipOf(item) - 40];
        // It pops up from right above the icon.
        const k = this.pop.x, [px, py] = [item.at - this.wide * k / 2, y + 26.3 * (1 - k)];
        this.tip.set([{make: 'label', ...rect(px, py, this.wide * k, 26.3 * k), r: 13.15 * k, round: true}]);
        this.name.set_position(px * env.unit, py * env.unit);
        this.name.set_scale(k, k);
    }

    /** Where it begins, for what must end above it. */
    get roof() {
        return this.screen.y + this.screen.h - (this.hides ? 0 : this.room - this.top);
    }

    destroy() {
        this.letGo();
        this.unwatch();
        this.soon?.();
        this.unhide?.();
        this.peek.destroy();
        this.mover.stop();
        this.bin?.cancel();
        this.signals.forEach(([o, id]) => o.disconnect(id));
        [this.root, this.strut, this.edge].forEach(a => a.destroy());
        this.items = null;
    }
}

/** One Dock on every screen. */
export class Docks {
    constructor(shell) {
        this.all = [];
        const build = () => {
            this.all.forEach(d => d.destroy());
            this.all = [];
            Main.layoutManager.monitors.forEach((_, i) => this.all.push(new Dock(shell, i)));
            settle(this.all.flatMap(d => [d.root, d.strut, d.edge]));
        };
        this.signals = [
            [Main.layoutManager, Main.layoutManager.connect('monitors-changed', build)],
            [Main.layoutManager, Main.layoutManager.connect('startup-complete', () => this.all.forEach(d => d.rise()))],
            // Once for a program that wants to be seen.
            ...['window-demands-attention', 'window-marked-urgent'].map(what => [global.display, global.display.connect(what, (_, win) => {
                const app = Shell.WindowTracker.get_default().get_window_app(win);
                if (app !== Shell.WindowTracker.get_default().focus_app)
                    this.bounce(app, 1);
            })]),
        ];
        try {
            build();
        } catch (e) {
            this.destroy();
            throw e;
        }
    }

    roof = index => this.all[index].roof;
    pressed = (x, y) => this.all.forEach(d => d.pressed(x, y));
    bounce = (app, hops) => this.all.forEach(d => d.bounce(app, hops));
    empty = () => this.all[0].empty();

    destroy() {
        this.signals.forEach(([o, id]) => o.disconnect(id));
        this.all.forEach(d => d.destroy());
    }
}
