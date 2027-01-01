// Glass under what GNOME itself pops up: its menus, its questions, its rows to choose from and its
// screenshot tool. The writing on them is in stylesheet.css.
import GObject from 'gi://GObject';
import {InjectionManager} from 'resource:///org/gnome/shell/extensions/extension.js';
import {AppSwitcherPopup} from 'resource:///org/gnome/shell/ui/altTab.js';
import {BoxPointer} from 'resource:///org/gnome/shell/ui/boxpointer.js';
import {CloseDialog} from 'resource:///org/gnome/shell/ui/closeDialog.js';
import {Dialog} from 'resource:///org/gnome/shell/ui/dialog.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {ModalDialog, State} from 'resource:///org/gnome/shell/ui/modalDialog.js';
import {SwitcherPopup} from 'resource:///org/gnome/shell/ui/switcherPopup.js';
import {WorkspaceSwitcherPopup} from 'resource:///org/gnome/shell/ui/workspaceSwitcherPopup.js';

import {EASE, LEAVE, SIDE} from '../lib/draw.js';
import {env} from '../lib/env.js';
import {Glass, glassUnder} from '../lib/glass.js';
import {spring} from '../lib/motion.js';
import {closeSheet} from '../lib/sheet.js';

const MOVES = ['visible', 'opacity', 'pivot-point', 'scale-x', 'scale-y', 'translation-x', 'translation-y'];

export class Popups {
    constructor() {
        // What has glass, with how to take it away again.
        this.dressed = new Map();
        this.ways = new InjectionManager();
        const {menu, dialog, row, previews, dots} = this;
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
            layout.set_scale(0.92, 0.92);
            layout.ease({scale_x: 1, scale_y: 1, duration: 260, mode: EASE});
            return opens;
        });
        this.ways.overrideMethod(ModalDialog.prototype, 'close', close => function (...args) {
            // Some are used again, maybe without LinacOS.
            this.dialogLayout.ease({scale_x: 0.96, scale_y: 0.96, duration: 100, mode: LEAVE, onComplete: () => this.dialogLayout.set_scale(1, 1)});
            close.apply(this, args);
        });
        this.ways.overrideMethod(Dialog.prototype, 'addButton', add => function (...args) {
            const button = add.apply(this, args);
            spring(button, 1.04);
            return button;
        });
        // The question about an app that hangs lies on its window and is not a modal one.
        this.ways.overrideMethod(CloseDialog.prototype, '_initDialog', init => function () {
            init.call(this);
            dialog(this._dialog);
        });
        // GNOME darkens the lowest thing in that window, which is our glass behind its side list.
        for (const name of ['_addWindowEffect', '_removeWindowEffect']) {
            this.ways.overrideMethod(CloseDialog.prototype, name, change => function () {
                const actor = this._window.get_compositor_private(), lowest = actor.get_first_child(), ours = lowest instanceof Glass;
                if (ours)
                    actor.set_child_above_sibling(lowest, null);
                change.call(this);
                if (ours)
                    actor.set_child_below_sibling(lowest, null);
            });
        }
        this.ways.overrideMethod(SwitcherPopup.prototype, 'show', show => function (...args) {
            const shown = show.apply(this, args);
            // It is over already when its keys are up again.
            if (shown && this._haveModal)
                row(this);
            return shown;
        });
        this.ways.overrideMethod(AppSwitcherPopup.prototype, '_createThumbnails', create => function () {
            create.call(this);
            previews(this);
        });
        this.ways.overrideMethod(WorkspaceSwitcherPopup.prototype, 'display', display => function (...args) {
            dots(this);
            display.apply(this, args);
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
        this.camera();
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

    // These lay out nothing but what is in them, so the glass lies beside and does as they do.
    beside(actor, shape, make, r) {
        const parent = actor.get_parent();
        if (!this.dressed.has(actor)) {
            const glass = glassUnder(shape, parent, this.locked ? 'night' : make, r);
            MOVES.forEach(p => actor.bind_property(p, glass, p, GObject.BindingFlags.SYNC_CREATE));
            this.keep(actor, glass);
        }
        parent.set_child_below_sibling(this.dressed.get(actor).glass, actor);
    }

    menu = pointer => {
        // The keyboard on the screen stays as GNOME draws it.
        if (pointer.has_style_class_name('keyboard-subkeys-boxpointer'))
            return;
        const quick = pointer.bin.child?.has_style_class_name('quick-settings');
        this.beside(pointer, pointer, 'menu', quick ? 28 : 12);
    };

    dialog = layout => {
        const {_dialog: actor} = layout;
        if (this.dressed.has(actor))
            return;
        const glass = glassUnder(actor, layout, this.locked ? 'night' : 'dialog', 26.5);
        // The question about an app that hangs grows and fades by itself.
        MOVES.forEach(p => actor.bind_property(p, glass, p, GObject.BindingFlags.SYNC_CREATE));
        this.keep(actor, glass, () => this.dialog(layout));
    };

    // What is chosen from with keys: parts of the desktop, keyboards or screens.
    row = popup => {
        const {_switcherList: list} = popup;
        if (!list)
            return;
        list.add_style_class_name('linacos-row');
        this.beside(popup, list, 'menu', 28);
    };

    // The windows of the app that is chosen in such a row.
    previews = popup => {
        const {_thumbnails: list} = popup, parent = popup.get_parent();
        list.add_style_class_name('linacos-row');
        const glass = glassUnder(list, parent, 'menu', 28);
        const fade = () => (glass.opacity = popup.opacity * list.opacity / 255);
        [popup, list].forEach(a => a.connectObject('notify::opacity', fade, glass));
        fade();
        this.keep(list, glass);
        parent.set_child_below_sibling(glass, popup);
    };

    // The dots that tell which desktop this is, right above the Dock.
    dots = popup => {
        for (const one of popup) {
            const {_list: list} = one, [{primary, index}] = one.get_constraints();
            if (this.dressed.has(list))
                continue;
            // In a picture of its own, glass would see nothing of the screen.
            one.offscreen_redirect = 0;
            this.keep(list, glassUnder(list, one, 'menu', 17));
            const {monitors, primaryIndex} = Main.layoutManager, on = primary ? primaryIndex : index;
            const free = Main.layoutManager.getWorkAreaForMonitor(on);
            one.translation_y = free.y + free.height - monitors[on].y - monitors[on].height;
        }
    };

    camera() {
        const {_panel: panel} = Main.screenshotUI, glass = glassUnder(panel, panel.get_parent(), 'night', 32);
        panel.bind_property('opacity', glass, 'opacity', GObject.BindingFlags.SYNC_CREATE);
        this.keep(panel, glass, () => this.camera());
    }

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
