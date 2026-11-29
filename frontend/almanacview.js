"use strict";
// The almanac beneath the Podium title and its editor in Preferences, with
// the holiday countdowns setting (2.14.3, from app.js). almanac.js parses
// the feeds.

// US holidays as countdowns (1.8.0), on unless turned off; kept on this PC.
const HOLIDAY_COUNTDOWNS = "ascs.holidayCountdowns";
function holidayCountdowns() {
    try { return localStorage.getItem(HOLIDAY_COUNTDOWNS) !== "0"; } catch { return true; }
}
$("holidayCountdowns").checked = holidayCountdowns();
$("holidayCountdowns").addEventListener("change", () => {
    try { localStorage.setItem(HOLIDAY_COUNTDOWNS, $("holidayCountdowns").checked ? "1" : "0"); } catch { /* not kept */ }
    if (almanacState.settings) renderAlmanac();
    if (typeof renderCalendar === "function") renderCalendar();
});

// ------------------------------------------------------------ almanac (1.7.0)
// The strip beneath the Podium title. Moon, daylight, the quote of
// the day and countdowns are worked out here; the Wikipedia feeds arrive
// from ASCS as plain strings (only when enabled) and are parsed by
// ASCSAlmanac, which keeps text and article titles only. Everything is
// rendered with textContent. The line advances when the Podium is
// opened or ↻ is pressed, never on a timer.

const Almanac = globalThis.ASCSAlmanac;
const almanacState = {
    settings: null,
    history: [],
    holidays: [],
    featured: null,
    step: 0,
    day: ""
};

function almanacCell(icon, title, detail) {
    const cell = document.createElement("div");
    cell.className = "alm-cell";
    const copy = document.createElement("div");
    const strong = document.createElement("strong");
    strong.append(...title);
    const small = document.createElement("small");
    small.textContent = detail;
    copy.append(strong, small);
    cell.append(icon, copy);
    return cell;
}

function formatClockTime(date) {
    return date.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
}

function renderAlmanac() {
    const strip = $("homeAlmanac");
    const settings = almanacState.settings;
    if (!strip || !settings || !Almanac) return;
    const now = new Date();
    const today = now.toDateString();
    if (almanacState.day && almanacState.day !== today) {
        // A new day: yesterday's Wikipedia text no longer applies.
        almanacState.history = [];
        almanacState.holidays = [];
        almanacState.featured = null;
    }
    almanacState.day = today;
    strip.replaceChildren();

    // Moon
    const moon = Almanac.moonPhase(now);
    const moonIcon = svgElement("svg", { class: "alm-moon", viewBox: "0 0 32 32", "aria-hidden": "true" });
    moonIcon.append(svgElement("circle", { cx: 16, cy: 16, r: 12, class: "alm-moon-dark" }));
    const lit = Almanac.moonPath(moon.age);
    if (lit) moonIcon.append(svgElement("path", { d: lit, class: "alm-moon-lit" }));
    const phases = Almanac.nextMoonPhases(now);
    const comingPhase = phases.full < phases.new ? ["full", phases.full] : ["new", phases.new];
    strip.append(almanacCell(moonIcon, [moon.name], `${Math.round(moon.illumination * 100)}% lit, ${comingPhase[0]} ${inDays(daysUntil(comingPhase[1], now))}`));

    // Sun
    const sun = Almanac.sunTimes(now, settings.latitude, settings.longitude);
    if (sun) {
        const sunIcon = svgElement("svg", { class: "alm-sun", viewBox: "0 0 32 32", "aria-hidden": "true" });
        sunIcon.append(svgElement("path", { d: "M6 22h20M10 22a6 6 0 0 1 12 0" }), svgElement("path", { d: "M16 9v3M9.2 12.2l2 2M22.8 12.2l-2 2" }));
        const dash = document.createElement("i");
        dash.textContent = " — ";
        const hours = Math.floor(sun.daylightMinutes / 60);
        const yesterday = Almanac.sunTimes(new Date(now.getTime() - 86400000), settings.latitude, settings.longitude);
        const change = yesterday ? sun.daylightMinutes - yesterday.daylightMinutes : 0;
        const versus = !yesterday ? "" : change === 0 ? ", as yesterday" : `, ${change > 0 ? "+" : "−"}${Math.abs(change)} min`;
        strip.append(almanacCell(sunIcon, [formatClockTime(sun.sunrise), dash, formatClockTime(sun.sunset)],
            `${hours} h ${sun.daylightMinutes % 60} m of daylight${versus}`));
    }

    // Where the year is: day and week, and the next solstice or equinox.
    const season = Almanac.seasonNow(now);
    const yearIcon = svgElement("svg", { class: "alm-sun", viewBox: "0 0 32 32", "aria-hidden": "true" });
    yearIcon.append(svgElement("circle", { cx: 16, cy: 16, r: 10 }), svgElement("path", { d: "M16 6v10l6 4" }));
    const yearCell = almanacCell(yearIcon, [`Day ${Almanac.dayOfYear(now)} · Week ${Almanac.isoWeek(now)}`],
        `${season.season}, ${season.progress}% through; the ${season.next} ${inDays(season.days)}`);
    yearCell.title = `The ${season.next}: ${shortDate(season.nextDate)}`;
    strip.append(yearCell);

    // Countdown: the nearest one, with the rest in the tooltip.
    const countdowns = Almanac.countdownItems(holidayCountdowns() ? Almanac.withHolidays(settings.countdowns, now) : settings.countdowns, now);
    if (countdowns.length) {
        const next = countdowns[0];
        const icon = svgElement("svg", { class: "alm-sun alm-countdown", viewBox: "0 0 32 32", "aria-hidden": "true" });
        icon.append(svgElement("rect", { x: 7, y: 8, width: 18, height: 17, rx: 3 }), svgElement("path", { d: "M7 13h18M12 5.5v5M20 5.5v5" }));
        const big = next.days === 0 ? "Today" : next.days === 1 ? "Tomorrow" : `${next.days} days`;
        const cell = almanacCell(icon, [big], next.days <= 1 ? next.name : `until ${next.name}`);
        cell.classList.add("alm-countdown-cell");
        cell.title = countdowns.map(item => item.text).join("\n");
        strip.append(cell);
    }
    strip.classList.toggle("has-countdown", countdowns.length > 0);

    // The rotating line: a fixed stage (two lines of text, so the strip
    // never changes height) with ‹ › controls and position dots.
    const story = document.createElement("div");
    story.className = "alm-cell alm-story";
    const stage = document.createElement("div");
    stage.className = "alm-stage";
    stage.setAttribute("aria-live", "polite");
    const controls = document.createElement("div");
    controls.className = "alm-controls";
    const dots = document.createElement("span");
    dots.className = "alm-dots";
    dots.setAttribute("aria-hidden", "true");
    const arrow = (label, icon, direction) => {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "alm-step";
        button.append(MaestroIcons.create(icon));
        button.setAttribute("aria-label", label);
        button.addEventListener("click", () => {
            stepAlmanac(direction);
            restartAlmanacTimer();
        });
        return button;
    };
    controls.append(arrow("Previous almanac item", "chevron-left", -1), dots, arrow("Next almanac item", "chevron-right", 1));
    story.append(stage, controls);
    strip.append(story);
    strip.hidden = false;
    renderAlmanacStory(0);
}

const shortDate = date => date.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
const inDays = days => days === 0 ? "today" : days === 1 ? "tomorrow" : `in ${days} days`;
const daysUntil = (date, now) => Math.round((new Date(date.getFullYear(), date.getMonth(), date.getDate()) - new Date(now.getFullYear(), now.getMonth(), now.getDate())) / 86400000);

// 2.0.0: golden hour, the moon and meteor showers join the rotating line, all
// worked out on this PC; composers born today come from composers.js.
function almanacSources(now = new Date()) {
    const settings = almanacState.settings;
    const sources = {
        history: almanacState.history,
        holidays: almanacState.holidays,
        featured: almanacState.featured,
        quote: Almanac.quoteFor(globalThis.ASCSQuotes, now),
        composers: Almanac.bornOn(globalThis.ASCSComposers, now)
    };
    if (!settings) return sources;
    const range = pair => `${formatClockTime(pair[0])} to ${formatClockTime(pair[1])}`;
    const hours = Almanac.goldenHours(now, settings.latitude, settings.longitude);
    const evening = hours.eveningGolden && hours.eveningGolden[1] > now;
    const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
    const next = evening ? hours : Almanac.goldenHours(tomorrow, settings.latitude, settings.longitude);
    if (evening) {
        sources.golden = `This evening from ${range(hours.eveningGolden)}${hours.eveningBlue ? `, then blue hour until ${formatClockTime(hours.eveningBlue[1])}` : ""}.`;
    } else if (next.morningGolden) {
        const morningFirst = hours.morningGolden && hours.morningGolden[1] > now;
        const morning = morningFirst ? hours : next;
        sources.golden = `${morningFirst ? "This" : "Tomorrow"} morning from ${range(morning.morningGolden)}${morning.morningBlue ? `, after blue hour from ${formatClockTime(morning.morningBlue[0])}` : ""}.`;
    }
    const moon = Almanac.moonTimes(now, settings.latitude, settings.longitude);
    const phases = Almanac.nextMoonPhases(now);
    const nextPhase = phases.full < phases.new ? ["Full moon", phases.full] : ["New moon", phases.new];
    const riseSet = [moon.rise && `rises at ${formatClockTime(moon.rise)}`, moon.set && `sets at ${formatClockTime(moon.set)}`].filter(Boolean);
    sources.moon = `${riseSet.length ? `Today it ${riseSet.join(" and ")}. ` : ""}${nextPhase[0]} on ${shortDate(nextPhase[1])}, ${inDays(daysUntil(nextPhase[1], now))}.`;
    const showers = Almanac.activeShowers(now);
    if (showers.length) {
        const shower = showers[0];
        sources.showers = showers;
        sources.showerText = shower.days > 0 ? `The ${shower.name} are active, and peak on ${shortDate(shower.peak)}, ${inDays(shower.days)}.`
            : shower.days === 0 ? `The ${shower.name} peak tonight.`
                : `The ${shower.name} are still active; they peaked on ${shortDate(shower.peak)}.`;
    }
    return sources;
}

// Draws the current item into the stage. direction 1 (next) slides the new
// item in from the right and the old one out to the left; -1 reverses that;
// 0 replaces it without animation.
function renderAlmanacStory(direction) {
    const stage = document.querySelector("#homeAlmanac .alm-stage");
    if (!stage || !almanacState.settings) return;
    const item = Almanac.rotationItem(almanacSources(), almanacState.step);
    const story = stage.closest(".alm-story");
    story.hidden = !item;
    renderAlmanacMore();
    if (!item) return;

    const copy = document.createElement(item.title && almanacState.settings.wikipedia ? "button" : "div");
    copy.className = "alm-story-copy";
    if (copy.tagName === "BUTTON") {
        copy.type = "button";
        copy.title = "Read on Wikipedia";
        const title = item.title;
        copy.addEventListener("click", () => send("OpenWikipedia", title));
    }
    const label = document.createElement("span");
    label.className = "alm-label";
    label.textContent = item.label;
    const text = document.createElement("p");
    text.textContent = item.attribution ? `${item.text} — ${item.attribution}` : item.text;
    if (copy.tagName !== "BUTTON") copy.title = text.textContent;
    else copy.title = `${text.textContent}\n\nRead on Wikipedia`;
    copy.append(label, text);

    const dots = story.querySelector(".alm-dots");
    dots.replaceChildren(...Array.from({ length: item.count }, (_, i) => {
        const dot = document.createElement("b");
        if (i === item.position) dot.className = "on";
        return dot;
    }));

    const previous = [...stage.children].filter(child => !child.classList.contains("is-leaving"));
    stage.querySelectorAll(".is-leaving").forEach(child => child.remove());
    if (!direction || !previous.length) {
        stage.replaceChildren(copy);
        return;
    }
    const side = direction > 0 ? "next" : "prev";
    previous.forEach(old => {
        old.classList.remove("enter-next", "enter-prev");
        old.classList.add("is-leaving", `leave-${side}`);
        old.setAttribute("aria-hidden", "true");
        old.tabIndex = -1;
        const done = () => old.remove();
        old.addEventListener("animationend", done, { once: true });
        setTimeout(done, 600);
    });
    copy.classList.add(`enter-${side}`);
    copy.addEventListener("animationend", () => copy.classList.remove(`enter-${side}`), { once: true });
    stage.append(copy);
}

// Today two squares tall (2.9.0): the rotation's other kinds listed under its
// line, each once, following it as it turns. A Wikipedia item opens its article.
function renderAlmanacMore() {
    const strip = $("homeAlmanac");
    strip.querySelector(".alm-more")?.remove();
    if (!almanacState.settings || strip.hidden || typeof tallness !== "function" || tallness("today") < 2) return;
    const sources = almanacSources();
    const first = Almanac.rotationItem(sources, almanacState.step);
    if (!first || first.count < 2) return;
    const list = element("ul", "alm-more");
    for (let offset = 1; offset < Math.min(first.count, 6); offset++) {
        const item = Almanac.rotationItem(sources, almanacState.step + offset);
        const row = element("li");
        const words = item.attribution ? `${item.text} — ${item.attribution}` : item.text;
        const body = item.title && almanacState.settings.wikipedia ? element("button", "alm-more-item") : element("div", "alm-more-item");
        if (body.tagName === "BUTTON") {
            body.type = "button";
            body.title = `${words}\n\nRead on Wikipedia`;
            const title = item.title;
            body.addEventListener("click", () => send("OpenWikipedia", title));
        } else {
            body.title = words;
        }
        body.append(element("span", "alm-label", item.label), element("p", "", words));
        row.append(body);
        list.append(row);
    }
    strip.append(list);
}

function stepAlmanac(direction) {
    almanacState.step += direction;
    renderAlmanacStory(direction);
}

// Rotates every 20 seconds while the Podium is showing, pausing
// while the pointer or keyboard focus is on the strip (so it never moves
// while being read). Pressing ‹ or › restarts the 20 seconds.
const ALMANAC_ROTATE_MS = 20000;
let almanacTimer = null;
let almanacHeld = false;

function restartAlmanacTimer() {
    if (almanacTimer !== null) clearInterval(almanacTimer);
    almanacTimer = setInterval(() => {
        if (almanacHeld || !pageSeen() || !$("home").classList.contains("active")) return;
        if (!almanacState.settings || $("homeAlmanac").hidden) return;
        stepAlmanac(1);
    }, ALMANAC_ROTATE_MS);
}

["pointerenter", "focusin"].forEach(type =>
    $("homeAlmanac").addEventListener(type, () => { almanacHeld = true; }));
$("homeAlmanac").addEventListener("pointerleave", () => {
    almanacHeld = $("homeAlmanac").contains(document.activeElement);
});
$("homeAlmanac").addEventListener("focusout", event => {
    almanacHeld = $("homeAlmanac").matches(":hover") || $("homeAlmanac").contains(event.relatedTarget);
});
restartAlmanacTimer();

// Called when the Podium is opened again: next item, fresh feeds.
function advanceAlmanac() {
    if (!almanacState.settings) return;
    almanacState.step++;
    renderAlmanac();
    restartAlmanacTimer();
    send("GetAlmanac");
}

function handleAlmanacFeed(kind, raw) {
    if (!Almanac) return;
    if (kind === "featured") {
        const parsed = Almanac.parseFeatured(raw);
        almanacState.history = parsed.history;
        almanacState.featured = parsed.featured;
    } else if (kind === "holidays") {
        almanacState.holidays = Almanac.parseHolidays(raw);
    } else {
        return;
    }
    renderAlmanac();
}

// ---- Preferences: almanac editor

function countdownRow(item = { date: "", name: "" }) {
    const row = document.createElement("div");
    row.className = "countdown-row";
    const date = document.createElement("input");
    date.type = "text";
    date.className = "countdown-date";
    date.maxLength = 10;
    date.placeholder = "12-25";
    date.value = item.date;
    date.setAttribute("aria-label", "Countdown date");
    const name = document.createElement("input");
    name.type = "text";
    name.className = "countdown-name";
    name.maxLength = 60;
    name.placeholder = "Name, such as Christmas";
    name.value = item.name;
    name.setAttribute("aria-label", "Countdown name");
    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "secondary danger";
    makeIconOnly(remove, "trash", "Remove this countdown");
    remove.addEventListener("click", () => {
        row.remove();
        updateCountdownsEmpty();
    });
    row.append(date, name, remove);
    return row;
}

function updateCountdownsEmpty() {
    const count = $("countdownRows").children.length;
    $("countdownsEmpty").hidden = count > 0;
    $("addCountdownButton").disabled = count >= 12;
}

function loadAlmanacSettings(data) {
    almanacState.settings = {
        wikipedia: data.wikipedia === true,
        place: typeof data.place === "string" ? data.place : "New York City",
        latitude: Number.isFinite(data.latitude) ? data.latitude : 40.7128,
        longitude: Number.isFinite(data.longitude) ? data.longitude : -74.006,
        countdowns: Array.isArray(data.countdowns)
            ? data.countdowns.filter(item => typeof item?.date === "string" && typeof item?.name === "string")
            : []
    };
    if (!almanacState.settings.wikipedia) {
        almanacState.history = [];
        almanacState.holidays = [];
        almanacState.featured = null;
    }
    const s = almanacState.settings;
    $("almanacWikipedia").checked = s.wikipedia;
    $("almanacWikipedia").disabled = false;
    const ns = s.latitude >= 0 ? "N" : "S";
    const ew = s.longitude >= 0 ? "E" : "W";
    $("almanacPlace").textContent = `${s.place} · ${Math.abs(s.latitude).toFixed(2)}° ${ns}, ${Math.abs(s.longitude).toFixed(2)}° ${ew}`;
    $("countdownRows").replaceChildren(...s.countdowns.map(countdownRow));
    updateCountdownsEmpty();
    renderAlmanac();
    // Countdowns also show in the Calendar (calendarview.js).
    if (typeof renderCalendar === "function") renderCalendar();
}

$("addCountdownButton").addEventListener("click", () => {
    const row = countdownRow();
    $("countdownRows").append(row);
    updateCountdownsEmpty();
    row.querySelector("input").focus();
});

function setAlmanacStatus(text) {
    $("almanacStatus").textContent = text;
    $("countdownStatus").textContent = text;
}

// Almanac and Countdowns save together (one payload), from Preferences or the
// Countdowns dialog in the Calendar.
function saveAlmanacPreferences() {
    const lines = [$("almanacWikipedia").checked ? "1" : "0"];
    let problem = "";
    $("countdownRows").querySelectorAll(".countdown-row").forEach(row => {
        const date = row.querySelector(".countdown-date").value.trim();
        const name = row.querySelector(".countdown-name").value.trim();
        if (!date && !name) return;
        if (/[|\r\n]/.test(date + name)) problem = "Countdowns cannot contain | or line breaks.";
        lines.push(`${date}|${name}`);
    });
    if (problem) {
        setAlmanacStatus(problem);
        return;
    }
    setAlmanacStatus("Saving…");
    if (!send("SaveAlmanac", lines.join("\n"))) setAlmanacStatus("Unable to contact Maestro.");
}
$("almanacWikipedia").addEventListener("change", () => {
    if (almanacState.settings) saveAlmanacPreferences();
});
