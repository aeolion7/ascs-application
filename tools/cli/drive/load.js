"use strict";
// maestro drive plan "load" (2.14.4): how the page loads, file by file, for
// telling where start-up time goes. From the page's own timing: when each
// script and stylesheet was asked for and arrived, when the HTML was parsed
// and its scripts run (DOMContentLoaded), when everything had loaded, and when
// the app said Ready (app.js sends it as it runs, partway down the list of
// scripts: readyScript is its place); the long tasks before Ready; and, where the page can
// report them, the long animation frames before Ready with the scripts that ran
// in each, summed by file. Every run is one start: use --runs for medians.
async function drivePlan(d) {
    const drive = window.__maestroDrive;
    // A plan starts once the page says Ready, while the scripts after app.js
    // are still loading: everything is read once the page has loaded.
    if (document.readyState !== "complete") await new Promise(resolve => addEventListener("load", resolve, { once: true }));
    await d.until(() => performance.getEntriesByType("navigation")[0]?.loadEventEnd > 0, 5000, "the load event to end");
    const nav = performance.getEntriesByType("navigation")[0];
    const ready = drive.marks.ready ?? null;
    const file = url => String(url).replace(/^https:\/\/ascs\.localhost\//, "").split(/[?#]/)[0];
    // Every resource the page recorded, by what its file is. The page's scripts
    // run one after another as the HTML is parsed, each asked for once the one
    // before has run, so the time from one arriving to the next being asked for
    // is mostly the first one running (untilNext).
    const all = performance.getEntriesByType("resource");
    const files = all.map(entry => ({
        file: file(entry.name),
        kind: /\.js$/.test(file(entry.name)) ? "script" : /\.css$/.test(file(entry.name)) ? "sheet" : "other",
        initiator: entry.initiatorType,
        start: d.round(entry.startTime),
        end: d.round(entry.responseEnd),
        ms: d.round(entry.duration)
    })).sort((a, b) => a.start - b.start);
    const scriptsInOrder = files.filter(entry => entry.kind === "script");
    scriptsInOrder.forEach((entry, at) => { entry.untilNext = d.round((scriptsInOrder[at + 1]?.start ?? nav.domInteractive) - entry.end); });
    const of = kind => files.filter(entry => entry.kind === kind);
    // The page's own count of its files; some of the last scripts can be missing from what it recorded.
    const group = (kind, count) => ({
        count,
        recorded: of(kind).length,
        firstStart: d.round(Math.min(...of(kind).map(entry => entry.start))),
        lastEnd: d.round(Math.max(...of(kind).map(entry => entry.end))),
        fetchMs: d.round(of(kind).reduce((sum, entry) => sum + entry.ms, 0))
    });

    // Long animation frames, with what ran in them: delivered to an observer
    // that asks for those already recorded.
    const frames = [];
    const loaf = PerformanceObserver.supportedEntryTypes?.includes("long-animation-frame") ?? false;
    if (loaf) {
        const observer = new PerformanceObserver(list => frames.push(...list.getEntries()));
        observer.observe({ type: "long-animation-frame", buffered: true });
        await d.wait(300);
        observer.disconnect();
    }
    const beforeReady = entry => ready === null || entry.startTime < ready;
    const byFile = {};
    const longFrames = frames.filter(beforeReady).map(frame => ({
        start: d.round(frame.startTime),
        ms: d.round(frame.duration),
        blockingMs: d.round(frame.blockingDuration ?? 0),
        styleAndLayoutMs: frame.styleAndLayoutStart ? d.round(frame.startTime + frame.duration - frame.styleAndLayoutStart) : 0,
        scripts: [...frame.scripts].map(script => {
            const name = file(script.sourceURL) || script.invoker;
            byFile[name] = d.round((byFile[name] ?? 0) + script.duration);
            return { file: name, invoker: String(script.invoker).slice(0, 80), type: script.invokerType, ms: d.round(script.duration), layoutMs: d.round(script.forcedStyleAndLayoutDuration ?? 0) };
        })
    }));

    return {
        load: {
            host: await d.hostTimes(),
            created: d.round(drive.marks.created),
            htmlArrived: d.round(nav.responseEnd),
            domInteractive: d.round(nav.domInteractive),
            domContentLoaded: d.round(nav.domContentLoadedEventStart),
            domContentLoadedMs: d.round(nav.domContentLoadedEventEnd - nav.domContentLoadedEventStart),
            loaded: d.round(nav.loadEventEnd),
            ready: ready === null ? null : d.round(ready),
            scripts: group("script", document.querySelectorAll("script[src]").length),
            sheets: group("sheet", document.querySelectorAll('link[rel="stylesheet"]').length),
            // The script that sends Ready, and those after it.
            readyScript: [...document.querySelectorAll("script[src]")].map(script => file(script.src)).indexOf("app.js") + 1,
            resources: all.length,
            longTasks: drive.longTasks.filter(task => ready === null || task.start < ready),
            longFramesSeen: loaf,
            longFrames,
            scriptMsByFile: byFile,
            files
        }
    };
}
