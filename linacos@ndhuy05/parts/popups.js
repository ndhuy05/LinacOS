// Glass under what GNOME itself pops up: its menus and its questions. The writing on them is in
// stylesheet.css.
import GObject from 'gi://GObject';
import {InjectionManager} from 'resource:///org/gnome/shell/extensions/extension.js';
import {BoxPointer} from 'resource:///org/gnome/shell/ui/boxpointer.js';
import {Dialog} from 'resource:///org/gnome/shell/ui/dialog.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {ModalDialog, State} from 'resource:///org/gnome/shell/ui/modalDialog.js';

import {EASE, SIDE} from '../lib/draw.js';
import {env} from '../lib/env.js';
import {glassUnder} from '../lib/glass.js';
import {spring, swing} from '../lib/motion.js';
import {closeSheet, pressedAt} from '../lib/sheet.js';

const MOVES = ['visible', 'opacity', 'pivot-point', 'scale-x', 'scale-y', 'translation-x', 'translation-y'];

export class Popups {
    constructor() {
        // What has glass, with how to take it away again.
        this.dressed = new Map();
        this.ways = new InjectionManager();
        const {menu, dialog} = this;
        this.ways.overrideMethod(BoxPointer.prototype, 'open', open => function (...args) {
            menu(this);
            open.apply(this, args);
        });
        this.ways.overrideMethod(ModalDialog.prototype, 'open', open => function (...args) {
            // It lies below our panels, so it could not be clicked.
            closeSheet(0);
            const {dialogLayout: layout} = this, was = this.state;
            dialog(layout);
            const opens = open.apply(this, args);
            // GNOME asks again for one that is there already.
            if (!opens || was === State.OPENED || was === State.OPENING)
                return opens;
            layout.set_pivot_point(0.5, 0.5);
            // It grows out of what was pressed for it.
            const at = pressedAt(), m = Main.layoutManager.currentMonitor, k = at ? 0.12 : 0.88;
            layout.set({scale_x: k, scale_y: k, translation_x: at ? at[0] - m.x - m.width / 2 : 0, translation_y: at ? at[1] - m.y - m.height / 2 : 0});
            layout.ease({scale_x: 1, scale_y: 1, translation_x: 0, translation_y: 0, duration: 450});
            swing(layout, 'scale-x', 'scale-y');
            return opens;
        });
        this.ways.overrideMethod(ModalDialog.prototype, 'close', close => function (...args) {
            // Some are used again, maybe without LinacOS.
            this.dialogLayout.ease({scale_x: 0.94, scale_y: 0.94, duration: 100, mode: EASE, onComplete: () => this.dialogLayout.set_scale(1, 1)});
            close.apply(this, args);
        });
        this.ways.overrideMethod(Dialog.prototype, 'addButton', add => function (...args) {
            const button = add.apply(this, args);
            spring(button, 1.04);
            return button;
        });
        // GNOME puts a menu right at the side of the screen when its sign is there.
        this.ways.overrideMethod(BoxPointer.prototype, '_reposition', place => function (area) {
            place.call(this, area);
            const {x, width} = this._workArea, by = SIDE * env.unit;
            area.set_origin(Math.max(Math.min(area.x1, x + width - by - area.get_width()), x + by), area.y1);
        });
        this.unwatch = env.watch(() => this.color());
        this.mode = Main.sessionMode.connect('updated', () => {
            const was = [...this.dressed.values()];
            was.forEach(d => d.undress());
            this.dressed.clear();
            this.color();
            // A question may have been open all the while.
            was.forEach(d => d.again?.());
        });
        this.color();
    }

    keep(actor, glass, again) {
        // What both lie in may go first and take the glass along.
        let there = true;
        glass.connect('destroy', () => (there = false));
        const id = actor.connect('destroy', () => {
            this.dressed.delete(actor);
            if (there)
                glass.destroy();
        });
        this.dressed.set(actor, {glass, again, undress() {
            actor.disconnect(id);
            if (there)
                glass.destroy();
        }});
    }

    // A menu lays out nothing but what is in it, so its glass lies beside it and does as it does.
    menu = pointer => {
        const parent = pointer.get_parent();
        if (!this.dressed.has(pointer)) {
            const quick = pointer.bin.child?.has_style_class_name('quick-settings');
            const glass = glassUnder(pointer, parent, this.locked ? 'night' : 'menu', quick ? 28 : 12, true);
            MOVES.forEach(p => pointer.bind_property(p, glass, p, GObject.BindingFlags.SYNC_CREATE));
            this.keep(pointer, glass);
        }
        parent.set_child_below_sibling(this.dressed.get(pointer).glass, pointer);
    };

    dialog = layout => {
        const {_dialog: actor} = layout;
        if (this.dressed.has(actor))
            return;
        this.keep(actor, glassUnder(actor, layout, this.locked ? 'night' : 'dialog', 26.5), () => this.dialog(layout));
    };

    get locked() {
        return Main.sessionMode.isLocked || Main.sessionMode.isGreeter;
    }

    color() {
        // There is only white writing on the lock and login screens.
        const dark = env.dark || this.locked;
        Main.uiGroup.add_style_class_name('linacos-on');
        Main.uiGroup.remove_style_class_name(dark ? 'linacos-light' : 'linacos-dark');
        Main.uiGroup.add_style_class_name(dark ? 'linacos-dark' : 'linacos-light');
    }

    destroy() {
        Main.sessionMode.disconnect(this.mode);
        this.unwatch();
        this.ways.clear();
        this.dressed.forEach(d => d.undress());
        for (const name of ['linacos-on', 'linacos-light', 'linacos-dark'])
            Main.uiGroup.remove_style_class_name(name);
    }
}
