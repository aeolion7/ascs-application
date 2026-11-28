"use strict";
// For preview.ps1 -Styles (2.14.0), loaded before the page's own scripts, so
// two runs of the same stylesheets come out the same and a comparison of their
// styles differs only where the stylesheets do.
// The page's clock starts at one fixed moment, Wednesday, November 11, 2026,
// 12:00 local time, and runs on from there as the page's own time does: the
// same "N min ago", the same Today and the same moon in every run.
(() => {
    const RealDate = Date;
    const start = new RealDate(2026, 10, 11, 12, 0, 0).getTime();
    const opened = performance.now();
    const now = () => start + Math.floor(performance.now() - opened);
    class FixedDate extends RealDate {
        constructor(...parts) {
            if (parts.length) super(...parts);
            else super(now());
        }
        static now() { return now(); }
    }
    globalThis.Date = FixedDate;

    // The same "random" numbers in every run (a quiz's melody, say): mulberry32
    // from a fixed seed.
    let seed = 0x2b0071;
    Math.random = () => {
        seed = (seed + 0x6d2b79f5) | 0;
        let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };

    // A headless page dumped for its DOM draws almost no frames, so what waits
    // for one (a tab's marker, a fitted panel) happened in some runs and not
    // others. Here a frame always comes, on a timer the page's time runs.
    const waiting = new Map();
    let lastFrame = 0;
    globalThis.requestAnimationFrame = callback => {
        const id = ++lastFrame;
        waiting.set(id, setTimeout(() => {
            waiting.delete(id);
            callback(performance.now());
        }, 16));
        return id;
    };
    globalThis.cancelAnimationFrame = id => {
        clearTimeout(waiting.get(id));
        waiting.delete(id);
    };

    // A ResizeObserver reports only when a frame is drawn, so a staff or a
    // panel sized from one came out differently from run to run. This one looks
    // at its elements' sizes on the same timer, and reports each the first time
    // and whenever it changes. The page's own observers read only an entry's
    // target, and the box it gives.
    const observers = new Set();
    class SteadyResizeObserver {
        constructor(callback) {
            this.callback = callback;
            this.sizes = new Map();
        }
        observe(target) {
            if (!this.sizes.has(target)) this.sizes.set(target, "");
            observers.add(this);
        }
        unobserve(target) {
            this.sizes.delete(target);
        }
        disconnect() {
            this.sizes.clear();
            observers.delete(this);
        }
    }
    const look = () => {
        observers.forEach(observer => {
            const entries = [];
            observer.sizes.forEach((last, target) => {
                const box = target.getBoundingClientRect();
                const size = `${box.width}x${box.height}`;
                if (size === last) return;
                observer.sizes.set(target, size);
                entries.push({ target, contentRect: box });
            });
            if (entries.length) observer.callback(entries, observer);
        });
        setTimeout(look, 16);
    };
    globalThis.ResizeObserver = SteadyResizeObserver;
    setTimeout(look, 16);
})();
