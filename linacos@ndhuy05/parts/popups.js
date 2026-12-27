// Glass under what GNOME itself pops up: its menus and its questions. The writing on them is in
// stylesheet.css.
import Clutter from 'gi://Clutter';
import GObject from 'gi://GObject';
import {InjectionManager} from 'resource:///org/gnome/shell/extensions/extension.js';
import {BoxPointer} from 'resource:///org/gnome/shell/ui/boxpointer.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {ModalDialog} from 'resource:///org/gnome/shell/ui/modalDialog.js';

import {env} from '../lib/env.js';
import {glassUnder} from '../lib/glass.js';
import {closeSheet} from '../lib/sheet.js';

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
            dialog(this.dialogLayout);
            return open.apply(this, args);
        });
        this.unwatch = env.watch(() => this.color());
        this.color();
    }

    keep(actor, glass) {
        // What both lie in may go first and take the glass along.
        let there = true;
        glass.connect('destroy', () => (there = false));
        const id = actor.connect('destroy', () => {
            this.dressed.delete(actor);
            if (there)
                glass.destroy();
        });
        this.dressed.set(actor, {glass, undress() {
            actor.disconnect(id);
            if (there)
                glass.destroy();
        }});
    }

    // A menu lays out nothing but what is in it, so its glass lies beside it and does as it does.
    menu = pointer => {
        const parent = pointer.get_parent();
        if (!this.dressed.has(pointer)) {
            const glass = glassUnder(pointer, parent, 'menu', 12);
            glass.add_constraint(new Clutter.BindConstraint({source: pointer, coordinate: Clutter.BindCoordinate.SIZE}));
            MOVES.forEach(p => pointer.bind_property(p, glass, p, GObject.BindingFlags.SYNC_CREATE));
            this.keep(pointer, glass);
        }
        parent.set_child_below_sibling(this.dressed.get(pointer).glass, pointer);
    };

    dialog = layout => {
        const {_dialog: actor} = layout;
        if (this.dressed.has(actor))
            return;
        this.keep(actor, glassUnder(actor, layout, 'dialog', 26.5));
    };

    color() {
        Main.uiGroup.add_style_class_name('linacos-on');
        Main.uiGroup.remove_style_class_name(env.dark ? 'linacos-light' : 'linacos-dark');
        Main.uiGroup.add_style_class_name(env.dark ? 'linacos-dark' : 'linacos-light');
    }

    destroy() {
        this.unwatch();
        this.ways.clear();
        this.dressed.forEach(d => d.undress());
        for (const name of ['linacos-on', 'linacos-light', 'linacos-dark'])
            Main.uiGroup.remove_style_class_name(name);
    }
}
