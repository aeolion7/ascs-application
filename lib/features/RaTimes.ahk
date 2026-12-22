; ---- every game's time on all devices (2.20.0)
; To match the library's games to theirs, the games the user has played
; (API_GetUserCompletionProgress, 500 a page, up to four pages), asked at most
; once a day and kept on disk; the pages go to the page split by a record
; separator, which JSON can't hold unescaped. Then each game's time: asked by
; the page one game at a time while Games shows (one never asked, or played
; since, here or where RetroAchievements saw it), or by Sync now, below. Only
; its seconds are kept, in data\retroachievements-playtime.txt.

RaQuery(credentials) {
    return "z=" UriEncode(credentials["user"]) "&y=" UriEncode(credentials["key"]) "&u=" UriEncode(credentials["user"])
}

FetchRaCompletion() {
    try credentials := RetroAchievementsCredentials()
    catch
        return
    if !credentials
        return
    path := RaDiskCachePath("completion")
    cached := ""
    try {
        if FileExist(path)
            cached := ParseRaDiskCache(FileRead(path, "UTF-8"), credentials["user"])
    } catch as err
        WriteLog("RetroAchievements completion not read from disk: " err.Message)
    if cached {
        SendRetroAchievementsText("completion", cached["text"])
        if (UnixNow() - cached["at"] < 86400)
            return
    }
    FetchRaCompletionPage(credentials, 0, "")
}

; onListed(ok, pagesOrMessage), for Sync now: told when the whole list has
; come, or couldn't be had.
FetchRaCompletionPage(credentials, offset, pages, onListed := "") {
    HttpGetAsync(onListed ? "ra-sync-completion" : "ra-completion",
        "https://retroachievements.org/API/API_GetUserCompletionProgress.php?" RaQuery(credentials) "&c=500&o=" offset,
        RaCompletionDone.Bind(credentials, offset, pages, onListed))
}

RaCompletionDone(credentials, offset, pages, onListed, ok, result) {
    if !ok {
        WriteLog("RetroAchievements completion unavailable: " result)
        if onListed
            onListed(false, result)
        return
    }
    if !RegExMatch(result, "^\s*\{") {
        WriteLog("RetroAchievements completion: not the reply expected.")
        if onListed
            onListed(false, "not the reply expected")
        return
    }
    pages .= (pages = "" ? "" : Chr(30)) result
    total := RegExMatch(result, 'i)"Total"\s*:\s*(\d{1,7})', &m) ? Integer(m[1]) : 0
    if (offset + 500 < Min(total, 2000))
        return FetchRaCompletionPage(credentials, offset + 500, pages, onListed)
    SendRetroAchievementsText("completion", pages)
    path := RaDiskCachePath("completion")
    try {
        try FileDelete(path ".tmp")
        FileAppend(RaDiskCacheText(credentials["user"], UnixNow(), pages), path ".tmp", "UTF-8-RAW")
        FileMove(path ".tmp", path, 1)
    } catch as err
        WriteLog("RetroAchievements completion not kept on disk: " err.Message)
    if onListed
        onListed(true, pages)
}

; One game's time, by its RetroAchievements id. The reply isn't sent to the
; page or kept: only the seconds are. While Sync now runs, it asks instead.
FetchRaPlaytime(content) {
    global ASCS_RaSync
    if IsObject(ASCS_RaSync)
        return
    try {
        id := ValidateRaGameId(content)
        credentials := RetroAchievementsCredentials()
    } catch
        return
    if !credentials
        return
    HttpGetAsync("ra-time-" id, "https://retroachievements.org/API/API_GetGameInfoAndUserProgress.php?" RaQuery(credentials) "&g=" id,
        RaPlaytimeDone.Bind(id))
}

RaPlaytimeDone(id, ok, result) {
    if !ok {
        WriteLog("RetroAchievements time for game " id " unavailable: " result)
        return
    }
    KeepRaPlaytime(id, result)
}

; The times kept, and when the last whole sync ended, read from disk when
; first wanted.
RaPlaytimes() {
    global ASCS_RaPlaytimes, ASCS_RaSyncedAt
    if IsObject(ASCS_RaPlaytimes)
        return ASCS_RaPlaytimes
    ASCS_RaPlaytimes := Map(), ASCS_RaSyncedAt := 0
    try {
        credentials := RetroAchievementsCredentials()
        path := RaDiskCachePath("playtime")
        if (credentials && FileExist(path)) {
            content := FileRead(path, "UTF-8")
            ASCS_RaPlaytimes := ParseRaPlaytimes(content, credentials["user"])
            ASCS_RaSyncedAt := RaPlaytimesSyncedAt(content, credentials["user"])
        }
    } catch as err
        WriteLog("RetroAchievements times not read from disk: " err.Message)
    return ASCS_RaPlaytimes
}

; A game's record has come: its seconds are kept and sent. A record that
; doesn't say leaves what's kept alone.
KeepRaPlaytime(id, reply) {
    seconds := RaPlaytimeFromReply(reply)
    if (seconds < 0 || !RegExMatch(id, "^[1-9]\d{0,8}$"))
        return
    times := RaPlaytimes()
    at := UnixNow()
    times[String(id)] := Map("seconds", seconds, "at", at)
    SendToFrontend('{"type":"raPlaytime","id":' id ',"seconds":' seconds ',"at":' at '}')
    SaveRaPlaytimes()
}

SaveRaPlaytimes() {
    global ASCS_RaSyncedAt
    times := RaPlaytimes()
    path := RaDiskCachePath("playtime")
    try {
        credentials := RetroAchievementsCredentials()
        if !credentials
            return
        try FileDelete(path ".tmp")
        FileAppend(RaPlaytimesText(credentials["user"], times, ASCS_RaSyncedAt), path ".tmp", "UTF-8-RAW")
        FileMove(path ".tmp", path, 1)
    } catch as err
        WriteLog("RetroAchievements times not kept on disk: " err.Message)
}

SendRaPlaytimes() {
    json := ""
    for id, entry in RaPlaytimes()
        json .= (json = "" ? "" : ",") '"' id '":[' entry["seconds"] "," entry["at"] "]"
    SendToFrontend('{"type":"raPlaytimes","times":{' json '}}')
    SendRaSyncState()
}

; ---- Sync now (2.20.0), in Games › Setup › RetroAchievements
; The games played there, asked afresh; then the recently played list, 50 a
; page, back to the last whole sync; then each game with no time kept, or
; played there since its time was, one at a time, each asked ASCS_RaSyncGap ms
; after the last one's reply. It runs whatever page shows, says how far it has
; got, stops when asked, and stops at the first error, keeping the times it
; has. Only a sync that got to the end counts as one, so the next goes back
; as far as the last that did.
StartRaSync() {
    global ASCS_RaSync
    if IsObject(ASCS_RaSync)
        return SendRaSyncState()
    RaPlaytimes()
    try credentials := RetroAchievementsCredentials()
    catch as err
        return SendRaSyncMessage("error", 0, 0, err.Message)
    if !credentials
        return SendRaSyncMessage("error", 0, 0, "RetroAchievements isn't set up")
    ASCS_RaSync := Map("state", "listing", "credentials", credentials, "ids", [], "queue", [],
        "done", 0, "total", 0, "stop", false, "waiting", false)
    SendRaSyncState()
    FetchRaCompletionPage(credentials, 0, "", RaSyncListed)
}

StopRaSync() {
    global ASCS_RaSync
    if !IsObject(ASCS_RaSync)
        return SendRaSyncState()
    ASCS_RaSync["stop"] := true
    ; Between asks it ends at once; with one under way, when its reply comes.
    if ASCS_RaSync["waiting"] {
        SetTimer(RaSyncNext, 0)
        return EndRaSync("stopped")
    }
    SendRaSyncState()
}

RaSyncListed(ok, pages) {
    global ASCS_RaSync
    if !IsObject(ASCS_RaSync)
        return
    if !ok
        return EndRaSync("error", pages)
    if ASCS_RaSync["stop"]
        return EndRaSync("stopped")
    ASCS_RaSync["ids"] := RaCompletionIds(pages)
    FetchRaSyncRecent(0, Map())
}

FetchRaSyncRecent(offset, played) {
    global ASCS_RaSync
    HttpGetAsync("ra-sync-recent",
        "https://retroachievements.org/API/API_GetUserRecentlyPlayedGames.php?" RaQuery(ASCS_RaSync["credentials"]) "&c=50&o=" offset,
        RaSyncRecentDone.Bind(offset, played))
}

RaSyncRecentDone(offset, played, ok, result) {
    global ASCS_RaSync, ASCS_RaSyncedAt
    if !IsObject(ASCS_RaSync)
        return
    if !ok
        return EndRaSync("error", result)
    if ASCS_RaSync["stop"]
        return EndRaSync("stopped")
    page := ParseRaRecentPlayed(result)
    for id, at in page["played"]
        played[id] := Max(played.Has(id) ? played[id] : 0, at)
    if RaRecentGoesOn(page, offset, ASCS_RaSyncedAt)
        return FetchRaSyncRecent(offset + 50, played)
    queue := RaSyncQueue(ASCS_RaSync["ids"], played, RaPlaytimes())
    ASCS_RaSync["queue"] := queue
    ASCS_RaSync["total"] := queue.Length
    ASCS_RaSync["state"] := "running"
    if !queue.Length
        return EndRaSync("done")
    SendRaSyncState()
    RaSyncNext()
}

RaSyncNext() {
    global ASCS_RaSync
    if !IsObject(ASCS_RaSync)
        return
    ASCS_RaSync["waiting"] := false
    if ASCS_RaSync["stop"]
        return EndRaSync("stopped")
    if !ASCS_RaSync["queue"].Length
        return EndRaSync("done")
    id := ASCS_RaSync["queue"].RemoveAt(1)
    HttpGetAsync("ra-sync-time",
        "https://retroachievements.org/API/API_GetGameInfoAndUserProgress.php?" RaQuery(ASCS_RaSync["credentials"]) "&g=" id,
        RaSyncGameDone.Bind(id))
}

RaSyncGameDone(id, ok, result) {
    global ASCS_RaSync, ASCS_RaSyncGap
    if !IsObject(ASCS_RaSync)
        return
    if !ok
        return EndRaSync("error", result)
    KeepRaPlaytime(id, result)
    ASCS_RaSync["done"] += 1
    if ASCS_RaSync["stop"]
        return EndRaSync("stopped")
    if !ASCS_RaSync["queue"].Length
        return EndRaSync("done")
    SendRaSyncState()
    ASCS_RaSync["waiting"] := true
    SetTimer(RaSyncNext, -ASCS_RaSyncGap)
}

; How it ended: "done" (kept as the last whole sync), "stopped" or "error".
EndRaSync(state, message := "") {
    global ASCS_RaSync, ASCS_RaSyncedAt
    done := ASCS_RaSync["done"], total := ASCS_RaSync["total"]
    ASCS_RaSync := 0
    if (state = "done") {
        ASCS_RaSyncedAt := UnixNow()
        SaveRaPlaytimes()
    }
    WriteLog("RetroAchievements sync " (state = "done" ? "done" : state = "stopped" ? "stopped" : "stopped by an error (" message ")")
        ": " done " of " total " games asked.")
    SendRaSyncMessage(state, done, total, state = "error" ? message : "")
}

SendRaSyncState() {
    global ASCS_RaSync
    RaPlaytimes()
    if !IsObject(ASCS_RaSync)
        return SendRaSyncMessage("idle", 0, 0)
    SendRaSyncMessage(ASCS_RaSync["stop"] ? "stopping" : ASCS_RaSync["state"], ASCS_RaSync["done"], ASCS_RaSync["total"])
}

SendRaSyncMessage(state, done, total, message := "") {
    global ASCS_RaSyncedAt
    SendToFrontend('{"type":"raSync","state":"' state '","done":' done ',"total":' total ',"synced":' ASCS_RaSyncedAt
        ',"message":' JsonQuote(message) '}')
}
