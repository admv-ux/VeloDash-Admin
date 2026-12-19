import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * Tell whoever is watching the concierge desk that something new arrived.
 *
 * The queue refreshes itself every thirty seconds and a new order is easy to
 * miss on a screen that is already full, so a new one both sounds and shows.
 * The sound is synthesised rather than loaded from a file: no asset to ship,
 * nothing to 404, and it works the first time the page is opened on a new
 * deploy.
 *
 * Browsers refuse to play anything before the person has interacted with the
 * page, so the chime can simply fail. That is why the visual alert is not a
 * decoration on top of the sound: it is the one that always works, and the
 * hook says plainly whether sound is available so the screen can offer to
 * switch it on.
 */

/** A short two-tone chime, built on the fly. */
function chime(ctx) {
    const now = ctx.currentTime;
    [880, 1320].forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.value = freq;
        const at = now + i * 0.16;
        // Shaped rather than switched: a square-edged tone clicks, and a
        // clicking alert is one people turn off.
        gain.gain.setValueAtTime(0.0001, at);
        gain.gain.exponentialRampToValueAtTime(0.25, at + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.3);
        osc.connect(gain).connect(ctx.destination);
        osc.start(at);
        osc.stop(at + 0.32);
    });
}

export function useNewOrderAlert(ids, { enabled = true } = {}) {
    const seen = useRef(null);
    const ctxRef = useRef(null);
    const [newCount, setNewCount] = useState(0);
    const [soundBlocked, setSoundBlocked] = useState(false);

    const play = useCallback(() => {
        try {
            const Ctor = window.AudioContext || window.webkitAudioContext;
            if (!Ctor) return;
            if (!ctxRef.current) ctxRef.current = new Ctor();
            const ctx = ctxRef.current;
            // Suspended means the browser has not been given a gesture yet.
            if (ctx.state === 'suspended') {
                ctx.resume().then(
                    () => { setSoundBlocked(false); chime(ctx); },
                    () => setSoundBlocked(true),
                );
                return;
            }
            setSoundBlocked(false);
            chime(ctx);
        } catch {
            setSoundBlocked(true);
        }
    }, []);

    useEffect(() => {
        if (!enabled) return;
        const current = new Set(ids);

        // The first load is not news. Everything on screen when the page
        // opened was already there, and announcing all of it teaches people
        // to ignore the alert.
        if (seen.current === null) {
            seen.current = current;
            return;
        }

        const fresh = ids.filter((id) => !seen.current.has(id));
        seen.current = current;
        if (fresh.length === 0) return;

        setNewCount((n) => n + fresh.length);
        play();
    }, [ids, enabled, play]);

    return {
        /** How many have arrived since it was last acknowledged. */
        newCount,
        /** The browser would not let us make a sound. */
        soundBlocked,
        acknowledge: () => setNewCount(0),
        /** Play once on a real click, which is what unblocks the browser. */
        testSound: play,
    };
}
