"use strict";

(function () {
    const P = globalThis.MaestroPrinter;
    const { check, equal } = globalThis.TestHarness;
    const helper = status => ({ type: "printer", state: "helper", message: "", status: JSON.stringify(status) });
    const sample = {
        stage: "RUNNING", job: "Calibration cube", percent: 41, remaining: 87, layer: 50, layers: 120,
        nozzle: 220, nozzleTarget: 220, bed: 55, bedTarget: 55, chamber: 32, step: 0,
        errors: ["0700_8000_0001_0001"],
        trays: [{ slot: 0, type: "PLA", name: "PLA Basic", color: "FFFFFF", remain: 92, active: false },
            { slot: 1, type: "PLA", name: "PLA Basic", color: "9D2235", remain: null, active: true }]
    };

    const view = P.parse(helper({ format: 1, state: "connected", message: "", print: sample }));
    equal("printer: a connected report keeps its state", view.state, "connected");
    equal("printer: and its numbers", [view.print.percent, view.print.layer, view.print.layers, view.print.remaining].join(), "41,50,120,87");
    equal("printer: and its trays", view.print.trays.map(tray => tray.color).join(), "FFFFFF,9D2235");
    equal("printer: and its error codes", view.print.errors.join(), "0700_8000_0001_0001");

    equal("printer: Maestro's own state passes with its message", JSON.stringify(P.parse({ state: "notSetUp", message: "Add your printer" })), JSON.stringify({ state: "notSetUp", message: "Add your printer", print: null, heard: null, model: "" }));
    equal("printer: an unknown state of Maestro's is a failure", P.parse({ state: "hacked", message: "x" }).state, "failed");
    equal("printer: a status that isn't JSON is a failure", P.parse({ state: "helper", status: "{" }).state, "failed");
    equal("printer: another format is a failure", P.parse(helper({ format: 2, state: "connected", print: sample })).state, "failed");
    equal("printer: an unknown helper state is a failure", P.parse(helper({ format: 1, state: "exploded" })).state, "failed");
    equal("printer: nothing at all is a failure", P.parse(null).state, "failed");
    check("printer: no print data while connecting", P.parse(helper({ format: 1, state: "connecting", message: "", print: sample })).print === null);

    const odd = P.parse(helper({ format: 1, state: "connected", print: {
        stage: "<img>", job: 12, percent: 140, remaining: -1, layer: 2.5, nozzle: "220", chamber: 9999,
        errors: ["0700_8000", "<b>", 7, "07008000"],
        trays: [{ slot: 20 }, { slot: 3, color: "red", type: "P".repeat(30), active: "yes" }, null]
    } }));
    equal("printer: a stage that isn't a plain word is dropped", odd.print.stage, "");
    equal("printer: a job that isn't text is empty", odd.print.job, "");
    check("printer: numbers out of range, fractional or as text are null",
        [odd.print.percent, odd.print.remaining, odd.print.layer, odd.print.nozzle, odd.print.chamber].every(value => value === null));
    equal("printer: only well-formed error codes", odd.print.errors.join(), "0700_8000");
    equal("printer: a tray past slot 15 is dropped", odd.print.trays.length, 1);
    equal("printer: a color that isn't six hex digits is empty", odd.print.trays[0].color, "");
    equal("printer: a long type is cut", odd.print.trays[0].type.length, 16);
    check("printer: active only when exactly true", odd.print.trays[0].active === false);
    equal("printer: a long message is cut", P.parse({ state: "failed", message: "x".repeat(500) }).message.length, 300);

    equal("words: stages", ["RUNNING", "PAUSE", "FINISH", "IDLE", "PREPARE", "FAILED"].map(P.stageName).join(), "Printing,Paused,Finished,Idle,Preparing,Failed");
    equal("words: an unknown stage reads plainly", P.stageName("COOL_DOWN"), "Cool down");
    check("words: busy while preparing, printing or paused", P.busy({ stage: "PAUSE" }) && P.busy({ stage: "PREPARE" }) && !P.busy({ stage: "FINISH" }) && !P.busy(null));
    equal("words: a known step", P.stepName(2), "Heating the bed");
    equal("words: an unknown step says nothing", P.stepName(54), "");
    equal("words: lengths of time, as the Podium writes them", [87, 60, 8, 0].map(P.duration).join("|"), "1 h 27 m|1 h|8 m|< 1 m");
    const now = new Date(2026, 11, 1, 14, 0).getTime();
    const cells = (print, quiet = false) => P.readings(print, now, quiet).map(cell => `${cell.label}=${cell.value}`).join("|");
    equal("readings: time left, when it's done, the layer and the temperatures", cells({ ...sample, remaining: 75 }), "Left=1 h 15 m|Done=3:15 PM|Layer=50 / 120|Nozzle=220°|Bed=55°|Chamber=32°");
    equal("readings: done tomorrow names the day", P.readings({ ...sample, remaining: 11 * 60 }, now, false)[1].label, "Done Wed");
    equal("readings: and its hover, the time", P.readings({ ...sample, remaining: 75 }, now, false)[1].title, "Done about 3:15 PM");
    equal("readings: nothing left, no finish", cells({ ...sample, remaining: 0 }).split("|").slice(0, 2).join("|"), "Left=< 1 m|Layer=50 / 120");
    equal("readings: not printing, the temperatures alone", cells({ ...sample, stage: "IDLE" }), "Nozzle=220°|Bed=55°|Chamber=32°");
    equal("readings: a printer not answering keeps only its layer", cells(sample, true), "Layer=50 / 120");
    const climate = { ...sample, ams: { humidity: 31, temperature: 32 } };
    equal("readings: the AMS's humidity, when asked for", P.readings(climate, now, false, true).at(-1).label + "=" + P.readings(climate, now, false, true).at(-1).value, "Humidity=31%");
    equal("readings: and its hover, the temperature too", P.readings(climate, now, false, true).at(-1).title, "AMS 31% humidity · 32°");
    check("readings: no humidity unasked, unknown, or from a printer not answering", !P.readings(climate, now, false).some(cell => cell.label === "Humidity") && !P.readings(sample, now, false, true).some(cell => cell.label === "Humidity") && !P.readings(climate, now, true, true).some(cell => cell.label === "Humidity"));
    const between = P.parse(helper({ format: 1, state: "connected", print: { ...sample, stage: "FINISH", percent: 100, remaining: 0, errors: [], nozzleSize: 0.4, light: "on", wifi: -33, ams: { humidity: 31, temperature: 32 } } })).print;
    const oneSquare = (print, quiet = false) => P.readings(print, now, quiet, true).map(cell => `${cell.label}=${cell.value}`).join("|");
    equal("readings: in one square between prints, the nozzle size, light and Wi-Fi take the times' places", oneSquare(between), "Nozzle=220°|Bed=55°|Chamber=32°|Humidity=31%|Nozzle size=0.4 mm|Light=On|Wi-Fi=Strong");
    check("readings: not while printing, with room, or from a printer not answering", !oneSquare({ ...between, stage: "RUNNING" }).includes("Light=") && !cells(between).includes("Light=") && !oneSquare(between, true).includes("Light="));
    equal("readings: between prints, unknown details are left out", oneSquare({ ...between, nozzleSize: null, light: "", wifi: null }), "Nozzle=220°|Bed=55°|Chamber=32°|Humidity=31%");
    equal("progress: printing or paused, a finished print's full bar, and where a failed one stopped", [sample, { ...sample, stage: "PAUSE" }, { ...sample, stage: "FINISH", percent: 100 }, { ...sample, stage: "FAILED", percent: 37 }].map(print => P.progress(print)).join(), "41,41,100,37");
    check("progress: no bar idle, unknown, or for a finish short of 100%", [{ ...sample, stage: "IDLE" }, { ...sample, percent: null }, { ...sample, stage: "FINISH", percent: 0 }, null].every(print => P.progress(print) === null));
    const heating = P.readings({ ...sample, nozzle: 184 }, now, false).find(cell => cell.label === "Nozzle");
    check("readings: a nozzle heading to its target is marked, the target in its hover", heating.heating && heating.title === "Nozzle 184° of 220°" && !P.readings(sample, now, false).some(cell => cell.heating));
    equal("words: temperatures", [P.temperature(220, 220), P.temperature(36, 0), P.temperature(null, 55)].join("|"), "220° of 220°|36°|");
    equal("words: AMS slots", [0, 3, 4, 15].map(P.slotName).join(), "A1,A4,B1,D4");
    equal("words: a tray", P.trayText(sample.trays[1]), "A2 · PLA Basic · in use");
    equal("words: an empty tray", P.trayText({ slot: 2, type: "", name: "", remain: null, active: false }), "A3 · Empty");

    // The fuller module: named colors, grams, the printer's details, and how fresh it is.
    const full = P.parse(helper({ format: 1, state: "connected", message: "", heard: 1764650000000, print: {
        ...sample, speed: 2, speedPercent: 100, plate: 2, plates: 3, fans: { part: 90, aux: 80, chamber: 80 }, ams: { humidity: 31, temperature: 32 },
        nozzleSize: 0.4, light: "on", wifi: -33,
        trays: [{ slot: 0, type: "PLA", name: "PLA Basic", color: "FFFFFF", colorName: "Jade White", remain: 92, grams: 920, active: true }] } }));
    equal("full: when it was heard", full.heard, 1764650000000);
    equal("model: as Bambu Studio names it", P.parse(helper({ format: 1, state: "connected", model: "P2S", print: sample })).model, "P2S");
    equal("model: markup, a long name or none is empty", ["<b>P2S</b>", "X".repeat(25), 7, undefined].map(model => P.parse(helper({ format: 1, state: "connected", model, print: sample })).model).join("|"), "|||");
    equal("model: none for Maestro's own states", P.parse({ state: "notSetUp", message: "x" }).model, "");
    equal("full: a tray's color name and grams", [full.print.trays[0].colorName, full.print.trays[0].grams].join(), "Jade White,920");
    equal("full: a card is named by its color", P.trayName(full.print.trays[0]), "Jade White");
    equal("full: and its hover says the rest", P.trayText(full.print.trays[0]), "A1 · Jade White · PLA Basic · 92% left, about 920 g · in use");
    equal("full: without a color name, by its material", P.trayName({ colorName: "", name: "PLA Basic", type: "PLA" }), "PLA Basic");
    equal("full: the details, in order", P.details(full.print).map(cell => `${cell.label}: ${cell.value}`).join(" | "),
        "Speed: Standard | Plate: 2 of 3 | Part fan: 90% | Aux fan: 80% | Chamber fan: 80% | Nozzle size: 0.4 mm | Light: On | Wi-Fi: Strong");
    equal("full: Wi-Fi's strength in its hover", P.details(full.print).at(-1).title, "Wi-Fi −33 dBm, strong");
    equal("full: one plate of one isn't worth a line", P.details({ ...full.print, plate: 1, plates: 1 }).some(cell => cell.label === "Plate"), false);
    equal("full: the AMS's climate", P.amsText(full.print.ams), "31% humidity · 32°");
    const spool = { slot: 5, type: "PLA", name: "PLA Basic", color: "000000", colorName: "Black", remain: 8, grams: 1250, meters: 1012, active: false };
    equal("spools: what's left, in grams and meters", [P.gramsText(spool.grams), P.metersText(spool.meters), P.gramsText(null)].join("|"), "1,250 g|1,012 m|");
    equal("spools: the hover says all of it", P.trayText(spool), "B2 · Black · PLA Basic · 8% left, about 1,250 g and 1,012 m");
    equal("spools: material and slot under the name", [P.trayKind(spool), P.trayKind({ ...spool, colorName: "" })].join("|"), "PLA Basic · B2|B2");
    check("spools: 10% or less is nearly out", P.low(spool) && P.low({ ...spool, remain: P.LOW }) && !P.low({ ...spool, remain: P.LOW + 1 }) && !P.low({ ...spool, remain: null }));
    const metered = P.parse(helper({ format: 1, state: "connected", print: { ...sample, trays: [{ slot: 0, remain: 92, meters: 304 }, { slot: 1, meters: -3 }, { slot: 2, meters: 2.5 }] } }));
    equal("spools: meters as whole numbers in range", metered.print.trays.map(tray => tray.meters).join(), "304,,");
    equal("full: Wi-Fi in words", [-50, -60, -70, -80].map(P.wifiText).join(" | "), "−50 dBm, strong | −60 dBm, good | −70 dBm, fair | −80 dBm, weak");
    const oddFull = P.parse(helper({ format: 1, state: "connected", print: { ...sample, speed: 7, fans: { part: 150, aux: "80" }, ams: "wet", nozzleSize: 9, light: "<b>", wifi: 12, trays: [{ slot: 0, colorName: 5, grams: -1 }] } }));
    check("full: odd details are left out", oddFull.print.speed === null && oddFull.print.fans.part === null && oddFull.print.fans.aux === null && oddFull.print.ams === null && oddFull.print.nozzleSize === null && oddFull.print.light === "" && oddFull.print.wifi === null);
    check("full: an odd name or weight is left out", oddFull.print.trays[0].colorName === "" && oddFull.print.trays[0].grams === null);
    equal("full: with nothing extra, no details", P.details(oddFull.print).length, 0);

    const at = new Date(2026, 11, 1, 15, 42).getTime();
    const fresh = state => P.freshness({ state, heard: at }, at + 10000);
    check("fresh: just heard is fresh", !fresh("connected").stale && fresh("connected").text === "");
    equal("fresh: older than 45 s says how long", P.freshness({ state: "connected", heard: at }, at + 3 * 60000).text, "Last heard 3 min ago");
    equal("fresh: and in hours past one", P.freshness({ state: "connected", heard: at }, at + 125 * 60000).text, "Last heard 2 h ago");
    check("fresh: just past the limit is stale", P.freshness({ state: "connected", heard: at }, at + P.STALE + 1000).stale);
    equal("fresh: a printer not answering says since when", fresh("unreachable").text, "Not heard from since 3:42 PM");
    equal("fresh: since yesterday names the day", P.freshness({ state: "unreachable", heard: at }, at + 24 * 3600000).text, "Not heard from since Tue 3:42 PM");
    const kept = P.parse(helper({ format: 1, state: "unreachable", message: "gone", heard: at, print: sample }));
    check("fresh: not answering keeps the last print", kept.print && kept.print.percent === 41 && kept.heard === at);
    check("fresh: a refusal shows no print", P.parse(helper({ format: 1, state: "refused", message: "no", print: sample })).print === null);

    // The state beside the module's name, and the tone of its dot.
    const line = (print, state = "connected", heard = at) => P.stateLine({ state, message: state === "unreachable" ? "The printer isn't answering." : "", heard, print: { ...sample, errors: [], ...print } }, at + 10000);
    const lineText = (...args) => { const shown = line(...args); return `${shown.text} (${shown.tone})`; };
    equal("state: printing, live", lineText({}), "Printing (live)");
    equal("state: what it's doing, when known", lineText({ stage: "PREPARE", step: 7 }), "Preparing · Heating the nozzle (live)");
    equal("state: paused", lineText({ stage: "PAUSE" }), "Paused (paused)");
    equal("state: an error, first of several", lineText({ errors: ["0700_8000_0001_0001", "0300_0100_0001_0007"] }), "Printing · Error 0700_8000_0001_0001 +1 (error)");
    equal("state: and every one in its hover", line({ errors: ["0700_8000_0001_0001", "0300_0100_0001_0007"] }).title, "Printing · Error 0700_8000_0001_0001 +1\nError 0300_0100_0001_0007");
    equal("state: idle", lineText({ stage: "IDLE" }), "Idle (idle)");
    equal("state: out of date says since when", lineText({}, "connected", at - 3 * 60000), "Printing · Last heard 3 min ago (stale)");
    equal("state: not answering, with Maestro's word in its hover", line({}, "unreachable").title, "Printing · Not heard from since 3:42 PM\nThe printer isn't answering.");
    equal("state: nothing beside the name without a print", JSON.stringify(P.stateLine({ state: "notSetUp", message: "x", print: null, heard: null }, at)), JSON.stringify({ text: "", tone: "", title: "" }));
    // The maintenance log (2.15.0).
    const noon = new Date(2026, 11, 2, 12, 0).getTime();
    const ago = count => P.dayOf(noon - count * 86400000);
    const log = P.parseCare({ tasks: [
        { name: "Lubricate the lead screws", every: 90, done: [ago(110), ago(20), ago(20), "2026-02-30", "1999-12-31", 5] },
        { name: "  Clean the build plate ", every: 7, done: [ago(9)] },
        { name: "Cold pull", every: 0, done: [ago(0)] },
        { name: "Check the belts", every: 180, done: [] }
    ] });
    equal("care: tasks as sent, names trimmed", log.map(task => task.name).join("|"), "Lubricate the lead screws|Clean the build plate|Cold pull|Check the belts");
    equal("care: days real, each once, newest first", log[0].done.join(), [ago(20), ago(110)].join());
    const oddLog = P.parseCare({ tasks: [{ name: "Cold pull", every: 731 }, { name: "COLD PULL", every: 3 }, { name: "a\tb\nc", every: -1, done: "2026-01-01" }, { name: "" }, "x", null, { name: "x".repeat(60), every: 7.5 }] });
    equal("care: odd values made plain, a name taken once whatever its case", oddLog.map(task => `${task.name}/${task.every}/${task.done.length}`).join("|"), `Cold pull/0/0|a b c/0/0|${"x".repeat(48)}/0/0`);
    equal("care: at most 12 tasks, 20 days each", [P.parseCare({ tasks: Array.from({ length: 15 }, (_, i) => ({ name: `T${i}`, every: 0, done: Array.from({ length: 25 }, (__, d) => ago(d)) })) })].map(tasks => `${tasks.length}/${tasks[0].done.length}`).join(), "12/20");
    equal("care: nothing sent, nothing kept", P.parseCare({}).length + P.parseCare(null).length, 0);
    equal("care: as Maestro keeps it", P.careText(log.slice(0, 2)), `task\tLubricate the lead screws\t90\ndone\t${ago(20)}\ndone\t${ago(110)}\ntask\tClean the build plate\t7\ndone\t${ago(9)}`);
    equal("care: an empty log is empty", P.careText([]), "");
    equal("care: where each stands", log.map(task => P.careLine(task, noon)).join("|"), "Done 20 days ago · due in 70 days|Done 9 days ago · due 2 days ago|Done today|Not done yet · due");
    equal("care: due tomorrow, today, and done yesterday", [P.careLine({ name: "a", every: 10, done: [ago(9)] }, noon), P.careLine({ name: "a", every: 10, done: [ago(10)] }, noon), P.careLine({ name: "a", every: 0, done: [ago(1)] }, noon), P.careLine({ name: "a", every: 3, done: [ago(1)] }, noon)].join("|"),
        "Done 9 days ago · due tomorrow|Done 10 days ago · due today|Done yesterday|Done yesterday · due in 2 days");
    equal("care: due counts what's past its interval, or never done with one", P.dueCount(log, noon), 2);
    check("care: a task without an interval is never due", !P.careState({ name: "a", every: 0, done: [] }, noon).due && !P.careState(log[2], noon).due);
    check("care: days count across a clock change", P.careState({ name: "a", every: 0, done: ["2026-11-01"] }, new Date(2026, 10, 2, 0, 30).getTime()).since === 1 && P.careState({ name: "a", every: 0, done: ["2026-03-07"] }, new Date(2026, 2, 9, 23, 30).getTime()).since === 2);
    equal("care: its days in its hover, the year when another", P.careHistory({ name: "a", every: 0, done: ["2026-11-12", "2026-08-10", "2025-05-02"] }, noon), "Done Nov 12, Aug 10 and May 2, 2025");
    equal("care: one day, and none", [P.careHistory({ name: "a", every: 0, done: ["2026-11-12"] }, noon), P.careHistory({ name: "a", every: 0, done: [] }, noon)].join("|"), "Done Nov 12|");
    const today = P.dayOf(noon);
    equal("care: added with no interval and no days", JSON.stringify(P.careAdd(log, "  Clean the nozzle ").at(-1)), JSON.stringify({ name: "Clean the nozzle", every: 0, done: [] }));
    check("care: not added twice, empty, or past 12", P.careAdd(log, "cold PULL") === log && P.careAdd(log, "   ") === log && P.careAdd(Array.from({ length: 12 }, (_, i) => ({ name: `T${i}`, every: 0, done: [] })), "More").length === 12);
    check("care: renamed, unless to another's name or nothing", P.careRename(log, 2, "Cold pulls")[2].name === "Cold pulls" && P.careRename(log, 2, "check the belts") === log && P.careRename(log, 2, " ") === log);
    equal("care: an interval set, or cleared", [P.careEvery(log, 2, 30)[2].every, P.careEvery(log, 0, 0)[0].every, P.careEvery(log, 0, 900)[0].every].join(), "30,0,0");
    equal("care: done today adds a day", P.careDone(log, 1, today, today)[1].done.join(), [today, ago(9)].join());
    check("care: done again today, or on a day to come, changes nothing", P.careDone(log, 2, today, today) === log && P.careDone(log, 1, ago(-1), today) === log && P.careDone(log, 1, "2026-13-01", today) === log);
    equal("care: the last day corrected", P.careLast(log, 0, ago(18), today)[0].done.join(), [ago(18), ago(110)].join());
    equal("care: the last day cleared, the one before is last", P.careLast(log, 0, "", today)[0].done.join(), ago(110));
    check("care: the last day can't be one to come", P.careLast(log, 0, ago(-2), today) === log);
    equal("care: removed", P.careRemove(log, 1).map(task => task.name).join("|"), "Lubricate the lead screws|Cold pull|Check the belts");
    check("care: days are real ones from 2000", P.isDay("2024-02-29") && !P.isDay("2026-02-29") && !P.isDay("1999-12-31") && !P.isDay("2026-1-01") && !P.isDay(20260101));

})();
