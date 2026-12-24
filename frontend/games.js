"use strict";

// Pure logic for the Games tab: formatting, sorting, totals, the game shown
// in an emulator's window title, and defensive parsing of RetroAchievements
// responses (text and numbers only; no URLs or images are taken from them).
(function (global) {
    const EMULATORS = {
        retroarch: "RetroArch",
        dolphin: "Dolphin",
        pcsx2: "PCSX2",
        steam: "Steam",
        pso: "PSO"
    };

    const clean = (value, max) => (typeof value === "string" ? value : "")
        .replace(/[\u0000-\u001f\u007f-\u009f\u200B-\u200F\u202A-\u202E\u2066-\u2069]/g, " ")
        .replace(/\s{2,}/g, " ").trim().slice(0, max);
    const count = value => {
        const number = typeof value === "string" ? Number(value) : value;
        return Number.isFinite(number) && number >= 0 ? Math.floor(number) : 0;
    };

    function formatDuration(seconds) {
        const total = count(seconds);
        if (total < 60) return total ? "<1 m" : "0 m";
        const hours = Math.floor(total / 3600);
        const minutes = Math.floor((total % 3600) / 60);
        if (!hours) return `${minutes} m`;
        return minutes ? `${hours} h ${minutes} m` : `${hours} h`;
    }

    // "YYYY-MM-DDTHH:MM:SS" (local time) to a Date; null if malformed.
    function parseLocal(iso) {
        const m = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2}):(\d{2}))?$/.exec(typeof iso === "string" ? iso : "");
        if (!m) return null;
        const date = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4] || 0), Number(m[5] || 0), Number(m[6] || 0));
        return Number.isNaN(date.getTime()) ? null : date;
    }

    function formatLastPlayed(iso, now = new Date()) {
        const date = parseLocal(iso);
        if (!date) return "";
        const day = d => new Date(d.getFullYear(), d.getMonth(), d.getDate());
        const days = Math.round((day(now) - day(date)) / 86400000);
        if (days <= 0) return "Today";
        if (days === 1) return "Yesterday";
        if (days < 7) return `${days} days ago`;
        return date.toLocaleDateString("en-US", {
            month: "short", day: "numeric",
            ...(date.getFullYear() !== now.getFullYear() ? { year: "numeric" } : {})
        });
    }

    // Last Played's stat (2.19.0): "Tue, Dec 16, 9:40 PM" this year, and
    // "Dec 16, 2025, 9:40 PM" before it (the weekday says little a year on, and
    // the year takes its room). A day with no time (Dolphin's cache file's,
    // 2.20.0) shows alone (dateOnly).
    function formatPlayedAt(iso, { dateOnly = false, now = new Date() } = {}) {
        const date = parseLocal(iso);
        if (!date) return "";
        return date.toLocaleString("en-US", {
            month: "short", day: "numeric",
            ...(date.getFullYear() !== now.getFullYear() ? { year: "numeric" } : { weekday: "short" }),
            ...(dateOnly ? {} : { hour: "numeric", minute: "2-digit" })
        });
    }

    // Drops region, language, revision and dump tags for display:
    // "Super Paper Mario (Europe) (En,Fr,De,Es,It) (Rev 1)" -> "Super Paper Mario".
    function displayTitle(title) {
        const text = clean(title, 200);
        let trimmed = text.replace(/(\s*(\([^()]*\)|\[[^\]]*\]))+\s*$/, "").trim() || text;
        // Library-sorted names read naturally: "Legend of Zelda, The - Ocarina
        // of Time" -> "The Legend of Zelda - Ocarina of Time".
        trimmed = trimmed.replace(/^(.+?), (The|A|An)(?=$| - |: )/, "$2 $1");
        return trimmed;
    }

    // RetroArch's database names, shortened: "Sony - PlayStation" ->
    // "PlayStation", "Nintendo - Super Nintendo Entertainment System" -> "SNES".
    const SYSTEM_NAMES = {
        "Super Nintendo Entertainment System": "SNES",
        "Nintendo Entertainment System": "NES",
        "Mega Drive - Genesis": "Genesis",
        "Game Boy Advance": "GBA",
        "Game Boy Color": "GBC"
    };
    function systemName(system) {
        const text = clean(system, 120).replace(/^(Nintendo|Sony|Sega|SNK|NEC|Atari|Microsoft|Bandai|Coleco|Mattel|Philips|Panasonic) - /, "");
        return SYSTEM_NAMES[text] || text;
    }

    // Most played goes by the time shown (2.20.0: with other devices', where
    // RetroAchievements has it), given as `secondsOf`.
    function sortGames(games, mode = "recent", secondsOf = game => game.seconds) {
        const list = [...games];
        const time = game => parseLocal(game.last)?.getTime() ?? 0;
        if (mode === "time") list.sort((a, b) => secondsOf(b) - secondsOf(a) || time(b) - time(a));
        else if (mode === "title") list.sort((a, b) => displayTitle(a.title).localeCompare(displayTitle(b.title)));
        else list.sort((a, b) => time(b) - time(a) || b.seconds - a.seconds);
        return list;
    }

    function filterGames(games, query = "", emulator = "all") {
        const needle = query.trim().toLocaleLowerCase();
        return games.filter(game =>
            (emulator === "all" || game.emulator === emulator)
            && (!needle || `${game.title} ${game.system} ${EMULATORS[game.emulator] || ""}`.toLocaleLowerCase().includes(needle)));
    }

    function totalsByEmulator(games) {
        const totals = {};
        games.forEach(game => {
            const entry = totals[game.emulator] ||= { emulator: game.emulator, seconds: 0, games: 0 };
            entry.seconds += count(game.seconds);
            if (game.seconds > 0) entry.games++;
        });
        return Object.values(totals).sort((a, b) => b.seconds - a.seconds);
    }

    // The game an emulator is running, from its main window title; "" when
    // it is sitting at its menu.
    function gameFromWindowTitle(emulator, title) {
        const text = clean(title, 200);
        if (!text) return "";
        if (emulator === "dolphin") {
            const parts = text.split(" | ");
            if (parts.length < 2) return "";
            return parts[parts.length - 1].replace(/\s*\([A-Z0-9]{6}\)\s*$/, "").trim();
        }
        if (emulator === "retroarch") {
            const parts = text.split("||").map(part => part.trim()).filter(Boolean);
            return parts.length >= 2 && !/^(retroarch|fps\b|frames\b)/i.test(parts[1]) ? parts[1] : "";
        }
        if (emulator === "pcsx2") return /^pcsx2\b/i.test(text) ? "" : text.replace(/\s+\[[^\]]*\]$/, "");
        return text;
    }

    function parseJson(raw) {
        if (typeof raw !== "string" || raw.length > 2000000) return null;
        try {
            return JSON.parse(raw);
        } catch {
            return null;
        }
    }

    // RetroAchievements images are referred to by token only ("b:12345" for a
    // badge, "i:012345" for a game icon). Anything that isn't a plain badge
    // number or a "/Images/<digits>.png" path is ignored, so no address is
    // ever taken from a response; ASCS builds it from the token.
    function imageToken(kind, value) {
        const text = typeof value === "string" ? value : typeof value === "number" ? String(value) : "";
        if (kind === "b" && /^\d{1,8}$/.test(text)) return `b:${text}`;
        const match = /^\/Images\/(\d{1,8})\.png$/.exec(text);
        if (kind === "i" && match) return `i:${match[1]}`;
        const picture = /^\/UserPic\/([A-Za-z0-9_]{1,32})\.png$/.exec(text);
        if (kind === "u" && picture) return `u:${picture[1]}`;
        return "";
    }

    // RetroAchievements: API_GetUserSummary and API_GetUserRecentlyPlayedGames.
    function parseRetroAchievements(summaryRaw, recentRaw) {
        const result = {
            user: "", userPicture: "", points: 0, softcore: 0, truePoints: 0, rank: 0, ranked: 0, presence: "", presenceDate: "",
            lastGame: "", lastConsole: "", lastGameId: 0, games: [], achievements: []
        };
        const summary = parseJson(summaryRaw);
        if (summary && typeof summary === "object" && !Array.isArray(summary)) {
            result.user = clean(summary.User, 40);
            result.userPicture = imageToken("u", summary.UserPic) || imageToken("u", `/UserPic/${result.user}.png`);
            result.points = count(summary.TotalPoints);
            result.softcore = count(summary.TotalSoftcorePoints);
            result.truePoints = count(summary.TotalTruePoints);
            result.rank = count(summary.Rank);
            result.ranked = count(summary.TotalRanked);
            result.presence = clean(summary.RichPresenceMsg, 160);
            result.presenceDate = raDate(summary.RichPresenceMsgDate);
            result.lastGameId = count(summary.LastGameID);
            if (summary.LastGame && typeof summary.LastGame === "object") {
                result.lastGame = clean(summary.LastGame.Title, 120);
                result.lastConsole = clean(summary.LastGame.ConsoleName, 60);
            }
            const recent = summary.RecentAchievements;
            if (recent && typeof recent === "object") {
                Object.values(recent).slice(0, 20).forEach(game => {
                    if (!game || typeof game !== "object") return;
                    Object.values(game).slice(0, 50).forEach(item => {
                        if (!item || typeof item !== "object") return;
                        const title = clean(item.Title, 120);
                        if (!title) return;
                        result.achievements.push({
                            title,
                            badge: imageToken("b", item.BadgeName),
                            description: clean(item.Description, 200),
                            game: clean(item.GameTitle, 120),
                            gameId: count(item.GameID),
                            points: count(item.Points),
                            date: clean(item.DateAwarded, 19),
                            hardcore: item.HardcoreAchieved === 1 || item.HardcoreAchieved === "1" || item.HardcoreAchieved === true
                        });
                    });
                });
            }
            result.achievements.sort((a, b) => b.date.localeCompare(a.date));
            result.achievements = result.achievements.slice(0, 8);
        }
        const recent = parseJson(recentRaw);
        if (Array.isArray(recent)) {
            result.games = recent.slice(0, 12).map(game => ({
                title: clean(game?.Title, 120),
                id: count(game?.GameID),
                console: clean(game?.ConsoleName, 60),
                achieved: count(game?.NumAchieved),
                icon: imageToken("i", game?.ImageIcon),
                hardcore: count(game?.NumAchievedHardcore),
                possible: count(game?.NumPossibleAchievements),
                last: clean(game?.LastPlayed, 19)
            })).filter(game => game.title).map(game => ({
                ...game,
                percent: game.possible ? Math.min(100, Math.round(game.achieved / game.possible * 100)) : 0,
                mastered: game.possible > 0 && game.hardcore >= game.possible,
                completed: game.possible > 0 && game.achieved >= game.possible
            }));
        }
        return result;
    }

    // ---- the achievement browser (1.9.0)
    const RA_TYPES = new Set(["progression", "win_condition", "missable"]);
    const raDate = value => {
        const text = clean(value, 19);
        return /^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}(:\d{2})?$/.test(text) ? text : "";
    };

    // One game with the user's progress (API_GetGameInfoAndUserProgress).
    // Every value is checked; anything unexpected is left out.
    function parseRaGame(raw) {
        const data = parseJson(raw);
        if (!data || typeof data !== "object" || Array.isArray(data)) return null;
        const players = count(data.NumDistinctPlayers) || count(data.NumDistinctPlayersCasual) + count(data.NumDistinctPlayersHardcore);
        const source = data.Achievements && typeof data.Achievements === "object" ? Object.values(data.Achievements).slice(0, 2000) : [];
        const achievements = source.filter(item => item && typeof item === "object").map(item => {
            const awarded = count(item.NumAwarded);
            return {
                id: count(item.ID), title: clean(item.Title, 120), description: clean(item.Description, 300),
                points: count(item.Points), truePoints: count(item.TrueRatio), badge: imageToken("b", item.BadgeName),
                order: count(item.DisplayOrder), type: RA_TYPES.has(item.type) ? item.type : "",
                earned: raDate(item.DateEarned), earnedHardcore: raDate(item.DateEarnedHardcore),
                rarity: players && item.NumAwarded !== undefined && item.NumAwarded !== null && item.NumAwarded !== "" ? Math.min(100, awarded / players * 100) : null
            };
        }).filter(item => item.title && item.id)
            .sort((a, b) => a.order - b.order || a.id - b.id);
        const earned = achievements.filter(item => item.earned || item.earnedHardcore);
        return {
            id: count(data.ID), title: clean(data.Title, 120), console: clean(data.ConsoleName, 60),
            icon: imageToken("i", data.ImageIcon), award: clean(data.HighestAwardKind, 20), achievements,
            // 2.19.0: the user's time in the game on every device, in seconds.
            playtime: count(data.UserTotalPlaytime),
            earned: earned.length, earnedHardcore: achievements.filter(item => item.earnedHardcore).length,
            points: achievements.reduce((sum, item) => sum + item.points, 0),
            pointsEarned: earned.reduce((sum, item) => sum + item.points, 0),
            pointsHardcore: achievements.filter(item => item.earnedHardcore).reduce((sum, item) => sum + item.points, 0)
        };
    }

    const isEarned = item => Boolean(item.earned || item.earnedHardcore);
    // Unlocked in softcore and not yet in hardcore (2.9.0): what's left to redo.
    const isSoftcoreOnly = item => Boolean(item.earned && !item.earnedHardcore);

    // When an achievement was unlocked, in each mode (2.9.0): the hardcore
    // unlock first, then a softcore one made at another time. RetroAchievements
    // gives a hardcore unlock a softcore date too, usually the same one.
    function raUnlocks(item) {
        const parts = [];
        if (item?.earnedHardcore) parts.push({ mode: "hardcore", date: item.earnedHardcore });
        if (item?.earned && item.earned !== item.earnedHardcore) parts.push({ mode: "softcore", date: item.earned });
        return parts;
    }

    // A progress bar's two parts, in percent of every achievement (2.9.0):
    // unlocked in hardcore, then unlocked in softcore only.
    function raBarParts(possible, achieved, hardcore) {
        if (!(possible > 0)) return { hardcore: 0, softcore: 0 };
        const all = Math.min(possible, Math.max(0, achieved));
        const hard = Math.min(all, Math.max(0, hardcore));
        return { hardcore: hard / possible * 100, softcore: (all - hard) / possible * 100 };
    }

    // The browser's filters: all, locked, earned, missable (earned or not),
    // and progression (including the win condition); sorted in the game's
    // own order, by points, rarest first, or unlocked first (the newest
    // unlock first, then the locked ones in the game's order; 2.3.0).
    function filterRaAchievements(list, filter = "all", sort = "order") {
        const kept = list.filter(item => filter === "locked" ? !isEarned(item)
            : filter === "earned" ? isEarned(item)
            : filter === "softcore" ? isSoftcoreOnly(item)
            : filter === "missable" ? item.type === "missable"
            : filter === "progression" ? item.type === "progression" || item.type === "win_condition"
            : true);
        if (sort === "points") return [...kept].sort((a, b) => b.points - a.points || a.order - b.order);
        if (sort === "rarest") return [...kept].sort((a, b) => (a.rarity ?? 101) - (b.rarity ?? 101) || a.order - b.order);
        if (sort === "unlocked") {
            const when = item => (item.earnedHardcore || item.earned || "").replace("T", " ");
            return [...kept].sort((a, b) => when(b).localeCompare(when(a)) || a.order - b.order);
        }
        return kept;
    }

    function raCounts(list) {
        return {
            all: list.length, locked: list.filter(item => !isEarned(item)).length, earned: list.filter(isEarned).length,
            softcore: list.filter(isSoftcoreOnly).length,
            missable: list.filter(item => item.type === "missable").length,
            progression: list.filter(item => item.type === "progression" || item.type === "win_condition").length
        };
    }

    // "Next up" for a game: the first locked progression (or win) achievement
    // in the game's order, else the first locked one; with how many missable
    // ones are still locked. null when everything is unlocked.
    function nextUp(game) {
        if (!game?.achievements?.length) return null;
        const locked = game.achievements.filter(item => !isEarned(item));
        if (!locked.length) return null;
        const next = locked.find(item => item.type === "progression" || item.type === "win_condition") || locked[0];
        return { achievement: next, locked: locked.length, missableLeft: locked.filter(item => item.type === "missable").length };
    }

    // A game's latest and rarest unlocks, for Next up; null when there are none.
    function raHighlights(game) {
        const earned = (game?.achievements || []).filter(isEarned);
        const when = item => item.earnedHardcore || item.earned;
        const rated = earned.filter(item => item.rarity !== null && item.rarity !== undefined);
        return {
            latest: earned.reduce((best, item) => (!best || when(item) > when(best) ? item : best), null),
            rarest: rated.reduce((best, item) => (!best || item.rarity < best.rarity ? item : best), null)
        };
    }

    // A game's play time (2.19.0): its emulator's own total on this PC, and
    // RetroAchievements' total from every device it was played on, kept apart
    // because the second includes the first. Steam's own total already counts
    // every device, so it has no second.
    function playTimes(game, raSeconds = 0) {
        return { here: count(game?.seconds), all: game?.emulator === "steam" ? 0 : count(raSeconds) };
    }

    // The unlocks of a game's last session (2.19.0): its newest unlocks, each
    // within `gapHours` of the next, when the newest is no more than
    // `windowHours` before the game was last played (else that session had
    // none). An estimate: RetroAchievements keeps no sessions. Newest first.
    function lastSessionUnlocks(game, lastPlayed, options) {
        const timed = (game?.achievements || []).map(item => ({
            item, at: Math.max(...raUnlocks(item).map(part => parseRaTime(part.date)?.getTime() ?? NaN).filter(Number.isFinite))
        })).filter(entry => Number.isFinite(entry.at));
        return newestSession(timed, lastPlayed, options);
    }

    // 2.22.0, shared with Steam's: of unlocks timed { item, at (ms) }, the
    // newest, each within gapHours of the next, when the newest is no more
    // than windowHours before lastPlayed. Newest first.
    function newestSession(timed, lastPlayed, { gapHours = 2, windowHours = 12 } = {}) {
        const end = lastPlayed instanceof Date ? lastPlayed.getTime() : NaN;
        if (!Number.isFinite(end)) return [];
        const sorted = [...timed].sort((a, b) => b.at - a.at);
        if (!sorted.length || sorted[0].at < end - windowHours * 3600000) return [];
        const session = [sorted[0]];
        for (const entry of sorted.slice(1)) {
            if (session[session.length - 1].at - entry.at > gapHours * 3600000) break;
            session.push(entry);
        }
        return session.map(entry => entry.item);
    }

    // The last days' unlocks (API_GetUserRecentAchievements), newest first.
    function parseRaUnlocks(raw) {
        const data = parseJson(raw);
        if (!Array.isArray(data)) return [];
        return data.slice(0, 1000).filter(item => item && typeof item === "object").map(item => ({
            title: clean(item.Title, 120), description: clean(item.Description, 200), badge: imageToken("b", item.BadgeName),
            game: clean(item.GameTitle, 120), gameId: count(item.GameID), points: count(item.Points),
            type: RA_TYPES.has(item.Type) ? item.Type : "", date: raDate(item.Date),
            hardcore: item.HardcoreMode === 1 || item.HardcoreMode === "1" || item.HardcoreMode === true
        })).filter(item => item.title && item.date).sort((a, b) => b.date.localeCompare(a.date));
    }

    // "Top 12%" from a rank among ranked players; "" when unknown.
    function rankPercentile(rank, ranked) {
        if (!rank || !ranked || rank > ranked) return "";
        const percent = rank / ranked * 100;
        return `Top ${percent < 1 ? "1" : Math.ceil(percent)}%`;
    }

    // Matches a library game to a RetroAchievements game by display title,
    // ignoring case and punctuation.
    function titleKey(title) {
        return displayTitle(title).toLocaleLowerCase().replace(/^the\s+/, "").replace(/[^\p{L}\p{N}]+/gu, "");
    }

    // A RetroAchievements title against a library one (2.20.0): its tags
    // ("~Hack~", "~Homebrew~") and accents don't count, on either side, so
    // "~Hack~ Pokémon Polished Crystal" is "Pokemon - Polished Crystal (v3.2.3)".
    function raTitleKey(title) {
        return titleKey(clean(title, 200).replace(/^(\s*~[^~]{1,24}~)+\s*/, "").normalize("NFD").replace(/\p{M}+/gu, ""));
    }

    // Now playing: the library game behind a running item. Steam sends its
    // id; an emulator's game is matched by title within that emulator (the
    // most recently played if several share a title); PSO is its one entry.
    function matchPlayingGame(items, playing) {
        if (!Array.isArray(items) || !playing || typeof playing !== "object") return null;
        if (typeof playing.id === "string" && playing.id) return items.find(game => game.id === playing.id) || null;
        if (playing.emulator === "pso") return items.find(game => game.emulator === "pso") || null;
        const key = titleKey(gameFromWindowTitle(playing.emulator, playing.title));
        if (!key) return null;
        return sortGames(items.filter(game => game.emulator === playing.emulator && titleKey(game.title) === key), "recent")[0] || null;
    }

    // ---- game notes (1.11.1). A note belongs to a game by this key, so the
    // same game on two emulators shares one note. Changing what titleKey
    // returns would disconnect every saved note, and a test pins it.
    function gameNoteKey(title) {
        return [...titleKey(title)].slice(0, 160).join("");
    }

    // The game a running item is showing: its library title when it's in the
    // library, else what its window says ("" at an emulator's menu).
    function playingTitle(items, playing) {
        const matched = matchPlayingGame(items, playing);
        if (matched) return matched.title;
        if (!playing || typeof playing !== "object") return "";
        return playing.emulator === "steam" || playing.emulator === "pso" ? clean(playing.title, 200) : gameFromWindowTitle(playing.emulator, playing.title);
    }

    // What Now Playing shows (2.21.0): the first running item and its library
    // game, or, with nothing running, the last game played; and the title it
    // goes by, which Next Up compares with its own.
    function nowShown(items, playing) {
        const list = Array.isArray(items) ? items : [];
        const lead = Array.isArray(playing) && playing[0] && typeof playing[0] === "object" ? playing[0] : null;
        const game = lead ? matchPlayingGame(list, lead) : null;
        const last = lead ? null : sortGames(list.filter(item => item.last && item.installed !== false), "recent")[0] || null;
        return { lead, game, last, title: lead ? playingTitle(list, lead) : last?.title || "" };
    }

    // When the session of the game with this note key started (0: not running).
    function sessionSince(items, playing, key) {
        if (!key || !Array.isArray(playing)) return 0;
        const running = playing.find(item => gameNoteKey(playingTitle(items, item)) === key);
        return running ? count(running.since) : 0;
    }

    // "Nov 8, 2026, 3:42 PM · 1:12:05 into this session"; the date alone when
    // the game isn't running.
    function sessionStamp(now, since) {
        const date = now.toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" }).replace(/\s/g, " ");
        return since > 0 ? `${date} · ${formatClock(now.getTime() / 1000 - since)} into this session` : date;
    }

    // A session timer: "4:05", "1:02:03".
    function formatClock(seconds) {
        const total = count(seconds);
        const hours = Math.floor(total / 3600);
        const minutes = Math.floor((total % 3600) / 60);
        const secs = String(total % 60).padStart(2, "0");
        return hours ? `${hours}:${String(minutes).padStart(2, "0")}:${secs}` : `${minutes}:${secs}`;
    }

    // ---- site badges (1.11.0): API_GetUserAwards. Only the visible awards, as
    // text and numbers; art only by a numbered token, like every other image.
    const AWARD_TABS = [
        { id: "all", label: "All" },
        { id: "mastered", label: "Mastered" },
        { id: "completed", label: "Completed" },
        { id: "beaten", label: "Beaten" },
        { id: "event", label: "Events" },
        { id: "community", label: "Community" }
    ];
    const AWARD_TEXT = {
        mastered: "Mastered", completed: "Completed", "beaten-hardcore": "Beaten in hardcore",
        "beaten-softcore": "Beaten in softcore", event: "Event award", community: "Community award"
    };
    const AWARD_RANK = { mastered: 4, completed: 3, "beaten-hardcore": 2, "beaten-softcore": 1 };

    function awardKind(type, extra) {
        const hardcore = extra === 1 || extra === "1";
        if (type === "Mastery/Completion") return hardcore ? "mastered" : "completed";
        if (type === "Game Beaten") return hardcore ? "beaten-hardcore" : "beaten-softcore";
        return type === "Event" ? "event" : "community";
    }

    // Each game once, at its highest award; events and community awards aren't games.
    function strongestPerGame(awards) {
        const best = new Map();
        awards.forEach(item => {
            const rank = AWARD_RANK[item.kind];
            if (!rank || !item.gameId) return;
            const held = best.get(item.gameId);
            if (!held || rank > AWARD_RANK[held.kind]) best.set(item.gameId, item);
        });
        return awards.filter(item => !AWARD_RANK[item.kind] || !item.gameId || best.get(item.gameId) === item);
    }

    function awardsInTab(parsed, tab) {
        const awards = Array.isArray(parsed?.awards) ? parsed.awards : [];
        if (tab === "all") return strongestPerGame(awards);
        const inGroup = awards.filter(item => item.group === tab);
        return tab === "beaten" ? strongestPerGame(inGroup) : inGroup;
    }

    function parseRaAwards(raw) {
        const data = parseJson(raw);
        const list = data && Array.isArray(data.VisibleUserAwards) ? data.VisibleUserAwards : [];
        const awards = list.slice(0, 2000).filter(item => item && typeof item === "object").map(item => {
            const type = clean(item.AwardType, 60);
            const kind = awardKind(type, item.AwardDataExtra);
            const stamp = clean(item.AwardedAt, 40);
            const time = /^\d{4}-\d{2}-\d{2}T/.test(stamp) ? Date.parse(stamp) : NaN;
            return {
                kind, group: kind.startsWith("beaten") ? "beaten" : kind,
                title: clean(item.Title, 120) || (kind === "community" ? type : ""),
                console: clean(item.ConsoleName, 60),
                // An event's number isn't a game's, so it can't open one.
                gameId: AWARD_RANK[kind] ? count(item.AwardData) : 0,
                icon: imageToken("i", item.ImageIcon),
                time: Number.isFinite(time) ? time : 0
            };
        }).filter(item => item.title).sort((a, b) => b.time - a.time || a.title.localeCompare(b.title));
        const parsed = { awards, hidden: count(data?.HiddenAwardsCount), counts: {} };
        AWARD_TABS.forEach(tab => { parsed.counts[tab.id] = awardsInTab(parsed, tab.id).length; });
        return parsed;
    }

    // "Mastered on Oct 12, 2026".
    function awardText(item) {
        const label = AWARD_TEXT[item?.kind] || "Award";
        if (!item?.time) return label;
        return `${label} on ${new Date(item.time).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}`;
    }

    // ---- RetroAchievements' times (2.3.0): given in UTC, shown in a time zone.

    // "YYYY-MM-DD HH:MM:SS", in UTC, to a Date; null if malformed.
    function parseRaTime(text) {
        const m = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?$/.exec(typeof text === "string" ? text : "");
        if (!m) return null;
        const date = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4]), Number(m[5]), Number(m[6] || 0)));
        return Number.isNaN(date.getTime()) ? null : date;
    }

    // A time zone's name ("America/New_York") if it's one Windows' browser
    // knows, or "" (meaning this PC's own).
    function cleanZone(zone) {
        if (typeof zone !== "string" || zone.length > 64 || !/^[A-Za-z][A-Za-z0-9_+-]*(\/[A-Za-z0-9_+-]+){0,2}$/.test(zone)) return "";
        try {
            new Intl.DateTimeFormat("en-US", { timeZone: zone });
            return zone;
        } catch {
            return "";
        }
    }

    // A moment's parts in a zone (this PC's when ""): year, month, day,
    // weekday, "3:15 PM", and its day as a number, for counting days.
    function zoneParts(date, zone) {
        const parts = {};
        new Intl.DateTimeFormat("en-US", {
            ...(zone ? { timeZone: zone } : {}),
            year: "numeric", month: "short", day: "numeric", weekday: "short", hour: "numeric", minute: "2-digit", hour12: true
        }).formatToParts(date).forEach(part => { parts[part.type] = part.value; });
        const number = new Intl.DateTimeFormat("en-US", { ...(zone ? { timeZone: zone } : {}), year: "numeric", month: "numeric", day: "numeric" })
            .formatToParts(date).reduce((all, part) => ({ ...all, [part.type]: Number(part.value) }), {});
        return {
            ...parts,
            time: `${parts.hour}:${parts.minute} ${parts.dayPeriod}`,
            dayNumber: Math.round(Date.UTC(number.year, number.month - 1, number.day) / 86400000)
        };
    }

    // "Nov 1, 2026, 3:15 PM" in the zone; "" if malformed.
    function formatRaTime(text, zone = "") {
        const date = parseRaTime(text);
        if (!date) return "";
        const at = zoneParts(date, cleanZone(zone));
        return `${at.month} ${at.day}, ${at.year}, ${at.time}`;
    }

    // A recent time: "Today, 3:15 PM", "Yesterday, 9:02 PM", "Mon, 9:02 PM"
    // within the week, then "Nov 1, 9:02 PM", with the year if not this one.
    function raWhen(text, zone = "", now = new Date()) {
        const date = parseRaTime(text);
        if (!date) return "";
        const clean = cleanZone(zone);
        const at = zoneParts(date, clean);
        const today = zoneParts(now, clean);
        const days = today.dayNumber - at.dayNumber;
        if (days <= 0) return `Today, ${at.time}`;
        if (days === 1) return `Yesterday, ${at.time}`;
        if (days < 7) return `${at.weekday}, ${at.time}`;
        return `${at.month} ${at.day}${at.year === today.year ? "" : `, ${at.year}`}, ${at.time}`;
    }

    // A progress bar's classes: mastered games get the gold one (1.9.1).
    const raBarClass = mastered => (mastered ? "ra-bar is-mastered" : "ra-bar");

    // ---- 2.20.0: the play log by day, for the activity chart. Sessions
    // ([start, end, program, name], Unix seconds) over the last `days` days in
    // this PC's time, each split at midnight: each day's start, its seconds,
    // and its games' seconds, most first. A running session counts up to now.
    function playDays(sessions, now = new Date(), days = 14) {
        const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
        const list = Array.from({ length: days }, (_, index) => {
            const start = new Date(today.getFullYear(), today.getMonth(), today.getDate() - (days - 1 - index));
            return { start, end: new Date(start.getFullYear(), start.getMonth(), start.getDate() + 1), seconds: 0, games: new Map() };
        });
        (Array.isArray(sessions) ? sessions : []).slice(0, 5000).forEach(item => {
            if (!Array.isArray(item)) return;
            const from = count(item[0]) * 1000;
            const to = Math.min(count(item[1]) * 1000, now.getTime());
            if (!(to > from)) return;
            const name = displayTitle(item[3]) || EMULATORS[item[2]] || "";
            list.forEach(day => {
                const overlap = (Math.min(to, day.end.getTime()) - Math.max(from, day.start.getTime())) / 1000;
                if (overlap <= 0) return;
                day.seconds += overlap;
                if (name) day.games.set(name, (day.games.get(name) || 0) + overlap);
            });
        });
        return list.map(day => ({
            start: day.start,
            seconds: Math.round(day.seconds),
            games: [...day.games].map(([title, seconds]) => ({ title, seconds: Math.round(seconds) })).sort((a, b) => b.seconds - a.seconds)
        }));
    }

    // ---- 2.20.0: each game's time on all devices.
    // The games played on RetroAchievements (API_GetUserCompletionProgress): its
    // pages, split by a record separator; each game's id, name and console.
    function parseRaCompletion(raw) {
        if (typeof raw !== "string") return [];
        const games = [];
        raw.split("\u001e").slice(0, 4).forEach(page => {
            const data = parseJson(page);
            const results = Array.isArray(data?.Results) ? data.Results : Array.isArray(data?.results) ? data.results : [];
            results.slice(0, 500).forEach(item => {
                if (!item || typeof item !== "object") return;
                const id = count(item.GameID ?? item.gameId);
                const title = clean(item.Title ?? item.title, 120);
                // 2.21.0: with its achievements, for the Library's column.
                if (id && title) games.push({ id, title, console: clean(item.ConsoleName ?? item.consoleName, 60),
                    possible: count(item.MaxPossible ?? item.maxPossible), achieved: count(item.NumAwarded ?? item.numAwarded),
                    hardcore: count(item.NumAwardedHardcore ?? item.numAwardedHardcore) });
            });
        });
        return games;
    }

    // Whether a library game's system is a RetroAchievements console: the same
    // words, or one of the console's names ("SNES/Super Famicom").
    const RA_CONSOLE_OF = { SNES: "SNES", NES: "NES", Genesis: "Genesis", GBA: "Game Boy Advance", GBC: "Game Boy Color" };
    const consoleKey = text => clean(text, 120).toLocaleLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
    function sameConsole(system, raConsole) {
        const ours = consoleKey(RA_CONSOLE_OF[systemName(system)] || systemName(system));
        return Boolean(ours) && clean(raConsole, 60).split("/").some(name => consoleKey(name) === ours);
    }

    // Each library game's RetroAchievements id, matched by name, and by console
    // when two of the user's games share a name. Steam's and PSO's games aren't
    // RetroAchievements', and Steam's time already counts every device.
    function matchRaIds(items, completion) {
        const byName = new Map();
        (Array.isArray(completion) ? completion : []).forEach(game => {
            const key = raTitleKey(game.title);
            if (!key) return;
            if (!byName.has(key)) byName.set(key, []);
            byName.get(key).push(game);
        });
        const ids = new Map();
        (Array.isArray(items) ? items : []).forEach(game => {
            if (game.emulator === "steam" || game.emulator === "pso") return;
            const found = byName.get(raTitleKey(game.title)) || [];
            const pick = found.length === 1 ? found[0] : found.find(entry => sameConsole(game.system, entry.console));
            if (pick) ids.set(game.id, pick.id);
        });
        return ids;
    }

    // 2.21.0: each library game's achievements, for the Library's column, read
    // once a render. From the list of games played there (at most a day old),
    // matched by id as matchRaIds matches them, and from the recent games,
    // which are fresher, where a game is among them. A recent game not matched
    // by id is found by name, as a game's details find it; never for Steam or
    // PSO, whose games aren't RetroAchievements'.
    function libraryAchievements(items, completion, recent, matches) {
        const progress = game => {
            const possible = count(game.possible), achieved = Math.min(count(game.achieved), possible), hardcore = Math.min(count(game.hardcore), achieved);
            return { possible, achieved, hardcore, mastered: possible > 0 && hardcore >= possible };
        };
        const byId = new Map();
        (Array.isArray(completion) ? completion : []).forEach(game => { if (game?.id) byId.set(game.id, progress(game)); });
        const byName = new Map();
        (Array.isArray(recent) ? recent : []).forEach(game => {
            if (!game) return;
            if (game.id) byId.set(game.id, progress(game));
            const key = raTitleKey(game.title);
            if (key && !byName.has(key)) byName.set(key, progress(game));
        });
        const found = new Map();
        (Array.isArray(items) ? items : []).forEach(game => {
            const id = matches?.get(game.id);
            const entry = id ? byId.get(id) : game.emulator === "steam" || game.emulator === "pso" ? null : byName.get(raTitleKey(game.title));
            if (entry?.possible) found.set(game.id, entry);
        });
        return found;
    }

    // Whether a game's kept time is due to be asked again: never asked, or
    // played since it was, here (`game.last`) or where RetroAchievements saw it
    // (`raLast`, ms, from its recently played list). Time elsewhere grows only
    // while RetroAchievements sees the game played, so nothing else ages it.
    function raTimeDue(kept, game, raLast = 0) {
        if (!kept) return true;
        const here = parseLocal(game?.last)?.getTime() ?? 0;
        return kept.at * 1000 < Math.max(here, Number.isFinite(raLast) ? raLast : 0);
    }

    // RetroAchievements' recently played list (API_GetUserRecentlyPlayedGames):
    // each game's id and when it was last played, in ms.
    function raRecentPlayed(raw) {
        const played = new Map();
        const list = parseJson(raw);
        (Array.isArray(list) ? list.slice(0, 50) : []).forEach(item => {
            const id = count(item?.GameID);
            const at = parseRaTime(clean(item?.LastPlayed, 19))?.getTime();
            if (id && Number.isFinite(at)) played.set(id, Math.max(played.get(id) || 0, at));
        });
        return played;
    }

    // The games played on RetroAchievements that aren't in the library, with
    // the time it recorded for them: Play Time's "Other devices only" row. A
    // game with no time kept, or none recorded, isn't counted.
    function otherDeviceGames(completion, matches, times) {
        const mine = new Set(matches instanceof Map ? matches.values() : []);
        const seen = new Set();
        let games = 0, seconds = 0;
        (Array.isArray(completion) ? completion : []).forEach(game => {
            if (mine.has(game.id) || seen.has(game.id)) return;
            seen.add(game.id);
            const kept = times instanceof Map ? count(times.get(game.id)?.seconds) : 0;
            if (kept > 0) {
                games++;
                seconds += kept;
            }
        });
        return { games, seconds };
    }

    // Sync now's line in Games › Setup: what it does, how far it has got, or how
    // it ended. `when` is the last whole sync, as shown ("" for none). Each fits
    // two lines of Setup's narrowest column, which keeps two lines' room.
    function raSyncText(sync, when) {
        const of = `${sync?.done || 0} of ${sync?.total || 0}`;
        const reason = sync?.message || "no answer";
        switch (sync?.state) {
            case "listing": return "Getting the list of games you've played there…";
            case "running": return `Syncing ${of} games; it carries on whatever page shows.`;
            case "stopping": return `Stopping at ${of}…`;
            case "done": return `Synced ${when}: ${sync.total ? `${sync.total} game${sync.total === 1 ? "" : "s"} asked` : "every time was up to date"}.`;
            case "stopped": return `Stopped at ${of}. The times so far are kept.`;
            case "error": return sync.total ? `Stopped at ${of}: ${reason}. Times so far are kept.` : `Couldn't sync: ${reason}.`;
            default: return when ? `Last synced ${when}.` : "Asks RetroAchievements for each game's time, one every 2 seconds.";
        }
    }

    // A time split between this PC and other devices. RetroAchievements counts
    // only time signed in, so its total can be less than this PC's: the total
    // is then this PC's, and nothing is put down to other devices.
    function splitTime(here, all) {
        const mine = count(here);
        const total = Math.max(mine, count(all));
        return { here: mine, other: total - mine, total };
    }

    // Play Time's totals on all devices: each program's games at
    // RetroAchievements' time where it's known (it includes this PC's), else
    // this PC's, split as above. `known` counts the games RetroAchievements timed.
    function allDeviceTotals(games, raSeconds) {
        const totals = {};
        (Array.isArray(games) ? games : []).forEach(game => {
            const entry = totals[game.emulator] ||= { emulator: game.emulator, seconds: 0, here: 0, other: 0, known: 0 };
            const { here, all } = playTimes(game, raSeconds(game));
            const split = splitTime(here, all);
            entry.seconds += split.total;
            entry.here += split.here;
            entry.other += split.other;
            if (all) entry.known++;
        });
        return totals;
    }

    // Last Played's shelf (2.20.0): the games played before it, newest first,
    // that can be started from here.
    function gamesBefore(items, lastId, howMany = 4) {
        return sortGames((Array.isArray(items) ? items : []).filter(game => game.id !== lastId && game.last && game.launchable && game.installed !== false), "recent")
            .slice(0, howMany);
    }

    // Covers Maestro says no longer fit their game (2.20.0): its cover changed,
    // or its id is now another game's. Each goes, and is asked for again when
    // the game is drawn. Returns how many the page held.
    function dropStaleCovers(covers, requested, ids) {
        let dropped = 0;
        for (const id of Array.isArray(ids) ? ids : []) {
            if (typeof id !== "string") continue;
            if (covers.delete(id)) dropped++;
            requested.delete(id);
        }
        return dropped;
    }

    // ---- Steam achievements (2.22.0), read by Maestro from Steam's own files.
    // Steam's ids are the library's ("st:" and the app id); its icons are file
    // names only, which Maestro turns into addresses itself.
    const STEAM_ID = /^st:[1-9]\d{0,9}$/;
    const STEAM_ICON = /^[0-9A-Za-z_-]{1,96}\.jpg$/;

    // The summary (steamAchievements): each library game with achievements, by
    // id, as { possible, unlocked, newest } (newest unlock, Unix seconds), and
    // the newest unlocks of all, newest first. Anything that doesn't fit is
    // left out.
    function parseSteamSummary(data) {
        const games = new Map(), recent = [];
        if (data && data.games && typeof data.games === "object" && !Array.isArray(data.games)) {
            Object.entries(data.games).slice(0, 5000).forEach(([id, entry]) => {
                if (!STEAM_ID.test(id) || !Array.isArray(entry)) return;
                const possible = Math.min(count(entry[0]), 5000);
                if (possible) games.set(id, { possible, unlocked: Math.min(count(entry[1]), possible), newest: count(entry[2]) });
            });
        }
        (Array.isArray(data?.recent) ? data.recent : []).slice(0, 12).forEach(entry => {
            if (!Array.isArray(entry) || !STEAM_ID.test(entry[0])) return;
            const name = clean(entry[2], 160);
            if (name && count(entry[1])) recent.push({ id: entry[0], time: count(entry[1]), name, icon: STEAM_ICON.test(entry[3]) ? entry[3] : "" });
        });
        return { games, recent, at: count(data?.at) };
    }

    // A Steam game's progress, shaped as RetroAchievements' is where the
    // Library and Now Playing show one: every achievement unlocked is Perfect,
    // in gold as Mastered is. `steam` tells them apart; it has no hardcore.
    function steamProgress(entry, id) {
        if (!entry?.possible) return null;
        const achieved = Math.min(entry.unlocked, entry.possible);
        return {
            steam: true, gameId: id, possible: entry.possible, achieved, hardcore: achieved,
            percent: Math.floor(achieved / entry.possible * 100), mastered: achieved >= entry.possible, newest: entry.newest
        };
    }

    // The Library's column for Steam's games, by id alone.
    function steamLibraryAchievements(items, games) {
        const found = new Map();
        (Array.isArray(items) ? items : []).forEach(game => {
            const progress = game?.emulator === "steam" && games instanceof Map ? steamProgress(games.get(game.id), game.id) : null;
            if (progress) found.set(game.id, progress);
        });
        return found;
    }

    // One game's list (steamGame): its achievements in Steam's order, each with
    // its count so far for one counted toward. Null when it doesn't fit.
    function parseSteamGame(data) {
        if (!data || !STEAM_ID.test(data.id) || !Array.isArray(data.achievements)) return null;
        const achievements = data.achievements.slice(0, 5000).filter(item => item && typeof item === "object").map((item, index) => {
            const max = Array.isArray(item.progress) ? count(item.progress[1]) : 0;
            const unlocked = item.unlocked === true;
            return {
                key: clean(item.key, 128), name: clean(item.name, 160) || `Achievement ${index + 1}`, description: clean(item.desc, 400),
                hidden: item.hidden === true, icon: STEAM_ICON.test(item.icon) ? item.icon : "", gray: STEAM_ICON.test(item.gray) ? item.gray : "",
                unlocked, time: unlocked ? count(item.time) : 0,
                progress: max ? { now: Math.min(count(item.progress[0]), max), max } : null, order: index
            };
        });
        return {
            id: data.id, title: clean(data.title, 160), updated: count(data.updated), achievements,
            possible: achievements.length, unlocked: achievements.filter(item => item.unlocked).length
        };
    }

    // How many each of the browser's filters shows; hidden counts those still
    // locked, which stay folded until shown.
    function steamCounts(achievements) {
        const list = Array.isArray(achievements) ? achievements : [];
        const unlocked = list.filter(item => item.unlocked).length;
        return { all: list.length, locked: list.length - unlocked, unlocked, hidden: list.filter(item => item.hidden && !item.unlocked).length };
    }

    // The browser's list: filtered (all, locked, unlocked) and sorted (Steam's
    // order, newest unlocks first, or closest to unlocking: furthest along its
    // count, then the rest in Steam's order, unlocked ones last). Unless shown,
    // hidden achievements still locked are left out and counted in `hidden`.
    function filterSteamAchievements(achievements, filter = "all", sort = "order", showHidden = false) {
        let list = (Array.isArray(achievements) ? achievements : [])
            .filter(item => (filter === "locked" ? !item.unlocked : filter === "unlocked" ? item.unlocked : true));
        const folded = item => item.hidden && !item.unlocked;
        const hidden = showHidden ? 0 : list.filter(folded).length;
        if (!showHidden) list = list.filter(item => !folded(item));
        const along = item => (item.unlocked ? -1 : item.progress ? item.progress.now / item.progress.max : 0);
        if (sort === "unlocked") list = [...list].sort((a, b) => (b.unlocked - a.unlocked) || (b.time - a.time) || (a.order - b.order));
        else if (sort === "closest") list = [...list].sort((a, b) => (along(b) - along(a)) || (a.order - b.order));
        return { list, hidden };
    }

    // What to work toward next: of the achievements still locked and not
    // hidden, the one furthest along its count, else the first in Steam's
    // order. Null once every one is unlocked; while only hidden ones are left,
    // `achievement` is null and `hidden` says how many.
    function steamNext(game) {
        const locked = (game?.achievements || []).filter(item => !item.unlocked);
        if (!locked.length) return null;
        const visible = locked.filter(item => !item.hidden);
        const counted = visible.filter(item => item.progress && item.progress.now > 0)
            .sort((a, b) => (b.progress.now / b.progress.max - a.progress.now / a.progress.max) || (a.order - b.order));
        return { achievement: counted[0] || visible[0] || null, locked: locked.length, hidden: locked.length - visible.length };
    }

    // A Steam game's last session's unlocks, found as lastSessionUnlocks finds
    // RetroAchievements'. Newest first.
    function steamSessionUnlocks(game, lastPlayed, options) {
        const timed = (game?.achievements || []).filter(item => item.unlocked && item.time > 0)
            .map(item => ({ item, at: item.time * 1000 }));
        return newestSession(timed, lastPlayed, options);
    }

    // Steam's Unix seconds as RetroAchievements writes times (UTC), so both
    // read the same through formatRaTime and raWhen; "" for none.
    function steamTimeText(seconds) {
        const value = count(seconds);
        return value ? new Date(value * 1000).toISOString().slice(0, 19).replace("T", " ") : "";
    }

    // The image token Maestro asks for an icon by: the app id and the file.
    function steamIconToken(id, icon) {
        return STEAM_ID.test(id) && STEAM_ICON.test(icon) ? `s:${id.slice(3)}/${icon}` : "";
    }

    global.ASCSGames = {
        raBarClass, raUnlocks, raBarParts, EMULATORS, systemName, formatDuration, formatLastPlayed, formatPlayedAt, parseLocal, displayTitle, sortGames,
        filterGames, totalsByEmulator, gameFromWindowTitle, parseRetroAchievements, rankPercentile, titleKey, imageToken,
        matchPlayingGame, formatClock, parseRaGame, filterRaAchievements, raCounts, nextUp, raHighlights, parseRaUnlocks,
        playTimes, lastSessionUnlocks,
        AWARD_TABS, parseRaAwards, awardsInTab, awardText,
        gameNoteKey, playingTitle, nowShown, sessionSince, sessionStamp,
        parseRaTime, cleanZone, formatRaTime, raWhen,
        playDays, parseRaCompletion, sameConsole, matchRaIds, libraryAchievements, raTimeDue, allDeviceTotals, gamesBefore, splitTime, raTitleKey,
        dropStaleCovers, raRecentPlayed, otherDeviceGames, raSyncText,
        parseSteamSummary, steamProgress, steamLibraryAchievements, parseSteamGame, steamCounts, filterSteamAchievements,
        steamNext, steamSessionUnlocks, steamTimeText, steamIconToken
    };
})(globalThis);
