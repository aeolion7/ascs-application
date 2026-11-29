"use strict";
// Commands' keyboard map, custom commands, quick actions and key search
// (2.14.3, from app.js). commandsview.js has the page's tabs and the key's
// panel; keymap.js the rules.

// ------------------------------------------------------------ custom commands editor

let commandsDirty = false;

function commandRowTemplate(command = { name: "", kind: "app", target: "", key: "" }) {
    const row = document.createElement("div");
    row.className = "command-row";
    row.innerHTML = `
        <input data-field="name" type="text" maxlength="48" placeholder="Name" aria-label="Command name" autocomplete="off">
        <select data-field="kind" aria-label="Command type">
          <option value="app">Application</option>
          <option value="folder">Folder</option>
          <option value="url">Web link</option>
        </select>
        <span class="command-target">
          <input data-field="target" type="text" maxlength="2048" aria-label="Command target" autocomplete="off">
          <button class="secondary" type="button" data-action="browse">Browse…</button>
        </span>
        <span class="hotkey-input"><kbd>Super</kbd> + <input data-field="key" type="text" maxlength="1" aria-label="Optional Super-key letter" autocomplete="off" placeholder="–"></span>
        <button class="secondary danger" type="button" data-action="remove" aria-label="Remove command">Remove</button>`;
    makeIconOnly(row.querySelector('[data-action="remove"]'), "trash", "Remove command");
    row.querySelector('[data-field="name"]').value = command.name;
    row.querySelector('[data-field="kind"]').value = command.kind;
    row.querySelector('[data-field="target"]').value = command.target;
    row.querySelector('[data-field="key"]').value = (command.key || "").toUpperCase();
    updateCommandRowKind(row);
    row.querySelector('[data-field="kind"]').addEventListener("change", () => updateCommandRowKind(row));
    row.querySelector('[data-action="remove"]').addEventListener("click", () => {
        row.remove();
        markCommandsDirty();
        updateCommandsEmpty();
    });
    row.querySelector('[data-action="browse"]').addEventListener("click", () => {
        const rows = [...$("commandRows").children];
        send("BrowseCommandTarget", `${rows.indexOf(row)}|${row.querySelector('[data-field="kind"]').value}`);
    });
    row.addEventListener("input", markCommandsDirty);
    return row;
}

function updateCommandRowKind(row) {
    const kind = row.querySelector('[data-field="kind"]').value;
    const target = row.querySelector('[data-field="target"]');
    target.placeholder = kind === "url" ? "https://example.com" : kind === "folder" ? "C:\\Projects" : "C:\\Program Files\\App\\app.exe";
    row.querySelector('[data-action="browse"]').hidden = kind === "url";
}

function markCommandsDirty() {
    commandsDirty = true;
    $("commandsStatus").textContent = "Unsaved changes.";
}

function updateCommandsEmpty() {
    $("commandsEmpty").hidden = $("commandRows").children.length > 0;
}

function renderCommandEditor(force = false) {
    if (commandsDirty && !force) return;
    const rows = $("commandRows");
    rows.replaceChildren(...customCommands.map(command => commandRowTemplate(command)));
    updateCommandsEmpty();
}

function applyBrowseResult(row, path) {
    const target = $("commandRows").children[Number(row)];
    if (!target || typeof path !== "string") return;
    target.querySelector('[data-field="target"]').value = path;
    const name = target.querySelector('[data-field="name"]');
    if (!name.value.trim()) {
        name.value = path.split("\\").pop().replace(/\.(exe|lnk)$/i, "");
    }
    markCommandsDirty();
}

$("addCommandButton").addEventListener("click", () => {
    const row = commandRowTemplate();
    $("commandRows").append(row);
    updateCommandsEmpty();
    markCommandsDirty();
    row.querySelector('[data-field="name"]').focus();
});

$("saveCommandsButton").addEventListener("click", () => {
    const clean = value => value.replace(/[\t\r\n]+/g, " ").trim();
    const lines = [...$("commandRows").children].map(row => {
        const field = name => clean(row.querySelector(`[data-field="${name}"]`).value);
        return [field("name"), field("kind"), field("target"), field("key").toLowerCase()];
    }).filter(fields => fields[0] || fields[2]);
    $("commandsStatus").textContent = "Saving…";
    if (!send("SaveCommands", lines.map(fields => fields.join("\t")).join("\n"))) {
        $("commandsStatus").textContent = "Unable to contact Maestro.";
    }
});

// ------------------------------------------------------------ keyboard map
// An ISO 100% keyboard showing which keys are taken with Super, or with
// Super + Shift. Hover or focus a key for its command; hold Shift while the
// Super Commands view is open to preview the Shift layer.

const KEY_UNIT = 48;
const KEY_GAP = 4;
let keymapLayer = "super";
let keymapShiftHeld = false;
let keymapSelected = null;          // the key shown in the panel beside the map

let pendingHotkeys = null;          // applied once the backend has saved them

let pendingKeySelection = null;

function keyShape(key) {
    const x = key.x * KEY_UNIT + KEY_GAP / 2;
    const y = key.y * KEY_UNIT + KEY_GAP / 2;
    const w = key.w * KEY_UNIT - KEY_GAP;
    const h = key.h * KEY_UNIT - KEY_GAP;
    return svgElement("rect", { x, y, width: w, height: h, rx: 6, class: "km-cap" });
}

// Room for a key's text: its width, less the 8 before the text, the gap between
// keys and a little air on the right.
const keyTextRoom = key => key.w * KEY_UNIT - 12;
const keyTextMeasure = document.createElement("canvas").getContext("2d");

// Text wider than its key is drawn smaller, so any name fits: custom commands
// can be called anything. Measured from the styles, so it works on a hidden page.
function fitKeyText(svg) {
    svg.querySelectorAll(".km-label, .km-caption").forEach(text => {
        const style = getComputedStyle(text);
        keyTextMeasure.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
        const width = keyTextMeasure.measureText(text.textContent).width;
        const room = Number(text.dataset.room);
        if (width > room) text.style.fontSize = `${parseFloat(style.fontSize) * room / width}px`;
    });
}

function activeKeymapLayer() {
    return keymapShiftHeld ? "shift" : keymapLayer;
}

// Macro keys whose app shows a running dot, and the latest running state.
const KEYMAP_RUNNING_APPS = { m4: "pso", m5: "retroarch", m6: "dolphin", m7: "pcsx2" };
let runningApps = {};

function renderKeymap() {
    const container = $("keymap");
    if (!container || !globalThis.ASCSKeymap) return;
    const layout = ASCSKeymap.isoFullSizeLayout();
    const bindings = ASCSKeymap.buildBindings(currentHotkeys, customCommands);
    const layer = activeKeymapLayer();
    const layerBindings = bindings[layer];
    const chord = layer === "shift" ? "Super + Shift + " : "Super + ";
    const selectedId = keymapSelected ?? (currentHotkeys.notes || "q");
    const focusedKey = document.activeElement?.closest?.(".km-key")?.dataset.key;

    const svg = svgElement("svg", {
        viewBox: `0 0 ${layout.width * KEY_UNIT} ${layout.height * KEY_UNIT}`,
        role: "group",
        "aria-label": `${layout.name} keyboard, ${layer === "shift" ? "Super + Shift" : "Super"} layer`
    });
    // Metallic gold for the physical Super key: a diagonal body gradient with
    // a bright highlight band, plus a soft sheen across the top of the cap.
    const defs = svgElement("defs");
    const gold = svgElement("linearGradient", { id: "km-super-gradient", x1: 0, y1: 0, x2: 1, y2: 1 });
    [["0%", "#7a5418"], ["22%", "#c99a3e"], ["45%", "#f6dc93"], ["55%", "#fff2c6"], ["68%", "#d8aa4c"], ["100%", "#8c6420"]]
        .forEach(([offset, color]) => gold.append(svgElement("stop", { offset, "stop-color": color })));
    const sheen = svgElement("linearGradient", { id: "km-super-sheen", x1: 0, y1: 0, x2: 0, y2: 1 });
    sheen.append(
        svgElement("stop", { offset: "0%", "stop-color": "#fff", "stop-opacity": ".55" }),
        svgElement("stop", { offset: "45%", "stop-color": "#fff", "stop-opacity": "0" })
    );
    defs.append(gold, sheen);
    svg.append(defs);
    let used = 0;
    layout.keys.forEach(key => {
        const binding = layerBindings[key.id];
        const isModifier = key.id === "lshift" || key.id === "rshift";
        const category = binding ? binding.cat
            : key.special === "super" ? "super"
                : key.special === "macro" ? "planned"
                    : layer === "shift" && isModifier ? "modifier" : "free";
        const group = svgElement("g", {
            class: `km-key${key.id === selectedId ? " is-selected" : ""}`,
            "data-key": key.id,
            "data-cat": category,
            tabindex: binding || key.special || /^[a-z]$/.test(key.id) ? 0 : -1
        });
        group.addEventListener("click", () => selectKey(key.id));
        group.addEventListener("keydown", event => {
            if (event.key !== "Enter" && event.key !== " ") return;
            event.preventDefault();
            selectKey(key.id);
            $("keyDetail").querySelector("input:not([hidden]), select")?.closest("label:not([hidden])")?.querySelector("input, select")?.focus();
        });
        if (keymapQuery) {
            const haystack = binding ? `${chord}${key.label} ${binding.title} ${binding.desc}`.toLocaleLowerCase() : "";
            group.setAttribute("data-match", String(Boolean(binding) && haystack.includes(keymapQuery)));
        }
        if (binding) used++;
        group.append(keyShape(key));
        if (key.special === "super") {
            const sheenCap = keyShape(key);
            sheenCap.setAttribute("class", "km-sheen");
            group.append(sheenCap);
        }
        const label = svgElement("text", {
            x: key.x * KEY_UNIT + 8,
            y: key.y * KEY_UNIT + 18,
            class: "km-label"
        });
        label.textContent = key.label;
        label.dataset.room = keyTextRoom(key);
        group.append(label);
        const specialCaption = key.special === "super" ? "Hold" : key.special === "macro" ? key.caption : "";
        if (!binding && specialCaption) {
            const caption = svgElement("text", {
                x: key.x * KEY_UNIT + 8,
                y: (key.y + key.h) * KEY_UNIT - 10,
                class: "km-caption"
            });
            caption.textContent = specialCaption;
            caption.dataset.room = keyTextRoom(key);
            group.append(caption);
            group.setAttribute("role", "img");
            group.setAttribute("aria-label", key.note);
        }
        if (binding) {
            const caption = svgElement("text", {
                x: key.x * KEY_UNIT + 8,
                y: (key.y + key.h) * KEY_UNIT - 10,
                class: "km-caption"
            });
            caption.textContent = binding.short;
            caption.dataset.room = keyTextRoom(key);
            group.append(caption);
            const title = svgElement("title");
            title.textContent = `${chord}${key.label}: ${binding.title}`;
            group.append(title);
            group.setAttribute("aria-label", `${chord}${key.label}: ${binding.title}`);
            group.setAttribute("role", "img");
        }
        // Running indicator: a green dot on M4-M7 while that app runs
        // (polled only while Super Commands is open).
        const runningApp = KEYMAP_RUNNING_APPS[key.id];
        if (runningApp && runningApps[runningApp]) {
            group.append(svgElement("circle", {
                cx: (key.x + key.w) * KEY_UNIT - 9, cy: key.y * KEY_UNIT + 10, r: 3.2, class: "km-running"
            }));
            group.dataset.running = "true";
        }
        const describe = () => showKeymapDetail(key, binding, chord, bindings.passthrough[key.id], layer);
        group.addEventListener("mouseenter", describe);
        group.addEventListener("focus", describe);
        svg.append(group);
    });
    container.replaceChildren(svg);
    fitKeyText(svg);
    if (focusedKey) svg.querySelector(`[data-key="${CSS.escape(focusedKey)}"]`)?.focus({ preventScroll: true });
    container.dataset.layer = layer;
    container.classList.toggle("is-searching", Boolean(keymapQuery));
    document.querySelectorAll(".keymap-layer").forEach(button => {
        button.setAttribute("aria-pressed", String(button.dataset.layer === layer));
    });
    $("keymapDetail").dataset.summary = layer === "shift"
        ? `${used} keys have a Super + Shift action. Other letters keep their Super action; macro keys have none with Shift.`
        : `${used} keys are in use. Click a key to see or change it; hold Shift for the second layer.`;
    $("keymapDetail").textContent = $("keymapDetail").dataset.summary;
    // commandsview.js loads after this script's first drawing.
    globalThis.renderCommandLists?.();
    globalThis.renderKeyDetail?.();
}

function showKeymapDetail(key, binding, chord, passthrough, layer) {
    const detail = $("keymapDetail");
    detail.replaceChildren();
    const keys = document.createElement("strong");
    keys.textContent = `${chord}${key.label}`;
    const text = document.createElement("span");
    if (binding) {
        const running = KEYMAP_RUNNING_APPS[key.id] && runningApps[KEYMAP_RUNNING_APPS[key.id]] ? " Running now." : "";
        text.textContent = ` · ${binding.title}. ${binding.desc}${running}`;
    } else if (key.note) {
        keys.textContent = key.label;
        text.textContent = ` · ${key.note.replace(/^[^:]+:\s*/, "")}`;
    } else if (passthrough && layer === "super") {
        text.textContent = ` · Free in Maestro; passes ${passthrough} through to Windows.`;
    } else {
        text.textContent = layer === "shift" ? " · No Shift action; behaves like the Super layer." : " · Free.";
    }
    detail.append(keys, text);
    detail.title = detail.textContent;
}

$("keymap").addEventListener("mouseleave", () => {
    $("keymapDetail").textContent = $("keymapDetail").dataset.summary || "";
    $("keymapDetail").title = "";
});
document.querySelectorAll(".keymap-layer").forEach(button => {
    button.addEventListener("click", () => {
        keymapLayer = button.dataset.layer;
        renderKeymap();
    });
});
// Holding Shift on the Super Commands view previews the Shift layer.
document.addEventListener("keydown", event => {
    if (event.key !== "Shift" || keymapShiftHeld || !$("commands").classList.contains("active")) return;
    if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement) return;
    keymapShiftHeld = true;
    renderKeymap();
});
document.addEventListener("keyup", event => {
    if (event.key !== "Shift" || !keymapShiftHeld) return;
    keymapShiftHeld = false;
    renderKeymap();
});
window.addEventListener("blur", () => {
    if (!keymapShiftHeld) return;
    keymapShiftHeld = false;
    renderKeymap();
});

// ------------------------------------------------------------ quick actions (1.7.0)
// Up to six pinned palette items. ASCS stores only their ids; they resolve
// to palette items here, and run through the same validated messages.

const DEFAULT_QUICK_ACTIONS = ["launch:terminal", "launch:explorer", "view:notes", "launch:taskmanager", "launch:calculator"];
const MAX_QUICK_ACTIONS = 6;
// Each kind's icon from the set (icons.js), and specific ones for common items.
const KIND_ICONS = { VIEW: "window", APP: "terminal", FIND: "search", CUSTOM: "star", WORKSPACE: "layout", CODE: "code", NOTE: "notes" };
const ITEM_ICONS = {
    "view:home": "home", "view:notes": "notes", "view:dashboard": "system", "view:commands": "commands",
    "view:games": "games", "view:logs": "logs", "view:settings": "settings",
    "launch:terminal": "terminal", "launch:explorer": "folder-open", "launch:calculator": "calculator",
    "launch:claude": "spark", "launch:taskmanager": "chart", "launch:everything": "search", "launch:vivaldi": "globe",
    "launch:settings": "settings", "launch:downloads": "download", "launch:projects": "folder", "launch:snipping": "scissors",
    "launch:lock": "lock", "launch:mute": "mute", "launch:reload": "reload"
};
let quickActionIds = null;      // null: never customized, so the defaults show

function currentQuickActionIds() {
    return Array.isArray(quickActionIds) ? quickActionIds : DEFAULT_QUICK_ACTIONS;
}

function quickActionCatalog() {
    return new Map(paletteSources("pick").map(item => [item.id, item]));
}

function iconSvg(item) {
    return MaestroIcons.markup((item && ITEM_ICONS[item.id]) || KIND_ICONS[item?.badge] || KIND_ICONS.APP, 24);
}

function renderQuickActions() {
    const container = $("quickActions");
    if (!container) return;
    const catalog = quickActionCatalog();
    const ids = currentQuickActionIds();
    container.replaceChildren();

    ids.forEach(id => {
        const item = catalog.get(id);
        if (!item) return;
        const wrap = document.createElement("div");
        wrap.className = "action-card-wrap";
        const card = document.createElement("button");
        card.type = "button";
        card.className = "action-card";
        if (item.badge) card.dataset.kind = item.badge.toLowerCase();
        const icon = document.createElement("span");
        icon.className = "action-icon";
        icon.innerHTML = iconSvg(item);   // static, trusted markup only (never item text)
        const copy = document.createElement("span");
        copy.className = "action-copy";
        const title = document.createElement("strong");
        title.textContent = item.label;
        const detail = document.createElement("small");
        detail.textContent = (item.description || "").slice(0, 60);
        copy.append(title, detail);
        const arrow = document.createElement("span");
        arrow.className = "action-arrow";
        arrow.setAttribute("aria-hidden", "true");
        arrow.append(MaestroIcons.create(item.view ? "arrow-right" : "arrow-up-right"));
        card.append(icon, copy, arrow);
        card.addEventListener("click", () => runQuickAction(item));
        wrap.append(card);
        container.append(wrap);
    });
    globalThis.renderQuickActionEditor?.();
}

function runQuickAction(item) {
    if (item.mode) {
        openLauncher(item.mode);
        return;
    }
    rememberUsage(item.id);
    if (item.run) item.run();
    else if (item.view) navigate(item.view);
    else if (item.launch) send("Launch", item.launch);
}

function saveQuickActions(ids) {
    quickActionIds = ids;
    renderQuickActions();
    send("SaveQuickActions", ids.join("\n"));
}

function addQuickAction(id) {
    const ids = currentQuickActionIds();
    if (!id || id.startsWith("win:")) return;
    if (ids.includes(id)) {
        showToast("That is already a quick action.");
        return;
    }
    if (ids.length >= MAX_QUICK_ACTIONS) {
        showToast(`Quick actions hold up to ${MAX_QUICK_ACTIONS} items.`);
        return;
    }
    saveQuickActions([...ids, id]);
}

$("editQuickActions").addEventListener("click", () => {
    navigate("commands");
    commandsSections.show("quick");
});

// ------------------------------------------------------------ super commands search (1.7.0)

let keymapQuery = "";

$("commandSearch").addEventListener("input", () => {
    keymapQuery = $("commandSearch").value.trim().toLocaleLowerCase();
    renderKeymap();
});
$("commandSearch").addEventListener("keydown", event => {
    if (event.key === "Escape" && $("commandSearch").value) {
        event.preventDefault();
        $("commandSearch").value = "";
        $("commandSearch").dispatchEvent(new Event("input"));
    }
});
