"use strict";
// maestro drive plan "super" (2.14.5): how long Super's actions take in Maestro
// itself, each a few times. The hook (Drive_Super) reads its clock before and
// after each action; the page notes, on the same clock, when its frames come and
// when what the action opens appears, so a request's own round trip (the hook
// looks for requests every 100 ms) stays out of the figures.
//   show     Super's tap, Super + Space and every Super key that opens a page,
//            from hidden: the hook's part, then the first two frames (drawing
//            again). Hidden as Maestro hides (WebView2 asked to let its caches
//            go) and with the caches kept, in turn, with the memory each leaves.
//   palette  Super + Space and Super + M5 (recent RetroArch games) once Maestro
//   recent   shows: when the palette is drawn, and when its list last changed.
//   notes    Super + G: the notes window made and its page ready, then closed.
//   save     Super + S.
// Two measured options, not what Maestro does (2.14.5): showing it after the
// page was also told it's hidden (WebView2's IsVisible off, so it stops
// drawing), and the notes window hidden and kept rather than closed, then shown
// again (its first frame), with the memory each costs.
//   chord    the check every Super chord waits on.
// Left out: what reaches past the copy (starting apps, moving and activating
// windows, switching desktops, restoring an arrangement), whose time is Windows'
// and the other app's more than Maestro's.
async function drivePlan(d) {
    const ROUNDS = 5;
    const now = () => performance.timeOrigin + performance.now();
    const pair = text => String(text).split(",").map(Number);
    const median = list => {
        const sorted = list.filter(Number.isFinite).sort((a, b) => a - b);
        return sorted.length ? d.round(sorted[Math.floor((sorted.length - 1) / 2)]) : null;
    };
    const medians = (list, keys) => Object.fromEntries(keys.map(key => [key, median(list.map(item => item[key]))]));

    // When frames come, on the hook's clock. A new recording ends the last one.
    const frames = [];
    let generation = 0;
    const record = () => {
        frames.length = 0;
        const mine = ++generation;
        const tick = () => {
            if (mine !== generation) return;
            frames.push(now());
            requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
    };
    const stop = () => { generation++; };
    const framesFrom = start => frames.filter(at => at >= start).map(at => d.round(at - start));

    const report = { rounds: ROUNDS };
    // The clocks agree when the hook's reading falls between the page's own before and after.
    const asked = now();
    const host = Number(await d.host("super", "clock"));
    const answered = now();
    report.clock = { roundTripMs: d.round(answered - asked), agree: host >= asked - 2 && host <= answered + 2 };
    await d.wait(5000);                 // the start's own work

    // Shown again after a hide. Frames are recorded from just after the hide, so
    // any that came while hidden (none should) are counted too.
    const show = async hiding => {
        await d.host("super", hiding);
        await d.wait(500);
        record();
        await d.wait(2500);
        const visibility = document.visibilityState;
        const memory = await d.memory();
        const [start, end] = pair(await d.host("super", "show"));
        await d.wait(1500);
        stop();
        const seen = framesFrom(start);
        return {
            hostMs: d.round(end - start), firstFrameMs: seen[0] ?? null, secondFrameMs: seen[1] ?? null,
            framesWhileHidden: frames.filter(at => at < start).length, visibilityWhileHidden: visibility,
            hiddenWorkingMB: memory.workingMB, hiddenPrivateMB: memory.privateMB
        };
    };
    report.show = { cachesDropped: [], cachesKept: [], pageHidden: [] };
    for (let round = 0; round < ROUNDS; round++) {
        report.show.cachesDropped.push(await show("hide"));
        report.show.cachesKept.push(await show("hide-keep"));
        report.show.pageHidden.push(await show("hide-page"));
    }

    // The palette, opened with Maestro shown.
    const launcher = document.getElementById("launcher");
    const results = document.getElementById("launcherResults");
    const palette = async kind => {
        if (!launcher.hidden) closeLauncher();
        await d.wait(800);
        let openedAt = null, changedAt = null;
        const opened = new MutationObserver(() => { if (openedAt === null && !launcher.hidden) openedAt = now(); });
        const changed = new MutationObserver(() => { changedAt = now(); });
        opened.observe(launcher, { attributes: true, attributeFilter: ["hidden"] });
        changed.observe(results, { childList: true, subtree: true, characterData: true });
        record();
        const [start, end] = pair(await d.host("super", kind));
        await d.wait(2000);
        stop();
        opened.disconnect();
        changed.disconnect();
        const drawn = openedAt === null ? undefined : frames.find(at => at >= openedAt);
        const items = results.children.length;
        closeLauncher();
        return {
            hostMs: d.round(end - start),
            openedMs: openedAt === null ? null : d.round(openedAt - start),
            drawnMs: drawn === undefined ? null : d.round(drawn - start),
            listSettledMs: changedAt === null ? null : d.round(changedAt - start),
            items
        };
    };
    report.palette = [];
    report.recent = [];
    for (let round = 0; round < ROUNDS; round++) {
        report.palette.push(await palette("palette"));
        report.recent.push(await palette("recent"));
    }

    // The notes window, opened and closed; then kept hidden and shown again,
    // with the memory of all of Maestro's WebView2 processes in each state.
    // The notes window's own page process: the one there while it's open that
    // wasn't before, so the main page's swings stay out of its figure.
    const renderers = async () => Object.fromEntries(String(await d.host("super", "renderers")).split("/").filter(Boolean)
        .map(item => item.split(":").map(Number)));
    const notesProcessMB = (now, before) => {
        const added = Object.keys(now).filter(pid => !(pid in before));
        return added.length ? d.round(added.reduce((sum, pid) => sum + now[pid], 0)) : null;
    };
    report.notes = [];
    for (let round = 0; round < ROUNDS; round++) {
        const closedMemory = await d.memory();
        const closedPages = await renderers();
        const [start, end] = pair(await d.host("super", "notes-open"));
        await d.wait(3000);
        const ready = Number(await d.host("super", "notes-ready"));
        const openMemory = await d.memory();
        const openPages = await renderers();
        const [keeping, kept] = pair(await d.host("super", "notes-keep"));
        await d.wait(3000);
        const keptMemory = await d.memory();
        const keptPages = await renderers();
        await d.host("super", "notes-arm");
        await d.wait(500);
        const [showing, shown] = pair(await d.host("super", "notes-unkeep"));
        await d.wait(1000);
        await d.host("super", "notes-frames");
        await d.wait(300);
        let frames = [];
        try { frames = JSON.parse(await d.host("super", "notes-frames-read")); } catch { frames = []; }
        const [closing, closed] = pair(await d.host("super", "notes-close"));
        await d.wait(1500);
        report.notes.push({
            madeMs: d.round(end - start), readyMs: ready ? d.round(ready - start) : null, closeMs: d.round(closed - closing),
            keepMs: d.round(kept - keeping), shownAgainMs: d.round(shown - showing),
            firstFrameAgainMs: frames.some(at => at >= showing) ? d.round(frames.find(at => at >= showing) - showing) : null,
            framesWhileKept: frames.filter(at => at < showing).length,
            closedPrivateMB: closedMemory.privateMB, openPrivateMB: openMemory.privateMB, keptPrivateMB: keptMemory.privateMB,
            closedWorkingMB: closedMemory.workingMB, keptWorkingMB: keptMemory.workingMB,
            processesClosed: closedMemory.processes, processesKept: keptMemory.processes,
            notesProcessOpenMB: notesProcessMB(openPages, closedPages), notesProcessKeptMB: notesProcessMB(keptPages, closedPages)
        });
    }

    report.saveMs = [];
    for (let round = 0; round < 3; round++) {
        const [start, end] = pair(await d.host("super", "save"));
        report.saveMs.push(d.round(end - start));
        await d.wait(500);
    }
    report.chordCheckMs = Number(await d.host("super", "chord"));

    report.medians = {
        showCachesDropped: medians(report.show.cachesDropped, ["hostMs", "firstFrameMs", "secondFrameMs", "hiddenWorkingMB", "hiddenPrivateMB"]),
        showCachesKept: medians(report.show.cachesKept, ["hostMs", "firstFrameMs", "secondFrameMs", "hiddenWorkingMB", "hiddenPrivateMB"]),
        showPageHidden: medians(report.show.pageHidden, ["hostMs", "firstFrameMs", "secondFrameMs", "framesWhileHidden", "hiddenWorkingMB", "hiddenPrivateMB"]),
        palette: medians(report.palette, ["hostMs", "openedMs", "drawnMs", "listSettledMs", "items"]),
        recent: medians(report.recent, ["hostMs", "openedMs", "drawnMs", "listSettledMs", "items"]),
        notes: medians(report.notes, ["madeMs", "readyMs", "closeMs", "keepMs", "shownAgainMs", "firstFrameAgainMs", "framesWhileKept",
            "closedPrivateMB", "openPrivateMB", "keptPrivateMB", "closedWorkingMB", "keptWorkingMB",
            "processesClosed", "processesKept", "notesProcessOpenMB", "notesProcessKeptMB"]),
        saveMs: median(report.saveMs),
        chordCheckMs: report.chordCheckMs
    };
    return report;
}
