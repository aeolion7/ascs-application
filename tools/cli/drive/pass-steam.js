"use strict";
// maestro drive plan "pass-steam" (2.22.0): Steam's achievements, for real,
// from the copy. The summary is read from Steam's own files on this PC (read
// only: a copy writes nothing outside itself); the Steam view shows it; one
// game's list matches its count; and its icons are fetched from Steam's image
// server, kept in the copy's data\steam-images and drawn (the user approved
// fetching the icons, 2026-12-22, and a copy's live fetches, 2026-11-30).
// Storage then counts the icons. One run.

async function drivePlan(d) {
    await d.wait(2500);
    await d.resize(2540, 1224);
    await d.section("summary", () => passSummary(d));
    await d.section("view", () => passView(d));
    await d.section("list", () => passList(d));
    await d.section("icons", () => passIcons(d));
    await d.section("storage", () => passStorage(d));
    const log = String(await d.host("logsince"));
    const failed = log.match(/.*(Steam achievements: |Steam achievement icon).*/g) || [];
    d.check("S22", "nothing in Maestro's log says Steam's files or icons failed", failed.length === 0, failed.slice(0, 3).join("; "));
    return {};
}

const steamPass = {};

async function passSummary(d) {
    const summaries = d.spy("receiveSteamAchievements", ([data]) => ({ state: data?.state, games: Object.keys(data?.games || {}).length }));
    const started = performance.now();
    navigate("games");
    gamesSections.show("achievements");
    // Maestro's own thread while it reads: round trips to the hook, which
    // answers on that thread, a quarter second apart.
    const trips = [];
    let reading = true;
    const ping = (async () => {
        while (reading) {
            const sent = performance.now();
            await d.host("read", "no-such-file.txt");
            trips.push(performance.now() - sent);
            await d.wait(250);
        }
    })();
    await d.until(() => gamesState.steam.state === "ok" && gamesState.steam.games.size > 0, 120000, "Steam's summary").catch(() => false);
    reading = false;
    await ping;
    const seconds = ((performance.now() - started) / 1000).toFixed(1);
    const sorted = [...trips].sort((a, b) => a - b);
    const longest = Math.round(sorted[sorted.length - 1] || 0);
    d.check("S22", "Maestro answers within half a second all through the first read", trips.length > 0 && longest < 500,
        `${trips.length} round trips, median ${Math.round(sorted[Math.floor(sorted.length / 2)] || 0)} ms, longest ${longest} ms`);
    const ids = [...gamesState.steam.games.keys()];
    const library = new Set(gamesState.items.filter(game => game.emulator === "steam").map(game => game.id));
    const counts = [...gamesState.steam.games.values()];
    d.check("S22", "the summary comes from Steam's files, for library games only, with sane counts",
        ids.length > 0 && ids.every(id => library.has(id)) && counts.every(entry => entry.unlocked <= entry.possible),
        `${ids.length} games in ${seconds} s, ${ids.filter(id => !library.has(id)).length} not in the library, ${summaries.length} summaries sent`);
    steamPass.seconds = seconds;
}

async function passView(d) {
    const steam = document.querySelector('#achievementSources [data-source="steam"]');
    steam?.click();
    await d.wait(400);
    d.check("S22", "the switch shows, and Steam's view draws its summary and columns",
        !$("achievementSources").hidden && steam?.getAttribute("aria-pressed") === "true" && $("achievementsHeading").classList.contains("sr-only")
            && !!document.querySelector("#gamesAchievements .steam-stats") && document.querySelectorAll("#gamesAchievements .ra-progress > li").length > 0,
        `switch ${$("achievementSources").hidden ? "hidden" : "shown"}, rows ${document.querySelectorAll("#gamesAchievements .ra-progress > li").length}`);
}

async function passList(d) {
    // The game with the most unlocked, so its list has icons in colour.
    const [id, entry] = [...gamesState.steam.games.entries()].sort((a, b) => b[1].unlocked - a[1].unlocked)[0] || [];
    steamPass.id = id;
    if (!id) return d.check("S22", "a game's list", "no game to open");
    steamPass.icons = d.spy("handleSteamImage", ([token, data]) => ({ token: String(token ?? ""), jpeg: /^data:image\/jpeg;base64,/.test(String(data ?? "")), length: String(data ?? "").length }));
    const lists = d.spy("receiveSteamGame", ([data]) => ({ id: data?.id, count: Array.isArray(data?.achievements) ? data.achievements.length : -1, error: data?.error || "" }));
    openSteamGame(id);
    await d.until(() => gamesState.steam.lists.has(id) || gamesState.steam.errors.has(id), 60000, "the game's list").catch(() => false);
    const list = gamesState.steam.lists.get(id);
    d.check("S22", "one game's list is read and matches its count in the summary",
        !!list && list.possible === entry.possible && list.unlocked === entry.unlocked && list.updated > 0,
        `${id}: ${list ? `${list.unlocked} of ${list.possible}` : gamesState.steam.errors.get(id) || "nothing"}, summary ${entry.unlocked} of ${entry.possible}, ${lists.length} sent`);
}

async function passIcons(d) {
    const id = steamPass.id;
    if (!id) return d.check("S22", "icons", "no game was opened");
    const icons = steamPass.icons || [];
    await d.until(() => document.querySelectorAll(".ra-browser .steam-image img").length >= 4, 45000, "icons drawn").catch(() => false);
    await d.wait(1500);
    const drawn = document.querySelectorAll(".ra-browser .steam-image img").length;
    const after = String(await d.host("list", "steam-images")).split("/").filter(Boolean);
    const app = id.slice(3);
    const fileFor = token => token.replace(/^s:(\d+)\//, "$1-");
    const mine = icons.filter(icon => icon.token.startsWith(`s:${app}/`));
    const missing = mine.filter(icon => !after.includes(fileFor(icon.token)));
    d.check("S22", "the list's icons are fetched as JPEGs, kept in data\\steam-images and drawn",
        mine.length > 0 && icons.every(icon => icon.jpeg && icon.length < 400000) && missing.length === 0 && drawn > 0,
        `${mine.length} received for ${app} (${icons.length} in all), ${after.length} kept, ${drawn} drawn${missing.length ? `, not kept: ${missing.slice(0, 2).map(icon => icon.token).join(", ")}` : ""}`);
    const tidy = after.every(name => /^[1-9]\d{0,9}-[0-9A-Za-z_-]{1,96}\.jpg$/.test(name));
    d.check("S22", "nothing else is left in the folder (no partial writes)", tidy, after.filter(name => !/\.jpg$/.test(name)).slice(0, 3).join(", "));
}

async function passStorage(d) {
    storageState = null;
    navigate("settings");
    await d.until(() => storageState !== null, 15000, "Storage").catch(() => false);
    await d.wait(300);
    const row = [...$("storageRows").querySelectorAll(".storage-row")].find(item => item.querySelector("strong")?.textContent === "Steam achievement icons");
    const detail = row?.querySelector("small")?.textContent || "";
    d.check("S22", "Storage counts the kept icons against the image cache limit", /^[1-9][\d,]* icons? · .+ of .+$/.test(detail) && !!row?.querySelector(".metric-track"), detail || "no row");
    navigate("games");
}
