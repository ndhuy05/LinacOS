import Clutter from 'gi://Clutter';
import St from 'gi://St';

/** Calls `step(seconds)` on every picture until it returns false. */
export class Mover {
    constructor(actor, step) {
        this.actor = actor;
        this.line = new Clutter.Timeline({actor, duration: 1000, repeat_count: -1});
        this.line.connect('new-frame', () => {
            const {enable_animations: moves, slow_down_factor: slow} = St.Settings.get();
            // With animations off everything is at once where it goes.
            if (!step(moves ? Math.min(this.line.get_delta() / 1000 / slow, 0.1) : 60))
                this.line.stop();
        });
    }

    /** Nothing moves before its actor is on the stage. */
    go() {
        if (this.actor.get_stage() && !this.line.is_playing())
            this.line.start();
    }

    /** For good. */
    stop() {
        this.line.stop();
        this.go = () => {};
    }
}
