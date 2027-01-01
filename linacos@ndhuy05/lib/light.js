// The brightness of screens on a cable, which GNOME cannot change. The program ddcutil can, where it is installed.
import Gio from 'gi://Gio';

let known = new Map();

/** Which bus belongs to which screen, from what `ddcutil detect --brief` says. The names are those of GNOME. */
export const buses = said => new Map([...said.matchAll(/^Display \d+\n\s+I2C bus:\s+\/dev\/i2c-(\d+)\n\s+DRM connector:\s+card\d+-(\S+)/gm)]
    .map(([, bus, name]) => [name.replace(/^HDMI-[AB]-/, 'HDMI-'), bus]));

/** The value and the highest one, from what `ddcutil getvcp 10 --brief` says. */
export const level = said => /^VCP 10 C (\d+) (\d+)/m.exec(said)?.slice(1).map(Number) ?? null;

/** After screens were plugged in or out they may be on other buses. */
export const forget = () => known.clear();

function ask(done, ...words) {
    try {
        // Some screens never answer.
        const run = Gio.Subprocess.new(['timeout', '-k', '1', '10', 'ddcutil', ...words, '--brief'], Gio.SubprocessFlags.STDOUT_PIPE | Gio.SubprocessFlags.STDERR_SILENCE);
        run.communicate_utf8_async(null, null, (_, res) => {
            let said = '';
            try {
                said = run.communicate_utf8_finish(res)[1];
            } catch (e) {
                console.debug(`LinacOS: ddcutil: ${e.message}`);
            }
            done(said);
        });
    } catch {
        done('');
    }
}

/** Tells `done` how bright the screen `name` is, from 0 to 1, and how to `set` that. Null if it cannot be changed. */
export function dial(name, done) {
    const read = () => {
        const bus = known.get(name);
        if (!bus) {
            done(null);
            return;
        }
        ask(said => {
            const now = level(said);
            if (!now?.[1]) {
                // It may be on another bus by now.
                known.delete(name);
                done(null);
                return;
            }
            let busy = false, next = null;
            // A screen takes a tenth of a second for each, so what a drag asks for meanwhile is left out.
            const send = () => {
                if (busy || next === null)
                    return;
                busy = true;
                const value = String(next);
                next = null;
                ask(() => {
                    busy = false;
                    send();
                }, 'setvcp', '10', value, '--bus', bus, '--noverify');
            };
            done({value: now[0] / now[1], set(value) {
                next = Math.round(value * now[1]);
                send();
            }});
        }, 'getvcp', '10', '--bus', bus);
    };
    if (known.has(name)) {
        read();
        return;
    }
    ask(said => {
        known = buses(said);
        // Searching takes seconds, so one that it did not find is not searched for again. Without the program it says nothing.
        if (said && !known.has(name))
            known.set(name, null);
        read();
    }, 'detect');
}
