// How well a name fits what was typed.

// Vietnamese input turns `downloads` into `dơnloads` and `restart` into `rétart`.
const plain = s => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replaceAll('đ', 'd');

/** Higher is better; null when it does not fit at all. */
export function score(query, name) {
    const q = plain(query.trim()), n = plain(name);
    if (!q)
        return null;
    // Between equals the shorter name wins.
    const short = -Math.min(n.length, 60);
    if (n === q)
        return 1000;
    if (n.startsWith(q))
        return 800 + short;
    const words = n.split(/[^\p{L}\p{N}]+/u).filter(Boolean);
    if (words.some(w => w.startsWith(q)))
        return 600 + short;
    if (q.length > 1 && words.map(w => w[0]).join('').startsWith(q))
        return 500 + short;
    if (q.includes(' ') && q.split(/\s+/).every(part => words.some(w => w.startsWith(part))))
        return 450 + short;
    if (q.length > 1 && n.includes(q))
        return 300 + short;
    if (q.length < 3)
        return null;
    let at = -1;
    for (const c of q) {
        at = n.indexOf(c, at + 1);
        if (at < 0)
            return null;
    }
    return 100 + short;
}

/** The best `max` items as [score, item], best first. */
export function best(query, items, name, max) {
    let out = [];
    for (const item of items) {
        const s = score(query, name(item));
        if (s !== null)
            out.push([s, item]);
    }
    out.sort((a, b) => b[0] - a[0]);
    // Loose fits only help when there is nothing better.
    if (out[0]?.[0] > 200)
        out = out.filter(o => o[0] > 200);
    return out.slice(0, max);
}
