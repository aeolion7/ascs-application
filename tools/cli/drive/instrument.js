"use strict";
// maestro drive (2.10.0): added to the page of an isolated copy before it loads,
// never to the app. It records what the page does for the run's report (errors,
// long tasks, intervals, animation frames, messages each way) and holds the
// channel the copy's hook polls: the runner asks with request(), the hook
// takes the requests and answers with reply().
(() => {
    if (window.__maestroDrive) return;
    const drive = window.__maestroDrive = {
        marks: { created: performance.now() },
        errors: [],
        longTasks: [],
        intervals: new Map(),
        timeouts: 0,
        frames: 0,
        frameCallers: {},     // 2.14.0: who asks for frames, by where
        frameStarts: 0,       // 2.14.0: frames asked for outside a frame: animations started
        sent: {},
        received: {},
        firstSent: {},
        firstReceived: {},
        requests: [],
        replies: new Map(),
        nextId: 1
    };

    const trim = text => String(text ?? "").replace(/https:\/\/ascs\.localhost\//g, "").slice(0, 600);
    const caller = () => {
        const lines = String(new Error().stack ?? "").split("\n").map(line => line.trim()).filter(line => line.startsWith("at "));
        return trim(lines[2] ?? lines[lines.length - 1] ?? "");
    };
    const firstWord = message => {
        if (typeof message === "string") return message.split(/[\n|]/)[0].slice(0, 40);
        return String(message?.type ?? "?").slice(0, 40);
    };

    const realSetInterval = window.setInterval.bind(window);
    const realClearInterval = window.clearInterval.bind(window);
    const realSetTimeout = window.setTimeout.bind(window);
    const realFrame = window.requestAnimationFrame.bind(window);
    window.setInterval = (handler, ms, ...rest) => {
        const id = realSetInterval(handler, ms, ...rest);
        drive.intervals.set(id, { ms: Number(ms) || 0, at: caller(), since: Math.round(performance.now()) });
        return id;
    };
    window.clearInterval = id => {
        drive.intervals.delete(id);
        return realClearInterval(id);
    };
    window.setTimeout = (handler, ms, ...rest) => {
        drive.timeouts++;
        return realSetTimeout(handler, ms, ...rest);
    };
    // Frames drawn depend on the screen's refresh rate, so an animation asks
    // for two to four times as many on a fast one; the animations started
    // (asked for from outside a frame) don't.
    let inFrame = false;
    window.requestAnimationFrame = callback => {
        drive.frames++;
        if (!inFrame) drive.frameStarts++;
        const at = caller();
        drive.frameCallers[at] = (drive.frameCallers[at] ?? 0) + 1;
        return realFrame(time => {
            inFrame = true;
            try {
                callback(time);
            } finally {
                inFrame = false;
            }
        });
    };

    const note = (kind, parts) => drive.errors.push({ kind, at: Math.round(performance.now()), text: trim(parts.map(part => part?.stack ?? (typeof part === "object" ? JSON.stringify(part) : String(part))).join(" ")) });
    for (const level of ["error", "warn"]) {
        const real = console[level].bind(console);
        console[level] = (...parts) => {
            note(level, parts);
            real(...parts);
        };
    }
    window.addEventListener("error", event => note("uncaught", [event.error ?? event.message]));
    window.addEventListener("unhandledrejection", event => note("rejection", [event.reason]));
    try {
        new PerformanceObserver(list => {
            for (const entry of list.getEntries()) drive.longTasks.push({ start: Math.round(entry.startTime), ms: Math.round(entry.duration) });
        }).observe({ type: "longtask", buffered: true });
    } catch (error) {
        note("drive", ["Long tasks can't be observed: " + error]);
    }

    // The large pass (2.12.1): every sound the page schedules, read from the
    // Web Audio graph rather than heard. An event holds the node's kind, when
    // it starts and stops on its context's clock, the context's time then, an
    // oscillator's frequency or a buffer's length, and its stereo position if
    // it feeds a panner directly. `live` holds the sources not yet ended.
    drive.audio = { events: [], live: new Set() };
    try {
        const source = AudioScheduledSourceNode.prototype;
        const realStart = source.start, realStop = source.stop, realConnect = AudioNode.prototype.connect;
        const panOf = new WeakMap();
        AudioNode.prototype.connect = function (target, ...rest) {
            if (target instanceof StereoPannerNode) panOf.set(this, target);
            else if (panOf.has(target)) panOf.set(this, panOf.get(target));
            return realConnect.call(this, target, ...rest);
        };
        source.start = function (when = 0, ...rest) {
            const event = {
                kind: this.constructor.name.replace(/Node$/, ""),
                when: Number(when) || this.context.currentTime,
                now: this.context.currentTime,
                at: Math.round(performance.now()),
                stop: null,
                ended: null,
                frequency: this.frequency ? this.frequency.value : null,
                type: this.type ?? null,
                buffer: this.buffer ? Math.round(this.buffer.duration * 1000) / 1000 : null,
                rate: this.playbackRate ? this.playbackRate.value : null,
                pan: panOf.has(this) ? panOf.get(this).pan.value : null
            };
            drive.audio.events.push(event);
            if (drive.audio.events.length > 20000) drive.audio.events.splice(0, 5000);
            drive.audio.live.add(this);
            this.__driveEvent = event;
            this.addEventListener("ended", () => {
                event.ended = Math.round(performance.now());
                drive.audio.live.delete(this);
            });
            return realStart.call(this, when, ...rest);
        };
        source.stop = function (when = 0, ...rest) {
            if (this.__driveEvent) this.__driveEvent.stop = Number(when) || this.context.currentTime;
            return realStop.call(this, when, ...rest);
        };
    } catch (error) {
        note("drive", ["Sounds can't be recorded: " + error]);
    }

    const webview = window.chrome?.webview;
    if (webview) {
        const realPost = webview.postMessage.bind(webview);
        const counted = message => {
            const word = firstWord(message);
            drive.sent[word] = (drive.sent[word] ?? 0) + 1;
            if (word === "Ready" && drive.marks.ready === undefined) drive.marks.ready = performance.now();
            // 2.16.0: when each request first went (plan "startup").
            drive.firstSent[word] ??= performance.now();
            return realPost(message);
        };
        try {
            Object.defineProperty(webview, "postMessage", { value: counted, configurable: true, writable: true });
        } catch (error) {
            note("drive", ["Messages to Maestro can't be counted: " + error]);
        }
        webview.addEventListener("message", event => {
            const word = firstWord(event.data);
            drive.received[word] = (drive.received[word] ?? 0) + 1;
            // 2.16.0: when each kind of answer first came, by its type (plan "startup").
            const type = typeof event.data === "string" ? /^\{"type":"([^"]{1,40})"/.exec(event.data)?.[1] ?? word : word;
            drive.firstReceived[type] ??= performance.now();
        });
    }

    // The channel. Requests are tab-separated lines; values come back as text.
    // 2.14.7: a request not answered in time fails, naming itself, so a lost
    // answer stops one step rather than leaving the run waiting until it's
    // cut off. Its timer is the real one, left out of the page's count.
    drive.answerLimit = 30000;
    drive.request = (kind, data = "") => new Promise((resolve, reject) => {
        const id = drive.nextId++;
        const limit = drive.answerLimit;
        const timer = realSetTimeout(() => {
            drive.replies.delete(id);
            reject(new Error(`no answer to the ${kind} request in ${limit / 1000} s`));
        }, limit);
        drive.replies.set(id, value => {
            clearTimeout(timer);
            resolve(value);
        });
        drive.requests.push(`${id}\t${kind}\t${String(data).replace(/[\t\r\n]+/g, " ")}`);
    });
    drive.send = (kind, data = "") => drive.requests.push(`0\t${kind}\t${String(data).replace(/[\t\r\n]+/g, " ")}`);
    drive.take = () => drive.requests.splice(0).join("\n");
    drive.reply = (id, value) => {
        const resolve = drive.replies.get(id);
        drive.replies.delete(id);
        resolve?.(value);
    };
})();
