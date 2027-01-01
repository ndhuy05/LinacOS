// What GNOME would open itself, sent to our parts: its keys, gestures and hot corner included.
import Gio from 'gi://Gio';
import GObject from 'gi://GObject';
import Shell from 'gi://Shell';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {ExtensionState} from 'resource:///org/gnome/shell/misc/extensionUtils.js';
import {ControlsState} from 'resource:///org/gnome/shell/ui/overviewControls.js';
import {InjectionManager} from 'resource:///org/gnome/shell/extensions/extension.js';

import {env} from '../lib/env.js';

const OTHER_DOCK = 'ubuntu-dock@ubuntu.com';
const {NORMAL, OVERVIEW, POPUP} = Shell.ActionMode;

export class Gnome {
    constructor(shell) {
        this.shell = shell;
        this.ways = new InjectionManager();
        const to = (object, name, f) => this.ways.overrideMethod(object, name, () => f);
        to(Main.overview, 'show', state => state === ControlsState.APP_GRID ? shell.apps() : shell.mission());
        to(Main.overview, 'toggle', () => shell.mission());
        to(Main.overview, 'showApps', () => shell.apps());
        to(Main.overview, 'focusSearch', () => shell.search());
        to(Main.panel, 'toggleCalendar', () => shell.notes());
        to(Main.panel, 'toggleQuickSettings', () => shell.control());
        // GNOME opens its overview when a person logs in. It is already on its way there when this
        // comes too late for the first line.
        Main.layoutManager._startInOverview = false;
        this.started = Main.layoutManager.connect('startup-complete', () => Main.overview.hide());
        if (!Main.layoutManager._startingUp)
            Main.overview.hide();
        this.key = GObject.signal_handler_find(global.display, {signalId: 'overlay-key'});
        if (this.key)
            GObject.signal_handler_block(global.display, this.key);
        const keyboard = new Gio.Settings({schema_id: 'org.gnome.desktop.a11y.keyboard'});
        // With sticky keys it is only the first key of a shortcut.
        this.own = global.display.connect('overlay-key', () => keyboard.get_boolean('stickykeys-enable') || shell.search());
        Main.wm.allowKeybinding('overlay-key', NORMAL | OVERVIEW | POPUP);
        if (Main.overview._swipeTracker)
            Main.overview._swipeTracker.enabled = false;
        // Two Docks would be one too many.
        if (Main.extensionManager.lookup(OTHER_DOCK)?.enabled) {
            env.settings.set_boolean('other-dock', true);
            Main.extensionManager.disableExtension(OTHER_DOCK);
        }
    }

    // Only when a person turns LinacOS off or removes it, not when the screen locks.
    giveBack() {
        const {uuid} = this.shell, {settings} = env;
        if (Main.extensionManager.lookup(uuid)?.state !== ExtensionState.DEACTIVATING || !settings.get_boolean('other-dock'))
            return;
        // GNOME is in the middle of going through its extensions.
        setTimeout(() => {
            // LinacOS is there again after a reload.
            if (env.settings)
                return;
            settings.set_boolean('other-dock', false);
            Main.extensionManager.enableExtension(OTHER_DOCK);
        }, 0);
    }

    destroy() {
        this.giveBack();
        Main.layoutManager.disconnect(this.started);
        this.ways.clear();
        global.display.disconnect(this.own);
        if (this.key)
            GObject.signal_handler_unblock(global.display, this.key);
        Main.wm.allowKeybinding('overlay-key', NORMAL | OVERVIEW);
        if (Main.overview._swipeTracker)
            Main.overview._swipeTracker.enabled = true;
    }
}
