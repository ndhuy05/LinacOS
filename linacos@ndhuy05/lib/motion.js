// How things move. Panels and windows come in one piece and stop where they belong. Only what is
// pressed or dragged runs a little past that.
import Graphene from 'gi://Graphene';
import St from 'gi://St';

const PAST = [new Graphene.Point({x: 0.25, y: 1.25}), new Graphene.Point({x: 0.5, y: 1})];

/** Whether the person wants things to move. */
export const moves = () => St.Settings.get().enable_animations;

/** Has what is already on its way swing. Not for `opacity`, which would run over. */
export const swing = (actor, ...names) => names.forEach(n => actor.get_transition(n)?.set_cubic_bezier_progress(...PAST));

/**
 * Another screen may lie beside this one. Keeps an actor that comes in over the right side of its own
 * off that, with `edge()` as where the side is, seen from where the actor rests. With `always` also
 * what moves inside of it.
 */
export function fence(actor, edge, always = false) {
    const cut = () => {
        const {translation_x: x, height} = actor;
        if (always || x > 0)
            actor.set_clip(-99, -99, Math.max(edge() - x + 99, 0), height + 198);
        else
            actor.remove_clip();
    };
    cut();
    return actor.connect('notify::translation-x', cut);
}

/** Has a button swell while it is pressed. */
export function spring(button, by = 1.06) {
    button.set_pivot_point(0.5, 0.5);
    button.connect('notify::pressed', () => {
        const to = button.pressed ? by : 1;
        button.ease({scale_x: to, scale_y: to, duration: button.pressed ? 120 : 320});
        swing(button, 'scale-x', 'scale-y');
    });
}
