"use strict";
// maestro drive (2.10.0): the helpers a plan uses, run in the copy's page after
// it has loaded. A plan is `async function drivePlan(d)`; what it returns is
// written to the copy's drive\result.json. Every wait has a limit, so a plan
// that goes wrong ends with an error in the result rather than hanging.
(() => {
    const drive = window.__maestroDrive;
    const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
    const frame = () => new Promise(resolve => requestAnimationFrame(() => resolve()));
    const round = value => Math.round(value * 10) / 10;

    const d = {
        wait,
        round,
        phase: "",
        // The next painted frame after a change.
        async paint() {
            await frame();
            await frame();
        },
        async until(test, ms = 5000, what = "a condition") {
            const end = performance.now() + ms;
            while (performance.now() < end) {
                if (test()) return true;
                await wait(50);
            }
            throw new Error(`Timed out after ${ms} ms waiting for ${what}.`);
        },
        $: selector => document.querySelector(selector),
        $$: selector => [...document.querySelectorAll(selector)],
        visible(element) {
            if (!element) return false;
            const box = element.getBoundingClientRect();
            return box.width > 0 && box.height > 0 && getComputedStyle(element).visibility !== "hidden";
        },
        click(target) {
            const element = typeof target === "string" ? document.querySelector(target) : target;
            if (!element) throw new Error(`Nothing to click: ${target}`);
            element.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
            element.dispatchEvent(new PointerEvent("pointerup", { bubbles: true }));
            // SVG elements have no click() of their own.
            if (typeof element.click === "function") element.click();
            else element.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, view: window }));
            return element;
        },
        key(key, options = {}, target = document.activeElement ?? document.body) {
            const init = { key, bubbles: true, cancelable: true, ...options };
            target.dispatchEvent(new KeyboardEvent("keydown", init));
            target.dispatchEvent(new KeyboardEvent("keyup", init));
        },
        // Elements that spill out of their box sideways, or past the window.
        overflow(root = document.querySelector(".view.active") ?? document.body) {
            const found = [];
            const width = document.documentElement.clientWidth;
            for (const element of root.querySelectorAll("*")) {
                if (!d.visible(element)) continue;
                const box = element.getBoundingClientRect();
                const style = getComputedStyle(element);
                const clips = /(auto|scroll|hidden|clip)/.test(style.overflowX);
                if (box.right > width + 1) found.push({ what: describe(element), past: Math.round(box.right - width) });
                else if (!clips && element.scrollWidth > element.clientWidth + 1 && element.clientWidth > 0 && style.textOverflow !== "ellipsis")
                    found.push({ what: describe(element), spill: element.scrollWidth - element.clientWidth });
                if (found.length >= 25) break;
            }
            return found;
        },
        counters() {
            return {
                at: performance.now(),
                longTasks: drive.longTasks.length,
                errors: drive.errors.length,
                timeouts: drive.timeouts,
                frames: drive.frames,
                frameCallers: { ...drive.frameCallers },
                frameStarts: drive.frameStarts,
                sent: { ...drive.sent },
                received: { ...drive.received }
            };
        },
        // What happened since counters() was taken.
        since(start) {
            const tasks = drive.longTasks.filter(task => task.start + task.ms >= start.at);
            const diff = (now, then) => Object.fromEntries(Object.entries(now).map(([key, value]) => [key, value - (then[key] ?? 0)]).filter(([, value]) => value));
            return {
                ms: round(performance.now() - start.at),
                longTasks: tasks.length,
                longTaskMs: tasks.reduce((sum, task) => sum + task.ms, 0),
                longestTask: tasks.reduce((most, task) => Math.max(most, task.ms), 0),
                errors: drive.errors.slice(start.errors),
                timeouts: drive.timeouts - start.timeouts,
                frames: drive.frames - start.frames,
                frameCallers: diff(drive.frameCallers, start.frameCallers),
                frameStarts: drive.frameStarts - start.frameStarts,
                sent: diff(drive.sent, start.sent),
                received: diff(drive.received, start.received)
            };
        },
        intervals() {
            return [...drive.intervals.values()].map(item => ({ ms: item.ms, at: item.at }));
        },
        heapMB() {
            const memory = performance.memory;
            return memory ? round(memory.usedJSHeapSize / 1048576) : null;
        },
        domNodes: () => document.getElementsByTagName("*").length,
        // Opens a page and measures it: to the first painted frame, then what
        // runs in the next `settle` ms (tasks, timers, frames, messages).
        async openView(view, settle = 1500) {
            const start = d.counters();
            navigate(view);
            await d.paint();
            const painted = round(performance.now() - start.at);
            await wait(settle);
            return { view, painted, ...d.since(start), heapMB: d.heapMB(), domNodes: d.domNodes(), intervals: d.intervals() };
        },
        // A tab inside the open page, by its button.
        async openTab(button, settle = 1000) {
            const start = d.counters();
            d.click(button);
            await d.paint();
            const painted = round(performance.now() - start.at);
            await wait(settle);
            return { tab: label(button), painted, ...d.since(start) };
        },
        tabs(root = document.querySelector(".view.active")) {
            return [...(root?.querySelectorAll('[role="tab"]') ?? [])].filter(button => d.visible(button));
        },
        // Requests the hook carries out.
        resize: (width, height) => drive.request("resize", `${width},${height}`),
        hide: () => drive.request("hide"),
        show: () => drive.request("show"),
        capture: name => drive.request("capture", name),
        memory: async () => {
            const text = await drive.request("memory");
            const [workingMB, privateMB, processes, cpuMs, cpuHostMs] = String(text).split(",").map(Number);
            return { workingMB, privateMB, processes, cpuMs, cpuHostMs };
        },
        hostTimes: async () => Object.fromEntries(String(await drive.request("times")).split(",").map(pair => pair.split("=")).map(([key, value]) => [key, Number(value)])),
        log: text => drive.send("log", text),

        // ---- the large pass (2.12.1): checks recorded by item and part.
        // A plan's checks go into its result as `checks`; one failing part
        // never stops the rest.
        checks: [],
        // ok true/false, or a string: the reason it failed.
        check(item, part, ok, detail = "") {
            const passed = ok === true;
            d.checks.push({ item: String(item), part, ok: passed, detail: passed ? String(detail || "") : String(typeof ok === "string" ? ok : detail || "failed").slice(0, 400) });
            return passed;
        },
        // Runs fn (it returns true, false or a reason, or throws) as one check.
        async test(item, part, fn) {
            try {
                return d.check(item, part, await fn());
            } catch (error) {
                return d.check(item, part, `threw: ${String(error?.message ?? error)}`);
            }
        },
        // A part the plan can't settle, recorded so the user sees it.
        needsYou(item, part, why = "") {
            d.checks.push({ item: String(item), part, ok: null, detail: why });
        },
        // 2.14.7: a log line the plan causes on purpose (odd input sent to see
        // it refused), so the check that nothing was rejected passes over it.
        rejectedOnPurpose: [],
        allowRejected(pattern) { d.rejectedOnPurpose.push(pattern); },
        // One area of a pass plan: an error in it is recorded and the next runs.
        async section(name, run) {
            try {
                await run();
            } catch (error) {
                d.check("plan", name, `the plan stopped: ${String(error?.stack ?? error).slice(0, 300)}`);
            }
        },
        // A page, and a tab in it by its data-section-tab.
        async open(view, tab = "") {
            if (!document.getElementById(view)?.classList.contains("active")) {
                navigate(view);
                await wait(400);
            }
            if (tab) {
                const button = document.querySelector(`#${view} [role="tab"][data-section-tab="${tab}"]`);
                if (!button) throw new Error(`No tab ${tab} on ${view}.`);
                if (button.getAttribute("aria-selected") !== "true") {
                    d.click(button);
                    await wait(300);
                }
            }
            await d.paint();
        },
        toastText: () => (document.getElementById("toast")?.classList.contains("show") ? document.getElementById("toast").firstChild?.textContent ?? "" : ""),
        async toastAction() {
            const button = document.querySelector("#toast.show .toast-action");
            if (!button) throw new Error("No toast action showing.");
            d.click(button);
            await d.paint();
        },
        hideToast: () => document.getElementById("toast")?.classList.remove("show"),
        // A value typed into a field (or chosen in a select), with its events.
        type(field, text) {
            const input = typeof field === "string" ? document.querySelector(field) : field;
            if (!input) throw new Error(`No field ${field}.`);
            input.focus();
            input.value = text;
            input.dispatchEvent(new Event("input", { bubbles: true }));
            input.dispatchEvent(new Event("change", { bubbles: true }));
            return input;
        },
        read: path => d.host("read", path),
        // Waits for AHK to have written a file in the copy's data, and gives its text.
        async readUntil(path, test, ms = 4000) {
            let text = "";
            const end = performance.now() + ms;
            while (performance.now() < end) {
                text = String(await d.read(path));
                if (test(text)) return text;
                await wait(150);
            }
            return text;
        },
        async textSize(size) {
            const select = document.getElementById("textSize");
            select.value = String(size);
            select.dispatchEvent(new Event("change", { bubbles: true }));
            await d.paint();
        },
        // Pointer and mouse events at a point inside an element (client coordinates).
        point(target, x, y, type, options = {}) {
            const element = typeof target === "string" ? document.querySelector(target) : target;
            const init = { bubbles: true, cancelable: true, composed: true, clientX: x, clientY: y, button: 0, buttons: 1, pointerId: 1, pointerType: "mouse", isPrimary: true, view: window, ...options };
            const PointerType = type.startsWith("pointer") ? PointerEvent : type === "wheel" ? WheelEvent : MouseEvent;
            return element.dispatchEvent(new PointerType(type, init));
        },
        center(target) {
            const element = typeof target === "string" ? document.querySelector(target) : target;
            const box = element.getBoundingClientRect();
            return { x: box.left + box.width / 2, y: box.top + box.height / 2 };
        },
        hoverAt(target, x, y, options = {}) {
            for (const type of ["pointerover", "pointerenter", "mouseover", "pointermove", "mousemove"]) d.point(target, x, y, type, { buttons: 0, ...options });
        },
        clickAt(target, x, y, options = {}) {
            d.hoverAt(target, x, y, options);
            d.point(target, x, y, "pointerdown", options);
            d.point(target, x, y, "mousedown", options);
            d.point(target, x, y, "pointerup", { buttons: 0, ...options });
            d.point(target, x, y, "mouseup", { buttons: 0, ...options });
            d.point(target, x, y, "click", { buttons: 0, ...options });
        },
        // A right-click: true when the page stopped the browser's own menu.
        rightClickAt(target, x, y, options = {}) {
            const right = { button: 2, buttons: 2, ...options };
            d.point(target, x, y, "pointerdown", right);
            d.point(target, x, y, "mousedown", right);
            d.point(target, x, y, "pointerup", { ...right, buttons: 0 });
            d.point(target, x, y, "mouseup", { ...right, buttons: 0 });
            return !d.point(target, x, y, "contextmenu", { ...right, buttons: 0 });
        },
        leave(target) {
            const element = typeof target === "string" ? document.querySelector(target) : target;
            for (const type of ["pointerout", "pointerleave", "mouseout", "mouseleave"]) element.dispatchEvent(new PointerEvent(type, { bubbles: type.endsWith("out"), pointerType: "mouse" }));
        },
        // One notch of a wheel (100 px), or deltaX for a sideways one.
        wheel(target, { deltaX = 0, deltaY = 0, shiftKey = false, at } = {}) {
            const element = typeof target === "string" ? document.querySelector(target) : target;
            const { x, y } = at ?? d.center(element);
            return d.point(element, x, y, "wheel", { deltaX, deltaY, deltaMode: 0, shiftKey, buttons: 0 });
        },
        // Sounds the page started since mark() (drive.audio, instrument.js).
        audioMark: () => drive.audio.events.length,
        audioSince: mark => drive.audio.events.slice(mark),
        audioLive: () => drive.audio.live.size,
        // Wraps one of the page's global functions (a function declaration, so
        // its callers reach it through the global object) and keeps what
        // record(args, result) makes of each call, in d.spied[name].
        spied: {},
        spy(name, record = args => args) {
            const real = window[name];
            if (typeof real !== "function") throw new Error(`No function ${name} to watch.`);
            if (real.__driveReal) return d.spied[name];
            const calls = d.spied[name] = [];
            const wrapped = function (...args) {
                const result = real.apply(this, args);
                try { calls.push({ at: Math.round(performance.now()), ...record(args, result) }); } catch { /* not recorded */ }
                if (calls.length > 20000) calls.splice(0, 5000);
                return result;
            };
            wrapped.__driveReal = real;
            window[name] = wrapped;
            return calls;
        },
        // Boxes that overlap by more than a pixel each way.
        overlaps(a, b) {
            const one = a.getBoundingClientRect(), two = b.getBoundingClientRect();
            return Math.min(one.right, two.right) - Math.max(one.left, two.left) > 1 && Math.min(one.bottom, two.bottom) - Math.max(one.top, two.top) > 1;
        },
        // Inside the window, whole.
        onScreen(element) {
            const box = element.getBoundingClientRect();
            return box.left >= -1 && box.top >= -1 && box.right <= innerWidth + 1 && box.bottom <= innerHeight + 1;
        },
        // AutoHotkey's side, through the hook's own small list of calls.
        // The channel turns tabs and line breaks into spaces, so a host call
        // carries %, tab, CR and LF as %25, %09, %0D and %0A (the hook decodes them).
        host: (call, data = "") => drive.request("host", `${call}|${String(data).replace(/[%\t\r\n]/g, character => `%${character.charCodeAt(0).toString(16).padStart(2, "0").toUpperCase()}`)}`),
        async save(name, text) {
            for (let index = 0; index < text.length || index === 0; index += 20000)
                await drive.request("write", `${name}|${text.slice(index, index + 20000)}`);
        }
    };

    function label(element) {
        return (element.getAttribute("aria-label") || element.textContent || element.id || element.tagName).trim().replace(/\s+/g, " ").slice(0, 60);
    }
    function describe(element) {
        const id = element.id ? `#${element.id}` : "";
        const classes = [...element.classList].slice(0, 2).map(name => `.${name}`).join("");
        return `${element.tagName.toLowerCase()}${id}${classes}`;
    }

    // Maestro's own log, as lines (the copy's data\ASCS_Log.txt).
    async function appLog() {
        const text = String(await d.host("read", "ASCS_Log.txt"));
        return text === "<missing>" || text === "refused" ? [] : text.split(/\r?\n/);
    }

    window.__maestroDriveRun = async phase => {
        d.phase = phase;
        const logBefore = (await appLog()).length;
        let result;
        try {
            result = { phase, ok: true, ...(await drivePlan(d)) };
        } catch (error) {
            result = { phase, ok: false, error: String(error?.stack ?? error) };
        }
        // 2.14.7: whatever the page asks, AutoHotkey either does or logs as
        // rejected, so a rejected message the plan didn't send on purpose is a
        // step that did nothing. A plan with checks gets one more for it.
        const rejected = (await appLog()).slice(logBefore)
            .filter(line => /\| (Rejected |Frontend message error)/.test(line))
            .filter(line => !d.rejectedOnPurpose.some(pattern => pattern.test(line)));
        if (d.checks.length) d.check("log", "no message the page sent was rejected", rejected.length === 0, rejected.slice(0, 3).map(line => line.replace(/^.*?\| /, "")).join("; "));
        else if (rejected.length) result.rejected = rejected;
        if (d.checks.length) result.checks = d.checks;
        result.errorsAll = drive.errors;
        await d.save("result.json", JSON.stringify(result));
        drive.send("done", result.ok ? "ok" : "failed");
    };
})();
