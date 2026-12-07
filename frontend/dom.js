"use strict";
// Loaded first (2.14.3, from app.js), so a page error in any later file is
// reported: then the helpers every page builds its elements with. $, element
// and iconButton; the loading shapes (placeholder) and empty states; SVG
// elements; and the wheel and drag-scroll helpers for strips of tabs.

// Page errors are written to the ASCS log (and so ASCS Logs), at most ten
// per session, so a problem in the page is never invisible.
let reportedPageErrors = 0;
function reportPageError(message, where) {
    notePageError(message);
    if (reportedPageErrors >= 10) return;
    reportedPageErrors++;
    const text = `${String(message ?? "unknown error")} ${where || ""}`.replace(/[\r\n]+/g, " ").slice(0, 300);
    try {
        window.chrome?.webview?.postMessage(`ClientError\n${text}`);
    } catch {
        // nothing more can be done
    }
}
window.addEventListener("error", event =>
    reportPageError(event.message, `(${String(event.filename || "").split("/").pop()}:${event.lineno || 0})`));
window.addEventListener("unhandledrejection", event =>
    reportPageError(event.reason?.message || event.reason, "(promise)"));

// A page error also shows in the title bar. It can happen before app.js has
// run, so the chip is drawn when it's able to be.
function notePageError(message) {
    try {
        unseenPageErrors++;
        lastPageError = String(message ?? "unknown error").slice(0, 200);
        renderTopStatus();
    } catch {
        window.addEventListener("DOMContentLoaded", () => {
            try {
                unseenPageErrors = Math.max(unseenPageErrors, 1);
                lastPageError = String(message ?? "unknown error").slice(0, 200);
                renderTopStatus();
            } catch {
                // the log still has it
            }
        }, { once: true });
    }
}

const $ = id => document.getElementById(id);

const SVG_NS = "http://www.w3.org/2000/svg";

function svgElement(name, attributes = {}) {
    const element = document.createElementNS(SVG_NS, name);
    Object.entries(attributes).forEach(([key, value]) => element.setAttribute(key, String(value)));
    return element;
}

function element(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
}

// The icon rules (2.10.0). A repeated action in a row or a list is an icon
// alone, named for screen readers and in its tooltip; a transport or sound
// action keeps its word beside its icon; anything else (Undo, Save, a dialog's
// buttons, a menu) is words only.
function iconButton(icon, label, className = "secondary", title = label) {
    const button = element("button", `${className} icon-action`);
    button.type = "button";
    button.setAttribute("aria-label", label);
    button.title = title;
    button.append(MaestroIcons.create(icon));
    return button;
}

// An existing button made an icon alone; its tooltip, if it had none, is its name.
function makeIconOnly(button, icon, label) {
    button.classList.add("icon-action");
    button.setAttribute("aria-label", label);
    if (!button.title) button.title = label;
    button.replaceChildren(MaestroIcons.create(icon));
    return button;
}

// An icon beside the button's word; called again when the word changes
// (Play to Stop), so the icon follows it.
function setIconWord(button, icon, word) {
    button.classList.add("icon-word");
    button.replaceChildren(MaestroIcons.create(icon), element("span", "", word));
}

// A status that says what's happening ("Starting the calendar server…",
// "Measuring") while it happens (2.0.0). Something on its way shows its shape
// instead: placeholder(), below.
function loadingNote(text) {
    const note = element("p", "loading-note", text);
    note.setAttribute("role", "status");
    return note;
}

// Loading shown as the shape of what's coming (2.2.0): each kind is the layout
// it holds the place of, so a module keeps its size and nothing moves when it
// fills. The shapes appear only if the wait lasts past 180 ms, so a page filled
// ahead of time never flashes them, and they breathe in step across the page
// (each starts at the same point of one 3.2 s cycle). Not with reduced motion.
const PLACEHOLDER_CYCLE = 3200;
const PLACEHOLDER_WIDTHS = ["58%", "44%", "70%", "36%", "52%", "64%", "40%", "48%"];
function skelShape(kind = "", width = "", height = "") {
    const node = element("span", kind ? `skel-shape is-${kind}` : "skel-shape");
    if (width) node.style.width = width;
    if (height) node.style.height = height;
    return node;
}
function skelGroup(className, ...children) {
    const node = element("span", className);
    node.append(...children);
    return node;
}
const PLACEHOLDERS = {
    // A name and, at the end, its date or value: Next Up, saved arrangements.
    rows: (count = 3) => Array.from({ length: count }, (_, i) =>
        skelGroup("skel-row is-split", skelShape("", PLACEHOLDER_WIDTHS[i % 8]), skelShape("", i % 2 ? "12%" : "18%"))),
    // A mark, then a line: Today, the calendars.
    marked: (count = 4) => Array.from({ length: count }, (_, i) =>
        skelGroup("skel-row", skelShape("dot"), skelShape("", PLACEHOLDER_WIDTHS[(i + 2) % 8]))),
    // Today: the almanac's lines, then the quote.
    today: () => [...PLACEHOLDERS.marked(4), skelShape("", "92%"), skelShape("", "40%")],
    // Lines of text: weather, pinned notes.
    lines: (count = 3) => Array.from({ length: count }, (_, i) => skelShape("", PLACEHOLDER_WIDTHS[(i + 4) % 8])),
    // Pills: countdowns, saved arrangements as buttons.
    pills: (count = 3) => Array.from({ length: count }, () => skelShape("pill")),
    // Now Playing's copy, beside its cover.
    now: () => [
        skelShape("big", "56%"), skelShape("", "30%"),
        skelGroup("skel-row is-stats", ...["90px", "70px"].map(width => skelGroup("skel-stack", skelShape("", width), skelShape("big", "120px")))),
        skelShape("bar", "100%"),
        skelGroup("skel-row", skelShape("pill", "96px"), skelShape("pill", "140px"), skelShape("pill", "130px"))
    ],
    // A total, then a bar per part: Play Time, the drives.
    meters: (count = 4) => [skelShape("big", "44%"), ...Array.from({ length: count }, (_, i) =>
        skelGroup("skel-stack", skelGroup("skel-row is-split", skelShape("", ["30%", "26%", "34%", "22%"][i % 4]), skelShape("title", "16%")), skelShape("bar", "100%")))],
    // Drives in one row, a column each, without a total.
    drives: (count = 2) => {
        const row = skelGroup("skel-grid is-drives", ...Array.from({ length: count }, () =>
            skelGroup("skel-stack", skelGroup("skel-row is-split", skelShape("", "46%"), skelShape("title", "22%")), skelShape("bar", "100%"))));
        row.style.gridTemplateColumns = `repeat(${count}, minmax(0, 1fr))`;
        return [row];
    },
    // A thumbnail, a title and a line, and a button: Continue Playing, the library.
    list: (count = 5) => Array.from({ length: count }, (_, i) => skelGroup("skel-row is-item",
        skelShape("thumb"), skelGroup("skel-stack is-fill", skelShape("", PLACEHOLDER_WIDTHS[i % 8]), skelShape("", "34%")), skelShape("pill", "56px"))),
    // A game's tile on the Podium's shelf.
    tile: () => [skelShape("cover"), skelShape("", "86%"), skelShape("", "60%")],
    // Next Up on Games: the game, the next achievement, then its facts.
    nextup: () => [skelShape("", "40%"),
        skelGroup("skel-row is-top", skelShape("badge"), skelGroup("skel-stack is-fill", skelShape("title", "42%"), skelShape("", "88%"))),
        ...PLACEHOLDERS.rows(5)],
    // RetroAchievements: the player's figures, then recent games.
    stats: () => [
        skelGroup("skel-grid is-five", ...Array.from({ length: 5 }, () => skelGroup("skel-stack", skelShape("", "50%"), skelShape("big", "70%")))),
        skelShape("title", "18%"),
        skelGroup("skel-grid is-four", ...Array.from({ length: 8 }, () => skelGroup("skel-row is-top",
            skelShape("badge", "64px", "64px"), skelGroup("skel-stack is-fill", skelShape("", "70%"), skelShape("", "44%"), skelShape("bar", "100%")))))
    ],
    // A grid of badges: site badges.
    badges: (count = 12) => [skelGroup("skel-grid is-badges", ...Array.from({ length: count }, () => skelShape("badge")))],
    // The Sounds library's version cards.
    cards: (count = 4) => [skelShape("", "22%"), skelGroup("skel-grid is-four", ...Array.from({ length: count }, () =>
        skelGroup("skel-row is-card", skelShape("badge", "52px", "52px"), skelGroup("skel-stack is-fill", skelShape("", "34%"), skelShape("title", "72%"), skelShape("", "44%")))))],
    // Workspaces: the desktops, the screen, then its windows.
    board: () => [skelGroup("skel-row", ...PLACEHOLDERS.pills(3).map(pill => { pill.style.width = "110px"; return pill; })),
        skelShape("block", "100%", "420px"), ...PLACEHOLDERS.rows(4)],
    // A note's text box and its buttons.
    field: () => [skelShape("block", "100%", "262px"), skelGroup("skel-row", skelShape("pill", "120px"), skelShape("pill", "150px"))],
    // The startup history: its graph, then its figures.
    graph: () => [skelShape("block", "100%", "220px"), ...PLACEHOLDERS.rows(3)],
    // Lines of a log.
    log: (count = 10) => Array.from({ length: count }, (_, i) => skelShape("", PLACEHOLDER_WIDTHS[(i * 3) % 8])),
    // One value in a line of text.
    inline: () => [skelShape("", "9em")]
};
function placeholder(kind, count) {
    const node = element("span", `skel is-${kind}`);
    node.setAttribute("role", "status");
    node.setAttribute("aria-label", "Loading");
    node.style.setProperty("--skel-phase", `${-Math.round(performance.now() % PLACEHOLDER_CYCLE)}ms`);
    node.append(...PLACEHOLDERS[kind](count));
    return node;
}
// A list's placeholder, as its one item.
function placeholderItem(kind, count) {
    const item = element("li", "skel-item");
    item.append(placeholder(kind, count));
    return item;
}
// Spaces the page leaves empty until their data arrives hold their shape from
// the start: data-placeholder names the kind, data-placeholder-count how many.
function fillPlaceholders() {
    document.querySelectorAll("[data-placeholder]").forEach(node => {
        if (node.children.length) return;
        const kind = node.dataset.placeholder;
        const count = Number(node.dataset.placeholderCount) || undefined;
        if (kind === "tiles") node.append(...Array.from({ length: count || 9 }, () => placeholder("tile")));
        else if (node.matches("ol, ul")) node.append(placeholderItem(kind, count));
        else node.append(placeholder(kind, count));
    });
}

// A module with nothing to show yet (2.2.0): a quiet mark and one line,
// centered in the room the module keeps, so nothing moves when it fills.
// A menu's own keys (2.14.3): Escape closes it, and the arrows move between
// the items the selector names, round from the last to the first.
function menuKeys(menu, items, close) {
    menu.addEventListener("keydown", event => {
        if (event.key === "Escape") {
            event.preventDefault();
            event.stopPropagation();
            close();
        } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
            event.preventDefault();
            const list = [...menu.querySelectorAll(items)];
            const index = list.indexOf(document.activeElement);
            list[(index + (event.key === "ArrowDown" ? 1 : -1) + list.length) % list.length]?.focus();
        }
    });
}

// A list under a filter field (2.16.0, the Open lists): Down in the field
// goes to the first row shown, and Enter there opens it; Up and Down move
// between the rows, and Up from the first goes back to the field.
function filterListKeys(field, list, rows) {
    field.addEventListener("keydown", event => {
        if (event.key !== "ArrowDown" && event.key !== "Enter") return;
        const first = list.querySelector(rows);
        if (!first) return;
        event.preventDefault();
        if (event.key === "Enter") first.click();
        else first.focus();
    });
    list.addEventListener("keydown", event => {
        if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
        const all = [...list.querySelectorAll(rows)];
        const at = all.indexOf(document.activeElement);
        if (at < 0) return;
        event.preventDefault();
        const next = at + (event.key === "ArrowDown" ? 1 : -1);
        if (next >= 0) all[Math.min(next, all.length - 1)].focus();
        else if (!field.closest("[hidden]")) field.focus();
    });
}

// Menus and panels that a press outside closes (2.14.3). Each says whether
// it's open, what counts as inside it and how it closes. One listener for each
// kind of press, added with the first of them, checks them in the order they
// were added; one that fails is logged, and the rest are still checked.
const outsideClosers = { pointerdown: [], click: [] };
function closeOnOutside({ on = "pointerdown", open, inside, close }) {
    const closers = outsideClosers[on];
    if (!closers.length) {
        document.addEventListener(on, event => closers.forEach(closer => {
            try {
                if (closer.open() && !closer.inside(event.target)) closer.close();
            } catch (error) {
                reportError(error);
            }
        }));
    }
    closers.push({ open, inside, close });
}

// A popover kept inside the window (2.14.7), as Counterpoint's Rules keeps
// itself: one that would run past the bottom moves up as far as it must, to
// 16 px from the top at most, and one taller than the window scrolls inside
// it. One that fits is left where it is.
function keepInWindow(panel, margin = 16) {
    panel.style.translate = "";
    if (panel.dataset.keptHeight) {
        panel.style.maxHeight = "";
        panel.style.overflowY = "";
        delete panel.dataset.keptHeight;
    }
    const room = innerHeight - 2 * margin;
    if (panel.offsetHeight > room) {
        panel.style.maxHeight = `${room}px`;
        panel.style.overflowY = "auto";
        panel.dataset.keptHeight = "1";
    }
    const box = panel.getBoundingClientRect();
    const past = box.bottom - (innerHeight - margin);
    if (past > 0) panel.style.translate = `0 ${-Math.round(Math.min(past, Math.max(0, box.top - margin)))}px`;
}

function emptyState(text, mark = "play") {
    const box = element("div", `empty-state is-${mark}`);
    const glyph = element("span", "empty-state-mark");
    glyph.setAttribute("aria-hidden", "true");
    box.append(glyph, element("p", "", text));
    return box;
}

// ------------------------------------------------------------ horizontal wheel (1.7.0)
// A thumb wheel (such as the MX Master's) or a sideways trackpad swipe steps
// through tab strips: one tab per notch, with a short cooldown so a fast
// spin doesn't skip past. Only gestures that are mostly sideways count, so
// ordinary vertical scrolling is never taken over. The selected tab is kept
// in view when a strip is narrower than its tabs.

const WHEEL_STEP = 40;          // pixels of sideways movement per step
const WHEEL_COOLDOWN = 160;     // ms between steps

function isChosen(button) {
    return button.getAttribute("aria-selected") === "true" || button.getAttribute("aria-pressed") === "true";
}

function selectedIndex(buttons) {
    return buttons.findIndex(isChosen);
}

// Chooses the button one step along from the chosen one, stopping at the ends.
function stepChoice(buttons, direction) {
    const current = selectedIndex(buttons);
    const next = buttons[Math.max(0, Math.min(buttons.length - 1, (current < 0 ? 0 : current) + direction))];
    if (next && buttons.indexOf(next) !== current) {
        next.click();
        next.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "smooth" });
    }
}

function enableTabWheel(strip, selector) {
    enableWheelStep(strip, direction =>
        stepChoice([...strip.querySelectorAll(selector)].filter(button => !button.disabled && !button.hidden), direction));
    enableDragScroll(strip);
}

// The sideways travel of a wheel event in pixels, or 0 when it's mostly
// vertical. The thumb wheel's sign is flipped to match how it feels on the MX
// Master (rolling right steps right); Shift + wheel: down steps right.
function sidewaysTravel(event) {
    const sideways = event.deltaX !== 0 && Math.abs(event.deltaX) > Math.abs(event.deltaY)
        ? -event.deltaX
        : (event.shiftKey ? event.deltaY : 0);
    const scale = event.deltaMode === 1 ? 40 : event.deltaMode === 2 ? 400 : 1;
    return sideways * scale;
}

// Adds travel to a gesture's state ({ travel, lastStep }); returns -1 or 1
// when that makes a step, or 0.
function wheelStep(state, travel) {
    state.travel += travel;
    const now = performance.now();
    if (Math.abs(state.travel) < WHEEL_STEP || now - state.lastStep < WHEEL_COOLDOWN) return 0;
    const direction = Math.sign(state.travel);
    state.travel = 0;
    state.lastStep = now;
    return direction;
}

// One step per notch of a sideways gesture over an element; onStep gets -1 or 1.
// A gesture something inside already used (a toggle, below) isn't used again.
function enableWheelStep(strip, onStep) {
    const state = { travel: 0, lastStep: 0 };
    strip.addEventListener("wheel", event => {
        const travel = sidewaysTravel(event);
        if (!travel || event.defaultPrevented) return;
        event.preventDefault();
        const direction = wheelStep(state, travel);
        if (direction) onStep(direction);
    }, { passive: false });
}

// Every one-of-many toggle steps with the sideways wheel too (2.4.1): section
// tabs and segmented choices, including ones drawn later. It listens first
// (capture), so a toggle inside an area with its own sideways step, such as
// the Calendar's modes, steps the toggle rather than the area. A group with
// none or several pressed is a set of separate switches and is left alone.
const CHOICE_GROUPS = '[role="tablist"], .cal-modes, .note-modes, .keymap-layers, .logs-sources, .logs-levels';
const choiceWheels = new WeakMap();

function choiceButtons(group) {
    const tabs = [...group.querySelectorAll("[role='tab']")];
    return (tabs.length ? tabs : [...group.querySelectorAll("button[aria-pressed]")])
        .filter(button => !button.disabled && button.checkVisibility());
}

// Click and drag moves a horizontal strip that overflows. A press only
// becomes a drag after 6 px of movement, so ordinary clicks still work; the
// click that ends a drag is swallowed so it doesn't choose what it landed on.
function enableDragScroll(strip) {
    let drag = null;
    strip.addEventListener("pointerdown", event => {
        if (event.pointerType !== "mouse" || event.button !== 0 || strip.scrollWidth <= strip.clientWidth) return;
        drag = { id: event.pointerId, x: event.clientX, scroll: strip.scrollLeft, moved: false };
    });
    strip.addEventListener("pointermove", event => {
        if (!drag || event.pointerId !== drag.id) return;
        const dx = event.clientX - drag.x;
        if (!drag.moved) {
            if (Math.abs(dx) < 6) return;
            drag.moved = true;
            // Keeps the drag going when the pointer leaves the strip; a pointer
            // that is no longer active can't be captured, and dragging still works.
            try { strip.setPointerCapture(drag.id); } catch { /* not capturable */ }
            strip.classList.add("is-dragging");
        }
        strip.scrollLeft = drag.scroll - dx;
    });
    const end = event => {
        if (!drag || event.pointerId !== drag.id) return;
        if (drag.moved) {
            strip.classList.remove("is-dragging");
            // Swallow only the click this drag produces (if any arrives).
            const swallow = click => { click.stopPropagation(); click.preventDefault(); };
            strip.addEventListener("click", swallow, { capture: true, once: true });
            setTimeout(() => strip.removeEventListener("click", swallow, { capture: true }), 0);
        }
        drag = null;
    };
    strip.addEventListener("pointerup", end);
    strip.addEventListener("pointercancel", end);
}
