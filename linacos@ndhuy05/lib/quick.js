// The switches of GNOME's own quick settings. They already know the state of everything, in the
// person's language, so ours only show them in another form.
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {Ornament} from 'resource:///org/gnome/shell/ui/popupMenu.js';

import {env} from './env.js';

const home = () => Main.panel.statusArea.quickSettings;
const items = name => home()?.[name]?.quickSettingsItems ?? [];
const network = kind => items('_network').find(t => t.constructor.name === kind);

/** Presses one of GNOME's switches. */
export function flip(toggle) {
    if (toggle.toggle_mode)
        toggle.checked = !toggle.checked;
    toggle.emit('clicked', 1);
}

/** Light or dark. The switch only knows Ubuntu's icons: it puts them back, or leaves older apps as they were. */
export function flipDark() {
    const {desktop} = env, icons = desktop.get_string('icon-theme');
    flip(quick.dark);
    if (icons.startsWith('Yaru'))
        return;
    desktop.set_string('icon-theme', icons);
    const apps = desktop.get_string('gtk-theme').replace(/-dark$/, '');
    if (apps.startsWith('Yaru'))
        desktop.set_string('gtk-theme', desktop.get_string('color-scheme') === 'prefer-dark' ? `${apps}-dark` : apps);
}

export const quick = {
    /** GNOME loads them a moment after it starts. */
    get ready() {
        return Boolean(home()?._backgroundApps);
    },
    get indicators() {
        return home()?._indicators;
    },
    get wifi() {
        return network('NMWirelessToggle');
    },
    get wired() {
        return network('NMWiredToggle');
    },
    get bluetooth() {
        return items('_bluetooth')[0];
    },
    get focus() {
        return items('_doNotDisturb')[0];
    },
    get night() {
        return items('_nightLight')[0];
    },
    get dark() {
        return items('_darkMode')[0];
    },
    get power() {
        return items('_powerProfiles')[0];
    },
    get sound() {
        return items('_volumeOutput')[0];
    },
    get light() {
        return items('_brightness')[0];
    },
    get battery() {
        const proxy = items('_system')[0]?.powerToggle?._proxy;
        return proxy?.IsPresent ? proxy : null;
    },
    /** The players of music and video that run. */
    get players() {
        return this.music?.players ?? [];
    },
    /** Tells when players come and go. */
    get music() {
        return Main.panel.statusArea.dateMenu?._messageList?._messageView?._mediaSource;
    },
    /** Has the networks in reach looked up again for as long as `on`. */
    look(on) {
        this.wifi?.[on ? '_startScanning' : '_stopScanning']?.();
    },
    /** How much energy to use, as {name, icon, active, join}. */
    get profiles() {
        const items = this.power?._profileItems;
        return [['balanced', 'Automatic', 'auto'], ['power-saver', 'Low Power', 'low'], ['performance', 'High Power', 'high']].filter(([id]) => items?.has(id))
            .map(([id, name, icon]) => ({name, icon, active: id === this.power._proxy.ActiveProfile, join: () => items.get(id).activate(null)}));
    },
    /** The networks in reach, the best first, as {name, active, known, secure, bars, join}. `bars` is up to 3. */
    get networks() {
        return [...this.wifi?._items?.values() ?? []].flatMap(device => [...device._itemSorter ?? []].filter(i => i.visible && i.network.name).map(i => ({
            name: i.network.name, active: i.network.is_active, known: i.network.is_active || i.network.hasConnections(),
            secure: i.network.secure, bars: [20, 40, 80].filter(v => i.network.signal_strength >= v).length, join: () => i.activate(null),
        })));
    },
    /** Bluetooth devices that were paired, as {name, icon, active, join}. */
    get devices() {
        return [...this.bluetooth?._deviceItems?.values() ?? []].filter(i => i.visible).map(i => ({
            name: i._device.alias, icon: i._device.icon ? `${i._device.icon}-symbolic` : undefined, active: i._device.connected, join: () => i.activate(null),
        }));
    },
    /** Where sound can come out, as {name, icon, active, join}. */
    get outputs() {
        return [...this.sound?._deviceItems?.values() ?? []].map(i => ({
            name: i.label.text, icon: i._icon?.gicon?.to_string(), active: i._ornament === Ornament.CHECK, join: () => i.activate(null),
        }));
    },
    /** Hides what GNOME keeps in the bar, except what tells that something listens or watches. */
    strip() {
        const kept = ['_remoteAccess', '_camera', '_volumeInput', '_location'].map(n => home()[n]);
        const box = this.indicators;
        const taken = new Map(box.get_children().map((child, i) => [child, i]).filter(([child]) => !kept.includes(child)));
        // Another extension may take its own away meanwhile.
        const ids = [...taken.keys()].map(child => [child, child.connect('destroy', () => taken.delete(child))]);
        taken.forEach((_, child) => box.remove_child(child));
        return () => {
            ids.forEach(([child, id]) => taken.has(child) && child.disconnect(id));
            taken.forEach((i, child) => box.insert_child_at_index(child, i));
        };
    },
};
