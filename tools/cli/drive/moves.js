"use strict";
// maestro drive plan "moves" (2.14.5): how long Super + arrows, Super + a
// number and the other window commands take, each a few times. Unlike the other
// plans it reaches your screen (the user allowed it, 2026-11-30): the drive's
// own small test window opens, takes the focus and is moved about, then closes,
// and your desktops switch to another and back. Only that window is moved; a
// move is refused if anything else is in front.
//   moves     Super + Left, Right, Up and Down, Up then Left (refused since
//             2.14.5, with a notice), and Right then Up (a quarter): the hook's
//             part, when the window first moved and when it last did (watched
//             every 15 ms or so), and the notice.
//   fromMaximized  Super + Left from maximized lands where it does from normal.
//   windows   Super + Shift + Left and Right (to the next monitor, with two or
//             more), Super + R placing a window, a minimized window chosen in
//             the palette (until it's active), and Ctrl + Super + Left and Right
//             (carried to the next desktop: until that desktop shows; the
//             window stays active throughout).
//   bringBack Super + Shift + Up after a minimize, and after Super + Shift +
//             Down's group (of the test window alone): until it's active.
//   desktops  Super + a number: the hook's part, and when Windows reported the
//             desktop current.
async function drivePlan(d) {
    const ROUNDS = 3;
    const pair = text => String(text).split(",").map(Number);
    const median = list => {
        const sorted = list.filter(Number.isFinite).sort((a, b) => a - b);
        return sorted.length ? d.round(sorted[Math.floor((sorted.length - 1) / 2)]) : null;
    };
    const medians = (list, keys) => Object.fromEntries(keys.map(key => [key, median(list.map(item => item[key]))]));
    const since = (at, start) => at ? d.round(at - start) : null;
    const report = {
        rounds: ROUNDS, moves: { left: [], right: [], up: [], down: [], topleft: [], righttop: [] }, refused: 0,
        windows: { monitor: [], arrange: [], paletteFocus: [], carry: [], bringBack: [], bringBackGroup: [] },
        fromMaximized: [], notices: [], monitors: "", desktops: []
    };
    await d.wait(3000);                 // the start's own work

    // One timed command: its answer, then what the watch saw after `settle` ms.
    const timed = async (call, settle) => {
        const answer = await d.host("super", call);
        if (answer === "refused") {
            report.refused++;
            return null;
        }
        if (!/^[\d.]+,[\d.]+/.test(answer)) return { answer };
        const [start, end, desktop] = pair(answer);
        await d.wait(settle);
        const [moved, active, desktopAt, settled] = pair(await d.host("super", "watch-result"));
        return {
            hostMs: d.round(end - start), movedMs: since(moved, start), settledMs: since(settled, start),
            activeMs: since(active, start), desktopMs: since(desktopAt, start), desktop
        };
    };

    if (Number(await d.host("window", "open"))) {
        await d.wait(800);
        for (let round = 0; round < ROUNDS; round++) {
            for (const way of Object.keys(report.moves)) {
                const seen = await timed(`move-${way}`, 700);
                if (seen) report.moves[way].push(seen);
                if (way === "topleft") report.notices.push(await d.host("notices"));
            }
        }

        // Left from maximized lands where Left from normal does: the restore
        // before it is given its moment.
        for (let round = 0; round < ROUNDS; round++) {
            await timed("move-right", 500);
            await timed("move-left", 500);
            const fromNormal = await d.host("window", "place");
            await timed("move-up", 500);
            await timed("move-left", 500);
            const fromMaximized = await d.host("window", "place");
            report.fromMaximized.push({ fromNormal, fromMaximized, same: fromNormal === fromMaximized });
        }

        // The other window commands, on the same window.
        for (let round = 0; round < ROUNDS; round++) {
            for (const way of ["right", "left"]) {
                const seen = await timed(`monitor-${way}`, 700);
                if (seen && seen.answer === "one monitor") report.monitors = "one";
                else if (seen) report.windows.monitor.push(seen);
                if (report.monitors === "one") break;
            }
            for (const place of ["a", "b"]) {
                const seen = await timed(`arrange-${place}`, 700);
                if (seen) report.windows.arrange.push(seen);
            }
            await d.host("window", "minimize");
            await d.wait(700);
            const seen = await timed("palette-focus", 900);
            if (seen) report.windows.paletteFocus.push(seen);
            await d.wait(300);
        }

        // Super + Shift + Up after a minimize, and after Super + Shift + Down's
        // group (here the test window alone, so none of yours is touched).
        for (let round = 0; round < ROUNDS; round++) {
            await d.host("window", "minimize");
            await d.wait(700);
            const one = await timed("bringback", 900);
            if (one) report.windows.bringBack.push(one);
            if ((await d.host("super", "minimize-group")) === "refused") report.refused++;
            await d.wait(700);
            const group = await timed("bringback", 900);
            if (group) report.windows.bringBackGroup.push(group);
        }

        // Carried to the next desktop and back, starting toward a desktop that's there.
        const [count, current] = pair(await d.host("desktops"));
        if (count >= 2) {
            const ways = current < count ? ["right", "left"] : ["left", "right"];
            for (let round = 0; round < ROUNDS; round++) {
                for (const way of ways) {
                    const seen = await timed(`carry-${way}`, 1500);
                    if (seen) report.windows.carry.push(seen);
                    await d.wait(500);
                }
            }
        }
        await d.host("window", "close");
    }

    const [count, current] = pair(await d.host("desktops"));
    if (count >= 2) {
        const away = current === 1 ? 2 : 1;
        for (let round = 0; round < ROUNDS; round++) {
            for (const target of [away, current]) {
                const [start, end, reached] = pair(await d.host("super", `desktop-${target}`));
                report.desktops.push({ to: target, hostMs: d.round(end - start), currentMs: reached ? d.round(reached - start) : null });
                await d.wait(1200);
            }
        }
    }

    const keys = ["hostMs", "movedMs", "settledMs", "activeMs", "desktopMs"];
    report.medians = {
        moves: Object.fromEntries(Object.entries(report.moves).map(([way, list]) => [way, medians(list, keys)])),
        windows: Object.fromEntries(Object.entries(report.windows).map(([kind, list]) => [kind, medians(list, keys)])),
        fromMaximizedSame: report.fromMaximized.length ? report.fromMaximized.every(item => item.same) : null,
        quarterNotices: report.notices.filter(text => /Quarters start with Left or Right: Super \+ Left, then Up\./.test(text)).length,
        desktops: medians(report.desktops, ["hostMs", "currentMs"])
    };
    return report;
}
