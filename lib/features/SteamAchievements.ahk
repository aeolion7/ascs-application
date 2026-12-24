; ---- Steam achievements (2.22.0)
; Read only from Steam's own files in appcache\stats (their formats are in
; ASCS.Core.ahk): nothing is asked of Steam or the internet for them (only
; their icons, in Games.ahk beside RetroAchievements' images). The page
; asks for the summary while Games or the Podium shows (GetSteamAchievements)
; and for one game's list as it's opened (GetSteamGame), for games in the
; library alone. What was read is kept in data\steam-achievements.txt by each
; file's stamp, so only a game whose files changed is read again, and files are
; read a slice at a time on a timer, so a large one never holds the thread.
; While a Steam game runs and Games or the Podium shows, its unlocks file is
; looked at with each live update (CheckSteamAchievementsLive) and the game read
; again once it changes. Steam rewrites that file when it refreshes the game's
; stats, not as each achievement unlocks.

; The work's state, made when first asked and kept for the session: the
; account, its stats folder, the games as kept, and the queues (waiting: lists
; asked for before the library was built). 0 when Steam isn't installed or no
; account has used it.
SteamAchievementsState() {
    global ASCS_SteamAch, ASCS_SteamAchFile
    steam := SteamFolder()
    if (steam = "" || !DirExist(steam "\appcache\stats"))
        return 0
    account := SteamNewestAccount(steam)["account"]
    if (account = "")
        return 0
    if (IsObject(ASCS_SteamAch) && ASCS_SteamAch["account"] == account)
        return ASCS_SteamAch
    games := Map()
    try {
        if (FileExist(ASCS_SteamAchFile) && FileGetSize(ASCS_SteamAchFile) <= 4194304)
            games := ParseSteamAchievementsText(FileRead(ASCS_SteamAchFile, "UTF-8"), account)
    } catch as err
        WriteLog("Steam achievements: the kept list couldn't be read: " err.Message)
    ASCS_SteamAch := Map("account", account, "folder", steam "\appcache\stats", "games", games, "checkedAt", 0,
        "check", [], "read", [], "details", [], "waiting", [], "reading", 0, "changed", false, "owed", false, "shown", Map(), "busy", false)
    return ASCS_SteamAch
}

; File names are built only from digits: the app id the page sent, checked by
; the message table, and the account's folder name.
SteamSchemaPath(state, app) => state["folder"] "\UserGameStatsSchema_" app ".bin"
SteamUnlocksPath(state, app) => state["folder"] "\UserGameStats_" state["account"] "_" app ".bin"

; A file's modified time as Unix seconds (the clock's offset from UTC rounded
; to the minute, as offsets are, so two reads a second apart agree).
SteamFileUnix(path) {
    try return DateDiff(FileGetTime(path, "M"), "19700101000000", "Seconds") - Round(DateDiff(A_Now, A_NowUTC, "Seconds") / 60) * 60
    return 0
}

; GetSteamAchievements: the summary as kept, at once, then each library game's
; files looked at again (they're on this PC, so a refresh asks nothing more);
; the summary is sent again once anything changed, or if none could be sent.
SendSteamAchievements(content := "") {
    state := SteamAchievementsState()
    if !state {
        SendToFrontend('{"type":"steamAchievements","state":"none"}')
        return
    }
    if state["games"].Count
        SendToFrontend(SteamAchievementsJson(state["games"], state["checkedAt"]))
    else
        state["owed"] := true
    QueueSteamAchievementsCheck(state)
}

; Each library Steam game, queued to be looked at, unless a look is under way.
; Games no longer in the library are no longer kept.
QueueSteamAchievementsCheck(state) {
    global ASCS_GameIndex
    if (state["check"].Length || state["read"].Length || IsObject(state["reading"]))
        return
    if ASCS_GameIndex.Count
        for app in [state["games"]*]
            if !ASCS_GameIndex.Has("st:" app) {
                state["games"].Delete(app)
                state["changed"] := true
            }
    for id in ASCS_GameIndex
        if (SubStr(id, 1, 3) = "st:" && RegExMatch(SubStr(id, 4), "^\d{1,10}$"))
            state["check"].Push(SubStr(id, 4))
    StartSteamAchievementsWork()
}

; The library was built (BuildGameLibrary): looked at again if the page has
; asked this session, so a first ask before the library came isn't left empty,
; and the lists asked for before it answered.
SteamAchievementsLibraryBuilt() {
    global ASCS_SteamAch
    if !IsObject(ASCS_SteamAch)
        return
    waiting := ASCS_SteamAch["waiting"]
    ASCS_SteamAch["waiting"] := []
    for app in waiting
        SendSteamGame(app)
    QueueSteamAchievementsCheck(ASCS_SteamAch)
}

; GetSteamGame: one library game's list, read before the rest of the work.
SendSteamGame(app) {
    global ASCS_GameIndex
    state := SteamAchievementsState()
    if !state
        return SteamGameUnavailable(app, "Steam isn't installed here, or no account has used it.")
    ; Just after start-up the page shows games from its kept list before the
    ; library is built here: answered once it is (SteamAchievementsLibraryBuilt).
    if !ASCS_GameIndex.Count {
        if (!HasValue(state["waiting"], app) && state["waiting"].Length < 20)
            state["waiting"].Push(app)
        return
    }
    if !ASCS_GameIndex.Has("st:" app)
        return SteamGameUnavailable(app, "This game isn't in the library.")
    if (HasValue(state["details"], app) || (IsObject(state["reading"]) && state["reading"]["app"] == app && state["reading"]["detail"]))
        return
    state["details"].Push(app)
    StartSteamAchievementsWork()
}

SteamGameUnavailable(app, message) {
    SendToFrontend('{"type":"steamGame","id":' JsonQuote("st:" app) ',"error":' JsonQuote(message) '}')
}

; While Games or the Podium shows a running Steam game (SendGamesLive): its
; unlocks file, looked at again; once it changed, the game is read again.
CheckSteamAchievementsLive(app) {
    global ASCS_SteamAch
    state := ASCS_SteamAch
    if (!IsObject(state) || !state["games"].Has(app))
        return
    if (HasValue(state["read"], app) || HasValue(state["details"], app) || (IsObject(state["reading"]) && state["reading"]["app"] == app))
        return
    if (FileStamp(SteamUnlocksPath(state, app)) == state["games"][app]["userStamp"])
        return
    state["read"].Push(app)
    StartSteamAchievementsWork()
}

StartSteamAchievementsWork() {
    global ASCS_SteamAch
    ASCS_SteamAch["busy"] := true
    SetTimer(SteamAchievementsWork, 10)
}

; One slice of the work a tick: a file being read goes on (ASCS_SteamAchSlice
; entries); else a list the page waits for is started; else the stamps of 40
; games are looked at; else a changed game is started. Once all is done, what's
; kept is saved and the page told, if anything changed.
SteamAchievementsWork() {
    global ASCS_SteamAch, ASCS_SteamAchSlice
    state := ASCS_SteamAch
    if !IsObject(state) {
        SetTimer(SteamAchievementsWork, 0)
        return
    }
    try {
        if IsObject(state["reading"]) {
            job := state["reading"]
            if !job["schema"].Read(ASCS_SteamAchSlice)
                return
            if (IsObject(job["unlocks"]) && !job["unlocks"].Read(ASCS_SteamAchSlice))
                return
            state["reading"] := 0
            SteamGameRead(state, job)
            return
        }
        if state["details"].Length
            return SteamStartRead(state, state["details"].RemoveAt(1), true)
        if state["check"].Length {
            Loop Min(40, state["check"].Length) {
                app := state["check"].RemoveAt(1)
                if SteamGameChanged(state, app)
                    state["read"].Push(app)
            }
            return
        }
        if state["read"].Length
            return SteamStartRead(state, state["read"].RemoveAt(1), false)
    } catch as err {
        ; The game it was on is dropped from the work; the rest goes on.
        WriteLog("Steam achievements: " err.Message)
        state["reading"] := 0
        return
    }
    SetTimer(SteamAchievementsWork, 0)
    state["checkedAt"] := UnixNow()
    if state["changed"]
        SaveSteamAchievements(state)
    if (state["changed"] || state["owed"])
        SendToFrontend(SteamAchievementsJson(state["games"], state["checkedAt"]))
    state["changed"] := false, state["owed"] := false, state["busy"] := false
}

; Whether a game's files differ from what's kept. A game Steam has no list for
; is left out of what's kept.
SteamGameChanged(state, app) {
    schema := FileStamp(SteamSchemaPath(state, app))
    if (schema == "missing") {
        if state["games"].Has(app) {
            state["games"].Delete(app)
            state["changed"] := true
        }
        return false
    }
    if !state["games"].Has(app)
        return true
    kept := state["games"][app]
    return kept["schemaStamp"] !== schema || kept["userStamp"] !== FileStamp(SteamUnlocksPath(state, app))
}

; Starts reading a game's two files: its list (at most 8 MB; Steam's largest
; here is 1.3 MB) and its unlocks (at most 1 MB; none means none unlocked).
SteamStartRead(state, app, detail) {
    schemaPath := SteamSchemaPath(state, app), unlocksPath := SteamUnlocksPath(state, app)
    job := Map("app", app, "detail", detail, "schema", 0, "unlocks", 0,
        "schemaStamp", FileStamp(schemaPath), "userStamp", FileStamp(unlocksPath))
    if (job["schemaStamp"] == "missing") {
        if detail
            SteamGameUnavailable(app, "Steam has no achievements on this PC for this game.")
        return
    }
    if (FileGetSize(schemaPath) > 8388608 || (job["userStamp"] != "missing" && FileGetSize(unlocksPath) > 1048576)) {
        WriteLog("Steam achievements: app " app "'s files are larger than Steam makes them; left unread.")
        if detail
            SteamGameUnavailable(app, "Steam's achievement files for this game couldn't be read.")
        return
    }
    data := FileRead(schemaPath, "RAW")
    job["schema"] := SteamKvReader(data, data.Size)
    if (job["userStamp"] != "missing") {
        data := FileRead(unlocksPath, "RAW")
        job["unlocks"] := SteamKvReader(data, data.Size)
    }
    state["reading"] := job
}

; A game's files, read: what's kept of it is updated, and its list sent when
; the page asked for it, or was sent it before (so an open list follows along).
SteamGameRead(state, job) {
    app := job["app"]
    if (job["schema"].damaged || (IsObject(job["unlocks"]) && job["unlocks"].damaged)) {
        WriteLog("Steam achievements: app " app "'s files couldn't be read.")
        ; Kept as having none, so they aren't read again until they change.
        state["games"][app] := Map("schemaStamp", job["schemaStamp"], "userStamp", job["userStamp"],
            "possible", 0, "unlocked", 0, "newest", 0, "recent", [])
        state["changed"] := true
        if job["detail"]
            SteamGameUnavailable(app, "Steam's achievement files for this game couldn't be read.")
        return
    }
    game := SteamAchievementsWithUnlocks(SteamSchemaAchievements(job["schema"].root, app),
        IsObject(job["unlocks"]) ? SteamUserStats(job["unlocks"].root) : Map())
    recent := []
    for item in SteamNewestUnlocks(game["achievements"], 12)
        recent.Push(Map("time", item["time"], "icon", item["icon"], "name", item["name"]))
    kept := Map("schemaStamp", job["schemaStamp"], "userStamp", job["userStamp"], "possible", game["possible"],
        "unlocked", game["unlocked"], "newest", game["newest"], "recent", recent)
    before := state["games"].Has(app) ? state["games"][app] : 0
    if (!before || before["schemaStamp"] !== kept["schemaStamp"] || before["userStamp"] !== kept["userStamp"]
        || before["possible"] != kept["possible"] || before["unlocked"] != kept["unlocked"] || before["newest"] != kept["newest"])
        state["changed"] := true
    state["games"][app] := kept
    if (job["detail"] || state["shown"].Has(app)) {
        state["shown"][app] := true
        updated := job["userStamp"] == "missing" ? 0 : SteamFileUnix(SteamUnlocksPath(state, app))
        SendToFrontend(SteamGameJson(app, game, updated))
    }
}

SaveSteamAchievements(state) {
    global ASCS_SteamAchFile
    try {
        try FileDelete(ASCS_SteamAchFile ".tmp")
        FileAppend(SteamAchievementsText(state["account"], state["games"]), ASCS_SteamAchFile ".tmp", "UTF-8-RAW")
        FileMove(ASCS_SteamAchFile ".tmp", ASCS_SteamAchFile, 1)
    } catch as err
        WriteLog("Steam achievements: the list couldn't be kept: " err.Message)
}
