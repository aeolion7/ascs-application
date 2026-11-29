"use strict";
// The power tray (2.14.3, from app.js): held power actions and their banner,
// the Recycle Bin, volume and audio devices, and the tray's keys. Its media
// keys and Apps are in mixerview.js.

// ------------------------------------------------------------ power and system (1.7.0)
// Guarded buttons need a 1.5-second press-and-hold (pointer, Space or
// Enter); letting go early cancels. A completed hold asks ASCS to arm the
// action, ASCS returns a single-use ticket (and any warnings, such as a game
// running), and only then is the action sent, with that ticket. Restart and
// shut down run on Windows' own 30-second timer; every countdown can be
// canceled from the banner on any tab.

const POWER_HOLD_MS = 1500;
const POWER_LABELS = {
    restart: "Restart", shutdown: "Shut down", signout: "Sign out", sleep: "Sleep", recycle: "Empty the Recycle Bin"
};
const POWER_PROGRESS = {
    restart: "Restarting", shutdown: "Shutting down", signout: "Signing out", sleep: "Sleeping"
};
const powerState = { armed: "", confirm: null, pending: null, bannerTimer: null };

function startHold(button) {
    if (button.dataset.holding) return;
    button.dataset.holding = "1";
    const started = performance.now();
    const tick = now => {
        if (!button.dataset.holding) return;
        const progress = Math.min(1, (now - started) / POWER_HOLD_MS);
        button.style.setProperty("--hold", progress.toFixed(3));
        if (progress >= 1) {
            endHold(button);
            armPower(button.dataset.powerHold);
            return;
        }
        button.holdFrame = requestAnimationFrame(tick);
    };
    button.holdFrame = requestAnimationFrame(tick);
}

function endHold(button) {
    delete button.dataset.holding;
    if (button.holdFrame) cancelAnimationFrame(button.holdFrame);
    button.style.setProperty("--hold", "0");
}

function armPower(action) {
    if (!POWER_LABELS[action]) return;
    // A second hold after a warning confirms with the ticket already issued.
    const confirm = powerState.confirm;
    if (confirm && confirm.action === action && Date.now() - confirm.at < 9000) {
        powerState.confirm = null;
        $("powerConfirm").hidden = true;
        send("PowerRun", `${action}|${confirm.ticket}`);
        return;
    }
    powerState.confirm = null;
    $("powerConfirm").hidden = true;
    powerState.armed = action;
    send("PowerArm", action);
}

function handlePowerArmed(data) {
    if (typeof data.action !== "string" || data.action !== powerState.armed || typeof data.ticket !== "string") return;
    powerState.armed = "";
    const warnings = Array.isArray(data.warnings) ? data.warnings.filter(text => typeof text === "string").slice(0, 4) : [];
    if (!warnings.length) {
        send("PowerRun", `${data.action}|${data.ticket}`);
        return;
    }
    powerState.confirm = { action: data.action, ticket: data.ticket, at: Date.now() };
    const box = $("powerConfirm");
    // Each warning as its own sentence, then what to do.
    box.replaceChildren(
        element("strong", "", warnings.map(text => `${text[0].toUpperCase()}${text.slice(1)}.`).join(" ")),
        element("span", "", `Hold ${POWER_LABELS[data.action]} again within 9 seconds to continue anyway.`)
    );
    box.hidden = false;
    setTimeout(() => {
        if (powerState.confirm && Date.now() - powerState.confirm.at >= 9000) {
            powerState.confirm = null;
            box.hidden = true;
        }
    }, 9200);
}

function showPowerBanner(action, seconds) {
    powerState.pending = { action, deadline: Date.now() + seconds * 1000 };
    $("powerBanner").hidden = false;
    const update = () => {
        if (!powerState.pending) return;
        const left = Math.max(0, Math.ceil((powerState.pending.deadline - Date.now()) / 1000));
        $("powerBannerText").textContent = `${POWER_PROGRESS[action] || "Working"} ${left ? `in ${left} s` : "now"}`;
    };
    update();
    clearInterval(powerState.bannerTimer);
    powerState.bannerTimer = setInterval(update, 250);
}

// The countdown ended but apps still show unsaved work: ASCS holds until
// they're saved or closed, or "Restart anyway" is pressed.
const POWER_HELD_NOUN = { restart: "the restart", shutdown: "the shutdown", signout: "signing out" };

function showPowerHeld(action, apps) {
    if (!POWER_PROGRESS[action] || !POWER_HELD_NOUN[action]) return;
    const names = (Array.isArray(apps) ? apps : []).filter(name => typeof name === "string").slice(0, 6);
    powerState.pending = null;
    clearInterval(powerState.bannerTimer);
    $("powerBanner").hidden = false;
    $("powerBanner").classList.add("is-held");
    $("powerBannerText").replaceChildren(
        element("span", "power-held-title", `${POWER_LABELS[action]} on hold`),
        element("span", "power-held-text", `Unsaved work in ${listNames(names)}. Once it's saved or closed, ${POWER_HELD_NOUN[action]} continues on its own.`)
    );
    const anyway = $("powerAnyway");
    anyway.textContent = `${POWER_LABELS[action]} anyway`;
    anyway.hidden = false;
}

function listNames(names) {
    if (names.length < 2) return names[0] || "an open app";
    return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

function hidePowerBanner() {
    powerState.pending = null;
    clearInterval(powerState.bannerTimer);
    $("powerBanner").hidden = true;
    $("powerBanner").classList.remove("is-held");
    $("powerAnyway").hidden = true;
}

function formatBinSize(bytes) {
    const units = ["B", "KB", "MB", "GB", "TB"];
    let value = Math.max(0, Number(bytes) || 0);
    let unit = 0;
    while (value >= 1024 && unit < units.length - 1) {
        value /= 1024;
        unit++;
    }
    return `${unit ? value.toFixed(value < 10 ? 1 : 0) : value} ${units[unit]}`;
}

function renderRecycleBin(data) {
    const items = Number(data.items) || 0;
    $("recycleSize").textContent = items ? `${items.toLocaleString()} · ${formatBinSize(data.bytes)}` : "Empty";
    const button = document.querySelector('[data-power-hold="recycle"]');
    button.disabled = items === 0;
}

// The output's volume and mute in the power tray (2.11.0), read as the tray
// opens and after another output is chosen. The slider sets the volume as it
// moves, at most every 50 ms, and its last place as it's let go; as in Windows'
// own, moving it unmutes. A reading never moves the slider while it's in use.
const trayVolume = { sentAt: 0, timer: 0 };

function renderVolume(data) {
    const known = Number.isInteger(data.level) && data.level >= 0 && data.level <= 100;
    const muted = known && data.muted === true;
    const slider = $("trayVolume");
    const mute = $("trayMute");
    slider.disabled = !known;
    mute.disabled = !known;
    if (known && document.activeElement !== slider) slider.value = String(data.level);
    $("trayVolumeValue").textContent = known ? slider.value : "";
    slider.closest(".tray-volume").classList.toggle("is-muted", muted);
    mute.setAttribute("aria-pressed", String(muted));
    mute.title = muted ? "Unmute" : "Mute";
    mute.replaceChildren(MaestroIcons.create(muted ? "mute" : "speaker"));
}

function sendTrayVolume() {
    clearTimeout(trayVolume.timer);
    trayVolume.timer = 0;
    trayVolume.sentAt = performance.now();
    send("SetVolume", $("trayVolume").value);
}

// The output is chosen from the power tray and from Sounds, with one list.
const AUDIO_MENUS = [
    { button: "audioButton", menu: "audioMenu", current: "audioCurrent", empty: "Audio" },
    { button: "homeAudioButton", menu: "homeAudioMenu", current: "homeAudioCurrent", empty: "Audio output" },
    { button: "soundOutputButton", menu: "soundOutputMenu", current: "soundOutputCurrent", empty: "Audio output" }
];

function closeAudioMenu({ button, menu }) {
    $(menu).hidden = true;
    $(button).setAttribute("aria-expanded", "false");
}

function renderAudioDevices(data) {
    const items = Array.isArray(data.items) ? data.items.filter(item => item && typeof item.name === "string") : [];
    // "Monitor Speaker (LG ULTRAGEAR)"; the name is Windows' own, for switching.
    const labelOf = item => typeof item.label === "string" && item.label ? item.label : item.name;
    const current = items.find(item => item.current === true);
    AUDIO_MENUS.forEach(place => {
        $(place.current).textContent = current ? labelOf(current) : place.empty;
        $(place.button).title = current ? `Audio output: ${labelOf(current)}` : "Choose the audio output";
        const menu = $(place.menu);
        menu.replaceChildren(...items.map(item => {
            const option = element("button", `audio-option${item.current ? " is-current" : ""}`, labelOf(item));
            option.type = "button";
            option.setAttribute("role", "menuitemradio");
            option.setAttribute("aria-checked", String(item.current === true));
            option.addEventListener("click", () => {
                closeAudioMenu(place);
                if (!item.current) send("SelectAudioDevice", item.name);
            });
            return option;
        }));
        if (data.soundSwitch !== true) {
            menu.append(element("p", "settings-note", "SoundSwitch isn't running; Maestro switches outputs through it."));
        }
    });
}

document.querySelectorAll("[data-power-now]").forEach(button => {
    button.addEventListener("click", () => send("PowerNow", button.dataset.powerNow));
});
document.querySelectorAll("[data-power-hold]").forEach(button => {
    button.addEventListener("pointerdown", event => {
        if (event.button !== 0 || button.disabled) return;
        button.setPointerCapture?.(event.pointerId);
        startHold(button);
    });
    ["pointerup", "pointercancel", "lostpointercapture"].forEach(type =>
        button.addEventListener(type, () => endHold(button)));
    button.addEventListener("keydown", event => {
        if ((event.key === " " || event.key === "Enter") && !event.repeat) {
            event.preventDefault();
            startHold(button);
        }
    });
    button.addEventListener("keyup", event => {
        if (event.key === " " || event.key === "Enter") endHold(button);
    });
    button.addEventListener("blur", () => endHold(button));
    // A plain click does nothing but remind how these work, by its own group's hint.
    button.addEventListener("click", event => {
        event.preventDefault();
        if (!powerState.confirm) {
            const hint = button.closest(".system-group").querySelector(".tray-hold-hint");
            hint.classList.remove("is-flashing");
            void hint.offsetWidth;
            hint.classList.add("is-flashing");
        }
    });
});
$("powerCancel").addEventListener("click", () => send("PowerCancel"));
$("powerAnyway").addEventListener("click", () => send("PowerAnyway"));
// The power tray, from the sidebar on every view (1.9.2). Its readings are
// asked for only while it's open.
function refreshPowerTray() {
    send("GetRecycleBin");
    send("GetAudioDevices");
    send("GetVolume");
}
function togglePowerTray(show = $("powerTray").hidden) {
    const tray = $("powerTray");
    const button = $("powerTrayButton");
    clearPowerKeys();
    if (!show) {
        tray.hidden = true;
        button.setAttribute("aria-expanded", "false");
        $("audioMenu").hidden = true;
        showTrayApps(false);
        return;
    }
    const box = button.getBoundingClientRect();
    tray.style.left = `${Math.round(box.right + 12)}px`;
    tray.style.bottom = `${Math.max(12, Math.round(innerHeight - box.bottom))}px`;
    tray.hidden = false;
    button.setAttribute("aria-expanded", "true");
    refreshPowerTray();
    // Focus goes to the tray, not a button, so a second Enter can't lock the PC.
    requestAnimationFrame(() => tray.focus());
}
// Letters in the tray (2.0.0): holding one is holding its button, and the rule
// about a second key lives in powerkeys.js. They act only while the tray is open.
const powerKeys = MaestroPowerKeys.create();

function cancelPowerHolds() {
    document.querySelectorAll("[data-power-hold]").forEach(endHold);
}

function clearPowerKeys() {
    powerKeys.reset();
    cancelPowerHolds();
    showPowerKeysBlocked(false);
}

// Both hints (2.11.0: Recycle Bin's and Power's) say so, since B counts too.
function showPowerKeysBlocked(blocked) {
    document.querySelectorAll("#powerTray .tray-hold-hint").forEach(hint => {
        const text = hint.querySelector(".tray-hint-text");
        text.dataset.idle ??= text.textContent;
        text.textContent = blocked ? "More than one key: nothing happens" : text.dataset.idle;
        hint.classList.toggle("is-blocked", blocked);
    });
}

document.addEventListener("keydown", event => {
    if ($("powerTray").hidden || !$("audioMenu").hidden || !$("trayApps").hidden) return;
    const result = powerKeys.keydown(event);
    if (result.handled) event.preventDefault();
    if (result.blocked) {
        cancelPowerHolds();
        showPowerKeysBlocked(true);
    }
    if (result.start) {
        const button = document.querySelector(`[data-power-hold="${result.start}"]`);
        if (button && !button.disabled) startHold(button);
    }
}, true);
document.addEventListener("keyup", event => {
    if ($("powerTray").hidden) return;
    const result = powerKeys.keyup(event);
    if (result.handled) event.preventDefault();
    if (result.end) {
        const button = document.querySelector(`[data-power-hold="${result.end}"]`);
        if (button) endHold(button);
    }
    if (result.unlocked) showPowerKeysBlocked(false);
}, true);
window.addEventListener("blur", clearPowerKeys);

$("powerTrayButton").addEventListener("click", () => togglePowerTray());
$("trayVolume").addEventListener("input", () => {
    const level = Number($("trayVolume").value);
    renderVolume({ level, muted: false });
    const wait = 50 - (performance.now() - trayVolume.sentAt);
    if (wait <= 0) sendTrayVolume();
    else if (!trayVolume.timer) trayVolume.timer = setTimeout(sendTrayVolume, wait);
});
$("trayVolume").addEventListener("change", sendTrayVolume);
$("trayMute").addEventListener("click", () => send("SetMute", $("trayMute").getAttribute("aria-pressed") === "true" ? "0" : "1"));
$("powerTray").addEventListener("keydown", event => {
    if (event.key !== "Escape") return;
    event.preventDefault();
    event.stopPropagation();
    togglePowerTray(false);
    $("powerTrayButton").focus();
});
closeOnOutside({ open: () => !$("powerTray").hidden, inside: target => target.closest("#powerTray, #powerTrayButton"), close: () => togglePowerTray(false) });
AUDIO_MENUS.forEach(place => {
    $(place.button).addEventListener("click", () => {
        const menu = $(place.menu);
        menu.hidden = !menu.hidden;
        $(place.button).setAttribute("aria-expanded", String(!menu.hidden));
        if (!menu.hidden) send("GetAudioDevices");
    });
});
AUDIO_MENUS.forEach(place => closeOnOutside({
    on: "click", open: () => !$(place.menu).hidden, inside: target => target.closest(`#${place.menu}, #${place.button}`), close: () => closeAudioMenu(place)
}));
document.addEventListener("keydown", event => {
    const open = AUDIO_MENUS[1];
    if (event.key === "Escape" && !$(open.menu).hidden) {
        event.stopPropagation();
        closeAudioMenu(open);
        $(open.button).focus();
    }
});
