"use strict";
// The palette (2.14.3, from app.js): its sources, modes and results, and a
// note pasted with its placeholders asked for first. palette.js has its rules.

let launcherCommands = [];
let launcherSelection = 0;
let launcherPreviousFocus = null;

// ------------------------------------------------------------------ palette
// Super+Space. Sources: built-in commands, custom commands, workspaces,
// notes, open windows, an inline calculator, and file/web search.
// Modes narrow the list: snippets (paste a note, Super+Shift+P), workspaces
// (Super+Shift+R), windows, and save-workspace (name entry).

const Palette = globalThis.ASCSPalette;
const Workspaces = globalThis.ASCSWorkspaces;
const USAGE_KEY = "ascs.palette.usage";

const builtInCommands = [
    { id: "view:home", label: "Podium", description: "Open the home page", keywords: "home overview activity command center", view: "home" },
    { id: "view:notes", label: "Quick Notes", description: "Open your notes", keywords: "notes scratchpad snippets", view: "notes", hotkey: "notes" },
    { id: "view:calendar", label: "Calendar", description: "Your calendars: day, week, month and agenda", keywords: "calendar events schedule agenda appointments", view: "calendar" },
    { id: "calendar:new", label: "New calendar event", description: "Opens the event editor (Ctrl + E). Or type + and the event: +Dentist tue 3pm", keywords: "calendar event add appointment meeting new", shortcut: "Ctrl+E", run: () => newEventFromShortcut() },
    { id: "view:sounds", label: "Sounds", description: "Every Windows sound; levels; set Windows and Maestro sounds", keywords: "sounds audio wav windows startup chimes level", view: "sounds" },
    { id: "view:dashboard", label: "System", description: "View live system metrics and hardware", keywords: "dashboard metrics hardware", view: "dashboard", hotkey: "dashboard" },
    { id: "view:commands", label: "Shortcut Reference", description: "Browse the complete Super shortcut list", keywords: "commands shortcuts help", view: "commands" },
    { id: "view:games", label: "Games", description: "Play time, recent games, and achievements", keywords: "play emulator retroarch dolphin pcsx2 pso achievements", view: "games" },
    { id: "view:logs", label: "Logs", description: "Maestro, activity and Code key logs, newest first", keywords: "log diagnostics errors journal history", run: () => showLogs() },
    { id: "view:conservatory", label: "Conservatory", description: "Your instrument's neck or keys, scales, tuning and the metronome", keywords: "music guitar bass ukulele mandolin piano keyboard scales chords tuning tuner", view: "conservatory" },
    { id: "metronome:toggle", label: "Start or stop the metronome", description: "It keeps playing on every page until it's stopped", keywords: "metronome tempo click beat bpm music practice", shortcut: "Ctrl+Shift+M", run: () => toggleMetronome() },
    { id: "view:settings", label: "Preferences", description: "Text size, the logo's swing, window snapping and the power delay", keywords: "settings options configure appearance", view: "settings" },
    { id: "mode:snippets", label: "Paste a note…", description: "Paste a note into the window you were using", keywords: "snippet paste insert text note", mode: "snippets", shortcut: "Super+Shift+P" },
    { id: "mode:workspaces", label: "Restore an arrangement…", description: "Choose a saved window layout", keywords: "arrangement workspace layout restore", mode: "workspaces", shortcut: "Super+Shift+R" },
    { id: "mode:save-workspace", label: "Save arrangement as…", description: "Save the current window layout under a name", keywords: "arrangement workspace layout save name", mode: "save-workspace" },
    { id: "mode:windows", label: "Switch to window…", description: "Jump to an open window on this desktop", keywords: "window switch focus alt tab", mode: "windows" },
    { id: "launch:everything", label: "Everything", description: "Search files and folders as you type", keywords: "search files find", launch: "everything", hotkey: "everything" },
    { id: "launch:vivaldi", label: "Vivaldi", description: "Focus Vivaldi here, switch to its desktop, or open it", keywords: "browser web internet", launch: "vivaldi", shortcut: "Super+B" },
    { id: "launch:terminal", label: "Windows Terminal", description: "Focus or open a terminal window", keywords: "console shell powershell", launch: "terminal", hotkey: "terminal" },
    { id: "launch:explorer", label: "File Explorer", description: "Browse files and folders", keywords: "explorer folders", launch: "explorer", hotkey: "explorer" },
    { id: "launch:claude", label: "Ask Claude", description: "Open Claude's quick-entry prompt", keywords: "ai assistant chat prompt anthropic", launch: "claude", hotkey: "claude" },
    { id: "launch:calculator", label: "Calculator", description: "Open the Windows calculator (or type math here)", keywords: "math", launch: "calculator" },
    { id: "launch:taskmanager", label: "Task Manager", description: "Inspect running apps and processes", keywords: "performance processes", launch: "taskmanager", hotkey: "taskmanager" },
    { id: "launch:settings", label: "Windows Settings", description: "Open Windows system settings", keywords: "configuration control panel", launch: "settings" },
    { id: "launch:downloads", label: "Downloads", description: "Open your Downloads folder", keywords: "files", launch: "downloads" },
    { id: "launch:projects", label: "Documents", description: "Open your Documents folder", keywords: "projects files", launch: "projects" },
    { id: "launch:snipping", label: "Snipping Tool", description: "Capture a screen region", keywords: "screenshot capture snip", launch: "snipping" },
    { id: "launch:lock", label: "Lock workstation", description: "Lock your Windows session", keywords: "security", launch: "lock", shortcut: "Super+L" },
    { id: "launch:mute", label: "Toggle mute", description: "Mute or unmute system audio", keywords: "sound volume audio", launch: "mute", shortcut: "Super+M" },
    { id: "view:toggle-sidebar", label: "Toggle sidebar", description: "Collapse or expand the navigation sidebar", keywords: "sidebar navigation collapse expand rail", run: () => toggleSidebar() },
    { id: "launch:reload", label: "Reload Maestro", description: "Save notes and restart Maestro to apply changes", keywords: "restart refresh script", launch: "reload", shortcut: "Ctrl+Alt+Shift+A" }
];

const paletteModes = {
    all: { chip: "", title: "Command Palette", placeholder: "Search commands, notes, windows… (= math, ? web, + event)" },
    snippets: { chip: "Paste", title: "Paste a Note", placeholder: "Filter notes…" },
    ask: { chip: "Fill in", title: "Fill In the Blanks", placeholder: "" },
    workspaces: { chip: "Arrangements", title: "Restore an Arrangement", placeholder: "Filter saved arrangements…" },
    windows: { chip: "Windows", title: "Switch to a Window", placeholder: "Filter open windows…" },
    "save-workspace": { chip: "Save arrangement", title: "Save the Current Layout", placeholder: "Name this arrangement (letters, numbers, spaces, - _)" },
    pick: { chip: "Add quick action", title: "Pin a Quick Action", placeholder: "Search views, apps, commands, arrangements, notes…" },
    "games:retroarch": { chip: "RetroArch", title: "Recent RetroArch Games", placeholder: "Filter games…" },
    "games:dolphin": { chip: "Dolphin", title: "Recent Dolphin Games", placeholder: "Filter games…" },
    "games:pcsx2": { chip: "PCSX2", title: "Recent PCSX2 Games", placeholder: "Filter games…" }
};

let launcherMode = "all";
let launcherWindows = [];
let customCommands = [];
let savedWorkspaces = [];
let currentHotkeys = {};

function loadUsage() {
    try {
        return JSON.parse(localStorage.getItem(USAGE_KEY) || "{}") || {};
    } catch {
        return {};
    }
}

function rememberUsage(id) {
    try {
        localStorage.setItem(USAGE_KEY, JSON.stringify(Palette.recordUsage(loadUsage(), id)));
    } catch {
        // Ranking is a convenience; ignore storage failures.
    }
}

function shortcutFor(command) {
    if (command.shortcut) return command.shortcut;
    if (command.hotkey && currentHotkeys[command.hotkey]) return `Super+${currentHotkeys[command.hotkey].toUpperCase()}`;
    return "";
}

function formatSavedTime(iso) {
    const date = new Date(iso);
    return Number.isNaN(date.getTime()) ? "" : date.toLocaleString([], { dateStyle: "medium", timeStyle: "short" });
}

function noteExcerpt(text) {
    return text.replace(/\s+/g, " ").trim().slice(0, 90) || "Empty";
}

// Items for the current mode and query, before ranking.
function paletteSources(mode) {
    const items = [];
    if (mode === "all" || mode === "pick") {
        builtInCommands.forEach(command => items.push({
            ...command, badge: command.view ? "VIEW" : command.mode ? "FIND" : "APP", hint: shortcutFor(command)
        }));
        customCommands.forEach(command => items.push({
            id: `cmd:${command.name}`, label: command.name,
            description: command.target, keywords: `custom ${command.kind}`,
            badge: "CUSTOM", hint: command.key ? `Super+${command.key.toUpperCase()}` : "",
            run: () => send("RunCommand", String(command.id)), weight: 4
        }));
    }
    if (mode === "all") items.push(...routinePaletteItems());
    if (mode === "all") {
        items.push({
            id: "game-notes", label: "Notes for current game", description: "Opens the running game's notes in Quick Notes",
            keywords: "game notes playing session", badge: "NOTE", run: () => openCurrentGameNotes()
        });
        // 2.9.0
        items.push({
            id: "game-notes-window", label: "Game notes window", description: "A small window over the game with its notes; it doesn't take the focus until clicked",
            keywords: "game notes window overlay playing", badge: "NOTE", hint: "Super+G", run: () => send("ToggleGameNotes")
        });
    }
    if (mode === "all") {
        // 2.9.0: the Podium's saved layouts.
        (globalThis.homeSavedLayouts?.() ?? []).forEach(entry => items.push({
            id: `layout:${entry.name.toLowerCase()}`, label: `Podium layout “${entry.name}”`,
            description: entry.active ? "In use" : entry.gaming ? "Used while a game runs" : "Show the Podium with it",
            keywords: `podium layout layouts modules command center ${entry.name}`, badge: "LAYOUT",
            run: () => { navigate("home"); globalThis.chooseHomeLayout?.(entry.name); }
        }));
    }
    if (mode === "all" || mode === "workspaces" || mode === "pick") {
        savedWorkspaces.forEach(workspace => items.push({
            id: `ws:${workspace.name.toLowerCase()}`, label: `Restore arrangement “${workspace.name}”`,
            description: `${workspace.windows} window${workspace.windows === 1 ? "" : "s"} · saved ${formatSavedTime(workspace.saved)}`,
            keywords: `arrangement workspace layout ${workspace.name}`, badge: "ARRANGEMENT",
            hint: workspace.name === "Default" ? "Super+R" : "",
            run: () => send("RestoreWorkspace", workspace.name)
        }));
    }
    if (mode === "all" || mode === "snippets" || mode === "pick") {
        // Every note can be opened, pasted or copied. In the palette Enter
        // opens it (Alt + Enter pastes); Super + Shift + P lists them to paste.
        // "snippet:" ids paste (quick actions kept from when these were snippets).
        notesData.notes.forEach(note => {
            const code = note.type === "code";
            const base = {
                label: ASCSNotes.groupedLabel(note, noteLabel(note)), description: noteExcerpt(note.content),
                keywords: `${code ? "code snippet" : "note"} ${note.content.slice(0, 2000)}`,
                badge: code ? "CODE" : "NOTE",
                paste: () => useNote(note, "paste"), copy: () => useNote(note, "copy"),
                weight: (note.pinned ? 2 : 0) + (mode === "snippets" && code ? 1 : 0)
            };
            if (mode === "snippets") {
                items.push({ ...base, id: `snippet:${note.id}`, run: base.paste });
                return;
            }
            items.push({ ...base, id: `note:${note.id}`, searchOnly: mode === "all", run: () => openNote(note.id) });
            if (mode === "pick") items.push({ ...base, id: `snippet:${note.id}`, label: `Paste “${base.label}”`, run: base.paste });
        });
    }
    if (mode === "all" || mode.startsWith("games:")) {
        const emulator = mode.startsWith("games:") ? mode.slice(6) : "all";
        const games = globalThis.ASCSGames
            ? Games.sortGames(Games.filterGames(gamesState.items.filter(game => game.launchable && game.installed !== false), "", emulator), "recent")
            : [];
        games.slice(0, mode === "all" ? 300 : 60).forEach(game => items.push({
            id: `game:${game.id}`, label: Games.displayTitle(game.title),
            description: gameMeta(game, ["emulator", "system", "time", "last"]),
            keywords: `game play ${game.title} ${game.system}`, badge: "GAME", searchOnly: mode === "all",
            run: () => playGame(game), weight: -1
        }));
    }
    if (mode === "all" || mode === "windows") {
        launcherWindows.forEach(win => items.push({
            id: `win:${win.app.toLowerCase()}`, label: win.title, description: `${win.app}${win.minimized ? " · minimized" : ""}`,
            keywords: `window ${win.app}`, badge: "WINDOW", searchOnly: mode === "all",
            run: () => send("FocusWindow", win.id), weight: -2
        }));
    }
    return items;
}

function buildLauncherResults() {
    const raw = $("launcherSearch").value;
    const usage = loadUsage();

    if (launcherMode === "save-workspace") {
        const name = raw.trim();
        const valid = Palette.isValidWorkspaceName(name);
        return [{
            id: "save-workspace", label: name ? `Save current layout as “${name}”` : "Type a name for this layout",
            description: name && !valid ? "Use letters, numbers, spaces, - and _ (up to 40 characters)." : "Visible windows on this desktop are saved; Super+Shift+R restores them.",
            badge: "SAVE", disabled: !valid,
            run: () => send("SaveWorkspace", name)
        }];
    }

    if (launcherMode === "ask" && askState) {
        const ask = askState.asks[askState.index];
        const answers = { ...askState.answers, [ask.name]: raw };
        const preview = ASCSNotes.fillPlaceholders(askState.note.content, { answers, uuid: () => "…" })
            .replace(new RegExp(`[${ASCSNotes.MARK_CLIPBOARD}${ASCSNotes.MARK_CURSOR}]`, "g"), "")
            .replace(/\s+/g, " ").trim().slice(0, 160);
        const last = askState.index === askState.asks.length - 1;
        return [{
            id: "fill", label: `${ASCSNotes.askLabel(ask.name)}: ${raw || "(empty)"}`,
            description: `${askState.asks.length > 1 ? `${askState.index + 1} of ${askState.asks.length} · ` : ""}${preview}`,
            badge: last ? (askState.action === "copy" ? "COPY" : "PASTE") : "NEXT",
            run: () => answerAsk(raw)
        }];
    }

    const query = launcherMode === "all" ? Palette.parseQuery(raw) : { kind: "text", text: raw.trim() };
    const results = [];

    // The answer shows as you type; Enter copies it through Maestro, which
    // works whether or not this window has the focus.
    const unfinished = launcherMode === "all" && query.kind === "text" && Palette.looksLikeUnfinishedMath(query.text);
    if (query.kind === "calc" || unfinished) {
        const result = Palette.calculate(query.text);
        if ("value" in result) {
            const formatted = Palette.formatNumber(result.value);
            const copy = () => {
                send("CopyNote", formatted);
                showToast(`Copied ${formatted}.`);
            };
            results.push({ id: "calc", label: `= ${formatted}`, description: `${query.text} · Enter copies ${formatted}`, badge: "RESULT", run: copy, copy });
        } else if (raw.trim().startsWith("=") || unfinished) {
            results.push({ id: "calc", label: query.text ? result.error : "Type an expression", description: "+ − x ÷ ^, % for percent, mod, parentheses, sqrt(), round(), pi, e", badge: "RESULT", disabled: true });
        }
        if (raw.trim().startsWith("=")) return results;
    }

    if (query.kind === "event") {
        results.push(quickAddOption(query.text));
        return results;
    }

    if (query.kind === "web") {
        results.push({
            id: "web", label: query.text ? `Search the web for “${query.text}”` : "Type what to search for",
            description: "Opens your browser with the search address set in Commands › Palette", badge: "SEARCH",
            disabled: !query.text, run: () => send("SearchWeb", query.text)
        });
        return results;
    }

    const sources = paletteSources(launcherMode);
    if (!query.text) {
        const visible = sources.filter(item => !item.searchOnly);
        if (launcherMode === "all") {
            const byId = new Map(visible.map(item => [item.id, item]));
            const recent = Palette.recentIds(usage, 5).map(id => byId.get(id)).filter(Boolean)
                .map(item => ({ ...item, group: "Recent" }));
            const recentIds = new Set(recent.map(item => item.id));
            return [...recent, ...visible.filter(item => !recentIds.has(item.id)).map(item => ({ ...item, group: "All Commands" }))];
        }
        return visible;
    }

    results.push(...Palette.rankItems(sources, query.text, usage).slice(0, 40));
    if (launcherMode === "all") {
        results.push(
            { id: "files", label: `Search files for “${query.text}”`, description: "Opens Everything with this search", badge: "SEARCH", run: () => send("SearchFiles", query.text) },
            { id: "web", label: `Search the web for “${query.text}”`, description: "Tip: start with ? to search the web directly", badge: "SEARCH", run: () => send("SearchWeb", query.text) }
        );
    }
    return results;
}

function renderLauncherResults() {
    const results = $("launcherResults");
    launcherCommands = buildLauncherResults();
    launcherSelection = Math.min(launcherSelection, Math.max(launcherCommands.length - 1, 0));
    results.replaceChildren();

    if (!launcherCommands.length) {
        const empty = document.createElement("p");
        empty.className = "launcher-empty";
        empty.textContent = launcherMode === "snippets"
            ? "No notes yet. Start one in Quick Notes."
            : launcherMode === "workspaces"
                ? "No saved arrangements. Use “Save arrangement as…” or Super+S."
                : "No matches.";
        results.append(empty);
        updateLauncherHint();
        return;
    }

    let lastGroup = null;
    launcherCommands.forEach((command, index) => {
        if (command.group && command.group !== lastGroup) {
            const header = document.createElement("p");
            header.className = "launcher-group";
            header.dataset.group = command.group;
            header.textContent = command.group;
            results.append(header);
            lastGroup = command.group;
        }
        const option = document.createElement("button");
        option.type = "button";
        option.className = "launcher-option";
        option.dataset.kind = (command.badge || "").toLowerCase();
        option.setAttribute("role", "option");
        option.setAttribute("aria-selected", String(index === launcherSelection));
        if (command.disabled) option.setAttribute("aria-disabled", "true");
        const copy = document.createElement("span");
        copy.className = "launcher-option-copy";
        const label = document.createElement("strong");
        label.textContent = command.label;
        const description = document.createElement("small");
        description.textContent = command.description || "";
        copy.append(label, description);
        const meta = document.createElement("span");
        meta.className = "launcher-option-meta";
        if (command.hint) {
            const hint = document.createElement("kbd");
            hint.textContent = command.hint;
            meta.append(hint);
        }
        const badge = document.createElement("span");
        badge.className = "launcher-option-action";
        // Kinds stay in capitals in code; they show in sentence case (2.2.0).
        const kind = command.badge || "RUN";
        badge.textContent = kind[0] + kind.slice(1).toLowerCase();
        meta.append(badge);
        option.append(copy, meta);
        option.addEventListener("mouseenter", () => {
            launcherSelection = index;
            updateLauncherSelection();
        });
        option.addEventListener("click", event => executeLauncherCommand(command, launcherAction(command, event)));
        results.append(option);
    });
    updateLauncherHint();
}

function updateLauncherHint() {
    const selected = launcherCommands[launcherSelection];
    const kind = selected?.badge;
    const parts = ["<kbd>↑</kbd><kbd>↓</kbd> navigate"];
    if ((kind === "NOTE" || kind === "CODE") && launcherMode === "snippets") parts.push("<kbd>Enter</kbd> paste", "<kbd>Shift</kbd>+<kbd>Enter</kbd> copy");
    else if (kind === "NOTE" || kind === "CODE") parts.push("<kbd>Enter</kbd> open", "<kbd>Alt</kbd>+<kbd>Enter</kbd> paste", "<kbd>Shift</kbd>+<kbd>Enter</kbd> copy");
    else if (kind === "NEXT") parts.push("<kbd>Enter</kbd> next");
    else if (kind === "PASTE") parts.push("<kbd>Enter</kbd> paste");
    else if (kind === "COPY") parts.push("<kbd>Enter</kbd> copy");
    else if (kind === "RESULT") parts.push("<kbd>Enter</kbd> copy result");
    else parts.push("<kbd>Enter</kbd> run");
    parts.push(launcherMode === "all" ? "<kbd>Esc</kbd> close" : launcherMode === "ask" ? "<kbd>Esc</kbd> cancel" : "<kbd>Backspace</kbd> all commands");
    $("launcherHint").innerHTML = parts.join(" <i>·</i> ");
}

function updateLauncherSelection() {
    $("launcherResults").querySelectorAll(".launcher-option").forEach((option, index) => {
        option.setAttribute("aria-selected", String(index === launcherSelection));
    });
    $("launcherResults").querySelector('[aria-selected="true"]')
        ?.scrollIntoView({ block: "nearest" });
    updateLauncherHint();
}

function setLauncherMode(mode) {
    launcherMode = paletteModes[mode] ? mode : "all";
    const config = paletteModes[launcherMode];
    $("launcherMode").textContent = config.chip;
    $("launcherMode").hidden = !config.chip;
    $("launcherSearch").style.paddingLeft = "";
    if (config.chip) {
        requestAnimationFrame(() => {
            $("launcherSearch").style.paddingLeft = `${$("launcherMode").offsetWidth + 20}px`;
        });
    }
    $("launcherTitle").textContent = config.title;
    $("launcherSearch").placeholder = config.placeholder;
    $("launcherSearch").value = "";
    launcherSelection = 0;
    if (launcherMode === "windows" || launcherMode === "all") send("GetWindows");
    renderLauncherResults();
    $("launcherSearch").focus();
}

function openLauncher(mode = "all") {
    if ($("launcher").hidden) {
        launcherPreviousFocus = document.activeElement;
        $("launcher").hidden = false;
    }
    if (!notesLoaded) send("GetNotes");
    if (String(mode).startsWith("games:") || !gamesState.loaded) send("GetGames");
    setLauncherMode(mode || "all");
    requestAnimationFrame(() => $("launcherSearch").focus());
}

function closeLauncher() {
    $("launcher").hidden = true;
    if (launcherMode === "ask" && askState?.index < askState?.asks.length) askState = null;
    launcherMode = "all";
    if (launcherPreviousFocus instanceof HTMLElement && launcherPreviousFocus.isConnected) {
        launcherPreviousFocus.focus();
    }
}

// Enter runs; Shift copies; Alt pastes (for notes).
function launcherAction(command, event) {
    if (event.altKey && command?.paste) return "paste";
    return event.shiftKey ? "copy" : "run";
}

function executeLauncherCommand(command, action = "run") {
    if (!command || command.disabled) return;
    if (command.id === "fill") {
        command.run();
        return;
    }
    if (launcherMode === "pick") {
        closeLauncher();
        addQuickAction(command.id);
        return;
    }
    if (command.mode) {
        rememberUsage(command.id);
        setLauncherMode(command.mode);
        return;
    }
    if (command.id && !["calc", "web", "files", "save-workspace", "event"].includes(command.id)) rememberUsage(command.id);
    closeLauncher();
    if (action === "copy" && command.copy) command.copy();
    else if (action === "paste" && command.paste) command.paste();
    else if (command.run) command.run();
    else if (command.view) navigate(command.view);
    else if (command.launch) send("Launch", command.launch);
}

async function copyText(text, message) {
    try {
        await navigator.clipboard.writeText(text);
        showToast(message);
    } catch (error) {
        showToast(`Unable to copy: ${error.message}`);
    }
}

// ---- pasting and copying notes, with placeholders (1.8.0)
// A note that fills placeholders asks for each {ask:name} in the palette
// first, then is filled here; ASCS fills {clipboard} and places {cursor}.
let askState = null;

function useNote(note, action) {
    if (!ASCSNotes.fillsPlaceholders(note)) {
        finishNote(note.content.replace(new RegExp(`[${ASCSNotes.MARK_CLIPBOARD}${ASCSNotes.MARK_CURSOR}]`, "g"), ""), action);
        return;
    }
    const asks = ASCSNotes.placeholderAsks(note.content);
    if (!asks.length) {
        finishNote(ASCSNotes.fillPlaceholders(note.content), action);
        return;
    }
    askState = { note, action, asks, index: 0, answers: {} };
    showAsk();
}

function showAsk() {
    const ask = askState.asks[askState.index];
    openLauncher("ask");
    $("launcherTitle").textContent = `Fill In “${noteLabel(askState.note)}”`;
    $("launcherSearch").placeholder = ASCSNotes.askLabel(ask.name);
    $("launcherSearch").value = askState.answers[ask.name] ?? ask.fallback;
    $("launcherSearch").select();
    renderLauncherResults();
}

function answerAsk(value) {
    if (!askState) return;
    askState.answers[askState.asks[askState.index].name] = value;
    askState.index++;
    if (askState.index < askState.asks.length) {
        showAsk();
        return;
    }
    const { note, action, answers } = askState;
    askState = null;
    closeLauncher();
    finishNote(ASCSNotes.fillPlaceholders(note.content, { answers }), action);
}

function finishNote(text, action) {
    if (!text) return;
    if (action === "paste") {
        send("PasteNote", text);
    } else if (send("CopyNote", text)) {
        showToast("Copied.");
    }
}

// `mode` is "read" or "edit"; without one, the note opens as openingMode says.
function openNote(id, mode = "") {
    const note = notesData.notes.find(item => item.id === id);
    if (!note) return;
    if (noteGroupPrefs.collapsed.delete(ASCSNotes.groupKey(note.group))) saveNoteGroupPrefs();
    notesData.activeId = id;
    noteModeFor = id;
    noteMode = mode === "read" || mode === "edit" ? mode : ASCSNotes.openingMode(note);
    navigate("notes");
    renderActiveNote();
    scheduleNoteSave(false);
}

$("launcherSearch").addEventListener("input", () => {
    launcherSelection = 0;
    renderLauncherResults();
});
$("launcherSearch").addEventListener("keydown", event => {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        event.preventDefault();
        const direction = event.key === "ArrowDown" ? 1 : -1;
        launcherSelection = launcherCommands.length
            ? (launcherSelection + direction + launcherCommands.length) % launcherCommands.length
            : 0;
        updateLauncherSelection();
    } else if (event.key === "Enter") {
        event.preventDefault();
        executeLauncherCommand(launcherCommands[launcherSelection], launcherAction(launcherCommands[launcherSelection], event));
    } else if (event.key === "Backspace" && launcherMode !== "all" && launcherMode !== "ask" && $("launcherSearch").value === "") {
        event.preventDefault();
        setLauncherMode("all");
    } else if (event.key === "Escape") {
        event.preventDefault();
        closeLauncher();
    }
});
$("closeLauncher").addEventListener("click", closeLauncher);
$("launcher").addEventListener("click", event => {
    if (event.target === $("launcher")) closeLauncher();
});
document.addEventListener("keydown", event => {
    if ($("launcher").hidden) return;
    if (event.key === "Escape") {
        closeLauncher();
        return;
    }
    if (event.key !== "Tab") return;

    const focusable = [...$("launcher").querySelectorAll("input, button:not([disabled])")];
    if (!focusable.length) return;
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
    }
});
