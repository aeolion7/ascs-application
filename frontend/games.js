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
    // the year takes its room). Dolphin's time is a cache file's, so it shows
    // the day alone (dateOnly).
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

    function sortGames(games, mode = "recent") {
        const list = [...games];
        const time = game => parseLocal(game.last)?.getTime() ?? 0;
        if (mode === "time") list.sort((a, b) => b.seconds - a.seconds || time(b) - time(a));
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
    function lastSessionUnlocks(game, lastPlayed, { gapHours = 2, windowHours = 12 } = {}) {
        const end = lastPlayed instanceof Date ? lastPlayed.getTime() : NaN;
        if (!Number.isFinite(end)) return [];
        const timed = (game?.achievements || []).map(item => ({
            item, at: Math.max(...raUnlocks(item).map(part => parseRaTime(part.date)?.getTime() ?? NaN).filter(Number.isFinite))
        })).filter(entry => Number.isFinite(entry.at)).sort((a, b) => b.at - a.at);
        if (!timed.length || timed[0].at < end - windowHours * 3600000) return [];
        const session = [timed[0]];
        for (const entry of timed.slice(1)) {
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

    global.ASCSGames = {
        raBarClass, raUnlocks, raBarParts, EMULATORS, systemName, formatDuration, formatLastPlayed, formatPlayedAt, parseLocal, displayTitle, sortGames,
        filterGames, totalsByEmulator, gameFromWindowTitle, parseRetroAchievements, rankPercentile, titleKey, imageToken,
        matchPlayingGame, formatClock, parseRaGame, filterRaAchievements, raCounts, nextUp, raHighlights, parseRaUnlocks,
        playTimes, lastSessionUnlocks,
        AWARD_TABS, parseRaAwards, awardsInTab, awardText,
        gameNoteKey, playingTitle, sessionSince, sessionStamp,
        parseRaTime, cleanZone, formatRaTime, raWhen
    };
})(globalThis);
