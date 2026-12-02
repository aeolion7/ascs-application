"use strict";
// maestro drive plan "pass-shell" (2.12.1): the large pass's items outside
// the Conservatory that need the real backend (67, 68, 80, 86, 88, 89, 90,
// 105, 106, 120), numbered as in tests\manual\large-pass.md. The desktops are
// switched for real, through Maestro's own functions and with a window of the
// copy's own (the user allowed it, 2026-11-20), and the plan goes back to the
// desktop it started on. Launches, volume and media keys stay stubbed by the
// isolated copy, and are read back from its log. Run it with --runs 2:
// routines.txt is read as Maestro starts, so phase 1 writes it by hand and
// phase 2 runs the routines.

async function drivePlan(d) {
    passHost(d);
    await d.wait(2500);
    await d.resize(2540, 1224);
    const [count, start] = String(await d.host("desktops")).split(",").map(Number);
    const phase = Number(d.phase) || 1;
    try {
        if (phase === 1) {
            await d.section("desktops", () => passDesktops(d, count, start));
            await d.section("routines, written by hand", () => passRoutinesWrite(d, count, start));
            await d.section("storage", () => passStorage(d));
            await d.section("consoles", () => passConsoles(d));
            await d.section("origin", () => passOrigin(d));
        } else {
            await d.section("routines", () => passRoutines(d, count, start));
        }
    } finally {
        await d.host("window", "close");
        await d.host("goto", String(start));
    }
    const [, end] = String(await d.host("desktops")).split(",").map(Number);
    d.check("plan", "back on the desktop it started on", end === start, `started on ${start}, ended on ${end}`);
    return { desktops: count, start };
}

// Every host call logged before it's made, so a run that hangs shows where.
function passHost(d) {
    const real = d.host;
    d.host = async (call, data = "") => {
        d.log(`host ${call} ${String(data).slice(0, 40)}`);
        const answer = await real(call, data);
        if (String(answer).startsWith("error")) d.log(`host ${call}: ${answer}`);
        return answer;
    };
}

const passState = async d => Object.fromEntries(String(await d.host("window", "state")).split(",").map(pair => pair.split("=")).map(([key, value]) => [key, Number(value)]));

async function passDesktops(d, count, start) {
    if (!(count >= 2)) {
        d.needsYou(68, "Super + number with two or more desktops", `only ${count} desktop(s) open`);
        return;
    }
    const other = start === 1 ? 2 : 1;
    // 68/90: Super + number switches.
    const reached = Number(await d.host("switch", String(other)));
    d.check(90, `Super + ${other} goes to desktop ${other}`, reached === other, `on ${reached}`);
    await d.host("goto", String(start));
    await d.wait(300);
    // Super + 9 with fewer desktops says how many there are.
    if (count < 9) {
        await d.host("switch", "9");
        const notices = String(await d.host("notices"));
        const toast = d.toastText();
        d.check(68, "Super + 9 with fewer desktops says how many are open", new RegExp(`Desktop 9 does not exist \\(${count} desktops are open\\)`).test(`${notices} ${toast}`), `notices "${notices}", toast "${toast}"`);
    }
    // Super + Shift + number: the active window goes there, followed, in front.
    await d.host("window", "open");
    await d.wait(300);
    // 2.14.0: with anything but the test window in front, the hook won't move it.
    await d.host("window", "focusother");
    await d.wait(200);
    const refusedMove = String(await d.host("move", String(other)));
    const refusedCarry = String(await d.host("carry", "1"));
    const [, stayed] = String(await d.host("desktops")).split(",").map(Number);
    d.check(90, "the pass moves no window but its own test window", refusedMove === "refused" && refusedCarry === "refused" && stayed === start, `move ${refusedMove}, carry ${refusedCarry}, on ${stayed}`);
    await d.host("window", "open");
    await d.wait(300);
    const moved = Number(await d.host("move", String(other)));
    await d.wait(400);
    const after = await passState(d);
    d.check(90, `Super + Shift + ${other} takes the active window there, follows it, and it's in front`, moved === other && after.desktop === other && after.active === 1, `on ${moved}, window on ${after.desktop}, active ${after.active}`);
    // 67/88: Super + B's activation: from another desktop, its window's desktop
    // is gone to and the window focused.
    await d.host("goto", String(start));
    await d.wait(400);
    await d.host("window", "focusother");
    await d.wait(200);
    const activated = String(await d.host("window", "activate"));
    const [, now] = String(await d.host("desktops")).split(",").map(Number);
    const state = await passState(d);
    d.check(88, "Super + B's activation: a window on another desktop is gone to and focused", activated === "ok" && now === other && state.active === 1, `${activated}, on ${now}, active ${state.active}`);
    d.needsYou(88, "Super + B, T and E with real Vivaldi, Terminal and Explorer, minimized, PiP, closed", "checked with a test window and Maestro's ActivateWindow");
    // 89: the gesture carries the active window to the adjacent desktop.
    await d.host("goto", String(start));
    await d.host("window", "open");
    await d.wait(300);
    const direction = start < count ? 1 : -1;
    const carried = Number(await d.host("carry", String(direction)));
    await d.wait(400);
    const carriedState = await passState(d);
    d.check(89, "Super + gesture carries the active window to the next desktop and follows", carried === start + direction && carriedState.desktop === start + direction, `on ${carried}, window on ${carriedState.desktop}`);
    // At the first or last desktop, a notice says there's none that way.
    await d.host("goto", String(direction > 0 ? count : 1));
    await d.host("window", "open");
    await d.wait(300);
    const edge = Number(await d.host("carry", String(direction)));
    const edgeNotice = String(await d.host("notices"));
    d.check(89, "at the last desktop, a notice says there's none that way and nothing moves", edge === (direction > 0 ? count : 1) && /There's no desktop to the (left|right)/.test(edgeNotice + d.toastText()), `on ${edge}, notices "${edgeNotice}"`);
    d.needsYou(89, "the MX mouse's real gesture with Super held; the Start menu", "the function was called, not the mouse");
    await d.host("window", "close");
    await d.host("goto", String(start));
    await d.wait(400);
}

// ---- 105 and 106: routines, run for real in the copy

// The steps of "Drive all steps", for the desktops and commands this copy has.
function passRoutineSteps(count, start) {
    // A custom command step is checked by "Drive missing"; one that runs is the user's to try.
    const command = null;
    const other = count >= 2 ? (start === 1 ? 2 : 1) : 0;
    return { command, other, steps: [
        ...(other ? [`step\tdesktop\t${other}`] : []),
        "step\tlaunch\tvivaldi",
        "step\tlaunch\tterminal",
        ...(command ? [`step\tcommand\t${command}`] : []),
        "step\tvolume\t40",
        "step\tappvolume\tsystem|30",
        "step\tmedia\tplaypause",
        "step\twait\t1",
        "step\tpage\tcalendar",
        ...(other ? [`step\tdesktop\t${start}`] : [])
    ] };
}

async function passRoutinesWrite(d, count, start) {
    await d.open("commands", "routines");
    await d.until(() => rtView.loaded, 6000, "the routines");
    const { steps } = passRoutineSteps(count, start);
    const text = [
        "routine\tDrive all steps", ...steps,
        "routine\tDrive missing", "step\tcommand\tNo such drive command",
        "routine\tDrive long", "step\twait\t20",
        "this line is broken",
        ""
    ].join("\n");
    d.check(106, "routines.txt written by hand, with a bad line", String(await d.host("write", `routines.txt|${text}`)) === "ok", "not written");
}

async function passRoutines(d, count, start) {
    await d.open("commands", "routines");
    await d.until(() => rtView.loaded, 6000, "the routines");
    const { command, other, steps } = passRoutineSteps(count, start);
    d.check(106, "routines.txt edited by hand with a bad line: after a restart the rest load", ["Drive all steps", "Drive missing", "Drive long"].every(name => rtView.items.some(item => item.name === name)), `loaded: ${rtView.items.map(item => item.name).join(", ")}`);

    const states = d.spy("receiveRoutineState", ([data]) => ({ name: data?.name ?? "", step: data?.step ?? 0, count: data?.count ?? 0 }));
    const logBefore = String(await d.host("isolog")).split("\n").length;
    runRoutine("Drive all steps");
    await d.wait(700);
    const hidden = String(await d.host("visible")) === "0";
    await d.until(() => states.some(state => state.name === "Drive all steps") && states[states.length - 1].name === "", 30000, "the routine to finish").catch(() => false);
    await d.wait(500);
    const shownAgain = String(await d.host("visible")) === "1";
    const reached = Math.max(0, ...states.filter(state => state.name === "Drive all steps").map(state => state.step));
    d.check(105, "a routine of every step kind runs to its end", reached >= steps.length && states[states.length - 1].name === "", `reached step ${reached} of ${steps.length}; states ${states.slice(-3).map(state => `${state.name}:${state.step}`).join(" ")}`);
    d.check(105, "Maestro hides as it starts", hidden, "still shown");
    d.check(105, "and a page step shows it again, on that page", shownAgain && document.getElementById("calendar").classList.contains("active"), `shown ${shownAgain}, page ${document.querySelector(".view.active")?.id}`);
    const log = String(await d.host("isolog")).split("\n").slice(-Math.max(1, String(await d.host("isolog")).split("\n").length - logBefore + 5)).join("\n");
    // Terminal is started, or brought forward when it's open on this PC; the copy stops both.
    // So does Vivaldi, open or not, and the routine carries on past it (2.14.6: its dialog held the routine).
    d.check(105, "the app steps reached Maestro's launcher (Terminal's start or its window brought forward, stopped by the copy)", /Run wt\.exe|WinActivate WindowsTerminal\.exe/.test(log), log.slice(-400));
    d.check(105, "the volume step set the volume (stopped by the copy)", /SoundSetVolume.*40/.test(log), "no SoundSetVolume 40 in the log");
    d.check(105, "the app's volume step set the app's level on the mixer (stopped by the copy)", /ComCall\(3, .*0\.29999/.test(log) || /no audio session|skipped/i.test(log), "nothing in the log");
    d.check(105, "the media key was sent (stopped by the copy)", /MediaKey|Media_Play_Pause|playpause/i.test(log), "nothing in the log");
    if (command) d.check(105, "the custom command ran (stopped by the copy)", log.includes(command) || /\bran\b/.test(log), "not in the log");
    else d.needsYou(105, "a custom command step", "the copy has no custom commands");
    if (other) {
        const [, now] = String(await d.host("desktops")).split(",").map(Number);
        d.check(105, "the desktop steps went there and came back", now === start, `on ${now}`);
    }
    d.needsYou(105, "real Vivaldi, Terminal, a game and a player", "launches and keys are stopped in the copy");

    // A step pointing at a command that isn't there stops the routine with a notice.
    states.length = 0;
    runRoutine("Drive missing");
    await d.until(() => states.length && states[states.length - 1].name === "", 8000, "the routine to stop").catch(() => false);
    const notices = `${await d.host("notices")} ${d.toastText()}`;
    d.check(105, "a step pointing at a missing command stops the routine with a notice", /No such drive command|isn't|not found|missing/i.test(notices), `notices "${notices}"`);

    // One at a time, and Stop.
    states.length = 0;
    runRoutine("Drive long");
    await d.until(() => states.some(state => state.name === "Drive long"), 6000, "the long routine").catch(() => false);
    runRoutine("Drive all steps");
    await d.wait(600);
    const refused = `${await d.host("notices")} ${d.toastText()}`;
    d.check(105, "a second routine is refused while one runs", rtView.running.name === "Drive long" && /running|already|wait/i.test(refused), `running "${rtView.running.name}", notices "${refused}"`);
    send("StopRoutine");
    await d.until(() => rtView.running.name === "", 4000, "the routine to stop").catch(() => false);
    d.check(105, "Stop ends it at once", rtView.running.name === "", `still "${rtView.running.name}"`);
    await d.host("goto", String(start));
}

// ---- 80: the image cache's limit kept in settings.ini

async function passStorage(d) {
    await d.open("settings", document.querySelector('#settings [data-section-tab="storage"]') ? "storage" : "");
    const select = document.getElementById("storageLimit");
    if (!select) throw new Error("No storage limit control.");
    await d.until(() => !select.disabled && select.options.length > 1, 8000, "the storage sizes");
    const choice = [...select.options].map(option => option.value).find(value => value !== select.value) ?? select.value;
    d.type(select, choice);
    const settings = await d.readUntil("settings.ini", text => new RegExp(`=\\s*${choice}\\b`).test(text));
    d.check(80, "a new image cache limit is kept in settings.ini", new RegExp(`=\\s*${choice}\\b`).test(settings), `limit ${choice} not found`);
}

// ---- 86: Push reaches the sender. The copy stops the sender from starting,
// so no payload can reach a Switch, and Maestro says it didn't start. Until
// 2.14.7 this sent payload 0, which Maestro refuses (payloads count from 1),
// and passed on the panel's own "No Switch in RCM mode"; the check that no
// message was rejected found it.

async function passConsoles(d) {
    await d.open("games", "consoles");
    await d.wait(800);
    if (typeof consoles === "undefined" && !document.querySelector("#gamesConsolesPanel [data-payload], #gamesConsolesPanel button")) throw new Error("No consoles panel.");
    if (!document.querySelector("#consolesPayloads li:not(.module-empty)")) {
        d.needsYou(86, "Push payload", "no payloads in this copy's data");
        return;
    }
    const pushed = d.spy("handleConsolesMessage", ([data]) => ({ type: data?.type ?? "", message: data?.message ?? "" }));
    send("PushPayload", "1");
    await d.until(() => pushed.some(reply => reply.type === "payloadPushed"), 5000, "the push's result").catch(() => false);
    const log = String(await d.host("isolog"));       // the copy's log, its latest lines; nothing else runs the sender
    const result = pushed.find(reply => reply.type === "payloadPushed");
    // With TegraRcmGUI installed the sender is asked for and stopped; without it, Maestro says so.
    const reached = /isn't installed/i.test(result?.message ?? "") || (/blocked\s+Run .*TegraRcmSmash\.exe/i.test(log) && /didn't start/i.test(result?.message ?? ""));
    d.check(86, "Push payload reaches the sender (stopped by the copy) and says how it went", reached && $("consolesPushStatus").textContent === result.message,
        `${result ? `said "${result.message}"` : "no result"}; ${/TegraRcmSmash/i.test(log) ? "the sender was asked for" : "the sender wasn't asked for"}`);
}

// ---- 120: a frame of another origin can't reach Maestro

async function passOrigin(d) {
    const frame = document.createElement("iframe");
    frame.srcdoc = "<script>parent.postMessage({ webview: Boolean(window.chrome && window.chrome.webview) }, '*');<\/script>";
    const answer = new Promise(resolve => {
        const listen = event => {
            if (event.source === frame.contentWindow) {
                window.removeEventListener("message", listen);
                resolve(event.data);
            }
        };
        window.addEventListener("message", listen);
        setTimeout(() => resolve(null), 2000);
    });
    document.body.append(frame);
    const data = await answer;
    frame.remove();
    d.check(120, "a frame of another origin gets no channel to Maestro", data === null || data.webview === false, `frame said ${JSON.stringify(data)}`);
}
