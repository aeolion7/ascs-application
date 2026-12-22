"use strict";
// maestro drive plan "pass-covers" (2.20.0): covers come at start without the
// game library's build, which held Maestro for seconds at every start. Run it
// with --runs 2 on the same copy. Phase 1 starts as Maestro did before, with
// no saved cover list unless the copy's data has one, and waits past the build
// 20 s on, which saves it. Phase 2 starts with it: the covers the page asks for
// come while the library is still unbuilt, nothing logs a slow GetCovers, and
// the build still runs by itself 20 s on (its time logged if a second or more).

async function drivePlan(d) {
    const phase = Number(d.phase) || 1;
    await d.wait(1500);
    navigate("games");
    await d.until(() => gamesState.loaded && gamesState.covers.size > 0, 9000, "covers on the page").catch(() => false);
    const coversAt = Math.round(performance.now());
    const covers = gamesState.covers.size;
    const builtWhenCovered = String(await d.host("gamesbuilt"));
    await d.until(() => performance.now() > 26000, 30000, "the build 20 s after the start").catch(() => false);
    const builtLater = String(await d.host("gamesbuilt"));
    const log = String(await d.host("logsince"));
    const slowCovers = log.match(/Slow: GetCovers.*/g) || [];
    const slowBuild = log.match(/Slow: BuildGameLibrary.*/g) || [];
    const saved = String(await d.host("read", "games-covers.txt"));
    const lines = saved === "<missing>" ? 0 : saved.split("\n").filter(Boolean).length;
    if (phase === 1) {
        d.check("T8", "the copy saved its cover list", lines > 0 && /^(ra|ps2|gc|st):[^\t\n]+\t[^\t\n]+$/m.test(saved), saved === "<missing>" ? "none saved" : `${lines} lines`);
        return { covers: { phase, covers, coversAt, builtWhenCovered, builtLater, slowCovers, slowBuild, lines } };
    }
    d.check("T8", "covers come at start", covers > 0, `${covers} covers by ${coversAt} ms`);
    d.check("T8", "they came before the library was built", builtWhenCovered === "0", `built: ${builtWhenCovered}`);
    d.check("T8", "no cover request waited on a build", slowCovers.length === 0, slowCovers.join("; "));
    d.check("T8", "the build 20 s on still ran", builtLater === "1", `built: ${builtLater}`);
    d.check("T8", "every cover the page holds is one Maestro still has for that game", [...gamesState.covers.keys()].every(id => gamesState.items.some(game => game.id === id && game.cover)),
        [...gamesState.covers.keys()].filter(id => !gamesState.items.some(game => game.id === id && game.cover)).join(", "));
    return { covers: { phase, covers, coversAt, builtWhenCovered, builtLater, slowCovers, slowBuild, lines } };
}
