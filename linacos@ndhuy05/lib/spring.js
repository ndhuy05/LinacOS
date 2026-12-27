/** A spring with `omega` as its pace and `zeta` as its damping; 1 does not swing. */
export class Spring {
    constructor(x, omega, zeta) {
        Object.assign(this, {x, v: 0, end: x, omega, zeta});
    }

    to(end) {
        this.end = end;
    }

    jump(x) {
        Object.assign(this, {x, v: 0, end: x});
    }

    get still() {
        return this.x === this.end && this.v === 0;
    }

    /** Moves on by `dt` seconds. False once it rests. */
    step(dt) {
        const n = Math.max(1, Math.ceil(dt * 240));
        for (let i = 0; i < n; i++) {
            this.v += (this.omega ** 2 * (this.end - this.x) - 2 * this.zeta * this.omega * this.v) * dt / n;
            this.x += this.v * dt / n;
        }
        const span = Math.max(Math.abs(this.end), 1);
        if (Math.abs(this.end - this.x) < 0.0005 * span && Math.abs(this.v) < 0.01 * span)
            this.jump(this.end);
        return !this.still;
    }
}
