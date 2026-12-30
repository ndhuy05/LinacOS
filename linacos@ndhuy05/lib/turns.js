const WIDE = 60, WITHIN_MS = 600, MANY = 4;

/** Tells from where the pointer is whether a hand shakes it: it turns back often, after some way each time. */
export class Turns {
    constructor() {
        this.times = [];
    }

    add(x, now) {
        this.last ??= this.from = x;
        const way = Math.sign(x - this.last);
        if (way && way !== this.way) {
            if (Math.abs(this.last - this.from) >= WIDE)
                this.times.push(now);
            this.from = this.last;
            this.way = way;
        }
        this.last = x;
        this.times = this.times.filter(t => now - t < WITHIN_MS);
        return this.times.length >= MANY;
    }
}
