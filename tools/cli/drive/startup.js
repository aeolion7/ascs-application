"use strict";
// maestro drive plan "startup" (2.16.0): what a start keeps waiting, for the
// first Super chord after a restart and the saved lists. From the page's own
// timing, since navigation began: when the HTML was parsed and its scripts run
// (DOMContentLoaded and how long its handlers took), when Ready went, when
// each request first went and each kind of answer first came (the saved
// exercises, rhythms, charts and chords among them), and the long tasks before
// those answers. Then the check every Super chord waits on, at once and ten
// seconds on, and the saved exercises asked for again, answered in the time
// a quiet Maestro takes. Every run is one start: use --runs for medians.
async function drivePlan(d) {
    const drive = window.__maestroDrive;
    const now = () => performance.now();
    const chordAtOnce = Number(await d.host("super", "chord"));
    if (document.readyState !== "complete") await new Promise(resolve => addEventListener("load", resolve, { once: true }));
    await d.until(() => performance.getEntriesByType("navigation")[0]?.loadEventEnd > 0, 5000, "the load event to end");
    const nav = performance.getEntriesByType("navigation")[0];
    const times = list => Object.fromEntries(Object.entries(list).sort((a, b) => a[1] - b[1]).map(([word, at]) => [word, d.round(at)]));

    // Asked again: the saved exercises' round trip once the start has settled.
    await d.wait(10000);
    const chordLater = Number(await d.host("super", "chord"));
    const counted = () => drive.received.exercises ?? 0;
    const countedBefore = counted();
    cp.asked = false;
    const asked = now();
    askForCpExercises();
    await d.until(() => counted() > countedBefore, 10000, "the saved exercises");
    const answered = now();

    const lastAnswer = Math.max(...Object.values(drive.firstReceived));
    return {
        startup: {
            host: await d.hostTimes(),
            domContentLoaded: d.round(nav.domContentLoadedEventStart),
            domContentLoadedMs: d.round(nav.domContentLoadedEventEnd - nav.domContentLoadedEventStart),
            loaded: d.round(nav.loadEventEnd),
            ready: d.round(drive.marks.ready ?? NaN),
            view: document.querySelector(".view.active")?.id ?? "",
            firstSent: times(drive.firstSent),
            firstReceived: times(drive.firstReceived),
            longTasks: drive.longTasks.filter(task => task.start < lastAnswer),
            chordCheckMs: { atOnce: chordAtOnce, tenSecondsOn: chordLater },
            exercisesAgainMs: d.round(answered - asked)
        }
    };
}
