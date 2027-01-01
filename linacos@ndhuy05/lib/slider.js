// Lines to drag, tied to what GNOME can change.
import GObject from 'gi://GObject';
import {Slider} from 'resource:///org/gnome/shell/ui/slider.js';

import {put, rect} from './draw.js';
import {dial} from './light.js';
import {Mover} from './mover.js';
import {quick} from './quick.js';
import {Spring} from './spring.js';

const twoWay = GObject.BindingFlags.BIDIRECTIONAL | GObject.BindingFlags.SYNC_CREATE;

export function track(parent, value, from, to, y, name) {
    const s = put(new Slider(value), rect(from, y - 12, to - from, 24), parent);
    s.accessible_name = name;
    // It swells while it is dragged.
    const size = new Spring(1, 26, 0.7);
    const mover = new Mover(s, dt => {
        const moving = size.step(dt);
        s._barLevelHeight = s.get_theme_node().get_length('-barlevel-height') * size.x;
        s.queue_repaint();
        return moving;
    });
    const swell = to => {
        size.to(to);
        mover.go();
    };
    s.connect('drag-begin', () => swell(2));
    s.connect('drag-end', () => swell(1));
    s.connect('destroy', () => mover.stop());
    return s;
}

export function tie(slider, source) {
    const ties = ['maximum-value', 'overdrive-start', 'value'].map(p => source.bind_property(p, slider, p, twoWay));
    let held = false;
    for (const what of ['drag-begin', 'drag-end']) {
        slider.connect(what, () => {
            held = what === 'drag-begin';
            source.emit(what);
        });
    }
    slider.connect('destroy', () => {
        ties.forEach(t => t.unbind());
        // The screen may lock in the middle of a drag, and GNOME would wait for its end.
        if (held)
            source.emit('drag-end');
    });
}

/** Has `make(value)` draw a slider in `parent` for how bright the screen `on` is, or calls `none`. */
export function brightness(parent, on, make, none) {
    // GNOME has one slider for the screens it can change, whichever one this is.
    const screens = global.backend.get_monitor_manager().get_logical_monitors().find(l => l.get_number() === on)?.get_monitors() ?? [];
    if (screens.some(s => s.get_backlight())) {
        if (quick.light?.visible)
            tie(make(0), quick.light.slider);
        else
            none();
        return;
    }
    let there = true;
    parent.connect('destroy', () => (there = false));
    dial(screens[0]?.get_connector(), found => {
        if (!there)
            return;
        if (!found) {
            none();
            return;
        }
        const s = make(found.value);
        s.connect('notify::value', () => found.set(s.value));
    });
}
