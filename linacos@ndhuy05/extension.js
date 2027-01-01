import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';

import {startApps, stopApps} from './lib/apps.js';
import {env} from './lib/env.js';
import {startGlass, stopGlass} from './lib/glass.js';
import {stopTimers} from './lib/later.js';
import {closeSheet, openSheet} from './lib/sheet.js';
import {everyWindow, stopTyping, windowsOf} from './lib/windows.js';
import {openAbout} from './parts/about.js';
import {Bar} from './parts/bar.js';
import {Level, openControl} from './parts/control.js';
import {Docks} from './parts/dock.js';
import {openFinder, stopFinder} from './parts/finder.js';
import {Frost} from './parts/frost.js';
import {Gnome} from './parts/gnome.js';
import {Lock} from './parts/lock.js';
import {openMission, Swipe} from './parts/mission.js';
import {Banners, openNotes} from './parts/notes.js';
import {Popups} from './parts/popups.js';
import {Shake} from './parts/shake.js';
import {Shots} from './parts/shots.js';
import {Switcher} from './parts/switcher.js';
import {Windows} from './parts/windows.js';

export default class LinacOS extends Extension {
    enable() {
        this.on = true;
        // GNOME does not turn extensions off at logout. It crashes when our glass outlives the windows.
        this.end = Main.layoutManager.uiGroup.connect('destroy', () => this.disable());
        env.start(this);
        startGlass();
        try {
            this.popups = new Popups();
            // Before the lock screen hears of it, which wears the bar that the desktop takes off.
            this.mode = Main.sessionMode.connect('updated', () => {
                try {
                    this.#turn();
                } catch (e) {
                    console.error(e);
                    this.disable();
                }
            });
            this.lock = new Lock();
            this.#turn();
        } catch (e) {
            // GNOME does not clean up after a failed start, and half a shell is worse than none.
            this.disable();
            throw e;
        }
    }

    // The lock and login screens have nothing of the desktop.
    #turn() {
        const {isLocked, isGreeter} = Main.sessionMode;
        if (isLocked || isGreeter)
            this.#stop();
        else
            this.#start();
    }

    #start() {
        if (this.running)
            return;
        this.running = true;
        startApps();
        this.gnome = new Gnome(this);
        this.frost = new Frost();
        this.bar = new Bar(this);
        this.dock = new Docks(this);
        this.level = new Level();
        this.banners = new Banners();
        this.switcher = new Switcher();
        this.swipe = new Swipe(this);
        this.windows = new Windows();
        this.shots = new Shots();
        this.shake = new Shake();
    }

    #stop() {
        if (!this.running)
            return;
        this.running = false;
        this.#end(() => closeSheet(0));
        for (const part of ['shake', 'shots', 'windows', 'swipe', 'switcher', 'banners', 'level', 'dock', 'bar', 'frost', 'gnome']) {
            this.#end(() => this[part]?.destroy());
            this[part] = null;
        }
        [stopFinder, stopTimers, stopTyping, stopApps].forEach(stop => this.#end(stop));
    }

    // One part that fails must not keep the others alive.
    #end(stop) {
        try {
            stop();
        } catch (e) {
            console.error(e);
        }
    }

    disable() {
        if (!this.on)
            return;
        this.on = false;
        Main.layoutManager.uiGroup.disconnect(this.end);
        if (this.mode)
            Main.sessionMode.disconnect(this.mode);
        this.mode = 0;
        this.#stop();
        [() => this.lock?.destroy(), () => this.popups?.destroy(), stopGlass, () => env.stop()].forEach(stop => this.#end(stop));
        this.lock = this.popups = null;
    }

    // What the menus and the bar ask for.
    others = app => everyWindow().filter(w => !windowsOf(app).includes(w));
    everyone = () => everyWindow();
    quit = () => Main.extensionManager.disableExtension(this.uuid);

    // Opens a part, or closes it when it is the one that is open.
    #toggle(name, open) {
        const was = openSheet()?.name === name;
        closeSheet(was ? undefined : 0);
        if (!was)
            open(this);
    }

    about = () => this.#toggle('about', openAbout);
    apps = () => this.#toggle('apps', shell => openFinder(shell, true));
    control = () => this.#toggle('control', openControl);
    mission = () => {
        if (openSheet()?.name === 'mission')
            openSheet().leave();
        else
            this.#toggle('mission', openMission);
    };
    notes = () => this.#toggle('notes', openNotes);
    search = () => this.#toggle('search', shell => openFinder(shell, false));
}
