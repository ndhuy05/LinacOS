// What every part looks at: the settings, light or dark, and the scale of the screen.
import Gio from 'gi://Gio';
import St from 'gi://St';

const watchers = new Set();
let signals = [];

export const env = {
    dir: null, settings: null, desktop: null, dark: false, solid: 0.5, unit: 1,

    start(extension) {
        this.dir = extension.path;
        this.settings = extension.getSettings();
        this.desktop = new Gio.Settings({schema_id: 'org.gnome.desktop.interface'});
        const scale = St.ThemeContext.get_for_stage(global.stage);
        const on = (o, name, f = () => this.read()) => signals.push([o, o.connect(name, f)]);
        on(this.settings, 'changed', (_, key) => {
            // The glass alone needs nothing but another picture, or its slider would stutter.
            if (key !== 'glass')
                return this.read();
            this.solid = this.settings.get_double('glass');
            global.stage.queue_redraw();
        });
        on(this.desktop, 'changed::color-scheme');
        on(scale, 'notify::scale-factor');
        this.scale = scale;
        this.read();
    },

    read() {
        this.dark = this.desktop.get_string('color-scheme') === 'prefer-dark';
        this.solid = this.settings.get_double('glass');
        this.unit = this.scale.scale_factor;
        for (const f of watchers)
            f();
    },

    /** Calls `f` on every change until the returned function is called. */
    watch(f) {
        watchers.add(f);
        return () => watchers.delete(f);
    },

    stop() {
        signals.forEach(([o, id]) => o.disconnect(id));
        signals = [];
        watchers.clear();
        this.settings = this.desktop = this.scale = null;
    },
};
