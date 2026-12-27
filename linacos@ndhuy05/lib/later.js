// Timers that end with the extension.
const pending = new Set();

/** Calls `f` in `ms`, unless the returned function is called before. */
export function later(ms, f) {
    const id = setTimeout(() => {
        pending.delete(id);
        f();
    }, ms);
    pending.add(id);
    return () => {
        clearTimeout(id);
        pending.delete(id);
    };
}

export function stopTimers() {
    pending.forEach(id => clearTimeout(id));
    pending.clear();
}
