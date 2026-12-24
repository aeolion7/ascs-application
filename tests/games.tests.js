"use strict";

(function () {
    const G = globalThis.ASCSGames;
    const { check, equal } = globalThis.TestHarness;

    equal("bar: mastered is gold", G.raBarClass(true), "ra-bar is-mastered");
    equal("bar: otherwise plain", G.raBarClass(false), "ra-bar");
    equal("bar: no data is plain", G.raBarClass(undefined), "ra-bar");
    equal("duration hours and minutes", G.formatDuration(41406), "11 h 30 m");
    equal("duration minutes", G.formatDuration(780), "13 m");
    equal("duration whole hours", G.formatDuration(7200), "2 h");
    equal("duration under a minute", G.formatDuration(5), "<1 m");
    equal("duration zero", G.formatDuration(0), "0 m");
    equal("duration rejects junk", G.formatDuration("lots"), "0 m");

    const now = new Date(2026, 10, 3, 12);
    equal("played today", G.formatLastPlayed("2026-11-03T00:10:00", now), "Today");
    equal("played yesterday", G.formatLastPlayed("2026-11-02T23:00:00", now), "Yesterday");
    equal("played days ago", G.formatLastPlayed("2026-10-30T10:00:00", now), "4 days ago");
    equal("played earlier this year", G.formatLastPlayed("2026-08-29T00:35:21", now), "Aug 29");
    equal("played last year", G.formatLastPlayed("2025-12-01T00:00:00", now), "Dec 1, 2025");
    equal("never played", G.formatLastPlayed("", now), "");
    equal("malformed date", G.formatLastPlayed("yesterday", now), "");
    // 2.19.0: Last Played's own date and time
    equal("played at: this year, day and time", G.formatPlayedAt("2026-10-30T21:40:05", { now }), "Fri, Oct 30, 9:40 PM");
    equal("played at: another year gets its year, not its weekday", G.formatPlayedAt("2025-12-16T09:05:00", { now }), "Dec 16, 2025, 9:05 AM");
    equal("played at: another year's day alone", G.formatPlayedAt("2025-12-16T09:05:00", { now, dateOnly: true }), "Dec 16, 2025");
    equal("played at: the day alone", G.formatPlayedAt("2026-10-30T21:40:05", { now, dateOnly: true }), "Fri, Oct 30");
    equal("played at: a date with no time", G.formatPlayedAt("2026-08-29", { now, dateOnly: true }), "Sat, Aug 29");
    equal("played at: nothing for nothing", G.formatPlayedAt("", { now }), "");
    equal("played at: malformed", G.formatPlayedAt("10/30/2026 9:40 PM", { now }), "");

    equal("tags dropped for display", G.displayTitle("Super Paper Mario (Europe) (En,Fr,De,Es,It) (Rev 1)"), "Super Paper Mario");
    equal("dump tags dropped", G.displayTitle("Super Mario 64 (U) [!]"), "Super Mario 64");
    equal("inner parentheses kept", G.displayTitle("Ys (Book I & II) Remake (USA)"), "Ys (Book I & II) Remake");
    equal("library-sorted article moves to the front", G.displayTitle("Legend of Zelda, The - Ocarina of Time (USA)"), "The Legend of Zelda - Ocarina of Time");
    equal("trailing article moves to the front", G.displayTitle("Adventures of Lolo, The (USA)"), "The Adventures of Lolo");
    equal("a comma inside a title stays", G.displayTitle("Hello, World (USA)"), "Hello, World");
    equal("a title that is only tags is kept", G.displayTitle("(Prototype)"), "(Prototype)");

    equal("system name without maker", G.systemName("Sony - PlayStation"), "PlayStation");
    equal("system name shortened", G.systemName("Nintendo - Super Nintendo Entertainment System"), "SNES");
    equal("Genesis shortened", G.systemName("Sega - Mega Drive - Genesis"), "Genesis");
    equal("plain system unchanged", G.systemName("PlayStation 2"), "PlayStation 2");

    const games = [
        { id: "ra:1", title: "Brave Fencer Musashi (USA)", emulator: "retroarch", system: "Sony - PlayStation", seconds: 41406, last: "2026-10-07T19:44:50" },
        { id: "gc:R8PP01", title: "Super Paper Mario (Europe)", emulator: "dolphin", system: "Wii", seconds: 82409, last: "2026-06-19T17:30:00" },
        { id: "ps2:SLUS-21115", title: "Okami (USA)", emulator: "pcsx2", system: "PlayStation 2", seconds: 600, last: "2026-11-02T21:00:00" },
        { id: "ra:2", title: "Mario Paint (Japan, USA)", emulator: "retroarch", system: "SNES", seconds: 0, last: "" }
    ];
    equal("recent first", G.sortGames(games).map(g => g.id).join(), "ps2:SLUS-21115,ra:1,gc:R8PP01,ra:2");
    equal("most played first", G.sortGames(games, "time")[0].id, "gc:R8PP01");
    equal("A to Z by display title", G.sortGames(games, "title")[0].id, "ra:1");
    check("sorting does not change the input", games[0].id === "ra:1");
    equal("filter by emulator", G.filterGames(games, "", "retroarch").length, 2);
    equal("filter by text", G.filterGames(games, "paper").length, 1);
    equal("filter by system", G.filterGames(games, "playstation 2").length, 1);
    const totals = G.totalsByEmulator(games);
    equal("totals sorted by time", totals[0].emulator, "dolphin");
    equal("totals count played games", totals.find(t => t.emulator === "retroarch").games, 1);

    equal("Dolphin window title", G.gameFromWindowTitle("dolphin", "Dolphin 2512 | JIT64 DC | D3D12 | HLE | Super Paper Mario (R8PP01)"), "Super Paper Mario");
    equal("Dolphin at its menu", G.gameFromWindowTitle("dolphin", "Dolphin 2512"), "");
    equal("RetroArch window title", G.gameFromWindowTitle("retroarch", "RetroArch Beetle PSX HW 0.9.44 || Brave Fencer Musashi (USA) || FPS: 60"), "Brave Fencer Musashi (USA)");
    equal("RetroArch: a game ASCS added", G.gameFromWindowTitle("retroarch", "RetroArch || Golden Axe (World)"), "Golden Axe (World)");
    equal("RetroArch: FPS isn't a game", G.gameFromWindowTitle("retroarch", "RetroArch X || FPS: 60"), "");
    equal("RetroArch at its menu", G.gameFromWindowTitle("retroarch", "RetroArch"), "");
    equal("PCSX2 window title", G.gameFromWindowTitle("pcsx2", "Okami [SLUS-21115]"), "Okami");
    equal("PCSX2 at its menu", G.gameFromWindowTitle("pcsx2", "PCSX2 v2.4.0"), "");

    const summary = JSON.stringify({
        User: "LionSamurai", TotalPoints: "1234", Rank: 5678, TotalRanked: 90000, RichPresenceMsg: "Exploring\u0007 Hyrule",
        RecentAchievements: {
            "1": {
                "10": { ID: 10, Title: "First Steps", Description: "Start", Points: 5, GameTitle: "Zelda", DateAwarded: "2026-11-01 10:00:00", HardcoreAchieved: 1, BadgeURL: "javascript:alert(1)" },
                "11": { ID: 11, Title: "", Points: 5 }
            },
            "2": { "20": { ID: 20, Title: "Later", Points: "10", GameTitle: "Mario", DateAwarded: "2026-11-02 09:00:00", HardcoreAchieved: 0 } }
        }
    });
    const recent = JSON.stringify([
        { GameID: 1, Title: "Zelda", ConsoleName: "N64", NumAchieved: 12, NumPossibleAchievements: "40", LastPlayed: "2026-11-01 10:05:00", ImageIcon: "/x.png" },
        { Title: 42 }
    ]);
    const ra = G.parseRetroAchievements(summary, recent);
    equal("RA user", ra.user, "LionSamurai");
    equal("RA points from a string", ra.points, 1234);
    equal("RA presence cleaned", ra.presence, "Exploring Hyrule");
    equal("RA achievements without titles dropped", ra.achievements.length, 2);
    equal("RA newest achievement first", ra.achievements[0].title, "Later");
    equal("RA hardcore flag", ra.achievements[1].hardcore, true);
    check("RA never returns URLs", !JSON.stringify(ra).includes("javascript:") && !JSON.stringify(ra).includes("/x.png"));
    equal("RA games keep valid entries", ra.games.length, 1);
    equal("RA progress", `${ra.games[0].achieved}/${ra.games[0].possible}`, "12/40");
    equal("RA progress percent", ra.games[0].percent, 30);
    equal("RA not mastered", ra.games[0].mastered, false);
    const mastered = G.parseRetroAchievements("{}", JSON.stringify([{ Title: "Tetris", NumAchieved: 10, NumAchievedHardcore: 10, NumPossibleAchievements: 10 }]));
    check("RA mastered when every achievement is hardcore", mastered.games[0].mastered && mastered.games[0].completed);
    const last = G.parseRetroAchievements(JSON.stringify({ LastGame: { Title: "Zelda", ConsoleName: "N64" }, TotalSoftcorePoints: "12" }), "[]");
    equal("RA last game", `${last.lastGame} / ${last.lastConsole}`, "Zelda / N64");
    equal("RA softcore points", last.softcore, 12);
    equal("rank percentile", G.rankPercentile(5678, 90000), "Top 7%");
    equal("rank percentile floor", G.rankPercentile(10, 90000), "Top 1%");
    equal("unknown rank", G.rankPercentile(0, 90000), "");
    equal("title keys match across styles", G.titleKey("Legend of Zelda, The - Ocarina of Time (USA)"), G.titleKey("The Legend of Zelda: Ocarina of Time"));
    equal("Steam is a known source", G.EMULATORS.steam, "Steam");
    equal("badge token", G.imageToken("b", "12345"), "b:12345");
    equal("numeric badge token", G.imageToken("b", 678), "b:678");
    equal("icon token", G.imageToken("i", "/Images/012345.png"), "i:012345");
    equal("badge URL rejected", G.imageToken("b", "https://evil.example/x.png"), "");
    equal("icon traversal rejected", G.imageToken("i", "/Images/../../x.png"), "");
    equal("icon with query rejected", G.imageToken("i", "/Images/1.png?x=1"), "");
    equal("badge with suffix rejected", G.imageToken("b", "123_lock"), "");
    equal("user picture token", G.imageToken("u", "/UserPic/Some_Player1.png"), "u:Some_Player1");
    equal("user picture traversal rejected", G.imageToken("u", "/UserPic/../../x.png"), "");
    equal("user picture from elsewhere rejected", G.imageToken("u", "https://evil.example/UserPic/x.png"), "");
    equal("a badge isn't a picture", G.imageToken("u", "/Images/1.png"), "");
    equal("the summary's picture", G.parseRetroAchievements(JSON.stringify({ User: "Any", UserPic: "/UserPic/Any.png" }), "[]").userPicture, "u:Any");
    equal("no picture field: built from the name", G.parseRetroAchievements(JSON.stringify({ User: "Any" }), "[]").userPicture, "u:Any");
    equal("a name that can't be a path gets none", G.parseRetroAchievements(JSON.stringify({ User: "a/../b" }), "[]").userPicture, "");
    const withImages = G.parseRetroAchievements(JSON.stringify({ RecentAchievements: { "1": { "5": { Title: "A", BadgeName: "250336", DateAwarded: "2026-11-01 10:00:00" } } } }),
        JSON.stringify([{ Title: "Zelda", ImageIcon: "/Images/066043.png", NumAchieved: 1, NumPossibleAchievements: 2 }]));
    equal("RA achievement badge token", withImages.achievements[0].badge, "b:250336");
    equal("RA game icon token", withImages.games[0].icon, "i:066043");
    equal("RA tolerates garbage", G.parseRetroAchievements("{nope", "[").games.length, 0);
    equal("RA tolerates an error object", G.parseRetroAchievements('{"message":"Unauthenticated."}', '{"message":"x"}').user, "");

    // Now playing
    const library = [
        { id: "ra:1", emulator: "retroarch", title: "Brave Fencer Musashi (USA)", last: "2026-10-01T10:00:00", seconds: 10 },
        { id: "ra:2", emulator: "retroarch", title: "Brave Fencer Musashi (Japan)", last: "2026-11-01T10:00:00", seconds: 20 },
        { id: "do:1", emulator: "dolphin", title: "Super Paper Mario (Europe) (En,Fr,De,Es,It)", last: "", seconds: 0 },
        { id: "st:220", emulator: "steam", title: "Half-Life 2", last: "", seconds: 0 },
        { id: "pso", emulator: "pso", title: "Phantasy Star Online: Blue Burst", last: "", seconds: 0 }
    ];
    equal("now playing: RetroArch by title, most recent copy", G.matchPlayingGame(library, { emulator: "retroarch", title: "RetroArch Beetle PSX HW 0.9.44 || Brave Fencer Musashi (USA) || FPS: 60" })?.id, "ra:2");
    equal("now playing: Dolphin across region tags", G.matchPlayingGame(library, { emulator: "dolphin", title: "Dolphin 2512 | JIT64 DC | D3D12 | HLE | Super Paper Mario (R8PP01)" })?.id, "do:1");
    equal("now playing: Steam by id", G.matchPlayingGame(library, { emulator: "steam", title: "Half-Life 2", id: "st:220" })?.id, "st:220");
    equal("now playing: PSO", G.matchPlayingGame(library, { emulator: "pso", title: "x" })?.id, "pso");
    equal("now playing: an emulator at its menu matches nothing", G.matchPlayingGame(library, { emulator: "retroarch", title: "RetroArch" }), null);
    // Game notes (1.11.1). These keys are saved in notes, so they must not change.
    equal("note key: pinned", G.gameNoteKey("Legend of Zelda, The - Ocarina of Time (USA)"), "legendofzeldaocarinaoftime");
    equal("note key: pinned with digits and accents", G.gameNoteKey("Pokémon Red 2 [T+Eng]"), "pokémonred2");
    equal("note key: regions share a note", G.gameNoteKey("Super Paper Mario (USA)"), G.gameNoteKey("Super Paper Mario (Europe)"));
    equal("note key: nothing usable", G.gameNoteKey("!!!"), "");
    equal("note key: capped at 160 characters", [...G.gameNoteKey("ゼ".repeat(180))].length, 160);
    check("note key: a long title never splits a character", /^[\p{L}\p{N}]+$/u.test(G.gameNoteKey("😀a".repeat(5) + "𝒜".repeat(180))));
    equal("playing title: the library's when matched", G.playingTitle(library, { emulator: "steam", title: "Other", id: "st:220" }), library.find(game => game.id === "st:220").title);
    equal("playing title: the window's when not", G.playingTitle([], { emulator: "steam", title: "Half-Life 2" }), "Half-Life 2");
    equal("playing title: from an emulator's window", G.playingTitle([], { emulator: "dolphin", title: "Dolphin 2512 | JIT64 DC | D3D12 | HLE | Super Paper Mario (R8PP01)" }), "Super Paper Mario");
    equal("playing title: at the menu, none", G.playingTitle([], { emulator: "retroarch", title: "RetroArch" }), "");
    equal("playing title: nothing given", G.playingTitle([], null), "");
    const runningGames = [{ emulator: "steam", title: "Half-Life 2", since: 100 }, { emulator: "steam", title: "Portal", since: 200 }];
    equal("session: the matching game's start", G.sessionSince([], runningGames, G.gameNoteKey("Portal")), 200);
    equal("session: not running", G.sessionSince([], runningGames, G.gameNoteKey("Doom")), 0);
    equal("session: no key", G.sessionSince([], runningGames, ""), 0);
    const stampNow = new Date(2026, 10, 8, 15, 42);
    equal("stamp: the date alone when not running", G.sessionStamp(stampNow, 0), "Nov 8, 2026, 3:42 PM");
    equal("stamp: with the session", G.sessionStamp(stampNow, stampNow.getTime() / 1000 - 3725), "Nov 8, 2026, 3:42 PM · 1:02:05 into this session");

    equal("now playing: never across emulators", G.matchPlayingGame(library, { emulator: "pcsx2", title: "Brave Fencer Musashi" }), null);
    equal("now playing: unknown game", G.matchPlayingGame(library, { emulator: "dolphin", title: "Dolphin 2512 | JIT64 | Zelda (GZLE01)" }), null);
    equal("now playing: junk input", G.matchPlayingGame(null, null), null);
    equal("clock under an hour", G.formatClock(245), "4:05");
    equal("clock over an hour", G.formatClock(3723), "1:02:03");
    equal("clock rejects junk", G.formatClock(-5), "0:00");

    // 1.9.0: the achievement browser
    const gameJson = JSON.stringify({
        ID: 14402, Title: "Super Mario Galaxy", ConsoleName: "Wii", ImageIcon: "/Images/012345.png", HighestAwardKind: "beaten-hardcore",
        NumDistinctPlayers: 200,
        Achievements: {
            "3": { ID: 3, Title: "Boss", Description: "Beat Bowser", Points: 25, TrueRatio: 60, BadgeName: "333", DisplayOrder: 3, type: "win_condition", NumAwarded: 50 },
            "1": { ID: 1, Title: "Star", Description: "First star", Points: 5, TrueRatio: 5, BadgeName: "111", DisplayOrder: 1, type: "progression", NumAwarded: 180, DateEarned: "2026-10-01 20:15:00", DateEarnedHardcore: "2026-10-01 20:15:00" },
            "2": { ID: 2, Title: "Hidden coin", Description: "Before the door closes", Points: 10, TrueRatio: 40, BadgeName: "222", DisplayOrder: 2, type: "missable", NumAwarded: 20 },
            "4": { ID: 4, Title: "<img src=x onerror=alert(1)>", Points: "lots", BadgeName: "../../evil", DisplayOrder: 4, type: "weird", DateEarned: "yesterday" },
            "5": "not an achievement"
        }
    });
    const raGame = G.parseRaGame(gameJson);
    equal("ra game: parsed", raGame.title + " " + raGame.console + " " + raGame.icon, "Super Mario Galaxy Wii i:012345");
    equal("ra game: in the game's order", raGame.achievements.map(a => a.id).join(), "1,2,3,4");
    equal("ra game: counts", `${raGame.earned}/${raGame.achievements.length}, ${raGame.pointsEarned}/${raGame.points} points`, "1/4, 5/40 points");
    const hostile = raGame.achievements[3];
    equal("ra game: hostile title kept as text", hostile.title, "<img src=x onerror=alert(1)>");
    equal("ra game: bad points are 0", hostile.points, 0);
    equal("ra game: a badge that isn't a number is dropped", hostile.badge, "");
    equal("ra game: an unknown type is none", hostile.type, "");
    equal("ra game: a date that isn't a date is dropped", hostile.earned, "");
    equal("ra game: rarity", Math.round(raGame.achievements[1].rarity), 10);
    // 2.19.0: the time on every device, and the last session's unlocks
    equal("ra game: no play time is 0", raGame.playtime, 0);
    equal("ra game: play time in seconds", G.parseRaGame(JSON.stringify({ ID: 1, UserTotalPlaytime: 50400 })).playtime, 50400);
    equal("ra game: play time from a string", G.parseRaGame(JSON.stringify({ ID: 1, UserTotalPlaytime: "3600" })).playtime, 3600);
    equal("ra game: junk play time is 0", G.parseRaGame(JSON.stringify({ ID: 1, UserTotalPlaytime: -5 })).playtime, 0);
    equal("play times: an emulator's and every device's, apart", JSON.stringify(G.playTimes({ emulator: "retroarch", seconds: 15944 }, 50400)), '{"here":15944,"all":50400}');
    equal("play times: none from RetroAchievements", JSON.stringify(G.playTimes({ emulator: "dolphin", seconds: 600 }, 0)), '{"here":600,"all":0}');
    equal("play times: Steam's already counts every device", G.playTimes({ emulator: "steam", seconds: 600 }, 9000).all, 0);
    equal("play times: never timed here", JSON.stringify(G.playTimes({ emulator: "pcsx2" }, 7200)), '{"here":0,"all":7200}');
    equal("play times: junk", JSON.stringify(G.playTimes(null, "lots")), '{"here":0,"all":0}');
    const unlocked = (id, date, hardcore = date) => ({ id, title: `A${id}`, earned: date, earnedHardcore: hardcore });
    const sessionGame = { achievements: [
        unlocked(1, "2026-11-09 18:00:00"),
        unlocked(2, "2026-11-09 20:30:00"),
        unlocked(3, "2026-11-09 21:15:00", ""),
        unlocked(4, "2026-11-08 10:00:00", "2026-11-09 22:05:00"),
        { id: 5, title: "Locked", earned: "", earnedHardcore: "" }
    ] };
    const endedAt = new Date(Date.UTC(2026, 10, 9, 22, 30));
    const ids = list => list.map(item => item.id).join();
    equal("last session: newest first, each within two hours of the next", ids(G.lastSessionUnlocks(sessionGame, endedAt)), "4,3,2");
    equal("last session: a hardcore unlock later than the softcore one counts by the later", G.lastSessionUnlocks(sessionGame, endedAt)[0].id, 4);
    equal("last session: a wider gap takes in more", ids(G.lastSessionUnlocks(sessionGame, endedAt, { gapHours: 3 })), "4,3,2,1");
    equal("last session: none when the newest is long before it ended", ids(G.lastSessionUnlocks(sessionGame, new Date(Date.UTC(2026, 10, 10, 12)))), "");
    equal("last session: none without an end", ids(G.lastSessionUnlocks(sessionGame, null)), "");
    equal("last session: none unlocked", ids(G.lastSessionUnlocks({ achievements: [{ id: 5, earned: "", earnedHardcore: "" }] }, endedAt)), "");
    equal("last session: junk", ids(G.lastSessionUnlocks(null, endedAt)), "");
    equal("RA presence date", G.parseRetroAchievements(JSON.stringify({ RichPresenceMsg: "Level 3", RichPresenceMsgDate: "2026-11-09 21:40:00" }), "[]").presenceDate, "2026-11-09 21:40:00");
    equal("RA presence date that isn't one", G.parseRetroAchievements(JSON.stringify({ RichPresenceMsgDate: "soon" }), "[]").presenceDate, "");
    equal("ra game: not JSON", G.parseRaGame("<html>"), null);
    equal("ra game: an array", G.parseRaGame("[]"), null);
    equal("ra filter: locked", G.filterRaAchievements(raGame.achievements, "locked").map(a => a.id).join(), "2,3,4");
    equal("ra filter: earned", G.filterRaAchievements(raGame.achievements, "earned").map(a => a.id).join(), "1");
    equal("ra filter: missable", G.filterRaAchievements(raGame.achievements, "missable").map(a => a.id).join(), "2");
    equal("ra filter: progression includes the win", G.filterRaAchievements(raGame.achievements, "progression").map(a => a.id).join(), "1,3");
    equal("ra sort: points", G.filterRaAchievements(raGame.achievements, "all", "points").map(a => a.id).join(), "3,2,1,4");
    equal("ra sort: rarest", G.filterRaAchievements(raGame.achievements, "all", "rarest").map(a => a.id).join(), "2,3,1,4");
    {
        const list = [
            { id: 1, order: 1, earned: "", earnedHardcore: "" },
            { id: 2, order: 2, earned: "2026-03-01 10:00:00", earnedHardcore: "" },
            { id: 3, order: 3, earned: "", earnedHardcore: "" },
            { id: 4, order: 4, earned: "2026-01-01 09:00:00", earnedHardcore: "2026-05-02 08:00:00" },
            { id: 5, order: 5, earned: "2026-03-01T10:00:00", earnedHardcore: "" }
        ];
        equal("ra sort: unlocked first, newest first, then locked in game order",
            G.filterRaAchievements(list, "all", "unlocked").map(a => a.id).join(), "4,2,5,1,3");
        equal("ra sort: unlocked first keeps the filter",
            G.filterRaAchievements(list, "locked", "unlocked").map(a => a.id).join(), "1,3");
        // 2.9.0: hardcore and softcore together.
        equal("ra filter: softcore only is what's left to redo in hardcore",
            G.filterRaAchievements(list, "softcore").map(a => a.id).join(), "2,5");
        equal("ra counts: softcore only", G.raCounts(list).softcore, 2);
        equal("ra unlocks: hardcore, then an earlier softcore unlock",
            JSON.stringify(G.raUnlocks(list[3])), JSON.stringify([{ mode: "hardcore", date: "2026-05-02 08:00:00" }, { mode: "softcore", date: "2026-01-01 09:00:00" }]));
        equal("ra unlocks: softcore only", G.raUnlocks(list[1]).map(part => part.mode).join(), "softcore");
        equal("ra unlocks: the same time in both is said once", G.raUnlocks({ earned: "2026-10-01 20:15:00", earnedHardcore: "2026-10-01 20:15:00" }).map(part => part.mode).join(), "hardcore");
        equal("ra unlocks: hardcore with no softcore date", G.raUnlocks({ earned: "", earnedHardcore: "2026-10-01 20:15:00" }).length, 1);
        equal("ra unlocks: locked", G.raUnlocks(list[0]).length, 0);
    }
    equal("ra game: hardcore points", raGame.pointsHardcore, 5);
    equal("bar: hardcore, then softcore only", JSON.stringify(G.raBarParts(40, 12, 10)), JSON.stringify({ hardcore: 25, softcore: 5 }));
    equal("bar: all hardcore", JSON.stringify(G.raBarParts(4, 4, 4)), JSON.stringify({ hardcore: 100, softcore: 0 }));
    equal("bar: more hardcore than unlocked is held to the unlocked", JSON.stringify(G.raBarParts(10, 2, 5)), JSON.stringify({ hardcore: 20, softcore: 0 }));
    equal("bar: more unlocked than there are is held to full", G.raBarParts(10, 15, 0).softcore, 100);
    equal("bar: no achievements", JSON.stringify(G.raBarParts(0, 0, 0)), JSON.stringify({ hardcore: 0, softcore: 0 }));
    equal("ra counts", JSON.stringify(G.raCounts(raGame.achievements)), JSON.stringify({ all: 4, locked: 3, earned: 1, softcore: 0, missable: 1, progression: 2 }));
    const next = G.nextUp(raGame);
    equal("next up: the next progression or win", next.achievement.title, "Boss");
    equal("next up: missable still locked", next.missableLeft, 1);
    equal("next up: none when all are unlocked", G.nextUp({ achievements: [{ earned: "2026-01-01 10:00" }] }), null);
    const highlights = G.raHighlights({ achievements: [
        { title: "Old", earned: "2026-01-01 10:00:00", earnedHardcore: "", rarity: 4 },
        { title: "New", earned: "2026-01-01 10:00:00", earnedHardcore: "2026-03-01 10:00:00", rarity: 40 },
        { title: "Unrated", earned: "2026-02-01 10:00:00", earnedHardcore: "", rarity: null },
        { title: "Locked", earned: "", earnedHardcore: "", rarity: 1 }
    ] });
    equal("highlights: the latest unlock", highlights.latest.title, "New");
    equal("highlights: the rarest unlock, skipping locked and unrated", highlights.rarest.title, "Old");
    equal("highlights: none earned", G.raHighlights({ achievements: [{ title: "Locked", earned: "", earnedHardcore: "", rarity: 1 }] }).latest, null);
    const unlocks = G.parseRaUnlocks(JSON.stringify([
        { Date: "2026-11-01 10:00:00", HardcoreMode: 1, Title: "Older", BadgeName: "1", Points: 5, GameTitle: "A", GameID: 7, Type: "missable" },
        { Date: "2026-11-03 09:00:00", HardcoreMode: 0, Title: "Newer", BadgeName: "2", Points: 10, GameTitle: "B", GameID: 8 },
        { Date: "soon", Title: "No date" }, 42
    ]));
    equal("unlocks: newest first, undated dropped", unlocks.map(u => u.title).join(), "Newer,Older");
    equal("unlocks: hardcore and game", `${unlocks[1].hardcore} ${unlocks[1].gameId} ${unlocks[1].type}`, "true 7 missable");
    equal("unlocks: not a list", G.parseRaUnlocks("{}").length, 0);
    // 2.3.0: RetroAchievements' times are UTC, shown in a time zone.
    equal("ra time: read as UTC", G.parseRaTime("2026-11-02 01:15:00").toISOString(), "2026-11-02T01:15:00.000Z");
    equal("ra time: malformed", G.parseRaTime("yesterday"), null);
    equal("ra time: in New York it's the evening before", G.formatRaTime("2026-11-02 01:15:00", "America/New_York"), "Nov 1, 2026, 8:15 PM");
    equal("ra time: in UTC itself", G.formatRaTime("2026-11-02 01:15:00", "UTC"), "Nov 2, 2026, 1:15 AM");
    equal("ra time: summer time is kept", G.formatRaTime("2026-07-04 16:00:00", "America/New_York"), "Jul 4, 2026, 12:00 PM");
    equal("ra time: Tokyo", G.formatRaTime("2026-11-02 01:15:00", "Asia/Tokyo"), "Nov 2, 2026, 10:15 AM");
    equal("zones: a real one", G.cleanZone("America/Argentina/Buenos_Aires"), "America/Argentina/Buenos_Aires");
    equal("zones: one Intl doesn't know", G.cleanZone("Mars/Olympus_Mons"), "");
    equal("zones: not a zone", G.cleanZone("../../etc"), "");
    equal("zones: nothing", G.cleanZone(undefined), "");
    const evening = new Date(Date.UTC(2026, 10, 13, 3, 0));     // Nov 12, 10 PM in New York
    equal("recent: today, in the zone's day", G.raWhen("2026-11-13 01:30:00", "America/New_York", evening), "Today, 8:30 PM");
    equal("recent: yesterday", G.raWhen("2026-11-11 23:00:00", "America/New_York", evening), "Yesterday, 6:00 PM");
    equal("recent: this week", G.raWhen("2026-11-09 18:00:00", "America/New_York", evening), "Mon, 1:00 PM");
    equal("recent: earlier this year", G.raWhen("2026-10-01 18:00:00", "America/New_York", evening), "Oct 1, 2:00 PM");
    equal("recent: another year", G.raWhen("2025-10-01 18:00:00", "America/New_York", evening), "Oct 1, 2025, 2:00 PM");
    const summaryIds = G.parseRetroAchievements(JSON.stringify({ User: "x", LastGameID: 14402 }), JSON.stringify([{ Title: "Galaxy", GameID: 14402 }]));
    equal("ra: the last game's ID", summaryIds.lastGameId, 14402);
    equal("ra: a recent game's ID", summaryIds.games[0].id, 14402);
    // 1.11.0: site badges, in the shape API_GetUserAwards really sends.
    const award = (type, extra, id, title, when, more = {}) => ({ AwardedAt: when, Title: title, ConsoleID: 4, ConsoleName: "Game Boy", Flags: null, ImageIcon: `/Images/${String(id).padStart(6, "0")}.png`, display_award_tier: null, AwardType: type, AwardData: id, AwardDataExtra: extra, DisplayOrder: 0, ...more });
    const awardsRaw = JSON.stringify({
        TotalAwardsCount: 7, HiddenAwardsCount: 2,
        VisibleUserAwards: [
            award("Game Beaten", 1, 10, "Both", "2020-01-01T12:00:00+00:00"),
            award("Mastery/Completion", 1, 10, "Both", "2021-06-15T16:00:00+00:00"),
            award("Mastery/Completion", 0, 20, "Done", "2022-01-01T12:00:00+00:00"),
            award("Game Beaten", 0, 30, "Soft", "2019-01-01T12:00:00+00:00"),
            award("Game Beaten", 0, 40, "Twice", "2018-01-01T12:00:00+00:00"),
            award("Game Beaten", 1, 40, "Twice", "2018-02-01T12:00:00+00:00"),
            award("Event", 0, 160, "Launch Event", "2024-11-16T02:01:32+00:00", { ConsoleName: "Events" }),
            award("Certified Legend", 0, 1, null, "2023-01-01T12:00:00+00:00", { ImageIcon: null, ConsoleName: null }),
            "junk", null, { Title: "", AwardType: "Mastery/Completion" }
        ]
    });
    const awards = G.parseRaAwards(awardsRaw);
    equal("awards: junk and untitled are dropped", awards.awards.length, 8);
    equal("awards: newest first", awards.awards[0].title, "Launch Event");
    equal("awards: hardcore mastery is mastered", awards.awards.find(a => a.time === Date.parse("2021-06-15T16:00:00+00:00")).kind, "mastered");
    equal("awards: softcore mastery is completed", awards.awards.find(a => a.title === "Done").kind, "completed");
    equal("awards: beaten keeps its mode", awards.awards.find(a => a.title === "Soft").kind, "beaten-softcore");
    equal("awards: counts", JSON.stringify(awards.counts), JSON.stringify({ all: 6, mastered: 1, completed: 1, beaten: 3, event: 1, community: 1 }));
    equal("awards: hidden are counted", awards.hidden, 2);
    equal("awards: All has each game once, at its highest", G.awardsInTab(awards, "all").filter(a => a.gameId === 10).map(a => a.kind).join(), "mastered");
    equal("awards: Beaten has a game once, its best mode", G.awardsInTab(awards, "beaten").filter(a => a.gameId === 40).map(a => a.kind).join(), "beaten-hardcore");
    equal("awards: a mastered game still counts as beaten", G.awardsInTab(awards, "beaten").some(a => a.gameId === 10), true);
    equal("awards: a game opens by its ID", awards.awards.find(a => a.title === "Done").gameId, 20);
    equal("awards: an event's number isn't a game", awards.awards.find(a => a.title === "Launch Event").gameId, 0);
    equal("awards: an event has art", awards.awards.find(a => a.title === "Launch Event").icon, "i:000160");
    equal("awards: a community award is named by its type", awards.awards.find(a => a.kind === "community").title, "Certified Legend");
    equal("awards: a community award has no art", awards.awards.find(a => a.kind === "community").icon, "");
    equal("awards: an address is never taken as art", G.parseRaAwards(JSON.stringify({ VisibleUserAwards: [award("Event", 0, 1, "x", "", { ImageIcon: "https://evil.example/a.png" })] })).awards[0].icon, "");
    equal("awards: a hostile title stays text", G.parseRaAwards(JSON.stringify({ VisibleUserAwards: [award("Event", 0, 1, "<b>x</b>", "")] })).awards[0].title, "<b>x</b>");
    equal("awards: text says when", G.awardText(awards.awards.find(a => a.title === "Done")), "Completed on Jan 1, 2022");
    equal("awards: text with no date", G.awardText({ kind: "mastered", time: 0 }), "Mastered");
    equal("awards: a bad date sorts last", G.parseRaAwards(JSON.stringify({ VisibleUserAwards: [award("Event", 0, 1, "Bad", "soon"), award("Event", 0, 2, "Good", "2020-01-01T00:00:00+00:00")] })).awards[0].title, "Good");
    equal("awards: not JSON", G.parseRaAwards("<html>").counts.all, 0);
    equal("awards: nothing", G.parseRaAwards("").awards.length, 0);
    equal("awards: not a list", G.parseRaAwards('{"VisibleUserAwards":"x"}').awards.length, 0);
    equal("awards: a tab of nothing", G.awardsInTab(null, "all").length, 0);

    // 2.20.0: the activity chart's days
    const at = (day, hour) => new Date(2026, 10, day, hour).getTime() / 1000;
    const days = G.playDays([
        [at(2, 23), at(3, 1), "dolphin", "Metroid Prime"],
        [at(3, 2), at(3, 3), "retroarch", "Okami (USA)"],
        [at(3, 11), at(3, 14), "pcsx2", "Okami (USA)"],
        [at(10, 1), at(9, 1), "pcsx2", "Backwards"],
        [at(1, 1) - 30 * 86400, at(1, 2) - 30 * 86400, "pcsx2", "Too old"],
        "junk", null
    ], now);
    equal("days: fourteen, oldest first", days.length, 14);
    equal("days: the last is today", days[13].start.getDate(), 3);
    equal("days: the first is thirteen days back", days[0].start.getDate(), 21);
    equal("days: a session over midnight is split", days[12].seconds, 3600);
    equal("days: a running session counts up to now", days[13].seconds, 3600 + 3600 + 3600);
    equal("days: games by name, most first", days[13].games.map(game => game.title).join(), "Okami,Metroid Prime");
    equal("days: a game's seconds add up", days[13].games[0].seconds, 7200);
    equal("days: old and backwards sessions are left out", days.reduce((sum, day) => sum + day.seconds, 0), 14400);
    equal("days: nothing gives empty days", G.playDays(null, now).every(day => day.seconds === 0), true);
    equal("days: a session with no name counts under its program", G.playDays([[at(3, 9), at(3, 10), "dolphin", ""]], now)[13].games[0].title, G.EMULATORS.dolphin);

    // 2.20.0: each game's time on all devices
    const raPlayed = (GameID, Title, ConsoleName) => ({ GameID, Title, ConsoleName });
    const completion = JSON.stringify({ Results: [raPlayed(11, "Brave Fencer Musashi", "PlayStation"), raPlayed(31, "Okami", "PlayStation 2"),
        raPlayed(50, "Tetris", "Game Boy"), raPlayed(51, "Tetris", "NES/Famicom"), raPlayed(0, "No id", "NES"), raPlayed(52, "", "NES"), "junk"] })
        + "\u001e" + JSON.stringify({ Results: [raPlayed(60, "Super Metroid", "SNES/Super Famicom")] });
    const raGames = G.parseRaCompletion(completion);
    equal("completion: pages joined, junk dropped", raGames.map(game => game.id).join(), "11,31,50,51,60");
    equal("completion: not JSON", G.parseRaCompletion("<html>").length, 0);
    equal("completion: not text", G.parseRaCompletion(null).length, 0);
    equal("console: the same words", G.sameConsole("Sony - PlayStation 2", "PlayStation 2"), true);
    equal("console: one of its names", G.sameConsole("Nintendo - Super Nintendo Entertainment System", "SNES/Super Famicom"), true);
    equal("console: a short name", G.sameConsole("Nintendo - Nintendo Entertainment System", "NES/Famicom"), true);
    equal("console: another", G.sameConsole("Sony - PlayStation", "PlayStation 2"), false);
    equal("console: none", G.sameConsole("", "PlayStation"), false);
    const raIds = G.matchRaIds([
        { id: "ra:1", emulator: "retroarch", title: "Brave Fencer Musashi (USA)", system: "Sony - PlayStation" },
        { id: "ps2:1", emulator: "pcsx2", title: "Okami", system: "PlayStation 2" },
        { id: "ra:2", emulator: "retroarch", title: "Tetris (World)", system: "Nintendo - Nintendo Entertainment System" },
        { id: "ra:3", emulator: "retroarch", title: "Tetris (World)", system: "Sega - Mega Drive - Genesis" },
        { id: "st:1", emulator: "steam", title: "Okami", system: "" },
        { id: "ra:4", emulator: "retroarch", title: "Unknown Game", system: "Sony - PlayStation" }
    ], raGames);
    equal("match: by name", raIds.get("ra:1"), 11);
    equal("match: another program's game", raIds.get("ps2:1"), 31);
    equal("match: two of a name, by console", raIds.get("ra:2"), 51);
    equal("match: two of a name, no console, none", raIds.has("ra:3"), false);
    equal("match: never Steam's", raIds.has("st:1"), false);
    equal("match: not played there", raIds.has("ra:4"), false);
    equal("match: nothing", G.matchRaIds(null, null).size, 0);
    // RetroAchievements' tags and accents don't count in a match; the library's own key keeps them.
    equal("ra title: a hack's tag and an accent", G.raTitleKey("~Hack~ Pokémon Polished Crystal"), G.raTitleKey("Pokemon - Polished Crystal (v3.2.3)"));
    equal("ra title: two tags", G.raTitleKey("~Homebrew~ ~Demo~ Tetris"), G.raTitleKey("Tetris (World)"));
    equal("ra title: a tilde inside the name", G.raTitleKey("Rock ~n~ Roll"), "rocknroll");
    equal("ra title: the library's key is unchanged", G.titleKey("Pokémon Snap"), "pokémonsnap");
    const hackIds = G.matchRaIds([{ id: "ra:9", emulator: "retroarch", title: "Pokemon - Polished Crystal (v3.2.3)", system: "Nintendo - Game Boy Color" }],
        [{ id: 70, title: "~Hack~ Pokémon Polished Crystal", console: "Game Boy Color" }]);
    equal("match: a hack, without its tag or accent", hackIds.get("ra:9"), 70);

    // 2.21.0: the Library's Achievements column
    const json = value => JSON.stringify(value);
    const counted = G.parseRaCompletion(JSON.stringify({ Results: [{ GameID: 11, Title: "Brave Fencer Musashi", ConsoleName: "PlayStation", MaxPossible: 40, NumAwarded: 12, NumAwardedHardcore: 9 },
        { gameId: 31, title: "Okami", consoleName: "PlayStation 2", maxPossible: 50, numAwarded: 50, numAwardedHardcore: 50 }] }));
    equal("completion: each game's achievements", json(counted.map(game => [game.possible, game.achieved, game.hardcore])), json([[40, 12, 9], [50, 50, 50]]));
    equal("completion: none given, none counted", json([raGames[0].possible, raGames[0].achieved, raGames[0].hardcore]), json([0, 0, 0]));
    const shelf = [
        { id: "ra:1", emulator: "retroarch", title: "Brave Fencer Musashi (USA)", system: "Sony - PlayStation" },
        { id: "ps2:1", emulator: "pcsx2", title: "Okami", system: "PlayStation 2" },
        { id: "ra:5", emulator: "retroarch", title: "Super Metroid (USA)", system: "Nintendo - Super Nintendo Entertainment System" },
        { id: "st:1", emulator: "steam", title: "Super Metroid", system: "" },
        { id: "ra:6", emulator: "retroarch", title: "Homebrew Thing", system: "Sony - PlayStation" }
    ];
    const recentGames = [{ id: 11, title: "Brave Fencer Musashi", possible: 40, achieved: 14, hardcore: 14 }, { id: 60, title: "Super Metroid", possible: 20, achieved: 20, hardcore: 20 },
        { id: 99, title: "Homebrew Thing", possible: 0, achieved: 0, hardcore: 0 }];
    const column = G.libraryAchievements(shelf, counted, recentGames, G.matchRaIds(shelf, counted));
    equal("achievements: the recent games are fresher", json(column.get("ra:1")), json({ possible: 40, achieved: 14, hardcore: 14, mastered: false }));
    equal("achievements: from the list of games played", json(column.get("ps2:1")), json({ possible: 50, achieved: 50, hardcore: 50, mastered: true }));
    equal("achievements: a recent game not on the list, by name", column.get("ra:5")?.mastered, true);
    equal("achievements: never a Steam game by name", column.has("st:1"), false);
    equal("achievements: a game with none has no figure", column.has("ra:6"), false);
    equal("achievements: before the list comes, by name", G.libraryAchievements(shelf, [], recentGames, null).get("ra:1")?.achieved, 14);
    equal("achievements: counts kept in order", json(G.libraryAchievements([shelf[0]], [], [{ id: 11, title: "Brave Fencer Musashi", possible: 10, achieved: 30, hardcore: 40 }], null).get("ra:1")),
        json({ possible: 10, achieved: 10, hardcore: 10, mastered: true }));
    equal("achievements: nothing", G.libraryAchievements(null, null, null, null).size, 0);
    const nowSeconds = Date.parse("2026-11-03T12:00:00") / 1000;
    equal("time due: never asked", G.raTimeDue(undefined, { last: "" }), true);
    equal("time due: asked since it was played", G.raTimeDue({ at: nowSeconds - 3600 }, { last: "2026-11-01T10:00:00" }), false);
    equal("time due: played here since", G.raTimeDue({ at: nowSeconds - 3 * 86400 }, { last: "2026-11-02T10:00:00" }), true);
    equal("time due: played elsewhere since", G.raTimeDue({ at: nowSeconds - 3 * 86400 }, { last: "" }, (nowSeconds - 86400) * 1000), true);
    equal("time due: a game not in the library, played elsewhere since", G.raTimeDue({ at: nowSeconds - 3 * 86400 }, null, (nowSeconds - 86400) * 1000), true);
    equal("time due: old, but not played since anywhere", G.raTimeDue({ at: nowSeconds - 30 * 86400 }, { last: "2026-10-01T10:00:00" }, (nowSeconds - 40 * 86400) * 1000), false);
    // The recently played list: each game's last time, in ms; junk passed over.
    const recentPlayed = G.raRecentPlayed(JSON.stringify([
        { GameID: 11, Title: "Brave Fencer Musashi", LastPlayed: "2026-11-02 21:15:00" },
        { GameID: "70", LastPlayed: "2026-11-01 08:00:00" },
        { GameID: 12, LastPlayed: "yesterday" },
        { Title: "No id", LastPlayed: "2026-11-01 08:00:00" },
        null
    ]));
    equal("recent: games with a time", [...recentPlayed.keys()].join(), "11,70");
    equal("recent: in UTC, as ms", recentPlayed.get(11), Date.UTC(2026, 10, 2, 21, 15, 0));
    equal("recent: not a list", G.raRecentPlayed("{}").size + G.raRecentPlayed(null).size, 0);
    // Games played on RetroAchievements that aren't in the library.
    const elsewhere = G.otherDeviceGames(
        [{ id: 11, title: "A" }, { id: 40, title: "B" }, { id: 41, title: "C" }, { id: 42, title: "D" }, { id: 40, title: "B" }],
        new Map([["ra:1", 11]]),
        new Map([[11, { seconds: 5000, at: 1 }], [40, { seconds: 3600, at: 1 }], [41, { seconds: 0, at: 1 }]]));
    equal("elsewhere: only games not here, with a time, each once", JSON.stringify(elsewhere), JSON.stringify({ games: 1, seconds: 3600 }));
    equal("elsewhere: nothing", JSON.stringify(G.otherDeviceGames(null, null, null)), JSON.stringify({ games: 0, seconds: 0 }));
    // Sync now's line.
    equal("sync: never", G.raSyncText({ state: "idle" }, ""), "Asks RetroAchievements for each game's time, one every 2 seconds.");
    equal("sync: synced before", G.raSyncText({ state: "idle" }, "Dec 21, 2:14 PM"), "Last synced Dec 21, 2:14 PM.");
    equal("sync: running", G.raSyncText({ state: "running", done: 120, total: 312 }, ""), "Syncing 120 of 312 games; it carries on whatever page shows.");
    equal("sync: done", G.raSyncText({ state: "done", done: 1, total: 1 }, "Dec 21, 2:14 PM"), "Synced Dec 21, 2:14 PM: 1 game asked.");
    equal("sync: done, nothing to ask", G.raSyncText({ state: "done", done: 0, total: 0 }, "Dec 21, 2:14 PM"), "Synced Dec 21, 2:14 PM: every time was up to date.");
    equal("sync: an error, with how far it got", G.raSyncText({ state: "error", done: 3, total: 9, message: "HTTP 429" }, ""), "Stopped at 3 of 9: HTTP 429. Times so far are kept.");
    equal("sync: an error before any game", G.raSyncText({ state: "error", done: 0, total: 0, message: "RetroAchievements isn't set up" }, ""), "Couldn't sync: RetroAchievements isn't set up.");
    equal("sync: stopped", G.raSyncText({ state: "stopped", done: 3, total: 9 }, ""), "Stopped at 3 of 9. The times so far are kept.");
    const split = (here, all) => JSON.stringify(G.splitTime(here, all));
    equal("split: other devices beyond this PC", split(600, 5000), JSON.stringify({ here: 600, other: 4400, total: 5000 }));
    equal("split: RetroAchievements' time below this PC's", split(600, 300), JSON.stringify({ here: 600, other: 0, total: 600 }));
    equal("split: no other device's time", split(600, 0), JSON.stringify({ here: 600, other: 0, total: 600 }));
    equal("split: nothing", split(undefined, null), JSON.stringify({ here: 0, other: 0, total: 0 }));
    const deviceTotals = G.allDeviceTotals([
        { id: "ra:1", emulator: "retroarch", seconds: 600 },
        { id: "ra:2", emulator: "retroarch", seconds: 300 },
        { id: "ra:3", emulator: "retroarch", seconds: 800 },
        { id: "st:1", emulator: "steam", seconds: 900 }
    ], game => ({ "ra:1": 5000, "ra:3": 200, "st:1": 9000 })[game.id] || 0);
    equal("totals: RetroAchievements' where known and larger, else this PC's", deviceTotals.retroarch.seconds, 6100);
    equal("totals: this PC's part", deviceTotals.retroarch.here, 1700);
    equal("totals: other devices' part", deviceTotals.retroarch.other, 4400);
    equal("totals: the games RetroAchievements timed", deviceTotals.retroarch.known, 2);
    equal("totals: Steam's own time", deviceTotals.steam.seconds, 900);
    equal("totals: Steam's, nothing put elsewhere", deviceTotals.steam.other, 0);
    equal("totals: nothing", Object.keys(G.allDeviceTotals(null, () => 0)).length, 0);
    const byShown = G.sortGames([{ id: "a", seconds: 100, last: "" }, { id: "b", seconds: 50, last: "" }], "time", game => (game.id === "b" ? 500 : game.seconds));
    equal("sort: most played by the time shown", byShown.map(game => game.id).join(), "b,a");
    equal("sort: most played by this PC's when none is given", G.sortGames([{ id: "a", seconds: 100, last: "" }, { id: "b", seconds: 50, last: "" }], "time").map(game => game.id).join(), "a,b");

    // 2.20.0: Last Played's shelf
    const shelfGames = G.gamesBefore([
        { id: "a", last: "2026-11-03T10:00:00", launchable: true },
        { id: "b", last: "2026-11-02T10:00:00", launchable: true },
        { id: "c", last: "2026-11-01T10:00:00", launchable: false },
        { id: "d", last: "2026-10-31T10:00:00", launchable: true, installed: false },
        { id: "e", last: "", launchable: true },
        { id: "f", last: "2026-10-30T10:00:00", launchable: true },
        { id: "g", last: "2026-11-04T10:00:00", launchable: true }
    ], "g", 2);
    equal("shelf: the ones before it, newest first, that can start", shelfGames.map(game => game.id).join(), "a,b");
    equal("shelf: four at most", G.gamesBefore(Array.from({ length: 9 }, (_, index) => ({ id: `x${index}`, last: `2026-11-0${index + 1}`, launchable: true })), "").length, 4);
    equal("shelf: nothing", G.gamesBefore(null, "a").length, 0);

    // 2.21.0: what Now Playing shows
    const nowItems = [
        { id: "st:220", emulator: "steam", title: "Half-Life 2", last: "2026-11-01T10:00:00", launchable: true },
        { id: "ra:1", emulator: "retroarch", title: "Brave Fencer Musashi", last: "2026-11-08T10:00:00", launchable: true },
        { id: "st:9", emulator: "steam", title: "Gone", last: "2026-11-09T10:00:00", launchable: true, installed: false }
    ];
    const runningShown = G.nowShown(nowItems, [{ emulator: "steam", title: "Half-Life 2", id: "st:220" }]);
    equal("now shown: a running game, matched", [runningShown.game?.id, runningShown.last, runningShown.title].join(), "st:220,,Half-Life 2");
    const unmatchedShown = G.nowShown(nowItems, [{ emulator: "dolphin", title: "Dolphin 2512 | JIT64 DC | D3D12 | HLE | Super Paper Mario (R8PP01)" }]);
    equal("now shown: a running game not in the library, by its window", [unmatchedShown.game, unmatchedShown.last, unmatchedShown.title].join(), ",,Super Paper Mario");
    const lastShown = G.nowShown(nowItems, []);
    equal("now shown: none running, the last game played that's installed", [lastShown.lead, lastShown.last?.id, lastShown.title].join(), ",ra:1,Brave Fencer Musashi");
    equal("now shown: nothing", JSON.stringify(G.nowShown(null, null)), JSON.stringify({ lead: null, game: null, last: null, title: "" }));

    // 2.20.0: covers Maestro says no longer fit their game
    const heldCovers = new Map([["ra:1", "data:a"], ["ra:2", "data:b"], ["st:5", "data:c"]]);
    const askedCovers = new Set(["ra:1", "ra:2", "ra:3", "st:5"]);
    equal("stale covers: the named ones the page holds go", G.dropStaleCovers(heldCovers, askedCovers, ["ra:2", "ra:3", 7, null]), 1);
    equal("stale covers: the rest stay", [...heldCovers.keys()].join(), "ra:1,st:5");
    equal("stale covers: each named is asked for again", [...askedCovers].join(), "ra:1,st:5");
    equal("stale covers: none named, none go", G.dropStaleCovers(heldCovers, askedCovers, undefined) + heldCovers.size, 2);
    // 2.22.0: Steam's achievements, as Maestro reads them from Steam's files.
    const steamSummary = G.parseSteamSummary({
        games: { "st:100": [5, 3, 1700000500], "st:7": [0, 0, 0], "st:200": [4, 9, 1700000900], "ra:1": [5, 1, 1], "st:0": [1, 1, 1], "st:300": "no" },
        recent: [["st:100", 1700000500, "Counted Wrong", ""], ["st:100", 1700000100, "Plain\u0007Name", "ep1_old.jpg"], ["st:100", 1700000000, "First", "../x.jpg"],
            ["ra:1", 5, "Not Steam", ""], ["st:100", 0, "No time", ""], ["st:100", 5, "", ""]],
        at: 1700001000
    });
    equal("steam summary: games with achievements, by library id", [...steamSummary.games.keys()].join(), "st:100,st:200");
    equal("steam summary: unlocked never past possible", json(steamSummary.games.get("st:200")), json({ possible: 4, unlocked: 4, newest: 1700000900 }));
    equal("steam summary: recent unlocks, names cleaned, icons only as file names", json(steamSummary.recent.map(item => [item.name, item.icon])),
        json([["Counted Wrong", ""], ["Plain Name", "ep1_old.jpg"], ["First", ""]]));
    equal("steam summary: when", steamSummary.at, 1700001000);
    equal("steam summary: nothing sent, nothing read", G.parseSteamSummary(null).games.size + G.parseSteamSummary({ games: [1] }).games.size, 0);
    equal("steam progress: as the Library shows one", json(G.steamProgress(steamSummary.games.get("st:100"), "st:100")),
        json({ steam: true, gameId: "st:100", possible: 5, achieved: 3, hardcore: 3, percent: 60, mastered: false, newest: 1700000500 }));
    equal("steam progress: every one unlocked is perfect", G.steamProgress(steamSummary.games.get("st:200"), "st:200").mastered, true);
    equal("steam progress: 99.6% isn't 100", G.steamProgress({ possible: 250, unlocked: 249, newest: 1 }, "st:1").percent, 99);
    equal("steam progress: none without achievements", G.steamProgress(undefined, "st:1"), null);
    const steamShelf = [{ id: "st:100", emulator: "steam", title: "Test Quest" }, { id: "st:300", emulator: "steam", title: "None Here" },
        { id: "ra:1", emulator: "retroarch", title: "Test Quest" }];
    const steamColumn = G.steamLibraryAchievements(steamShelf, steamSummary.games);
    equal("steam column: Steam's games by id, never another's by name", [...steamColumn.keys()].join(), "st:100");
    const steamGame = G.parseSteamGame({
        id: "st:100", title: "Test Quest", updated: 1700002000, achievements: [
            { key: "FIRST", name: "First Steps", desc: "Finish it", hidden: false, icon: "abc.jpg", gray: "abc_gray.jpg", unlocked: true, time: 1700000000 },
            { key: "KILLS", name: "Seulement", desc: "", hidden: false, icon: "", gray: "", unlocked: false, time: 5, progress: [37, 50] },
            { key: "SECRET", name: "Secret", desc: "Spoiler", hidden: true, icon: "c:/x.jpg", gray: "", unlocked: false, time: 0 },
            { key: "TENTH", name: "", desc: "", hidden: true, icon: "", gray: "", unlocked: true, time: 1700000100 },
            { key: "LATE", name: "Late", desc: "", hidden: false, icon: "", gray: "", unlocked: false, time: 0, progress: [3, 4] },
            { key: "PLAIN", name: "Plain", desc: "", hidden: false, icon: "", gray: "", unlocked: false, time: 0, progress: [9, 0] },
            "not an achievement"]
    });
    equal("steam game: its achievements, in Steam's order", steamGame.achievements.map(item => item.key).join(), "FIRST,KILLS,SECRET,TENTH,LATE,PLAIN");
    equal("steam game: possible and unlocked", `${steamGame.possible}|${steamGame.unlocked}`, "6|2");
    equal("steam game: a locked one keeps no time", steamGame.achievements[1].time, 0);
    equal("steam game: a name in place of none", steamGame.achievements[3].name, "Achievement 4");
    equal("steam game: an icon that's a path is left out", steamGame.achievements[2].icon, "");
    equal("steam game: a count, and none with nothing to count to", json([steamGame.achievements[1].progress, steamGame.achievements[5].progress]), json([{ now: 37, max: 50 }, null]));
    equal("steam game: not one", G.parseSteamGame({ id: "ra:1", achievements: [] }), null);
    equal("steam counts", json(G.steamCounts(steamGame.achievements)), json({ all: 6, locked: 4, unlocked: 2, hidden: 1 }));
    const folded = G.filterSteamAchievements(steamGame.achievements);
    equal("steam filter: a hidden one still locked is folded, one unlocked shows", `${folded.list.map(item => item.key).join()}|${folded.hidden}`, "FIRST,KILLS,TENTH,LATE,PLAIN|1");
    equal("steam filter: shown, it's in its place", G.filterSteamAchievements(steamGame.achievements, "all", "order", true).list.map(item => item.key).join(), "FIRST,KILLS,SECRET,TENTH,LATE,PLAIN");
    equal("steam filter: locked", G.filterSteamAchievements(steamGame.achievements, "locked").list.map(item => item.key).join(), "KILLS,LATE,PLAIN");
    equal("steam filter: unlocked, newest first", G.filterSteamAchievements(steamGame.achievements, "unlocked", "unlocked").list.map(item => item.key).join(), "TENTH,FIRST");
    equal("steam filter: closest to unlocking first, unlocked last", G.filterSteamAchievements(steamGame.achievements, "all", "closest").list.map(item => item.key).join(), "LATE,KILLS,PLAIN,FIRST,TENTH");
    const steamUp = G.steamNext(steamGame);
    equal("steam next: the one furthest along its count", `${steamUp.achievement.key}|${steamUp.locked}|${steamUp.hidden}`, "LATE|4|1");
    equal("steam next: else the first locked in Steam's order", G.steamNext({ achievements: [steamGame.achievements[0], { ...steamGame.achievements[5], progress: null }] }).achievement.key, "PLAIN");
    equal("steam next: only hidden ones left", json(G.steamNext({ achievements: [steamGame.achievements[2]] })), json({ achievement: null, locked: 1, hidden: 1 }));
    equal("steam next: all unlocked", G.steamNext({ achievements: [steamGame.achievements[0]] }), null);
    equal("steam session: the newest unlocks, each within two hours of the next", G.steamSessionUnlocks(steamGame, new Date(1700000100 * 1000 + 3600000)).map(item => item.key).join(), "TENTH,FIRST");
    equal("steam session: none when the newest is long before the last play", G.steamSessionUnlocks(steamGame, new Date(1700000100 * 1000 + 13 * 3600000)).length, 0);
    equal("steam time: as RetroAchievements writes one", G.steamTimeText(1700000000), "2023-11-14 22:13:20");
    equal("steam time: none", G.steamTimeText(0), "");
    equal("steam icon token: the app id and the file", G.steamIconToken("st:100", "abc.jpg"), "s:100/abc.jpg");
    equal("steam icon token: none for a path or another id", G.steamIconToken("st:100", "../abc.jpg") + G.steamIconToken("ra:1", "abc.jpg"), "");
})();
