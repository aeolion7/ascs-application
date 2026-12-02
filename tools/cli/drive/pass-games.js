"use strict";
// maestro drive plan "pass-games" (2.14.7): games starting and stopping, with
// stand-ins (the large manual pass's D1, D3 and D5). The hook makes each game
// a stand-in: a copy of AutoHotkey under the game's program name, showing an
// off-screen window; and it names a Steam game to the copy in place of Steam's
// registry. The routines set to start with games only wait. Run it with
// --runs 3: phase 1 writes the routines (read as Maestro starts); phase 2
// starts and stops each game and leaves RetroArch's stand-in running; phase 3
// starts with it already running.

const PASS_STEAM_GAME = "220", PASS_OTHER_STEAM = "440";
const PASS_ROUTINES = [
    ["Drive one Steam game", `st:${PASS_STEAM_GAME}`],
    ["Drive Steam", "steam"],
    ["Drive RetroArch", "retroarch"],
    ["Drive Dolphin", "dolphin"],
    ["Drive PSO", "pso"],
    ["Drive any game", "any"]
];

async function drivePlan(d) {
    const phase = Number(d.phase) || 1;
    await d.wait(2500);
    await d.resize(2540, 1224);
    const names = Object.fromEntries(String(await d.host("gamenames")).split(",").map(pair => pair.split("=")));
    names.pso = "PsoBB.exe";                     // the program Now playing times PSO by
    try {
        if (phase === 1) {
            const text = [...PASS_ROUTINES.flatMap(([name, when]) => [`routine\t${name}`, `when\t${when}`, "step\twait\t1"]), "routine\tDrive long", "step\twait\t20", ""].join("\n");
            d.check("D3", "routines set to start with games, written by hand", String(await d.host("write", `routines.txt|${text}`)) === "ok", "not written");
        } else if (phase === 2) {
            await d.section("routines a game starts", () => passGameStarts(d, names));
            await d.section("a game while a routine runs", () => passWhileRunning(d, names));
            await d.section("layouts", () => passLayouts(d, names));
            await d.section("games while minimized", () => passMinimized(d, names));
        } else {
            await d.section("a game running at start", () => passRunningAtStart(d));
        }
    } finally {
        await d.host("steam", "");
        for (const [source, name] of Object.entries(names))
            if (name && !(phase === 2 && source === "retroarch")) await d.host("standin", `stop|${name}`);
        if (phase === 2 && names.retroarch) await d.host("standin", `start|${names.retroarch}|RetroArch`);
    }
    return {};
}

// What Maestro logged since this start, from character `from` on.
const passLogFrom = async (d, from) => String(await d.host("logsince")).slice(from);
const passLogLength = async d => String(await d.host("logsince")).length;

async function passWaitLog(d, from, pattern, ms) {
    const until = Date.now() + ms;
    while (Date.now() < until) {
        const text = await passLogFrom(d, from);
        if (pattern.test(text)) return text;
        await d.wait(500);
    }
    return passLogFrom(d, from);
}

async function passOnGames(d) {
    navigate("games");
    await d.wait(600);
}

// A routine hides Maestro as it starts, and the page skips its polls while
// it's hidden; so once a game's routine is done, Maestro is shown again, as
// Super shows it, before what follows is judged.
async function passStartShown(d, name, title, routine) {
    const from = await passLogLength(d);
    await d.host("standin", `start|${name}|${title}`);
    await passWaitLog(d, from, new RegExp(`Routine finished: ${routine}`), 15000);
    await d.show();
    await d.wait(600);
}

// One game started and stopped, and the routine it should start.
async function passOneGame(d, part, start, stop, routine, source) {
    const from = await passLogLength(d);
    await start();
    const text = await passWaitLog(d, from, new RegExp(`Routine started: ${routine} \\(`), 15000);
    d.check("D3", part, new RegExp(`Routine started: ${routine} \\(`).test(text), (text.match(/Routine started: .*/g) || ["no routine started"]).join("; ").slice(0, 200));
    await passWaitLog(d, from, new RegExp(`Routine finished: ${routine}`), 8000);
    await stop();
    await d.until(() => !gamesState.playing.some(game => game.emulator === source), 12000, "the game to stop").catch(() => false);
    return text;
}

async function passGameStarts(d, names) {
    await d.open("commands", "routines");
    await d.until(() => rtView.loaded, 6000, "the routines").catch(() => false);
    d.check("D3", "the routines set to start with games load", PASS_ROUTINES.every(([name]) => rtView.items.some(item => item.name === name)), `loaded: ${rtView.items.map(item => item.name).join(", ")}`);
    await passOnGames(d);
    const stand = name => [() => d.host("standin", `start|${name}|${name.replace(/\.exe$/i, "")}`), () => d.host("standin", `stop|${name}`)];
    const text = await passOneGame(d, "a Steam game starts its own routine, over Steam's and any game's", () => d.host("steam", PASS_STEAM_GAME), () => d.host("steam", ""), "Drive one Steam game", "steam");
    d.check("D3", "the log names the game", /Routine started: Drive one Steam game \(.+ started\)/.test(text), (text.match(/Routine started: .*/) || [""])[0]);
    await passOneGame(d, "another Steam game starts Steam's routine", () => d.host("steam", PASS_OTHER_STEAM), () => d.host("steam", ""), "Drive Steam", "steam");
    for (const [source, routine, label] of [["retroarch", "Drive RetroArch", "RetroArch"], ["dolphin", "Drive Dolphin", "Dolphin"], ["pso", "Drive PSO", "PSO"], ["pcsx2", "Drive any game", "PCSX2, with no routine of its own,"]]) {
        if (!names[source]) {
            d.needsYou("D3", `${label} starting its routine`, "no program set for it in this copy's settings");
            continue;
        }
        await passOneGame(d, `${label} starts ${source === "pcsx2" ? "any game's routine" : "its routine"}`, ...stand(names[source]), routine, source);
    }
    // Closed and started again, it starts again.
    if (names.dolphin) await passOneGame(d, "a game closed and started again starts its routine again", ...stand(names.dolphin), "Drive Dolphin", "dolphin");
}

async function passWhileRunning(d, names) {
    if (!names.dolphin) return d.needsYou("D3", "a game started while a routine runs", "no program set for Dolphin");
    await passOnGames(d);
    const from = await passLogLength(d);
    runRoutine("Drive long");
    await passWaitLog(d, from, /Routine started: Drive long/, 5000);
    await d.host("standin", `start|${names.dolphin}|Dolphin`);
    const text = await passWaitLog(d, from, /didn't start with/, 15000);
    d.check("D3", "a game started while another routine runs starts nothing, with a line in the log", /Routine “Drive Dolphin” didn't start with .+: “Drive long” is running\./.test(text) && !/Routine started: Drive Dolphin/.test(text), (text.match(/.*(didn't start|Routine started).*/g) || ["nothing"]).join("; ").slice(0, 240));
    send("StopRoutine");
    await d.host("standin", `stop|${names.dolphin}`);
    await d.until(() => !gamesState.playing.some(game => game.emulator === "dolphin"), 12000, "Dolphin to stop").catch(() => false);
}

async function passLayouts(d, names) {
    if (!names.retroarch) return d.needsYou("D1", "the Podium's layout while a game runs", "no program set for RetroArch");
    const original = homeSaved.active;
    let gaming = homeSaved.list.find(entry => entry.gaming);
    if (!gaming) {
        const layout = MaestroHomeLayout.activeLayout(homeSaved);
        useHomeSaved(MaestroHomeLayout.setGaming(MaestroHomeLayout.addSaved(homeSaved, "Drive gaming", layout), "Drive gaming", true));
        chooseHomeLayout(original);
        gaming = homeSaved.list.find(entry => entry.gaming);
    }
    if (!gaming || gaming.name === original) return d.needsYou("D1", "the Podium's layout while a game runs", "the layout in use is the one for games");
    await passOnGames(d);
    await passStartShown(d, names.retroarch, "RetroArch", "Drive RetroArch");
    await d.until(() => homeSaved.active === gaming.name, 15000, "the layout for games").catch(() => false);
    d.check("D1", "a game starting switches the Podium to the layout for games", homeSaved.active === gaming.name, `active "${homeSaved.active}", for games "${gaming.name}"`);
    await d.host("standin", `stop|${names.retroarch}`);
    await d.until(() => homeSaved.active === original, 15000, "the layout before").catch(() => false);
    d.check("D1", "and closing it switches back", homeSaved.active === original, `active "${homeSaved.active}", before "${original}"`);
    await d.wait(4000);                          // the session forgotten before the game starts again
    await passStartShown(d, names.retroarch, "RetroArch", "Drive RetroArch");
    await d.until(() => homeSaved.active === gaming.name, 15000, "the layout for games").catch(() => false);
    chooseHomeLayout(original);
    await d.wait(7000);
    const during = homeSaved.active;
    await d.host("standin", `stop|${names.retroarch}`);
    await d.until(() => !gamesState.playing.length, 15000, "the game to stop").catch(() => false);
    await d.wait(1000);
    d.check("D1", "a layout chosen during a game stays, through the game and after", during === original && homeSaved.active === original, `during "${during}", after "${homeSaved.active}", chosen "${original}"`);
}

async function passMinimized(d, names) {
    if (!names.dolphin) return d.needsYou("D5", "Games while minimized", "no program set for Dolphin");
    await passOnGames(d);
    await passStartShown(d, names.dolphin, "Dolphin", "Drive Dolphin");
    await d.until(() => gamesState.playing.some(game => game.emulator === "dolphin"), 12000, "Dolphin in Now playing").catch(() => false);
    const live = d.spy("renderGamesLive", () => ({ at: Date.now() }));
    await d.host("self", "minimize");
    await d.wait(4000);
    const hidden = document.visibilityState;
    const restored = Date.now();
    await d.host("self", "restore");
    await d.until(() => live.some(reply => reply.at > restored), 5000, "Now playing to carry on").catch(() => false);
    const first = live.find(reply => reply.at > restored);
    const state = `page ${document.visibilityState}, minimized ${windowIsMinimized}, hidden ${windowIsHidden}`;
    if (hidden !== "hidden") d.needsYou("D5", "Games after Maestro was minimized", `minimizing the copy left the page ${hidden}, so this isn't what the item tests`);
    else d.check("D5", "minimized for 4 s with a game running, then restored: Now playing carries on at once", Boolean(first) && first.at - restored < 4000, first ? `${first.at - restored} ms after the restore` : `nothing within 5 s (${state})`);
    await d.host("standin", `stop|${names.dolphin}`);
    await d.until(() => !gamesState.playing.some(game => game.emulator === "dolphin"), 12000, "Dolphin to stop").catch(() => false);
}

async function passRunningAtStart(d) {
    await passOnGames(d);
    await d.until(() => gamesState.playing.some(game => game.emulator === "retroarch"), 12000, "RetroArch in Now playing").catch(() => false);
    const seen = gamesState.playing.some(game => game.emulator === "retroarch");
    await d.wait(8000);
    const text = await passLogFrom(d, 0);
    d.check("D3", "a game already running as Maestro starts is seen, and starts nothing", seen && !/Routine started: /.test(text), `${seen ? "seen" : "not seen"}; ${(text.match(/Routine started: .*/g) || ["no routine started"]).join("; ")}`);
}
