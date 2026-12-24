"use strict";
// Games (2.14.3, from app.js): the library and its details, play time,
// controllers and the input tester, achievements, and Setup. games.js has
// the rules.

// ------------------------------------------------------------ games (1.7.0)
// The Games tab. ASCS sends the library (ids, titles, play time; never file
// paths), live status while the tab is open, opt-in cover art as checked
// data URIs, and RetroAchievements responses as plain strings parsed by
// ASCSGames. Playing a game sends only its id back.

const Games = globalThis.ASCSGames;
const COVER_PATTERN = /^data:image\/(png|jpeg);base64,[A-Za-z0-9+/=]+$/;
const gamesState = {
    items: [], loaded: false, filter: "all", sort: "recent", query: "",
    covers: new Map(), requested: new Set(), coversEnabled: false, coversAhead: false,
    openId: "", details: new Map(), pads: [], renaming: "", tester: null, testerTimer: null, testerBuilt: "",
    ra: { state: "", summary: "", recent: "", message: "", updatedAt: 0,
        // 1.9.0, the achievement browser: games by RetroAchievements ID (raw
        // replies), the open one, its filter and sort, and recent unlocks.
        games: new Map(), gameErrors: new Map(), asked: new Set(), openGame: 0, filter: "all", sort: "order",
        unlocks: "", unlocksError: "", unlocksOpen: false, unlockPage: 0,
        // 1.11.0, the site badges: the raw reply, and the tab showing.
        awards: "", awardsError: "", awardsAsked: false, awardsTab: "all",
        // 2.20.0, each game's time on all devices: the games played there, the
        // library's matches to them, the times kept (id -> { seconds, at }),
        // and what this run has asked for (id -> when it was last played, as
        // known when asked); the recently played list's times (id -> ms) and
        // the reply they came from; Sync now's state, and whether Setup
        // says RetroAchievements is set up.
        completion: [], matches: null, times: new Map(), timesAsked: false, timeAsked: new Map(), timeSentAt: 0,
        played: new Map(), playedFrom: "",
        sync: { state: "idle", done: 0, total: 0, synced: 0, message: "" }, setupReady: false },
    raImages: new Map(), raRequested: new Set(),
    // 2.20.0: Play Time by program or by day, and the play log's last days;
    // its bars split within each program, or on one scale (Games › Setup).
    playTimeView: "programs", playLog: null, playLogAskedAt: 0, playLogBasis: "", playTimeBars: "split",
    liveTimer: null, runningTimer: null, playing: [], nowTimer: null, detailsAsked: new Set(),
    // 2.22.0: the game Next Up was last drawn for (steamview.js has Steam's state).
    nextUpFor: null
};

// Games' sections. Library, Achievements and (2.9.0) Consoles draw only while they show, so
// nothing is rebuilt, or fetched for them, until you open them.
const gamesSections = MaestroSections.create($("gamesTabs"), {
    onChange(section) {
        if (section !== "controllers") closeControllerTester();
        if (section === "library") renderLibrary();
        if (section === "achievements") renderAchievements();
        if (section === "setup") send("GetGameSettings");
        if (section === "consoles") {
            send("GetConsoles", "refresh");
            renderConsoles();
        }
        updateSaveStatus();
        window.scrollTo(0, 0);
    }
});

function gameMonogram(game) {
    const words = Games.displayTitle(game.title).split(/\s+/).filter(word => /^[\p{L}\p{N}]/u.test(word));
    return (words.slice(0, 2).map(word => [...word][0]).join("") || "?").toUpperCase();
}

function gameCover(game, className) {
    const holder = document.createElement("span");
    holder.className = `game-cover ${className}`;
    holder.dataset.emulator = game.emulator;
    holder.dataset.gameId = game.id;
    holder.classList.toggle("is-angled", game.coverAngled === true);
    const data = gamesState.covers.get(game.id);
    if (data) {
        const image = document.createElement("img");
        image.src = data;
        image.alt = "";
        image.decoding = "async";
        holder.append(image);
    } else {
        const initials = document.createElement("b");
        initials.textContent = gameMonogram(game);
        holder.append(initials);
    }
    return holder;
}

// Games asks for covers while it's open, or ahead of time once Maestro has
// prepared its pages (2.2.0).
function coversWanted() {
    return gamesState.coversAhead || $("games").classList.contains("active");
}

function requestCovers(games) {
    if (!gamesState.coversEnabled) return;
    const wanted = games.filter(game => game.cover && !gamesState.covers.has(game.id) && !gamesState.requested.has(game.id))
        .slice(0, 40).map(game => game.id);
    if (!wanted.length) return;
    wanted.forEach(id => gamesState.requested.add(id));
    send("GetCovers", wanted.join(","));
}

function handleCoverMessage(id, data) {
    if (!COVER_PATTERN.test(data) || data.length > 2200000) return;
    if (!gamesState.items.some(game => game.id === id)) return;
    gamesState.covers.set(id, data);
    document.querySelectorAll(".game-cover").forEach(holder => {
        if (holder.dataset.gameId !== id || holder.querySelector("img")) return;
        const image = document.createElement("img");
        image.src = data;
        image.alt = "";
        holder.replaceChildren(image);
    });
    // Now playing's backdrop comes from the same cover.
    if ((gamesState.playing || []).some(item => Games.matchPlayingGame(gamesState.items, item)?.id === id)) renderNowPlaying();
}

function gameMeta(game, parts) {
    return parts.map(part => ({
        emulator: Games.EMULATORS[game.emulator] || "",
        system: Games.systemName(game.system),
        time: game.seconds ? Games.formatDuration(game.seconds) : "",
        last: Games.formatLastPlayed(game.last)
    })[part]).filter(Boolean).join(" · ");
}

function playGame(game) {
    if (!game.launchable) return;
    send("LaunchGame", game.id);
    showNotice(game.installed === false
        ? `Opening Steam to install ${Games.displayTitle(game.title)}…`
        : `Starting ${Games.displayTitle(game.title)}…`);
}

function recentGames() {
    return Games.sortGames(gamesState.items.filter(game => game.launchable && game.installed !== false && game.last), "recent");
}

function gameTile(game) {
    const tile = document.createElement("button");
    tile.type = "button";
    tile.className = "game-tile";
    tile.title = `Play ${game.title}`;
    const name = document.createElement("strong");
    name.textContent = Games.displayTitle(game.title);
    const meta = document.createElement("small");
    meta.textContent = gameMeta(game, ["emulator", "last"]);
    const time = document.createElement("small");
    time.className = "game-tile-time";
    time.textContent = game.seconds ? Games.formatDuration(game.seconds) : "Not timed";
    tile.append(gameCover(game, "game-cover-tile"), name, meta, time);
    tile.addEventListener("click", () => playGame(game));
    return tile;
}

const GAMES_CONTINUE_ROWS = 5;     // what fits its module without scrolling

function continueRow(game) {
    const row = element("li", "game-line");
    const copy = element("span", "game-line-copy");
    const name = element("strong", "", Games.displayTitle(game.title));
    name.title = game.title;
    copy.append(name, element("small", "", gameMeta(game, ["emulator", "last"])));
    row.append(gameCover(game, "game-cover-thumb"), copy, playButton(game, "secondary"));
    return row;
}

// Play Time (2.20.0) shows each program's total, or the last 14 days from
// Maestro's own play log; the switch is in its heading, so neither view
// changes the module's height. Its words are short (2.21.0), so the heading
// keeps one line in the column beside the game.
const PLAY_TIME_VIEWS = [["programs", "Programs"], ["days", "14 days"]];

function playTimeHead() {
    const head = element("div", "module-head");
    const heading = element("h2", "", "Play Time");
    heading.id = "gamesTotalsTitle";
    const views = element("div", "play-time-views");
    views.setAttribute("role", "group");
    views.setAttribute("aria-label", "Show");
    PLAY_TIME_VIEWS.forEach(([id, label]) => {
        const button = element("button", "ra-award-tab", label);
        button.type = "button";
        button.setAttribute("aria-pressed", String(gamesState.playTimeView === id));
        button.addEventListener("click", () => {
            if (gamesState.playTimeView === id) return;
            gamesState.playTimeView = id;
            if (id === "days") askPlayLog(true);
            renderPlayTime();
        });
        views.append(button);
    });
    head.append(heading, views);
    return head;
}

// How Play Time's bars are drawn (2.20.0), kept on this PC: "split", each
// program's bar full width and split between this PC and other devices, or
// "scale", every bar on one scale so their lengths compare.
const PLAY_TIME_BARS_KEY = "maestro.playTimeBars";
function readPlayTimeBars() {
    let kept = null;
    try { kept = localStorage.getItem(PLAY_TIME_BARS_KEY); } catch { /* the default */ }
    return kept === "scale" ? "scale" : "split";
}
gamesState.playTimeBars = readPlayTimeBars();

function setPlayTimeBars(mode) {
    if (mode !== "split" && mode !== "scale") return;
    gamesState.playTimeBars = mode;
    try { localStorage.setItem(PLAY_TIME_BARS_KEY, mode); } catch { /* not kept */ }
    renderPlayTime();
}

let playTimeShown = NaN;
function renderPlayTime() {
    const panel = $("gamesTotals");
    const head = playTimeHead();
    if (gamesState.playTimeView === "days") {
        panel.replaceChildren(head, playDaysChart());
        return;
    }
    const totals = Games.totalsByEmulator(gamesState.items).filter(total => total.seconds > 0);
    if (!totals.length) {
        panel.replaceChildren(head, (gamesState.loaded ? element("p", "module-empty", "No play time recorded yet.") : placeholder("meters")));
        return;
    }
    // 2.20.0: each program's time on every device, one bar split between this
    // PC (solid) and other devices (pale). Steam's own time counts every device
    // without saying which, so its bar is striped. With no other device's time
    // known there's nothing to split, and the bars are on one scale as before.
    const everywhere = Games.allDeviceTotals(gamesState.items, raKeptSeconds);
    // Games played on RetroAchievements and not here have a row of their own.
    const elsewhere = gamesState.ra.completion.length
        ? Games.otherDeviceGames(gamesState.ra.completion, raMatches(), gamesState.ra.times) : { games: 0, seconds: 0 };
    const known = Object.values(everywhere).some(entry => entry.known > 0) || elsewhere.games > 0;
    const all = totals.reduce((sum, total) => sum + everywhere[total.emulator].seconds, 0) + elsewhere.seconds;
    const max = Math.max(1, elsewhere.seconds, ...totals.map(total => everywhere[total.emulator].seconds));
    const ownScale = known && gamesState.playTimeBars === "split";
    const rows = element("div", "sys-rows");
    totals.forEach(total => {
        const entry = everywhere[total.emulator];
        const unknown = known && total.emulator === "steam";
        const row = element("div", "sys-row");
        const line = element("div", "sys-line");
        const detail = unknown ? `Steam's own time, every device together: ${Games.formatDuration(entry.seconds)}`
            : known ? splitText(entry) : "";
        line.append(element("span", "sys-name", Games.EMULATORS[total.emulator]),
            element("span", "sys-note", `${total.games} game${total.games === 1 ? "" : "s"}`),
            element("span", "sys-value", Games.formatDuration(entry.seconds)));
        if (detail) {
            row.title = detail;
            line.append(element("span", "sr-only", detail));
        }
        row.append(line, splitBar(entry, ownScale ? entry.seconds : max, { unknown }));
        rows.append(row);
    });
    if (elsewhere.games) {
        const row = element("div", "sys-row");
        const line = element("div", "sys-line");
        const detail = `Games played only on other devices, as RetroAchievements recorded: ${Games.formatDuration(elsewhere.seconds)}`;
        line.append(element("span", "sys-name", "Other devices only"),
            element("span", "sys-note", `${elsewhere.games} game${elsewhere.games === 1 ? "" : "s"}`),
            element("span", "sys-value", Games.formatDuration(elsewhere.seconds)),
            element("span", "sr-only", detail));
        row.title = detail;
        row.append(line, splitBar({ here: 0, other: elsewhere.seconds }, ownScale ? elsewhere.seconds : max));
        rows.append(row);
    }
    // The total counts to its new value when it changes in view (2.2.0).
    const total = element("strong", "games-total");
    total.dataset.countValue = String(playTimeShown);
    const line = element("div", "games-total-line");
    line.append(total);
    if (known) line.append(playTimeKey(everywhere, elsewhere.seconds));
    panel.replaceChildren(head, line, rows);
    countTo(total, all, Games.formatDuration);
    playTimeShown = all;
}

// Beside the total, what the bars' parts are (2.20.0), with the hours of each
// in its tooltip; `elsewhere` is the time of games played only on other devices.
function playTimeKey(everywhere, elsewhere = 0) {
    const entries = Object.values(everywhere);
    const sum = field => entries.filter(entry => entry.emulator !== "steam").reduce((total, entry) => total + entry[field], 0);
    const key = element("span", "time-key");
    const part = (className, label, tip) => {
        const item = element("span", className);
        item.append(element("i"), document.createTextNode(label));
        item.title = tip;
        key.append(item);
    };
    part("time-key-here", "This PC", `On this PC: ${Games.formatDuration(sum("here"))}`);
    part("time-key-other", "Other devices", `On other devices, as RetroAchievements recorded: ${Games.formatDuration(sum("other") + elsewhere)}`);
    if (everywhere.steam?.seconds) part("time-key-unknown", "Device unknown", `Steam's own time counts every device together: ${Games.formatDuration(everywhere.steam.seconds)}`);
    return key;
}

// ---- the activity chart (2.20.0): play per day over the last 14 days, from
// Maestro's own play log. One bar a day on one scale; each bar's tooltip has
// the day, its total and its games, and the chart reads as a list to a screen
// reader. It keeps the module's height: the bars take the room left.
function askPlayLog(force = false) {
    const basis = JSON.stringify((gamesState.playing || []).map(item => [item.emulator, item.title, item.since]));
    const stale = Date.now() - gamesState.playLogAskedAt > 60000;
    if (!force && !stale && basis === gamesState.playLogBasis) return;
    gamesState.playLogBasis = basis;
    gamesState.playLogAskedAt = Date.now();
    send("GetPlayLog");
}

function playDaysChart() {
    const box = element("div", "play-days");
    const log = gamesState.playLog;
    if (!log) {
        box.append(placeholder("meters"));
        return box;
    }
    const now = new Date(log.now * 1000);
    const days = Games.playDays(log.sessions, now);
    const max = Math.max(...days.map(day => day.seconds));
    const total = days.reduce((sum, day) => sum + day.seconds, 0);
    const since = log.first ? new Date(log.first * 1000) : null;
    const dayText = date => date.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
    const summary = element("p", "play-days-summary");
    summary.append(element("strong", "", Games.formatDuration(total)), document.createTextNode(" in 14 days"));
    const caption = !since ? "Maestro records each session from now on"
        : since > days[0].start ? `Recorded by Maestro since ${since.toLocaleDateString("en-US", { month: "short", day: "numeric" })}`
            : "Recorded by Maestro";
    summary.append(element("small", "", caption));
    const bars = element("ol", "play-days-bars");
    bars.setAttribute("aria-label", "Play per day, oldest first");
    days.forEach((day, index) => {
        const item = element("li", "play-day");
        const games = day.games.slice(0, 3).map(game => `${game.title} ${Games.formatDuration(game.seconds)}`);
        const more = day.games.length > 3 ? `, and ${day.games.length - 3} more` : "";
        item.title = `${dayText(day.start)}: ${day.seconds ? Games.formatDuration(day.seconds) : "no play"}${games.length ? `\n${games.join("\n")}${more}` : ""}`;
        item.setAttribute("aria-label", item.title.replace(/\n/g, "; "));
        const bar = element("span", "play-day-bar");
        if (day.seconds) bar.style.height = `${Math.max(3, Math.round(day.seconds / max * 100))}%`;
        else bar.classList.add("is-empty");
        const label = element("small", "play-day-label", day.start.toLocaleDateString("en-US", { weekday: "narrow" }));
        item.classList.toggle("is-today", index === days.length - 1);
        item.append(bar, label);
        bars.append(item);
    });
    box.append(summary, bars);
    return box;
}

// Continue Playing on Games (2.21.0): the games played before the one Now
// Playing shows beside it, which it would otherwise list again.
let continueAfter = null;
function renderGamesContinue(shown = Games.nowShown(gamesState.items, gamesState.playing)) {
    continueAfter = (shown.game || shown.last)?.id || "";
    const recent = Games.gamesBefore(gamesState.items, continueAfter, GAMES_CONTINUE_ROWS);
    $("gamesContinue").replaceChildren(...recent.map(continueRow));
    if (!recent.length) {
        $("gamesContinue").append(!gamesState.loaded ? placeholderItem("list")
            : element("li", "module-empty", continueAfter ? "Games you played before this one appear here." : "No recent games yet. Games you play in RetroArch, Dolphin, or PCSX2 appear here."));
    }
    return recent;
}

function renderGames() {
    if (!Games) return;
    keepGameNoteFocus();
    const shown = Games.nowShown(gamesState.items, gamesState.playing);
    const recent = renderGamesContinue(shown);
    renderPlayTime();
    if (gamesSections.current() === "library") renderLibrary();
    // Now Playing's game too, which Continue Playing leaves out (2.21.0).
    if (coversWanted()) requestCovers([shown.game || shown.last, ...recent].filter(Boolean));
    renderHomeContinue();
}

function renderLibrary() {
    if (!Games) return;
    const items = gamesState.items;
    const visible = Games.sortGames(Games.filterGames(items, gamesState.query, gamesState.filter), gamesState.sort, shownSeconds);
    const shown = visible.slice(0, 300);
    if (!items.some(game => game.id === gamesState.openId) && shown[0]) gamesState.openId = shown[0].id;
    if (gamesState.openId) askGameDetails(gamesState.openId);
    // 2.21.0: named columns, and each game's achievements, read once a render.
    const achievements = shownAchievements(shown);
    $("gamesLibrary").replaceChildren(...(gamesState.loaded && shown.length ? [libraryHead(achievements)] : []),
        ...shown.map(game => libraryRow(game, achievements)));
    if (!gamesState.loaded) $("gamesLibrary").append(placeholderItem("list", 8));
    $("gamesMeta").textContent = !gamesState.loaded ? ""
        : !items.length ? "No play time found yet. Check the programs in Games › Setup."
            : !visible.length ? "No games match."
                : `${visible.length} game${visible.length === 1 ? "" : "s"}${visible.length > shown.length ? ` (showing ${shown.length})` : ""}`;
    renderGameDetail();
    if (coversWanted()) requestCovers(shown.slice(0, 40));
}

function renderGamesLive(data) {
    gamesState.playing = (Array.isArray(data.playing) ? data.playing : []).slice(0, 3)
        .filter(item => item && typeof item === "object" && typeof item.emulator === "string")
        .map(item => ({
            emulator: item.emulator,
            title: typeof item.title === "string" ? item.title : "",
            id: typeof item.id === "string" && /^st:\d{1,10}$/.test(item.id) ? item.id : "",
            since: Number.isFinite(item.since) && item.since > 0 ? item.since : 0
        }));
    renderNowPlaying();
    tickNowPlaying();

    renderControllers(Array.isArray(data.controllers) ? data.controllers : []);
    renderHomeControllers();
    updateRaTimestamp();

    if (data.apps && typeof data.apps === "object") setRunningApps(data.apps);
    gameNotesLiveArrived();
    globalThis.homeLayoutsFollowGames?.(gamesState.playing.length > 0);
    // 2.20.0: on this look, while Games shows, one game's time on all devices,
    // and the activity chart's days when it shows.
    if (pageSeen() && $("games").classList.contains("active")) {
        pumpRaTimes();
        if (gamesState.playTimeView === "days") askPlayLog();
    }
}

// ---- each game's time on all devices (2.20.0)
// RetroAchievements' list of the games played (asked once a run; Maestro asks
// the site at most once a day) matches the library's games to theirs. Then,
// on Games' look every 3 seconds while it shows, one game's time is asked at
// most every 5 seconds: one never asked, or played since, here or where
// RetroAchievements saw it; the library's most recently played first, then
// the games its recently played list has that aren't in the library. Only
// its seconds come back. Sync now asks for the rest, and the look waits while
// it runs. The Podium shows what's kept, and asks only for its Now Playing
// game's record (2.19.0).
function raMatches() {
    gamesState.ra.matches ||= Games.matchRaIds(gamesState.items, gamesState.ra.completion);
    return gamesState.ra.matches;
}

// RetroAchievements' time for a library game, as kept; 0 when there's none.
// Steam's own time already counts every device.
function raKeptSeconds(game) {
    if (!game || game.emulator === "steam") return 0;
    const id = gamesState.ra.completion.length ? raMatches().get(game.id) : 0;
    return id ? gamesState.ra.times.get(id)?.seconds || 0 : 0;
}

// The same, from the game's record when it's here (it's newer), else as kept.
function raAllSeconds(game, record) {
    if (!game || game.emulator === "steam") return 0;
    return record?.playtime || raKeptSeconds(game);
}

// A library game's time as shown: on every device where it's known.
const shownSeconds = game => Games.splitTime(game.seconds, raKeptSeconds(game)).total;

// A time split between this PC and other devices, as one bar: the solid part
// this PC, the pale part other devices, out of `scale` (its full length).
// `unknown` stripes it, for Steam's time, which doesn't say where. The bar is
// drawn only: what it shows is in its holder's text or tooltip.
function splitBar(split, scale, { unknown = false } = {}) {
    const bar = element("span", `time-split${unknown ? " is-unknown" : ""}`);
    bar.setAttribute("aria-hidden", "true");
    [["time-split-here", split.here], ["time-split-other", split.other]].forEach(([className, seconds]) => {
        if (!seconds) return;
        const part = element("b", className);
        const share = Math.min(100, seconds / Math.max(1, scale) * 100);
        // The second part gives up the 2 px gap, so a full bar ends rounded.
        part.style.width = bar.childElementCount ? `calc(${share}% - 2px)` : `${share}%`;
        bar.append(part);
    });
    return bar;
}

function splitText(split) {
    return `This PC ${Games.formatDuration(split.here)} · Other devices ${split.other ? Games.formatDuration(split.other) : "none"}`;
}

// The recently played list's times, read again only when the reply changes.
function raPlayed() {
    const ra = gamesState.ra;
    if (ra.playedFrom !== ra.recent) {
        ra.played = Games.raRecentPlayed(ra.recent);
        ra.playedFrom = ra.recent;
    }
    return ra.played;
}

const raSyncBusy = () => ["listing", "running", "stopping"].includes(gamesState.ra.sync.state);

function pumpRaTimes() {
    const ra = gamesState.ra;
    if (ra.state !== "ok" || !gamesState.loaded) return;
    if (!ra.timesAsked) {
        ra.timesAsked = true;
        send("GetRaPlaytimes");
        send("GetRaCompletion");
        return;
    }
    if (!ra.completion.length || raSyncBusy() || Date.now() - ra.timeSentAt < 5000) return;
    const matches = raMatches();
    const played = raPlayed();
    const candidates = [];
    Games.sortGames(gamesState.items, "recent").forEach(game => {
        const id = matches.get(game.id);
        if (id) candidates.push({ id, game });
    });
    const mine = new Set(candidates.map(entry => entry.id));
    played.forEach((at, id) => {
        if (!mine.has(id)) candidates.push({ id, game: null });
    });
    // A game is asked once for each time it's known to have been played, so
    // one that couldn't be had waits until it's played again.
    const basis = entry => Math.max(Games.parseLocal(entry.game?.last)?.getTime() ?? 0, played.get(entry.id) || 0);
    const due = candidates.find(entry => !(ra.timeAsked.get(entry.id) >= basis(entry))
        && Games.raTimeDue(ra.times.get(entry.id), entry.game, played.get(entry.id)));
    if (!due) return;
    ra.timeAsked.set(due.id, basis(due));
    ra.timeSentAt = Date.now();
    send("GetRaPlaytime", String(due.id));
}

// A game's time has come: Play Time alone shows a game the library hasn't.
function raTimeArrived(id) {
    const ra = gamesState.ra;
    if (ra.completion.length && ![...raMatches().values()].includes(id)) renderPlayTime();
    else raTimesChanged();
}

// Sync now's row in Games › Setup › RetroAchievements (2.20.0). Its line
// keeps two lines' room, so the module doesn't change height as it goes.
function renderRaSync() {
    const sync = gamesState.ra.sync;
    const busy = raSyncBusy();
    const button = $("raSync");
    button.textContent = busy ? "Stop" : "Sync now";
    button.disabled = sync.state === "stopping" || (!busy && !gamesState.ra.setupReady);
    const when = sync.synced
        ? new Date(sync.synced * 1000).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })
        : "";
    $("raSyncText").textContent = Games.raSyncText(sync, when);
}

// A game's time has come (or couldn't be had): what shows it is drawn again.
function raTimesChanged() {
    renderGames();
    renderNowPlaying();
}

// Now playing, drawn by drawNowPlaying (homeview.js) here and on Home. The notes
// box stays outside the panel that redraws itself.
function renderNowPlaying() {
    renderHomeNow();
    renderGamesNow();
    const shown = Games.nowShown(gamesState.items, gamesState.playing);
    const { lead, game, last } = shown;
    if (lead) {
        const name = lead.emulator === "steam" || lead.emulator === "pso" ? lead.title : Games.gameFromWindowTitle(lead.emulator, lead.title);
        syncNowPlayingNotes(game?.title || name);
    } else {
        syncNowPlayingNotes(last?.title || "");
    }
    // 2.21.0: another game shown, so Continue Playing lists the games before it.
    if (continueAfter !== null && ((game || last)?.id || "") !== continueAfter) {
        const recent = renderGamesContinue(shown);
        if (coversWanted()) requestCovers(recent);
    }
    // 2.22.0: Next Up follows the game shown, a Steam game's being its own.
    if (((game || last)?.id || "") !== gamesState.nextUpFor) renderGamesNextUp();
    markNextUpGame(shown);
}

// Next Up names its game only when it isn't the one Now Playing shows above it
// (2.21.0): RetroAchievements' last game can be another, such as while a Steam
// game runs.
function markNextUpGame(shown = Games.nowShown(gamesState.items, gamesState.playing)) {
    const line = $("gamesNextUp").querySelector(".games-next-game");
    if (line) line.hidden = Games.raTitleKey(shown.title) === line.dataset.key;
}

function tickNowPlaying() {
    const clocks = document.querySelectorAll("#gamesNow .now-session, #homeNow .now-session");
    clocks.forEach(clock => {
        const since = Number(clock.dataset.since);
        clock.textContent = since ? Games.formatClock(Date.now() / 1000 - since) : "Just started";
    });
    // A clock on a page that's open, in a window that's showing.
    const running = pageSeen() && ($("games").classList.contains("active") || $("home").classList.contains("active"));
    if (running && clocks.length && gamesState.nowTimer === null) gamesState.nowTimer = setInterval(tickNowPlaying, 1000);
    if ((!running || !clocks.length) && gamesState.nowTimer !== null) {
        clearInterval(gamesState.nowTimer);
        gamesState.nowTimer = null;
    }
}

function setRunningApps(apps) {
    const next = {};
    ["pso", "retroarch", "dolphin", "pcsx2"].forEach(name => { next[name] = apps[name] === true; });
    const changed = JSON.stringify(next) !== JSON.stringify(runningApps);
    runningApps = next;
    if (changed && $("commands").classList.contains("active")) renderKeymap();
}

// ---- library rows and their details panels (1.7.0)
// Clicking a row opens a panel beneath it; one is open at a time. Details
// that need ASCS (core, serial, file name and size) are asked for once.

// A day alone (2.20.0: Dolphin's cache gives no time) shows as one.
function formatExactPlayed(iso) {
    const date = Games.parseLocal(iso);
    return date
        ? date.toLocaleString("en-US", { weekday: "short", month: "short", day: "numeric", year: "numeric",
            ...(String(iso).includes("T") ? { hour: "numeric", minute: "2-digit" } : {}) })
        : "";
}

function raProgressFor(game) {
    if (!gamesState.ra.summary && !gamesState.ra.recent) return null;
    const key = Games.raTitleKey(game.title);
    return Games.parseRetroAchievements(gamesState.ra.summary, gamesState.ra.recent).games
        .find(entry => Games.raTitleKey(entry.title) === key) || null;
}

function askGameDetails(id) {
    if (gamesState.details.has(id) || gamesState.detailsAsked.has(id)) return;
    gamesState.detailsAsked.add(id);
    send("GetGameDetails", id);
}

// The list stays put, with the focus on its row; only the panel beside it redraws.
function selectGame(id) {
    gamesState.openId = id;
    askGameDetails(id);
    document.querySelectorAll(".game-row-item").forEach(row => {
        const on = row.dataset.gameId === id;
        row.classList.toggle("is-open", on);
        row.querySelector(".game-row-toggle").setAttribute("aria-pressed", String(on));
    });
    renderGameDetail();
}

// ---- the Library's columns (2.21.0)
// Each shown game's RetroAchievements progress and (2.22.0) Steam's, or null
// when neither has any, which leaves the column out.
function shownAchievements(games) {
    const ra = gamesState.ra;
    const steam = steamReady();
    if (ra.state !== "ok" && !steam) return null;
    const recent = ra.state === "ok" && (ra.summary || ra.recent) ? Games.parseRetroAchievements(ra.summary, ra.recent).games : [];
    const found = ra.state === "ok" ? Games.libraryAchievements(games, ra.completion, recent, ra.completion.length ? raMatches() : null) : new Map();
    if (steam) Games.steamLibraryAchievements(games, gamesState.steam.games).forEach((progress, id) => found.set(id, progress));
    return found;
}

// What the columns hold, over the rows and lined up with them; each row's
// cells say it again to a screen reader, so the heads are hidden from one.
function libraryHead(achievements) {
    const head = element("li", `game-row-head${achievements ? " has-achievements" : ""}`);
    head.setAttribute("aria-hidden", "true");
    head.append(element("span"), ...(achievements ? [element("span", "", "Achievements")] : []),
        element("span", "", "Time played"), element("span", "", "Last played"), element("span"));
    return head;
}

// A game's achievements as its time is shown beside it: how many of how many
// (Mastered, in gold, when all are in hardcore) over a thin bar. A game with
// none keeps the bar's room, so every figure sits on the same line.
function libraryProgress(progress) {
    const cell = element("span", "game-row-ra");
    if (!progress) {
        cell.append(element("span", "", "—"), element("span", "sr-only", ", no achievements tracked"), element("span", "ra-bar is-blank"));
        return cell;
    }
    // 2.22.0: a Steam game's, Perfect once all are in, with no hardcore.
    cell.append(element("span", progress.mastered ? "is-mastered" : "", progress.mastered ? (progress.steam ? "Perfect" : "Mastered") : `${progress.achieved} of ${progress.possible}`),
        progress.steam ? steamBar(progress) : raProgressBar(progress.possible, progress.achieved, progress.hardcore, progress.mastered));
    cell.title = progress.steam ? `${progress.achieved} of ${progress.possible} Steam achievements`
        : `${progress.achieved} of ${progress.possible} achievements, ${progress.hardcore} in hardcore`;
    cell.append(element("span", "sr-only", `, ${cell.title}`));
    return cell;
}

function libraryRow(game, achievements) {
    const open = gamesState.openId === game.id;
    const row = element("li", `game-row-item${open ? " is-open" : ""}`);
    row.dataset.gameId = game.id;
    const main = element("div", "game-row");
    const toggle = element("button", "game-row-toggle");
    toggle.type = "button";
    toggle.setAttribute("aria-pressed", String(open));
    toggle.title = "Show details";
    const copy = element("span", "game-row-copy");
    copy.append(element("strong", "", Games.displayTitle(game.title)), element("small", "", gameMeta(game, ["emulator", "system"])));
    toggle.append(gameCover(game, "game-cover-thumb"), copy);
    toggle.addEventListener("click", () => selectGame(game.id));
    // 2.20.0: the time on every device, and under it its split, where
    // RetroAchievements timed the game; elsewhere the bar's room is kept, so
    // the times line up.
    const kept = raKeptSeconds(game);
    const split = Games.splitTime(game.seconds, kept);
    const time = element("span", "game-row-time", split.total ? Games.formatDuration(split.total) : "—");
    if (kept) {
        time.title = splitText(split);
        time.append(element("span", "sr-only", `, ${time.title}`), splitBar(split, split.total));
    } else time.append(element("span", "time-split is-blank"));
    const last = element("span", "game-row-last", Games.formatLastPlayed(game.last) || "—");
    main.classList.toggle("has-achievements", Boolean(achievements));
    main.append(toggle, ...(achievements ? [libraryProgress(achievements.get(game.id))] : []), time, last, playButton(game, "secondary"));
    row.append(main);
    return row;
}

function playButton(game, className) {
    const installed = game.installed !== false;
    const play = element("button", className, installed ? "Play" : "Install");
    play.type = "button";
    play.disabled = !game.launchable;
    play.title = !game.launchable ? "Maestro doesn't know where this game is stored"
        : installed ? `Play ${game.title}` : `Opens Steam's install prompt for ${game.title}`;
    setIconWord(play, installed ? "play" : "download", installed ? "Play" : "Install");
    play.addEventListener("click", () => playGame(game));
    return play;
}

function renderGameDetail() {
    const panel = $("gameDetail");
    const game = gamesState.items.find(item => item.id === gamesState.openId);
    panel.hidden = !game;
    keepGameNoteFocus();
    if (!game) {
        panel.replaceChildren();
        return;
    }
    if (coversWanted()) requestCovers([game]);
    askRaRecord(raProgressFor(game), game);
    panel.replaceChildren(gameDetailsPanel(game));
}

// A game's RetroAchievements record has come (2.19.0): the open game's panel
// shows its time on every device.
function gameRecordArrived(id) {
    const game = gamesState.items.find(item => item.id === gamesState.openId);
    if (game && raProgressFor(game)?.id === id) renderGameDetail();
}

function gameDetailsPanel(game) {
    const panel = element("div", "game-details");
    const top = element("div", "game-details-top");
    const body = element("div", "game-details-body");
    body.append(element("h2", "", game.title));
    const facts = element("dl", "game-facts");
    const fact = (label, value) => {
        if (!value) return;
        facts.append(element("dt", "", label), element("dd", "", value));
    };
    fact("Played on", [Games.EMULATORS[game.emulator], Games.systemName(game.system)].filter(Boolean).join(" · "));
    // RetroAchievements' time from every device (2.19.0), and this PC's: one
    // time, with its split drawn and written (2.20.0).
    const progress = achievementProgressFor(game);
    const { here, all } = Games.playTimes(game, raAllSeconds(game, raGameRecord(progress)));
    if (all) {
        const split = Games.splitTime(here, all);
        const value = element("dd", "game-time-split");
        const top = element("span", "game-time-top");
        top.append(element("strong", "", Games.formatDuration(split.total)), splitBar(split, split.total));
        value.append(top, element("small", "", `${here ? Games.formatDuration(here) : "Not timed"} on this PC · ${split.other ? Games.formatDuration(split.other) : "none"} on other devices`));
        facts.append(element("dt", "", "Play time"), value);
    } else fact("Play time", here ? Games.formatDuration(here) : "Not timed");
    if (game.plays) fact("Sessions", String(game.plays));
    fact("Last played", formatExactPlayed(game.last) || "Unknown");
    const extra = gamesState.details.get(game.id);
    if (extra) extra.fields.forEach(([label, value]) => fact(label, value));
    else {
        const waiting = element("dd");
        waiting.append(placeholder("inline"));
        facts.append(element("dt", "", "Details"), waiting);
    }
    if (progress && progress.possible) {
        fact("Achievements", `${progress.achieved} of ${progress.possible} (${progress.percent}%)${progress.mastered ? (progress.steam ? " · perfect" : " · mastered") : ""}`);
    }
    body.append(facts);
    top.append(gameCover(game, "game-cover-detail"), body);
    panel.append(top);
    const actions = element("div", "game-details-actions");
    actions.append(playButton(game, "primary"));
    if (extra?.canShow) {
        const show = element("button", "secondary", extra.showLabel || "Show file");
        show.type = "button";
        show.addEventListener("click", () => send("ShowGameFile", game.id));
        actions.append(show);
    }
    panel.append(actions);
    const notes = gameNotesBox("library", game.title);
    if (notes) panel.append(notes);
    return panel;
}

// ---- controllers: names, details, rename, and the input tester

const XINPUT_BUTTONS = [
    [0x1000, "A"], [0x2000, "B"], [0x4000, "X"], [0x8000, "Y"], [0x0100, "LB"], [0x0200, "RB"],
    [0x0020, "Back"], [0x0010, "Start"], [0x0040, "LS"], [0x0080, "RS"],
    [0x0001, "↑"], [0x0002, "↓"], [0x0004, "←"], [0x0008, "→"]
];

function powerText(power) {
    return power === "wired" ? "Wired"
        : power === "receiver" ? "Battery not reported through the receiver"
            : power === "unreported" ? "Battery not reported in this mode"
            : ["full", "medium", "low", "empty"].includes(power) ? `Battery ${power}` : "";
}

function renderControllers(pads) {
    gamesState.pads = pads;
    const card = $("gamesControllers");
    // Asked for every 3 seconds: unchanged, the page keeps its focus.
    const signature = JSON.stringify([pads, gamesState.renaming]);
    if (card.dataset.signature === signature) return;
    if (gamesState.renaming && card.contains(document.activeElement) && document.activeElement.tagName === "INPUT") return;
    card.dataset.signature = signature;
    card.replaceChildren();
    if (!pads.length) {
        const empty = element("div", "module");
        empty.style.gridColumn = "1 / -1";
        empty.append(element("p", "module-empty", "No controller is connected. Wake one to see it here."));
        card.append(empty);
        return;
    }
    pads.slice(0, 3).forEach(pad => {
        const item = element("article", "module pad");
        if (gamesState.renaming === pad.key) {
            const form = element("form", "pad-rename");
            const input = element("input");
            input.type = "text";
            input.maxLength = 48;
            input.value = pad.name;
            input.setAttribute("aria-label", "Controller name");
            const save = element("button", "primary", "Save");
            save.type = "submit";
            const cancel = element("button", "secondary", "Cancel");
            cancel.type = "button";
            cancel.addEventListener("click", () => { gamesState.renaming = ""; renderControllers(gamesState.pads); });
            form.addEventListener("submit", event => {
                event.preventDefault();
                const value = input.value.trim();
                if (/[|\\<>]/.test(value) || value.length > 48) {
                    showNotice("Use up to 48 characters, without | \\ < or >.");
                    return;
                }
                gamesState.renaming = "";
                send("RenameController", `${pad.key}|${value}`);
                renderControllers(gamesState.pads);
            });
            form.append(input, save, cancel);
            const hint = element("small", "pad-hint", "Renames it in Maestro and in Windows' game controller list. Leave empty to restore the default. ");
            const bluetooth = element("button", "link-button", "Bluetooth name…");
            bluetooth.type = "button";
            bluetooth.title = "Opens Devices and Printers: right-click the controller › Properties › Bluetooth, then type a name. Needed once per controller.";
            bluetooth.addEventListener("click", () => send("OpenBluetoothRename"));
            hint.append(bluetooth);
            item.append(form, hint);
            card.append(item);
            requestAnimationFrame(() => { input.focus(); input.select(); });
            return;
        }
        item.append(element("h2", "", pad.name));
        const meta = [`${pad.mode} mode`, pad.connection, pad.slot ? `Player ${pad.slot}` : ""].filter(Boolean).join(" · ");
        item.append(element("small", "", meta));
        if (!pad.rumble) item.append(element("small", "pad-hint", "Rumble and battery need X-input mode."));
        const power = pad.rumble ? powerText(pad.power) : "";
        if (power) {
            const line = element("small", "pad-power", power);
            line.dataset.power = pad.power;
            item.append(line);
        }
        const actions = element("div", "pad-actions");
        const padButton = (label, title, onClick) => {
            const button = element("button", "secondary", label);
            button.type = "button";
            if (title) button.title = title;
            button.addEventListener("click", onClick);
            actions.append(button);
            return button;
        };
        // With two identical controllers, this tells you which entry is which.
        if (pad.rumble) padButton("Identify", "Rumbles this controller so you can tell which one it is", () => send("RumbleController", pad.id));
        makeIconOnly(padButton("Rename", "", () => { gamesState.renaming = pad.key; renderControllers(gamesState.pads); }), "pencil", `Rename ${pad.name}`);
        if (pad.rumble || pad.testable) padButton("Test", "", () => openTester(pad));
        item.append(actions);
        card.append(item);
    });
}

function openTester(pad) {
    gamesState.tester = pad;
    $("controllerTester").hidden = false;
    $("testerTitle").textContent = pad.name;
    $("rumbleController").hidden = !pad.rumble;
    $("testerNote").textContent = pad.rumble
        ? "Sticks, triggers and buttons light up as you use them."
        : `${pad.mode} mode: sticks, the D-pad and numbered buttons, as the controller reports them.`;
    $("testerBody").replaceChildren(element("p", "settings-note", "Move a stick or press a button…"));
    gamesState.testerBuilt = "";
    stopTester();
    if (!pad.rumble) {
        // D-input and Switch modes: ASCS pushes input as it arrives.
        gamesState.hidTester = pad.id;
        send("StartControllerTester", pad.id);
        $("controllerTester").scrollIntoView({ block: "nearest", behavior: "smooth" });
        return;
    }
    gamesState.testerTimer = setInterval(() => {
        if (!$("games").classList.contains("active") || $("controllerTester").hidden) return stopTester();
        // Unseen, it waits rather than stops, so it's live again when seen (2.14.1).
        if (pageSeen()) send("GetControllerInput", pad.id);
    }, 60);
    $("controllerTester").scrollIntoView({ block: "nearest", behavior: "smooth" });
}

function stopTester() {
    if (gamesState.testerTimer) clearInterval(gamesState.testerTimer);
    gamesState.testerTimer = null;
    if (gamesState.hidTester) {
        gamesState.hidTester = "";
        send("StopControllerTester");
    }
}

function stickElement(label) {
    const wrap = element("div", "tester-stick");
    const pad = element("div", "tester-stick-pad");
    pad.append(element("i", "tester-stick-dot"));
    wrap.append(pad, element("small", "", label));
    return wrap;
}

function setStick(stick, x, y) {
    const dot = stick.querySelector(".tester-stick-dot");
    dot.style.transform = `translate(${(x * 26).toFixed(1)}px, ${(y * 26).toFixed(1)}px)`;
}

function barElement(label) {
    const wrap = element("div", "tester-bar");
    const track = element("span", "tester-bar-track");
    track.append(element("b"));
    wrap.append(element("small", "", label), track);
    return wrap;
}

function setBar(bar, value) {
    bar.querySelector("b").style.width = `${Math.round(Math.max(0, Math.min(1, value)) * 100)}%`;
}

function renderControllerInput(data) {
    const pad = gamesState.tester;
    if (!pad || data.id !== pad.id || $("controllerTester").hidden) return;
    const body = $("testerBody");
    if (data.connected !== true) {
        body.replaceChildren(element("p", "settings-note", "The controller is not responding. Wake it or reconnect it."));
        gamesState.testerBuilt = "";
        return;
    }
    const number = value => (Number.isFinite(value) ? value : 0);
    if (data.kind === "xinput") renderXInputTester(body, pad, data, number);
    else if (data.kind === "hid") renderHidTester(body, pad, data, number);
}

function testerFrame(body, pad, kind, barLabels, buttonLabels) {
    if (gamesState.testerBuilt === `${kind}:${pad.id}`) return;
    body.replaceChildren();
    const sticks = element("div", "tester-sticks");
    sticks.append(stickElement("Left stick"), stickElement("Right stick"));
    const bars = element("div", "tester-bars");
    barLabels.forEach(label => bars.append(barElement(label)));
    const buttons = element("div", "tester-buttons");
    buttonLabels.forEach(([mask, label]) => {
        const button = element("span", "tester-button", label);
        button.dataset.mask = String(mask);
        buttons.append(button);
    });
    body.append(sticks, bars, buttons);
    gamesState.testerBuilt = `${kind}:${pad.id}`;
}

function lightButtons(body, pressed) {
    body.querySelectorAll(".tester-button[data-mask]").forEach(button => {
        button.classList.toggle("is-on", (pressed & Number(button.dataset.mask)) !== 0);
    });
}

function renderXInputTester(body, pad, data, number) {
    testerFrame(body, pad, "xinput", ["LT", "RT"], XINPUT_BUTTONS);
    const [left, right] = body.querySelectorAll(".tester-stick");
    const bars = body.querySelectorAll(".tester-bar");
    setStick(left, number(data.lx) / 32767, -number(data.ly) / 32767);
    setStick(right, number(data.rx) / 32767, -number(data.ry) / 32767);
    setBar(bars[0], number(data.lt) / 255);
    setBar(bars[1], number(data.rt) / 255);
    lightButtons(body, number(data.buttons) >>> 0);
}

// HID usages: X 30, Y 31, Z 32, Rx 33, Ry 34, Rz 35. The right stick is Z/Rz
// on most D-input pads and Rx/Ry on others; whichever pair isn't the right
// stick shows as trigger bars.
const HAT_ARROWS = ["↑", "↗", "→", "↘", "↓", "↙", "←", "↖"];

function renderHidTester(body, pad, data, number) {
    const axes = data.axes && typeof data.axes === "object" ? data.axes : {};
    const has = key => Number.isFinite(axes[key]);
    const rightPair = has("32") && has("35") ? ["32", "35"] : ["33", "34"];
    const barPair = rightPair[0] === "32" ? ["33", "34"] : ["32", "35"];
    const buttonLabels = Array.from({ length: 16 }, (_, i) => [2 ** i, String(i + 1)]);
    testerFrame(body, pad, "hid", ["L trigger axis", "R trigger axis", "D-pad"], buttonLabels);
    const [left, right] = body.querySelectorAll(".tester-stick");
    const bars = body.querySelectorAll(".tester-bar");
    setStick(left, number(axes["30"]), number(axes["31"]));
    setStick(right, number(axes[rightPair[0]]), number(axes[rightPair[1]]));
    setBar(bars[0], (number(axes[barPair[0]]) + 1) / 2 * (has(barPair[0]) ? 1 : 0));
    setBar(bars[1], (number(axes[barPair[1]]) + 1) / 2 * (has(barPair[1]) ? 1 : 0));
    const hat = Number.isInteger(data.hat) && data.hat >= 0 && data.hat < 8 ? data.hat : -1;
    setBar(bars[2], hat >= 0 ? 1 : 0);
    bars[2].querySelector("small").textContent = hat >= 0 ? `D-pad ${HAT_ARROWS[hat]}` : "D-pad";
    lightButtons(body, number(data.buttons) >>> 0);
}

function closeControllerTester() {
    $("controllerTester").hidden = true;
    gamesState.tester = null;
    stopTester();
}

$("closeTester").addEventListener("click", closeControllerTester);
$("rumbleController").addEventListener("click", () => {
    if (gamesState.tester?.rumble) send("RumbleController", gamesState.tester.id);
});

// ---- achievements

function updateRaTimestamp() {
    const at = gamesState.ra.updatedAt;
    // 2.22.0: Steam's files are read on this PC, so it says no age.
    if (!at || achievementsSource() === "steam") {
        $("raUpdated").textContent = "";
        return;
    }
    const minutes = Math.floor((Date.now() - at) / 60000);
    $("raUpdated").textContent = minutes < 1 ? "Updated just now"
        : minutes < 60 ? `Updated ${minutes} m ago`
            : minutes < 1440 ? `Updated ${Math.floor(minutes / 60)} h ago` : `Updated ${Math.floor(minutes / 1440)} d ago`;
}

// ---- the achievement browser (1.9.0)
// A game's achievements (earned and locked, with dates, points, how rare
// they are, and whether they're missable), "Next up" for the last game
// played, and recent unlocks beyond six, paged. Games are fetched by
// RetroAchievements ID when first wanted and kept for the session.
function requestRaGame(id, refresh = false) {
    if (!id || (!refresh && (gamesState.ra.games.has(id) || gamesState.ra.asked.has(id)))) return;
    gamesState.ra.asked.add(id);
    send("GetRaGame", refresh ? `refresh:${id}` : String(id));
}

// A game's record for its time on every device (2.19.0), asked again once the
// game has been played since (its time here or its last play changed), so a
// Maestro left running doesn't keep an old total. Maestro asks the site again
// only if a minute has passed since it last did.
const raRecordBasis = new Map();
function askRaRecord(progress, game) {
    if (!progress?.id || !game) return;
    const basis = `${progress.last}|${game.seconds}`;
    const before = raRecordBasis.get(progress.id);
    if (before === basis) return;
    raRecordBasis.set(progress.id, basis);
    requestRaGame(progress.id, before !== undefined);
}

function openRaGame(id) {
    if (!id) return;
    setAchievementsSource("ra");
    gamesState.ra.openGame = id;
    gamesState.ra.filter = "all";
    requestRaGame(id);
    gamesSections.show("achievements");
    renderAchievements();
}

const RA_TYPE_LABELS = { progression: "Progression", win_condition: "Win condition", missable: "Missable" };

function raTypeTag(type) {
    return type ? element("span", `ra-type is-${type.replace("_", "-")}`, RA_TYPE_LABELS[type]) : null;
}

// RetroAchievements gives times in UTC; they're shown in the weather
// location's time zone, or this PC's when the weather is off (2.3.0).
const raDateText = text => Games.formatRaTime(text, weatherZone());
const raZoneNote = () => weatherZone() ? `Times in ${weatherZone().replace(/_/g, " ")}, the weather's location` : "Times in this PC's time zone";

// A progress bar in two parts (2.9.0): unlocked in hardcore, then in softcore
// only, lighter. A mastered game's bar is gold, as before.
function raProgressBar(possible, achieved, hardcore, mastered) {
    const bar = element("span", Games.raBarClass(mastered));
    const parts = Games.raBarParts(possible, achieved, hardcore);
    const hard = element("b", "is-hardcore");
    hard.style.width = `${parts.hardcore}%`;
    const soft = element("b", "is-softcore");
    soft.style.width = `${parts.softcore}%`;
    bar.append(hard, soft);
    const softOnly = Math.max(0, Math.min(achieved, possible) - Math.min(hardcore, achieved));
    bar.title = possible ? [`${Math.min(hardcore, achieved)} in hardcore`, softOnly ? `${softOnly} in softcore only` : ""].filter(Boolean).join(" · ") : "";
    return bar;
}

// When an achievement was unlocked, as aligned lines (2.9.0): a filled trophy
// for hardcore, an outlined one for softcore, a lock while locked; how many
// players have it at the end of the first line. Words are kept for screen
// readers and in each line's tooltip.
function raUnlockMeta(item) {
    const meta = element("div", "ra-meta");
    const line = (icon, words, text, tip) => {
        const node = element("span", "ra-when");
        node.title = tip;
        node.append(MaestroIcons.create(icon), element("span", "sr-only", words), element("small", "", text));
        meta.append(node);
        return node;
    };
    const unlocks = Games.raUnlocks(item);
    unlocks.forEach(part => {
        const mode = part.mode === "hardcore" ? "Hardcore" : "Softcore";
        line(part.mode === "hardcore" ? "trophy-filled" : "trophy", `Unlocked in ${part.mode}: `, raDateText(part.date), `${mode} unlock · ${raZoneNote()}`)
            .classList.add(`is-${part.mode}`);
    });
    if (!unlocks.length) line("lock", "", "Locked", "Not unlocked yet").classList.add("is-locked");
    if (item.rarity !== null) {
        const share = `${item.rarity < 1 ? "<1" : Math.round(item.rarity)}%`;
        const rarity = element("span", "ra-rarity");
        rarity.title = "Players who have unlocked it";
        rarity.append(MaestroIcons.create("players"), element("span", "sr-only", "Unlocked by "), element("small", "", share), element("span", "sr-only", " of players"));
        meta.append(rarity);
    }
    return meta;
}

function raAchievementItem(item) {
    const earned = Boolean(item.earned || item.earnedHardcore);
    const row = element("li", `ra-with-image ra-achievement${earned ? " is-earned" : " is-locked"}`);
    const body = element("div", "ra-item-body");
    const head = element("div", "ra-unlock-head");
    head.append(element("strong", "", item.title));
    const tag = raTypeTag(item.type);
    if (tag) head.append(tag);
    const points = element("span", `ra-points${item.earnedHardcore ? " is-hardcore" : ""}`, `${item.points}`);
    points.title = `${item.points} points${item.truePoints ? ` (${item.truePoints} true points)` : ""}`;
    head.append(points);
    body.append(head);
    if (item.description) body.append(element("p", "", item.description));
    body.append(raUnlockMeta(item));
    row.append(raImage(item.badge, `ra-badge${item.earnedHardcore ? " is-hardcore" : ""}${earned ? "" : " is-locked"}`), body);
    return row;
}

function renderRaBrowser(box) {
    const ra = gamesState.ra;
    const id = ra.openGame;
    const panel = element("div", "ra-browser");
    const back = element("button", "secondary ra-back", "Achievements");
    back.prepend(MaestroIcons.create("chevron-left"));
    back.type = "button";
    back.addEventListener("click", () => { ra.openGame = 0; renderAchievements(); });
    panel.append(back);
    const raw = ra.games.get(id);
    const game = raw ? Games.parseRaGame(raw) : null;
    if (!game) {
        panel.append(raw || ra.gameErrors.has(id) ? element("p", "settings-note", ra.gameErrors.get(id) || "RetroAchievements sent something unexpected for this game.") : placeholder("list", 6));
        box.append(panel);
        return;
    }
    const head = element("div", "ra-browser-head");
    const titles = element("div", "ra-item-body");
    const award = { "mastered": "Mastered", "completed": "Completed", "beaten-hardcore": "Beaten (hardcore)", "beaten-softcore": "Beaten" }[game.award] || "";
    titles.append(element("strong", "ra-browser-title", Games.displayTitle(game.title)));
    titles.append(element("small", "", [game.console, award].filter(Boolean).join(" · ")));
    const bar = raProgressBar(game.achievements.length, game.earned, game.earnedHardcore, game.award === "mastered");
    // 2.9.0: hardcore and softcore together, in counts and in points.
    const softOnly = game.earned - game.earnedHardcore;
    titles.append(bar, element("small", "", game.achievements.length
        ? [`${game.earned} of ${game.achievements.length} unlocked`,
            game.earnedHardcore ? `${game.earnedHardcore} in hardcore` : "",
            softOnly ? `${softOnly} in softcore only` : "",
            `${game.pointsEarned.toLocaleString()} of ${game.points.toLocaleString()} points${game.pointsHardcore && game.pointsHardcore < game.pointsEarned ? ` (${game.pointsHardcore.toLocaleString()} hardcore)` : ""}`].filter(Boolean).join(" · ")
        : "This game has no achievements yet."));
    head.append(raImage(game.icon, "ra-icon ra-browser-icon"), titles);
    panel.append(head);
    const notes = gameNotesBox("achievements", game.title);
    if (notes) panel.append(notes);

    const tools = element("div", "ra-browser-tools");
    const counts = Games.raCounts(game.achievements);
    const chips = element("div", "sound-presets ra-filters");
    chips.setAttribute("role", "group");
    chips.setAttribute("aria-label", "Show");
    [["all", "All"], ["locked", "Locked"], ["earned", "Unlocked"], ["softcore", "Softcore only"], ["missable", "Missable"], ["progression", "Progression"]].forEach(([key, label]) => {
        if (key !== "all" && key !== "locked" && key !== "earned" && !counts[key]) return;
        const chip = element("button", `sound-preset${ra.filter === key ? " is-on" : ""}`);
        chip.type = "button";
        chip.setAttribute("aria-pressed", String(ra.filter === key));
        chip.append(element("span", "", label), element("b", "", String(counts[key])));
        chip.addEventListener("click", () => { ra.filter = key; renderAchievements(); });
        chips.append(chip);
    });
    const sort = element("select", "ra-sort");
    sort.setAttribute("aria-label", "Sort");
    [["order", "Game order"], ["unlocked", "Unlocked first"], ["points", "Most points"], ["rarest", "Rarest first"]].forEach(([value, label]) => {
        const option = element("option", "", label);
        option.value = value;
        sort.append(option);
    });
    sort.value = ra.sort;
    sort.addEventListener("change", () => { ra.sort = sort.value; renderAchievements(); });
    tools.append(chips, sort);
    panel.append(tools);

    const shown = Games.filterRaAchievements(game.achievements, ra.filter, ra.sort);
    const list = element("ol", "ra-unlocks ra-list");
    shown.forEach(item => list.append(raAchievementItem(item)));
    if (!shown.length) list.append(element("li", "settings-note", "Nothing here."));
    panel.append(list);
    box.append(panel);
    requestRaImages([game.icon, ...shown.map(item => item.badge)]);
}

// Next up, on Playing, for the last game RetroAchievements saw: its next locked
// progression step (or the next locked achievement), and where the game stands.
function renderGamesNextUp() {
    // 2.22.0: while Now Playing shows a Steam game with achievements, its own
    // (steamview.js); drawn again when the game shown changes.
    const shown = Games.nowShown(gamesState.items, gamesState.playing);
    const shownGame = shown.game || shown.last;
    gamesState.nextUpFor = shownGame?.id || "";
    if (shownGame && renderSteamNextUp(shownGame)) return;
    const panel = $("gamesNextUp");
    const ra = gamesState.ra;
    const data = ra.state === "ok" && (ra.summary || ra.recent) ? Games.parseRetroAchievements(ra.summary, ra.recent) : null;
    const gameId = data?.lastGameId || 0;
    if (gameId) requestRaGame(gameId);
    const raw = gameId ? ra.games.get(gameId) : "";
    const game = raw ? Games.parseRaGame(raw) : null;
    // While RetroAchievements hasn't answered, the module holds its place, so
    // Continue Playing doesn't change width when it does.
    const waiting = !game && (!ra.state || ra.state === "loading" || (ra.state === "ok" && gameId && !raw && !ra.gameErrors.has(gameId)));
    panel.hidden = !waiting && !game?.achievements.length;
    if (panel.hidden) {
        panel.replaceChildren();
        return;
    }
    const head = element("div", "module-head");
    const heading = element("h2", "", "Next Up");
    heading.id = "gamesNextUpTitle";
    if (waiting) {
        head.append(heading);
        panel.replaceChildren(head, placeholder("nextup"));
        return;
    }
    const all = element("button", "link-button has-chevron", "All achievements");
    all.type = "button";
    all.addEventListener("click", () => openRaGame(gameId));
    head.append(heading, all);
    const named = element("p", "games-next-game", Games.displayTitle(game.title));
    named.dataset.key = Games.raTitleKey(game.title);
    panel.replaceChildren(head, named);
    markNextUpGame();

    const next = Games.nextUp(game);
    if (next) {
        const target = element("div", "games-next-target");
        const body = element("div", "ra-item-body");
        const line = element("div", "ra-unlock-head");
        line.append(element("strong", "", next.achievement.title));
        const tag = raTypeTag(next.achievement.type);
        if (tag) line.append(tag);
        line.append(element("span", "ra-points", `${next.achievement.points}`));
        body.append(line);
        if (next.achievement.description) body.append(element("p", "", next.achievement.description));
        target.append(raImage(next.achievement.badge, "ra-badge is-locked"), body);
        panel.append(target);
        requestRaImages([next.achievement.badge]);
    } else {
        panel.append(element("p", "module-empty", "Every achievement unlocked."));
    }

    const facts = element("dl", "game-facts-list");
    const fact = (label, value, className = "") => {
        const row = element("div", "game-fact");
        // 2.21.0: a short figure sits beside the others, its name above it.
        if (value.length <= 12) row.classList.add("is-short");
        const detail = element("dd", className, value);
        detail.title = value;
        row.append(element("dt", "", label), detail);
        facts.append(row);
    };
    const { latest, rarest } = Games.raHighlights(game);
    fact("Points earned", `${game.pointsEarned.toLocaleString()} of ${game.points.toLocaleString()}`);
    if (next) fact("Still locked", String(next.locked));
    if (next?.missableLeft) fact("Missable still open", String(next.missableLeft), "is-missable");
    if (latest) fact("Latest unlock", `${latest.title}, ${raDateText(latest.earnedHardcore || latest.earned)}`);
    if (rarest) fact("Rarest unlock", `${rarest.title}, ${rarest.rarity < 1 ? "<1" : Math.round(rarest.rarity)}% of players`);
    panel.append(facts);
}

function renderAchievements() {
    renderGamesNextUp();
    if (gamesSections.current() !== "achievements") return;
    keepGameNoteFocus();
    const box = $("gamesAchievements");
    const ra = gamesState.ra;
    box.replaceChildren();
    // 2.22.0: Steam's, when the heading's switch says so (steamview.js).
    renderAchievementSources();
    if (achievementsSource() === "steam") {
        showSteamActions();
        renderSteamAchievements(box);
        return;
    }
    $("refreshAchievements").title = "Refresh from RetroAchievements";
    const live = ra.state === "ok" || ra.state === "error";
    $("refreshAchievements").hidden = !live;
    $("raProfile").hidden = ra.state !== "ok";
    updateRaTimestamp();
    // Before RetroAchievements has said whether it's set up, it's on its way.
    if (!ra.state) {
        box.append(placeholder("stats"));
        return;
    }
    if (ra.state === "off" || ra.state === "invalid") {
        box.append(element("p", "settings-note", ra.state === "invalid"
            ? ra.message || "The RetroAchievements details in data\\secrets.ini aren't valid."
            : "Connect RetroAchievements to see your points, rank, recent unlocks and progress here. Add your user name and Web API key to a local secrets file that is never committed."));
        const setup = element("button", "secondary", "Open secrets file");
        setup.type = "button";
        setup.addEventListener("click", () => send("SetupRetroAchievements"));
        box.append(setup);
        return;
    }
    if (ra.state === "error") {
        box.append(element("p", "settings-note", ra.message || "RetroAchievements is unavailable right now."));
        return;
    }
    if (!ra.summary && !ra.recent) {
        box.append(placeholder("stats"));
        return;
    }
    const data = Games.parseRetroAchievements(ra.summary, ra.recent);

    // Header: player and standing.
    const stats = element("div", "ra-stats");
    // 2.9.0: a label can lead with an icon, its full words kept in the tooltip
    // and for screen readers.
    const stat = (label, value, note, icon = "", words = "") => {
        const item = element("span");
        const name = element("small", icon ? `ra-stat-label${icon === "trophy-filled" ? " is-hardcore" : ""}` : "", label);
        if (icon) {
            name.prepend(MaestroIcons.create(icon));
            name.title = words;
            name.setAttribute("aria-label", words);
        }
        item.append(name, element("strong", "", value));
        if (note) item.append(element("em", "", note));
        stats.append(item);
    };
    const player = element("span", "ra-player");
    player.append(raImage(data.userPicture, "ra-avatar"), element("h3", "ra-player-name", data.user || "—"));
    stats.append(player);
    stat("Hardcore", data.points.toLocaleString(), data.truePoints ? `${data.truePoints.toLocaleString()} true points` : "", "trophy-filled", "Hardcore points");
    if (data.softcore) stat("Softcore", data.softcore.toLocaleString(), "", "trophy", "Softcore points");
    stat("Rank", data.rank ? `#${data.rank.toLocaleString()}` : "—", Games.rankPercentile(data.rank, data.ranked));
    if (ra.awards) {
        const { counts } = Games.parseRaAwards(ra.awards);
        stat("Mastered", String(counts.mastered));
        if (counts.completed) stat("Completed", String(counts.completed));
    }
    box.append(stats);

    // What's being played (rich presence comes from the game itself).
    if (data.lastGame || data.presence) {
        const now = element("div", "ra-now");
        now.append(element("small", "", "Last seen in"));
        now.append(element("strong", "", [data.lastGame, data.lastConsole].filter(Boolean).join(" · ") || "—"));
        if (data.presence) now.append(element("p", "", data.presence));
        box.append(now);
    }
    requestRaImages([data.userPicture]);
    if (ra.openGame) {
        renderRaBrowser(box);
        return;
    }

    const columns = element("div", "ra-columns");
    const progress = element("div", "ra-column");
    progress.append(element("h2", "", "Progress"));
    const progressList = element("ol", "ra-progress");
    data.games.slice(0, 6).forEach(game => {
        const item = element("li", `ra-with-image ${game.mastered ? "is-mastered" : game.completed ? "is-complete" : ""}`);
        const body = element("div", "ra-item-body");
        const head = element("div", "ra-progress-head");
        head.append(element("strong", "", Games.displayTitle(game.title)));
        head.append(element("span", "ra-percent", game.mastered ? "Mastered" : game.completed ? "Completed" : `${game.percent}%`));
        const meta = element("small", "", [game.console, game.possible ? `${game.achieved} of ${game.possible}` : "No achievements",
            game.possible && game.achieved ? `${Math.min(game.hardcore, game.achieved)} in hardcore` : ""].filter(Boolean).join(" · "));
        const bar = raProgressBar(game.possible, game.achieved, game.hardcore, false);
        body.append(head, meta, bar);
        item.append(raImage(game.icon, "ra-icon"), body);
        if (game.id) {
            // Opens the game's achievements (1.9.0).
            item.classList.add("is-openable");
            item.tabIndex = 0;
            item.setAttribute("role", "button");
            item.title = "Show every achievement in this game";
            item.addEventListener("click", () => openRaGame(game.id));
            item.addEventListener("keydown", event => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); openRaGame(game.id); } });
        }
        progressList.append(item);
    });
    if (!progressList.children.length) progressList.append(element("li", "settings-note", "No recently played games."));
    progress.append(progressList);

    const unlocks = element("div", "ra-column");
    unlocks.append(element("h2", "", "Recent Unlocks"));
    const unlockList = element("ol", "ra-unlocks");
    // Beyond six (1.9.0): the last 30 days, six to a page.
    const PAGE = 6;
    const all = ra.unlocksOpen && ra.unlocks ? Games.parseRaUnlocks(ra.unlocks) : null;
    const pages = all ? Math.max(1, Math.ceil(all.length / PAGE)) : 1;
    ra.unlockPage = Math.min(ra.unlockPage, pages - 1);
    const shownUnlocks = all ? all.slice(ra.unlockPage * PAGE, ra.unlockPage * PAGE + PAGE) : data.achievements.slice(0, 6);
    shownUnlocks.forEach(achievement => {
        const item = element("li", "ra-with-image");
        const body = element("div", "ra-item-body");
        const head = element("div", "ra-unlock-head");
        head.append(element("strong", "", achievement.title));
        const points = element("span", `ra-points${achievement.hardcore ? " is-hardcore" : ""}`, `${achievement.points}`);
        points.title = achievement.hardcore ? "Hardcore unlock" : "Softcore unlock";
        head.append(points);
        body.append(head);
        if (achievement.description) body.append(element("p", "", achievement.description));
        const when = element("small", "", [achievement.game, Games.raWhen(achievement.date, weatherZone())].filter(Boolean).join(" · "));
        when.title = raZoneNote();
        body.append(when);
        item.append(raImage(achievement.badge, `ra-badge${achievement.hardcore ? " is-hardcore" : ""}`), body);
        if (achievement.gameId) {
            item.classList.add("is-openable");
            item.title = `Show every achievement in ${achievement.game || "this game"}`;
            item.addEventListener("click", () => openRaGame(achievement.gameId));
        }
        unlockList.append(item);
    });
    if (!unlockList.children.length) unlockList.append(ra.unlocksOpen && !ra.unlocksError && !ra.unlocks ? placeholderItem("rows", 4)
        : element("li", "settings-note", ra.unlocksOpen ? (ra.unlocksError || "No unlocks in the last 30 days.") : "No recent unlocks."));
    unlocks.append(unlockList);
    const pager = element("div", "ra-pager");
    const pageButton = (label, hint, disabled, onClick, icon) => {
        const button = element("button", "link-button", label);
        if (icon === "chevron-left") button.prepend(MaestroIcons.create(icon));
        else if (icon) button.append(MaestroIcons.create(icon));
        button.type = "button";
        button.title = hint;
        button.disabled = disabled;
        button.addEventListener("click", onClick);
        return button;
    };
    if (!ra.unlocksOpen) {
        if (data.achievements.length) {
            pager.append(pageButton("More unlocks", "The last 30 days, six at a time", false, () => {
                ra.unlocksOpen = true;
                ra.unlockPage = 0;
                if (!ra.unlocks) send("GetRaUnlocks");
                renderAchievements();
            }));
        }
    } else if (all) {
        pager.append(pageButton("Newer", "Newer unlocks", ra.unlockPage === 0, () => { ra.unlockPage--; renderAchievements(); }, "chevron-left"));
        pager.append(element("small", "", all.length ? `${ra.unlockPage * PAGE + 1}–${Math.min(all.length, ra.unlockPage * PAGE + PAGE)} of ${all.length} in the last 30 days` : ""));
        pager.append(pageButton("Older", "Older unlocks", ra.unlockPage >= pages - 1, () => { ra.unlockPage++; renderAchievements(); }, "chevron-right"));
    }
    if (pager.childElementCount) unlocks.append(pager);
    columns.append(progress, unlocks);
    box.append(columns);
    renderRaAwards(box);
    requestRaImages([...data.games.slice(0, 6).map(game => game.icon), ...shownUnlocks.map(item => item.badge)]);
}

// RetroAchievements badges and icons: requested by token once per session;
// ASCS downloads each image once and keeps it in data\ra-images.
const RA_IMAGE_PATTERN = /^data:image\/png;base64,[A-Za-z0-9+/=]+$/;
const RA_TOKEN_PATTERN = /^([bi]:\d{1,8}|u:[A-Za-z0-9_]{1,32})$/;
// A user's name in any case is the same picture.
const raImageKey = token => (token.startsWith("u:") ? token.toLowerCase() : token);

function raImage(token, className) {
    const holder = element("span", `ra-image ${className}`);
    holder.dataset.token = token ? raImageKey(token) : "";
    const data = token ? gamesState.raImages.get(raImageKey(token)) : "";
    if (data) {
        const image = element("img");
        image.src = data;
        image.alt = "";
        holder.append(image);
    }
    return holder;
}

function requestRaImages(tokens) {
    const wanted = [...new Set(tokens.filter(token => RA_TOKEN_PATTERN.test(token || "")))]
        .filter(token => !gamesState.raImages.has(raImageKey(token)) && !gamesState.raRequested.has(token));
    if (!wanted.length) return;
    wanted.forEach(token => gamesState.raRequested.add(token));
    for (let i = 0; i < wanted.length; i += 30) send("GetRaImages", wanted.slice(i, i + 30).join(","));
}

function handleRaImage(token, data) {
    if (!RA_TOKEN_PATTERN.test(token) || !RA_IMAGE_PATTERN.test(data) || data.length > 400000) return;
    const key = raImageKey(token);
    gamesState.raImages.set(key, data);
    document.querySelectorAll(".ra-image").forEach(holder => {
        if (holder.dataset.token !== key) return;
        // A user's picture can arrive twice: the cached copy, then a newer one.
        const shown = holder.querySelector("img");
        if (shown) {
            shown.src = data;
            return;
        }
        const image = element("img");
        image.src = data;
        image.alt = "";
        holder.append(image);
    });
}

$("raProfile").addEventListener("click", () => send("OpenRetroAchievementsProfile"));

// 2.2.0: once a run, while Maestro is hidden and idle, AutoHotkey says to fill
// the pages that take a moment to, so they open filled: Sounds (its library,
// Windows' and the startup sounds), Games (the library, the covers it shows
// first) and RetroAchievements (summary, recent games and the site badges).
function prepareViews() {
    if (gamesState.coversAhead) return;
    gamesState.coversAhead = true;
    prepareSoundsView();
    if (!gamesState.loaded) send("GetGames");
    else renderGames();         // asks for the covers it shows
    prepareGames();
}

// Games' requests to RetroAchievements, so Games opens filled: in the hidden
// prep above, and as the start screen goes up, whichever comes first (Maestro
// answers from memory within 10 minutes). They wait on the network, not on
// AutoHotkey's thread, so the start screen's swing goes on.
// 2.22.0: and for Steam's achievements, which Maestro reads from Steam's files
// on this PC a slice at a time.
function prepareGames() {
    send("GetRetroAchievements");
    send("GetRaAwards");
    askSteamAchievements();
}

// The library loads once, in the background, after the Podium first
// opens, so Games opens with it in place (1.9.2). It sends only the local
// library: nothing from RetroAchievements, and covers wait until Games is open.
let gamesPreloadStarted = false;
function preloadGames() {
    if (gamesPreloadStarted) return;
    gamesPreloadStarted = true;
    setTimeout(() => { if (!gamesState.loaded) send("GetGames"); }, 2000);
}

function startGamesPolling() {
    stopGamesPolling();
    if (!notesLoaded) send("GetNotes");
    refreshGameNotes();
    syncNowPlayingNotes(nowNotesTitle);
    renderGamesNextUp();
    send("GetGames");
    send("GetGamesLive");
    pollStarted("gamesLive");
    send("GetRetroAchievements");
    askForRaAwards();
    askSteamAchievements();
    gamesState.liveTimer = setInterval(() => {
        if (!$("games").classList.contains("active")) stopGamesPolling();
        else pollIfSeen("gamesLive", askGamesLive);
    }, 3000);
}

// What's running, for Games and the Podium, while either is open.
const askGamesLive = () => {
    if ($("games").classList.contains("active") || $("home").classList.contains("active")) send("GetGamesLive");
};

function stopGamesPolling() {
    if (gamesState.liveTimer !== null) clearInterval(gamesState.liveTimer);
    gamesState.liveTimer = null;
    if (gamesState.nowTimer !== null) clearInterval(gamesState.nowTimer);
    gamesState.nowTimer = null;
    stopTester();
}

// Super Commands: running dots on M4-M7, polled only while it is open.
function startRunningPolling() {
    stopRunningPolling();
    send("GetRunning");
    pollStarted("running");
    gamesState.runningTimer = setInterval(() => {
        if (!$("commands").classList.contains("active")) stopRunningPolling();
        else pollIfSeen("running", askRunning);
    }, 3000);
}

const askRunning = () => {
    if ($("commands").classList.contains("active")) send("GetRunning");
};

function stopRunningPolling() {
    if (gamesState.runningTimer !== null) clearInterval(gamesState.runningTimer);
    gamesState.runningTimer = null;
}

document.querySelectorAll("[data-game-filter]").forEach(button => button.addEventListener("click", () => {
    gamesState.filter = button.dataset.gameFilter;
    document.querySelectorAll("[data-game-filter]").forEach(other => other.setAttribute("aria-pressed", String(other === button)));
    renderLibrary();
}));
document.querySelectorAll("[data-game-sort]").forEach(button => button.addEventListener("click", () => {
    gamesState.sort = button.dataset.gameSort;
    document.querySelectorAll("[data-game-sort]").forEach(other => other.setAttribute("aria-pressed", String(other === button)));
    renderLibrary();
}));
$("gameSearch").addEventListener("input", () => {
    gamesState.query = $("gameSearch").value;
    renderLibrary();
});
$("gamesOpenLibrary").addEventListener("click", () => gamesSections.show("library"));
// On its own message, so turning covers on or off can't touch the other settings.
$("showCovers").addEventListener("change", () => {
    gamesState.covers.clear();
    gamesState.requested.clear();
    send("SetShowCovers", $("showCovers").checked ? "1" : "0");
});
$("refreshAchievements").addEventListener("click", () => {
    if (achievementsSource() === "steam") {
        refreshSteamAchievements();
        return;
    }
    send("GetRetroAchievements", "refresh");
    if (gamesState.ra.openGame) requestRaGame(gamesState.ra.openGame, true);
    if (gamesState.ra.unlocksOpen) send("GetRaUnlocks", "refresh");
    if (gamesState.ra.awardsAsked) send("GetRaAwards", "refresh");
});

// ---- Games › Setup (2.0.0; was Preferences › Games & Apps)

let gameSettingsLoaded = false;

function loadGameSettings(data) {
    const paths = data.paths && typeof data.paths === "object" ? data.paths : {};
    document.querySelectorAll("[data-game-path]").forEach(input => {
        const value = paths[input.dataset.gamePath];
        input.value = typeof value === "string" ? value : "";
    });
    $("headphonesDevice").value = typeof data.headphones === "string" ? data.headphones : "";
    $("soundSwitchKey").value = typeof data.soundSwitch === "string" ? data.soundSwitch : "";
    $("showCovers").checked = data.covers === true;
    $("psoVoiceChannel").value = typeof data.voiceChannel === "string" ? data.voiceChannel : "";
    gamesState.coversEnabled = data.covers === true;
    const devices = Array.isArray(data.devices) ? data.devices.filter(name => typeof name === "string").slice(0, 32) : [];
    $("audioDevices").replaceChildren(...devices.map(name => {
        const option = document.createElement("option");
        option.value = name;
        return option;
    }));
    const state = typeof data.retroAchievements === "string" ? data.retroAchievements : "off";
    $("raPictureRefresh").disabled = state !== "ready";
    gamesState.ra.setupReady = state === "ready";
    renderRaSync();
    $("raStatusText").textContent = state === "ready"
        ? "Set up: credentials found in data\\secrets.ini (kept on this PC, never committed). The key is never shown here."
        : state === "invalid"
            ? "data\\secrets.ini has a user name or key that isn't valid. Open it to fix them."
            : "Not set up. Your user name and Web API key go in data\\secrets.ini, which stays on this PC and is never committed. The key is never shown in Maestro or sent anywhere except retroachievements.org.";
    gameSettingsLoaded = true;
    document.querySelectorAll("[data-game-setting]").forEach(input => { input.disabled = false; });
}

function saveGameSettings() {
    if (!gameSettingsLoaded) return;
    const fields = ["gamePathRetroarch", "gamePathDolphin", "gamePathPcsx2", "gamePathPso", "gamePathDiscord", "headphonesDevice", "soundSwitchKey"]
        .map(id => $(id).value.trim());
    if (fields.some(value => /[|\r\n]/.test(value))) {
        setPageSaveStatus("gamesStatus", "Paths and names cannot contain | or line breaks.");
        return;
    }
    fields.push($("showCovers").checked ? "1" : "0");
    const voice = $("psoVoiceChannel").value.trim();
    if (voice && !/^(https:\/\/((ptb|canary)\.)?discord(app)?\.com\/channels\/|discord:\/\/-\/channels\/)\d{15,21}\/\d{15,21}\/?$/i.test(voice)) {
        setPageSaveStatus("gamesStatus", "The PSO voice channel must be a Discord channel link: https://discord.com/channels/<server>/<channel>.");
        return;
    }
    fields.push(voice);
    setPageSaveStatus("gamesStatus", "Saving…");
    if (!send("SaveGameSettings", fields.join("|"))) setPageSaveStatus("gamesStatus", "Unable to contact Maestro.");
}
// "change" comes when a field is left, or Enter pressed: not on every letter.
document.querySelectorAll("[data-game-setting]").forEach(input => input.addEventListener("change", saveGameSettings));
$("setupRetroAchievements").addEventListener("click", () => send("SetupRetroAchievements"));
$("raPictureRefresh").addEventListener("click", () => {
    setPageSaveStatus("gamesStatus", "Checking for a new profile picture…");
    if (!send("RefreshRaPicture")) setPageSaveStatus("gamesStatus", "Unable to contact Maestro.");
});
// 2.20.0: Sync now, or Stop while it runs; Maestro says how it goes.
$("raSync").addEventListener("click", () => {
    if (!send(raSyncBusy() ? "StopRaSync" : "SyncRaTimes")) setPageSaveStatus("gamesStatus", "Unable to contact Maestro.");
});
// 2.20.0: Play Time's bars, kept on this PC; nothing is sent.
$("playTimeBars").value = gamesState.playTimeBars;
$("playTimeBars").addEventListener("change", () => setPlayTimeBars($("playTimeBars").value));
