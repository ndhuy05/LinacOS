// Sums typed into Spotlight.

const DEEPEST = 100;

/** The result of `text`, or null when it is not a sum or just a number. */
export function evaluate(text) {
    const s = text.trim().replace(/=+$/, '').replace(/\s/g, '').replaceAll('×', '*').replaceAll('÷', '/');
    if (!/^.+[-+*/^%]/.test(s) || !/\d/.test(s))
        return null;
    let i = 0, depth = 0;
    const take = set => i < s.length && set.includes(s[i]) ? s[i++] : '';
    const nested = f => {
        if (++depth > DEEPEST)
            throw new Error('too deep');
        const v = f();
        depth--;
        return v;
    };
    const atom = () => {
        if (take('(')) {
            const v = nested(sum);
            if (!take(')'))
                throw new Error('open bracket');
            return v;
        }
        const n = /^(\d+\.?\d*|\.\d+)/.exec(s.slice(i, i + 40));
        if (!n)
            throw new Error('no number');
        i += n[0].length;
        return Number(n[0]);
    };
    const power = () => {
        if (take('-'))
            return -nested(power);
        let v = atom();
        while (take('%'))
            v /= 100;
        return take('^') ? v ** nested(power) : v;
    };
    const product = () => {
        let v = power();
        for (let o; (o = take('*/'));)
            v = o === '*' ? v * power() : v / power();
        return v;
    };
    function sum() {
        let v = product();
        for (let o; (o = take('+-'));)
            v = o === '+' ? v + product() : v - product();
        return v;
    }
    try {
        const v = sum();
        if (i !== s.length || !Number.isFinite(v))
            return null;
        // Whole numbers stay exact unless a fraction went into them. One that is too large for that must not look exact.
        const near = Number(v.toPrecision(!Number.isSafeInteger(v) ? 12 : /[.%/]/.test(s) ? 15 : 17));
        return Math.abs(v) > Number.MAX_SAFE_INTEGER ? near.toExponential() : String(near);
    } catch {
        return null;
    }
}
