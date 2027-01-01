// The programs: which there are, their icons, and how to start them.
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Shell from 'gi://Shell';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import {env} from './env.js';
import {css, inks, put} from './draw.js';
import {ownIcon} from './signs.js';
import {TILE} from './tile.js';

export const FILES = 'org.gnome.Nautilus.desktop';
const VERSION = 2;
const PLACES = {apps: 'applications-all', downloads: 'folder-download', trash: 'user-trash', full: 'user-trash-full'};
const ready = new Map();
const waiting = new Map();
// Icons that could not be made. Those programs keep their plain one.
const failed = new Set();
let theme = null, worker = null, themed = 0, dir = '';

export const system = () => Shell.AppSystem.get_default();
export const lookup = id => system().lookup_app(id);

/** Every program a person would start, by name. */
export function installed() {
    return system().get_installed()
        .filter(info => info.should_show())
        .map(info => lookup(info.get_id()))
        .filter(Boolean)
        .sort((a, b) => a.get_name().localeCompare(b.get_name()));
}

export function startApps() {
    dir = GLib.build_filenamev([GLib.get_user_cache_dir(), 'linacos']);
    GLib.mkdir_with_parents(dir, 0o700);
    theme = new St.IconTheme();
    const set = () => env.desktop.get_string('icon-theme');
    let last = set();
    themed = theme.connect('changed', () => {
        ready.clear();
        // It also tells of single icons, as after a program is installed.
        if (set() !== last) {
            last = set();
            env.read();
        }
    });
}

export function stopApps() {
    theme.disconnect(themed);
    worker?.force_exit();
    worker = theme = null;
    ready.clear();
    waiting.clear();
    failed.clear();
}

// Another program makes the icons, so that this one never stutters.
function send(line) {
    if (!worker) {
        worker = Gio.Subprocess.new(['gjs', '-m', `${env.dir}/lib/worker.js`], Gio.SubprocessFlags.STDIN_PIPE | Gio.SubprocessFlags.STDOUT_PIPE);
        const mine = worker;
        const out = new Gio.DataInputStream({base_stream: worker.get_stdout_pipe()});
        const read = () => out.read_line_async(GLib.PRIORITY_DEFAULT, null, (_, res) => {
            const [path] = out.read_line_finish_utf8(res);
            if (worker !== mine)
                return;
            if (path === null) {
                worker = null;
                waiting.clear();
                return;
            }
            if (GLib.file_test(path, GLib.FileTest.EXISTS))
                waiting.get(path)?.forEach(show => show(path));
            else
                failed.add(path);
            waiting.delete(path);
            // It is not needed again until new programs come.
            if (!waiting.size) {
                mine.get_stdin_pipe().close(null);
                worker = null;
            } else {
                read();
            }
        });
        read();
    }
    try {
        worker.get_stdin_pipe().write_all(new TextEncoder().encode(`${line}\n`), null);
    } catch (e) {
        console.warn(`LinacOS: the icon helper ended: ${e.message}`);
        worker = null;
        waiting.clear();
    }
}

function tileOf(gicon) {
    const key = gicon.to_string() ?? '';
    if (ready.has(key))
        return ready.get(key);
    const from = theme.lookup_by_gicon(gicon, 256, St.IconLookupFlags.FORCE_SIZE)?.get_filename();
    if (!from || /[\t\n]/.test(from) || !GLib.file_test(from, GLib.FileTest.IS_REGULAR))
        return null;
    const made = Gio.File.new_for_path(from).query_info('time::modified', 0, null).get_attribute_uint64('time::modified');
    const to = `${dir}/${GLib.compute_checksum_for_string(GLib.ChecksumType.SHA1, `${VERSION} ${from} ${made}`, -1)}.png`;
    if (key)
        ready.set(key, [from, to]);
    return [from, to];
}

const chosen = () => !env.desktop.get_string('icon-theme').startsWith('Yaru');
// GNOME fills the gaps of a set from these.
const has = name => {
    const file = theme.lookup_icon(name, 256, 0)?.get_filename(), from = /\/icons\/(Adwaita|gnome|hicolor)\//.exec(file)?.[1];
    return Boolean(file) && (!from || from === env.desktop.get_string('icon-theme'));
};

/** The icon of Apps, Downloads or the trash, from the set the person chose or drawn here. */
export function placeIcon(parent, kind, r, full = false) {
    const name = PLACES[kind === 'trash' && full ? 'full' : kind];
    if (!chosen() || !has(name))
        return ownIcon(parent, kind, r, full);
    const gicon = new Gio.ThemedIcon({name});
    return kind === 'apps' ? appIcon(parent, gicon, r) : put(new St.Icon({icon_size: Math.ceil(r.w * TILE), gicon}), r, parent);
}

/** The icon of a program in `r`, which includes the air around it. */
export function appIcon(parent, app, r, size = r.w) {
    // A program may have no icon at all.
    let gicon = (app?.get_icon ? app.get_icon() : app) ?? new Gio.ThemedIcon({name: 'application-x-executable'});
    // Snaps name a file, which no set could replace. One snap may hold several programs: `libreoffice_writer.desktop`.
    const snap = chosen() && /^\/snap\/([^/]+)\//.exec(gicon.to_string())?.[1];
    const name = snap && [app?.get_id?.().replace('.desktop', '').replace('_', '-'), snap].find(n => n && has(n));
    if (name)
        gicon = new Gio.ThemedIcon({name});
    const tile = tileOf(gicon);
    // Only GNOME can give these the colour of the words beside them.
    if (/-symbolic\.[^/]*$/.test(tile?.[0]))
        return put(new St.Icon({icon_size: Math.ceil(size * TILE), gicon, style: `color: ${css(inks('menu').text)};`}), r, parent);
    const i = new St.Icon({icon_size: Math.ceil(size), gicon});
    if (tile && !failed.has(tile[1])) {
        const [from, to] = tile;
        const show = path => (i.gicon = Gio.FileIcon.new(Gio.File.new_for_path(path)));
        if (GLib.file_test(to, GLib.FileTest.EXISTS)) {
            show(to);
        } else {
            const wait = waiting.get(to) ?? new Set();
            wait.add(show);
            i.connect('destroy', () => wait.delete(show));
            if (!waiting.has(to)) {
                waiting.set(to, wait);
                send(`${from}\t${to}`);
            }
        }
    }
    return put(i, r, parent);
}

/** Opens an address, a folder or a file with whatever is set for it. */
export function open(uri) {
    try {
        Gio.AppInfo.launch_default_for_uri(uri, global.create_app_launch_context(0, -1));
    } catch (e) {
        Main.notifyError(`${Gio.File.new_for_uri(uri).get_basename() ?? uri} could not be opened`, e.message);
    }
}

/** Opens a page of Settings. */
export function settings(panel = '') {
    const app = (panel && lookup(`gnome-${panel}-panel.desktop`)) || lookup('org.gnome.Settings.desktop');
    app?.activate();
}
