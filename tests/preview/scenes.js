"use strict";
// Fake data and page states for headless previews (2.0.0). Never loaded by ASCS
// itself, and it holds no real data. preview.ps1 adds it to a temporary copy of
// the page; the scene comes from ?scene=name in the address.
const PreviewScenes = (() => {
    const say = data => handleWebMessage({ data });
    const stamp = "2026-11-08T20:00:00.000Z";
    const note = (id, title, content, extra = {}) => ({ id, title, type: "note", content, pinned: false, created: stamp, updated: stamp, ...extra });

    function baseData() {
        say({ type: "notes", recovered: false, data: JSON.stringify({ version: 2, activeId: "plan", notes: [
            note("plan", "Release plan", "# Release plan\n\nBump the version, then **update the changelog** before the cut. #work\n\n- Run the checks\n- Commit the release\n- Cut it\n\n> Keep the copy restrained.\n\nA longer paragraph to show how far a line of text runs across the editor when the window is wide, because line length decides how easy a paragraph is to read on a large screen.", { pinned: true }),
            note("mus", "Brave Fencer Musashi", "Boss on floor 3 needs the blue key.\n\n### Nov 8, 2026, 3:42 PM\nSaved before the ice cave.", { group: "Game notes", game: "bravefencermusashi" }),
            note("bug", "Bug", "Investigate: {ask:Bug}", { group: "Templates", fill: true }),
            note("code", "Backup script", "robocopy C:\\data D:\\backup /E", { type: "code", group: "Templates" }),
            note("shop", "Groceries", "Milk, eggs #home")
        ] }) });
        say({ type: "metrics", cpu: 23, ram: 47,
            ramUsed: 30, ramTotal: 64,
            drives: [{ letter: "C", online: true, usage: 71, used: 1370, total: 1907 }, { letter: "D", online: true, usage: 93, used: 3460, total: 3726 }, { letter: "E", online: false }],
            hardware: {
                processor: { name: "AMD Ryzen 9 7950X 16-Core Processor", maker: "AMD", cores: 16, threads: 32, clockMHz: 4501, socket: "AM5", l2KB: 16384, l3KB: 65536, architecture: "x64", revision: "Model 97, Stepping 2", virtualization: true },
                graphics: [{ name: "NVIDIA GeForce RTX 4080", maker: "NVIDIA", memoryBytes: 17171480576, vbios: "95.03.1a.00.11", driver: "32.0.15.6614", driverDate: "2026-07-22T00:00:00", width: 3440, height: 1440, refresh: 144, minRefresh: 48, maxRefresh: 144, bits: 32 }],
                memory: { totalBytes: 68719476736, slots: 4, maxBytes: 137438953472, modules: [
                    { sizeBytes: 34359738368, type: "DDR5", form: "DIMM", ratedMHz: 4800, runningMHz: 6000, voltageMV: 1350, bank: "P0 CHANNEL A", slot: "DIMM 1", maker: "G.Skill", part: "F5-6000J3040G32G", widthBits: 64 },
                    { sizeBytes: 34359738368, type: "DDR5", form: "DIMM", ratedMHz: 4800, runningMHz: 6000, voltageMV: 1350, bank: "P0 CHANNEL B", slot: "DIMM 1", maker: "G.Skill", part: "F5-6000J3040G32G", widthBits: 64 }
                ] },
                storage: [
                    { model: "Samsung SSD 990 PRO 2TB", sizeBytes: 2000398934016, bus: "NVMe", media: "Solid state", health: "Healthy", firmware: "4B2QJXD7", logicalSector: 512, physicalSector: 4096, partitions: [
                        { number: 1, sizeBytes: 104857600, kind: "EFI system", letter: "", label: "", fileSystem: "", windows: false },
                        { number: 2, sizeBytes: 16777216, kind: "Microsoft reserved", letter: "", label: "", fileSystem: "", windows: false },
                        { number: 3, sizeBytes: 1999000000000, kind: "Basic data", letter: "C:", label: "Windows", fileSystem: "NTFS", windows: true },
                        { number: 4, sizeBytes: 629145600, kind: "Recovery", letter: "", label: "", fileSystem: "", windows: false }
                    ] },
                    { model: "WD Black SN850X 4TB", sizeBytes: 4000787030016, bus: "NVMe", media: "Solid state", health: "Healthy", firmware: "620361WD", logicalSector: 512, physicalSector: 512, partitions: [
                        { number: 1, sizeBytes: 16777216, kind: "Microsoft reserved", letter: "", label: "", fileSystem: "", windows: false },
                        { number: 2, sizeBytes: 2000000000000, kind: "Basic data", letter: "D:", label: "Games", fileSystem: "NTFS", windows: false },
                        { number: 3, sizeBytes: 2000000000000, kind: "Basic data", letter: "E:", label: "Media", fileSystem: "exFAT", windows: false }
                    ] }
                ],
                device: { maker: "ASUS", model: "ProArt X670E", family: "ProArt", kind: "Desktop", systemType: "x64-based PC", name: "PREVIEW-PC" },
                board: { maker: "ASUSTeK COMPUTER INC.", product: "ProArt X670E-CREATOR WIFI", version: "Rev 1.xx" },
                bios: { maker: "American Megatrends Inc.", version: "2204", date: "2025-06-12T00:00:00", smbios: "3.5", secureBoot: true },
                windows: { edition: "Windows 11 Home", version: "26H2", build: "26300.9711", architecture: "64-bit", installed: "2025-11-11T07:35:43", started: "2026-11-09T07:46:01" },
                displays: [{ name: "Sample Ultrawide", maker: "LG", product: "1234", year: 2025, week: 8, widthCm: 80, heightCm: 34, connection: "DisplayPort" }],
                sound: [
                    { name: "USB Audio Device", maker: "Generic USB Audio", bus: "USB", status: "OK" },
                    { name: "Realtek High Definition Audio", maker: "Realtek", bus: "HD Audio", status: "OK" }
                ],
                network: [
                    { name: "Sample Wi-Fi Adapter", windowsName: "Wi-Fi", kind: "Wi-Fi", driverMaker: "Sample", driver: "3.3.0.908", driverDate: "2023-11-27T00:00:00" },
                    { name: "Realtek PCIe GbE Family Controller", windowsName: "Ethernet", kind: "Ethernet", driverMaker: "Realtek", driver: "10.53.1001.2021", driverDate: "2021-10-01T00:00:00" }
                ]
            } });
        say({ type: "activity", items: [
            { kind: "system", text: "Maestro started", time: stamp }, { kind: "workspace", text: "Saved Default", time: stamp }, { kind: "launch", text: "Windows Terminal", time: stamp }, { kind: "command", text: "Backup script", time: stamp }, { kind: "error", text: "Windows Terminal could not be opened", time: stamp }, { kind: "note", text: "Captured from Vivaldi", time: stamp }
        ] });
        say({ type: "workspaces", monitors: 1, items: [] });
    }

    function systemHistory() {
        const history = Array.from({ length: 90 }, (_, i) => [Math.round(26 + 18 * Math.sin(i / 6) + 9 * Math.sin(i / 1.7)), Math.round(46 + 4 * Math.sin(i / 14))]);
        const now = Math.round(Date.now() / 1000);
        const historyTimes = history.map((_, i) => now - (history.length - i) * 10);
        say({ type: "metrics", cpu: 23, ram: 47, ramUsed: 30, ramTotal: 64, history, historyTimes, drives: [{ letter: "C", online: true, usage: 71, used: 1370, total: 1907 }, { letter: "D", online: true, usage: 93, used: 3460, total: 3726 }, { letter: "E", online: false }] });
    }
    function signInData() {
        const times = [6210, 5300, 4400, 4950, 5188, 4720, 5012, 7450, 4890, 5120, 4630, 5240];
        say({ type: "signInHistory", items: times.map((retrobar, i) => ({ time: `2026-11-${String(times.length - i).padStart(2, "0")}T10:26:04`, retrobar, taskbar: Math.round(retrobar * .48), apps: retrobar + 220, keychron: retrobar + 580, finished: retrobar + 2340 + (i % 4) * 90, sound: i % 3 ? "The Microsoft Sound" : "Windows XP Startup" })) });
    }
    function logData() {
        const lines = ["2026-11-08 10:26:04 | Maestro started", "2026-11-08 10:26:06 | Radicale is listening on 127.0.0.1", "2026-11-08 10:41:19 | RetroAchievements request timed out", "2026-11-08 11:02:44 | Page error: example at app.js:12", "2026-11-08 11:30:02 | Saved notes", "2026-11-07 22:14:10 | Window hidden", "2026-11-07 22:10:51 | Saved a workspace named Default"];
        handleLogMessage(logState.source, "ok", lines.join("\n"));
    }

    const game = (id, title, emulator, system, hours, last, extra = {}) => ({ id, title, emulator, system, seconds: hours * 3600, last, plays: Math.round(hours), launchable: true, installed: true, cover: false, ...extra });
    function gamesData() {
        say({ type: "games", covers: false, items: [
            game("ra:1", "Brave Fencer Musashi (USA)", "retroarch", "Sony - PlayStation", 5.1, "2026-11-08T10:00:00"),
            game("ra:2", "Legend of Zelda, The - Ocarina of Time (USA)", "retroarch", "Nintendo - Nintendo 64", 41, "2026-11-02T10:00:00"),
            game("gc:GM8E01", "Metroid Prime", "dolphin", "GameCube", 63, "2026-10-28T10:00:00"),
            game("gc:R8PP01", "Super Paper Mario", "dolphin", "Wii", 12, "2026-10-12T10:00:00"),
            game("ps2:SLUS-20", "Samurai Warriors 2 - Xtreme Legends", "pcsx2", "PlayStation 2", 88, "2026-11-06T10:00:00"),
            game("ps2:SLUS-21", "Okami", "pcsx2", "PlayStation 2", 34, "2026-09-14T10:00:00"),
            game("st:220", "Half-Life 2", "steam", "", 20, "2026-10-08T10:00:00"),
            game("st:400", "Portal", "steam", "", 1234.98, "2024-12-28T10:00:00"),
            game("st:999", "A game that isn't installed", "steam", "", 0, "", { installed: false })
        ] });
        const raGame = (id, title, achieved, possible, hardcore) => ({ GameID: id, Title: title, ConsoleName: "PlayStation", ImageIcon: `/Images/${id}.png`, NumPossibleAchievements: possible, PossibleScore: possible * 10, NumAchieved: achieved, ScoreAchieved: achieved * 10, NumAchievedHardcore: hardcore, ScoreAchievedHardcore: hardcore * 10 });
        const summary = { User: "Player", TotalPoints: 18420, TotalSoftcorePoints: 310, TotalTruePoints: 52110, Rank: 4210, TotalRanked: 80000, LastGame: { Title: "Brave Fencer Musashi", ConsoleName: "PlayStation" }, LastGameID: 11, RichPresenceMsg: "Exploring the ice cave, level 12", RecentlyPlayed: [], Awarded: {}, RecentAchievements: {} };
        say("RA\nsummary\n" + JSON.stringify(summary));
        say("RA\nrecent\n" + JSON.stringify([raGame(11, "Brave Fencer Musashi", 12, 40, 9), raGame(12, "Metroid Prime", 45, 45, 45)]));
        say("RA\nprogress\n" + JSON.stringify([raGame(11, "Brave Fencer Musashi", 12, 40, 9), raGame(12, "Metroid Prime", 45, 45, 45)]));
        const award = (type, extra, id, title, when) => ({ AwardedAt: when, Title: title, ConsoleName: "PlayStation", ImageIcon: `/Images/${id}.png`, AwardType: type, AwardData: id, AwardDataExtra: extra });
        const earnedAchievement = (id, title, points, date, awarded) => ({ ID: id, Title: title, Description: "Earned along the way.", Points: points, TrueRatio: points * 2, BadgeName: String(id), DisplayOrder: id, NumAwarded: awarded, DateEarned: date, DateEarnedHardcore: date });
        const lockedAchievement = (id, title, points, type, awarded) => ({ ID: id, Title: title, Description: "Reach the next town and open the gate to the ice cave.", Points: points, TrueRatio: points * 2, BadgeName: String(id), DisplayOrder: id, NumAwarded: awarded, type });
        // 2.19.0: 14 hours on every device, and two unlocks in the session that
        // ended Nov 9, 9:40 PM (Last Played's scenes), a session's gap apart.
        say("RA\ngame:11\n" + JSON.stringify({ ID: 11, Title: "Brave Fencer Musashi", ConsoleName: "PlayStation", ImageIcon: "/Images/11.png", NumDistinctPlayers: 1000, UserTotalPlaytime: 50400, Achievements: {
            1: earnedAchievement(1, "First Steps", 5, "2026-11-08 09:20:00", 800),
            7: earnedAchievement(7, "Into the Ice Cave", 10, "2026-11-10 01:30:00", 500),
            8: earnedAchievement(8, "Frozen Solid", 25, "2026-11-10 02:20:00", 120),
            2: { ...earnedAchievement(2, "Hidden Cellar", 25, "2026-11-01 20:15:00", 40), DateEarnedHardcore: "" },
            6: { ...earnedAchievement(6, "Second Wind", 10, "2026-10-20 18:02:00", 400), DateEarnedHardcore: "2026-11-07 21:40:00" },
            3: lockedAchievement(3, "Keeper of the Keys", 10, "progression", 620),
            4: lockedAchievement(4, "One Chance at the Bridge", 25, "missable", 90),
            5: lockedAchievement(5, "Finale", 50, "win_condition", 300)
        } }));
        say("RA\nawards\n" + JSON.stringify({ HiddenAwardsCount: 0, VisibleUserAwards: [
            award("Mastery/Completion", 1, 12, "Metroid Prime", "2026-01-01T12:00:00+00:00"),
            award("Mastery/Completion", 0, 13, "Okami", "2025-11-01T12:00:00+00:00"),
            award("Game Beaten", 1, 14, "Chrono Trigger", "2025-06-01T12:00:00+00:00")
        ] }));
    }
    // Painted stand-ins, for the cover backdrop and the user's picture.
    const painted = (colors, type = "image/png") => {
        const canvas = document.createElement("canvas");
        canvas.width = 96;
        canvas.height = 128;
        const context = canvas.getContext("2d");
        const fill = context.createLinearGradient(0, 0, 96, 128);
        colors.forEach((color, index) => fill.addColorStop(index / (colors.length - 1), color));
        context.fillStyle = fill;
        context.fillRect(0, 0, 96, 128);
        return canvas.toDataURL(type);
    };
    // 2.22.0: Steam's achievements as Maestro reads them from Steam's files. Half-Life 2
    // part way: 14 of 33 unlocked, two in the session that ended Nov 9, 9:40 PM, two
    // counted toward, one unlocked hidden and three still locked hidden, one with no
    // icon; Portal every one. `onlyHidden` leaves Half-Life 2 only its hidden ones.
    function steamData({ onlyHidden = false } = {}) {
        const at = Math.floor(new Date("2026-11-09T21:30:00").getTime() / 1000);
        const day = 86400;
        const names = ["Off the Train", "Crowbar in Hand", "Up the Canal", "Water Hazard", "Over the Dam", "Fast Boat", "Black Mesa East", "Ravenholm", "The Mines", "Highway Drive",
            "Sand Traps", "Lighthouse Point", "Nova Prospekt", "Entanglement", "Anticitizen", "Follow the Leader", "The Bridge", "Gravity Gun Ace", "Citadel Gates", "Dark Energy",
            "Collector", "Long Way Round", "Steady Aim", "Quiet Steps", "Two Hundred Barrels", "Every Lambda", "Rocket Science", "Crate Smasher", "No Detour", "Sharpshooter",
            "Untouched", "Secret Cache", "Last Stand"];
        const hidden = new Set([12, 30, 31, 32]);
        const achievements = names.map((name, index) => {
            const unlocked = onlyHidden ? !hidden.has(index) || index === 12 : index < 14 || index === 12;
            const time = !unlocked ? 0 : index === 13 ? at : index === 12 ? at - 2400 : at - day * (40 - index);
            const item = { key: `HL2_${index}`, name, desc: hidden.has(index) && !unlocked ? "Keep going to find out." : `${name}: reach it in the story.`,
                hidden: hidden.has(index), icon: index === 20 ? "" : `hl2_${index}.jpg`, gray: index === 20 ? "" : `hl2_${index}_gray.jpg`, unlocked, time };
            if (index === 24) item.progress = [137, 200];
            if (index === 25) item.progress = [41, 45];
            if (index === 21) item.progress = [0, 10];
            return item;
        });
        const unlocked = achievements.filter(item => item.unlocked);
        const newest = Math.max(...unlocked.map(item => item.time));
        const recent = unlocked.filter(item => item.time).sort((a, b) => b.time - a.time).slice(0, 8).map(item => ["st:220", item.time, item.name, item.icon]);
        recent.splice(2, 0, ["st:400", at - day * 2, "Cake at Last", "portal_14.jpg"]);
        say({ type: "steamAchievements", state: "ok", at: at + 600, games: { "st:220": [33, unlocked.length, newest], "st:400": [15, 15, at - day * 2] }, recent: recent.slice(0, 12) });
        say({ type: "steamGame", id: "st:220", title: "Half-Life 2", updated: at + 600, achievements });
        const shades = [["#5a3e1b", "#e0a84a"], ["#173a52", "#6fb6e0"], ["#3d1730", "#d26a8e"], ["#22401f", "#8fd07a"]];
        achievements.filter(item => item.icon).forEach((item, index) => handleSteamImage(`s:220/${item.icon}`, painted(shades[index % 4], "image/jpeg")));
        handleSteamImage("s:400/portal_14.jpg", painted(["#3b3b3b", "#f0a030"], "image/jpeg"));
    }
    // Achievements on Steam: the switch and the summary; one game's list (hidden ones
    // folded or shown); the Library with a Steam game open.
    const steamAchievements = (source, then = () => {}) => {
        baseData(); navigate("games"); gamesData(); live([]); steamData();
        gamesState.achievementsSource = source;
        gamesSections.show("achievements");
        then();
    };

    const live = (playing = [{ emulator: "retroarch", title: "RetroArch Beetle PSX HW 0.9.44 || Brave Fencer Musashi (USA) || FPS: 60", since: Date.now() / 1000 - 4325 }]) =>
        say({ type: "gamesLive", playing, apps: {}, controllers: [{ id: "x1", key: "x1", name: "Xbox Wireless Controller", mode: "xinput", connection: "bluetooth", slot: 1, battery: "high" }] });

    // 2.9.0: Preferences › Storage, with the image cache at `imagesMB` of 500 MB.
    function storageData(imagesMB = 10.4) {
        const MB = 1024 * 1024;
        say({ type: "storage", limitMB: 500, limits: [100, 250, 500, 1000], caches: [
            { id: "images", bytes: Math.round(imagesMB * MB), files: Math.round(imagesMB * 108), limit: 500 * MB },
            { id: "steamImages", bytes: 2 * MB, files: 812, limit: 500 * MB },
            { id: "almanac", bytes: 446000, files: 2 },
            { id: "forecast", bytes: 5120, files: 1 }] });
    }

    // Preferences › Backups, set up, its last backup good.
    const backupsData = () => say({ type: "backups", enabled: true, time: "1800", folder: "J:\\Maestro-Backups", running: false, off: false, lastTime: "20261110180004", lastResult: "ok", lastDetail: "4,190 files, 72.8 MB", goodTime: "20261110180004" });

    // 2.18.0: Preferences › iPhone Sync, paired and syncing, with `changes`.
    // The last sync is 47 minutes ago, as the server's log writes the time.
    function phoneData(changes = {}) {
        const seen = new Date(Date.now() - 47 * 60000);
        const two = n => String(n).padStart(2, "0");
        const logTime = `${seen.getFullYear()}-${two(seen.getMonth() + 1)}-${two(seen.getDate())} ${two(seen.getHours())}:${two(seen.getMinutes())}:${two(seen.getSeconds())}`;
        say({ type: "phoneSync", full: true, installed: true, pairing: false, changingFirewall: false,
            state: "running", message: "", port: 5240, user: "maestro", paired: true, phone: "192.168.68.52", address: "192.168.68.53",
            networkName: "jowifi 6", fingerprint: "C7DB1801968820A66BD6A2FDB845ED97E4683A3ABB0912B57DF38DF62B89C4F3", daysLeft: 812, enabled: true, waiting: 0,
            addresses: ["192.168.68.53"], firewall: { state: "ready", rule: "right", detail: "" },
            log: { seen: logTime, seenFrom: "192.168.68.52", failures: 0, lastFailure: "", failedFrom: "", handshakes: 0 }, ...changes });
    }

    // The newest `count` changes the iPhone's server refused, an hour apart.
    function phoneRefused(count) {
        const at = hours => Math.floor(Date.now() / 1000) - hours * 3600;
        return { count, items: [
            { at: at(1), method: "PUT", status: 412, there: true, title: "Piano lesson" },
            { at: at(2), method: "DELETE", status: 412, there: true, title: "Quarterly planning with the whole team" },
            { at: at(26), method: "PUT", status: 412, there: false, title: "" },
            ...Array.from({ length: 17 }, (_, i) => ({ at: at(27 + i), method: "PUT", status: 412, there: true, title: `Practice ${i + 1}` }))
        ].slice(0, count) };
    }

    // Before pairing, with an address typed ("" for none) and this PC's `addresses`.
    function phoneUnpaired(addresses, typed = "192.168.68.52") {
        commandsData(); storageData(); backupsData(); navigate("settings");
        say({ type: "phoneSync", full: true, installed: true, pairing: false, changingFirewall: false, state: "off", message: "", port: 5240, user: "maestro", paired: false,
            addresses, firewall: { state: "", rule: "missing", detail: "" } });
        $("phoneAddress").value = typed;
        $("phoneAddress").dispatchEvent(new Event("input"));
    }

    function commandsData() {
        baseData();
        navigate("commands");
        say({ type: "settings", drives: ["C:", "J:"], snapGap: 0, preserveSize: true, hotkeys: { notes: "q", everything: "f", dashboard: "i", terminal: "t", explorer: "e", claude: "c", taskmanager: "h" }, claudeShortcut: "Ctrl+Alt+Space", powerDelay: 0, ascsSounds: "show", searchTemplate: "https://duckduckgo.com/?q=%s" });
        say({ type: "commands", items: [
            { id: 1, name: "ASCS repo", kind: "folder", target: "C:\\Maestro", key: "a" },
            { id: 2, name: "Bambu Studio", kind: "app", target: "C:\\Program Files\\Bambu Studio\\bambu-studio.exe", key: "" },
            { id: 3, name: "RetroAchievements", kind: "url", target: "https://retroachievements.org", key: "" }
        ] });
    }

    // 2.12.0: routines, with Workspaces' arrangements and the games to point at.
    function routinesData(state = null) {
        commandsData();
        workspacesData();
        gamesData();
        say({ type: "routines", items: [
            { name: "Evening music", steps: [
                { kind: "workspace", arg: "Default" }, { kind: "desktop", arg: "2" }, { kind: "launch", arg: "vivaldi" },
                { kind: "wait", arg: "5" }, { kind: "volume", arg: "30" }, { kind: "media", arg: "playpause" }] },
            { name: "Play Zelda", steps: [
                { kind: "desktop", arg: "3" }, { kind: "game", arg: "ra:2" }, { kind: "wait", arg: "120" }, { kind: "page", arg: "games" }] },
            { name: "Print a model", steps: [
                { kind: "command", arg: "Bambu Studio" }, { kind: "command", arg: "Old slicer" }, { kind: "launch", arg: "explorer" }] },
            { name: "Later", steps: [] },
            { name: "Quiet evening", when: "any", steps: [{ kind: "appvolume", arg: "discord.exe|20" }, { kind: "appvolume", arg: "spotify.exe|60" }, { kind: "volume", arg: "35" }] }
        ] });
        say({ type: "appVolumes", error: "", items: [{ id: "vivaldi.exe", label: "Vivaldi", level: 80, muted: false }, { id: "discord.exe", label: "Discord", level: 100, muted: false }, { id: "system", label: "System sounds", level: 40, muted: false }] });
        say(state ?? { type: "routineState", name: "", step: 0, count: 0 });
        commandsSections.show("routines");
    }

    function workspacesData() {
        const w = (index, app, title, desktop, x, y, width, height, extra = {}) => ({ index, app, title, desktop, monitor: 1, x, y, width, height, maximized: false, pinned: false, enabled: true, missing: false, ...extra });
        say({ type: "workspaces", monitors: 1, items: [
            { name: "Default", windows: 5, saved: "2026-11-08T14:14:00", desktopNames: ["", ""], aspects: { 1: 2.4571 }, layout: [
                w(1, "msedge", "ASCS README - GitHub", 0, 0, 0, 0.3, 1), w(2, "Code", "workspacesview.js - ASCS", 0, 0.3, 0, 0.45, 1),
                w(3, "WindowsTerminal", "pwsh: C:\\Maestro", 0, 0.75, 0, 0.25, 0.55), w(4, "explorer", "C:\\Maestro\\frontend", 0, 0.75, 0.55, 0.25, 0.45),
                w(5, "Discord", "#general", 1, 0, 0, 0.34, 1)] },
            { name: "Coding", windows: 1, saved: "2026-11-07T09:30:00", desktopNames: [""], aspects: { 1: 2.4571 }, layout: [w(1, "Code", "ascs", 0, 0, 0, 1, 1)] }
        ] });
    }

    function rulesData(count = 3) {
        const apps = ["Discord", "Spotify", "Windows Terminal", "Obsidian", "Steam", "Vivaldi", "OBS Studio", "Notepad++"];
        say({ type: "launchRules", items: Array.from({ length: count }, (_, i) => ({
            path: `C:\\Apps\\${i}.exe`, app: apps[i % apps.length], enabled: i % 4 !== 2, monitor: 1,
            x: [0, 0.66, 0.25, 0][i % 4], y: 0, width: [0.34, 0.34, 0.5, 1][i % 4], height: 1, maximized: i % 4 === 3,
            desktop: i % 2, desktopName: "", pinned: i % 5 === 4 })) });
        say({ type: "windows", items: [
            { id: "101", app: "Code", title: "workspacesview.js - ASCS", minimized: false },
            { id: "102", app: "msedge", title: "ASCS README - GitHub", minimized: false },
            { id: "103", app: "WindowsTerminal", title: "pwsh: C:\\Maestro", minimized: false },
            { id: "104", app: "explorer", title: "C:\\Maestro\\frontend", minimized: false }] });
    }

    // A workspace with many windows, and many workspaces.
    function workspacesLong() {
        const w = (index, app, title, desktop, x, y, width, height) => ({ index, app, title, desktop, monitor: 1, x, y, width, height, maximized: false, pinned: index === 14, enabled: index % 7 !== 3, missing: false });
        const layout = Array.from({ length: 14 }, (_, i) => w(i + 1, ["msedge", "Code", "WindowsTerminal", "explorer", "Discord", "Spotify", "Obsidian"][i % 7], `Window ${i + 1}`, i < 12 ? 0 : 1, (i % 4) * 0.25, Math.floor(i / 4) % 3 * 0.33, 0.25, 0.33));
        const names = ["Default", "Coding", "PSO session", "Streaming", "Writing", "Reading", "Recording", "Emulation", "Photo editing", "Taxes", "Research", "3D printing", "Music", "Planning"];
        say({ type: "workspaces", monitors: 1, items: names.map((name, i) => ({ name, windows: i ? 2 : 14, saved: "2026-11-08T14:14:00", desktopNames: ["", ""], aspects: { 1: 2.4571 },
            layout: i ? [w(1, "Code", "ascs", 0, 0, 0, 0.5, 1), w(2, "msedge", "docs", 0, 0.5, 0, 0.5, 1)] : layout })) });
    }

    function soundsData() {
        const sound = (id, name, era, group = "", seconds = 2.1) => ({ id, name, era, group, kind: "web", ext: "wav", size: 200000, seconds });
        say({ type: "soundLibrary", root: "C:\\Sounds", exists: true, changed: true, customRoot: "C:\\Sounds\\!windows", customState: "ok",
            eras: [{ folder: "xp", year: 2001, label: "Windows XP" }, { folder: "7", year: 2009, label: "Windows 7" }, { folder: "11", year: 2021, label: "Windows 11" }, { folder: "*", year: 0, label: "Custom Sounds", custom: true }],
            sounds: [sound("*\\PS3 Orchestra Tuning.wav", "PS3 Orchestra Tuning", "*", "", 8.4), sound("*\\PS3 Trophy.wav", "PS3 Trophy", "*", "", 1.2), sound("xp/logon.wav", "Windows XP Logon Sound", "xp", "Startup"), sound("xp/ding.wav", "Windows XP Ding", "xp", "Notifications", 0.6), sound("xp/error.wav", "Windows XP Error", "xp", "Notifications", 0.9), sound("xp/shutdown.wav", "Windows XP Shutdown", "xp", "Startup", 3.2), sound("7/notify.wav", "Windows Notify", "7"), sound("11/chimes.wav", "Chimes", "11", "", 1.4)] });
        say({ type: "windowsSounds", events: [
            { key: "SystemAsterisk", label: "Asterisk", file: "C:\\Sounds\\xp\\ding.wav", exists: true },
            { key: "SystemNotification", label: "System notification", file: "C:\\Sounds\\xp\\error.wav", exists: true },
            { key: "MailBeep", label: "New mail", file: "", exists: false },
            { key: "DeviceConnect", label: "Device connect", file: "C:\\Sounds\\11\\connect.wav", exists: true, changed: true },
            { key: "DeviceDisconnect", label: "Device disconnect", file: "C:\\Sounds\\11\\disconnect.wav", exists: true },
            { key: "EmptyRecycleBin", label: "Empty Recycle Bin", file: "C:\\Sounds\\xp\\recycle.wav", exists: true }
        ] });
        say({ type: "startupSounds", signin: [
            { weight: 89, file: "The Microsoft Sound.wav", id: "a.wav", origin: "a.wav", exists: true, changed: false },
            { weight: 11, file: "The Microsoft Sound (+2.0 dB).wav", id: "b.wav", origin: "b.wav", exists: true, changed: false }
        ], shutdown: { file: "Windows XP Shutdown.wav", id: "d.wav", origin: "d.wav", exists: true, changed: false }, taskWarning: "" });
    }

    const audioSample = { type: "audioDevices", soundSwitch: true, items: [{ name: "Headphones (2- SteelSeries Arctis Nova 5)", label: "Headphones (SteelSeries Arctis Nova 5)", current: true }, { name: "LG ULTRAGEAR (NVIDIA High Definition Audio)", label: "Monitor Speaker (LG ULTRAGEAR)", current: false }] };

    // A list's rows again and again, to see how a page holds up to real amounts.
    function longer(selector, times, only = "*") {
        const list = document.querySelector(selector);
        const rows = [...(list?.children || [])].filter(row => row.matches(only));
        for (let i = 0; i < times && rows.length; i++) list.append(rows[i % rows.length].cloneNode(true));
    }

    function calendarData(mode) {
        const ics = (uid, summary, start, end, extra = "") => `BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:-//x//EN\r\nBEGIN:VEVENT\r\nUID:${uid}\r\nDTSTAMP:20261101T000000Z\r\nDTSTART:${start}\r\nDTEND:${end}\r\nSUMMARY:${summary}\r\n${extra}END:VEVENT\r\nEND:VCALENDAR\r\n`;
        calState.server = { state: "running", message: "" };
        calState.calendars = [{ id: "personal", name: "Personal", color: "#8B6FF5" }, { id: "work", name: "Work", color: "#C4587B" }];
        calState.loaded = true;
        say({ type: "almanac", latitude: 40.7, longitude: -74, place: "New York", wikipedia: false, countdowns: [{ name: "Release day", date: "2026-11-20" }, { name: "Anniversary", date: "03-14" }] });
        const resources = new Map();
        [["personal", "dentist", "Dentist appointment", "20261109T150000", "20261109T160000"], ["work", "standup", "Weekly review", "20261110T100000", "20261110T110000"],
            ["personal", "dinner", "Dinner with friends", "20261112T190000", "20261112T210000"], ["personal", "visit", "Family visit", "20261120T180000", "20261120T200000"], ["work", "launch", "Release planning for the next version", "20261108T130000", "20261108T150000"]]
            .forEach(([calendar, name, summary, start, end]) => {
                const text = ics(name, summary, start, end);
                resources.set(`${calendar}/${name}`, { calendar, name, etag: "1", text, parsed: Cal.readResource(text), editable: true });
            });
        calState.resources = resources;
        calState.loaded = true;
        calState.mode = mode;
        calState.cursor = new Date(2026, 10, 8).getTime();
    }

    // 2.18.0: the calendars with two events their organizers called off.
    function cancelledEvents(mode) {
        calendar(mode)();
        [["personal", "offsite", "Team offsite", "DTSTART:20261111T140000\r\nDTEND:20261111T153000"], ["work", "conference", "Conference", "DTSTART;VALUE=DATE:20261113\r\nDTEND;VALUE=DATE:20261114"]]
            .forEach(([calendar, name, summary, times]) => {
                const text = `BEGIN:VCALENDAR\r\nVERSION:2.0\r\nBEGIN:VEVENT\r\nUID:${name}\r\n${times}\r\nSUMMARY:${summary}\r\nSTATUS:CANCELLED\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n`;
                calState.resources.set(`${calendar}/${name}`, { calendar, name, etag: "1", text, parsed: Cal.readResource(text), editable: true });
            });
        renderCalendar();
    }

    function homeData() {
        gamesData();
        workspacesData();
        calendarData("week");
        calState.server = { state: "running", message: "" };
        say({ type: "almanac", latitude: 40.7, longitude: -74, place: "New York", wikipedia: false, countdowns: [{ name: "Veterans Day", date: "2026-11-11" }] });
        renderHomeToday();
    }
    const homeLive = () => live();
    // 2.20.0: RetroAchievements' games played and their kept times on every device:
    // Musashi 14 h, Ocarina 60 h, Metroid Prime 70 h, Okami 41 h (Steam's aren't theirs),
    // and three games played only on other devices, 45 h together.
    const raTimesData = () => {
        const played = (id, title, consoleName) => ({ GameID: id, Title: title, ConsoleName: consoleName, MaxPossible: 40, NumAwarded: 12, NumAwardedHardcore: 9 });
        say("RA\ncompletion\n" + JSON.stringify({ Count: 8, Total: 8, Results: [played(11, "Brave Fencer Musashi", "PlayStation"),
            played(21, "The Legend of Zelda: Ocarina of Time", "Nintendo 64"), played(12, "Metroid Prime", "GameCube"),
            played(31, "Okami", "PlayStation 2"), played(41, "Portal", "Windows"),
            played(51, "Castlevania: Symphony of the Night", "PlayStation"), played(52, "Pokémon Emerald Version", "Game Boy Advance"),
            played(53, "Kirby's Adventure", "NES/Famicom")] }));
        const at = Math.floor(Date.now() / 1000) - 3600;
        say({ type: "raPlaytimes", times: { 11: [50400, at], 21: [216000, at], 12: [252000, at], 31: [147600, at], 51: [64800, at], 52: [86400, at], 53: [10800, at] } });
    };
    // 2.20.0: the play log's last days, as the backend sends them: sessions across
    // 12 of the 14 days, one over midnight, and one running now.
    const playLogData = ({ empty = false, since = 30 } = {}) => {
        const now = Math.floor(Date.now() / 1000);
        const midnight = new Date();
        midnight.setHours(0, 0, 0, 0);
        const at = (daysBack, hour) => Math.floor(midnight.getTime() / 1000) - daysBack * 86400 + hour * 3600;
        const plays = [[13, 20, 2, "pcsx2", "Okami"], [12, 21, 1.2, "retroarch", "Brave Fencer Musashi (USA)"], [10, 19, 3.6, "dolphin", "Metroid Prime"],
            [9, 22, 1, "steam", "Portal"], [8, 23, 2.5, "dolphin", "Metroid Prime"], [7, 20, 0.6, "retroarch", "Brave Fencer Musashi (USA)"],
            [6, 18, 4.2, "pcsx2", "Samurai Warriors 2 - Xtreme Legends"], [5, 21, 1.5, "steam", "Half-Life 2"], [4, 20, 2.1, "retroarch", "Brave Fencer Musashi (USA)"],
            [3, 19, 0.8, "dolphin", "Super Paper Mario"], [2, 20, 3, "retroarch", "Brave Fencer Musashi (USA)"], [2, 23, 0.5, "pcsx2", "Okami"], [1, 21, 1.8, "dolphin", "Metroid Prime"]];
        const sessions = empty ? [] : plays.map(([back, hour, hours, emulator, title]) => [at(back, hour), at(back, hour) + Math.round(hours * 3600), emulator, title]);
        if (!empty) sessions.push([now - 2700, now, "retroarch", "Brave Fencer Musashi (USA)"]);
        say({ type: "playLog", now, first: empty ? 0 : now - since * 86400, sessions });
    };
    const playTimeDays = options => {
        baseData();
        navigate("games");
        gamesData();
        live([]);
        gamesState.playTimeView = "days";
        playLogData(options);
        renderPlayTime();
    };
    // 2.19.0: Last Played with the given game last, changed as asked; "alone"
    // leaves it the only game played, so an older date can be the last.
    const lastPlayed = (view, id, changes = {}, { heights = null, alone = false } = {}) => {
        baseData();
        if (view === "home") homeData(); else gamesData();
        navigate(view);
        if (heights) showHomeLayout({ ...MaestroHomeLayout.defaults(), heights: { ...MaestroHomeLayout.defaults().heights, ...heights } });
        if (alone) gamesState.items.forEach(item => { item.last = ""; });
        Object.assign(gamesState.items.find(item => item.id === id), { last: "2026-11-09T21:40:00", ...changes });
        live([]);
    };

    // 2.15.0: the Podium with the Printer module beside Today, sized as asked, and a
    // report as the helper writes it (changes laid over a print of four named
    // spools, one nearly out; printChanges over the print itself).
    function printerScene(layout, changes, printChanges = {}) {
        PreviewScenes["home-full"]();
        const defaults = MaestroHomeLayout.defaults();
        showHomeLayout({ ...defaults, order: ["now", "today", "printer", "system", "stack", "continue", "note", "next"],
            hidden: [...defaults.hidden.filter(id => id !== "printer"), "next", ...(layout.hide ?? [])],
            widths: { ...defaults.widths, ...(layout.widths ?? {}) }, heights: { ...defaults.heights, ...(layout.heights ?? {}) } });
        if (changes === null) return;
        const tray = (slot, color, colorName, remain, active = false) => ({ slot, type: "PLA", name: "PLA Basic", color, colorName, remain, grams: remain * 10, meters: Math.round(remain * 3.3), active });
        const status = { format: 1, state: "connected", message: "", heard: Date.now() - 2000, model: "P2S", print: {
            stage: "RUNNING", job: "Snowflake ornament set, plate 2 of 3", percent: 41, remaining: 87, layer: 50, layers: 120,
            nozzle: 220, nozzleTarget: 220, bed: 55, bedTarget: 55, chamber: 32, step: 0, errors: ["0300_0100_0001_0007"],
            trays: [tray(0, "FFFFFF", "Jade White", 92), tray(1, "9D2235", "Maroon Red", 100, true), tray(2, "000000", "Black", 8), tray(3, "3F8E43", "Mistletoe Green", 90)],
            speed: 2, speedPercent: 100, plate: 2, plates: 3, fans: { part: 90, aux: 80, chamber: 80 }, ams: { humidity: 31, temperature: 32 },
            nozzleSize: 0.4, light: "on", wifi: -33, ...printChanges }, ...changes };
        say({ type: "printer", state: "helper", message: "", status: JSON.stringify(status) });
    }
    function showHomeLayout(layout) {
        homeLayout = layout;
        applyHomeLayout();
    }

    const open = (view, setup) => () => { baseData(); navigate(view); setup?.(); };
    // 2.3.0: the Conservatory with these settings.
    // 2.5.0: the Counterpoint tab with an exercise written partway (each
    // voice's notes in order, null left unwritten), a note selected.
    // 2.16.0: eight saved exercises, as AHK sends them, with their files' dates.
    const cpOpenList = () => {
        const flat = String.fromCodePoint(0x266D), sharp = String.fromCodePoint(0x266F);
        const four = (form, tonic, mode, title) => MaestroCounterpoint.exerciseText(MaestroCounterpoint.fourPartExercise({ form, tonic, mode, title, random: () => 0.3, progression: mode === "major" ? ["I", "IV", "V", "I"] : ["i", "iv", "V", "i"] }));
        const species = (n, index, title) => MaestroCounterpoint.exerciseText(MaestroCounterpoint.speciesExercise({ species: n, cantus: MaestroCounterpoint.fuxNotes(MaestroCounterpoint.FUX[index]), cantusBelow: true, mode: MaestroCounterpoint.FUX[index].mode, final: MaestroCounterpoint.FUX[index].final, title }));
        const today = MaestroSavedLists.stampNow();
        return [
            { id: "openlist0001", text: four("figured", "F", "minor", "Figured bass in F minor"), modified: today },
            { id: "openlist0002", text: four("numerals", `B${flat}`, "major", `From numerals in B${flat} major`), modified: "20261201190500" },
            { id: "openlist0003", text: species(2, 0, "Second species, Fux's Dorian"), modified: "20261130101500" },
            { id: "openlist0004", text: four("soprano", "G", "major", "Harmonizing a soprano in G major"), modified: "20261127210000" },
            { id: "openlist0005", text: four("figured", `C${sharp}`, "minor", `Figured bass in C${sharp} minor`), modified: "20261122210600" },
            { id: "openlist0006", text: species(4, 1, "Fourth species, Fux's Phrygian"), modified: "20261120231000" },
            { id: "openlist0007", text: four("numerals", "A", "minor", "From numerals in A minor"), modified: "20261120090100" },
            { id: "openlist0008", text: species(1, 5, "First species, Fux's Ionian"), modified: "20251104160000" }
        ];
    };
    const cpWrite = (exercise, voices) => voices.reduce((done, names, voice) => names.reduce((each, name, index) => (name ? MaestroCounterpoint.setNote(each, voice, index, MaestroNotation.parsePitch(name)) : each), done), exercise);
    // 2.11.0: four parts with non-chord tones, from a seeded model answer.
    const nctSeeded = seed => () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const nctAnswer = () => {
        const random = nctSeeded(9);
        const plain = MaestroCounterpoint.fourPartExercise({ form: "numerals", tonic: "C", mode: "major", progression: ["I", "vi", "IV", "ii6", "V7", "I", "IV", "V", "I"], random, title: "From numerals in C major" });
        return MaestroCounterpoint.modelAnswer(plain, { random, embellish: true });
    };
    const cpScene = (make, at, then) => () => {
        baseData();
        navigate("conservatory");
        cons.settings = { ...MaestroMusic.parseSettings(null), tab: "counterpoint" };
        consSections.show("counterpoint");
        const exercise = make();
        if (exercise) {
            cp.exercise = exercise;
            cp.id = null;
            cp.savedText = null;
        }
        if (at) cp.at = at;
        cp.saved = [];
        renderConservatory();
        then?.();
    };
    // 2.6.0: the Rhythm tab, a rhythm open, the trainer set.
    const rhScene = (make, then) => () => {
        baseData();
        navigate("conservatory");
        cons.settings = { ...MaestroMusic.parseSettings(null), tab: "rhythm" };
        consSections.show("rhythm");
        rh.rhythm = make();
        rh.id = null;
        rh.savedText = null;
        receiveRhythms([]);
        renderConservatory();
        then?.();
    };
    const consScene = (changes, after) => () => {
        baseData();
        navigate("conservatory");
        cons.settings = { ...MaestroMusic.parseSettings(null), ...changes };
        consSections.show(cons.settings.tab);
        renderConservatory();
        after?.();
    };
    // 2.3.0: the Chords tab with a shape on the neck and a library.
    const SAVED_CHORDS = [
        ["C", [null, 3, 2, 0, 1, 0]], ["Am7", [null, 0, 2, 0, 1, 0]], ["Dm9", [null, 5, 3, 5, 5, null]], ["G13", [3, null, 3, 4, 5, null]],
        ["G7(\u266F5,\u266D9)", [3, null, 3, 4, 4, 4]], ["C6/9", [null, 3, 2, 2, 3, 3]], ["F\u266Fm7\u266D5", [2, null, 2, 2, 1, null]],
        ["B\u266Dmaj7\u266F11", [null, 1, 2, 2, 2, 0]], ["E7\u266F9", [null, 7, 6, 7, 8, null]], ["C/E", [0, 3, 2, 0, 1, 0]]
    ].map(([name, shape]) => ({ name, instrument: "guitar", tuning: [40, 45, 50, 55, 59, 64], shape }))
        .concat([{ name: "D", instrument: "guitar", tuning: [38, 45, 50, 55, 59, 64], shape: [0, null, 0, 2, 3, 2] }]);
    const chordScene = (changes, shape, start, then, library = SAVED_CHORDS) => () => {
        consScene({ tab: "chords", ...changes })();
        receiveChords(library);
        chords.shape = consKeyboard() ? [] : [...shape];
        chords.start = start;
        then?.();
        renderChords();
    };
    // 2.4.0: Progressions with a sketch of two sections, a chord picked.
    const STUDY = { title: "Autumn Study", root: "C", scale: "major", beats: 4, sections: [
        { name: "Verse", repeat: 2, bars: [["Cmaj7"], ["Am7"], ["Dm7", "G7"], ["Cmaj7"]] },
        { name: "Bridge", repeat: 1, bars: [["Fmaj7"], ["Fm6"], ["Em7", "A7"], ["Dm7", "G7"]] }
    ] };
    const progScene = (changes = {}, at = { section: 0, bar: 2, slot: 0 }, then, consChanges = {}) => () => {
        prog.settings = { ...parseProgression(null), ...changes, sketch: MaestroHarmony.cleanChart(STUDY) };
        prog.at = at;
        prog.barOpen = false;
        prog.sectionOpen = null;
        prog.scale = null;
        prog.playing = null;
        consScene({ tab: "progressions", ...consChanges })();
        then?.();
        renderConservatory();
    };
    const calendar = mode => () => { baseData(); calendarData(mode); navigate("calendar"); calState.server = { state: "running", message: "" }; renderCalendar(); };
    // Layout shift: what's on screen before its data arrives, against after. Any
    // module that moved or changed width is listed in the audit's "shift".
    function shiftBoxes() {
        const boxes = new Map();
        document.querySelectorAll(".view.active .module, .view.active .section-bar, .view.active .sound-library, .view.active .sounds-toolbar").forEach((node, index) => {
            const box = node.getBoundingClientRect();
            if (box.width) boxes.set(node, { name: node.id || `${node.className}#${index}`, left: box.left, top: box.top, width: box.width });
        });
        return boxes;
    }
    const shift = (open, arrive) => () => {
        open();
        const before = shiftBoxes();
        arrive();
        const moved = [];
        before.forEach((was, node) => {
            if (!node.isConnected) return;
            const now = node.getBoundingClientRect();
            if (!now.width) return moved.push(`${was.name}: went away`);
            const changes = [["left", now.left], ["top", now.top], ["width", now.width]]
                .filter(([key, value]) => Math.abs(was[key] - value) > 1)
                .map(([key, value]) => `${key} ${Math.round(was[key])} to ${Math.round(value)}`);
            if (changes.length) moved.push(`${was.name}: ${changes.join(", ")}`);
        });
        window.PreviewShift = moved;
    };

    // The start screen's art (2.2.0): 1240 x 520, the brand centered in it.
    function startScreenArt(angle) {
        const sidebarBrand = document.querySelector(".sidebar .brand");
        const brand = sidebarBrand.cloneNode(true);
        brand.querySelector("#sidebarVersion")?.remove();
        brand.removeAttribute("title");
        brand.style.cssText = `width:${sidebarBrand.getBoundingClientRect().width}px;zoom:3.5;flex:none`;
        // The shadow is the mark's box, not its drawing, so the arm can't change it.
        const mark = brand.querySelector(".brand-mark");
        mark.style.cssText = "border-radius:12px;box-shadow:0 7px 16px rgba(43,0,113,.55)";
        mark.querySelector("svg").style.filter = "none";
        const arm = mark.querySelector(".mark-arm");
        arm.classList.remove("is-swinging", "is-previewing");
        arm.style.setProperty("animation", "none", "important");
        arm.style.setProperty("transform", `rotate(${-angle}deg)`, "important");
        const art = document.createElement("div");
        art.style.cssText = "position:fixed;left:0;top:0;z-index:9999;width:1240px;height:520px;overflow:hidden;"
            + "background:radial-gradient(closest-side ellipse at 50% 50%, rgba(74,34,192,.3), rgba(74,34,192,0)), #0d0e17";
        const place = document.createElement("div");
        place.style.cssText = "position:absolute;left:0;top:0";
        place.append(brand);
        art.append(place);
        document.body.append(art);
        // Centered on what's drawn: from the mark's left to where the words end (the
        // room's last 10 px, times the zoom, are empty), the mark's top to its bottom.
        const box = mark.getBoundingClientRect();
        const right = brand.querySelector(".brand-copy").getBoundingClientRect().right - 10 * 3.5;
        place.style.transform = `translate(${Math.round(620 - (box.left + right) / 2)}px, ${Math.round(260 - (box.top + box.bottom) / 2)}px)`;
    }
    // Every icon in the set at 20 and 24 px on a module, and what each one-off
    // drawing or glyph it replaces looked like (2.2.0).
    function iconSheet() {
        const sheet = document.createElement("div");
        sheet.style.cssText = "position:fixed;inset:0;z-index:9999;overflow:auto;padding:40px;background:var(--surface-page);display:grid;gap:28px;align-content:start";
        const panel = (title) => {
            const section = document.createElement("section");
            section.className = "module";
            section.style.cssText = "padding:24px 28px";
            const heading = document.createElement("h2");
            heading.textContent = title;
            const grid = document.createElement("div");
            grid.style.cssText = "display:grid;grid-template-columns:repeat(10, minmax(0, 1fr));gap:18px 12px;margin-top:16px";
            section.append(heading, grid);
            sheet.append(section);
            return grid;
        };
        const cell = (grid, label, ...drawings) => {
            const item = document.createElement("div");
            item.style.cssText = "display:grid;justify-items:center;gap:10px;padding:14px 6px;border-radius:12px;background:rgba(255,255,255,.03)";
            const row = document.createElement("div");
            row.style.cssText = "display:flex;align-items:center;gap:16px;min-height:28px;color:var(--text-strong)";
            row.append(...drawings);
            const name = document.createElement("small");
            name.textContent = label;
            name.style.cssText = "font-size:var(--t-floor);color:var(--text-muted)";
            item.append(row, name);
            grid.append(item);
        };
        const set = panel(`One icon set: ${MaestroIcons.names.length} icons, 20 px and 24 px`);
        MaestroIcons.names.forEach(name => cell(set, name, MaestroIcons.create(name, 20), MaestroIcons.create(name, 24)));
        const old = (markup) => {
            const holder = document.createElement("span");
            holder.innerHTML = markup;
            holder.style.cssText = "display:inline-flex;align-items:center;font-size:20px;line-height:1";
            const svg = holder.querySelector("svg");
            if (svg) svg.style.cssText = "width:20px;height:20px;fill:none;stroke:currentColor;stroke-width:1.4;stroke-linecap:round;stroke-linejoin:round";
            return holder;
        };
        const arrow = () => { const span = document.createElement("span"); span.textContent = "→"; span.style.cssText = "color:var(--text-muted)"; return span; };
        const replaces = panel("Replaces: before, then after");
        [
            ["close (10-unit)", '<svg viewBox="0 0 10 10"><path d="m1.5 1.5 7 7m0-7-7 7"/></svg>', "close"],
            ["back (12-unit)", '<svg viewBox="0 0 12 12"><path d="M7.5 2.5 4 6l3.5 3.5"/></svg>', "chevron-left"],
            ["calendar (16-unit)", '<svg viewBox="0 0 16 16"><rect x="2" y="3" width="12" height="11" rx="2"/><path d="M2 6.5h12M5.5 1.5v3M10.5 1.5v3"/></svg>', "calendar"],
            ["play (12-unit)", '<svg viewBox="0 0 12 12" style="fill:currentColor"><path d="M3 1.8v8.4L10 6Z" fill="currentColor"/></svg>', "play"],
            ["favorite ♥", "♥", "heart-filled"],
            ["not favorite ♡", "♡", "heart"],
            ["pinned ◆", "◆", "pin"],
            ["opens a page →", "→", "arrow-right"],
            ["opens an app ↗", "↗", "arrow-up-right"],
            ["select caret", '<svg viewBox="0 0 10 6"><path d="M1 1l4 4 4-4"/></svg>', "chevron-down"]
        ].forEach(([label, before, after]) => cell(replaces, label, old(before), arrow(), MaestroIcons.create(after, 20)));
        document.body.append(sheet);
    }
    return {
        "icon-sheet": () => { baseData(); iconSheet(); },
        // 2.2.0: each page before its data arrives, holding the shapes of what's coming.
        "loading-home": () => navigate("home"),
        "loading-games": () => navigate("games"),
        "loading-games-library": () => { navigate("games"); gamesSections.show("library"); },
        "loading-games-achievements": () => { navigate("games"); gamesSections.show("achievements"); },
        "loading-calendar": () => { calState.mode = "month"; navigate("calendar"); calState.server = { state: "running", message: "" }; renderCalendar(); },
        "loading-calendar-agenda": () => { calState.mode = "agenda"; navigate("calendar"); calState.server = { state: "running", message: "" }; renderCalendar(); },
        "loading-workspaces": () => navigate("workspaces"),
        "loading-sounds": () => navigate("sounds"),
        "loading-sounds-inuse": () => { navigate("sounds"); soundSections.show("inuse"); },
        "loading-system": () => navigate("dashboard"),
        "loading-system-startup": () => { navigate("dashboard"); systemSections.show("signin"); },
        "loading-system-activity": () => { navigate("dashboard"); systemSections.show("activity"); },
        "loading-settings": () => navigate("settings"),
        "shift-home": shift(() => navigate("home"), () => { baseData(); homeData(); navigate("home"); homeLive(); }),
        "shift-games": shift(() => navigate("games"), () => { baseData(); navigate("games"); gamesData(); live(); }),
        "shift-games-library": shift(() => { navigate("games"); gamesSections.show("library"); }, () => { baseData(); gamesData(); live(); }),
        "shift-games-achievements": shift(() => { navigate("games"); gamesSections.show("achievements"); }, () => { baseData(); gamesData(); live(); }),
        "shift-commands": shift(() => navigate("commands"), () => { commandsData(); }),
        "shift-calendar": shift(() => { calState.mode = "month"; navigate("calendar"); }, () => { calendar("month")(); }),
        "shift-calendar-week": shift(() => { calState.mode = "week"; navigate("calendar"); }, () => { calendar("week")(); }),
        "shift-calendar-agenda": shift(() => { calState.mode = "agenda"; navigate("calendar"); }, () => { calendar("agenda")(); }),
        "shift-system": shift(() => navigate("dashboard"), () => { baseData(); systemHistory(); }),
        "shift-system-startup": shift(() => { navigate("dashboard"); systemSections.show("signin"); }, () => { signInData(); }),
        "shift-system-activity": shift(() => { navigate("dashboard"); systemSections.show("activity"); }, () => { baseData(); logData(); }),
        "shift-notes": shift(() => navigate("notes"), () => { baseData(); navigate("notes"); }),
        "shift-workspaces": shift(() => navigate("workspaces"), () => { baseData(); workspacesData(); }),
        "shift-workspaces-rules": shift(() => { navigate("workspaces"); workspaceSections.show("rules"); }, () => { baseData(); rulesData(); }),
        "shift-sounds": shift(() => navigate("sounds"), () => { baseData(); soundsData(); }),
        "shift-sounds-inuse": shift(() => { navigate("sounds"); soundSections.show("inuse"); }, () => { baseData(); soundsData(); }),
        "shift-sounds-startup": shift(() => { navigate("sounds"); soundSections.show("startup"); }, () => { baseData(); soundsData(); }),
        home: () => { baseData(); homeData(); navigate("home"); homeLive(); },
        "home-full": () => {
            baseData();
            homeData();
            navigate("home");
            live([
                { emulator: "retroarch", title: "RetroArch Beetle PSX HW 0.9.44 || Brave Fencer Musashi (USA) || FPS: 60", since: Date.now() / 1000 - 4325 },
                { emulator: "dolphin", title: "Dolphin 5.0 | Metroid Prime", since: Date.now() / 1000 - 600 }
            ]);
            say({ type: "workspaces", monitors: 1, items: ["Default", "Coding", "PSO session", "Streaming", "Writing", "Reading"].map(name => ({ name, windows: 1, saved: stamp, desktopNames: [""], aspects: { 1: 2.4571 }, layout: [] })) });
            say({ type: "metrics", cpu: 23, ram: 47, ramUsed: 30, ramTotal: 64, drives: ["C", "D", "E", "F"].map((letter, index) => ({ letter, online: true, usage: 40 + index * 15, used: 1000, total: 2000 })) });
        },
        // 2.21.0: Next Up with more coming than one square lists (six, with New
        // event a + in the heading), timed from today so they're always ahead.
        "home-next-full": () => {
            PreviewScenes["home-full"]();
            const two = n => String(n).padStart(2, "0");
            const at = (days, hour) => { const t = new Date(); t.setDate(t.getDate() + days); return `${t.getFullYear()}${two(t.getMonth() + 1)}${two(t.getDate())}T${two(hour)}0000`; };
            ["Physical therapy", "Car service", "Piano lesson with a longer name than fits", "Book club", "Haircut", "Board meeting", "Recital"].forEach((summary, index) => {
                const name = `soon-${index}`;
                const text = `BEGIN:VCALENDAR\r\nVERSION:2.0\r\nBEGIN:VEVENT\r\nUID:${name}\r\nDTSTART:${at(1 + index, 10)}\r\nDTEND:${at(1 + index, 11)}\r\nSUMMARY:${summary}\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n`;
                calState.resources.set(`personal/${name}`, { calendar: "personal", name, etag: "1", text, parsed: Cal.readResource(text), editable: true });
            });
            renderHomeToday();
        },
        // Module widths (2.0.0): every module one square; then System across the
        // page, with Quick Actions and Arrangements two squares wide. Shown, not
        // stored, so the scenes after these keep the default.
        "home-narrow": () => {
            PreviewScenes["home-full"]();
            showHomeLayout({ ...MaestroHomeLayout.defaults(), widths: Object.fromEntries(MaestroHomeLayout.MODULES.map(module => [module.id, 1])) });
        },
        "home-wide": () => {
            PreviewScenes["home-full"]();
            showHomeLayout({ order: ["now", "today", "next", "system", "stack", "note", "continue"], hidden: ["continue"], widths: { now: 1, today: 1, next: 1, system: 3, stack: 2, note: 1, continue: 2 } });
        },
        "home-arrange-widths": () => {
            PreviewScenes["home-full"]();
            showHomeLayout(MaestroHomeLayout.setWidth(MaestroHomeLayout.defaults(), "today", 2));
            $("arrangeButton").click();
        },
        // 2.9.0: heights. Now Playing two tall beside Today and Recent Unlocks;
        // then the same in Arrange, with each tile's size picker.
        "home-tall": () => {
            PreviewScenes["home-full"]();
            showHomeLayout({ ...MaestroHomeLayout.defaults(), order: ["now", "today", "unlocks", "continue", "note", "next", "system", "stack"], hidden: ["next", "system", "stack", "weather", "processes", "network", "audio", "controllers", "pinned", "timer", "metronome"], heights: { ...MaestroHomeLayout.defaults().heights, now: 2 } });
        },
        "home-arrange-sizes": () => {
            PreviewScenes["home-tall"]();
            $("arrangeButton").click();
        },
        "home-tall-today": () => {
            PreviewScenes["home-full"]();
            showHomeLayout({ ...MaestroHomeLayout.defaults(), order: ["now", "today", "next", "system", "continue", "stack", "note"], heights: { ...MaestroHomeLayout.defaults().heights, today: 2, continue: 2 }, widths: { ...MaestroHomeLayout.defaults().widths, continue: 1, stack: 1 } });
        },
        // 2.9.0: saved layouts, shown and not stored: Gaming, used while a game runs, in use.
        "home-layouts": () => {
            PreviewScenes["home-tall"]();
            homeSaved = { list: [{ name: "Default", gaming: false, layout: MaestroHomeLayout.defaults() }, { name: "Gaming", gaming: true, layout: homeLayout }, { name: "Music practice", gaming: false, layout: MaestroHomeLayout.defaults() }], active: "Gaming" };
            renderHomeLayoutChip();
        },
        "home-layouts-menu": () => {
            PreviewScenes["home-layouts"]();
            openHomeLayoutMenu();
        },
        "home-layouts-new": () => {
            PreviewScenes["home-layouts-menu"]();
            openHomeLayoutForm("new");
            $("homeLayoutNameInput").value = "gaming";
            checkHomeLayoutName();
        },
        "home-tall-lists": () => {
            PreviewScenes["home-full"]();
            showHomeLayout({ ...MaestroHomeLayout.defaults(), order: ["now", "next", "today", "system", "note", "continue", "stack"], heights: { ...MaestroHomeLayout.defaults().heights, next: 2, note: 2 } });
        },
        // The longest a Wikipedia entry gets: it must stay inside its module.
        "home-almanac-long": () => {
            baseData(); homeData(); navigate("home"); homeLive();
            almanacState.history = [{ year: 1989, title: "Berlin_Wall", text: "The Berlin Wall falls: East German authorities announce that citizens may cross the border freely, and crowds gather at the checkpoints, where guards, overwhelmed and without orders, open the gates; over the following days and weeks people chip away at the wall itself, and the event marks the beginning of the end of the division of Germany and of the Cold War in Europe, leading within a year to German reunification and within two years to the dissolution of the Soviet Union." }];
            almanacState.step = 0;
            renderAlmanac();
        },
        // 2.3.0: the Conservatory's metronome: stopped, playing with the trainer on, the trainer's panel, and 6/8.
        conservatory: open("conservatory"),
        "conservatory-playing": open("conservatory", () => {
            Object.assign(metro.settings, { tempo: 96, meter: "4/4", trainer: { on: true, from: 80, to: 120, step: 4, every: 8 } });
            metro.running = true;
            metro.bars = 13;
            renderMetro();
            lightMetroBeat(1);
        }),
        "conservatory-trainer": open("conservatory", () => $("metroTrainerButton").click()),
        "conservatory-six-eight": open("conservatory", () => { setMetroMeter("6/8"); $("metroCount").value = "triplet"; $("metroSound").value = "click"; }),
        "conservatory-practice": open("conservatory", () => {
            Object.assign(metro.settings, { countIn: 1, gap: { on: true, play: 2, mute: 2 }, trainer: { on: true, from: 80, to: 120, step: 4, every: 8 } });
            metro.practice = { [MaestroMetronome.dayKey(new Date())]: 1500, "2026-11-10": 3900 };
            renderMetroTrainer();
            renderMetroPractice();
            $("metroTrainerButton").click();
        }),
        "conservatory-twelve-eight": open("conservatory", () => setMetroMeter("12/8")),
        // The title bar's chip while the metronome plays on another page.
        "metronome-chip": open("notes", () => { metro.running = true; setMetroMeter("7/8"); renderMetroChip(); }),
        "metronome-chip-collapsed": open("games", () => { applySidebar(true); metro.running = true; renderMetroChip(); }),
        // 2.3.0: the instruments, Scales and Tuning.
        "progressions": progScene(),
        "progressions-numerals": progScene({ show: "numerals" }),
        "progressions-nashville": progScene({ show: "nashville" }, { section: 1, bar: 2, slot: 1 }),
        "progressions-scale": progScene({}, { section: 0, bar: 2, slot: 1 }, () => { prog.scale = { root: "G", scale: "mixolydian" }; }),
        "progressions-playing": progScene({}, undefined, () => { prog.playing = prog.timeline.find(event => event.section === 1 && event.written === 1); }),
        "progressions-keyboard": progScene({}, undefined, undefined, { instrument: "keyboard" }),
        // 2.4.1: a bar's drawer under its line, a section open in its heading, the
        // key, and the bass beside Loop.
        "progressions-drawer": progScene({}, { section: 0, bar: 2, slot: 0 }, () => { prog.barOpen = true; }),
        // 2.6.0: a voicing on the neck and the next chord's outlined; one picked by hand; on the keys.
        "progressions-voicing": progScene({ neck: "shapes" }, { section: 0, bar: 2, slot: 0 }, () => { prog.barOpen = true; renderProgressions(); renderConsNeck(); }),
        "progressions-voicing-pinned": progScene({ neck: "shapes" }, { section: 0, bar: 1, slot: 0 }, () => { prog.barOpen = true; renderProgressions(); stepProgVoicing(3); }),
        "progressions-voicing-keys": progScene({ neck: "shapes" }, { section: 0, bar: 3, slot: 0 }, () => { prog.barOpen = true; renderProgressions(); renderConsNeck(); }, { instrument: "keyboard" }),
        // 2.7.0: a voicing of the song's own that Maestro wouldn't choose, on the keys and on a neck that can't play it as one shape.
        "progressions-voicing-own": progScene({ neck: "shapes" }, { section: 0, bar: 1, slot: 0 }, () => { prog.barOpen = true; setProgVoicing(progPicked(), [45, 52, 60, 64, 67]); }, { instrument: "keyboard" }),
        "progressions-voicing-unplayable": progScene({ neck: "shapes" }, { section: 0, bar: 1, slot: 0 }, () => { prog.barOpen = true; setProgVoicing(progPicked(), [45, 46, 47, 48, 52, 55, 60]); }),
        // 2.7.0: the Staff view: the song on the guitar's staff (a treble clef with an 8 under it), a voicing of the song's own marked, the chord picked and a note selected; on the keys' grand staff; while playing; a bass's and a ukulele's staff.
        "progressions-staff": progScene({ view: "staff" }, { section: 0, bar: 1, slot: 0 }, () => { writeProgStaff({ ...progPicked() }, [45, 55, 60, 64, 67], 64); }),
        "progressions-staff-keys": progScene({ view: "staff", show: "numerals" }, { section: 1, bar: 2, slot: 1 }, undefined, { instrument: "keyboard" }),
        "progressions-staff-bass": progScene({ view: "staff" }, { section: 0, bar: 1, slot: 0 }, undefined, { instrument: "bass" }),
        "progressions-staff-ukulele": progScene({ view: "staff" }, { section: 0, bar: 1, slot: 0 }, undefined, { instrument: "ukulele" }),
        // 2.8.0: the staff with tablature under it, and the song in negative harmony.
        "progressions-tab": progScene({ view: "tab" }, { section: 0, bar: 1, slot: 0 }, () => { prog.settings.sketch.sections[0].bars[3] = ["%"]; rebuildProgTimeline(); renderProgressions(); }),
        "progressions-tab-bass": progScene({ view: "tab" }, { section: 0, bar: 1, slot: 0 }, undefined, { instrument: "bass" }),
        "progressions-tab-ukulele": progScene({ view: "tab" }, { section: 0, bar: 1, slot: 0 }, undefined, { instrument: "ukulele", neckShown: false }),
        "progressions-tab-keys": progScene({ view: "tab" }, { section: 0, bar: 1, slot: 0 }, undefined, { instrument: "keyboard" }),
        "progressions-negative-menu": progScene({}, undefined, () => toggleProgPopover("songs", true)),
        "progressions-negative": progScene({}, undefined, () => negativeProgression()),
        "progressions-staff-playing": progScene({ view: "staff" }, undefined, () => { prog.settings.sketch.sections[0].bars[3] = ["%"]; rebuildProgTimeline(); renderProgressions(); metro.running = true; prog.playing = prog.timeline.find(event => event.section === 0 && event.written === 3); markProgStaff(); }),
        "progressions-section": progScene({}, undefined, () => { prog.sectionOpen = 1; }),
        "progressions-key": progScene({}, undefined, () => toggleProgPopover("key", true)),
        "progressions-bass-menu": progScene({ bass: "walking" }, undefined, () => toggleProgPopover("bass", true)),
        // 2.4.0, chord charts: the songs (in the title's menu since 2.4.1), a repeated bar, and Print's choices.
        "progressions-songs": progScene({ song: "autumnstudy1" }, undefined, () => {
            prog.asked = true;
            receiveCharts([
                { id: "autumnstudy1", text: MaestroHarmony.chartText({ ...MaestroHarmony.cleanChart(STUDY), meter: "4/4" }) },
                { id: "bluesinbflat", text: "Maestro chart 1\nBlues in B♭\tB♭\tmixolydian\t4/4\nHead\t2\tB♭7\tE♭7\tB♭7\t%\tE♭7\t%\tB♭7\tG7\tCm7\tF7\tB♭7 G7\tCm7 F7" },
                { id: "waltzfordawn", text: "Maestro chart 1\nWaltz for Dawn\tD\tmajor\t3/4\nA\t1\tDmaj7\tBm7\tEm7\tA7\nB\t1\tGmaj7\tF♯m7\tEm7\tA7" }
            ]);
            toggleProgPopover("songs", true);
        }),
        "progressions-open": progScene({ song: "autumnstudy1" }, undefined, () => {
            prog.asked = true;
            const flat = String.fromCodePoint(0x266D);
            const chart = (title, root, scale, meter, bars) => `Maestro chart 1\n${title}\t${root}\t${scale}\t${meter}\nA\t1\t${bars}`;
            receiveCharts([
                { id: "autumnstudy1", text: MaestroHarmony.chartText({ ...MaestroHarmony.cleanChart(STUDY), meter: "4/4" }), modified: MaestroSavedLists.stampNow() },
                { id: "bluesinbflat", text: chart(`Blues in B${flat}`, `B${flat}`, "mixolydian", "4/4", `B${flat}7\tE${flat}7\tB${flat}7\t%`), modified: "20261201101500" },
                { id: "waltzfordawn", text: chart("Waltz for Dawn", "D", "major", "3/4", "Dmaj7\tBm7\tEm7\tA7"), modified: "20261128200000" },
                { id: "nighttrain01", text: chart("Night Train", "E", "minor", "4/4", "Em7\tAm7\tB7\tEm7"), modified: "20261115090000" },
                { id: "riverhymn001", text: chart("River Hymn", "F", "major", "3/4", `F\tB${flat}\tC7\tF`), modified: "20261002090000" },
                { id: "morningsong1", text: chart("Morning Song", "G", "major", "4/4", "G\tC\tD\tG"), modified: "20250612090000" }
            ]);
            toggleProgPopover("songs", true);
        }),
        "progressions-repeat": progScene({}, { section: 1, bar: 1, slot: 0 }, () => {
            progSketch().sections[1].bars.splice(1, 1, [MaestroHarmony.REPEAT_BAR]);
            progSketch().sections[1].repeat = 2;
        }),
        // 2.4.0, writing prompts: the brief with one part locked, and a chip's menu open.
        "progressions-prompt": progScene({ side: "prompt", prompt: { level: 3, form: "aaba32", key: { root: "C", scale: "major" }, meter: "4/4", tempo: 92, begin: "1", use: "secondary", use2: "borrowed", avoid: "noFive" }, locked: ["key"] }),
        "progressions-prompt-menu": progScene({ side: "prompt", prompt: { level: 3, form: "aaba32", key: { root: "C", scale: "major" }, meter: "4/4", tempo: 92, begin: "1", use: "secondary", use2: "borrowed", avoid: "noFive" }, locked: ["key"] }, undefined,
            () => document.fonts.ready.then(() => setTimeout(() => openPromptMenu("avoid"), 300))),
        // 2.4.0: Keys, the circle of fifths: the sketch's key, then G major picked to move toward; and the bass under the loop.
        "progressions-keys": progScene({ side: "keys" }, undefined, () => { keysState.toward = null; }),
        // 2.6.0: the Form panel.
        "progressions-form": progScene({}, undefined, () => { toggleProgPopover("form", true); }),
        "progressions-keys-toward": progScene({ side: "keys" }, undefined, () => { keysState.toward = { index: 1, ring: "major" }; }),
        "progressions-bass": progScene({ bass: "walking" }),
        // The chart as printed: render it with msedge --print-to-pdf, which uses the print styles.
        "progressions-printed": progScene({}, undefined, () => {
            progSketch().sections[1].bars.splice(1, 1, [MaestroHarmony.REPEAT_BAR]);
            drawPrintChart();
        }),
        "progressions-print": progScene({}, undefined, () => {
            prog.asked = true;
            receiveCharts([]);
            toggleProgPopover("print", true);
        }),
        "conservatory-chord": consScene({}, () => $("consKeyChords").children[4].dispatchEvent(new MouseEvent("click", { bubbles: true }))),
        "conservatory-intervals": consScene({ root: "D", scale: "dorian", labels: "degrees", degreeStyle: "interval" }),
        "conservatory-every-note": consScene({ show: "all", root: "A", scale: "minorPentatonic" }),
        "conservatory-every-note-degrees": consScene({ show: "all", labels: "degrees", root: "E", scale: "phrygianDominant" }),
        "conservatory-hirajoshi": consScene({ root: "A", scale: "hirajoshi" }),
        "conservatory-sevenths-capo": consScene({ root: "A", scale: "major", sevenths: true, capo: 2 }),
        "conservatory-lefty": consScene({ root: "E", scale: "minorPentatonic", lefty: true, capo: 5 }),
        "conservatory-position": consScene({ root: "A", scale: "minorPentatonic", position: 5 }),
        // 2.4.1: the instrument chip at the right of the tabs, its popover open.
        "conservatory-instrument": consScene({ capo: 2 }, () => toggleConsInstPanel(true)),
        "conservatory-instrument-lefty": consScene({ capo: 2, lefty: true }, () => toggleConsInstPanel(true)),
        "conservatory-instrument-keyboard": consScene({ instrument: "keyboard" }, () => toggleConsInstPanel(true)),
        "progressions-instrument": progScene({}, undefined, () => toggleConsInstPanel(true)),
        // 2.5.0: Counterpoint, species and four parts, written partway, with the checker.
        // 2.6.0: a melody for B flat trumpet, its motif developed and its chords beneath; the part as written.
        "counterpoint-melody": cpScene(() => {
            const notes = ["C5", "D5", "E5", "C5", "D5", "E5", "F5", "D5", "E5", "F5", "G5", "E5", "D5", "B4", "G4", "B4", "C5", "G4", "E4", "C4"].map(text => ({ p: MaestroNotation.parsePitch(text), d: "q", dot: false, tie: false }));
            return MaestroCounterpoint.melodyExercise({ tonic: "C", mode: "major", instrument: "trumpet", notes: [...notes.slice(0, 16), { p: MaestroNotation.parsePitch("C5"), d: "w", dot: false, tie: false }, ...Array.from({ length: 12 }, () => ({ p: null, d: "q", dot: false, tie: false }))], title: "A melody in C major" });
        }, { voice: 0, index: 0 }, () => { cpMelody.chords = "1"; cpMelody.view = "concert"; renderCounterpoint(); }),
        // 2.6.0: bars 2 and 3 selected by the strip above them, their rhythm's tools shown.
        "counterpoint-melody-bars": cpScene(() => {
            const notes = ["C5", "D5", "E5", "C5", "D5", "E5", "F5", "D5", "E5", "F5", "G5", "E5"].map(text => ({ p: MaestroNotation.parsePitch(text), d: "q", dot: false, tie: false }));
            return MaestroCounterpoint.melodyExercise({ tonic: "C", mode: "major", instrument: "trumpet", notes: [...notes, ...Array.from({ length: 4 }, () => ({ p: null, d: "q", dot: false, tie: false }))], title: "A melody in C major" });
        }, { voice: 0, index: 0 }, () => { cpMelody.chords = "off"; cpMelody.view = "concert"; selectCpBar(1); selectCpBar(2, true); }),
        // 2.6.0: sixteenths, thirty-seconds and sixty-fourths, beamed, flagged and dotted.
        "counterpoint-melody-short": cpScene(() => MaestroCounterpoint.melodyExercise({ tonic: "C", mode: "major", instrument: "flute", notes: [["C5", "s"], ["D5", "s"], ["E5", "s"], ["F5", "s"], ["G5", "e."], ["A5", "s"], ["B5", "t"], ["A5", "t"], ["G5", "s"], ["F5", "e"], ["E5", "f"], ["F5", "f"], ["G5", "t"], ["A5", "s"], ["B5", "e"], ["C6", "q"], [null, "s"], ["B5", "s"], ["A5", "e"], ["G5", "h"], ["E5", "s"], [null, "s"], ["D5", "t"], [null, "t"], [null, "s"], ["C5", "f"], [null, "f"], [null, "t"], [null, "s"], [null, "e"], [null, "h"]].map(([text, code]) => ({ p: text ? MaestroNotation.parsePitch(text) : null, d: code[0], dot: code.endsWith("."), tie: false })), title: "Short values" }), { voice: 0, index: 4 }, () => { cpMelody.chords = "off"; cpMelody.view = "concert"; renderCounterpoint(); }),
        "counterpoint-melody-written": cpScene(() => MaestroCounterpoint.melodyExercise({ tonic: "C", mode: "major", instrument: "altosax", notes: ["C5", "E5", "G5", "C6", "B4", "D5", "G5", "B5"].map(text => ({ p: MaestroNotation.parsePitch(text), d: "q", dot: false, tie: false })), title: "For alto sax" }), { voice: 0, index: 0 }, () => { cpMelody.chords = "off"; cpMelody.view = "written"; renderCounterpoint(); }),
        "counterpoint": cpScene(() => {
            const fux = MaestroCounterpoint.speciesExercise({ species: 1, cantus: MaestroCounterpoint.fuxNotes(MaestroCounterpoint.FUX[0]), cantusBelow: true, mode: "dorian", final: "D", title: "First species, Fux's Dorian" });
            return cpWrite(fux, [["A3", "D4", "C4", "D4", "D4", "A3", "C4"]]);
        }, { voice: 0, index: 7 }),
        // 2.7.0: clefs chosen a staff at a time: alto over tenor, the menu open on the upper; a tenor's sharps and an alto's flats.
        "counterpoint-clefs": cpScene(() => {
            const fux = MaestroCounterpoint.speciesExercise({ species: 1, cantus: MaestroCounterpoint.fuxNotes(MaestroCounterpoint.FUX[0]), cantusBelow: true, mode: "dorian", final: "D", title: "First species, Fux's Dorian" });
            return MaestroCounterpoint.withClef(MaestroCounterpoint.withClef(cpWrite(fux, [["A3", "D4", "C4", "D4", "D4", "A3", "C4"]]), 0, "alto"), 1, "tenor");
        }, { voice: 0, index: 7 }, () => openCpClefMenu(0)),
        "counterpoint-clefs-sharps": cpScene(() => MaestroCounterpoint.withClef(MaestroCounterpoint.melodyExercise({ tonic: "E", mode: "major", instrument: "concert", notes: ["E3", "G#3", "B3", "E4", "D#4", "C#4", "B3", "A3"].map(text => ({ p: MaestroNotation.parsePitch(text), d: "q", dot: false, tie: false })), title: "Sharps on a tenor clef" }), 0, "tenor"), { voice: 0, index: 0 }, () => { cpMelody.chords = "off"; cpMelody.view = "concert"; renderCounterpoint(); }),
        "counterpoint-clefs-flats": cpScene(() => MaestroCounterpoint.withClef(MaestroCounterpoint.melodyExercise({ tonic: "Eb", mode: "major", instrument: "concert", notes: ["Eb4", "G4", "Bb4", "Eb4", "F4", "Ab4", "G4", "Eb4"].map(text => ({ p: MaestroNotation.parsePitch(text), d: "q", dot: false, tie: false })), title: "Flats on an alto clef" }), 0, "alto"), { voice: 0, index: 0 }, () => { cpMelody.chords = "off"; cpMelody.view = "concert"; renderCounterpoint(); }),
        // A note to write high above the staff: its ledger lines past the
        // drawing's top, into the room above (2.7.1).
        "counterpoint-ghost-high": cpScene(() => {
            const fux = MaestroCounterpoint.speciesExercise({ species: 1, cantus: MaestroCounterpoint.fuxNotes(MaestroCounterpoint.FUX[0]), cantusBelow: true, mode: "dorian", final: "D", title: "First species, Fux's Dorian" });
            return cpWrite(fux, [["A3", "D4", "C4", "D4", "D4", "A3", "C4"]]);
        }, { voice: 0, index: 7 }, () => setTimeout(() => {
            // Once the page has settled: the pointer between the holder's top
            // and the drawing's, where only this release shows the note.
            const column = cp.drawn.columns.find(each => each.system === 0 && each.time > 0);
            const box = $("cpStaff").querySelector("svg").getBoundingClientRect();
            const top = $("cpStaff").getBoundingClientRect().top;
            cpGhost.at = { clientX: box.left + (column.x + 0.75 * cp.drawn.space) * box.width / cp.drawn.width, clientY: (top + box.top) / 2 };
            drawCpGhost();
        }, 1200)),
        // 2.8.0: the checker's rules, some off.
        "counterpoint-rules": cpScene(() => {
            const fux = MaestroCounterpoint.speciesExercise({ species: 1, cantus: MaestroCounterpoint.fuxNotes(MaestroCounterpoint.FUX[0]), cantusBelow: true, mode: "dorian", final: "D", title: "First species, Fux's Dorian" });
            return cpWrite(fux, [["A3", "D4", "C4", "D4", "D4", "A3", "C4"]]);
        }, { voice: 0, index: 7 }, () => { cp.rulesOff = ["repeat", "leap", "sixth", "augmented"]; renderCpProblems(); drawCpStaff(); toggleConsPopover("cpRules", true); }),
        // 2.11.0: each rule its own switch, in the Renaissance style; one found from a problem's chip.
        "counterpoint-rules-third": cpScene(() => {
            const third = MaestroCounterpoint.speciesExercise({ species: 3, cantus: MaestroCounterpoint.fuxNotes(MaestroCounterpoint.FUX[0]), cantusBelow: true, mode: "dorian", final: "D", title: "Third species, Fux's Dorian", style: "renaissance" });
            return cpWrite(third, [["D4", "E4", "C4", "D4", "F4", "G4", "A4", "B4", "C5", "D5", "B4", "G4"]]);
        }, { voice: 0, index: 12 }, () => { cp.rulesOff = ["recover", "run"]; renderCpProblems(); drawCpStaff(); showCpRule("weakBeat"); }),
        // Four parts in Bach's style: the rules for four parts, the chip naming the style.
        "counterpoint-rules-fourpart": cpScene(() => MaestroCounterpoint.withStyle(cpWrite(MaestroCounterpoint.fourPartExercise({ form: "numerals", tonic: "C", mode: "major", progression: ["I", "IV", "V", "I"], title: "From numerals in C major" }),
            [["C5", "C5", "B4", "C5"], ["E4", "F4", "D4", "E4"], ["G3", "A3", "G3", "G3"], ["C3", "F3", "G2", "C3"]]), "bach"), { voice: 0, index: 2 }, () => { cp.rulesOff = ["overlap"]; renderCpProblems(); drawCpStaff(); toggleConsPopover("cpRules", true); }),
        // The neck hidden on this tab.
        "counterpoint-noneck": cpScene(() => {
            const fux = MaestroCounterpoint.speciesExercise({ species: 1, cantus: MaestroCounterpoint.fuxNotes(MaestroCounterpoint.FUX[0]), cantusBelow: true, mode: "dorian", final: "D", title: "First species, Fux's Dorian" });
            return cpWrite(fux, [["A3", "D4", "C4", "D4", "D4", "A3", "C4"]]);
        }, { voice: 0, index: 7 }, () => {
            cons.settings.neckShown = false;
            renderConservatory();
        }),
        "counterpoint-fourth": cpScene(() => cpWrite(MaestroCounterpoint.speciesExercise({ species: 4, cantus: MaestroCounterpoint.fuxNotes(MaestroCounterpoint.FUX[4]), cantusBelow: true, mode: "aeolian", final: "A", title: "Fourth species, Fux's Aeolian" }),
            [[null, "E4", "E4", "A4", "A4", "G4", "G4", "F4", "F4", "E4"]]), { voice: 0, index: 9 }),
        "counterpoint-fifth": cpScene(() => {
            let five = MaestroCounterpoint.speciesExercise({ species: 5, cantus: MaestroCounterpoint.fuxNotes(MaestroCounterpoint.FUX[5]), cantusBelow: false, mode: "ionian", final: "C", title: "Fifth species, Fux's Ionian" });
            five = MaestroCounterpoint.setBarRhythm(five, 1, MaestroCounterpoint.FIFTH_BARS[6]);
            return cpWrite(five, [[], [null, "C3", "E3", "G3", "F3", "E3", "D3", "C3"]]);
        }, { voice: 1, index: 5 }),
        "counterpoint-figured": cpScene(() => {
            const figured = MaestroCounterpoint.fourPartExercise({ form: "figured", tonic: "A", mode: "minor", progression: ["i", "iv6", "V7", "i", "VI", "iio6", "V", "i"], random: () => 0.4, title: "Figured bass in A minor" });
            return cpWrite(figured, [["E5", "D5"], ["C5", "A4"], ["A3", "A3"]]);
        }, { voice: 0, index: 2 }),
        "counterpoint-soprano": cpScene(() => MaestroCounterpoint.fourPartExercise({ form: "soprano", tonic: "G", mode: "major", progression: ["I", "IV", "ii6", "V7", "I", "vi", "ii65", "V", "I"], random: () => 0.6, title: "Harmonizing a soprano in G major" }), { voice: 1, index: 0 }),
        "counterpoint-numerals": cpScene(() => cpWrite(MaestroCounterpoint.fourPartExercise({ form: "numerals", tonic: "C", mode: "major", progression: ["I", "IV", "V", "I"], title: "From numerals in C major" }),
            [["C5", "C5", "B4", "G4"], ["E4", "F4", "D4", "E4"], ["G3", "C4", "B3", "C4"], ["C3", "F3", "G3", "C3"]]), { voice: 0, index: 2 }),
        // 2.16.0: every key. Model answers in the far keys (seven sharps, with a
        // double-sharp leading tone in minor; seven flats), and New Exercise's keys.
        "counterpoint-key-sharps": cpScene(() => MaestroCounterpoint.modelAnswer(MaestroCounterpoint.fourPartExercise({ form: "numerals", tonic: "C#", mode: "major", progression: ["I", "vi", "ii6", "V/V", "V", "I"], random: nctSeeded(5), title: `From numerals in C${String.fromCodePoint(0x266F)} major` }), { random: nctSeeded(6) })),
        "counterpoint-key-minor": cpScene(() => MaestroCounterpoint.modelAnswer(MaestroCounterpoint.fourPartExercise({ form: "numerals", tonic: "A#", mode: "minor", progression: ["i", "iio6", "V7", "VI", "iv", "V", "i"], random: nctSeeded(7), title: `From numerals in A${String.fromCodePoint(0x266F)} minor` }), { random: nctSeeded(8) })),
        "counterpoint-key-flats": cpScene(() => MaestroCounterpoint.modelAnswer(MaestroCounterpoint.fourPartExercise({ form: "numerals", tonic: "Cb", mode: "major", progression: ["I", "IV", "V7/V", "V", "I"], random: nctSeeded(9), title: `From numerals in C${String.fromCodePoint(0x266D)} major` }), { random: nctSeeded(10) })),
        "counterpoint-new-keys": cpScene(() => null, null, () => { cpNew.kind = "fourpart"; cpNew.form = "numerals"; cpNew.key = `minor:D${String.fromCodePoint(0x266F)}`; renderCpNewPanel(); toggleConsPopover("cpNew", true); }),
        "counterpoint-new-made": cpScene(() => null, null, () => { Object.assign(cpNew, { kind: "species", cantus: "made-minor", madeKey: `A${String.fromCodePoint(0x266F)}` }); renderCpNewPanel(); toggleConsPopover("cpNew", true); }),
        // 2.16.0: harmonic rhythm. A model answer with whole, half and quarter-note
        // chords; a figured bass in quarters, partly written; New Exercise at its
        // tallest for four parts.
        "counterpoint-rhythm-mixed": cpScene(() => MaestroCounterpoint.modelAnswer(MaestroCounterpoint.fourPartExercise({ form: "numerals", tonic: "D", mode: "major", progression: ["I", "V65", "I", "IV", "V42", "I6", "V", "I"], rhythm: ["w", "h", "q", "q", "q", "q", "h", "w"], random: nctSeeded(11), title: "From numerals in D major" }), { random: nctSeeded(12), embellish: true })),
        "counterpoint-rhythm-quarter": cpScene(() => cpWrite(MaestroCounterpoint.fourPartExercise({ form: "figured", tonic: "A", mode: "minor", progression: ["i", "iv6", "V7", "i", "VI", "iio6", "V", "i"], rhythm: ["q", "q", "q", "q", "h", "q", "q", "w"], random: () => 0.4, title: "Figured bass in A minor" }),
            [["E5", "D5", "D5"], ["C5", "A4", "G#4"], ["E4", "F4", "E4"]]), { voice: 0, index: 3 }),
        "counterpoint-new-harmonic": cpScene(() => null, null, () => { Object.assign(cpNew, { kind: "fourpart", form: "soprano", embellished: true, harmonic: "mixed" }); renderCpNewPanel(); toggleConsPopover("cpNew", true); }),
        // 2.16.0: phrases and periods, each phrase's cadence in a row under the last;
        // New Exercise with one phrase's cadence to choose, and with a period.
        "counterpoint-period": cpScene(() => MaestroCounterpoint.fourPartExercise({ form: "figured", tonic: "G", mode: "major", phrases: "parallel", harmonic: "half", random: nctSeeded(21), title: "Figured bass in G major" }), { voice: 0, index: 0 }),
        "counterpoint-period-answer": cpScene(() => MaestroCounterpoint.modelAnswer(MaestroCounterpoint.fourPartExercise({ form: "numerals", tonic: "E" + String.fromCodePoint(0x266D), mode: "major", phrases: "contrasting", harmonic: "quarter", random: nctSeeded(23), title: "From numerals in E" + String.fromCodePoint(0x266D) + " major" }), { random: nctSeeded(24) })),
        "counterpoint-phrase-soprano": cpScene(() => MaestroCounterpoint.modelAnswer(MaestroCounterpoint.fourPartExercise({ form: "soprano", tonic: "D", mode: "minor", phrases: "phrase", cadence: "HC", harmonic: "mixed", random: nctSeeded(25), title: "Harmonizing a soprano in D minor" }), { random: nctSeeded(26) })),
        // 2.17.0: other meters: a parallel period in 3/4 answered with goals, a contrasting period in 2/4 in quarter notes, and the choice in New Exercise.
        "counterpoint-meter-three": cpScene(() => MaestroCounterpoint.modelAnswer(MaestroCounterpoint.fourPartExercise({ form: "numerals", tonic: "F", mode: "major", meter: "3/4", phrases: "parallel", harmonic: "mixed", goals: ["passing", "suspension"], random: nctSeeded(91), title: "From numerals in F major" }))),
        "counterpoint-meter-two": cpScene(() => MaestroCounterpoint.modelAnswer(MaestroCounterpoint.fourPartExercise({ form: "figured", tonic: "A", mode: "minor", meter: "2/4", phrases: "contrasting", harmonic: "quarter", random: nctSeeded(93), title: "Figured bass in A minor" }), { random: nctSeeded(94), embellish: true })),
        "counterpoint-new-meter": cpScene(() => null, null, () => { Object.assign(cpNew, { kind: "fourpart", form: "numerals", embellished: false, harmonic: "half", meter: "3/4", phrases: "parallel", cadence: "any", key: "major:any", chords: "key", modulation: "none", goals: "none" }); renderCpNewPanel(); toggleConsPopover("cpNew", true); }),
        // 2.17.0: a melody in 3/4 with its chords, a bar of it selected with 3/4's rhythms, and the meter in New Exercise.
        "counterpoint-melody-three": cpScene(() => MaestroCounterpoint.melodyExercise({ tonic: "G", mode: "major", instrument: "flute", meter: "3/4", notes: [["D5", "h"], ["B4", "q"], ["G4", "h."], ["A4", "q"], ["B4", "q"], ["C5", "q"], ["D5", "h"], ["E5", "e"], ["D5", "e"], ["C5", "q."], ["B4", "e"], ["A4", "q"], ["B4", "h"], ["A4", "q"], ["G4", "h."]].map(([text, code]) => ({ p: MaestroNotation.parsePitch(text), d: code[0], dot: code.endsWith("."), tie: false })), title: "A melody in G major" }), { voice: 0, index: 0 }, () => { cpMelody.chords = "1"; cpMelody.view = "concert"; renderCounterpoint(); }),
        "counterpoint-melody-three-bars": cpScene(() => MaestroCounterpoint.melodyExercise({ tonic: "G", mode: "major", instrument: "flute", meter: "3/4", notes: [["D5", "h"], ["B4", "q"], ["G4", "h."], ["A4", "q"], ["B4", "q"], ["C5", "q"], [null, "q"], [null, "q"], [null, "q"]].map(([text, code]) => ({ p: text ? MaestroNotation.parsePitch(text) : null, d: code[0], dot: code.endsWith("."), tie: false })), title: "A melody in G major" }), { voice: 0, index: 0 }, () => { cpMelody.chords = "off"; cpMelody.view = "concert"; selectCpBar(1); }),
        "counterpoint-new-melody-meter": cpScene(() => null, null, () => { Object.assign(cpNew, { kind: "melody", mode: "major", final: "G", instrument: "flute", bars: 8, meter: "3/4" }); renderCpNewPanel(); toggleConsPopover("cpNew", true); }),
        // 2.16.0: secondary dominants, answered in numerals; a figured bass with them; a soprano harmonized with them.
        "counterpoint-secondary": cpScene(() => MaestroCounterpoint.modelAnswer(MaestroCounterpoint.fourPartExercise({ form: "numerals", tonic: "F", mode: "major", phrases: "parallel", harmonic: "half", chords: ["secondary"], random: nctSeeded(31), title: "From numerals in F major" }), { random: nctSeeded(32) })),
        "counterpoint-secondary-figured": cpScene(() => MaestroCounterpoint.fourPartExercise({ form: "figured", tonic: "E", mode: "minor", phrases: "phrase", cadence: "PAC", harmonic: "mixed", chords: ["secondary"], random: nctSeeded(33), title: "Figured bass in E minor" }), { voice: 0, index: 0 }),
        "counterpoint-secondary-soprano": cpScene(() => MaestroCounterpoint.modelAnswer(MaestroCounterpoint.fourPartExercise({ form: "soprano", tonic: "B" + String.fromCodePoint(0x266D), mode: "major", phrases: "phrase", cadence: "HC", harmonic: "quarter", chords: ["secondary"], random: nctSeeded(35), title: "Harmonizing a soprano in B" + String.fromCodePoint(0x266D) + " major" }), { random: nctSeeded(36) })),
        "counterpoint-mixture": cpScene(() => MaestroCounterpoint.modelAnswer(MaestroCounterpoint.fourPartExercise({ form: "numerals", tonic: "D", mode: "major", phrases: "parallel", harmonic: "half", chords: ["mixture"], random: nctSeeded(41), title: "From numerals in D major" }), { random: nctSeeded(42) })),
        "counterpoint-picardy": cpScene(() => MaestroCounterpoint.modelAnswer(MaestroCounterpoint.fourPartExercise({ form: "figured", tonic: "G", mode: "minor", phrases: "phrase", cadence: "PAC", harmonic: "mixed", chords: ["picardy", "leading"], random: nctSeeded(43), title: "Figured bass in G minor" }), { random: nctSeeded(44) })),
        "counterpoint-neapolitan": cpScene(() => MaestroCounterpoint.modelAnswer(MaestroCounterpoint.fourPartExercise({ form: "numerals", tonic: "C", mode: "minor", phrases: "phrase", cadence: "PAC", harmonic: "half", chords: ["neapolitan"], random: nctSeeded(45), title: "From numerals in C minor" }), { random: nctSeeded(46) })),
        "counterpoint-augmented": cpScene(() => MaestroCounterpoint.modelAnswer(MaestroCounterpoint.fourPartExercise({ form: "figured", tonic: "F", mode: "major", phrases: "parallel", harmonic: "mixed", chords: ["augmented"], random: nctSeeded(47), title: "Figured bass in F major" }), { random: nctSeeded(48) })),
        "counterpoint-mediant": cpScene(() => MaestroCounterpoint.modelAnswer(MaestroCounterpoint.fourPartExercise({ form: "numerals", tonic: "E" + String.fromCodePoint(0x266D), mode: "major", phrases: "contrasting", harmonic: "half", chords: ["mediant", "commonTone"], random: nctSeeded(51), title: "From numerals in E" + String.fromCodePoint(0x266D) + " major" }), { random: nctSeeded(52) })),
        "counterpoint-altered": cpScene(() => MaestroCounterpoint.modelAnswer(MaestroCounterpoint.fourPartExercise({ form: "soprano", tonic: "A", mode: "major", phrases: "phrase", cadence: "PAC", harmonic: "quarter", chords: ["altered"], random: nctSeeded(53), title: "Harmonizing a soprano in A major" }), { random: nctSeeded(54) })),
        "counterpoint-new-chords-major": cpScene(() => null, null, () => { Object.assign(cpNew, { kind: "fourpart", form: "figured", embellished: false, harmonic: "half", phrases: "phrase", cadence: "any", key: "major:any", chords: "chosen", families: ["mediant", "altered"] }); renderCpNewPanel(); toggleConsPopover("cpNew", true); }),
        // 2.16.0: goals, one met and one not, over the checker; New Exercise asking for them.
        "counterpoint-goals": cpScene(() => {
            const made = MaestroCounterpoint.fourPartExercise({ form: "figured", tonic: "D", mode: "major", phrases: "parallel", goals: ["passing", "suspension"], random: nctSeeded(61), title: "Figured bass in D major" });
            const plain = MaestroCounterpoint.modelAnswer({ ...made, goals: null }, { random: nctSeeded(62) });
            return MaestroCounterpoint.meetGoals({ ...plain, goals: made.goals }, made.goals.slice(0, 1), nctSeeded(63));
        }),
        // An answer with the later kinds: two appoggiaturas, a retardation, a double suspension.
        "counterpoint-goals-later": cpScene(() => MaestroCounterpoint.modelAnswer(MaestroCounterpoint.fourPartExercise({ form: "soprano", tonic: "B" + String.fromCodePoint(0x266D), mode: "major", phrases: "parallel", goals: ["appoggiatura", "retardation", "twosuspension"], random: nctSeeded(66), title: "Harmonizing a soprano in B" + String.fromCodePoint(0x266D) + " major" }))),
        "counterpoint-goals-groups": cpScene(() => MaestroCounterpoint.modelAnswer(MaestroCounterpoint.fourPartExercise({ form: "numerals", tonic: "D", mode: "major", phrases: "parallel", goals: ["passing", "neighborgroup", "pedal"], random: nctSeeded(61), title: "From numerals in D major" }))),
        "counterpoint-goals-basspedal": cpScene(() => MaestroCounterpoint.modelAnswer(MaestroCounterpoint.fourPartExercise({ form: "soprano", tonic: "B♭", mode: "major", phrases: "parallel", goals: ["passing", "basspedal"], random: nctSeeded(64), title: "Harmonizing a soprano in B♭ major" }))),
        "counterpoint-new-goals": cpScene(() => null, null, () => { Object.assign(cpNew, { kind: "fourpart", form: "figured", embellished: false, harmonic: "half", phrases: "parallel", cadence: "any", key: "major:any", chords: "chosen", families: ["secondary"], goals: "chosen", goalKinds: ["accented", "sus43", "twosuspension"] }); renderCpNewPanel(); toggleConsPopover("cpNew", true); }),
        // 2.16.0: a modulation. Its numerals asked for, the new key's in a second
        // row from the pivot; a figured bass's answer, the pivot read in both keys;
        // and New Exercise with Closely related chosen.
        "counterpoint-modulation": cpScene(() => MaestroCounterpoint.fourPartExercise({ form: "numerals", tonic: "D", mode: "major", phrases: "parallel", modulation: "close", random: nctSeeded(71), title: "From numerals in D major" })),
        "counterpoint-modulation-answer": cpScene(() => MaestroCounterpoint.modelAnswer(MaestroCounterpoint.fourPartExercise({ form: "figured", tonic: "G", mode: "minor", phrases: "contrasting", harmonic: "mixed", modulation: "close", random: nctSeeded(72), title: "Figured bass in G minor" }), { random: nctSeeded(73) })),
        "counterpoint-new-modulation": cpScene(() => null, null, () => { Object.assign(cpNew, { kind: "fourpart", form: "figured", embellished: false, harmonic: "half", phrases: "phrase", cadence: "any", modulation: "chosen", modulationKinds: ["close", "common"], key: "major:any", chords: "key", goals: "none" }); renderCpNewPanel(); toggleConsPopover("cpNew", true); }),
        // A borrowed pivot read in both keys, and a common tone (2.16.0).
        "counterpoint-modulation-borrowed": cpScene(() => MaestroCounterpoint.modelAnswer(MaestroCounterpoint.fourPartExercise({ form: "numerals", tonic: "C", mode: "major", phrases: "phrase", harmonic: "mixed", modulation: "altered", random: nctSeeded(74), title: "From numerals in C major" }), { random: nctSeeded(75) })),
        "counterpoint-modulation-common": cpScene(() => MaestroCounterpoint.fourPartExercise({ form: "soprano", tonic: "E" + String.fromCodePoint(0x266D), mode: "major", phrases: "parallel", modulation: "common", random: nctSeeded(76), title: "Harmonize the soprano in E" + String.fromCodePoint(0x266D) + " major" })),
        "counterpoint-modulation-enharmonic": cpScene(() => MaestroCounterpoint.modelAnswer(MaestroCounterpoint.fourPartExercise({ form: "numerals", tonic: "C", mode: "major", phrases: "phrase", harmonic: "mixed", modulation: "enharmonic", random: nctSeeded(77), title: "From numerals in C major" }), { random: nctSeeded(78) })),
        "counterpoint-new-chords": cpScene(() => null, null, () => { Object.assign(cpNew, { kind: "fourpart", form: "numerals", embellished: false, harmonic: "half", phrases: "phrase", cadence: "any", key: "minor:any", chords: "chosen", families: ["leading", "picardy"] }); renderCpNewPanel(); toggleConsPopover("cpNew", true); }),
        "counterpoint-new-phrases": cpScene(() => null, null, () => { Object.assign(cpNew, { kind: "fourpart", form: "figured", embellished: false, harmonic: "half", phrases: "phrase", cadence: "HC", chords: "chosen", families: ["secondary", "mixture"] }); renderCpNewPanel(); toggleConsPopover("cpNew", true); }),
        "counterpoint-new-period": cpScene(() => null, null, () => { Object.assign(cpNew, { kind: "fourpart", form: "soprano", embellished: true, harmonic: "mixed", phrases: "parallel", cadence: "any" }); renderCpNewPanel(); toggleConsPopover("cpNew", true); }),
        // 2.11.0: non-chord tones labeled by their notes; a voice's Length; the
        // checker's problems with them; a given line with them; New Exercise and Rules.
        "counterpoint-nct": cpScene(nctAnswer, { voice: 0, index: 2 }),
        "counterpoint-nct-length": cpScene(nctAnswer, { voice: 1, index: 3 }),
        "counterpoint-nct-problems": cpScene(() => {
            let made = cpWrite(MaestroCounterpoint.fourPartExercise({ form: "numerals", tonic: "C", mode: "major", progression: ["I", "IV", "V", "I"], title: "From numerals in C major" }),
                [["C5", "C5", "C5", "G4"], ["E4", "F4", "D4", "E4"], ["G3", "A3", "D4", "C4"], ["C3", "F3", "G3", "C3"]]);
            made = MaestroCounterpoint.toggleTie(made, 1, 0);
            made = MaestroCounterpoint.setChordRhythm(made, 1, 0, ["q", "q"]);
            return MaestroCounterpoint.setNote(made, 1, 1, MaestroNotation.parsePitch("A4"));
        }, { voice: 1, index: 1 }),
        "counterpoint-nct-given": cpScene(() => MaestroCounterpoint.fourPartExercise({ form: "figured", tonic: "F", mode: "major", progression: ["I", "vi", "ii6", "V7", "I", "IV", "V", "I"], random: nctSeeded(5), embellished: true, title: "Figured bass in F major" }), { voice: 0, index: 0 }),
        "counterpoint-nct-new": cpScene(nctAnswer, null, () => { cpNew.kind = "fourpart"; cpNew.form = "figured"; cpNew.embellished = true; renderCpNewPanel(); toggleConsPopover("cpNew", true); }),
        "counterpoint-nct-rules": cpScene(nctAnswer, null, () => toggleConsPopover("cpRules", true)),
        // A note held through two chords, drawn as one whole note; its second half selected.
        "counterpoint-nct-held": cpScene(() => {
            let made = cpWrite(MaestroCounterpoint.fourPartExercise({ form: "numerals", tonic: "C", mode: "major", progression: ["I", "IV", "V", "I"], title: "From numerals in C major" }),
                [["C5", "C5", "G4", "G4"], ["E4", "F4", "D4", "E4"], ["G3", "A3", "B3", "C4"], ["C3", "F3", "G3", "C3"]]);
            made = MaestroCounterpoint.setNoteLength(made, 0, "w", 0);
            return MaestroCounterpoint.setNoteLength(made, 2, "h.", 0);
        }, { voice: 0, index: 1 }),
        "counterpoint-new": cpScene(() => null, null, () => toggleConsPopover("cpNew", true)),
        // A cantus firmus of one's own, written partway, with the checker's
        // suggestions; and New exercise choosing one, with a saved cantus listed.
        "counterpoint-cantus": cpScene(() => cpWrite(MaestroCounterpoint.cantusExercise({ mode: "dorian", final: "D", clef: "treble", length: 11, title: "A cantus in D dorian" }),
            [["D4", "F4", "E4", "A4", null]]), { voice: 0, index: 4 }),
        "counterpoint-new-cantus": cpScene(() => null, null, () => {
            const own = cpWrite(MaestroCounterpoint.cantusExercise({ mode: "phrygian", final: "E", clef: "bass", length: 9, title: "Phrygian, for the bass" }), [["E3", "G3", "F3", "A3", "C4", "B3", "G3", "F3", "E3"]]);
            receiveExercises([{ id: "phrygianbass1", text: MaestroCounterpoint.exerciseText(own) }]);
            Object.assign(cpNew, { kind: "cantus", mode: "mixolydian", final: "G", clef: "bass", length: 12 });
            renderCpNewPanel();
            toggleConsPopover("cpNew", true);
        }),
        // 2.6.0: the Rhythm tab: a groove, a polymeter row, the trainer and Spread evenly; drums behind Progressions.
        "rhythm": rhScene(() => MaestroRhythm.GROOVES.find(each => each.id === "funk").rhythm),
        "rhythm-poly": rhScene(() => MaestroRhythm.cleanRhythm({ title: "Three over four", meter: "4/4", steps: 2, bars: 2, swing: 62, rows: [
            { sound: "clave", on: true, hits: [2, 0, 0, 1, 0, 0] },
            { sound: "hatClosed", on: true, hits: [2, 1, 1, 1, 2, 1, 1, 1, 2, 1, 1, 1, 2, 1, 1, 1] },
            { sound: "snare", on: false, hits: [0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0] },
            { sound: "kick", on: true, hits: [1, 0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 0, 1, 0, 0, 0] }
        ] }), () => {
            rh.settings.trainer = { ...rh.settings.trainer, kind: "polymeter", a: 3, b: 4 };
            rhTrainer.last = [MaestroRhythm.tapSummary([0.012, -0.02, 0.008, 0.015]), MaestroRhythm.tapSummary([0.09, 0.11, 0.07], 0)];
            renderRhTrainer();
        }),
        "rhythm-seven": rhScene(() => MaestroRhythm.GROOVES.find(each => each.id === "seven").rhythm, () => openRhythmEven(0)),
        "rhythm-triplets": rhScene(() => MaestroRhythm.GROOVES.find(each => each.id === "shuffle").rhythm, () => toggleConsPopover("rhMenu", true)),
        "progressions-drums": progScene({}, undefined, () => {
            receiveRhythms([]);
            prog.settings.drums = "groove:rock";
            renderProgressions();
            toggleProgPopover("bass", true);
        }),
        "counterpoint-menu": cpScene(() => null, null, () => {
            receiveExercises([{ id: "fuxdorian01", text: MaestroCounterpoint.exerciseText(cp.exercise) }]);
            toggleConsPopover("cpMenu", true);
        }),
        // 2.16.0: the Open list, the newest first with dates and a filter past five;
        // then filtered, and Progressions' songs the same way.
        "counterpoint-open": cpScene(() => null, null, () => {
            receiveExercises(cpOpenList());
            toggleConsPopover("cpMenu", true);
        }),
        "counterpoint-open-filtered": cpScene(() => null, null, () => {
            receiveExercises(cpOpenList());
            toggleConsPopover("cpMenu", true);
            requestAnimationFrame(() => requestAnimationFrame(() => {
                $("cpExercisesFilter").value = "minor";
                $("cpExercisesFilter").dispatchEvent(new Event("input"));
            }));
        }),
        "conservatory-finder": consScene({ tab: "finder" }, () => { finder.picked = [[1, 3, 48], [2, 2, 52], [3, 0, 55], [4, 0, 59], [5, 0, 64]].map(([string, fret, midi]) => ({ string, fret, midi })); renderFinder(); renderConsNeck(); }),
        // 2.3.0: the Chords tab, with a library of saved chords.
        "conservatory-chords": chordScene({}, [null, 3, 2, 0, 1, 0], 1),
        "conservatory-chords-altered": chordScene({}, [3, null, 3, 4, 4, 4], 2, () => { chords.editing = 4; chords.typed = "G7(\u266F5,\u266D9)"; }),
        "conservatory-chords-signs": chordScene({ chordStyle: "signs" }, [null, 5, 3, 5, 5, null], 3),
        "conservatory-chords-typed": chordScene({}, [null, 3, 2, 2, 3, 3], 1, () => { chords.typed = "C6/9"; }),
        "conservatory-chords-high": chordScene({ lefty: true }, [null, 7, 6, 7, 8, null], 5),
        "conservatory-chords-empty": chordScene({}, [null, null, null, null, null, null], 1, null, []),
        "conservatory-chords-keyboard": chordScene({ instrument: "keyboard" }, [], 1, () => { chords.keys = [48, 52, 55, 59, 62, 66]; }),
        "conservatory-chords-bass": chordScene({ instrument: "bass" }, [null, 3, 2, 0], 1),
        // 2.8.0: the Theory tab: Berg's row and its matrix, a set, negative harmony in C.
        "conservatory-theory": consScene({ tab: "theory" }, () => { Object.assign(theory.settings, { row: "G B♭ D F♯ A C E G♯ B C♯ E♭ F", set: [0, 4, 7, 10], show: "names", root: "C", scale: "major", sevenths: false }); theory.form = { kind: "P", number: 0 }; renderTheory(); renderConsNeck(); }),
        "conservatory-theory-numbers": consScene({ tab: "theory", neckShown: false }, () => { Object.assign(theory.settings, { row: "0 t 3 e 1 2 4 5 6 7 8 9", set: [0, 1, 4, 6], show: "numbers", root: "G", scale: "minor", sevenths: true }); theory.form = { kind: "RI", number: 3 }; theory.move = { n: 5, inverted: true }; renderTheory(); renderConsNeck(); }),
        "conservatory-theory-empty": consScene({ tab: "theory" }, () => { Object.assign(theory.settings, { row: "C D E C G", set: [] }); renderTheory(); renderConsNeck(); }),
        "conservatory-theory-keyboard": consScene({ tab: "theory", instrument: "keyboard" }, () => { Object.assign(theory.settings, { row: "G B♭ D F♯ A C E G♯ B C♯ E♭ F", set: [0, 2, 4, 5, 7, 9, 11], show: "names" }); renderTheory(); renderConsNeck(); }),
        "conservatory-finder-empty": consScene({ tab: "finder" }, () => { finder.picked = []; renderFinder(); renderConsNeck(); }),
        "conservatory-quiz": consScene({ tab: "quiz", quizKind: "note", position: 5 }, () => { resetQuizScore(); Object.assign(quiz, { right: 6, asked: 8, streak: 3 }); quiz.question = { string: 3, fret: 7, midi: 62 }; renderQuiz(); renderConsNeck(); }),
        "conservatory-quiz-wrong": consScene({ tab: "quiz", quizKind: "note" }, () => { resetQuizScore(); quiz.question = { string: 1, fret: 4, midi: 49 }; quiz.answered = 0; Object.assign(quiz, { right: 2, asked: 3 }); renderQuiz(); renderConsNeck(); }),
        // 2.4.0: chords by ear, answered; a progression with two chords named, and one answered wrong.
        "conservatory-quiz-chords": consScene({ tab: "quiz", quizKind: "quality", quizChords: "sevenths", quizDirection: "together" }, () => { resetQuizScore(); quiz.question = { id: "m7b5", root: "B", name: "Bm7♭5", midis: [59, 62, 65, 69] }; quiz.answered = "m7b5"; Object.assign(quiz, { right: 5, asked: 6, streak: 2 }); renderQuiz(); renderConsNeck(); }),
        "conservatory-quiz-progression": consScene({ tab: "quiz", quizKind: "progression", quizChords: "triads" }, () => { resetQuizScore(); quiz.question = MaestroMusic.quizProgression("triads", -1, () => 0.1); quiz.picks = [quiz.question.degrees[1], quiz.question.degrees[2]]; renderQuiz(); renderConsNeck(); }),
        "conservatory-quiz-progression-wrong": consScene({ tab: "quiz", quizKind: "progression", quizChords: "sevenths" }, () => { resetQuizScore(); quiz.question = MaestroMusic.quizProgression("sevenths", -1, () => 0.3); quiz.picks = [quiz.question.degrees[1], quiz.question.degrees[2], (quiz.question.degrees[3] + 2) % 7]; quiz.answered = [...quiz.picks]; Object.assign(quiz, { right: 3, asked: 5 }); renderQuiz(); renderConsNeck(); }),
        // 2.7.0: a progression written on a grand staff, partway (the outer voices), and checked (every note, one wrong).
        "conservatory-quiz-dictation": consScene({ tab: "quiz", quizKind: "progression", quizChords: "triads", quizWrite: "outer" }, () => { resetQuizScore(); quiz.question = MaestroMusic.quizProgression("triads", -1, () => 0.1); startQuizDictation(quiz.question); quiz.written[1] = quizAsked(quiz.question.voicings[1]); quiz.written[2] = [quiz.question.voicings[2][0]]; Object.assign(quiz, { chordAt: 2, noteAt: quiz.written[2][0] }); renderQuiz(); renderConsNeck(); }),
        // 2.7.0: on the keys' grand staff, and on a ukulele's staff, voiced from its lowest string.
        "conservatory-quiz-dictation-keys": consScene({ instrument: "keyboard", tab: "quiz", quizKind: "progression", quizChords: "triads", quizWrite: "all" }, () => { resetQuizScore(); quiz.question = MaestroMusic.quizProgression("triads", -1, () => 0.1); startQuizDictation(quiz.question); quiz.written[1] = [...quiz.question.voicings[1]]; Object.assign(quiz, { chordAt: 1, noteAt: quiz.written[1][0] }); renderQuiz(); renderConsNeck(); }),
        "conservatory-quiz-dictation-ukulele": consScene({ instrument: "ukulele", tab: "quiz", quizKind: "progression", quizChords: "triads", quizWrite: "all" }, () => { resetQuizScore(); quiz.question = MaestroMusic.quizProgression("triads", -1, () => 0.1); startQuizDictation(quiz.question); quiz.written[1] = [...quiz.question.voicings[1]]; Object.assign(quiz, { chordAt: 1, noteAt: quiz.written[1][0] }); renderQuiz(); renderConsNeck(); }),
        // Its options open: Of and Write, inside the popover and the module.
        "conservatory-quiz-options": consScene({ tab: "quiz", quizKind: "progression", quizChords: "triads", quizWrite: "bass" }, () => { resetQuizScore(); newQuizQuestion({ play: false }); toggleConsPopover("quiz", true); }),
        "conservatory-quiz-dictation-wrong": consScene({ tab: "quiz", quizKind: "progression", quizChords: "sevenths", quizWrite: "all" }, () => { resetQuizScore(); quiz.question = MaestroMusic.quizProgression("sevenths", -1, () => 0.3); startQuizDictation(quiz.question); quiz.question.voicings.forEach((midis, at) => { if (at) quiz.written[at] = at === 2 ? [...midis.slice(0, -1), midis.at(-1) + 1] : [...midis]; }); quiz.answered = quiz.written.slice(1).map(midis => [...midis]); Object.assign(quiz, { right: 2, asked: 4 }); renderQuiz(); renderConsNeck(); }),
        "conservatory-quiz-interval": consScene({ tab: "quiz", quizKind: "interval", quizDirection: "up" }, () => { resetQuizScore(); quiz.question = { low: 52, high: 59, semis: 7 }; quiz.answered = 7; Object.assign(quiz, { right: 4, asked: 4, streak: 4 }); renderQuiz(); renderConsNeck(); }),
        // 2.6.0: melodies by ear, partway and answered wrong; a rhythm being written and checked; a bar to read, and tapped.
        "conservatory-quiz-melody": consScene({ tab: "quiz", quizKind: "melody", quizMelody: 5 }, () => { resetQuizScore(); quiz.question = MaestroMusic.quizMelody(5, "", () => 0.3); startQuizMelody(quiz.question); quiz.notes = quiz.question.pitches.map((p, at) => (at < 3 ? p : null)); quiz.at = 3; renderQuiz(); renderConsNeck(); }),
        // Checked, its fourth note an octave off.
        "conservatory-quiz-melody-wrong": consScene({ tab: "quiz", quizKind: "melody", quizMelody: 6 }, () => { resetQuizScore(); quiz.question = MaestroMusic.quizMelody(6, "", () => 0.6); startQuizMelody(quiz.question); quiz.notes = quiz.question.pitches.map((p, at) => (at === 3 ? MaestroNotation.pitch(p.step + 7, p.alter) : p)); quiz.answered = quiz.notes.slice(1).map(MaestroNotation.midiOf); Object.assign(quiz, { right: 1, asked: 3 }); renderQuiz(); renderConsNeck(); }),
        "conservatory-quiz-rhythm": consScene({ tab: "quiz", quizKind: "rhythm", quizRhythm: "middle" }, () => { resetQuizScore(); quiz.question = { meter: "4/4", steps: 4, cells: [1, 0, 1, 1, 1, 0, 0, 0, 1, 1, 1, 1, 1, 0, 1, 0] }; quiz.cells = [1, 0, 1, 1, 1, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0]; renderQuiz(); renderConsNeck(); }),
        "conservatory-quiz-rhythm-checked": consScene({ tab: "quiz", quizKind: "rhythm", quizRhythm: "triplets" }, () => { resetQuizScore(); quiz.question = { meter: "3/4", steps: 3, cells: [1, 0, 0, 1, 1, 1, 1, 0, 1] }; quiz.cells = [1, 0, 0, 1, 0, 1, 1, 0, 1]; quiz.answered = [...quiz.cells]; Object.assign(quiz, { right: 2, asked: 4 }); renderQuiz(); renderConsNeck(); }),
        "conservatory-quiz-reading": consScene({ tab: "quiz", quizKind: "reading", quizRhythm: "easy" }, () => { resetQuizScore(); quiz.question = { meter: "4/4", steps: 2, cells: [1, 1, 1, 0, 0, 1, 1, 1] }; renderQuiz(); renderConsNeck(); }),
        // 2.6.0: triplets to read, one a quarter and an eighth under a bracket, one three beamed eighths.
        "conservatory-quiz-reading-triplets": consScene({ tab: "quiz", quizKind: "reading", quizRhythm: "triplets" }, () => { resetQuizScore(); quiz.question = { meter: "2/4", steps: 3, cells: [1, 0, 1, 1, 1, 1] }; renderQuiz(); renderConsNeck(); }),
        "conservatory-quiz-reading-tapped": consScene({ tab: "quiz", quizKind: "reading", quizRhythm: "easy" }, () => { resetQuizScore(); quiz.question = { meter: "4/4", steps: 2, cells: [1, 1, 1, 0, 0, 1, 1, 1] }; quiz.answered = MaestroRhythm.gradeTaps([0, 0.3, 0.6, 1.5, 1.8, 2.1], [0.02, 0.33, 0.58, 1.55, 2.12, 2.4]); Object.assign(quiz, { right: 3, asked: 5 }); renderQuiz(); renderConsNeck(); }),
        "conservatory-drone": consScene({ root: "D", scale: "dorian" }, () => { cons.drone = { midi: 38 }; cons.scalePlay = { voices: [], timer: null }; renderConsHear(); }),
        "conservatory-bass": consScene({ instrument: "bass", tunings: { bass: "five" }, root: "E", scale: "minorPentatonic" }),
        "conservatory-mandolin": consScene({ instrument: "mandolin", root: "A", scale: "major", labels: "degrees" }),
        "conservatory-ukulele": consScene({ instrument: "ukulele", root: "C", scale: "major" }),
        "conservatory-keyboard": consScene({ instrument: "keyboard", root: "E♭", scale: "harmonic" }),
        "conservatory-tuning": consScene({ tab: "tuning", tone: "steady", own: [{ id: "own-p1", name: "Open C", instrument: "guitar", pitches: [36, 43, 48, 55, 60, 64], own: true }] }, () => { cons.steady = { midi: 55 }; renderConsStrings(); }),
        // 2.7.1: the neck hidden (one setting for the page) on every tab and quiz kind that can do without it.
        "noneck-progressions": progScene({}, undefined, undefined, { neckShown: false }),
        "noneck-progressions-staff": progScene({ view: "staff" }, { section: 0, bar: 1, slot: 0 }, undefined, { neckShown: false }),
        "noneck-quiz-interval": consScene({ neckShown: false, tab: "quiz", quizKind: "interval", quizDirection: "up" }, () => { resetQuizScore(); quiz.question = { low: 52, high: 59, semis: 7 }; quiz.answered = 7; Object.assign(quiz, { right: 4, asked: 4, streak: 4 }); renderQuiz(); renderConsNeck(); }),
        "noneck-quiz-chords": consScene({ neckShown: false, tab: "quiz", quizKind: "quality", quizChords: "sevenths", quizDirection: "together" }, () => { resetQuizScore(); quiz.question = { id: "m7b5", root: "B", name: "Bm7♭5", midis: [59, 62, 65, 69] }; quiz.answered = "m7b5"; Object.assign(quiz, { right: 5, asked: 6, streak: 2 }); renderQuiz(); renderConsNeck(); }),
        "noneck-quiz-dictation": consScene({ neckShown: false, tab: "quiz", quizKind: "progression", quizChords: "triads", quizWrite: "outer" }, () => { resetQuizScore(); quiz.question = MaestroMusic.quizProgression("triads", -1, () => 0.1); startQuizDictation(quiz.question); quiz.written[1] = quizAsked(quiz.question.voicings[1]); quiz.written[2] = [quiz.question.voicings[2][0]]; Object.assign(quiz, { chordAt: 2, noteAt: quiz.written[2][0] }); renderQuiz(); renderConsNeck(); }),
        "noneck-quiz-melody": consScene({ neckShown: false, tab: "quiz", quizKind: "melody", quizMelody: 5 }, () => { resetQuizScore(); quiz.question = MaestroMusic.quizMelody(5, "", () => 0.3); startQuizMelody(quiz.question); quiz.notes = quiz.question.pitches.map((p, at) => (at < 3 ? p : null)); quiz.at = 3; renderQuiz(); renderConsNeck(); }),
        "noneck-quiz-rhythm": consScene({ neckShown: false, tab: "quiz", quizKind: "rhythm", quizRhythm: "middle" }, () => { resetQuizScore(); quiz.question = { meter: "4/4", steps: 4, cells: [1, 0, 1, 1, 1, 0, 0, 0, 1, 1, 1, 1, 1, 0, 1, 0] }; quiz.cells = [1, 0, 1, 1, 1, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0]; renderQuiz(); renderConsNeck(); }),
        "noneck-quiz-reading": consScene({ neckShown: false, tab: "quiz", quizKind: "reading", quizRhythm: "easy" }, () => { resetQuizScore(); quiz.question = { meter: "4/4", steps: 2, cells: [1, 1, 1, 0, 0, 1, 1, 1] }; renderQuiz(); renderConsNeck(); }),
        "noneck-tuning": consScene({ neckShown: false, tab: "tuning", tone: "steady", own: [{ id: "own-p1", name: "Open C", instrument: "guitar", pitches: [36, 43, 48, 55, 60, 64], own: true }] }, () => { cons.steady = { midi: 55 }; renderConsStrings(); }),
        "conservatory-tuning-new": consScene({ tab: "tuning", tunings: { guitar: "own-p1" }, own: [{ id: "own-p1", name: "Open C", instrument: "guitar", pitches: [36, 43, 48, 55, 60, 64], own: true }] }, () => openConsTuningForm()),
        "conservatory-tuning-keyboard": consScene({ instrument: "keyboard", tab: "tuning" }),
        "home-metronome": () => {
            PreviewScenes["home-full"]();
            showHomeLayout({ ...MaestroHomeLayout.defaults(), hidden: ["weather", "processes", "network", "audio", "controllers", "pinned", "unlocks", "timer", "note", "routines"], order: ["now", "today", "next", "system", "stack", "continue", "metronome", "note", "routines"] });
            Object.assign(metro.settings, { tempo: 96, trainer: { on: true, from: 80, to: 120, step: 4, every: 8 } });
            metro.running = true;
            metro.bars = 13;
            metro.practice = { [MaestroMetronome.dayKey(new Date())]: 1500 };
            renderMetro();
            renderMetroPractice();
            lightMetroBeat(2);
        },
        // 2.12.0: Routines in Next Up's place, one running.
        "home-routines": () => {
            PreviewScenes["home-full"]();
            routinesData({ type: "routineState", name: "Play Zelda", step: 2, count: 4 });
            navigate("home");
            showHomeLayout({ ...MaestroHomeLayout.defaults(), order: ["now", "today", "routines", "system", "stack", "continue", "note", "next"], hidden: [...MaestroHomeLayout.defaults().hidden.filter(id => id !== "routines"), "next"], heights: { ...MaestroHomeLayout.defaults().heights, routines: 2 } });
        },
        // 2.15.0: the Printer module: printing with an error code (its fullest) in one
        // square, and its widest readings (a long print); two and three tall, two and
        // three wide, with the details; heating before a print; idle; out of date;
        // and not set up.
        "home-printer": () => printerScene({}, {}),
        // The maintenance log open: a task due, one never done, one with no interval.
        "home-printer-care": () => {
            printerScene({}, {});
            const day = count => MaestroPrinter.dayOf(Date.now() - count * 86400000);
            say({ type: "printerCare", tasks: [
                { name: "Lubricate the lead screws", every: 90, done: [day(20), day(110), day(200)] },
                { name: "Clean the build plate", every: 7, done: [day(9)] },
                { name: "Cold pull", every: 0, done: [day(3)] },
                { name: "Check the belt tension", every: 180, done: [] }] });
            togglePrinterCare(true);
        },
        // The wrench marked: a task due, the log closed.
        "home-printer-due": () => {
            printerScene({}, {});
            say({ type: "printerCare", tasks: [{ name: "Clean the build plate", every: 7, done: [MaestroPrinter.dayOf(Date.now() - 9 * 86400000)] }] });
        },
        "home-printer-finished":() => printerScene({}, {}, { stage: "FINISH", job: "Snoopy Christmas Ornament", percent: 100, remaining: 0, layer: 21, layers: 21, nozzle: 27, nozzleTarget: 0, bed: 20, bedTarget: 0, chamber: 24, step: -1, errors: [], plate: 1, plates: 1, fans: { part: 0, aux: 0, chamber: 0 }, ams: { humidity: 32, temperature: 27 }, wifi: -35 }),
        "home-printer-failed": () => printerScene({}, {}, { stage: "FAILED", percent: 37, remaining: 0, nozzle: 41, nozzleTarget: 0, bed: 38, bedTarget: 0, step: -1, fans: { part: 0, aux: 0, chamber: 0 } }),
        "home-printer-tall": () => printerScene({ heights: { printer: 2 } }, {}),
        "home-printer-tall3": () => printerScene({ heights: { printer: 3 } }, {}),
        "home-printer-wide": () => printerScene({ widths: { printer: 2 }, hide: ["continue"] }, {}),
        "home-printer-wide3": () => printerScene({ widths: { printer: 3 }, hide: ["continue"] }, {}),
        "home-printer-long": () => printerScene({}, {}, { remaining: 687, layer: 1050, layers: 1200 }),
        "home-printer-preparing": () => printerScene({}, {}, { stage: "PREPARE", step: 7, percent: 0, remaining: 92, layer: 0, nozzle: 184, errors: [] }),
        "home-printer-idle": () => printerScene({ heights: { printer: 2 } }, {}, { stage: "IDLE", job: "", percent: 0, remaining: 0, layer: 0, nozzle: 31, nozzleTarget: 0, bed: 27, bedTarget: 0, errors: [] }),
        "home-printer-stale": () => printerScene({}, { state: "unreachable", message: "The printer isn't answering at 192.168.68.66. Maestro keeps trying; if its address changed, update Host under [Printer] in secrets.ini.", heard: Date.now() - 7 * 60000 }),
        "home-printer-setup": () => {
            printerScene({}, null);
            say({ type: "printer", state: "notSetUp", message: "Add your printer under [Printer] in secrets.ini: Host, Serial, AccessCode and Fingerprint." });
        },
        "home-idle": () => { baseData(); homeData(); navigate("home"); live([]); },
        // 2.19.0: Last Played as Now Playing: two tall (Next up and notes); a mastered
        // Dolphin game (its day alone); a Steam game from another year with no
        // achievements, also two tall; a game Maestro can't launch, never timed.
        "home-last-tall": () => lastPlayed("home", "ra:1", {}, { heights: { now: 2 } }),
        "home-last-mastered": () => lastPlayed("home", "gc:GM8E01", { plays: 0 }),
        "home-last-steam": () => lastPlayed("home", "st:400", { plays: 0, last: "2025-12-28T22:15:00" }, { alone: true }),
        "home-last-steam-tall": () => lastPlayed("home", "st:400", { plays: 0, last: "2025-12-28T22:15:00" }, { alone: true, heights: { now: 2 } }),
        "home-last-unlaunchable": () => lastPlayed("home", "ps2:SLUS-21", { plays: 0, seconds: 0, launchable: false }),
        // The widest figures: another year's date, a long total and many sessions.
        "home-last-longest": () => lastPlayed("home", "ra:2", { last: "2025-12-28T22:15:00", seconds: 4445928, plays: 1999 }, { alone: true }),
        "games-last-longest": () => lastPlayed("games", "ra:2", { last: "2025-12-28T22:15:00", seconds: 4445928, plays: 1999 }, { alone: true }),
        // 2.19.0: RetroAchievements' time beside this PC's, where you left off and the
        // last session's unlocks; then the widest row of figures that can come.
        "games-last-ra": () => lastPlayed("games", "ra:1"),
        // 2.20.0: Play Time by day, from the play log: two weeks, recorded since
        // last week, and nothing recorded yet.
        "games-playtime-days": () => playTimeDays(),
        "games-playtime-days-new": () => playTimeDays({ since: 5 }),
        "games-playtime-days-empty": () => playTimeDays({ empty: true }),
        // 2.20.0: RetroAchievements' time on every device across the library.
        "games-playtime-all": () => { lastPlayed("games", "ra:1"); raTimesData(); },
        "games-library-all": () => { baseData(); navigate("games"); gamesData(); live([]); raTimesData(); gamesSections.show("library"); gamesState.openId = "gc:GM8E01"; renderGames(); },
        "home-all-devices": () => { lastPlayed("home", "ra:1"); raTimesData(); },
        // Play Time's bars on one scale (Games › Setup), and RetroAchievements' time
        // for Metroid Prime (50 h) below this PC's 63 h: all of it this PC's.
        "games-playtime-scale": () => { lastPlayed("games", "ra:1"); raTimesData(); setPlayTimeBars("scale"); },
        "games-library-less": () => {
            baseData(); navigate("games"); gamesData(); live([]); raTimesData();
            say({ type: "raPlaytimes", times: { 12: [180000, Math.floor(Date.now() / 1000) - 3600] } });
            gamesSections.show("library"); gamesState.openId = "gc:GM8E01"; renderGames();
        },
        // A day alone (2.20.0: Dolphin's cache), with its tooltip.
        "games-last-dolphin-day": () => lastPlayed("games", "gc:GM8E01", { last: "2026-11-09", plays: 0 }),
        "home-last-ra": () => lastPlayed("home", "ra:1"),
        "games-last-ra-longest": () => lastPlayed("games", "ra:1", { last: "2026-11-09T21:40:00", seconds: 4445928, plays: 1999 }),
        "home-empty": open("home"),
        "home-arrange": () => { baseData(); homeData(); navigate("home"); homeLive(); $("arrangeButton").click(); },
        // The added modules, each with sample data.
        "home-added": () => {
            PreviewScenes["home-full"]();
            showHomeLayout({ ...MaestroHomeLayout.defaults(), order: ["weather", "processes", "network", "audio", "controllers", "pinned", "unlocks", "timer", "metronome", "now", "today", "next", "system", "stack", "continue", "note", "routines"], hidden: ["now", "today", "next", "system", "stack", "continue", "note", "routines"] });
            say({ type: "weatherSettings", enabled: true });
            handleWeather(JSON.stringify({ current: { temperature_2m: 48.3, apparent_temperature: 44.1, relative_humidity_2m: 61, weather_code: 3, wind_speed_10m: 9.4 }, daily: { time: ["2026-11-09", "2026-11-10", "2026-11-11"], temperature_2m_max: [52, 55, 49], temperature_2m_min: [40, 43, 38], weather_code: [3, 61, 0], precipitation_probability_max: [10, 80, 0] } }));
            say({ type: "homeStats", network: { name: "Wi-Fi", down: 2500000, up: 125000 }, processes: { cpu: [{ name: "vivaldi", value: 12.4 }, { name: "Code", value: 6.1 }, { name: "pcsx2-qt", value: 4.4 }, { name: "Discord", value: 1.2 }], memory: [{ name: "vivaldi", value: 3480 }, { name: "Code", value: 2048 }, { name: "Discord", value: 610 }, { name: "Maestro", value: 240 }] } });
            say(audioSample);
            gamesState.pads = [{ name: "Xbox Wireless Controller", rumble: true, power: "battery-full", connection: "Bluetooth" }, { name: "DualSense", rumble: false, connection: "USB" }];
            renderHomeModules();
        },
        // Mid-drag: Today picked up by its bar and held over System.
        "home-arrange-drag": () => {
            baseData(); homeData(); navigate("home"); homeLive(); $("arrangeButton").click();
            const today = document.querySelector('#homeFace [data-module="today"] .arrange-name').getBoundingClientRect();
            const system = document.querySelector('#homeFace [data-module="system"]').getBoundingClientRect();
            const at = (node, type, x, y) => node.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, button: 0, clientX: x, clientY: y }));
            at(document.querySelector('#homeFace [data-module="today"] .arrange-name'), "pointerdown", today.left + 20, today.top + 10);
            at(document, "pointermove", system.left + system.width * 0.7, system.top + 60);
            at(document, "pointermove", system.left + system.width * 0.7, system.top + 60);
        },
        "home-arrange-hidden": () => {
            baseData(); homeData(); navigate("home"); homeLive();
            showHomeLayout(MaestroHomeLayout.setShown(MaestroHomeLayout.setShown(MaestroHomeLayout.defaults(), "note", false), "next", false));
            $("arrangeButton").click();
        },
        "home-today-settings": () => { baseData(); homeData(); navigate("home"); homeLive(); $("todaySettingsButton").click(); },
        "swing-start": () => { baseData(); homeData(); navigate("home"); homeLive(); markHasSwung = false; prepareMark(); },
        "swing-left": open("home", () => document.querySelector(".brand-mark .mark-arm").style.setProperty("animation", "mark-swing 3.4s linear -850ms 1 paused", "important")),
        "swing-right": open("home", () => document.querySelector(".brand-mark .mark-arm").style.setProperty("animation", "mark-swing 3.4s linear -1700ms 1 paused", "important")),
        // 2.2.0: the start screen's art, for tests\preview\start-screen.ps1, which cuts it into
        // frontend\assets\start-screen\. The sidebar's own brand, the same layout 3.5 times
        // the size, on a glow that fades to the page's color before the edges. Each
        // start-screen-arm-N has the arm N degrees left of its rest, for the swing.
        "start-screen-art": () => startScreenArt(0),
        ...Object.fromEntries(Array.from({ length: 41 }, (_, angle) => [`start-screen-arm-${angle}`, () => startScreenArt(angle)])),
        notes: open("notes"),
        "notes-edit": open("notes", () => $("noteEditButton").click()),
        "notes-code": open("notes", () => openNote(notesData.notes.find(note => note.type === "code")?.id)),
        "notes-long": open("notes", () => { longer("#notesList .note-items", 40); }),
        "notes-markdown": open("notes", () => {
            const note = activeNote();
            note.content = ASCSNotes.MARKDOWN_REFERENCE.map(([label, source]) => `#### ${label}\n\n${source}`).join("\n\n");
            renderActiveNote();
        }),
        "notes-reference": open("notes", () => $("noteMarkdownButton").click()),
        "notes-markdown-lower": () => { PreviewScenes["notes-markdown"](); setTimeout(() => { $("notePreview").scrollTop = $("notePreview").scrollHeight * 0.45; }, 60); },
        "notes-markdown-end": () => { PreviewScenes["notes-markdown"](); setTimeout(() => { $("notePreview").scrollTop = $("notePreview").scrollHeight; }, 60); },
        "notes-empty": () => { say({ type: "notes", recovered: false, data: '{"version":2,"activeId":null,"notes":[]}' }); navigate("notes"); },
        "calendar-month": calendar("month"),
        // 2.18.0: beside Calendars, whether the iPhone has what changed here.
        "calendar-phone": () => { calendar("month")(); calState.phoneWaiting = 0; renderPhoneWaiting(); },
        "calendar-phone-waiting": () => { calendar("month")(); calState.phoneWaiting = 12; renderPhoneWaiting(); },
        "calendar-phone-refused": () => { calendar("month")(); calState.phoneWaiting = 12; phoneData({ refused: phoneRefused(2) }); },
        "calendar-week": calendar("week"),
        "calendar-day": calendar("day"),
        "calendar-agenda": calendar("agenda"),
        "calendar-countdowns": () => { calendar("month")(); setTimeout(openCountdownEditor, 60); },
        "calendar-loading": () => { baseData(); navigate("calendar"); calState.server = { state: "running", message: "" }; renderCalendar(); },
        "calendar-problem": () => { calendar("month")(); calState.server = { state: "stopped", message: "The calendar server isn't running. It stopped three times in a row, so Maestro has stopped restarting it. The log has the details." }; renderCalendar(); },
        "calendar-editor": () => { calendar("week")(); setTimeout(() => openEventEditor({ date: calState.cursor }), 60); },
        // 2.18.0: an iPhone's event: a repeat the editor can't show, and an alert in words.
        "calendar-editor-custom": () => {
            calendar("week")();
            const text = "BEGIN:VCALENDAR\r\nVERSION:2.0\r\nBEGIN:VEVENT\r\nUID:rent\r\nDTSTART;VALUE=DATE:20261130\r\nDTEND;VALUE=DATE:20261201\r\nSUMMARY:Rent due\r\n"
                + "RRULE:FREQ=MONTHLY;BYDAY=MO,TU,WE,TH,FR;BYSETPOS=-1\r\nBEGIN:VALARM\r\nACTION:DISPLAY\r\nTRIGGER:-PT15H\r\nEND:VALARM\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n";
            calState.resources.set("personal/rent", { calendar: "personal", name: "rent", etag: "1", text, parsed: Cal.readResource(text), editable: true });
            renderCalendar();
            const rent = visibleOccurrences(new Date(2026, 10, 1).getTime(), new Date(2026, 11, 1).getTime(), true).find(o => o.event.summary === "Rent due");
            setTimeout(() => openEventEditor({ occurrence: rent }), 60);
        },
        // 2.18.0: events called off, timed and all-day, struck through.
        "calendar-cancelled": () => cancelledEvents("month"),
        "calendar-cancelled-week": () => cancelledEvents("week"),
        "calendar-cancelled-agenda": () => cancelledEvents("agenda"),
        workspaces: () => { baseData(); navigate("workspaces"); workspacesData(); },
        "workspaces-empty": open("workspaces"),
        "workspaces-loading": () => navigate("workspaces"),
        "workspaces-long": () => { baseData(); navigate("workspaces"); workspacesLong(); },
        "workspaces-rules": () => { baseData(); navigate("workspaces"); workspacesData(); workspaceSections.show("rules"); rulesData(); },
        "workspaces-rules-long": () => { baseData(); navigate("workspaces"); workspacesData(); workspaceSections.show("rules"); rulesData(24); longer("#ruleWindows", 20); },
        "workspaces-rules-empty": () => { baseData(); navigate("workspaces"); workspaceSections.show("rules"); say({ type: "launchRules", items: [] }); },
        "workspaces-saving": () => { baseData(); navigate("workspaces"); workspacesData(); document.querySelector(".ws-save-open").click(); },
        games: () => { baseData(); navigate("games"); gamesData(); gamesState.covers.set("ra:1", painted(["#e8c04a", "#c23b5a", "#2a7bd6"])); live(); },
        "games-idle": () => { baseData(); navigate("games"); gamesData(); live([]); },
        "games-notes": () => { baseData(); notesData.notes.find(item => item.id === "mus").content = "Boss on floor 3 needs the **blue key**.\n\n- [x] Clear the ice cave\n- [ ] Find the *Earth Scroll*\n- [ ] Upgrade Fusion before Steamwood\n\n### Nov 8, 2026, 3:42 PM\nSaved before the ice cave.\n\n### Nov 9, 2026, 8:10 PM · 1:12:40 into this session\nBincho at the waterfall: [map](https://example.com/musashi-map).\n"; navigate("games"); gamesData(); gamesState.covers.set("ra:1", painted(["#e8c04a", "#c23b5a", "#2a7bd6"])); live(); },
        "games-notes-writing": () => { baseData(); notesData.notes.find(item => item.id === "mus").content = "Boss on floor 3 needs the **blue key**.\n\n- [x] Clear the ice cave\n- [ ] Find the *Earth Scroll*\n- [ ] Upgrade Fusion before Steamwood\n\n### Nov 8, 2026, 3:42 PM\nSaved before the ice cave.\n\n### Nov 9, 2026, 8:10 PM · 1:12:40 into this session\nBincho at the waterfall: [map](https://example.com/musashi-map).\n"; navigate("games"); gamesData(); gamesState.covers.set("ra:1", painted(["#e8c04a", "#c23b5a", "#2a7bd6"])); live(); editGameNotesBox(gameNoteBoxes.get("now:bravefencermusashi")); },
        "games-library-notes": () => { baseData(); notesData.notes.find(item => item.id === "mus").content = "Boss on floor 3 needs the **blue key**.\n\n- [x] Clear the ice cave\n- [ ] Find the *Earth Scroll*\n- [ ] Upgrade Fusion before Steamwood\n\n### Nov 8, 2026, 3:42 PM\nSaved before the ice cave.\n\n### Nov 9, 2026, 8:10 PM · 1:12:40 into this session\nBincho at the waterfall: [map](https://example.com/musashi-map).\n"; navigate("games"); gamesData(); live(); gamesSections.show("library"); gamesState.openId = "ra:1"; say({ type: "gameDetails", id: "ra:1", fields: [["Core", "Beetle PSX"], ["File", "Musashi.chd"]], canShow: true, showLabel: "Show file" }); renderGames(); },
        "games-last-mastered": () => lastPlayed("games", "gc:GM8E01", { plays: 0 }),
        "games-empty": () => { baseData(); navigate("games"); say({ type: "games", covers: false, items: [] }); live([]); },
        "games-long": () => { baseData(); navigate("games"); gamesData(); live(); },
        "games-library-long": () => { baseData(); navigate("games"); gamesData(); live(); gamesSections.show("library"); setTimeout(() => longer("#gamesLibrary", 200, ".game-row-item"), 60); },
        "games-achievements-long": () => { baseData(); navigate("games"); gamesData(); live(); gamesSections.show("achievements"); setTimeout(() => { longer(".ra-progress", 40); longer(".ra-award-grid", 300); }, 60); },
        "games-achievement-list-long": () => { baseData(); navigate("games"); gamesData(); live(); openRaGame(11); setTimeout(() => longer(".ra-list", 120), 60); },
        "calendar-agenda-long": () => { calendar("agenda")(); setTimeout(() => longer(".cal-agenda", 60), 60); },
        "games-library": () => { baseData(); navigate("games"); gamesData(); live(); gamesSections.show("library"); gamesState.openId = "ra:1"; say({ type: "gameDetails", id: "ra:1", fields: [["Core", "Beetle PSX"], ["File", "Musashi.chd"]], canShow: true, showLabel: "Show file" }); renderGames(); },
        "games-achievements": () => { baseData(); navigate("games"); gamesData(); live(); gamesSections.show("achievements"); handleRaImage("u:Player", painted(["#7b5cf0", "#d9b95f"])); },
        "games-achievement-list": () => { baseData(); navigate("games"); gamesData(); live(); openRaGame(11); },
        // 2.22.0: Steam's achievements beside RetroAchievements'.
        "games-achievements-steam": () => steamAchievements("steam"),
        "games-achievements-switch": () => { steamAchievements("ra"); handleRaImage("u:Player", painted(["#7b5cf0", "#d9b95f"])); },
        "games-steam-list": () => steamAchievements("steam", () => openSteamGame("st:220")),
        "games-steam-list-hidden": () => steamAchievements("steam", () => { openSteamGame("st:220"); gamesState.steam.showHidden = true; renderAchievements(); }),
        "games-steam-list-closest": () => steamAchievements("steam", () => { openSteamGame("st:220"); gamesState.steam.sort = "closest"; gamesState.steam.filter = "locked"; renderAchievements(); }),
        "games-steam-list-fold": () => steamAchievements("steam", () => { openSteamGame("st:220"); gamesState.steam.filter = "locked"; renderAchievements(); setTimeout(() => { const list = document.querySelector(".ra-list"); list.scrollTop = list.scrollHeight; }, 60); }),
        "games-steam-list-long": () => steamAchievements("steam", () => { openSteamGame("st:220"); setTimeout(() => longer(".ra-list", 20), 60); }),
        "games-steam-library": () => steamAchievements("steam", () => { gamesSections.show("library"); gamesState.openId = "st:220"; renderGames(); }),
        // Last Played on a Steam game: its unlocks, Next up (one counted toward), and
        // Next Up on Games; Portal perfect; only hidden ones left.
        "home-last-steam-ach": () => { lastPlayed("home", "st:220"); steamData(); },
        "home-last-steam-ach-tall": () => { lastPlayed("home", "st:220", {}, { heights: { now: 2 } }); steamData(); },
        "home-last-steam-perfect": () => { lastPlayed("home", "st:400", { plays: 0 }); steamData(); },
        "games-last-steam": () => { lastPlayed("games", "st:220"); steamData(); },
        "games-last-steam-hidden": () => { lastPlayed("games", "st:220"); steamData({ onlyHidden: true }); },
        // 2.9.0: the console hub, with a Switch in RCM mode and its card in.
        "games-consoles": () => {
            baseData(); navigate("games"); gamesData(); live();
            say({ type: "consoles", sender: true, rcm: true, pushing: false, selected: 1, autoPush: true, folder: "J:\\Console Homebrew\\switch's brew",
                payloads: [{ name: "hekate_ctcaer_6.5.1.bin", folder: "J:\\Console Homebrew\\switch's brew", size: 126207, time: "20261108093000", version: "6.5.1" },
                    { name: "Lockpick_RCM.bin", folder: "C:\\Users\\Player\\Downloads", size: 90656, time: "20250101120000", version: "" },
                    { name: "Fusee_Atmosphere.bin", folder: "C:\\Program Files (x86)\\TegraRcmGUI\\favorites", size: 90656, time: "20200501120000", version: "" },
                    { name: "hekate_ctcaer_5.0.0.bin", folder: "C:\\Program Files (x86)\\TegraRcmGUI\\favorites", size: 126207, time: "20190601120000", version: "5.0.0" }],
                cards: [{ drive: "E", kind: "switch", label: "SWITCH SD", free: 12595, total: 60928, copied: 1, versions: [{ name: "hekate", version: "6.5.1" }, { name: "Atmosphère", version: "" }] }],
                updated: { switch: "2026-11-08", "3ds": "2025-06-14", wiiu: "" }, album: { running: false }, albumFolder: "C:\\Users\\Player\\Pictures\\Switch" });
            gamesSections.show("consoles");
        },
        "games-controllers": () => { baseData(); navigate("games"); gamesData(); live(); gamesSections.show("controllers"); },
        "games-tester": () => { baseData(); navigate("games"); gamesData(); say({ type: "gamesLive", playing: [], apps: {}, controllers: [{ id: "x1", key: "x1", name: "Xbox Wireless Controller", mode: "xinput", connection: "bluetooth", slot: 1, rumble: true, power: "medium" }, { id: "h2", key: "h2", name: "8BitDo Pro 2", mode: "d-input", connection: "usb", slot: 0, rumble: false, testable: true }] }); gamesSections.show("controllers"); openTester(gamesState.pads[0]); renderControllerInput({ id: "x1", connected: true, kind: "xinput", lx: 12000, ly: -8000, rx: 0, ry: 0, lt: 120, rt: 40, buttons: 4096 }); },
        "sounds-version": () => {
            baseData(); navigate("sounds"); soundsData();
            soundState.levels.set("xp/ding.wav", { rmsDb: -18.2, peakDb: -3.1, lufs: -20.4, levelable: true });
            openSoundEra("xp");
            selectSound("xp/ding.wav");
        },
        "sounds-measured": () => {
            baseData(); navigate("sounds"); soundsData();
            inUseRows().forEach((row, index) => {
                if (row.measurable) soundState.inUse.set(row.key, { file: row.file, lufs: -24 + [0, 3.5, -4.2, 1, -9][index % 5], peakDb: -3, rmsDb: -22, levelable: true });
            });
            soundSections.show("inuse");
        },
        "sounds-library": () => { baseData(); navigate("sounds"); soundsData(); soundSections.show("library"); },
        // 2.21.0: favorites under the versions.
        "sounds-favorites": () => { baseData(); navigate("sounds"); soundsData(); ["xp/ding.wav", "xp/logon.wav", "11/chimes.wav", "*\\PS3 Trophy.wav"].forEach(id => soundPrefs.favorites.add(id)); soundSections.show("library"); renderSounds(); },
        "sounds-inuse": () => { baseData(); navigate("sounds"); soundsData(); soundSections.show("inuse"); },
        "sounds-startup": () => { baseData(); navigate("sounds"); soundsData(); soundSections.show("startup"); },
        dashboard: open("dashboard", systemHistory),
        "system-drives": open("dashboard", () => { systemHistory(); $("chooseDrives").click(); }),
        "system-hover": open("dashboard", () => {
            systemHistory();
            const box = $("cpuChart").getBoundingClientRect();
            $("cpuChart").dispatchEvent(new PointerEvent("pointermove", { bubbles: true, clientX: box.left + box.width * .6, clientY: box.top + 40 }));
        }),
        "system-hardware": open("dashboard", () => systemSections.show("hardware")),
        "system-signin": open("dashboard", () => { signInData(); systemSections.show("signin"); }),
        "system-activity": open("dashboard", () => { systemSections.show("activity"); logData(); }),
        commands: () => { commandsData(); },
        "commands-free": () => { commandsData(); selectKey("g"); },
        "commands-claude": () => { commandsData(); selectKey("c"); },
        "commands-shift": () => { commandsData(); keymapLayer = "shift"; renderKeymap(); },
        "commands-search": () => { commandsData(); $("commandSearch").value = "workspace"; $("commandSearch").dispatchEvent(new Event("input")); },
        "commands-custom": () => { commandsData(); commandsSections.show("custom"); },
        "commands-palette": () => { commandsData(); commandsSections.show("palette"); },
        "commands-quick": () => { commandsData(); commandsSections.show("quick"); },
        "commands-routines": () => routinesData(),
        "commands-routines-running": () => routinesData({ type: "routineState", name: "Evening music", step: 3, count: 6 }),
        "commands-routines-missing": () => { routinesData(); $("routineList").querySelectorAll(".rt-item")[2].click(); },
        "commands-routines-apps": () => { routinesData(); $("routineList").querySelectorAll(".rt-item")[4].click(); },
        "commands-routines-empty": () => { commandsData(); say({ type: "routines", items: [] }); commandsSections.show("routines"); },
        "palette-routines": () => { routinesData(); navigate("home"); openLauncher("all"); $("launcherSearch").value = "routine"; $("launcherSearch").dispatchEvent(new Event("input")); },
        settings: () => { commandsData(); storageData(); phoneData(); say({ type: "backups", enabled: true, time: "1800", folder: "J:\\Maestro-Backups", running: false, off: false, lastTime: "20261110180004", lastResult: "ok", lastDetail: "4,190 files, 72.8 MB", goodTime: "20261110180004" }); navigate("settings"); },
        // 2.18.0: iPhone Sync before pairing, with an address typed; waiting for
        // the firewall, the certificate due for renewal; and stopped, with
        // another rule letting more in and sign-ins refused.
        "settings-phone-unpaired": () => phoneUnpaired(["192.168.68.53"]),
        "settings-phone-empty": () => phoneUnpaired(["192.168.68.53"], ""),
        "settings-phone-waiting": () => { commandsData(); storageData(); backupsData(); navigate("settings"); phoneData({ waiting: 2 }); },
        // A change from the iPhone refused: the button in the heading row, its list,
        // with three and a Dismiss that failed, with more than fit; and the attention list.
        "settings-phone-refused": () => { commandsData(); storageData(); backupsData(); navigate("settings"); phoneData({ refused: phoneRefused(1) }); },
        "settings-phone-refused-list": () => { PreviewScenes["settings-phone-refused"](); $("phoneRefusedOpen").click(); },
        "settings-phone-refused-failed": () => {
            commandsData(); storageData(); backupsData(); navigate("settings"); phoneData({ refused: phoneRefused(3) });
            $("phoneRefusedOpen").click();
            $("phoneRefusedDismiss").click();
            say({ type: "phoneSyncAnswer", ok: false, message: "That couldn't be saved, so it's still listed." });
        },
        "settings-phone-refused-many": () => { commandsData(); storageData(); backupsData(); navigate("settings"); phoneData({ refused: phoneRefused(23) }); $("phoneRefusedOpen").click(); },
        "attention-phone-refused": () => { PreviewScenes["settings-phone-refused"](); navigate("home"); toggleAttention(true); },
        // With a VPN's address to choose from too, after a pairing that failed.
        "settings-phone-problem": () => {
            phoneUnpaired(["10.2.0.2", "192.168.68.53"]);
            say({ type: "phoneSyncAnswer", ok: false, message: "PowerShell 7 isn't installed, and pairing needs it. Install it from the Microsoft Store, then try again." });
        },
        "settings-phone-fingerprint": () => { commandsData(); storageData(); backupsData(); navigate("settings"); phoneData(); $("phoneFingerprintOpen").click(); },
        "settings-phone-firewall": () => {
            commandsData(); storageData(); backupsData(); navigate("settings");
            phoneData({ enabled: false, state: "off", daysLeft: 21, firewall: { state: "missing", rule: "missing", detail: "" }, log: { seen: "", seenFrom: "", failures: 0, lastFailure: "", failedFrom: "", handshakes: 0 } });
        },
        "settings-phone-failed": () => {
            commandsData(); storageData(); backupsData(); navigate("settings");
            phoneData({ state: "failed", message: "The iPhone's server stopped: An exception occurred during startup: [WinError 10048] Only one usage of each socket address",
                firewall: { state: "wider", rule: "right", detail: "Another firewall rule lets other devices reach the calendar's Python. Remove it in Windows Defender Firewall's advanced settings." },
                log: { seen: "", seenFrom: "", failures: 3, lastFailure: "2026-12-11 19:38:23", failedFrom: "192.168.68.99", handshakes: 1 } });
        },
        "settings-storage-full": () => { commandsData(); storageData(472); say({ type: "backups", enabled: true, time: "1800", folder: "J:\\Maestro-Backups", running: false, off: false, lastTime: "20261110180004", lastResult: "ok", lastDetail: "4,190 files, 72.8 MB", goodTime: "20261110180004" }); navigate("settings"); },
        "settings-backup-failed": () => { commandsData(); storageData(); say({ ...{ type: "backups", enabled: true, time: "1800", folder: "J:\\Maestro-Backups", running: false, off: false, lastTime: "20261110180004", lastResult: "ok", lastDetail: "4,190 files, 72.8 MB", goodTime: "20261110180004" }, lastTime: "20261110180004", lastResult: "failed", lastDetail: "Drive J: isn't available.", goodTime: "20261109180003" }); navigate("settings"); },
        "settings-no-backups": () => { commandsData(); storageData(); say({ type: "backups", enabled: false, time: "1800", folder: "", running: false, off: false, lastTime: "", lastResult: "", lastDetail: "", goodTime: "" }); navigate("settings"); },
        "settings-loading": open("settings"),
        "games-setup": () => {
            baseData(); navigate("games"); gamesData(); live();
            gamesSections.show("setup");
            say({ type: "gameSettings", paths: { retroarch: "C:\\RetroArch\\retroarch.exe", dolphin: "C:\\Dolphin\\Dolphin.exe", pcsx2: "C:\\PCSX2\\pcsx2-qt.exe", pso: "C:\\EphineaPSO\\online.exe", discord: "" },
                headphones: "Headphones (SteelSeries Arctis Nova 5)", soundSwitch: "Ctrl+Alt+F11", covers: true, voiceChannel: "",
                devices: ["Headphones (SteelSeries Arctis Nova 5)", "Monitor Speaker (LG ULTRAGEAR)"], retroAchievements: "ready" });
        },
        // 2.20.0: Sync now under way, synced before, and stopped by its longest error.
        "games-setup-syncing": () => {
            PreviewScenes["games-setup"]();
            say({ type: "raSync", state: "running", done: 120, total: 312, synced: 0, message: "" });
        },
        "games-setup-synced": () => {
            PreviewScenes["games-setup"]();
            say({ type: "raSync", state: "idle", done: 0, total: 0, synced: Math.floor(Date.parse("2026-12-21T14:14:00") / 1000), message: "" });
        },
        "games-setup-sync-error": () => {
            PreviewScenes["games-setup"]();
            say({ type: "raSync", state: "error", done: 87, total: 312, synced: Math.floor(Date.parse("2026-12-14T09:02:00") / 1000), message: "not the reply expected" });
        },
        palette: open("home", () => openLauncher("all")),
        "calendar-edit-calendar": () => { PreviewScenes["calendar-week"](); openCalendarEditor(calState.calendars[0]); },
        "palette-math": open("home", () => { openLauncher("all"); $("launcherSearch").value = "12.5 x 1.08"; $("launcherSearch").dispatchEvent(new Event("input")); }),
        // 2.12.0: Apps open beside the tray.
        "power-tray-apps": open("home", () => {
            togglePowerTray(true); say({ type: "recycleBin", items: 12, bytes: 4000000 }); say(audioSample); say({ type: "volume", level: 62, muted: false });
            $("trayAppsButton").click();
            say({ type: "appVolumes", error: "", items: [
                { id: "vivaldi.exe", label: "Vivaldi", level: 80, muted: false }, { id: "spotify.exe", label: "Spotify", level: 55, muted: false },
                { id: "discord.exe", label: "Discord", level: 100, muted: true }, { id: "maestro", label: "Maestro", level: 70, muted: false },
                { id: "msedgewebview2.exe", label: "Edge WebView2", level: 100, muted: false }, { id: "system", label: "System sounds", level: 40, muted: false }] });
        }),
        "power-tray-apps-empty": open("home", () => { togglePowerTray(true); say({ type: "volume", level: 62, muted: false }); $("trayAppsButton").click(); say({ type: "appVolumes", error: "", items: [] }); }),
        "power-tray": open("home", () => { togglePowerTray(true); say({ type: "recycleBin", items: 12, bytes: 4000000 }); say(audioSample); say({ type: "volume", level: 62, muted: false }); }),
        "power-tray-muted": open("home", () => { togglePowerTray(true); say({ type: "recycleBin", items: 0, bytes: 0 }); say(audioSample); say({ type: "volume", level: 35, muted: true }); }),
        "power-audio": open("home", () => { togglePowerTray(true); say(audioSample); $("audioButton").click(); }),
        "sounds-output": open("sounds", () => { say(audioSample); $("soundOutputButton").click(); }),
        logs: open("dashboard", () => { showLogs(); logData(); }),
        confirm: open("notes", () => confirmDialog({ title: "Delete \"Release plan\"?", message: "This permanently removes the note and its contents.", confirmLabel: "Delete note", danger: true })),
        toast: open("home", () => showNotice("Saved Default: 5 windows across 2 desktops.")),
        help: open("home", () => document.dispatchEvent(new KeyboardEvent("keydown", { key: "F1", bubbles: true, cancelable: true }))),
        "attention": open("home", () => { updateSystemStatus({ cpu: 12, ram: 40, drives: [{ online: true, letter: "J:", usage: 94, used: 3500, total: 3700 }] }); notePageError("Example error in app.js"); toggleAttention(true); }),
        // 2.18.0: the top bar at its fullest, the metronome playing while something needs attention.
        "top-bar-full": () => { PreviewScenes["attention-closed"](); metro.running = true; renderMetroChip(); },
        "top-bar-full-settings": () => { PreviewScenes.settings(); updateSystemStatus({ cpu: 12, ram: 40, drives: [{ online: true, letter: "J:", usage: 94, used: 3500, total: 3700 }] }); metro.running = true; renderMetroChip(); },
        "attention-closed": open("home", () => updateSystemStatus({ cpu: 12, ram: 40, drives: [{ online: true, letter: "J:", usage: 94, used: 3500, total: 3700 }] })),
        "test-build": open("home", () => { isTestBuild = true; renderTopStatus(); }),
        "power-blocked": open("home", () => { togglePowerTray(true); say({ type: "recycleBin", items: 12, bytes: 4000000 }); document.dispatchEvent(new KeyboardEvent("keydown", { code: "KeyS", key: "s", bubbles: true })); document.dispatchEvent(new KeyboardEvent("keydown", { code: "KeyR", key: "r", bubbles: true })); }),
        "sidebar-collapsed": open("home", () => applySidebar(true)),
        // 2.0.0 manual pass.
        "home-arrange-collapsed": () => { applySidebar(true); baseData(); homeData(); navigate("home"); homeLive(); $("arrangeButton").click(); },
        "focus-calendar-edit": () => { calendar("month")(); setTimeout(() => $("calCalendars").querySelector(".link-button")?.focus(), 80); },
        "focus-quick-actions": () => { commandsData(); commandsSections.show("quick"); setTimeout(() => $("quickActionEditor").querySelector(".drag-grip")?.focus(), 60); },
        "notes-trash": open("notes", () => { const made = (id, title, days) => ({ id, title, type: "note", content: "text", pinned: false, created: "2026-11-01T00:00:00.000Z", updated: "2026-11-01T00:00:00.000Z", deletedAt: new Date(Date.now() - days * 86400000).toISOString() }); notesData.trash = [made("x1", "Shopping list", 0), made("x2", "Brave Fencer Musashi, an old walkthrough note with a long title that has to be cut short somewhere", 3), made("x3", "Meeting notes", 29.5)]; renderNotesList(); openNotesTrash(); }),
        "notes-find": open("notes", () => { $("notesFilter").value = "the"; $("notesFilter").dispatchEvent(new Event("input")); $("notesFilter").dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })); }),
        "notes-find-edit": open("notes", () => { $("noteEditButton").click(); $("notesFilter").value = "the"; $("notesFilter").dispatchEvent(new Event("input")); $("notesFilter").dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })); }),
        "settings-saved": () => { commandsData(); navigate("settings"); setPageSaveStatus("settingsStatus", savedAtNow()); },
        "system-tip": () => {
            baseData(); navigate("dashboard"); systemHistory();
            const plot = $("cpuChart").getBoundingClientRect();
            $("cpuChart").dispatchEvent(new PointerEvent("pointermove", { bubbles: true, clientX: plot.left + plot.width * 0.4, clientY: plot.top + 20 }));
        }
    };
})();

// 2.14.0: every font is loaded before the scene is drawn, so what scripts
// measure (a staff's width, a fitted box) is the same in every run.
window.addEventListener("load", () => setTimeout(async () => {
    await Promise.all([...document.fonts].map(face => face.load().catch(() => null)));
    const quiet = document.createElement("style");
    quiet.textContent = "*, *::before, *::after { animation: none !important; transition: none !important; scroll-behavior: auto !important; } .view { opacity: 1 !important; }";
    document.head.append(quiet);
    markHasSwung = true;
    prepareMark();
    const name = new URLSearchParams(location.search).get("scene") || "home";
    const textSize = new URLSearchParams(location.search).get("textsize");
    if (textSize) applyTextSize(textSize);
    const errors = [];
    window.addEventListener("error", event => errors.push(event.message));
    try {
        PreviewScenes[name]();
    } catch (error) {
        errors.push(`scene failed: ${error.message}`);
    }
    window.PreviewErrors = errors;
    setTimeout(() => globalThis.PreviewAudit?.(name, errors), 500);
}, 150));
