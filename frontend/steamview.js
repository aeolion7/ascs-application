"use strict";
// Steam achievements (2.22.0): what Maestro reads from Steam's own files, in
// Games › Achievements beside RetroAchievements (a switch in its heading), in
// the Library's column and details, in Now Playing and Last Played, and in Next
// Up while a Steam game is shown. games.js has the rules; Maestro reads the
// files (lib\features\SteamAchievements.ahk) and fetches each icon once from
// Steam's image server, keeping it in data\steam-images. The page fetches nothing.

gamesState.steam = {
    // The summary: "" until Maestro answers, "ok", or "none" (no Steam here).
    state: "", games: new Map(), recent: [], at: 0, askedAt: 0,
    // Each game's list by id, as Maestro sent it; why one couldn't be had;
    // what this run has asked for.
    lists: new Map(), errors: new Map(), asked: new Set(),
    // The browser's game, filter and sort, and whether hidden ones show; the
    // overview's pages.
    openGame: "", filter: "all", sort: "order", showHidden: false, gamePage: 0, unlockPage: 0
};

const STEAM_GAME_ID = /^st:[1-9]\d{0,9}$/;
const STEAM_PAGE = 6;

// Which source Achievements shows, as last chosen on this PC; "" until one is.
const ACHIEVEMENTS_SOURCE_KEY = "maestro.achievementsSource";
function readAchievementsSource() {
    let kept = null;
    try { kept = localStorage.getItem(ACHIEVEMENTS_SOURCE_KEY); } catch { /* none chosen */ }
    return kept === "steam" || kept === "ra" ? kept : "";
}
gamesState.achievementsSource = readAchievementsSource();

function setAchievementsSource(source) {
    if (source !== "ra" && source !== "steam") return;
    gamesState.achievementsSource = source;
    try { localStorage.setItem(ACHIEVEMENTS_SOURCE_KEY, source); } catch { /* not kept */ }
}

const steamReady = () => gamesState.steam.state === "ok" && gamesState.steam.games.size > 0;

// Steam, once Maestro has found its achievements, when chosen, or before any
// choice while RetroAchievements isn't set up; else RetroAchievements.
function achievementsSource() {
    if (!steamReady()) return "ra";
    const chosen = gamesState.achievementsSource;
    if (chosen) return chosen;
    return gamesState.ra.state === "off" || gamesState.ra.state === "invalid" ? "steam" : "ra";
}

// Maestro answers from what it keeps, then looks at Steam's files again (their
// stamps; only a changed game is read), so the page asks at most once a minute
// unless refreshed.
function askSteamAchievements(refresh = false) {
    const steam = gamesState.steam;
    if (!refresh && Date.now() - steam.askedAt < 60000) return;
    steam.askedAt = Date.now();
    send("GetSteamAchievements", refresh ? "refresh" : "");
}

function requestSteamGame(id, refresh = false) {
    const steam = gamesState.steam;
    if (!STEAM_GAME_ID.test(id || "")) return;
    if (!refresh && (steam.lists.has(id) || steam.asked.has(id))) return;
    steam.asked.add(id);
    send("GetSteamGame", id.slice(3));
}

function receiveSteamAchievements(data) {
    const steam = gamesState.steam;
    if (data.state === "none") {
        steam.state = "none";
        steam.games = new Map();
        steam.recent = [];
    } else {
        const summary = Games.parseSteamSummary(data);
        steam.state = "ok";
        steam.games = summary.games;
        steam.recent = summary.recent;
        steam.at = summary.at;
    }
    steamChanged();
}

// A game's list, sent when asked for and again whenever its files change.
function receiveSteamGame(data) {
    const steam = gamesState.steam;
    if (typeof data.id !== "string" || !STEAM_GAME_ID.test(data.id)) return;
    if (typeof data.error === "string") {
        steam.errors.set(data.id, data.error.slice(0, 200));
        steam.lists.delete(data.id);
    } else {
        const game = Games.parseSteamGame(data);
        if (!game) return;
        steam.lists.set(data.id, game);
        steam.errors.delete(data.id);
    }
    steamChanged();
}

// What shows Steam's achievements is drawn again: Achievements (and Next Up
// with it), the Library while it shows, and Now Playing.
function steamChanged() {
    renderAchievements();
    if (gamesSections.current() === "library" && $("games").classList.contains("active")) renderLibrary();
    renderNowPlaying();
}

function refreshSteamAchievements() {
    askSteamAchievements(true);
    if (gamesState.steam.openGame) requestSteamGame(gamesState.steam.openGame, true);
}

function steamProgressFor(game) {
    return game?.emulator === "steam" ? Games.steamProgress(gamesState.steam.games.get(game.id), game.id) : null;
}

// A game's achievements where Now Playing and the Library show them: Steam's
// for a Steam game (never another game's by name), else RetroAchievements'.
function achievementProgressFor(game) {
    return game?.emulator === "steam" ? steamProgressFor(game) : raProgressFor(game);
}

function openSteamGame(id) {
    const steam = gamesState.steam;
    if (!STEAM_GAME_ID.test(id || "")) return;
    setAchievementsSource("steam");
    steam.openGame = id;
    steam.filter = "all";
    steam.showHidden = false;
    requestSteamGame(id);
    gamesSections.show("achievements");
    renderAchievements();
}

// ---- the heading

// RetroAchievements alone, or a switch between it and Steam once Maestro has
// found Steam's achievements.
function renderAchievementSources() {
    const heading = $("achievementsHeading");
    const switcher = $("achievementSources");
    const both = steamReady();
    heading.classList.toggle("sr-only", both);
    heading.textContent = both ? "Achievements" : "RetroAchievements";
    switcher.hidden = !both;
    const source = achievementsSource();
    switcher.querySelectorAll("[data-source]").forEach(button => button.setAttribute("aria-pressed", String(button.dataset.source === source)));
}

$("achievementSources").addEventListener("click", event => {
    const button = event.target.closest("[data-source]");
    if (!button || button.dataset.source === achievementsSource()) return;
    setAchievementsSource(button.dataset.source);
    renderAchievements();
});

// Steam's files are on this PC: Refresh reads them again, and nothing
// says when they were fetched.
function showSteamActions() {
    $("refreshAchievements").hidden = false;
    $("refreshAchievements").title = "Read Steam's files again";
    $("raProfile").hidden = true;
    $("raUpdated").textContent = "";
}

// ---- shared parts

// A row that opens something, by click, Enter or Space.
function openableRow(row, hint, open) {
    row.classList.add("is-openable");
    row.tabIndex = 0;
    row.setAttribute("role", "button");
    row.title = hint;
    row.addEventListener("click", open);
    row.addEventListener("keydown", event => {
        if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            open();
        }
    });
}

// A Steam game's bar: one part, since Steam has no hardcore; gold once perfect.
function steamBar(progress) {
    const bar = element("span", Games.raBarClass(progress.mastered));
    const fill = element("b", "is-hardcore");
    fill.style.width = `${progress.possible ? Math.min(100, progress.achieved / progress.possible * 100) : 0}%`;
    bar.append(fill);
    bar.title = `${progress.achieved} of ${progress.possible} unlocked`;
    return bar;
}

// The count toward a locked achievement, as a thin bar and "37 of 50".
function steamCount(progress) {
    const node = element("span", "steam-count");
    const bar = element("span", "ra-bar");
    const fill = element("b", "is-hardcore");
    fill.style.width = `${Math.min(100, progress.now / progress.max * 100)}%`;
    bar.append(fill);
    node.append(bar, element("small", "", `${progress.now.toLocaleString()} of ${progress.max.toLocaleString()}`));
    node.title = "Progress toward it, as Steam last saved it";
    return node;
}

const steamWhen = seconds => Games.raWhen(Games.steamTimeText(seconds), weatherZone());
const steamItemToken = (id, item) => Games.steamIconToken(id, item.icon || item.gray);
const steamTitle = id => gamesState.items.find(game => game.id === id)?.title || "";

// A Steam game's next achievement, as Next Up and the Podium show one.
function steamNextTarget(id, achievement, className, label = "") {
    const target = element("div", className);
    const body = element("div", "ra-item-body");
    const line = element("div", "ra-unlock-head");
    if (label) line.append(element("small", "home-now-next-label", label));
    line.append(element("strong", "", achievement.name));
    body.append(line);
    if (achievement.description) body.append(element("p", "", achievement.description));
    if (achievement.progress) body.append(steamCount(achievement.progress));
    target.append(steamImage(steamItemToken(id, achievement), "ra-badge is-locked"), body);
    return target;
}

// Newer and Older over pages of six.
function steamPager(page, pages, total, noun, go) {
    const pager = element("div", "ra-pager");
    const button = (label, hint, disabled, to, icon) => {
        const node = element("button", "link-button", label);
        if (icon === "chevron-left") node.prepend(MaestroIcons.create(icon));
        else node.append(MaestroIcons.create(icon));
        node.type = "button";
        node.title = hint;
        node.disabled = disabled;
        node.addEventListener("click", () => go(to));
        return node;
    };
    pager.append(button("Newer", `Newer ${noun}`, page === 0, page - 1, "chevron-left"),
        element("small", "", `${page * STEAM_PAGE + 1}–${Math.min(total, page * STEAM_PAGE + STEAM_PAGE)} of ${total}`),
        button("Older", `Older ${noun}`, page >= pages - 1, page + 1, "chevron-right"));
    return pager;
}

// ---- Achievements › Steam

// The library's Steam games with achievements, the newest unlock first.
function steamLibraryGames() {
    return gamesState.items.filter(game => game.emulator === "steam")
        .map(game => ({ game, progress: steamProgressFor(game) }))
        .filter(entry => entry.progress)
        .sort((a, b) => (b.progress.newest - a.progress.newest)
            || Games.displayTitle(a.game.title).localeCompare(Games.displayTitle(b.game.title)));
}

function renderSteamAchievements(box) {
    const steam = gamesState.steam;
    if (steam.openGame) {
        renderSteamBrowser(box);
        return;
    }
    const entries = steamLibraryGames();
    const possible = entries.reduce((sum, entry) => sum + entry.progress.possible, 0);
    const achieved = entries.reduce((sum, entry) => sum + entry.progress.achieved, 0);
    const started = entries.filter(entry => entry.progress.achieved > 0);
    const perfect = entries.filter(entry => entry.progress.mastered).length;
    const average = started.length ? Math.round(started.reduce((sum, entry) => sum + entry.progress.achieved / entry.progress.possible, 0) / started.length * 100) : 0;
    const stats = element("div", "ra-stats steam-stats");
    const stat = (label, value, note) => {
        const item = element("span");
        item.append(element("small", "", label), element("strong", "", value));
        if (note) item.append(element("em", "", note));
        stats.append(item);
    };
    stat("Unlocked", achieved.toLocaleString(), `of ${possible.toLocaleString()}`);
    stat("Games", entries.length.toLocaleString(), `${started.length.toLocaleString()} started`);
    stat("Perfect", perfect.toLocaleString(), perfect === 1 ? "game, every achievement" : "games, every achievement");
    stat("Completion", `${average}%`, "average of games started");
    box.append(stats);

    const columns = element("div", "ra-columns");
    const progressColumn = element("div", "ra-column");
    progressColumn.append(element("h2", "", "Progress"));
    const progressList = element("ol", "ra-progress");
    const gamePages = Math.max(1, Math.ceil(entries.length / STEAM_PAGE));
    steam.gamePage = Math.min(steam.gamePage, gamePages - 1);
    const shownGames = entries.slice(steam.gamePage * STEAM_PAGE, steam.gamePage * STEAM_PAGE + STEAM_PAGE);
    shownGames.forEach(({ game, progress }) => progressList.append(steamProgressItem(game, progress)));
    if (!progressList.children.length) progressList.append(element("li", "settings-note", "No game in the library has Steam achievements."));
    progressColumn.append(progressList);
    if (gamePages > 1) progressColumn.append(steamPager(steam.gamePage, gamePages, entries.length, "games", page => { steam.gamePage = page; renderAchievements(); }));

    const unlocksColumn = element("div", "ra-column");
    unlocksColumn.append(element("h2", "", "Recent Unlocks"));
    const unlockList = element("ol", "ra-unlocks");
    const unlockPages = Math.max(1, Math.ceil(steam.recent.length / STEAM_PAGE));
    steam.unlockPage = Math.min(steam.unlockPage, unlockPages - 1);
    steam.recent.slice(steam.unlockPage * STEAM_PAGE, steam.unlockPage * STEAM_PAGE + STEAM_PAGE).forEach(unlock => {
        const item = element("li", "ra-with-image");
        const body = element("div", "ra-item-body");
        const head = element("div", "ra-unlock-head");
        head.append(element("strong", "", unlock.name));
        const title = steamTitle(unlock.id);
        const when = element("small", "", [Games.displayTitle(title), steamWhen(unlock.time)].filter(Boolean).join(" · "));
        when.title = raZoneNote();
        body.append(head, when);
        item.append(steamImage(Games.steamIconToken(unlock.id, unlock.icon), "ra-badge"), body);
        openableRow(item, `Show every achievement in ${Games.displayTitle(title) || "this game"}`, () => openSteamGame(unlock.id));
        unlockList.append(item);
    });
    if (!unlockList.children.length) unlockList.append(element("li", "settings-note", "No unlocks yet."));
    unlocksColumn.append(unlockList);
    if (unlockPages > 1) unlocksColumn.append(steamPager(steam.unlockPage, unlockPages, steam.recent.length, "unlocks", page => { steam.unlockPage = page; renderAchievements(); }));
    columns.append(progressColumn, unlocksColumn);
    box.append(columns);
    requestCovers(shownGames.map(entry => entry.game));
}

function steamProgressItem(game, progress) {
    const item = element("li", `ra-with-image${progress.mastered ? " is-mastered" : ""}`);
    const body = element("div", "ra-item-body");
    const head = element("div", "ra-progress-head");
    head.append(element("strong", "", Games.displayTitle(game.title)),
        element("span", "ra-percent", progress.mastered ? "Perfect" : `${progress.percent}%`));
    const when = progress.newest ? steamWhen(progress.newest) : "";
    const meta = element("small", "", [`${progress.achieved} of ${progress.possible}`, when ? `last unlock ${when}` : "none unlocked yet"].join(" · "));
    if (when) meta.title = raZoneNote();
    body.append(head, meta, steamBar(progress));
    item.append(gameCover(game, "steam-cover"), body);
    openableRow(item, `Show every achievement in ${Games.displayTitle(game.title)}`, () => openSteamGame(game.id));
    return item;
}

// ---- one Steam game's achievements

function renderSteamBrowser(box) {
    const steam = gamesState.steam;
    const id = steam.openGame;
    const libraryGame = gamesState.items.find(game => game.id === id) || null;
    const panel = element("div", "ra-browser");
    const back = element("button", "secondary ra-back", "Achievements");
    back.prepend(MaestroIcons.create("chevron-left"));
    back.type = "button";
    back.addEventListener("click", () => { steam.openGame = ""; renderAchievements(); });
    panel.append(back);
    const game = steam.lists.get(id);
    if (!game) {
        panel.append(steam.errors.has(id) ? element("p", "settings-note", steam.errors.get(id)) : placeholder("list", 6));
        box.append(panel);
        requestSteamGame(id);
        return;
    }
    const title = libraryGame?.title || game.title;
    const counts = Games.steamCounts(game.achievements);
    const progress = Games.steamProgress({ possible: game.possible, unlocked: game.unlocked, newest: 0 }, id);
    const head = element("div", "ra-browser-head");
    const titles = element("div", "ra-item-body");
    titles.append(element("strong", "ra-browser-title", Games.displayTitle(title)),
        element("small", "", ["Steam", progress?.mastered ? "Perfect" : ""].filter(Boolean).join(" · ")));
    if (progress) titles.append(steamBar(progress));
    titles.append(element("small", "", game.possible
        ? [`${game.unlocked} of ${game.possible} unlocked`, counts.hidden ? `${counts.hidden} hidden still locked` : ""].filter(Boolean).join(" · ")
        : "This game has no achievements."));
    if (game.updated) {
        const saved = element("small", "steam-saved", `As Steam last saved them, ${steamWhen(game.updated)}`);
        saved.title = "Maestro reads Steam's copy on this PC, which Steam updates as it refreshes the game's stats";
        titles.append(saved);
    }
    head.append(libraryGame ? gameCover(libraryGame, "steam-cover ra-browser-icon") : element("span", "ra-image ra-icon ra-browser-icon"), titles);
    panel.append(head);
    const notes = gameNotesBox("achievements", title);
    if (notes) panel.append(notes);

    const tools = element("div", "ra-browser-tools");
    const chips = element("div", "sound-presets ra-filters");
    chips.setAttribute("role", "group");
    chips.setAttribute("aria-label", "Show");
    [["all", "All"], ["locked", "Locked"], ["unlocked", "Unlocked"]].forEach(([key, label]) => {
        const chip = element("button", `sound-preset${steam.filter === key ? " is-on" : ""}`);
        chip.type = "button";
        chip.setAttribute("aria-pressed", String(steam.filter === key));
        chip.append(element("span", "", label), element("b", "", String(counts[key])));
        chip.addEventListener("click", () => { steam.filter = key; renderAchievements(); });
        chips.append(chip);
    });
    if (counts.hidden && steam.showHidden && steam.filter !== "unlocked") {
        const fold = element("button", "link-button", "Fold hidden");
        fold.type = "button";
        fold.title = "Fold the hidden achievements still locked into one row again";
        fold.addEventListener("click", () => { steam.showHidden = false; renderAchievements(); });
        chips.append(fold);
    }
    const sort = element("select", "ra-sort");
    sort.setAttribute("aria-label", "Sort");
    [["order", "Game order"], ["unlocked", "Unlocked first"], ["closest", "Closest to unlocking"]].forEach(([value, label]) => {
        const option = element("option", "", label);
        option.value = value;
        sort.append(option);
    });
    sort.value = steam.sort;
    sort.addEventListener("change", () => { steam.sort = sort.value; renderAchievements(); });
    tools.append(chips, sort);
    panel.append(tools);

    const { list: shown, hidden } = Games.filterSteamAchievements(game.achievements, steam.filter, steam.sort, steam.showHidden);
    const list = element("ol", "ra-unlocks ra-list");
    shown.forEach(item => list.append(steamAchievementItem(id, item)));
    if (hidden) list.append(steamHiddenRow(hidden));
    if (!list.children.length) list.append(element("li", "settings-note", "Nothing here."));
    panel.append(list);
    box.append(panel);
    if (libraryGame) requestCovers([libraryGame]);
}

function steamAchievementItem(id, item) {
    const row = element("li", `ra-with-image ra-achievement${item.unlocked ? " is-earned" : " is-locked"}`);
    const body = element("div", "ra-item-body");
    const head = element("div", "ra-unlock-head");
    head.append(element("strong", "", item.name));
    if (item.hidden) {
        const tag = element("span", "ra-type is-hidden", "Hidden");
        tag.title = "Steam keeps this one hidden until it's unlocked";
        head.append(tag);
    }
    body.append(head);
    if (item.description) body.append(element("p", "", item.description));
    const meta = element("div", "ra-meta");
    const line = element("span", `ra-when ${item.unlocked ? "is-unlocked" : "is-locked"}`);
    if (item.unlocked) {
        line.title = item.time ? `Unlocked · ${raZoneNote()}` : "Unlocked; Steam kept no time";
        line.append(MaestroIcons.create("trophy-filled"), element("span", "sr-only", "Unlocked: "),
            element("small", "", item.time ? raDateText(Games.steamTimeText(item.time)) : "Unlocked"));
    } else {
        line.title = "Not unlocked yet";
        line.append(MaestroIcons.create("lock"), element("small", "", "Locked"));
    }
    meta.append(line);
    if (!item.unlocked && item.progress) meta.append(steamCount(item.progress));
    body.append(meta);
    row.append(steamImage(steamItemToken(id, item), `ra-badge${item.unlocked ? "" : " is-locked"}`), body);
    return row;
}

// Hidden achievements still locked, folded into one row as Steam folds them;
// Show lists them in their places, names and all.
function steamHiddenRow(count) {
    const row = element("li", "ra-with-image steam-hidden");
    const mark = element("span", "ra-image ra-badge is-locked");
    mark.append(MaestroIcons.create("lock"));
    const body = element("div", "ra-item-body");
    body.append(element("strong", "", `${count} hidden ${count === 1 ? "achievement" : "achievements"}`),
        element("p", "", "Steam shows their names only once they're unlocked."));
    const show = element("button", "secondary", "Show");
    show.type = "button";
    show.title = "List them, names and descriptions too";
    show.addEventListener("click", () => { gamesState.steam.showHidden = true; renderAchievements(); });
    row.append(mark, body, show);
    return row;
}

// ---- Next Up, while a Steam game is shown

// Next Up for the Steam game Now Playing shows, when it has achievements: its
// next one, from the game's list, and where the game stands. False leaves Next
// Up to RetroAchievements' last game, as before.
function renderSteamNextUp(shown) {
    const progress = steamProgressFor(shown);
    const steam = gamesState.steam;
    if (!progress || steam.errors.has(shown.id)) return false;
    requestSteamGame(shown.id);
    const list = steam.lists.get(shown.id);
    const panel = $("gamesNextUp");
    panel.hidden = false;
    const head = element("div", "module-head");
    const heading = element("h2", "", "Next Up");
    heading.id = "gamesNextUpTitle";
    if (!list) {
        head.append(heading);
        panel.replaceChildren(head, placeholder("nextup"));
        return true;
    }
    const all = element("button", "link-button has-chevron", "All achievements");
    all.type = "button";
    all.addEventListener("click", () => openSteamGame(shown.id));
    head.append(heading, all);
    const named = element("p", "games-next-game", Games.displayTitle(shown.title));
    named.dataset.key = Games.raTitleKey(shown.title);
    panel.replaceChildren(head, named);
    markNextUpGame();

    const next = Games.steamNext(list);
    if (next?.achievement) panel.append(steamNextTarget(shown.id, next.achievement, "games-next-target"));
    else panel.append(element("p", "module-empty", next ? `Only hidden achievements are left: ${next.hidden}.` : "Every achievement unlocked."));

    const facts = element("dl", "game-facts-list");
    const fact = (label, value) => {
        const row = element("div", "game-fact");
        if (value.length <= 12) row.classList.add("is-short");
        const detail = element("dd", "", value);
        detail.title = value;
        row.append(element("dt", "", label), detail);
        facts.append(row);
    };
    fact("Unlocked", `${list.unlocked} of ${list.possible}`);
    if (next) fact("Still locked", String(next.locked));
    if (next?.hidden) fact("Hidden still locked", String(next.hidden));
    const latest = list.achievements.filter(item => item.unlocked && item.time).sort((a, b) => b.time - a.time)[0];
    if (latest) fact("Latest unlock", `${latest.name}, ${raDateText(Games.steamTimeText(latest.time))}`);
    panel.append(facts);
    return true;
}

// ---- icons

// Asked of Maestro by token (s:<app id>/<file>) as each comes into view;
// Maestro fetches each once from Steam's image server and keeps it in
// data\steam-images. JPEG only. One with no icon shows a trophy.
const STEAM_IMAGE_PATTERN = /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/;
const STEAM_TOKEN_PATTERN = /^s:[1-9]\d{0,9}\/[0-9A-Za-z_-]{1,96}\.jpg$/;

const steamImageWanted = new Set();
let steamImageTimer = 0;
const steamImageWatch = typeof IntersectionObserver === "function" ? new IntersectionObserver(entries => {
    entries.forEach(entry => {
        if (!entry.isIntersecting) return;
        steamImageWatch.unobserve(entry.target);
        steamImageWanted.add(entry.target.dataset.token);
    });
    // What came into view together goes in one ask.
    if (steamImageWanted.size && !steamImageTimer) steamImageTimer = setTimeout(() => {
        steamImageTimer = 0;
        requestSteamImages([...steamImageWanted]);
        steamImageWanted.clear();
    }, 50);
}, { rootMargin: "200px" }) : null;

function steamImage(token, className) {
    const holder = element("span", `ra-image steam-image ${className}`);
    holder.dataset.token = token || "";
    const data = token ? gamesState.raImages.get(token) : "";
    if (data) {
        const image = element("img");
        image.src = data;
        image.alt = "";
        holder.append(image);
    } else if (!token) {
        holder.append(MaestroIcons.create("trophy"));
    } else if (!gamesState.raRequested.has(token)) {
        steamImageWatch?.observe(holder);
    }
    return holder;
}

function requestSteamImages(tokens) {
    const wanted = [...new Set(tokens.filter(token => STEAM_TOKEN_PATTERN.test(token || "")))]
        .filter(token => !gamesState.raImages.has(token) && !gamesState.raRequested.has(token));
    if (!wanted.length) return;
    wanted.forEach(token => gamesState.raRequested.add(token));
    for (let i = 0; i < wanted.length; i += 20) send("GetSteamImages", wanted.slice(i, i + 20).join(","));
}

function handleSteamImage(token, data) {
    if (!STEAM_TOKEN_PATTERN.test(token) || !STEAM_IMAGE_PATTERN.test(data) || data.length > 400000) return;
    gamesState.raImages.set(token, data);
    document.querySelectorAll(".steam-image").forEach(holder => {
        if (holder.dataset.token !== token || holder.querySelector("img")) return;
        const image = element("img");
        image.src = data;
        image.alt = "";
        holder.replaceChildren(image);
    });
}
