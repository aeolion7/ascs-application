"use strict";
// maestro drive plan "pass-hidden" (2.14.7): what carries on while Maestro
// can't be seen (the large manual pass's C12; 2.14.1's unseen pages). The
// Podium's timer ends while Maestro is hidden, with its notice and the page
// drawn done once shown; the stopwatch keeps counting through a hide; a
// running routine's mark is right at once after a minimize; Logs is current
// after leaving it. Maestro's sounds are left out. Run it with --runs 2:
// phase 1 writes a long routine (routines are read as Maestro starts).

async function drivePlan(d) {
    const phase = Number(d.phase) || 1;
    await d.wait(2500);
    await d.resize(2540, 1224);
    if (phase === 1) {
        d.check("C12", "a long routine, written by hand", String(await d.host("write", "routines.txt|routine\tDrive long\nstep\twait\t30\n")) === "ok", "not written");
        return {};
    }
    await d.host("quiet");
    await d.section("timer", () => passTimer(d));
    await d.section("stopwatch", () => passStopwatch(d));
    await d.section("running routine", () => passRunningMark(d));
    await d.section("logs", () => passLogs(d));
    await d.section("pictures", () => passPictures(d));
    return {};
}

// C15 (2.14.2's shared helpers): game covers and the consoles' pictures load,
// none broken.
async function passPictures(d) {
    const broken = images => images.filter(image => image.complete && image.naturalWidth === 0 && image.getAttribute("src"));
    await d.open("games");
    await d.wait(3000);
    const covers = [...document.querySelectorAll("#games img")].filter(image => image.getAttribute("src"));
    d.check("C15", "game covers load, none broken", covers.some(image => image.naturalWidth > 0) && !broken(covers).length, `${covers.length} pictures, ${covers.filter(image => image.naturalWidth > 0).length} loaded, broken: ${broken(covers).map(image => image.getAttribute("src").slice(0, 60)).join(", ")}`);
    await d.open("games", "consoles");
    await d.wait(2000);
    const pictures = [...document.querySelectorAll("#gamesConsolesPanel img, #consolesCards img")].filter(image => image.getAttribute("src"));
    if (!pictures.length) d.needsYou("C15", "a console card's pictures", "no console pictures in this copy");
    else d.check("C15", "a console card's pictures load, none broken", !broken(pictures).length, `${pictures.length} pictures, broken: ${broken(pictures).map(image => image.getAttribute("src").slice(0, 60)).join(", ")}`);
}

async function passPodium(d) {
    navigate("home");
    await d.wait(500);
}

async function passTimer(d) {
    await passPodium(d);
    // The Timer module shown in the copy's layout, if it's hidden there.
    if (homeLayout.hidden.includes("timer")) {
        homeLayout = MaestroHomeLayout.setShown(homeLayout, "timer", true);
        applyHomeLayout();
        await d.wait(400);
    }
    if (!homeShowing("timer")) return d.needsYou("C12", "the Podium's timer while hidden", "the Timer module couldn't be shown in this copy's Podium");
    $("timerModes").querySelector('[data-timer-mode="timer"]').click();
    timerState.length = 12000;
    timerState.endsAt = 0;
    renderHomeTimer();
    $("timerStart").click();
    await d.wait(1000);
    // Leaving the Podium and coming back: the time is still counting down.
    navigate("settings");
    await d.wait(800);
    await passPodium(d);
    const left = timerState.endsAt - Date.now();
    const shows = $("timerDisplay").textContent;
    d.check("C12", "the timer is right after leaving the Podium and coming back", left > 1000 && left < 11000 && Math.abs(Number(shows.split(":")[1]) * 1000 - left) <= 1500, `shows ${shows}, ${left} ms left`);
    await d.hide();
    // Just past its end (notices last a few seconds).
    await d.wait(Math.max(0, timerState.endsAt - Date.now()) + 900);
    const notices = String(await d.host("notices"));
    await d.show();
    await d.wait(600);
    d.check("C12", "it ends while Maestro is hidden, with Maestro's notice", /Your timer is done\./.test(notices), `notices "${notices.slice(0, 200)}"`);
    d.check("C12", "and shown again, the Podium has it done", $("timerDisplay").classList.contains("is-done") && $("timerDisplay").textContent === "0:00", `shows ${$("timerDisplay").textContent}, done ${$("timerDisplay").classList.contains("is-done")}`);
}

async function passStopwatch(d) {
    await passPodium(d);
    if (!homeShowing("timer")) return;
    $("timerModes").querySelector('[data-timer-mode="watch"]').click();
    if (timerState.watchStart) $("timerStart").click();
    if (!$("timerReset").hidden) $("timerReset").click();
    $("timerStart").click();
    await d.wait(1500);
    await d.hide();
    await d.wait(2500);
    await d.show();
    await d.wait(600);
    const shown = $("timerDisplay").textContent;
    const elapsed = timerState.watchElapsed + (timerState.watchStart ? Date.now() - timerState.watchStart : 0);
    d.check("C12", "the stopwatch counts on through a hide, and shows it once shown", elapsed > 4000 && elapsed < 6500 && /^0:0[4-6]$/.test(shown), `${elapsed} ms, shows ${shown}`);
    $("timerStart").click();
    $("timerModes").querySelector('[data-timer-mode="timer"]').click();
}

async function passRunningMark(d) {
    await d.open("commands", "routines");
    await d.until(() => rtView.loaded, 6000, "the routines").catch(() => false);
    if (!rtView.items.some(item => item.name === "Drive long")) return d.needsYou("C12", "Commands' running mark", "the long routine didn't load");
    runRoutine("Drive long");
    await d.until(() => rtView.running.name === "Drive long", 5000, "the routine to run").catch(() => false);
    await d.show();                              // a routine hides Maestro as it starts
    await d.wait(600);
    await d.host("self", "minimize");
    await d.wait(4000);
    const minimizedPage = document.visibilityState;
    const restored = Date.now();
    await d.host("self", "restore");
    await d.wait(800);
    const marked = [...document.querySelectorAll("#commands [aria-current], #commands .is-running, #commands [data-running]")].some(element => element.textContent.includes("Drive long") || element.closest("li, tr, article")?.textContent.includes("Drive long"));
    const shown = rtView.running.name === "Drive long" && (marked || document.getElementById("commands").textContent.includes("Running"));
    if (minimizedPage !== "hidden") d.needsYou("C12", "Commands' running mark after a minimize", `minimizing left the page ${minimizedPage}`);
    else d.check("C12", "minimized for 4 s while a routine runs, then restored: Commands shows it running", shown, `running "${rtView.running.name}", marked ${marked}, ${Date.now() - restored} ms after the restore`);
    send("StopRoutine");
    await d.until(() => rtView.running.name === "", 5000, "the routine to stop").catch(() => false);
}

async function passLogs(d) {
    navigate("dashboard");
    await d.wait(400);
    $("systemTabActivity").click();
    await d.until(() => logState.loaded, 6000, "the log").catch(() => false);
    // Something new while Logs isn't open: a routine starting and stopping
    // (both the activity feed and Maestro's log note it).
    const two = value => String(value).padStart(2, "0");
    const now = new Date();
    const since = `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())} ${two(now.getHours())}:${two(now.getMinutes())}:${two(now.getSeconds())}`;
    const fresh = () => logState.entries.some(entry => /Drive long/.test(String(entry.text)) && `${entry.day} ${entry.clock}` >= since);
    navigate("home");
    await d.wait(300);
    runRoutine("Drive long");
    await d.wait(1200);
    send("StopRoutine");
    await d.wait(1200);
    await d.show();
    await d.wait(400);
    navigate("dashboard");
    await d.wait(400);
    $("systemTabActivity").click();
    await d.until(fresh, 6000, "the new lines").catch(() => false);
    d.check("C12", "Logs, left and opened again, has the lines written meanwhile", fresh() && $("logList").textContent.includes("Drive long"), `${logState.source}: ${logState.entries.length} entries, since ${since}; last: ${JSON.stringify(logState.entries.at(-1) ?? {}).slice(0, 160)}`);
}
