"use strict";
// The Podium's added modules (2.0.0): Weather, Top Apps, Network, Audio,
// Controllers, Pinned Notes, Recent Unlocks and Timer (and since 2.12.0
// Routines, drawn by routinesview.js, and since 2.15.0 Printer). Each starts hidden; Arrange
// shows it. What a module needs is asked for only while it shows.

const homeShowing = id => $("home").classList.contains("active") && !homeModule(id)?.hidden && pageSeen();

// ---- polling: weather every 10 minutes (Maestro answers from a 30-minute
// cache), network, apps and (2.15.0) the printer every 3 seconds, while their modules show.

let homeExtrasTimer = null;
let homeStatsSoon = null;
let weatherAskedAt = 0;

function askHomeExtras(force = false) {
    if (homeShowing("weather") && (force || Date.now() - weatherAskedAt > 600000)) {
        weatherAskedAt = Date.now();
        send("GetWeather");
    }
    const stats = ["network", "processes"].filter(homeShowing);
    if (stats.length) send("GetHomeStats", stats.join(","));
    if (homeShowing("printer")) send("GetPrinter");
    // Its maintenance log, once, for the wrench's dot.
    if (homeShowing("printer") && printerCare === null) send("GetPrinterCare");
    // Network and Top Apps are rates, so a first reading only starts one. On
    // opening, the second comes a second later, not at the next poll, so they
    // fill while the start screen is still up (2.2.0).
    if (force && stats.length) {
        clearTimeout(homeStatsSoon);
        homeStatsSoon = setTimeout(() => {
            const showing = ["network", "processes"].filter(homeShowing);
            if (showing.length) send("GetHomeStats", showing.join(","));
        }, 1000);
    }
}

function startHomeExtras() {
    stopHomeExtras();
    askHomeExtras(true);
    pollStarted("homeExtras");
    homeExtrasTimer = setInterval(() => {
        if (!$("home").classList.contains("active")) stopHomeExtras();
        else pollIfSeen("homeExtras", askHomeExtras);
    }, 3000);
}

function stopHomeExtras() {
    if (homeExtrasTimer !== null) clearInterval(homeExtrasTimer);
    homeExtrasTimer = null;
    clearTimeout(homeStatsSoon);
}

// ---- Weather

const weatherState = { enabled: null, data: null, error: "" };

function renderHomeWeather() {
    const box = $("homeWeather");
    if (!box) return;
    if (weatherState.enabled === false) {
        box.replaceChildren(element("p", "module-empty", "Weather is off. Turn it on in Today's Settings."));
        return;
    }
    const data = weatherState.data;
    if (!data) {
        box.replaceChildren(weatherState.error ? element("p", "module-empty", weatherState.error) : placeholder("lines", 3));
        return;
    }
    const now = element("div", "weather-now");
    now.append(element("strong", "weather-temp", `${Math.round(data.current.temperature)}°`),
        element("span", "weather-condition", Almanac.weatherName(data.current.code)));
    const details = element("p", "weather-details",
        `Feels like ${Math.round(data.current.feelsLike)}° · wind ${Math.round(data.current.wind)} mph · humidity ${Math.round(data.current.humidity)}%`);
    const days = element("ol", "weather-days");
    data.days.forEach((day, index) => {
        const item = element("li", "weather-day");
        const name = index === 0 ? "Today" : new Date(`${day.date}T12:00`).toLocaleDateString("en-US", { weekday: "short" });
        item.append(element("strong", "", name), element("span", "", Almanac.weatherName(day.code)),
            element("span", "weather-range", `${Math.round(day.high)}° / ${Math.round(day.low)}°`),
            element("small", "", Number.isFinite(day.rain) ? `${Math.round(day.rain)}% rain` : ""));
        days.append(item);
    });
    box.replaceChildren(now, details, days);
    box.title = `From Open-Meteo, ${new Date(data.fetched).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })}`;
}

// The weather location's time zone, kept for RetroAchievements' times (2.3.0).
const WEATHER_ZONE_KEY = "maestro.weatherZone";

function weatherZone() {
    try { return Games.cleanZone(localStorage.getItem(WEATHER_ZONE_KEY) || ""); } catch { return ""; }
}

function handleWeather(text) {
    const data = Almanac.parseWeather(text);
    if (data) {
        weatherState.data = { ...data, fetched: Date.now() };
        weatherState.error = "";
        const zone = Games.cleanZone(data.zone);
        if (zone) try { localStorage.setItem(WEATHER_ZONE_KEY, zone); } catch { /* not kept */ }
    } else if (!weatherState.data) {
        weatherState.error = "The weather couldn't be read.";
    }
    renderHomeWeather();
}

// ---- Top Apps and Network

// The last readings, kept so a change of height (2.9.0) can redraw them.
let homeStatsData = null;
// What each list shows, so the same readings aren't drawn again (2.14.1).
const homeStatsDrawn = { processes: "", network: "" };

function renderHomeStats(data = homeStatsData) {
    if (!data) return;
    homeStatsData = data;
    const drawn = (part, value) => {
        const key = JSON.stringify(value) ?? "";
        if (homeStatsDrawn[part] === key) return true;
        homeStatsDrawn[part] = key;
        return false;
    };
    if (data.processes && typeof data.processes === "object" && !drawn("processes", [homeRoom("processes", 3, 4), data.processes])) {
        const list = (items, unit) => {
            const rows = element("ol", "stat-list");
            (Array.isArray(items) ? items : []).slice(0, homeRoom("processes", 3, 4)).forEach(item => {
                if (!item || typeof item.name !== "string" || !Number.isFinite(item.value)) return;
                const row = element("li", "stat-row");
                row.append(element("span", "stat-name", item.name), element("strong", "stat-value", unit(item.value)));
                rows.append(row);
            });
            if (!rows.children.length) rows.append(element("li", "module-empty", "Nothing yet"));
            return rows;
        };
        const memory = value => value >= 1024 ? `${(value / 1024).toFixed(1)} GB` : `${Math.round(value)} MB`;
        $("homeProcesses").replaceChildren(
            element("h3", "stat-heading", "Processor"), list(data.processes.cpu, value => `${value < 10 ? value.toFixed(1) : Math.round(value)}%`),
            element("h3", "stat-heading", "Memory"), list(data.processes.memory, memory));
    }
    if (data.network !== undefined && !drawn("network", data.network)) {
        const box = $("homeNetwork");
        const net = data.network;
        if (!net || !Number.isFinite(net.down) || !Number.isFinite(net.up)) {
            box.replaceChildren(element("p", "module-empty", net === null ? "No network connection is up." : "Measuring…"));
            return;
        }
        const speed = bits => bits >= 1e9 ? `${(bits / 1e9).toFixed(1)} Gb/s` : bits >= 1e6 ? `${(bits / 1e6).toFixed(1)} Mb/s` : `${Math.round(bits / 1e3)} kb/s`;
        const reading = (label, value) => {
            const part = element("div", "net-reading");
            part.append(element("small", "", label), element("strong", "", speed(value * 8)));
            return part;
        };
        const readings = element("div", "net-readings");
        readings.append(reading("Download", net.down), reading("Upload", net.up));
        box.replaceChildren(readings, element("p", "module-empty net-name", typeof net.name === "string" ? net.name.slice(0, 80) : ""));
    }
}

// ---- Audio: the same output list as the power tray, and mute

$("homeMute").addEventListener("click", () => send("Launch", "mute"));

// ---- Controllers: what Games already reads

// What the list shows, so the same controllers aren't drawn again every 3 s (2.14.1).
let homeControllersDrawn = "";

function renderHomeControllers() {
    const list = $("homeControllers");
    if (!list) return;
    const pads = Array.isArray(gamesState.pads) ? gamesState.pads : null;
    const shown = JSON.stringify(pads && pads.slice(0, 4).map(pad => [pad.name, pad.rumble ? powerText(pad.power) : "", pad.connection]));
    if (shown === homeControllersDrawn) return;
    homeControllersDrawn = shown;
    if (!pads) {
        list.replaceChildren(placeholderItem("rows", 2));
        return;
    }
    if (!pads.length) {
        list.replaceChildren(element("li", "module-empty", "No controller connected."));
        return;
    }
    list.replaceChildren(...pads.slice(0, 4).map(pad => {
        const row = element("li", "stat-row");
        const power = pad.rumble ? powerText(pad.power) : "";
        row.append(element("span", "stat-name", String(pad.name || "Controller").slice(0, 60)),
            element("small", "stat-value", power || String(pad.connection || "")));
        return row;
    }));
}

// ---- Pinned Notes

function renderHomePinned() {
    const list = $("homePinned");
    if (!list) return;
    if (!notesLoaded) {
        list.replaceChildren(placeholderItem("lines", 3));
        return;
    }
    const pinned = notesData.notes.filter(note => note.pinned).slice(0, homeRoom("pinned", 6, 9));
    if (!pinned.length) {
        list.replaceChildren(element("li", "module-empty", "Pin a note in Quick Notes to keep it here."));
        return;
    }
    list.replaceChildren(...pinned.map(note => {
        const item = element("li");
        const button = element("button", "module-row");
        button.type = "button";
        button.append(element("span", "module-row-name", noteLabel(note)));
        button.addEventListener("click", () => openNote(note.id));
        item.append(button);
        return item;
    }));
}

// ---- Recent Unlocks: only once Games has fetched them; this page asks for nothing.

function renderHomeUnlocks() {
    const list = $("homeUnlocks");
    if (!list) return;
    const ra = gamesState.ra;
    if (ra.state !== "ok" || (!ra.summary && !ra.recent)) {
        list.replaceChildren(element("li", "module-empty", "Recent unlocks show once Games has loaded your RetroAchievements."));
        return;
    }
    const achievements = Games.parseRetroAchievements(ra.summary, ra.recent).achievements.slice(0, homeRoom("unlocks", 4, 4));
    if (!achievements.length) {
        list.replaceChildren(element("li", "module-empty", "No recent unlocks."));
        return;
    }
    list.replaceChildren(...achievements.map(achievement => {
        const item = element("li", "stat-row");
        const copy = element("span", "stat-name");
        copy.append(element("strong", "", achievement.title), element("small", "", achievement.game || ""));
        item.append(copy, element("span", `ra-points${achievement.hardcore ? " is-hardcore" : ""}`, `${achievement.points}`));
        return item;
    }));
}

// ---- Timer and stopwatch. The timer's end is kept by Maestro, which tells you
// even with the window hidden; the page only draws the time left.

const timerState = { mode: "timer", endsAt: 0, length: 300000, watchStart: 0, watchElapsed: 0 };
let timerTick = null;
// The state the buttons were last drawn for (2.14.1): a tick changes only the time.
let timerDrawn = "";

function formatClock(ms) {
    const total = Math.max(0, Math.round(ms / 1000));
    const hours = Math.floor(total / 3600);
    const minutes = Math.floor((total % 3600) / 60);
    const seconds = total % 60;
    const two = value => String(value).padStart(2, "0");
    return hours ? `${hours}:${two(minutes)}:${two(seconds)}` : `${minutes}:${two(seconds)}`;
}

function renderHomeTimer() {
    const timer = timerState.mode === "timer";
    const now = Date.now();
    const running = timer ? timerState.endsAt > now : timerState.watchStart > 0;
    const shown = timer
        ? (timerState.endsAt ? timerState.endsAt - now : timerState.length)
        : timerState.watchElapsed + (timerState.watchStart ? now - timerState.watchStart : 0);
    const clock = formatClock(shown);
    if ($("timerDisplay").textContent !== clock) $("timerDisplay").textContent = clock;
    const state = [timerState.mode, running, timerState.endsAt > 0, timerState.length, timerState.watchElapsed > 0].join();
    if (state !== timerDrawn) {
        timerDrawn = state;
        $("timerDisplay").classList.toggle("is-done", timer && timerState.endsAt > 0 && timerState.endsAt <= now);
        $("timerPresets").hidden = !timer;
        setIconWord($("timerStart"), running ? (timer ? "close" : "stop") : "play", running ? (timer ? "Cancel" : "Stop") : "Start");
        $("timerStart").disabled = timer && !running && timerState.length <= 0;
        $("timerReset").hidden = timer || running || !timerState.watchElapsed;
        document.querySelectorAll("#timerModes [data-timer-mode]").forEach(button => button.setAttribute("aria-pressed", String(button.dataset.timerMode === timerState.mode)));
        document.querySelectorAll("#timerPresets [data-minutes]").forEach(button => button.setAttribute("aria-pressed", String(Number(button.dataset.minutes) * 60000 === timerState.length)));
    }
    // It ticks only while it can be seen (2.14.1); Maestro keeps the end, and
    // showing the module, the Podium or the window draws it again.
    const ticking = homeShowing("timer") && ((timer && timerState.endsAt > now) || (!timer && timerState.watchStart));
    if (ticking && timerTick === null) timerTick = setInterval(renderHomeTimer, 250);
    if (!ticking && timerTick !== null) {
        clearInterval(timerTick);
        timerTick = null;
    }
}

document.querySelectorAll("#timerModes [data-timer-mode]").forEach(button => button.addEventListener("click", () => {
    timerState.mode = button.dataset.timerMode;
    renderHomeTimer();
}));
document.querySelectorAll("#timerPresets [data-minutes]").forEach(button => button.addEventListener("click", () => {
    if (timerState.endsAt > Date.now()) return;
    timerState.length = Number(button.dataset.minutes) * 60000;
    timerState.endsAt = 0;
    renderHomeTimer();
}));
$("timerStart").addEventListener("click", () => {
    const now = Date.now();
    if (timerState.mode === "timer") {
        if (timerState.endsAt > now) {
            timerState.endsAt = 0;
            send("CountdownTimer", "0");
        } else if (timerState.length > 0) {
            timerState.endsAt = now + timerState.length;
            send("CountdownTimer", String(Math.round(timerState.length / 1000)));
        }
    } else if (timerState.watchStart) {
        timerState.watchElapsed += now - timerState.watchStart;
        timerState.watchStart = 0;
    } else {
        timerState.watchStart = now;
    }
    renderHomeTimer();
});
$("timerReset").addEventListener("click", () => {
    timerState.watchElapsed = 0;
    timerState.watchStart = 0;
    renderHomeTimer();
});

// ---- Printer (2.15.0): asked for every 3 s while the module shows. Maestro
// starts its helper at the first ask, and the helper stops itself once the
// asking stops. The last report stays, so showing the module again draws it at
// once. Its model and state sit beside the module's name. One square holds the
// whole print: the job and how far along, its readings (time left, when it's
// done, the layer, the temperatures, the AMS's humidity; between prints the
// nozzle size, light and Wi-Fi in place of the times), and a row per AMS
// spool with what's left as a bar, a percentage, grams and meters. Wider, the
// print, the spools and the printer's details (speed, plate, fans, nozzle,
// light, Wi-Fi) stand side by side; taller, each spool adds its material and
// slot, and the details follow.

let printerView = null;
// What the module shows, its room and the minute (the finish time, how long
// since it was heard), so a report that changes nothing shown isn't drawn again.
let printerDrawn = "";

function receivePrinter(message) {
    printerView = MaestroPrinter.parse(message);
    renderHomePrinter();
    // The wrench's dot, as the days turn.
    renderPrinterCare();
}

const printerRoom = () => ({ width: Math.min(Math.max(homeLayout?.widths?.printer ?? 1, 1), 3), height: tallness("printer") });

// Readings and details alike: a label over its value, all of it in the hover.
function printerCells(className, cells, label) {
    const list = element("dl", className);
    list.setAttribute("aria-label", label);
    list.append(...cells.map(cell => {
        const item = element("div", `printer-cell${cell.heating ? " is-heating" : ""}`);
        item.append(element("dt", "", cell.label), element("dd", "", cell.value));
        if (cell.title) item.title = cell.title;
        return item;
    }));
    return list;
}

// A spool: its color, its name (and, with room, its material and slot), and
// what's left as a bar, a percentage, grams and meters.
function printerTray(tray, roomy) {
    const P = MaestroPrinter;
    const known = tray.remain !== null;
    const item = element("li", `printer-tray${tray.active ? " is-active" : ""}${tray.color ? "" : " is-empty"}${P.low(tray) ? " is-low" : ""}`);
    const swatch = element("span", "printer-swatch");
    if (tray.color) swatch.style.backgroundColor = `#${tray.color}`;
    const words = element("span", "printer-tray-words");
    words.append(element("span", "printer-tray-name", P.trayName(tray)));
    if (roomy) words.append(element("small", "printer-tray-kind", P.trayKind(tray)));
    const track = element("span", `printer-left${known ? "" : " is-unknown"}`);
    if (known) {
        const fill = element("b");
        fill.style.width = `${tray.remain}%`;
        track.append(fill);
    }
    item.append(swatch, words, track,
        element("span", "printer-tray-percent", known ? `${tray.remain}%` : ""),
        element("span", "printer-tray-amount", P.gramsText(tray.grams)),
        element("span", "printer-tray-amount", P.metersText(tray.meters)));
    item.title = P.trayText(tray);
    item.setAttribute("aria-label", P.trayText(tray));
    return item;
}

function renderHomePrinter() {
    const box = $("homePrinter");
    const state = $("homePrinterState");
    if (!box || !state) return;
    const view = printerView;
    const room = printerRoom();
    const now = Date.now();
    const shown = JSON.stringify([view, room, Math.floor(now / 60000)]);
    if (shown === printerDrawn) return;
    printerDrawn = shown;
    const P = MaestroPrinter;
    const line = P.stateLine(view, now);
    state.textContent = line.text;
    state.dataset.tone = line.tone;
    state.title = line.title;
    const model = $("homePrinterModel");
    if (model) model.textContent = view?.model ?? "";
    box.className = "home-printer";
    box.dataset.width = String(room.width);
    box.dataset.height = String(room.height);
    if (!view) {
        box.replaceChildren(placeholder("lines", 3));
        return;
    }
    const print = view.print;
    if (!print) {
        const waiting = view.state === "starting" || view.state === "connecting";
        box.replaceChildren(element("p", "module-empty", view.message || (waiting ? "Connecting to the printer…" : "The printer's status couldn't be read.")));
        return;
    }
    box.classList.toggle("is-stale", P.freshness(view, now).stale);
    const percent = P.progress(print);
    const job = element("section", "printer-job");
    job.setAttribute("aria-label", "Print");
    const headline = element("div", "printer-headline");
    const name = element("strong", `printer-name${print.job ? "" : " is-none"}`, print.job || "No print");
    // The job ends in an ellipsis when it's long; all of it shows on hover.
    if (print.job) name.title = print.job;
    headline.append(name);
    if (percent !== null) headline.append(element("span", "printer-percent", `${percent}%`));
    job.append(headline);
    if (percent !== null) {
        // A failed print's bar, where it stopped, is burgundy.
        const track = element("span", `home-bar printer-bar${print.stage === "FAILED" ? " is-failed" : ""}`);
        const fill = element("b");
        fill.style.width = `${percent}%`;
        track.append(fill);
        track.setAttribute("role", "progressbar");
        track.setAttribute("aria-label", "Progress");
        track.setAttribute("aria-valuenow", String(percent));
        job.append(track);
    }
    const roomy = room.width > 1 || room.height > 1;
    // In one square the AMS's humidity is a reading, and between prints the
    // printer's details are too; with room, the spools' line and the details say them.
    const readings = P.readings(print, now, view.state === "unreachable", !roomy);
    if (readings.length) job.append(printerCells("printer-readings", readings, "Readings"));
    const parts = [job];
    if (print.trays.length) {
        const spools = element("section", "printer-spools");
        spools.setAttribute("aria-label", "Filament");
        if (roomy) {
            const head = element("p", "printer-spools-head");
            head.append(element("span", "", "AMS"), element("span", "", P.amsText(print.ams)));
            spools.append(head);
        }
        const list = element("ul", "printer-trays");
        list.append(...print.trays.map(tray => printerTray(tray, room.height > 1)));
        spools.append(list);
        parts.push(spools);
    }
    const more = roomy ? P.details(print) : [];
    if (more.length) parts.push(printerCells("printer-details", more, "Printer details"));
    box.replaceChildren(...parts);
}

// ---- The printer's maintenance log (2.15.0). The wrench beside the printer's
// state opens it in a dialog, and carries a gold dot while a task is due. A task has a
// name, every how many days it comes due (none, if left empty) and the days it
// was done: the date field sets or corrects the last, Done today adds another,
// and the row's hover lists them all. Each change sends the whole log, which
// Maestro checks again, keeps in data\printer-care.txt and sends back.

let printerCare = null;      // the tasks, once Maestro has sent them
let printerCareDrawn = "";   // the log and the day the list was drawn for

function receivePrinterCare(data) {
    printerCare = MaestroPrinter.parseCare(data);
    renderPrinterCare();
}

function printerCareFailed(message) {
    $("printerCareStatus").textContent = typeof message === "string" ? message : "The maintenance log couldn't be saved.";
}

function savePrinterCare(tasks) {
    if (tasks === printerCare) return;
    printerCare = tasks;
    $("printerCareStatus").textContent = "";
    send("SavePrinterCare", MaestroPrinter.careText(tasks));
    renderPrinterCare();
}

function renderPrinterCare() {
    const P = MaestroPrinter;
    const now = Date.now();
    const button = $("homePrinterCareButton");
    const due = printerCare ? P.dueCount(printerCare, now) : 0;
    button.classList.toggle("is-due", due > 0);
    button.title = due ? `Maintenance: ${due} task${due === 1 ? "" : "s"} due` : "Maintenance";
    button.setAttribute("aria-label", button.title);
    if ($("printerCareDialog").hidden) return;
    const drawn = JSON.stringify([printerCare, P.dayOf(now)]);
    if (drawn === printerCareDrawn) return;
    printerCareDrawn = drawn;
    const list = $("printerCareList");
    if (printerCare === null) list.replaceChildren(placeholder("lines", 2));
    else if (!printerCare.length) list.replaceChildren(element("li", "printer-care-empty", "Nothing kept yet. Add what you do to keep the printer running, and how often."));
    else {
        // Rows are made again only when tasks come or go; otherwise each is
        // filled in place, so a field in use keeps its focus and what's typed in it.
        if (list.querySelectorAll(".printer-care-row").length !== printerCare.length) list.replaceChildren(...printerCare.map((task, index) => printerCareRow(index)));
        list.querySelectorAll(".printer-care-row").forEach((row, index) => fillPrinterCareRow(row, printerCare[index], now));
    }
    const full = printerCare !== null && printerCare.length >= P.CARE.tasks;
    $("printerCareName").disabled = printerCare === null || full;
    $("printerCareName").placeholder = full ? `${P.CARE.tasks} tasks at most` : "Add a task, such as a cold pull";
}

// A task: its name and interval, then when it was last done (and when it
// comes due), the day it was last done, Done today, and Remove. Each control
// acts on the task at its place in the log as it stands then.
function printerCareRow(index) {
    const P = MaestroPrinter;
    const row = element("li", "printer-care-row");
    row.dataset.index = String(index);
    const name = element("input", "printer-care-name");
    name.type = "text";
    name.maxLength = P.CARE.name;
    name.dataset.part = "name";
    name.setAttribute("aria-label", "Task");
    name.addEventListener("change", () => {
        const next = P.careRename(printerCare, index, name.value);
        if (next === printerCare) name.value = printerCare[index].name;
        else savePrinterCare(next);
    });
    const every = element("label", "printer-care-every");
    const days = element("input");
    days.type = "number";
    days.min = "0";
    days.max = String(P.CARE.every);
    days.step = "1";
    days.placeholder = "–";
    days.dataset.part = "every";
    days.addEventListener("change", () => {
        const value = days.value.trim() === "" ? 0 : Number(days.value);
        if (Number.isInteger(value) && value >= 0 && value <= P.CARE.every) savePrinterCare(P.careEvery(printerCare, index, value));
        else days.value = printerCare[index].every ? String(printerCare[index].every) : "";
    });
    every.append(element("span", "", "Every"), days, element("span", "", "days"));
    const remove = iconButton("trash", "Remove", "link-button printer-care-remove");
    remove.dataset.part = "remove";
    remove.addEventListener("click", async () => {
        const task = printerCare[index];
        if (task.done.length) {
            const count = task.done.length;
            const confirmed = await confirmDialog({ title: `Remove ${task.name}?`, message: `The ${count === 1 ? "day" : `${count} days`} it was done ${count === 1 ? "is" : "are"} forgotten.`, confirmLabel: "Remove", danger: true });
            if (!confirmed || printerCare[index] !== task) return;
        }
        savePrinterCare(P.careRemove(printerCare, index));
        $("printerCareName").focus();
    });
    const last = element("input", "printer-care-date");
    last.type = "date";
    last.dataset.part = "last";
    last.addEventListener("change", () => {
        const next = P.careLast(printerCare, index, last.value, P.dayOf(Date.now()));
        if (next === printerCare) last.value = printerCare[index].done[0] ?? "";
        else savePrinterCare(next);
    });
    const done = element("button", "secondary printer-care-done", "Done today");
    done.type = "button";
    done.dataset.part = "done";
    done.addEventListener("click", () => {
        const today = P.dayOf(Date.now());
        savePrinterCare(P.careDone(printerCare, index, today, today));
    });
    row.append(name, every, remove, element("p", "printer-care-line"), last, done);
    return row;
}

// A row filled from its task: what a field in use holds is left as it is.
function fillPrinterCareRow(row, task, now) {
    const P = MaestroPrinter;
    const part = name => row.querySelector(`[data-part="${name}"]`);
    const set = (name, value) => {
        if (part(name) !== document.activeElement) part(name).value = value;
    };
    row.classList.toggle("is-due", P.careState(task, now).due);
    row.title = P.careHistory(task, now);
    set("name", task.name);
    set("every", task.every ? String(task.every) : "");
    set("last", task.done[0] ?? "");
    part("last").max = P.dayOf(now);
    part("every").setAttribute("aria-label", `${task.name}: due every how many days (empty for no interval)`);
    part("last").setAttribute("aria-label", `${task.name}: last done`);
    part("remove").setAttribute("aria-label", `Remove ${task.name}`);
    part("remove").title = `Remove ${task.name}`;
    part("done").setAttribute("aria-label", `${task.name}: done today`);
    row.querySelector(".printer-care-line").textContent = P.careLine(task, now);
}

function togglePrinterCare(open = $("printerCareDialog").hidden) {
    const dialog = $("printerCareDialog");
    if (dialog.hidden === !open) return;
    dialog.hidden = !open;
    if (!open) {
        $("homePrinterCareButton").focus();
        return;
    }
    printerCareDrawn = "";
    $("printerCareStatus").textContent = "";
    if (printerCare === null) send("GetPrinterCare");
    renderPrinterCare();
    requestAnimationFrame(() => {
        if (!dialog.hidden) ($("printerCareList").querySelector(".printer-care-name") ?? $("printerCareName")).focus();
    });
}

$("homePrinterCareButton").addEventListener("click", () => togglePrinterCare(true));
$("printerCareClose").addEventListener("click", () => togglePrinterCare(false));
$("printerCareDialog").addEventListener("click", event => {
    if (event.target === $("printerCareDialog")) togglePrinterCare(false);
});
$("printerCareDialog").addEventListener("keydown", event => {
    if (event.key !== "Escape") return;
    event.preventDefault();
    event.stopPropagation();
    togglePrinterCare(false);
});
$("printerCareAdd").addEventListener("submit", event => {
    event.preventDefault();
    const input = $("printerCareName");
    if (printerCare === null) return;
    const next = MaestroPrinter.careAdd(printerCare, input.value);
    if (next === printerCare) {
        $("printerCareStatus").textContent = input.value.trim() ? "A task by that name is already kept." : "";
        return;
    }
    input.value = "";
    savePrinterCare(next);
    // The new task's interval, to be set next.
    requestAnimationFrame(() => $("printerCareList").querySelector(`[data-index="${next.length - 1}"] [data-part="every"]`)?.focus());
});

function renderHomeModules() {
    renderHomeWeather();
    renderHomePrinter();
    renderHomeControllers();
    renderHomePinned();
    renderHomeUnlocks();
    renderHomeTimer();
    renderHomeRoutines();
}

renderHomeModules();

$("weatherEnabled").addEventListener("change", () => {
    $("weatherEnabled").disabled = true;
    send("SetWeather", $("weatherEnabled").checked ? "on" : "off");
});
