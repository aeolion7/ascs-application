; ==========================================
; THE PLAY LOG (2.20.0)
; ==========================================
; Maestro's own record of play. Now Playing's look every 10 seconds
; (CurrentlyPlaying) sees each session; one is written to data\play-log.txt
; when it ends (the line's form is PlayLogLine's, in ASCS.Core.ahk). Those
; still running are kept in data\play-log-open.txt, at once when they change
; and otherwise at most once a minute, so a reload carries them on and a crash
; loses at most a minute of one. It gives Dolphin's games their dates and the
; activity chart its days. Nothing in it leaves this PC.

PlayLogPath() {
    global ASCS_DataDir
    return ASCS_DataDir "\play-log.txt"
}

PlayLogOpenPath() {
    global ASCS_DataDir
    return ASCS_DataDir "\play-log-open.txt"
}

; A finished session, ended at `finish`. 1 if it was written, else 0 (too
; short, no game, or the file couldn't be written, which is logged).
WritePlaySession(session, finish) {
    line := PlayLogLine(session["since"], finish, session["emulator"], session["logId"], session["title"])
    if (line = "")
        return 0
    try {
        FileAppend(line "`n", PlayLogPath(), "UTF-8-RAW")
        return 1
    } catch as err {
        WriteLog("Play log: a session wasn't written: " err.Message)
        return 0
    }
}

; The sessions running, kept when they've changed, else at most once a minute
; while one runs. With none running the file goes.
SavePlaySessionsOpen(changed) {
    global ASCS_PlaySessions, ASCS_PlayLogOpenAt
    if !changed && (!ASCS_PlaySessions.Count || A_TickCount - ASCS_PlayLogOpenAt < 60000)
        return
    ASCS_PlayLogOpenAt := A_TickCount
    path := PlayLogOpenPath()
    try {
        text := PlayLogOpenText(ASCS_PlaySessions, UnixNow())
        if (text = "") {
            if FileExist(path)
                FileDelete(path)
            return
        }
        try FileDelete(path ".tmp")
        FileAppend(text, path ".tmp", "UTF-8-RAW")
        FileMove(path ".tmp", path, 1)
    } catch as err
        WriteLog("Play log: the running sessions weren't kept: " err.Message)
}

ReadPlaySessionsOpen() {
    path := PlayLogOpenPath()
    try return FileExist(path) ? ParsePlayLogOpen(FileRead(path, "UTF-8")) : Map()
    catch as err {
        WriteLog("Play log: the running sessions weren't read: " err.Message)
        return Map()
    }
}

; The log's sessions ending at `since` or later; none if it can't be read.
ReadPlayLog(since := 0) {
    path := PlayLogPath()
    try return FileExist(path) ? ParsePlayLog(FileRead(path, "UTF-8"), since) : []
    catch as err {
        WriteLog("Play log: not read: " err.Message)
        return []
    }
}

; For the activity chart: the sessions of the last 15 days, those running
; included (ended now), and when the log began. The page splits them by day.
SendPlayLog() {
    global ASCS_PlaySessions
    now := UnixNow()
    all := ReadPlayLog()
    first := 0
    json := ""
    kept := 0
    from := now - 15 * 86400
    add(start, finish, emulator, title) {
        json .= (json = "" ? "" : ",") "[" start "," finish "," JsonQuote(emulator) "," JsonQuote(title) "]"
    }
    ; Newest first, up to 2000. Lines are mostly in the order sessions ended;
    ; one closed at a start-up can come later, so none is taken as the last.
    loop all.Length {
        session := all[all.Length - A_Index + 1]
        first := first ? Min(first, session["start"]) : session["start"]
        if (session["end"] >= from && kept < 2000) {
            kept++
            add(session["start"], session["end"], session["emulator"], session["title"])
        }
    }
    for source, session in ASCS_PlaySessions
        if (session["title"] != "" && now - session["since"] >= 60) {
            add(session["since"], now, session["emulator"], session["title"])
            first := first ? Min(first, session["since"]) : session["since"]
        }
    SendToFrontend('{"type":"playLog","now":' now ',"first":' first ',"sessions":[' json ']}')
}
