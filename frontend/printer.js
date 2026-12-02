"use strict";

// The Podium's Printer module (2.15.0): what Maestro's printer helper reports
// (lib\printer_status.py), read for the page. Maestro sends
// { type: "printer", state, message, status }: state "helper" with the helper's
// file as text in status, or a state of its own (notSetUp, noPython, starting,
// failed) with a message. Everything is checked again here: only whole numbers
// in range, short text, error codes and six-digit colors come out, and the page
// draws them as text.
globalThis.MaestroPrinter = (() => {
    const STATES = ["connecting", "connected", "unreachable", "refused", "certificate", "notSetUp", "noPython", "starting", "failed"];
    // gcode_state, as Bambu's apps word it.
    const STAGES = { IDLE: "Idle", PREPARE: "Preparing", RUNNING: "Printing", PAUSE: "Paused", FINISH: "Finished", FAILED: "Failed", SLICING: "Slicing" };
    const BUSY = ["PREPARE", "RUNNING", "PAUSE"];
    // What a print is doing (stg_cur), for the step numbers known; others show nothing.
    const STEPS = {
        1: "Leveling the bed", 2: "Heating the bed", 3: "Sweeping for vibration", 4: "Changing filament",
        7: "Heating the nozzle", 8: "Calibrating extrusion", 9: "Scanning the bed", 10: "Checking the first layer",
        11: "Identifying the build plate", 13: "Homing", 14: "Cleaning the nozzle", 16: "Paused",
        22: "Unloading filament", 24: "Loading filament", 29: "Cooling the chamber"
    };
    const SPEEDS = { 1: "Silent", 2: "Standard", 3: "Sport", 4: "Ludicrous" };
    // A status older than this (the helper writes at least every 30 s while connected) is shown as stale.
    const STALE = 45000;
    // A spool with this much left or less is nearly out: its bar turns gold, as a resource at 90% use does.
    const LOW = 10;
    const UNREAD = "The printer's status couldn't be read.";

    const whole = (value, low, high) => (Number.isInteger(value) && value >= low && value <= high ? value : null);
    const words = (value, limit) => (typeof value === "string" ? value.trim().slice(0, limit) : "");
    const object = value => (value && typeof value === "object" && !Array.isArray(value) ? value : null);

    function readPrint(p) {
        if (!object(p)) return null;
        const fans = object(p.fans) ?? {};
        const ams = object(p.ams);
        return {
            stage: typeof p.stage === "string" && /^[A-Z_]{1,16}$/.test(p.stage) ? p.stage : "",
            job: words(p.job, 120),
            percent: whole(p.percent, 0, 100),
            remaining: whole(p.remaining, 0, 100000),
            layer: whole(p.layer, 0, 100000),
            layers: whole(p.layers, 0, 100000),
            nozzle: whole(p.nozzle, -50, 600),
            nozzleTarget: whole(p.nozzleTarget, 0, 600),
            bed: whole(p.bed, -50, 300),
            bedTarget: whole(p.bedTarget, 0, 300),
            chamber: whole(p.chamber, -50, 200),
            step: whole(p.step, -1, 255),
            errors: (Array.isArray(p.errors) ? p.errors : [])
                .filter(code => typeof code === "string" && /^[0-9A-F]{4}(?:_[0-9A-F]{4}){1,3}$/.test(code)).slice(0, 8),
            trays: (Array.isArray(p.trays) ? p.trays : []).slice(0, 16)
                .filter(tray => object(tray) && whole(tray.slot, 0, 15) !== null)
                .map(tray => ({
                    slot: tray.slot,
                    type: words(tray.type, 16),
                    name: words(tray.name, 40),
                    color: typeof tray.color === "string" && /^[0-9A-F]{6}$/.test(tray.color) ? tray.color : "",
                    colorName: words(tray.colorName, 40),
                    remain: whole(tray.remain, 0, 100),
                    grams: whole(tray.grams, 0, 10000),
                    meters: whole(tray.meters, 0, 100000),
                    active: tray.active === true
                })),
            speed: whole(p.speed, 1, 4),
            speedPercent: whole(p.speedPercent, 1, 300),
            plate: whole(p.plate, 1, 99),
            plates: whole(p.plates, 1, 99),
            fans: { part: whole(fans.part, 0, 100), aux: whole(fans.aux, 0, 100), chamber: whole(fans.chamber, 0, 100) },
            ams: ams && { humidity: whole(ams.humidity, 0, 100), temperature: whole(ams.temperature, -20, 120) },
            nozzleSize: Number.isFinite(p.nozzleSize) && p.nozzleSize >= 0.1 && p.nozzleSize <= 2 ? p.nozzleSize : null,
            light: ["on", "off", "flashing"].includes(p.light) ? p.light : "",
            wifi: whole(p.wifi, -120, 0)
        };
    }

    function parse(message) {
        const only = (state, text) => ({ state, message: words(text, 300), print: null, heard: null, model: "" });
        if (!object(message)) return only("failed", UNREAD);
        if (message.state !== "helper") return STATES.includes(message.state) ? only(message.state, message.message) : only("failed", UNREAD);
        let status = null;
        try { status = JSON.parse(message.status); } catch { return only("failed", UNREAD); }
        if (!object(status) || status.format !== 1 || !STATES.includes(status.state)) return only("failed", UNREAD);
        // A printer not answering keeps its last print, shown as it was.
        const kept = status.state === "connected" || status.state === "unreachable";
        return {
            state: status.state,
            message: words(status.message, 300),
            print: kept ? readPrint(status.print) : null,
            heard: whole(status.heard, 1, 1e14),
            // Its model, as Bambu Studio names it ("P2S"), shown beside the module's name.
            model: typeof status.model === "string" && /^[A-Za-z0-9][A-Za-z0-9 +.-]{0,23}$/.test(status.model) ? status.model : ""
        };
    }

    const stageName = stage => STAGES[stage] ?? (stage ? stage.charAt(0) + stage.slice(1).toLowerCase().replace(/_/g, " ") : "");
    const busy = print => Boolean(print && BUSY.includes(print.stage));
    const stepName = step => STEPS[step] ?? "";

    // A length of time as the Podium writes it: 1 h 27 m.
    function duration(minutes) {
        if (minutes < 1) return "< 1 m";
        const hours = Math.floor(minutes / 60);
        const rest = minutes % 60;
        return hours ? `${hours} h${rest ? ` ${rest} m` : ""}` : `${rest} m`;
    }

    const sameDay = (at, now) => new Date(at).toDateString() === new Date(now).toDateString();
    const clock = at => new Date(at).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
    const weekday = at => new Date(at).toLocaleDateString("en-US", { weekday: "short" });
    // A time of day, with the weekday when it isn't today.
    const clockText = (at, now) => (sameDay(at, now) ? clock(at) : `${weekday(at)} ${clock(at)}`);

    // Whether what's shown is out of date, and what to say: a printer not
    // answering since a time, or a status older than STALE.
    function freshness(view, now) {
        if (!view || !view.heard) return { stale: view?.state === "unreachable", text: "" };
        if (view.state === "unreachable") return { stale: true, text: `Not heard from since ${clockText(view.heard, now)}` };
        const age = now - view.heard;
        if (age <= STALE) return { stale: false, text: "" };
        const minutes = Math.round(age / 60000);
        return { stale: true, text: `Last heard ${minutes < 1 ? "under a minute" : minutes < 60 ? `${minutes} min` : `${Math.round(minutes / 60)} h`} ago` };
    }

    // The module's state, beside its name: the stage and what it's doing, or
    // since when it's been quiet, or its error, with a tone for its dot.
    function stateLine(view, now) {
        const print = view?.print;
        if (!print) return { text: "", tone: "", title: "" };
        const fresh = freshness(view, now);
        const errors = print.errors.map(code => `Error ${code}`);
        const parts = [stageName(print.stage) || "Connected"];
        if (fresh.text) parts.push(fresh.text);
        else if (errors.length) parts.push(errors[0] + (errors.length > 1 ? ` +${errors.length - 1}` : ""));
        else if (busy(print) && stepName(print.step)) parts.push(stepName(print.step));
        const tone = fresh.stale ? "stale" : errors.length || print.stage === "FAILED" ? "error" : print.stage === "PAUSE" ? "paused" : busy(print) ? "live" : "idle";
        const title = [parts.join(" · "), ...(fresh.text ? errors : errors.slice(1)), view.message].filter(Boolean).join("\n");
        return { text: parts.join(" · "), tone, title };
    }

    const temperature = (now, target) => (now === null ? "" : target ? `${now}° of ${target}°` : `${now}°`);

    // How far the print got, when it has a bar: while it prints, a finished
    // print's full one, or where a failed print stopped; null otherwise.
    function progress(print) {
        if (!print || print.percent === null) return null;
        return busy(print) || print.stage === "FAILED" || (print.stage === "FINISH" && print.percent === 100) ? print.percent : null;
    }

    // The print's readings, a label over a value: time left, when it's done,
    // the layer, the temperatures (marked while heading to a target, which the
    // hover names) and, in one square, where the AMS has no line of its own,
    // its humidity; there, between prints, the printer's nozzle size, light
    // and Wi-Fi take the places of the time left, when it's done and the layer.
    // A printer not answering keeps only its layer.
    function readings(print, now, quiet, oneSquare = false) {
        const cells = [];
        const printing = busy(print);
        if (printing && !quiet && print.remaining !== null) {
            cells.push({ label: "Left", value: duration(print.remaining), title: `About ${duration(print.remaining)} left` });
            if (print.remaining >= 1) {
                const at = now + print.remaining * 60000;
                cells.push({ label: sameDay(at, now) ? "Done" : `Done ${weekday(at)}`, value: clock(at), title: `Done about ${clockText(at, now)}` });
            }
        }
        if (printing && print.layers) cells.push({ label: "Layer", value: `${print.layer ?? 0} / ${print.layers}`, title: `Layer ${print.layer ?? 0} of ${print.layers}` });
        if (!quiet) {
            [["Nozzle", print.nozzle, print.nozzleTarget], ["Bed", print.bed, print.bedTarget], ["Chamber", print.chamber, 0]].forEach(([label, value, target]) => {
                if (value === null) return;
                cells.push({ label, value: `${value}°`, heating: Boolean(target) && Math.abs(target - value) >= 3, title: `${label} ${temperature(value, target)}` });
            });
            if (oneSquare && print.ams && print.ams.humidity !== null) cells.push({ label: "Humidity", value: `${print.ams.humidity}%`, title: `AMS ${amsText(print.ams)}` });
            if (oneSquare && !printing) cells.push(...[nozzleSizeCell(print), lightCell(print), wifiCell(print)].filter(Boolean));
        }
        return cells;
    }

    // An AMS slot as the printer labels it: unit A to D, tray 1 to 4.
    const slotName = slot => `${String.fromCharCode(65 + Math.floor(slot / 4))}${(slot % 4) + 1}`;
    const trayName = tray => tray.colorName || tray.name || tray.type || "Empty";
    // Its material and slot, under a color's name.
    const trayKind = tray => [tray.colorName ? tray.name || tray.type : "", slotName(tray.slot)].filter(Boolean).join(" · ");
    const gramsText = grams => (grams === null ? "" : `${grams.toLocaleString("en-US")} g`);
    const metersText = meters => (meters === null ? "" : `${meters.toLocaleString("en-US")} m`);
    const low = tray => tray.remain !== null && tray.remain <= LOW;
    function leftText(tray) {
        if (tray.remain === null) return "";
        const amounts = [gramsText(tray.grams), metersText(tray.meters)].filter(Boolean);
        return `${tray.remain}% left${amounts.length ? `, about ${amounts.join(" and ")}` : ""}`;
    }
    const trayText = tray => [slotName(tray.slot), tray.colorName, tray.name || tray.type || (tray.colorName ? "" : "Empty"), leftText(tray), tray.active ? "in use" : ""]
        .filter(Boolean).join(" · ");

    const amsText = ams => (ams ? [ams.humidity !== null ? `${ams.humidity}% humidity` : "", ams.temperature !== null ? `${ams.temperature}°` : ""].filter(Boolean).join(" · ") : "");
    const wifiWord = dbm => (dbm >= -55 ? "Strong" : dbm >= -67 ? "Good" : dbm >= -75 ? "Fair" : "Weak");
    const wifiText = dbm => (dbm === null ? "" : `${String(dbm).replace("-", "−")} dBm, ${wifiWord(dbm).toLowerCase()}`);
    const lightText = light => ({ on: "On", off: "Off", flashing: "Flashing" })[light] ?? "";

    // The details that one square shows between prints, as cells; null when unknown.
    const nozzleSizeCell = print => (print.nozzleSize ? { label: "Nozzle size", value: `${print.nozzleSize} mm` } : null);
    const lightCell = print => (print.light ? { label: "Light", value: lightText(print.light) } : null);
    const wifiCell = print => (print.wifi !== null ? { label: "Wi-Fi", value: wifiWord(print.wifi), title: `Wi-Fi ${wifiText(print.wifi)}` } : null);

    // The details a module with room shows, a label over a value; empty ones left out.
    function details(print) {
        const cells = [];
        if (print.speed) cells.push({ label: "Speed", value: SPEEDS[print.speed], title: print.speedPercent ? `${SPEEDS[print.speed]}, ${print.speedPercent}%` : "" });
        if (print.plates > 1 && print.plate) cells.push({ label: "Plate", value: `${print.plate} of ${print.plates}` });
        [["Part fan", print.fans.part], ["Aux fan", print.fans.aux], ["Chamber fan", print.fans.chamber]].forEach(([label, value]) => {
            if (value !== null) cells.push({ label, value: `${value}%`, title: `${label} about ${value}%` });
        });
        cells.push(...[nozzleSizeCell(print), lightCell(print), wifiCell(print)].filter(Boolean));
        return cells;
    }

    // ---- The maintenance log (2.15.0): the tasks you keep the printer in,
    // every how many days each comes due (0 for no interval), and the days
    // each was done, newest first. Maestro keeps it (ParsePrinterCare in
    // ASCS.Core.ahk checks it again) and sends it as { type: "printerCare", tasks }.
    const CARE = Object.freeze({ tasks: 12, dates: 20, name: 48, every: 730 });
    const plainName = value => words(typeof value === "string" ? value.replace(/[\u0000-\u001f\u007f]/g, " ") : "", CARE.name);
    // A real day from 2000, as yyyy-mm-dd.
    function isDay(value) {
        if (typeof value !== "string" || !/^\d{4}-\d\d-\d\d$/.test(value)) return false;
        const [year, month, date] = value.split("-").map(Number);
        const day = new Date(year, month - 1, date);
        return year >= 2000 && day.getFullYear() === year && day.getMonth() === month - 1 && day.getDate() === date;
    }
    const dayOf = at => {
        const day = new Date(at);
        return `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, "0")}-${String(day.getDate()).padStart(2, "0")}`;
    };
    // Whole days from one day to another, counted at noon so a clock change doesn't count.
    const daysBetween = (from, to) => Math.round((new Date(`${to}T12:00:00`) - new Date(`${from}T12:00:00`)) / 86400000);
    // A task's days, each once, newest first, the newest kept.
    const days = list => [...new Set(list.filter(isDay))].sort().reverse().slice(0, CARE.dates);

    // The log as Maestro sends it, checked again: names plain and each once, days real.
    function parseCare(data) {
        const seen = new Set();
        return (Array.isArray(data?.tasks) ? data.tasks : []).filter(object).slice(0, CARE.tasks)
            .map(task => ({ name: plainName(task.name), every: whole(task.every, 0, CARE.every) ?? 0, done: days(Array.isArray(task.done) ? task.done : []) }))
            .filter(task => task.name && !seen.has(task.name.toLowerCase()) && seen.add(task.name.toLowerCase()));
    }

    // The log as Maestro keeps it: a line for each task, then one for each day it was done.
    const careText = tasks => tasks.map(task => [`task\t${task.name}\t${task.every}`, ...task.done.map(day => `done\t${day}`)].join("\n")).join("\n");

    // Where a task stands on a day: how long since it was last done, and how
    // long until it comes due. One with an interval that was never done is due.
    function careState(task, now) {
        const today = dayOf(now);
        const since = task.done.length ? daysBetween(task.done[0], today) : null;
        const left = task.every && since !== null ? task.every - since : null;
        return { since, left, due: Boolean(task.every) && (since === null || left <= 0) };
    }
    const dueCount = (tasks, now) => tasks.filter(task => careState(task, now).due).length;
    const dayCount = count => `${count} day${count === 1 ? "" : "s"}`;
    // A line for the task: when it was last done, and when it comes due.
    function careLine(task, now) {
        const { since, left } = careState(task, now);
        const done = since === null ? "Not done yet" : since === 0 ? "Done today" : since === 1 ? "Done yesterday" : `Done ${dayCount(since)} ago`;
        if (!task.every) return done;
        if (since === null) return `${done} · due`;
        const due = left > 1 ? `due in ${dayCount(left)}` : left === 1 ? "due tomorrow" : left === 0 ? "due today" : `due ${dayCount(-left)} ago`;
        return `${done} · ${due}`;
    }
    // Every day it was done, for its hover: Nov 12, Aug 10 and May 2, the year where it isn't this one.
    function careHistory(task, now) {
        if (!task.done.length) return "";
        const year = new Date(now).getFullYear();
        const named = task.done.map(day => {
            const [y, m, d] = day.split("-").map(Number);
            return new Date(y, m - 1, d).toLocaleDateString("en-US", y === year ? { month: "short", day: "numeric" } : { month: "short", day: "numeric", year: "numeric" });
        });
        const list = named.length > 1 ? `${named.slice(0, -1).join(", ")} and ${named.at(-1)}` : named[0];
        return `Done ${list}`;
    }

    // Changes to the log, each returning a new one (or the same one, when nothing's to change).
    function careAdd(tasks, name, every = 0) {
        const clean = plainName(name);
        if (!clean || tasks.length >= CARE.tasks || tasks.some(task => task.name.toLowerCase() === clean.toLowerCase())) return tasks;
        return [...tasks, { name: clean, every: whole(every, 0, CARE.every) ?? 0, done: [] }];
    }
    const careChange = (tasks, index, change) => tasks.map((task, at) => (at === index ? { ...task, ...change(task) } : task));
    function careRename(tasks, index, name) {
        const clean = plainName(name);
        if (!clean || tasks.some((task, at) => at !== index && task.name.toLowerCase() === clean.toLowerCase())) return tasks;
        return careChange(tasks, index, () => ({ name: clean }));
    }
    const careEvery = (tasks, index, every) => careChange(tasks, index, () => ({ every: whole(every, 0, CARE.every) ?? 0 }));
    // A day it could have been done: a real one, no later than today.
    const pastDay = (day, today) => isDay(day) && day <= today;
    // Done on a day: a new day in its history (nothing new if it's already the last).
    const careDone = (tasks, index, day, today) => (pastDay(day, today) && tasks[index] && tasks[index].done[0] !== day
        ? careChange(tasks, index, task => ({ done: days([day, ...task.done]) })) : tasks);
    // The day it was last done, set or corrected: the newest day replaced, or removed when cleared.
    const careLast = (tasks, index, day, today) => (day === "" || pastDay(day, today) ? careChange(tasks, index, task => ({ done: days(day ? [day, ...task.done.slice(1)] : task.done.slice(1)) })) : tasks);
    const careRemove = (tasks, index) => tasks.filter((task, at) => at !== index);

    return Object.freeze({
        CARE, parseCare, careText, careState, dueCount, careLine, careHistory, dayOf, isDay,
        careAdd, careRename, careEvery, careDone, careLast, careRemove,
        STATES, STALE, LOW, parse, stageName, busy, stepName, duration, clockText, freshness, stateLine, temperature, progress, readings,
        slotName, trayName, trayKind, gramsText, metersText, low, leftText, trayText, amsText, wifiText, lightText, details
    });
})();
