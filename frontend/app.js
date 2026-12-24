"use strict";

const validViews = new Set(["home", "notes", "calendar", "workspaces", "games", "sounds", "dashboard", "commands", "conservatory", "settings"]);
const viewLabels = {
    home: "Podium",
    notes: "Quick Notes",
    calendar: "Calendar",
    workspaces: "Workspaces",
    games: "Games",
    sounds: "Sounds",
    dashboard: "System",
    commands: "Commands",
    conservatory: "Conservatory",
    settings: "Preferences"
};

let saveTimer = null;
let pendingSaveData = [];
let toastTimer = null;

let lastHardwareSignature = null;
let pendingNotices = [];

let activityItems = [];

function send(type, content = "") {
    const webview = window.chrome?.webview;

    if (!webview) {
        showToast("WebView2 communication unavailable.");
        return false;
    }

    webview.postMessage(`${type}\n${content}`);
    return true;
}

// A toast; with an action ({ label, run }, 1.9.0: Undo) it carries a button
// and stays 10 seconds instead of 2.8.
function showToast(message, action = null) {
    const toast = $("toast");
    if (!toast) return;

    toast.replaceChildren(document.createTextNode(message));
    toast.classList.toggle("has-action", Boolean(action));
    if (action) {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "toast-action";
        button.textContent = action.label;
        button.addEventListener("click", () => {
            clearTimeout(toastTimer);
            toast.classList.remove("show");
            action.run();
        });
        toast.append(button);
    }
    toast.classList.add("show");

    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove("show"), action ? 10000 : 2800);
}

// Shows a toast now, or the next time ASCS gains focus when the window is
// hidden (for example, notes loaded during hidden startup). An action only
// shows with a toast shown now.
function showNotice(message, action = null) {
    if (document.hasFocus()) {
        showToast(message, action);
    } else if (!pendingNotices.includes(message)) {
        pendingNotices.push(message);
    }
}

function flushNotices() {
    if (!pendingNotices.length) return;
    const message = pendingNotices.join(" ");
    pendingNotices = [];
    showToast(message);
}

// Styled replacement for window.confirm(). Resolves true when confirmed.
function confirmDialog({ title, message, confirmLabel = "Confirm", danger = false }) {
    return new Promise(resolve => {
        const backdrop = $("confirmDialog");
        const confirmButton = $("confirmDialogConfirm");
        const cancelButton = $("confirmDialogCancel");
        const previousFocus = document.activeElement;

        $("confirmDialogTitle").textContent = title;
        $("confirmDialogMessage").textContent = message;
        confirmButton.textContent = confirmLabel;
        confirmButton.classList.toggle("danger-solid", danger);
        backdrop.hidden = false;
        requestAnimationFrame(() => cancelButton.focus());

        function finish(result) {
            backdrop.hidden = true;
            backdrop.removeEventListener("keydown", onKey);
            backdrop.removeEventListener("click", onBackdrop);
            confirmButton.removeEventListener("click", onConfirm);
            cancelButton.removeEventListener("click", onCancel);
            if (previousFocus instanceof HTMLElement && previousFocus.isConnected) previousFocus.focus();
            resolve(result);
        }
        function onConfirm() { finish(true); }
        function onCancel() { finish(false); }
        function onBackdrop(event) { if (event.target === backdrop) finish(false); }
        function onKey(event) {
            if (event.key === "Escape") {
                event.preventDefault();
                event.stopPropagation();
                finish(false);
            } else if (event.key === "Tab") {
                event.preventDefault();
                (document.activeElement === cancelButton ? confirmButton : cancelButton).focus();
            }
        }

        backdrop.addEventListener("keydown", onKey);
        backdrop.addEventListener("click", onBackdrop);
        confirmButton.addEventListener("click", onConfirm);
        cancelButton.addEventListener("click", onCancel);
    });
}

function setSaveStatus(label, state) {
    const status = $("saveStatus");
    if (!status) return;

    status.lastChild.textContent = ` ${label}`;
    status.dataset.state = state;
}

function focusPrimaryInput(view) {
    let input = document.querySelector(`#${view} [data-primary-input]`);
    if (!input) return;
    // Quick Notes in Read (2.0.0): the formatted note, which scrolls with the keys.
    if (input === $("noteText") && input.hidden) input = $("notePreview");

    input.focus();
    if (input === $("noteText")) {
        input.setSelectionRange(input.value.length, input.value.length);
    }
}

// Back and forward through the pages, for a mouse's side buttons.
const viewHistory = MaestroViewHistory.create();

function navigate(view, fromHistory = false) {
    if (!validViews.has(view)) return;
    if (!fromHistory) viewHistory.visit(view);
    if (!$("powerTray").hidden) togglePowerTray(false);
    toggleAttention(false);     // its button sits beside Arrange, which only the Podium has
    const previousView = document.querySelector(".view.active")?.id ?? null;

    document.querySelectorAll(".view").forEach(element => {
        element.classList.toggle("active", element.id === view);
        element.setAttribute("aria-hidden", String(element.id !== view));
    });
    // The page comes in from where it sits in the sidebar (2.2.0).
    globalThis.MaestroMotion?.pageEnters(previousView, view);

    document.querySelectorAll(".nav").forEach(button => {
        const isCurrent = button.dataset.view === view;
        button.classList.toggle("active", isCurrent);

        if (isCurrent) {
            button.setAttribute("aria-current", "page");
        } else {
            button.removeAttribute("aria-current");
        }
    });

    $("breadcrumb").textContent = viewLabels[view];

    if (view === "notes" && !notesLoaded) send("GetNotes");
    if (view === "dashboard" || view === "home") send("GetMetrics", view);
    if (view === "dashboard") send("GetSignInHistory");
    globalThis.syncSystemView?.();
    globalThis.syncMetronomeView?.();
    globalThis.syncPhoneSyncView?.();
    globalThis.syncCalendarWatch?.();
    if (view === "settings") {
        send("GetSettings");
        send("GetStorage");
    }
    if (view === "workspaces") {
        send("GetWorkspaces");
        send("GetLaunchRules");
        send("GetWindows");
        renderWorkspaceManager();
    }
    if (view === "home" && previousView !== null && previousView !== "home") advanceAlmanac();
    if (view === "home") preloadGames();
    if (view === "sounds") openSoundsView();
    if (view === "calendar") openCalendarView();
    if (view === "games") startGamesPolling();
    else stopGamesPolling();
    if (view === "home") {
        startHomePolling();
        renderHomeNotes();
        renderHomeModules();
    } else {
        stopHomePolling();
    }
    $("arrangeButton").hidden = view !== "home";
    $("homeLayoutChip").hidden = view !== "home";
    if (view !== "home") globalThis.closeHomeLayoutMenu?.();
    updateSaveStatus();
    if (view !== "home" && typeof setArranging === "function") setArranging(false);
    if (view === "commands") {
        renderKeymap();
        send("GetSettings");
        startRunningPolling();
    } else {
        stopRunningPolling();
    }

    requestAnimationFrame(() => {
        if ($(view)?.classList.contains("active")) {
            focusPrimaryInput(view);
        }
    });
}

document.querySelectorAll("[data-view]").forEach(button => {
    button.addEventListener("click", () => navigate(button.dataset.view));
});

document.querySelectorAll("[data-launch]").forEach(button => {
    button.addEventListener("click", () => send("Launch", button.dataset.launch));
});

$("snapGap").addEventListener("input", () => {
    $("snapGapValue").value = `${$("snapGap").value} px`;
    $("snapGapValue").textContent = `${$("snapGap").value} px`;
});
// One message saves these, whichever page they're edited on: Preferences holds
// the first ones and Commands the letters, Claude's shortcut and the search address.
function settingsPayload(hotkeys = currentHotkeys) {
    return [
        $("driveLetters").value.trim(),
        $("snapGap").value,
        $("preserveWindowSize").checked ? "1" : "0",
        ASCSKeymap.HOTKEY_ACTIONS.map(action => hotkeys[action] || "").join(","),
        $("claudeShortcut").value.trim(),
        $("powerDelay").value,
        $("ascsSounds").value,
        $("searchTemplate").value.trim()
    ].join("|");
}

// Preferences save as they change (2.0.0), and so does Maestro sounds on the
// Sounds page. One message carries every setting, Commands' and System's too, so
// nothing is sent until they've all arrived: the controls stay disabled until then.
const SETTINGS_CONTROLS = ["snapGap", "preserveWindowSize", "powerDelay", "ascsSounds"];
let quietSettingsSave = "";     // "preferences" or "sounds": who's waiting for the answer

// Pages that save as you change them say so in the title bar, beside the
// page's name (2.0.0 manual pass): Preferences, and Games › Setup.
function updateSaveStatus() {
    const view = document.querySelector(".view.active")?.id;
    $("settingsStatus").hidden = view !== "settings";
    $("gamesStatus").hidden = view !== "games" || $("gamesSetupPanel").hidden;
}

function setPageSaveStatus(id, text) {
    $(id).textContent = text;
    $(id).title = text;
}

// "Saved at 2:32 PM"
function savedAtNow() {
    return `Saved at ${new Date().toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })}`;
}

function saveSettingsAtOnce(source) {
    if (!settingsLoaded) return;
    quietSettingsSave = source;
    if (source === "preferences") setPageSaveStatus("settingsStatus", "Saving…");
    if (!send("SaveSettings", settingsPayload())) {
        quietSettingsSave = "";
        setPageSaveStatus("settingsStatus", "Unable to contact Maestro.");
    }
}
SETTINGS_CONTROLS.forEach(id => $(id).addEventListener("change", () => saveSettingsAtOnce(id === "ascsSounds" ? "sounds" : "preferences")));

// Backups (2.1.0): the daily backup, in Preferences. Its two settings save as
// they change. The folder is never typed or sent from here: Maestro asks
// Windows' folder picker for it and says what was chosen.
let backupsState = null;

function renderBackups() {
    const backup = MaestroBackups.clean(backupsState);
    const ready = backupsState !== null && !backup.off;
    const time = $("backupsTime");
    time.replaceChildren(...MaestroBackups.timeOptions(backup.time).map(option => new Option(option.label, option.value)));
    time.value = backup.time;
    time.disabled = !ready;
    $("backupsEnabled").checked = backup.enabled;
    $("backupsEnabled").disabled = !ready || !backup.folder;
    $("backupsChoose").disabled = !ready;
    $("backupsOpen").disabled = !ready || !backup.folder;
    $("backupsNow").disabled = !ready || !backup.folder || backup.running;
    $("backupsFolder").textContent = backup.folder || "No folder chosen";
    const status = MaestroBackups.describe(backupsState);
    $("backupsStatus").textContent = status.text;
    $("backupsStatus").classList.toggle("is-failed", status.failed);
}

function saveBackups() {
    if (backupsState === null) return;
    setPageSaveStatus("settingsStatus", "Saving…");
    if (!send("SaveBackups", `${$("backupsEnabled").checked ? "1" : "0"}|${$("backupsTime").value}`)) setPageSaveStatus("settingsStatus", "Unable to contact Maestro.");
}
$("backupsEnabled").addEventListener("change", saveBackups);
$("backupsTime").addEventListener("change", saveBackups);
$("backupsChoose").addEventListener("click", () => send("ChooseBackupsFolder"));
$("backupsOpen").addEventListener("click", () => send("OpenBackupsFolder"));
$("backupsNow").addEventListener("click", () => send("BackupNow"));

// Storage (2.9.0): the caches' sizes, asked for each time Preferences opens.
// The image cache's limit saves as it changes; clearing a cache asks first.
let storageState = null;

function renderStorage() {
    const list = $("storageRows");
    const limit = $("storageLimit");
    if (storageState === null) {
        limit.disabled = true;
        return;
    }
    const storage = MaestroStorage.clean(storageState);
    if (storage.error) {
        list.replaceChildren(element("li", "settings-note", storage.error));
        limit.disabled = true;
        return;
    }
    list.replaceChildren(...MaestroStorage.rows(storageState).map(row => {
        const item = element("li", "storage-row");
        const text = element("span");
        text.append(element("strong", "", row.label), element("small", "", row.detail));
        const clear = element("button", "secondary icon-action");
        clear.append(MaestroIcons.create("trash"));
        clear.type = "button";
        clear.dataset.clearCache = row.id;
        clear.disabled = row.empty;
        clear.setAttribute("aria-label", `Clear the ${row.name}`);
        clear.title = `Clear the ${row.name}…`;
        item.append(text, clear);
        if (row.percent !== null) {
            const track = element("div", "metric-track storage-track");
            track.setAttribute("role", "progressbar");
            track.setAttribute("aria-label", `${row.label}, used of the limit`);
            track.setAttribute("aria-valuemin", "0");
            track.setAttribute("aria-valuemax", "100");
            const fill = element("span");
            track.append(fill);
            item.append(track);
            setProgressBar(fill, row.percent);
        }
        return item;
    }));
    limit.replaceChildren(...storage.limits.map(mb => new Option(MaestroStorage.limitLabel(mb), String(mb))));
    limit.value = String(storage.limitMB);
    limit.disabled = false;
}

$("storageLimit").addEventListener("change", () => {
    if (storageState === null) return;
    setPageSaveStatus("settingsStatus", "Saving…");
    if (!send("SetCacheLimit", $("storageLimit").value)) setPageSaveStatus("settingsStatus", "Unable to contact Maestro.");
});

$("storageRows").addEventListener("click", async event => {
    const button = event.target.closest("[data-clear-cache]");
    if (!button || button.disabled) return;
    const id = button.dataset.clearCache;
    const cache = MaestroStorage.CACHES.find(item => item.id === id);
    if (!cache) return;
    const confirmed = await confirmDialog({
        title: `Clear the ${cache.name}?`,
        message: MaestroStorage.clearMessage(id),
        confirmLabel: "Clear",
        danger: true
    });
    if (confirmed) send("ClearCache", id);
});

// The other pages that keep a setting here.
document.querySelectorAll("[data-pref-go]").forEach(button => button.addEventListener("click", () => {
    const [view, part] = button.dataset.prefGo.split(":");
    navigate(view);
    if (view === "games" && part) gamesSections.show(part);
    if (view === "dashboard" && part) systemSections.show(part);
    if (view === "commands" && part) commandsSections.show(part);
    if (part === "today") openTodaySettings();
}));

document.querySelectorAll("[data-window-action]").forEach(button => {
    button.addEventListener("click", () => {
        send("WindowAction", button.dataset.windowAction);
    });
});

window.addEventListener("focus", () => {
    flushNotices();
    if (!$("confirmDialog").hidden || !$("launcher").hidden || !$("helpDialog").hidden) return;
    const activeView = document.querySelector(".view.active")?.id;
    if (activeView) requestAnimationFrame(() => focusPrimaryInput(activeView));
});

function handleWebMessage(event) {
    let data = event.data;
    if (typeof data === "string" && data.startsWith("ALMANAC\n")) {
        const [, kind, ...rest] = data.split("\n");
        handleAlmanacFeed(kind, rest.join("\n"));
        return;
    }
    if (typeof data === "string" && data.startsWith("WEATHER\n")) {
        handleWeather(data.slice(8));
        return;
    }
    if (typeof data === "string" && data.startsWith("COVER\n")) {
        const [, id, ...rest] = data.split("\n");
        handleCoverMessage(id, rest.join("\n"));
        return;
    }
    if (typeof data === "string" && data.startsWith("ICS\n")) {
        const [, fileName, ...rest] = data.split("\n");
        handleIcsFile(fileName, rest.join("\n"));
        return;
    }
    if (typeof data === "string" && data.startsWith("CAL\n")) {
        const [, id, status, etag, ...rest] = data.split("\n");
        handleCalReply(id, status, etag, rest.join("\n"));
        return;
    }
    if (typeof data === "string" && data.startsWith("SOUND\n")) {
        const [, id, ...rest] = data.split("\n");
        handleSoundBytes(id, rest.join("\n"));
        return;
    }
    if (typeof data === "string" && data.startsWith("RAIMG\n")) {
        const [, token, ...rest] = data.split("\n");
        handleRaImage(token, rest.join("\n"));
        return;
    }
    if (typeof data === "string" && data.startsWith("STIMG\n")) {
        const [, token, ...rest] = data.split("\n");
        handleSteamImage(token, rest.join("\n"));
        return;
    }
    if (typeof data === "string" && data.startsWith("RA\n")) {
        const [, kind, ...rest] = data.split("\n");
        if (kind === "summary" || kind === "recent") {
            gamesState.ra[kind] = rest.join("\n");
            gamesState.ra.state = "ok";
            setTimeout(renderHomeUnlocks);
            gamesState.ra.updatedAt = Date.now();
            renderAchievements();
            // 2.21.0: the Library's Achievements column, when it shows.
            if (gamesSections.current() === "library" && $("games").classList.contains("active")) renderLibrary();
        } else if (/^game:[1-9]\d{0,8}$/.test(kind)) {
            const games = gamesState.ra.games;
            games.delete(Number(kind.slice(5)));
            games.set(Number(kind.slice(5)), rest.join("\n"));
            while (games.size > 30) games.delete(games.keys().next().value);
            gamesState.ra.gameErrors.delete(Number(kind.slice(5)));
            renderAchievements();
            renderNowPlaying();         // 2.19.0: its time on every device, and last session's unlocks
            gameRecordArrived(Number(kind.slice(5)));
        } else if (kind === "unlocks") {
            gamesState.ra.unlocks = rest.join("\n");
            gamesState.ra.unlocksError = "";
            renderAchievements();
        } else if (kind === "awards") {
            gamesState.ra.awards = rest.join("\n");
            gamesState.ra.awardsError = "";
            renderAchievements();
        } else if (kind === "completion") {
            // 2.20.0: the games played there, to match the library's to.
            gamesState.ra.completion = Games.parseRaCompletion(rest.join("\n"));
            gamesState.ra.matches = null;
            raTimesChanged();
        }
        return;
    }
    if (typeof data === "string" && data.startsWith("LOG\n")) {
        const [, source, status, ...rest] = data.split("\n");
        handleLogMessage(source, status, rest.join("\n"));
        return;
    }
    if (typeof data === "string") {
        try {
            data = JSON.parse(data);
        } catch {
            return;
        }
    }
    if (!data || typeof data !== "object") return;

    switch (data.type) {
        case "navigate":
            navigate(data.view);
            break;
        case "notes":
            if (typeof data.data !== "string") break;
            if (data.external === true && (saveTimer !== null || pendingSaveData.length)) {
                // Unsaved edits win; the next save overwrites the outside change.
                showNotice("notes.json changed outside Maestro, but you have unsaved edits; keeping your edits.");
                break;
            }
            if (data.external === true) showNotice("Notes reloaded because notes.json changed outside Maestro.");
            loadNotes(data.data, data.recovered === true);
            refreshGameNotes();
            break;
        case "windowShown":
            windowIsHidden = false;
            // 2.2.0: AutoHotkey's start screen swings the logo itself, so the sidebar's doesn't,
            // whatever Logo swing says; the sheen waits until it dissolves (startScreenDone),
            // so it's seen; three seconds at most.
            clearTimeout(startScreenWait);
            if (data.startScreen === true) {
                markHasSwung = true;
                startScreenWait = setTimeout(() => openingMotion(false), 3000);
                prepareGames();
            } else openingMotion();
            pageSeenChanged();
            break;
        case "startScreenDone":
            if (startScreenWait !== null && !windowIsHidden) openingMotion(false);
            break;
        case "windowHidden":
            windowIsHidden = true;
            clearTimeout(startScreenWait);
            startScreenWait = null;
            globalThis.MaestroMotion?.hidden();
            prepareMark();
            pageSeenChanged();
            break;
        case "testBuild":
            isTestBuild = true;
            renderTopStatus();
            break;
        case "resume": {
            // ASCS was re-shown on the view that was already open.
            const view = document.querySelector(".view.active")?.id ?? "home";
            if (view === "home" || view === "dashboard") send("GetMetrics", view);
            if (view === "notes" && !notesLoaded) send("GetNotes");
            if (view === "home") {
                advanceAlmanac();
                preloadGames();
                startHomePolling();
            }
            globalThis.syncSystemView?.();
            globalThis.syncMetronomeView?.();
            globalThis.syncPhoneSyncView?.();
            globalThis.syncCalendarWatch?.();
            if (!$("powerTray").hidden) refreshPowerTray();
            if (view === "sounds") openSoundsView();
            if (view === "calendar") openCalendarView();
            if (view === "games") startGamesPolling();
            if (view === "commands") startRunningPolling();
            requestAnimationFrame(() => focusPrimaryInput(view));
            break;
        }
        case "flushNotes":
            flushPendingNotes();
            break;
        case "saved": {
            const savedData = pendingSaveData.shift();
            if (pendingSaveData.length === 0 && savedData === serializeNotes()
                && saveTimer === null) {
                setSaveStatus("All changes saved", "saved");
            } else {
                setSaveStatus("Changes pending", "saving");
            }
            break;
        }
        case "metrics":
            updateMetrics(data);
            break;
        case "openLauncher":
            openLauncher(typeof data.mode === "string" && data.mode ? data.mode : "all");
            break;
        case "captureNote":
            if (typeof data.text === "string") captureNote(data.text, typeof data.source === "string" ? data.source : "");
            break;
        case "activity":
            activityItems = Array.isArray(data.items) ? data.items : [];
            renderActivity();
            break;
        case "activityAdded":
            if (data.item && typeof data.item === "object") {
                activityItems.push(data.item);
                if (activityItems.length > 50) activityItems.shift();
                renderActivity();
            }
            break;
        case "commands":
            customCommands = Array.isArray(data.items) ? data.items : [];
            renderCommandEditor();
            renderKeymap();
            renderQuickActions();
            if (!$("launcher").hidden) renderLauncherResults();
            break;
        // 2.12.0
        case "routines":
            receiveRoutines(data.items);
            break;
        case "routinesSaved":
            routinesSaved();
            break;
        case "routineState":
            receiveRoutineState(data);
            break;
        // 2.15.0
        case "printer":
            receivePrinter(data);
            break;
        case "printerCare":
            receivePrinterCare(data);
            break;
        case "commandsSaved":
            commandsDirty = false;
            renderCommandEditor(true);
            $("commandsStatus").textContent = data.message || "Custom commands saved.";
            if (pendingKeySelection) keymapSelected = pendingKeySelection;
            pendingKeySelection = null;
            renderKeymap();
            setCommandsNotice(data.message || "Saved.");
            showToast(data.message || "Custom commands saved.");
            break;
        case "workspaces":
            savedWorkspaces = Array.isArray(data.items) ? data.items : [];
            rtView.workspacesKnown = true;
            renderWorkspaceManager(data.monitors);
            renderHomeWorkspaces();
            renderQuickActions();
            if (!$("launcher").hidden) renderLauncherResults();
            break;
        case "windows":
            launcherWindows = Array.isArray(data.items) ? data.items : [];
            if (!$("launcher").hidden) renderLauncherResults();
            renderWorkspaceManager();
            break;
        case "launchRules":
            launchRules = Array.isArray(data.items) ? data.items.filter(item => item && typeof item.path === "string") : [];
            renderWorkspaceManager();
            break;
        case "browseResult":
            applyBrowseResult(data.row, data.path);
            break;
        case "chords":
            receiveChords(data.items);
            break;
        case "charts":
            receiveCharts(data.items);
            break;
        case "chartSaved":
            if (typeof data.id === "string") chartSaved(data.id);
            break;
        case "chartDeleted":
            if (typeof data.id === "string") chartDeleted(data.id);
            break;
        case "exercises":
            globalThis.receiveExercises?.(data.items);
            break;
        case "exerciseSaved":
            if (typeof data.id === "string") globalThis.exerciseSaved?.(data.id);
            break;
        case "exerciseDeleted":
            if (typeof data.id === "string") globalThis.exerciseDeleted?.(data.id);
            break;
        case "rhythms":
            globalThis.receiveRhythms?.(data.items);
            break;
        case "rhythmSaved":
            if (typeof data.id === "string") globalThis.rhythmSaved?.(data.id);
            break;
        case "rhythmDeleted":
            if (typeof data.id === "string") globalThis.rhythmDeleted?.(data.id);
            break;
        case "exported":
            if (typeof data.file === "string") globalThis.exerciseExported?.(data.file);
            break;
        case "quickActions":
            quickActionIds = Array.isArray(data.items) ? data.items.filter(id => typeof id === "string") : null;
            renderQuickActions();
            break;
        case "notice":
            if (typeof data.message === "string") showNotice(data.message);
            break;
        case "windowMinimized":
            // Sent with every resize; only a change matters (2.14.1).
            if (windowIsMinimized === (data.minimized === true)) break;
            windowIsMinimized = data.minimized === true;
            pageSeenChanged();
            break;
        case "windowState": {
            const maximized = data.maximized === true;
            $("maximizeControl").classList.toggle("is-maximized", maximized);
            $("maximizeControl").setAttribute("aria-label", maximized ? "Restore window" : "Maximize window");
            $("maximizeControl").title = maximized ? "Restore" : "Maximize";
            break;
        }
        case "settings":
            loadSettings(data);
            break;
        case "weatherSettings":
            weatherState.enabled = data.enabled === true;
            $("weatherEnabled").checked = weatherState.enabled;
            $("weatherEnabled").disabled = false;
            if (!weatherState.enabled) {
                weatherState.data = null;
                try { localStorage.removeItem(WEATHER_ZONE_KEY); } catch { /* nothing kept */ }
            }
            weatherState.error = typeof data.message === "string" ? data.message.slice(0, 200) : "";
            renderHomeWeather();
            break;
        case "homeStats":
            renderHomeStats(data);
            break;
        case "timerDone":
            renderHomeTimer();
            break;
        case "almanac":
            loadAlmanacSettings(data);
            break;
        case "signInHistory":
            renderSignInHistory(data.items);
            break;
        case "games":
            gamesState.items = Array.isArray(data.items) ? data.items.filter(game =>
                game && typeof game.id === "string" && typeof game.title === "string" && typeof game.emulator === "string"
                && Number.isFinite(game.seconds)) : [];
            gamesState.loaded = true;
            gamesState.ra.matches = null;           // 2.20.0: matched again to RetroAchievements' games
            Games.dropStaleCovers(gamesState.covers, gamesState.requested, data.staleCovers);
            gamesState.coversEnabled = data.covers === true;
            $("showCovers").checked = gamesState.coversEnabled;
            renderGames();
            renderNowPlaying();
            if (!$("launcher").hidden && launcherMode.startsWith("games:")) renderLauncherResults();
            break;
        case "gamesLive":
            renderGamesLive(data);
            break;
        case "gameDetails":
            if (typeof data.id === "string" && Array.isArray(data.fields)) {
                gamesState.details.set(data.id, {
                    fields: data.fields.filter(pair => Array.isArray(pair) && pair.length === 2
                        && typeof pair[0] === "string" && typeof pair[1] === "string").slice(0, 12),
                    canShow: data.canShow === true,
                    showLabel: typeof data.showLabel === "string" ? data.showLabel : "Show file"
                });
                if (gamesState.openId === data.id) renderGameDetail();
            }
            break;
        case "controllerInput":
            renderControllerInput(data);
            break;
        case "powerArmed":
            handlePowerArmed(data);
            break;
        case "powerPending":
            if (typeof data.action === "string" && Number.isFinite(data.seconds)) showPowerBanner(data.action, data.seconds);
            break;
        case "powerHeld":
            if (typeof data.action === "string") showPowerHeld(data.action, data.apps);
            break;
        case "powerCanceled":
        case "powerDone":
            hidePowerBanner();
            if (typeof data.message === "string" && data.message) showNotice(data.message);
            break;
        case "recycleBin":
            renderRecycleBin(data);
            break;
        case "volume":
            renderVolume(data);
            break;
        case "audioDevices":
            renderAudioDevices(data);
            break;
        case "appVolumes":
            receiveAppVolumes(data);
            break;
        case "running":
            if (data.apps && typeof data.apps === "object") setRunningApps(data.apps);
            break;
        case "gameSettings":
            loadGameSettings(data);
            break;
        case "calendarState":
            handleCalendarState(data);
            break;
        case "soundLibrary":
            handleSoundLibrary(data);
            break;
        case "windowsSounds":
            handleWindowsSounds(data);
            break;
        case "startupSounds":
            handleStartupSounds(data);
            break;
        case "soundsDeleted":
            handleSoundsDeleted(data);
            break;
        case "soundSaved":
            handleSoundSaved(data);
            break;
        case "soundMatched":
            handleSoundMatched(data);
            break;
        case "raPicture":
            if (typeof data.message === "string") setPageSaveStatus("gamesStatus", data.message);
            break;
        case "gameSettingsSaved":
            setPageSaveStatus("gamesStatus", savedAtNow());
            gamesState.covers.clear();
            gamesState.requested.clear();
            break;
        case "raExtra":
            // A game or the recent unlocks couldn't be fetched (1.9.0).
            if (typeof data.kind === "string" && typeof data.message === "string") {
                if (data.kind === "unlocks") gamesState.ra.unlocksError = data.message;
                else if (data.kind === "awards") gamesState.ra.awardsError = data.message;
                else if (/^game:\d*$/.test(data.kind)) gamesState.ra.gameErrors.set(Number(data.kind.slice(5)) || gamesState.ra.openGame, data.message);
                renderAchievements();
            }
            break;
        case "raPlaytimes":
            // 2.20.0: each game's time on all devices, as kept: id -> [seconds, when].
            if (data.times && typeof data.times === "object") {
                Object.entries(data.times).slice(0, 5000).forEach(([id, entry]) => {
                    if (/^[1-9]\d{0,8}$/.test(id) && Array.isArray(entry) && Number.isFinite(entry[0]) && Number.isFinite(entry[1]))
                        gamesState.ra.times.set(Number(id), { seconds: Math.max(0, entry[0]), at: entry[1] });
                });
                raTimesChanged();
            }
            break;
        case "raPlaytime":
            // One game's time (one that couldn't be had isn't asked again this run).
            if (Number.isInteger(data.id) && data.id > 0 && Number.isFinite(data.seconds) && Number.isFinite(data.at)) {
                gamesState.ra.times.set(data.id, { seconds: Math.max(0, data.seconds), at: data.at });
                raTimeArrived(data.id);
            }
            break;
        case "raSync":
            // 2.20.0: Sync now's progress, or how it ended, and the last whole sync.
            if (["idle", "listing", "running", "stopping", "done", "stopped", "error"].includes(data.state)) {
                const number = value => (Number.isInteger(value) && value >= 0 ? value : 0);
                gamesState.ra.sync = {
                    state: data.state, done: number(data.done), total: number(data.total), synced: number(data.synced),
                    message: typeof data.message === "string" ? data.message.slice(0, 160) : ""
                };
                renderRaSync();
            }
            break;
        case "playLog":
            // 2.20.0: the play log's last days, for the activity chart.
            gamesState.playLog = {
                now: Number.isFinite(data.now) ? data.now : Date.now() / 1000,
                first: Number.isFinite(data.first) ? data.first : 0,
                sessions: Array.isArray(data.sessions) ? data.sessions.slice(0, 2500) : []
            };
            if (gamesState.playTimeView === "days") renderPlayTime();
            break;
        case "steamAchievements":
            // 2.22.0: Steam's achievements, as Steam last saved them here.
            receiveSteamAchievements(data);
            break;
        case "steamGame":
            receiveSteamGame(data);
            break;
        case "retroAchievementsAt":
            // 2.2.0: kept replies come with when they were fetched.
            if (Number.isFinite(data.at) && data.at > 0) {
                gamesState.ra.updatedAt = Math.min(data.at, Date.now());
                updateRaTimestamp();
            }
            break;
        case "prepareViews":
            prepareViews();
            break;
        case "retroAchievements":
            gamesState.ra.state = typeof data.state === "string" ? data.state : "off";
            gamesState.ra.message = typeof data.message === "string" ? data.message : "";
            if (gamesState.ra.state === "loading") {
                gamesState.ra.summary = "";
                gamesState.ra.recent = "";
            }
            renderAchievements();
            break;
        case "almanacSaved":
            setAlmanacStatus(typeof data.message === "string" ? data.message : "Saved.");
            $("calCountdownDialog").hidden = true;
            break;
        case "backups":
            backupsState = data;
            renderBackups();
            renderTopStatus();
            break;
        case "storage":
            storageState = data;
            renderStorage();
            break;
        // 2.18.0: Preferences › iPhone Sync (phonesyncview.js).
        case "phoneSync":
            receivePhoneSync(data);
            break;
        case "phoneSyncAnswer":
            receivePhoneSyncAnswer(data);
            break;
        case "gameNotesWindow":
            setNotesWindowOpen(data.open);
            break;
        case "consoles":
        case "payloadBytes":
        case "payloadPushed":
        case "albumImported":
            handleConsolesMessage(data);
            break;
        case "gameNotesWindowEdit":
            notesWindowEdit(data.key, data.text);
            break;
        case "gameNotesWindowStamp":
            notesWindowStamp(data.key);
            break;
        case "gameNotesWindowOpen":
            notesWindowOpenNote(data.key);
            break;
        case "storageSaved":
            if (data.ok === true) setPageSaveStatus("settingsStatus", savedAtNow());
            else {
                setPageSaveStatus("settingsStatus", "Not saved");
                showToast(typeof data.message === "string" ? data.message : "The limit couldn't be saved.");
            }
            break;
        case "storageCleared":
            if (data.ok !== true) showToast("Some files couldn't be removed. Maestro's log says how many.");
            break;
        case "backupsSaved":
            if (data.ok === true) setPageSaveStatus("settingsStatus", savedAtNow());
            else {
                setPageSaveStatus("settingsStatus", "Not saved");
                showToast(typeof data.message === "string" ? data.message : "That backup setting wasn't saved.");
            }
            break;
        case "settingsSaved":
            if (pendingKeySelection) keymapSelected = pendingKeySelection;
            pendingKeySelection = null;
            if (pendingHotkeys) updateShortcutReference(pendingHotkeys);
            pendingHotkeys = null;
            savedDriveLetters = $("driveLetters").value;
            globalThis.drivesSaved?.();
            setCommandsNotice(data.message || "Saved.");
            // Saved as it changed: a quiet word where it changed, not a toast each time.
            if (quietSettingsSave === "preferences") setPageSaveStatus("settingsStatus", savedAtNow());
            else if (quietSettingsSave === "sounds") showToast("Maestro sounds saved.");
            else showToast(data.message || "Preferences saved.");
            quietSettingsSave = "";
            break;
        case "error":
            if (data.scope === "notes") {
                pendingSaveData.shift();
                setSaveStatus("Save failed", "error");
            }
            if (data.scope === "games") {
                setPageSaveStatus("gamesStatus", typeof data.message === "string" ? data.message : "Setup could not be saved.");
            }
            if (data.scope === "almanac") {
                setAlmanacStatus(typeof data.message === "string" ? data.message : "The almanac could not be saved.");
            }
            if (data.scope === "charts") globalThis.chartsFailed?.();
            if (data.scope === "counterpoint") globalThis.exercisesFailed?.();
            if (data.scope === "rhythm") globalThis.rhythmsFailed?.();
            if (data.scope === "routines") routinesFailed(data.message);
            if (data.scope === "printerCare") printerCareFailed(data.message);
            if (data.scope === "settings") {
                globalThis.drivesSaveFailed?.(data.message);
                quietSettingsSave = "";
            }
            if (data.scope === "commands" || data.scope === "settings") {
                pendingHotkeys = null;
                pendingKeySelection = null;
                if ($("commands").classList.contains("active")) setCommandsNotice(typeof data.message === "string" ? data.message : "That couldn't be saved.");
            }
            if (data.scope === "commands") {
                $("commandsStatus").textContent = typeof data.message === "string" ? data.message : "Custom commands could not be saved.";
            } else if ($("settings")?.classList.contains("active")) {
                setPageSaveStatus("settingsStatus", typeof data.message === "string" ? data.message : "Preferences could not be saved.");
            }
            showToast(typeof data.message === "string" ? data.message : "An error occurred.");
            break;
    }
}

// AHK answers Ready at once, which can be before the page's later scripts have
// run, and handling a reply then calls functions that don't exist yet. Replies
// wait, in order, until every script has run.
let earlyMessages = [];
window.chrome?.webview?.addEventListener("message", event => {
    if (earlyMessages) earlyMessages.push(event);
    else handleWebMessage(event);
});
document.addEventListener("DOMContentLoaded", () => {
    const waiting = earlyMessages;
    earlyMessages = null;
    waiting.forEach(handleWebMessage);
}, { once: true });

function loadSettings(data) {
    $("searchTemplate").value = typeof data.searchTemplate === "string" ? data.searchTemplate : "";
    $("claudeShortcut").value = typeof data.claudeShortcut === "string" ? data.claudeShortcut : "";
    $("powerDelay").value = [0, 5, 30].includes(data.powerDelay) ? String(data.powerDelay) : "5";
    $("ascsSounds").value = ["off", "start", "show"].includes(data.ascsSounds) ? data.ascsSounds : "show";
    $("driveLetters").value = Array.isArray(data.drives) ? data.drives.join(", ") : "";
    savedDriveLetters = $("driveLetters").value;
    $("snapGap").value = String(data.snapGap ?? 0);
    $("snapGapValue").value = `${$("snapGap").value} px`;
    $("snapGapValue").textContent = `${$("snapGap").value} px`;
    $("preserveWindowSize").checked = data.preserveSize === true;
    const hotkeys = data.hotkeys && typeof data.hotkeys === "object" ? data.hotkeys : {};
    updateShortcutReference(hotkeys);
    settingsLoaded = true;
    SETTINGS_CONTROLS.forEach(id => { $(id).disabled = false; });
}

function updateShortcutReference(hotkeys) {
    currentHotkeys = { ...currentHotkeys, ...hotkeys };
    Object.keys(currentHotkeys).forEach(key => {
        if (typeof currentHotkeys[key] !== "string") delete currentHotkeys[key];
        else currentHotkeys[key] = currentHotkeys[key].toLowerCase();
    });
    renderKeymap();
}

// A number counts to its new value (2.2.0); before motion.js has loaded, a
// reply that arrives early is just written.
function countTo(node, value, format) {
    if (globalThis.MaestroMotion) MaestroMotion.count(node, value, format);
    else node.textContent = format(value);
}

function formatMetric(value) {
    const number = Number(value);
    return Number.isFinite(number) ? `${Math.round(number)}%` : "--%";
}

function setProgressBar(bar, value) {
    const number = Number(value);
    const amount = Number.isFinite(number) ? Math.max(0, Math.min(100, number)) : 0;
    bar.style.width = `${amount}%`;
    // Gold marks resources at 90% or more.
    bar.classList.toggle("is-high", amount >= 90);
    const progress = bar.parentElement;
    if (progress?.getAttribute("role") === "progressbar") {
        progress.setAttribute("aria-valuenow", String(Math.round(amount)));
    }
}

function formatCapacity(used, total) {
    const usedValue = Number(used);
    const totalValue = Number(total);
    if (!Number.isFinite(usedValue) || !Number.isFinite(totalValue)) {
        return "Capacity unavailable";
    }
    return `${usedValue.toFixed(1)} / ${totalValue.toFixed(1)} GB`;
}

function updateMetrics(data) {
    setHomeValue($("cpu"), data.cpu);
    setHomeValue($("ram"), data.ram);
    setHomeValue($("homeCpu"), data.cpu);
    setHomeValue($("homeRam"), data.ram);
    setProgressBar($("homeCpuBar"), data.cpu);
    setProgressBar($("homeRamBar"), data.ram);
    $("ramDetail").textContent = homeCapacity(data.ramUsed, data.ramTotal);
    $("homeRamDetail").textContent = homeCapacity(data.ramUsed, data.ramTotal);
    renderDrives(data.drives);
    updateHardware(data.hardware);
    updateSystemStatus(data);
    renderHistory(data.history, data);
}

send("Ready");

// ------------------------------------------------------------ activity feed

const activityLabels = {
    launch: "Opened", workspace: "Arrangement", note: "Notes", snippet: "Pasted",
    file: "Explorer", command: "Custom", search: "Search", error: "Problem", system: "Maestro"
};

function relativeTime(iso) {
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return "";
    const seconds = Math.round((Date.now() - date.getTime()) / 1000);
    if (seconds < 45) return "just now";
    if (seconds < 3600) return `${Math.round(seconds / 60)}m ago`;
    if (seconds < 86400) return `${Math.round(seconds / 3600)}h ago`;
    if (seconds < 172800) return "yesterday";
    return date.toLocaleDateString([], { month: "short", day: "numeric" });
}

// ------------------------------------------------------------ appearance

const TEXT_SIZE_KEY = "maestro.textSize";
const LOGO_SWING_KEY = "maestro.logoSwing";
function readAppearance(key) {
    try { return localStorage.getItem(key); } catch { return null; }
}
function keepAppearance(key, value) {
    try { localStorage.setItem(key, value); } catch { /* not kept */ }
}

function applyTextSize(size) {
    document.documentElement.style.setProperty("--text-scale", String(MaestroAppearance.textSize(size) / 100));
}

// The page loads while the window is hidden, so the arm swings when it opens,
// from its rest.
let markHasSwung = false;
let windowIsHidden = true;
let windowIsMinimized = false;

// Whether the page can be seen (2.14.1). WebView2 reports document.hidden only
// while the window is minimized (WebViewToo marks the WebView not visible then),
// not when Maestro hides its window, so everything that waits while unseen asks here.
const pageSeen = () => !document.hidden && !windowIsHidden && !windowIsMinimized;

// A poll skipped while the page can't be seen runs once it's seen again, so a
// page shown again isn't one poll out of date. Each checks that its page is
// still open. A poll that starts afresh (pollStarted) needs no catch-up.
const missedPolls = new Map();
let missedPollsRun = 0;
function pollIfSeen(key, poll) {
    if (pageSeen()) poll();
    else missedPolls.set(key, poll);
}
const pollStarted = key => missedPolls.delete(key);

// When the window is shown, hidden, minimized or restored, or the page's
// visibility changes.
function pageSeenChanged() {
    globalThis.syncSystemView?.();
    globalThis.syncMetronomeView?.();
    globalThis.syncPhoneSyncView?.();
    globalThis.syncCalendarWatch?.();
    globalThis.renderHomeTimer?.();
    tickNowPlaying();
    if (!pageSeen()) return;
    globalThis.freshenHomeToday?.();
    // A moment later, so the navigate or resume that follows a show, which
    // starts the open page's polls afresh, comes first.
    clearTimeout(missedPollsRun);
    missedPollsRun = setTimeout(() => {
        if (!pageSeen()) return;
        const missed = [...missedPolls.values()];
        missedPolls.clear();
        missed.forEach(poll => poll());
    }, 250);
}

const markArm = () => document.querySelector(".brand-mark .mark-arm");
const markMotionOff = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const markSwingDue = () => !markMotionOff()
    && MaestroAppearance.shouldSwing(MaestroAppearance.swingMode(readAppearance(LOGO_SWING_KEY)), markHasSwung);

// While hidden: a swing cut short goes back to rest, out of sight.
function prepareMark() {
    markArm()?.classList.remove("is-swinging", "is-previewing");
}

// Starts on the next frame, so it doesn't run before the opened window can draw.
function swingMark() {
    if (!markSwingDue()) return;
    markHasSwung = true;
    let started = false;
    const start = () => {
        if (started) return;
        started = true;
        const arm = markArm();
        if (!arm || windowIsHidden) return;
        arm.classList.remove("is-previewing");
        arm.classList.add("is-swinging");
    };
    requestAnimationFrame(() => requestAnimationFrame(start));
    setTimeout(start, 120);     // no frames come while nothing is drawing
}

// What a show sets moving (2.2.0): MAESTRO's sheen, and the logo's swing unless the
// start screen swung it.
let startScreenWait = null;
function openingMotion(swing = true) {
    clearTimeout(startScreenWait);
    startScreenWait = null;
    globalThis.MaestroMotion?.shown();
    if (swing) swingMark();
}

// The start screen is AutoHotkey's window, so it's told whether to play it:
// not when the logo never swings, or with Windows' reduced motion (2.2.0).
const startScreenWanted = () => !markMotionOff() && MaestroAppearance.swingMode(readAppearance(LOGO_SWING_KEY)) !== "never";
function tellStartScreen() {
    send("SetStartScreen", startScreenWanted() ? "on" : "off");
}

function previewMarkSwing() {
    const arm = markArm();
    if (!arm || markMotionOff()) return;
    arm.classList.remove("is-swinging", "is-previewing");
    void arm.getBoundingClientRect();       // lets the animation start over
    arm.classList.add("is-previewing");
}

markArm()?.addEventListener("animationend", event => {
    event.currentTarget.classList.remove("is-swinging", "is-previewing");
});
prepareMark();

$("textSize").value = String(MaestroAppearance.textSize(readAppearance(TEXT_SIZE_KEY)));
applyTextSize($("textSize").value);
$("textSize").addEventListener("change", () => {
    keepAppearance(TEXT_SIZE_KEY, $("textSize").value);
    applyTextSize($("textSize").value);
});

$("logoSwing").value = MaestroAppearance.swingMode(readAppearance(LOGO_SWING_KEY));
$("logoSwing").addEventListener("change", () => {
    keepAppearance(LOGO_SWING_KEY, $("logoSwing").value);
    if ($("logoSwing").value !== "never") previewMarkSwing();      // so you can see what you chose
    tellStartScreen();
});
matchMedia("(prefers-reduced-motion: reduce)").addEventListener("change", tellStartScreen);
tellStartScreen();

setInterval(() => {
    if (document.visibilityState === "visible") {
        document.querySelectorAll("#activityList time").forEach(time => {
            time.textContent = relativeTime(time.dateTime);
        });
    }
}, 60000);

// ------------------------------------------------------------ title bar

$("titlebarCommand").addEventListener("click", () => openLauncher("all"));

// Clock and date in the title bar.
function updateClock() {
    const now = new Date();
    $("topClock").textContent = now.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
    $("topDate").textContent = now.toLocaleDateString([], { weekday: "short", month: "short", day: "numeric" });
    $("topClock").dateTime = now.toISOString();
}
setInterval(updateClock, 15000);

// What needs attention (2.0.0): nothing shows while all is well. Anything that
// needs you becomes a button with a list, and each item offers the next step.
// MaestroAttention decides what's listed; this draws it, as text.
let attentionStreaks = {};
let attentionSignature = "[]";
let resourceAttention = [];
const dismissedAttention = new Set();
let unseenPageErrors = 0;
let lastPageError = "";
let isTestBuild = false;

function updateSystemStatus(data) {
    const reading = MaestroAttention.fromMetrics(data, attentionStreaks, formatCapacity);
    attentionStreaks = reading.streaks;
    // Readings can come every second: an open list is only redrawn if it changed.
    const signature = JSON.stringify(reading.items);
    if (signature === attentionSignature) return;
    attentionSignature = signature;
    resourceAttention = reading.items;
    renderTopStatus();
}

function attentionItems() {
    const page = unseenPageErrors ? [MaestroAttention.pageError(unseenPageErrors, lastPageError)] : [];
    return [...page, ...MaestroBackups.attention(backupsState), ...(globalThis.phoneSyncAttention?.() ?? []), ...resourceAttention];
}

function renderTopStatus() {
    const all = attentionItems();
    MaestroAttention.forgetCleared(dismissedAttention, all);
    const shown = MaestroAttention.visible(all, dismissedAttention);
    const button = $("attentionButton");
    button.hidden = !shown.length;
    button.dataset.tone = MaestroAttention.tone(shown);
    // The words apart from the number: a narrow window with the metronome's chip has room for the number alone.
    const [count, ...words] = MaestroAttention.label(shown.length).split(" ");
    $("attentionLabel").replaceChildren(count, element("span", "attention-words", ` ${words.join(" ")}`));
    $("testBuildChip").hidden = !isTestBuild;
    if (!shown.length) toggleAttention(false);
    $("attentionList").replaceChildren(...shown.map(attentionRow));
}

const ATTENTION_ACTIONS = {
    system: {
        label: "Open System",
        run: () => {
            navigate("dashboard");
            systemSections.show("live");
        }
    },
    backups: {
        label: "Open Preferences",
        run: () => navigate("settings")
    },
    phone: {
        label: "Open Preferences",
        run: () => {
            navigate("settings");
            $("prefPhone").scrollIntoView({ block: "nearest" });
        }
    },
    phoneRefused: {
        label: "View changes",
        run: () => togglePhoneRefused(true)
    },
    log: {
        label: "View log",
        run: () => {
            unseenPageErrors = 0;
            renderTopStatus();
            showLogs();
        }
    }
};

function attentionRow(item) {
    const row = element("div", `attention-row is-${item.tone === "burgundy" ? "burgundy" : "gold"}`);
    const icon = $("attentionButton").querySelector("svg").cloneNode(true);
    const text = element("div", "attention-text");
    text.append(element("strong", "", item.title));
    if (item.detail) text.append(element("small", "", item.detail));
    row.append(icon, text);
    const action = ATTENTION_ACTIONS[item.action];
    if (action) {
        const go = element("button", "secondary", action.label);
        go.type = "button";
        go.addEventListener("click", () => {
            toggleAttention(false);
            action.run();
        });
        row.append(go);
    }
    return row;
}

function toggleAttention(show = $("attentionPanel").hidden) {
    const panel = $("attentionPanel");
    const button = $("attentionButton");
    if (!show) {
        panel.hidden = true;
        button.setAttribute("aria-expanded", "false");
        return;
    }
    // Under its button, to the right, over the page rather than the sidebar.
    const box = button.getBoundingClientRect();
    panel.hidden = false;
    panel.style.top = `${Math.round(box.bottom + 10)}px`;
    panel.style.left = `${Math.max(16, Math.round(Math.min(box.left, innerWidth - 16 - panel.offsetWidth)))}px`;
    button.setAttribute("aria-expanded", "true");
    requestAnimationFrame(() => panel.focus());
}

$("attentionButton").addEventListener("click", () => toggleAttention());
$("attentionDismissAll").addEventListener("click", () => {
    attentionItems().forEach(item => dismissedAttention.add(item.key));
    if (unseenPageErrors) {
        unseenPageErrors = 0;
    }
    renderTopStatus();
    $("attentionButton").focus();
});
$("attentionPanel").addEventListener("keydown", event => {
    if (event.key !== "Escape") return;
    event.preventDefault();
    event.stopPropagation();
    toggleAttention(false);
    $("attentionButton").focus();
});
closeOnOutside({ open: () => !$("attentionPanel").hidden, inside: target => target.closest("#attentionPanel, #attentionButton"), close: () => toggleAttention(false) });

let settingsLoaded = false;

let savedDriveLetters = "";

// Title bar: frosted band once the page scrolls, and room on the right for
// the caption buttons, which are pinned to the window corner.
const topbar = document.querySelector(".topbar");
function updateTopbar() {
    topbar.classList.toggle("is-scrolled", window.scrollY > 2);
    const gutter = parseFloat(getComputedStyle(document.querySelector(".main")).paddingRight) || 0;
    const captionWidth = document.querySelector(".window-controls").offsetWidth || 144;
    topbar.style.setProperty("--caption-reserve", `${Math.max(12, captionWidth + 18 - gutter)}px`);
}
window.addEventListener("scroll", updateTopbar, { passive: true });
window.addEventListener("resize", updateTopbar);
updateTopbar();

// ------------------------------------------------------------ collapsible sidebar (1.7.0)

const SIDEBAR_KEY = "ascs.sidebar.collapsed";

function applySidebar(collapsed) {
    document.body.classList.toggle("sidebar-collapsed", collapsed);
    const label = collapsed ? "Expand sidebar" : "Collapse sidebar";
    $("sidebarToggle").setAttribute("aria-pressed", String(collapsed));
    $("sidebarToggle").setAttribute("aria-label", label);
    $("sidebarToggle").title = label;
    updateTopbar();
}

function toggleSidebar() {
    const collapsed = !document.body.classList.contains("sidebar-collapsed");
    try {
        localStorage.setItem(SIDEBAR_KEY, collapsed ? "1" : "0");
    } catch {
        // Remembering the choice is a convenience only.
    }
    applySidebar(collapsed);
}

$("sidebarToggle").addEventListener("click", toggleSidebar);

document.addEventListener("wheel", event => {
    const group = event.target instanceof Element ? event.target.closest(CHOICE_GROUPS) : null;
    if (!group) return;
    const travel = sidewaysTravel(event);
    if (!travel) return;
    const buttons = choiceButtons(group);
    if (buttons.filter(isChosen).length !== 1) return;
    event.preventDefault();
    if (!choiceWheels.has(group)) choiceWheels.set(group, { travel: 0, lastStep: 0 });
    const direction = wheelStep(choiceWheels.get(group), travel);
    if (direction) stepChoice(buttons, direction);
}, { capture: true, passive: false });

// These toggles step through CHOICE_GROUPS; dragging moves them when they overflow.
enableDragScroll(document.querySelector("#logs .logs-sources"));
enableDragScroll(document.querySelector("#logs .logs-levels"));
enableDragScroll($("gamesTabs"));
enableDragScroll(document.querySelector(".games-toolbar .logs-sources"));
enableDragScroll(document.querySelector(".games-toolbar .logs-levels"));
// Sideways over the almanac strip steps through its items (1.9.2).
enableWheelStep($("homeAlmanac"), direction => {
    stepAlmanac(direction);
    restartAlmanacTimer();
});
// Sideways over the Calendar steps through days, weeks or months (1.9.2).
enableWheelStep($("calendar"), direction => $(direction > 0 ? "calNext" : "calPrev").click());

// ------------------------------------------------------------ start-up rendering
// Runs last, after every declaration above, so nothing is used before it is
// initialized.

try {
    applySidebar(localStorage.getItem(SIDEBAR_KEY) === "1");
} catch {
    applySidebar(false);
}
renderQuickActions();
renderKeymap();
updateClock();
send("GetAlmanac");
send("GetRecycleBin");
send("GetAudioDevices");

// ---- help and shortcuts inside ASCS (1.8.0)
// The shortcuts work only while Maestro has focus. Ctrl + 1, 2... follow the
// sidebar's order, so new pages take the next number; 0 is free for one.
// Ctrl + - is Preferences and Ctrl + = is Power, the last keys on the number row
// for the last items in the sidebar. F1 (or the ? button in the title bar)
// toggles the help.
const HELP_INSIDE = [
    [["Ctrl", "1–9"], "Go to a page"],
    [["Ctrl", "-"], "Preferences"],
    [["Ctrl", "="], "Power"],
    [["/"], "Search or run a command"],
    [["Arrow keys"], "Move between controls"],
    [["F6"], "Next area: sidebar, title bar, page"],
    [["Alt", "←"], "Previous page (or mouse back)"],
    [["Alt", "→"], "Next page (or mouse forward)"],
    [["Ctrl", "N"], "New note"],
    [["Ctrl", "M"], "Quick Notes: Markdown viewer or text editor"],
    [["Ctrl", "E"], "New calendar event"],
    [["Ctrl", "F"], "Search this page"],
    [["Ctrl", "Shift", "M"], "Start or stop the metronome, from any page"],
    [["Space"], "Start or stop the metronome, on the Conservatory (on its Quiz, hear the question again)"],
    [["H"], "On the Quiz: hear the question again"],
    [["N"], "On the Quiz: the next question"],
    [["Enter"], "On the Quiz: Check, then the next question"],
    [["Ctrl", "Enter"], "On the Quiz: Check"],
    [["1–7"], "On the Quiz, Progressions by ear: name a chord by its degree"],
    [["Enter"], "In Quick Notes' filter: the next match in the open note (Shift + Enter, the one before)"],
    [["F1"], "Open or close this help"],
    [["Esc"], "Close a dialog or the palette"]
];
const VIEW_SEARCH = { notes: "notesFilter", games: "gameSearch", sounds: "soundSearch", commands: "commandSearch", dashboard: "logSearch" };

// Whether Space, pressed with this element focused, is free for the metronome.
function spaceStartsMetronome(focused) {
    if (!focused || focused === document.body) return true;
    if (focused.closest("input, textarea, select, [contenteditable=''], [contenteditable='true'], [role='listbox'], [role='menu']")) return false;
    return !focused.matches(":focus-visible");
}

function sidebarViews() {
    return [...document.querySelectorAll(".primary-nav .nav[data-view]")].map(button => button.dataset.view).filter(view => validViews.has(view));
}

function helpAnywhere() {
    const letter = (action, fallback) => (currentHotkeys[action] || fallback).toUpperCase();
    return [
        [["Super"], "Show or hide Maestro"],
        [["Super", "Space"], "Command palette"],
        [["Super", letter("notes", "q")], "Quick Notes"],
        [["Super", "Shift", "C"], "Capture the selection as a note"],
        [["Super", "Shift", "P"], "Paste a note"],
        [["Super", letter("claude", "c")], "Ask Claude"]
    ];
}

function keyRow([keys, action]) {
    const term = element("dt");
    keys.forEach((key, index) => {
        if (index) term.append(element("span", "help-plus", "+"));
        term.append(element("kbd", "", key));
    });
    return [term, element("dd", "", action)];
}

function toggleHelp(show = $("helpDialog").hidden) {
    const dialog = $("helpDialog");
    if (!show) {
        dialog.hidden = true;
        if (helpPreviousFocus instanceof HTMLElement && helpPreviousFocus.isConnected) helpPreviousFocus.focus();
        return;
    }
    helpPreviousFocus = document.activeElement;
    $("helpMeta").textContent = `${$("sidebarVersion")?.textContent || "Maestro"} · F1 opens and closes this`;
    $("helpInside").replaceChildren(...HELP_INSIDE.flatMap(keyRow));
    $("helpAnywhere").replaceChildren(...helpAnywhere().flatMap(keyRow));
    const current = document.querySelector(".view.active")?.id;
    $("helpPages").replaceChildren(...[...sidebarViews().slice(0, 10), "settings"].map((view, index) => {
        const page = element("button", `help-page${view === current ? " is-current" : ""}`);
        page.type = "button";
        page.append(element("kbd", "", view === "settings" ? "-" : String((index + 1) % 10)),
            element("span", "", document.querySelector(`.nav[data-view="${view}"]`)?.title || view));
        if (view === current) page.setAttribute("aria-current", "page");
        page.addEventListener("click", () => { toggleHelp(false); navigate(view); });
        return page;
    }));
    dialog.hidden = false;
    requestAnimationFrame(() => $("helpClose").focus());
}
let helpPreviousFocus = null;
$("helpClose").addEventListener("click", () => toggleHelp(false));
$("helpAllShortcuts").addEventListener("click", () => { toggleHelp(false); navigate("commands"); });
$("helpDialog").addEventListener("click", event => { if (event.target === $("helpDialog")) toggleHelp(false); });
$("titlebarHelp").addEventListener("click", () => toggleHelp());

document.addEventListener("keydown", event => {
    const plainF1 = event.key === "F1" && !event.ctrlKey && !event.altKey && !event.shiftKey && !event.metaKey;
    if (!$("helpDialog").hidden) {
        if (event.key === "Escape" || plainF1) {
            event.preventDefault();
            toggleHelp(false);
        } else if (event.key === "Tab") {
            // Keep focus inside the help.
            const focusable = [...$("helpDialog").querySelectorAll("button")];
            const index = focusable.indexOf(document.activeElement);
            event.preventDefault();
            focusable[(index + (event.shiftKey ? -1 : 1) + focusable.length) % focusable.length].focus();
        }
        return;
    }
    if (plainF1) {                          // works even while typing
        event.preventDefault();
        if ($("launcher").hidden && ![...document.querySelectorAll(".confirm-backdrop")].some(dialog => !dialog.hidden)) toggleHelp(true);
        return;
    }
    // The palette and any dialog (confirm, event, calendar) handle their own keys.
    if (!$("launcher").hidden || [...document.querySelectorAll(".confirm-backdrop")].some(dialog => !dialog.hidden)) return;
    const ctrlOnly = event.ctrlKey && !event.altKey && !event.metaKey && !event.shiftKey;
    // The metronome keeps playing on every page, so it stops from every page (2.3.0).
    if (event.ctrlKey && event.shiftKey && !event.altKey && !event.metaKey && event.key.toLowerCase() === "m") {
        event.preventDefault();
        toggleMetronome();
        return;
    }
    // On the Conservatory, Space starts and stops it too (2.4.0), except where
    // Space already means something: typing, a list or menu, or a control
    // reached with the keyboard, which Space presses. A control just clicked
    // with the mouse keeps the focus without its ring, and doesn't count.
    if (event.key === " " && !event.ctrlKey && !event.altKey && !event.metaKey && !event.shiftKey && $("conservatory").classList.contains("active") && spaceStartsMetronome(document.activeElement)) {
        event.preventDefault();
        if (!event.repeat) toggleMetronome();
        return;
    }

    if (ctrlOnly && /^[0-9]$/.test(event.key)) {
        // In the sidebar's order; a number with no page does nothing.
        const view = sidebarViews()[event.key === "0" ? 9 : Number(event.key) - 1];
        if (!view) return;
        event.preventDefault();
        navigate(view);
        return;
    }
    if (ctrlOnly && event.key === "-") {
        event.preventDefault();
        navigate("settings");
        return;
    }
    if (ctrlOnly && event.key === "=") {
        // Only opens the tray: its actions still need the hold.
        event.preventDefault();
        togglePowerTray();
        if ($("powerTray").hidden) $("powerTrayButton").focus();
        return;
    }
    if (ctrlOnly && event.key.toLowerCase() === "n") {
        event.preventDefault();
        if (!$("notes").classList.contains("active")) navigate("notes");
        if (notesLoaded) $("newNoteButton").click();
        else newNoteWhenLoaded = true;      // navigate() has asked for them
        return;
    }
    if (ctrlOnly && event.key.toLowerCase() === "e") {
        event.preventDefault();
        newEventFromShortcut();
        return;
    }
    // Quick Notes only, and from inside the text too: the viewer or the editor.
    if (ctrlOnly && event.key.toLowerCase() === "m" && $("notes").classList.contains("active") && !$("noteModes").hidden) {
        event.preventDefault();
        setNoteMode(noteMode === "read" ? "edit" : "read");
        return;
    }
    if (ctrlOnly && event.key.toLowerCase() === "f") {
        event.preventDefault();
        const view = document.querySelector(".view.active")?.id;
        const search = VIEW_SEARCH[view] ? $(VIEW_SEARCH[view]) : null;
        if (search) {           // only ever "search this page"; Super + Space is the palette
            // The box may be on a section that isn't showing.
            if (view === "games") gamesSections.show("library");
            if (view === "commands") commandsSections.show("keymap");
            if (view === "dashboard") systemSections.show("activity");
            search.focus();
            search.select();
        }
    }
});

// ------------------------------------------------------------ pointer and keyboard travel

// A dialog or the palette has its own keys, and the page behind it stays put.
function coveringDialog() {
    if (!$("launcher").hidden) return $("launcher");
    return [...document.querySelectorAll(".confirm-backdrop")].find(dialog => !dialog.hidden) ?? null;
}

function moveThroughPages(direction) {
    if (coveringDialog()) return;
    const view = direction === "back" ? viewHistory.back() : viewHistory.forward();
    if (view) navigate(view, true);
}

// Mouse side buttons report as buttons 3 and 4. Only while the pointer is over
// the page: nothing here hooks the mouse system-wide.
const SIDE_BUTTONS = { 3: "back", 4: "forward" };
document.addEventListener("mousedown", event => {
    if (SIDE_BUTTONS[event.button]) event.preventDefault();
}, true);
document.addEventListener("mouseup", event => {
    const direction = SIDE_BUTTONS[event.button];
    if (!direction) return;
    event.preventDefault();
    moveThroughPages(direction);
}, true);

// F6 and Shift + F6 move between the page's areas.
function moveToArea(step) {
    const areas = [".sidebar", ".topbar", ".view.active"].map(selector => document.querySelector(selector)).filter(Boolean);
    const at = areas.findIndex(area => area.contains(document.activeElement));
    const area = areas[(at + step + areas.length) % areas.length];
    const target = area.querySelector(".nav.active") ?? arrowCandidates([area], null)[0]?.node;
    target?.focus();
    target?.scrollIntoView({ block: "nearest", inline: "nearest" });
}

document.addEventListener("keydown", event => {
    if (event.defaultPrevented) return;
    const plain = !event.ctrlKey && !event.altKey && !event.metaKey;
    // Some mouse software sends the browser keys instead of the buttons.
    if (event.key === "BrowserBack" || event.key === "BrowserForward") {
        event.preventDefault();
        moveThroughPages(event.key === "BrowserBack" ? "back" : "forward");
    } else if (event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey && (event.key === "ArrowLeft" || event.key === "ArrowRight")) {
        event.preventDefault();
        moveThroughPages(event.key === "ArrowLeft" ? "back" : "forward");
    } else if (event.key === "F6" && plain && !coveringDialog() && $("powerTray").hidden) {
        event.preventDefault();
        moveToArea(event.shiftKey ? -1 : 1);
    } else if (event.key === "/" && plain && !event.shiftKey && !coveringDialog() && $("powerTray").hidden && !document.activeElement?.matches(KEEPS_ARROWS)) {
        event.preventDefault();
        $("titlebarCommand").click();
    }
});

const ARROW_TARGETS = "a[href], button, input, select, textarea, [role='button'], [tabindex='0']";
const KEEPS_ARROWS = "textarea, select, [contenteditable='true'], [role='slider'], [role='listbox'], input:not([type='button'], [type='checkbox'], [type='submit'])";

function arrowCandidates(scopes, from) {
    return scopes.flatMap(scope => [...scope.querySelectorAll(ARROW_TARGETS)]).filter(node => {
        if (node === from || node.disabled || node.closest("[hidden], [aria-hidden='true']")) return false;
        if (node.matches("[role='tab'][tabindex='-1']")) return false;      // a tab row is one stop; its own keys move along it
        if (node.id === "sidebarToggle") return false;      // on the sidebar's edge, and in the way: Tab reaches it
        if (node.matches("[data-pointer-only]")) return false;      // a grip's keys do its job
        const box = node.getBoundingClientRect();
        return box.width > 0 && box.height > 0 && getComputedStyle(node).visibility !== "hidden";
    }).map(node => ({ node, rect: node.getBoundingClientRect() }));
}

// Runs after each control's own keys: one that uses the arrows has already
// claimed them. With nowhere to go, the arrow scrolls the page as usual.
document.addEventListener("keydown", event => {
    if (!event.key.startsWith("Arrow") || event.defaultPrevented) return;
    if (event.ctrlKey || event.altKey || event.metaKey || event.shiftKey) return;
    const from = document.activeElement;
    if (!from || from === document.body || from.matches(KEEPS_ARROWS)) return;
    if (!$("launcher").hidden) return;
    const panel = !$("powerTray").hidden ? $("powerTray") : !$("attentionPanel").hidden ? $("attentionPanel") : coveringDialog();
    const scopes = panel ? [panel] : [document.querySelector(".sidebar"), document.querySelector(".topbar"), document.querySelector(".view.active")].filter(Boolean);
    const next = MaestroKeyNav.pick(from.getBoundingClientRect(), arrowCandidates(scopes, from), event.key);
    if (!next) return;
    event.preventDefault();
    next.focus();
    next.scrollIntoView({ block: "nearest", inline: "nearest" });
});

// Each sidebar item shows its Ctrl number, worked out from the sidebar's
// order so it stays right when views are added.
function numberSidebar() {
    const addKey = (button, digit) => {
        button.querySelector(".nav-key")?.remove();
        const key = element("kbd", "nav-key", digit);
        key.setAttribute("aria-hidden", "true");
        key.title = `Ctrl + ${digit}`;
        button.append(key);
        button.setAttribute("aria-keyshortcuts", `Control+${digit}`);
    };
    document.querySelectorAll(".primary-nav .nav[data-view]").forEach((button, index) => {
        if (index < 10) addKey(button, String((index + 1) % 10));       // the tenth is Ctrl + 0
    });
    addKey(document.querySelector('.nav[data-view="settings"]'), "-");
    addKey($("powerTrayButton"), "=");
}
numberSidebar();
