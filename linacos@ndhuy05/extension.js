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
import {Dock} from './parts/dock.js';
import {openFinder, stopFinder} from './parts/finder.js';
import {Gnome} from './parts/gnome.js';
import {openMission, Swipe} from './parts/mission.js';
import {Banners, openNotes} from './parts/notes.js';
import {Popups} from './parts/popups.js';
import {Switcher} from './parts/switcher.js';

export default class LinacOS extends Extension {
    enable() {
        env.start(this);
        startGlass();
        startApps();
        try {
            this.gnome = new Gnome(this);
            this.bar = new Bar(this);
            this.dock = new Dock(this);
            this.level = new Level();
            this.banners = new Banners();
            this.popups = new Popups();
            this.switcher = new Switcher();
            this.swipe = new Swipe(this);
        } catch (e) {
            // GNOME does not clean up after a failed start, and half a shell is worse than none.
            this.disable();
            throw e;
        }
    }

    disable() {
        closeSheet(0);
        for (const part of ['swipe', 'switcher', 'popups', 'banners', 'level', 'dock', 'bar', 'gnome']) {
            this[part]?.destroy();
            this[part] = null;
        }
        stopFinder();
        stopTimers();
        stopTyping();
        stopApps();
        stopGlass();
        env.stop();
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
