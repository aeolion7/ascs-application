; maestro drive (2.10.0): the probes file for a copy made by `maestro drive`,
; included after isolate-hook.ahk. Never part of the app. Before the page loads
; it adds drive\instrument.js to it; once the page is ready it shows the window
; off-screen without taking focus, runs drive\plan.js with drive\runner.js in
; the page, and carries out what the runner asks for: resize, a screenshot,
; memory, host times, writing results inside the copy, and the end.
; Keep this file ASCII.

global Drive_Folder := A_ScriptDir "\drive"
global Drive_Start := A_TickCount
global Drive_Times := Map()
global Drive_Phase := FileExist(Drive_Folder "\phase.txt") ? Trim(FileRead(Drive_Folder "\phase.txt"), " `t`r`n") : "first"
global Drive_Busy := false
global Drive_BusySince := 0
global Drive_PollLimit := 10000
global Drive_Running := false
global Drive_Written := Map()
global Drive_Width := 2540
global Drive_Height := 1224
SetTimer(Drive_WaitForPage, 100)

; Called by the copy's ASCS.ahk just before it loads the page.
Drive_BeforeNavigate() {
    global ASCS_App
    Drive_Times["webviewMade"] := A_TickCount - Drive_Start
    ; The asynchronous form: waiting for an answer here would stall the start.
    ASCS_App.AddScriptToExecuteOnDocumentCreatedAsync(FileRead(Drive_Folder "\instrument.js", "UTF-8"))
}

Drive_WaitForPage() {
    global ASCS_App, ASCS_PageReady, ASCS_HasShown, Drive_Running
    if (Drive_Running || !IsObject(ASCS_App) || !ASCS_PageReady)
        return
    Drive_Running := true
    SetTimer(Drive_WaitForPage, 0)
    Drive_Times["pageReady"] := A_TickCount - Drive_Start
    Drive_Place(Drive_Width, Drive_Height)
    ASCS_HasShown := true
    ASCS_App.Show("NA")
    SendToFrontend(WindowShownJson())
    Drive_Times["shown"] := A_TickCount - Drive_Start
    script := FileRead(Drive_Folder "\plan.js", "UTF-8") "`n" FileRead(Drive_Folder "\runner.js", "UTF-8")
        . "`nwindow.__maestroDriveRun(" JsonQuote(Drive_Phase) ");"
    ASCS_App.ExecuteScriptAsync(script)
    Isolate_Note("drive", "plan started, phase " Drive_Phase)
    SetTimer(Drive_Poll, 100)
}

; Off-screen to the left, so it never covers anything or takes focus.
Drive_Place(width, height) {
    global ASCS_App
    ASCS_App.Move(-width - 400, 0, width, height)
}

; Script runs asynchronously: a timer can't wait for its answer (it times out),
; so each poll hands the answer to Drive_Took. 2.14.7: a poll whose answer
; hasn't come in Drive_PollLimit ms is noted and polled past, so one lost
; answer can't stop the channel; the requests it took fail by their own
; time limit in instrument.js.
Drive_Poll() {
    global ASCS_App, Drive_Busy, Drive_BusySince, Drive_PollLimit
    if Drive_Busy {
        if (A_TickCount - Drive_BusySince < Drive_PollLimit)
            return
        Isolate_Note("error", "drive: a poll had no answer in " Drive_PollLimit // 1000 " s; polling again")
    }
    Drive_Busy := true
    Drive_BusySince := A_TickCount
    try ASCS_App.ExecuteScriptAsync("window.__maestroDrive ? window.__maestroDrive.take() : 'no recorder'").then(Drive_Took, Drive_Failed)
    catch as err {
        Drive_Busy := false
        Isolate_Note("error", "drive: " err.Message)
    }
}

Drive_Took(raw) {
    global Drive_Busy
    Drive_Busy := false
    text := StrLen(raw) > 2 ? JsonUnescape(SubStr(raw, 2, -1)) : ""
    if (text = "no recorder") {
        Isolate_Note("error", "drive: the page has no recorder")
        SetTimer(Drive_Poll, 0)
        SetTimer(() => ExitApp(1), -500)
        return
    }
    if (text != "") {
        for request in StrSplit(text, "`n")
            try Drive_Handle(request)
            catch as err {
                Isolate_Note("error", "drive: " err.Message (err.Extra != "" ? " (" err.Extra ")" : "") ", in " err.What ", line " err.Line)
                ; Answered all the same, so the plan isn't left waiting.
                parts := StrSplit(request, "`t", , 3)
                if (parts.Length >= 2)
                    try Drive_Reply(parts[1], "error: " err.Message)
            }
    }
}

Drive_Failed(err) {
    global Drive_Busy
    Drive_Busy := false
    Isolate_Note("error", "drive: " (err is Error ? err.Message : String(err)))
}

Drive_Handle(request) {
    global ASCS_App
    parts := StrSplit(request, "`t", , 3)
    if (parts.Length < 3)
        return
    id := parts[1], kind := parts[2], detail := parts[3]
    answer := "ok"
    switch kind {
        case "resize":
            size := StrSplit(detail, ",")
            Drive_Place(Integer(size[1]), Integer(size[2]))
        case "capture":
            return Drive_Capture(id, detail)       ; answers when the picture is written
        case "memory":
            answer := Drive_Memory()
        case "hide":
            HandleClose()                         ; as the close button does
        case "show":
            try %"SetWebViewMemoryLow"%(false)    ; as ShowASCS does, where the version has it
            try ASCS_App.Control.wvc.IsVisible := true    ; after super's hide-page
            ASCS_App.Show("NA")
            SendToFrontend(WindowShownJson())
        case "times":
            answer := ""
            for key, value in Drive_Times
                answer .= (answer = "" ? "" : ",") key "=" value
        case "write":
            answer := Drive_Write(detail)
        case "host":
            answer := Drive_Host(detail)
        case "log":
            Isolate_Note("drive", detail)
        case "done":
            Isolate_Note("drive", "plan " detail)
            FileAppend(detail, Drive_Folder "\done.txt", "UTF-8-RAW")
            ; 2.14.7: a plan can ask to end through Maestro's own Exit, as
            ; the tray menu's Exit does, which saves notes first.
            SetTimer(Drive_ExitAsTray ? () => ExitASCS() : () => ExitApp(0), -500)
        default:
            answer := "unknown request " kind
    }
    Drive_Reply(id, answer)
}

Drive_Reply(id, answer) {
    global ASCS_App
    if (id != "0")
        ASCS_App.ExecuteScriptAsync("window.__maestroDrive.reply(" Integer(id) ", " JsonQuote(answer) ")")
}

; The large pass (2.12.1): a short list of calls a plan may make on AutoHotkey's
; side. Files only inside the copy's data folder, by a plain relative path.
Drive_Host(detail) {
    split := InStr(detail, "|")
    call := split ? SubStr(detail, 1, split - 1) : detail
    rest := split ? SubStr(detail, split + 1) : ""
    ; Tabs and line breaks come encoded (runner.js), % last.
    for code, character in Map("%09", "`t", "%0D", "`r", "%0A", "`n", "%25", "%")
        rest := StrReplace(rest, code, character)
    switch call {
        case "read":
            path := Drive_DataPath(rest)
            if (path = "")
                return "refused"
            return FileExist(path) && !InStr(FileExist(path), "D") ? FileRead(path, "UTF-8") : "<missing>"
        case "list":
            path := Drive_DataPath(rest)
            if (path = "")
                return "refused"
            names := ""
            loop files path "\*", "F"
                names .= (names = "" ? "" : "/") A_LoopFileName
            return names
        case "write":
            bar := InStr(rest, "|")
            path := bar ? Drive_DataPath(SubStr(rest, 1, bar - 1)) : ""
            if (path = "")
                return "refused"
            if FileExist(path)
                FileDelete(path)
            FileAppend(SubStr(rest, bar + 1), path, "UTF-8-RAW")
            return "ok"
        ; The desktops, through Maestro's own functions (the user allowed the
        ; pass to switch the real desktops, 2026-11-20). Numbers are from 1.
        case "desktops":
            return DesktopCount() "," (CurrentDesktop() + 1)
        case "goto":
            return GoToDesktop(Integer(rest) - 1) ? "ok" : "failed"
        case "switch":
            SwitchVirtualDesktop(Integer(rest))
            return CurrentDesktop() + 1
        ; Both act on the window in front, so only while that's the copy's own
        ; test window (2.14.0): a click elsewhere during a pass would otherwise
        ; send one of the user's windows to another desktop.
        case "move":
            if !Drive_TestWindowActive()
                return "refused"
            MoveActiveWindowToDesktop(Integer(rest))
            return CurrentDesktop() + 1
        case "carry":
            if !Drive_TestWindowActive()
                return "refused"
            CarryWindowToAdjacentDesktop(Integer(rest))
            return CurrentDesktop() + 1
        ; Stand-in games (2.14.7): see Drive_Standin. "gamenames" gives the
        ; program names Maestro looks for, as this copy's settings set them.
        case "standin":
            return Drive_Standin(rest)
        case "logsince":
            lines := Drive_LogLines(), text := ""
            loop lines.Length - Drive_LogAtStart
                text .= lines[Drive_LogAtStart + A_Index] "`n"
            return text
        ; 2.20.0: whether the copy's game library has been built since it started.
        case "gamesbuilt":
            return ASCS_GameLibraryBuilt ? "1" : "0"
        case "gamenames":
            names := ""
            for name in ["retroarch", "dolphin", "pcsx2", "pso"]
                names .= (names = "" ? "" : ",") name "=" GameProcessName(name)
            return names
        ; Which Steam game is running (2.14.7): Games.ahk's SteamRunningAppId is
        ; answered here in a drive copy, never from Steam's registry.
        case "steam":
            return Drive_SetSteam(rest)
        ; The Printer module (2.15.0): "on" stands in for its settings, so the
        ; module's ask starts the helper on the copy's recording; "running"
        ; says whether that helper is running now.
        case "printer":
            return Drive_Printer(rest)
        ; As a reload leaves the calendar server (2.14.7): Maestro's exit step,
        ; told it's a reload, leaves it running; then it's taken off, so the
        ; server outlives this run and the next run's start adopts it.
        case "keepcalendar":
            StopCalendarServer("Reload")
            OnExit(StopCalendarServer, 0)
            return "ok"
        ; Maestro's own sounds (the timer's, the show sound) left out for the
        ; rest of the run (2.14.7), so a plan's timer ends without a sound.
        case "quiet":
            return Drive_Quiet()
        case "exitastray":
            return Drive_SetExitAsTray()
        ; The copy's own window minimized and restored (2.14.7), as the taskbar
        ; does it but never activated, so focus stays where it is.
        case "self":
            if (rest != "minimize" && rest != "restore")
                return "refused"
            DllCall("ShowWindow", "Ptr", ASCS_App.Hwnd, "Int", rest = "minimize" ? 7 : 4)    ; SW_SHOWMINNOACTIVE, SW_SHOWNOACTIVATE
            return "ok"
        ; A window of the copy's own to move around, never one of the user's.
        case "window":
            return Drive_TestWindow(rest)
        ; The copy's own log of calls it stopped (launches, volume, media keys).
        case "isolog":
            text := FileExist(A_ScriptDir "\isolate-log.txt") ? FileRead(A_ScriptDir "\isolate-log.txt", "UTF-8") : ""
            lines := StrSplit(text, "`n", "`r")
            out := ""
            for index, line in lines
                if (index > lines.Length - 80 && !InStr(line, "DriveProbe"))
                    out .= line "`n"
            return out
        case "visible":
            return IsDashboardWindowVisible() ? "1" : "0"
        case "notices":
            text := ""
            for notice in ASCS_Notices
                text .= (text = "" ? "" : " | ") notice["text"]
            return text
        case "super":
            return Drive_Super(rest)
    }
    return "unknown call " call
}

; The time now, in ms since 1970 to a tenth: the clock the page reads as
; performance.timeOrigin + performance.now(), so the two can be compared.
Drive_Clock() {
    DllCall("GetSystemTimePreciseAsFileTime", "Int64*", &fileTime := 0)
    return Round((fileTime - 116444736000000000) / 10000, 1)
}

; Super's actions, timed for drive\super.js (2.14.5): each answers the clock
; before and after. Each does what its key does, less what would reach past the
; copy's off-screen window: nothing is activated or moved on screen, and the
; notes window is put off the screen as it opens. App functions are called by
; name, so the hook still loads with a version that lacks one.
global Drive_NotesReady := 0
global Drive_NotesAsked := 0
global Drive_KeptNotes := ""
global Drive_NotesFrames := ""

Drive_Super(what) {
    global ASCS_App, ASCS_NotesWin, ASCS_NotesWinReady, ASCS_AscsSoundMode, Drive_NotesReady, Drive_NotesAsked, Drive_KeptNotes, Drive_NotesFrames, Drive_Window
    ASCS_AscsSoundMode := "off"          ; the copy has your settings: no hide sound while timing
    switch what {
        case "clock":
            return Drive_Clock()
        case "hide":                     ; as Super's tap hides Maestro
            start := Drive_Clock()
            %"HandleClose"%()
            return start "," Drive_Clock()
        case "hide-keep":                ; the same, but WebView2 keeps its caches
            %"HandleClose"%()
            SetTimer(() => %"SetWebViewMemoryLow"%(false), -800)    ; after TellPageWindowHidden lowers them at 400 ms
            return "ok"
        case "hide-page":                ; the same, and WebView2 told the page is hidden (a measurement, 2.14.5)
            %"HandleClose"%()
            SetTimer(Drive_HidePage, -500)                           ; after TellPageWindowHidden at 400 ms
            return "ok"
        case "show":                     ; as ShowASCS shows it, less placing and activating
            start := Drive_Clock()
            try %"SetWebViewMemoryLow"%(false)
            try ASCS_App.Control.wvc.IsVisible := true              ; after hide-page
            ASCS_App.Show("NA")
            SendToFrontend(%"WindowShownJson"%())
            return start "," Drive_Clock()
        case "palette", "recent":        ; Super + Space and Super + M5, with Maestro shown
            start := Drive_Clock()
            SendToFrontend('{"type":"openLauncher","mode":' JsonQuote(what = "recent" ? "games:retroarch" : "") '}')
            return start "," Drive_Clock()
        case "notes-open":               ; Super + G
            Drive_NotesReady := 0
            start := Drive_Clock()
            %"OpenGameNotesWindow"%()
            done := Drive_Clock()
            try ASCS_NotesWin.Move(-3000, 0)
            Drive_NotesAsked := A_TickCount
            SetTimer(Drive_NotesWatch, 10)
            return start "," done
        case "notes-ready":              ; when its page said it was ready, or 0
            return Drive_NotesReady
        case "notes-close":
            start := Drive_Clock()
            %"CloseGameNotesWindow"%()
            return start "," Drive_Clock()
        ; A measurement (2.14.5): the notes window hidden and kept, with its page
        ; told it's hidden, in place of closed; then shown again.
        case "notes-keep":
            win := ASCS_NotesWin
            if !IsObject(win)
                return "none"
            start := Drive_Clock()
            ASCS_NotesWin := ""
            ASCS_NotesWinReady := false
            win.Hide()
            try win.Control.wvc.IsVisible := false
            try win.MemoryUsageTargetLevel := 1
            Drive_KeptNotes := win
            return start "," Drive_Clock()
        case "notes-arm":                ; the kept page notes its next frames, on the shared clock
            if !IsObject(Drive_KeptNotes)
                return "none"
            Drive_KeptNotes.ExecuteScriptAsync("window.__driveFrames = []; (function tick() { requestAnimationFrame(() => { window.__driveFrames.push(performance.timeOrigin + performance.now()); if (window.__driveFrames.length < 5) tick(); }); })();")
            return "ok"
        case "notes-unkeep":             ; Super + G again
            win := Drive_KeptNotes
            if !IsObject(win)
                return "none"
            Drive_KeptNotes := ""
            start := Drive_Clock()
            try win.MemoryUsageTargetLevel := 0
            try win.Control.wvc.IsVisible := true
            win.Show("NA")
            ASCS_NotesWin := win
            ASCS_NotesWinReady := true
            return start "," Drive_Clock()
        case "notes-frames":             ; asks for the frames it noted; notes-frames-read has them
            Drive_NotesFrames := ""
            if IsObject(ASCS_NotesWin)
                ASCS_NotesWin.ExecuteScriptAsync("JSON.stringify(window.__driveFrames || [])").then(Drive_NotesFramesTook)
            return "ok"
        case "notes-frames-read":
            return Drive_NotesFrames
        case "renderers":                ; the copy's WebView2 page processes, as pid:private MB joined by /
            profile := A_ScriptDir "\data\WebView2"
            list := ""
            for process in ComObjGet("winmgmts:").ExecQuery("SELECT ProcessId, CommandLine, PrivatePageCount FROM Win32_Process WHERE Name = 'msedgewebview2.exe'") {
                commandLine := ""
                try commandLine := String(process.CommandLine)
                if InStr(commandLine, profile) && InStr(commandLine, "--type=renderer")
                    list .= (list = "" ? "" : "/") process.ProcessId ":" Round(Number(process.PrivatePageCount) / 1048576, 1)
            }
            return list
        case "save":                     ; Super + S, into the copy's data
            start := Drive_Clock()
            %"SaveWorkspace"%()
            return start "," Drive_Clock()
        case "chord":                    ; the check every Super chord waits on: ms per call
            start := Drive_Clock()
            loop 1000
                %"SuperChordAllowed"%()
            return Round((Drive_Clock() - start) / 1000, 4)
        ; For drive\moves.js: Super + arrows on the drive's own test window
        ; only, timed until it has moved or changed state (2 s at most).
        case "move-left", "move-right", "move-up", "move-down", "move-topleft", "move-righttop":
            if !Drive_TestWindowActive()
                return "refused"
            ; Watched from before the call: a move made within it (Up, then Left)
            ; is seen during its own waits, which let timers run.
            Drive_WatchFrom()
            start := Drive_Clock()
            switch what {
                case "move-left": %"HandleHorizontalWindowShortcut"%(-1)
                case "move-right": %"HandleHorizontalWindowShortcut"%(1)
                case "move-up": %"HandleWindowDirection"%("up")
                case "move-down": %"HandleWindowDirection"%("down")
                case "move-topleft":             ; Up, then Left within its 150 ms
                    %"HandleWindowDirection"%("up")
                    %"HandleWindowDirection"%("left")
                case "move-righttop":            ; Right, then Up within its 150 ms
                    %"HandleWindowDirection"%("right")
                    %"HandleWindowDirection"%("up")
            }
            return start "," Drive_Clock()
        case "move-result":              ; when it moved, or 0
            return Drive_WatchSeen("moved")
        case "watch-result":             ; when it moved, became active, the desktop changed, and it last moved; 0 for none
            return Drive_WatchSeen("moved") "," Drive_WatchSeen("active") "," Drive_WatchSeen("desktop") "," Drive_WatchSeen("settled")
        ; Super + Shift + Down and Up (2.14.5), on the test window only: minimized
        ; as a group of its own, or as any minimize is, then brought back, but
        ; only when what would come back is the test window alone.
        case "minimize-group":
            if !Drive_TestWindowActive()
                return "refused"
            Drive_WatchFrom()
            start := Drive_Clock()
            count := %"MinimizeWindowsAsGroup"%([Drive_Window.Hwnd])
            return start "," Drive_Clock() "," count
        case "bringback":
            if !Drive_Window || !Drive_BringsBackTestWindow()
                return "refused"
            Drive_WatchFrom()
            start := Drive_Clock()
            %"BringBackMinimized"%()
            return start "," Drive_Clock()
        ; Window commands that wait on AutoHotkey's pause (2.14.5), on the test
        ; window only: Super + Shift + Left or Right, Super + R placing a window,
        ; a minimized window chosen in the palette, and Ctrl + Super + Left or
        ; Right carrying the window to the next desktop.
        case "monitor-left", "monitor-right":
            if !Drive_TestWindowActive()
                return "refused"
            if (MonitorGetCount() < 2)
                return "one monitor"
            Drive_WatchFrom()
            start := Drive_Clock()
            %"MoveActiveWindowToAdjacentMonitor"%(what = "monitor-left" ? -1 : 1)
            return start "," Drive_Clock()
        case "arrange-a", "arrange-b":   ; two places in turn, so it moves each time
            if !Drive_TestWindowActive()
                return "refused"
            record := Map("monitor", MonitorGetPrimary(), "x", what = "arrange-a" ? 0.1 : 0.4, "y", 0.15,
                "width", 0.25, "height", 0.3, "maximized", false)
            Drive_WatchFrom()
            start := Drive_Clock()
            %"PlaceWorkspaceWindow"%(Drive_Window.Hwnd, record)
            return start "," Drive_Clock()
        case "palette-focus":            ; the test window, minimized first (window|minimize)
            if !Drive_Window || WinGetMinMax("ahk_id " Drive_Window.Hwnd) != -1
                return "refused"
            Drive_WatchFrom()
            start := Drive_Clock()
            %"FocusWindowFromPalette"%(String(Drive_Window.Hwnd))
            return start "," Drive_Clock()
        case "carry-left", "carry-right":
            if !Drive_TestWindowActive()
                return "refused"
            Drive_WatchFrom()
            start := Drive_Clock()
            %"CarryWindowToAdjacentDesktop"%(what = "carry-left" ? -1 : 1)
            return start "," Drive_Clock() "," (CurrentDesktop() + 1)
    }
    ; Super + a number: the desktop switched, timed until Windows reports it.
    if RegExMatch(what, "^desktop-([1-9])$", &match) {
        ; Not named number: names ignore case, so that local would hide Number().
        desktop := Integer(match[1])
        start := Drive_Clock()
        %"SwitchVirtualDesktop"%(desktop)
        done := Drive_Clock()
        deadline := A_TickCount + 2000
        while (CurrentDesktop() != desktop - 1 && A_TickCount < deadline)
            Sleep(5)
        return start "," done "," (CurrentDesktop() = desktop - 1 ? Drive_Clock() : 0)
    }
    return "unknown super action " what
}

; What the watch saw of the test window, on the shared clock (0 until seen):
; when it moved or changed state, when it became active after being inactive,
; and when the current desktop changed. Watched every 5 ms for 2 s.
global Drive_Watch := Map("from", "", "moved", 0, "active", 0, "desktop", 0, "wasActive", false, "fromDesktop", -1, "asked", 0)

Drive_WatchFrom() {
    global Drive_Watch, Drive_Window
    place := Drive_TestWindowPlace()
    Drive_Watch := Map("from", place, "last", place, "moved", 0, "settled", 0, "active", 0, "desktop", 0,
        "wasActive", Drive_TestWindowActive(), "fromDesktop", CurrentDesktop(), "asked", A_TickCount)
    SetTimer(Drive_MoveWatch, 5)
}

Drive_WatchSeen(what) {
    global Drive_Watch
    return Drive_Watch[what]
}

; Where the test window is and whether it's maximized or minimized.
Drive_TestWindowPlace() {
    global Drive_Window
    WinGetPos(&x, &y, &width, &height, "ahk_id " Drive_Window.Hwnd)
    return x "," y "," width "," height "," WinGetMinMax("ahk_id " Drive_Window.Hwnd)
}

Drive_MoveWatch() {
    global Drive_Watch
    place := ""
    try place := Drive_TestWindowPlace()
    if (!Drive_Watch["moved"] && place != "" && place != Drive_Watch["from"])
        Drive_Watch["moved"] := Drive_Clock()
    if (place != "" && place != Drive_Watch["last"]) {      ; the latest change: a half, then its quarter
        Drive_Watch["last"] := place
        Drive_Watch["settled"] := Drive_Clock()
    }
    active := Drive_TestWindowActive()
    if !active
        Drive_Watch["wasActive"] := false
    else if (!Drive_Watch["active"] && !Drive_Watch["wasActive"])
        Drive_Watch["active"] := Drive_Clock()
    if (!Drive_Watch["desktop"] && CurrentDesktop() != Drive_Watch["fromDesktop"])
        Drive_Watch["desktop"] := Drive_Clock()
    if (A_TickCount - Drive_Watch["asked"] > 2000)
        SetTimer(Drive_MoveWatch, 0)
}

; Whether Super + Shift + Up would bring back the test window and nothing else:
; the newest noted group is just it, and it's minimized. The list is looked up
; by name, so the hook still loads with a version that has none.
Drive_BringsBackTestWindow() {
    global Drive_Window
    try groups := %"ASCS_MinimizedGroups"%
    catch
        return false
    if !groups.Length
        return false
    newest := groups[groups.Length]
    return newest.Length = 1 && newest[1] = Drive_Window.Hwnd && WinGetMinMax("ahk_id " Drive_Window.Hwnd) = -1
}

; super's hide-page, half a second after the hide.
Drive_HidePage() {
    global ASCS_App
    if !DllCall("IsWindowVisible", "Ptr", ASCS_App.Hwnd, "Int")
        try ASCS_App.Control.wvc.IsVisible := false
}

Drive_NotesFramesTook(raw) {
    global Drive_NotesFrames
    Drive_NotesFrames := StrLen(raw) > 2 ? JsonUnescape(SubStr(raw, 2, -1)) : ""
}

Drive_NotesWatch() {
    global ASCS_NotesWinReady, Drive_NotesReady, Drive_NotesAsked
    ready := false
    try ready := ASCS_NotesWinReady
    if ready
        Drive_NotesReady := Drive_Clock()
    if (ready || A_TickCount - Drive_NotesAsked > 10000)
        SetTimer(Drive_NotesWatch, 0)
}

global Drive_Window := 0
global Drive_OtherWindow := 0
global Drive_SteamAppId := ""
; Maestro's log as this copy started (2.14.7), before its calendar timer, so
; "logsince" gives what this start wrote and nothing from the run before.
global Drive_LogAtStart := Drive_LogLines().Length

Drive_LogLines() {
    try return StrSplit(FileRead(A_ScriptDir "\data\ASCS_Log.txt", "UTF-8"), "`n", "`r")
    return []
}

; In a drive copy, Games.ahk's own SteamRunningAppId is renamed (maestro drive,
; 2.14.7), so Maestro asks here which Steam game is running.
SteamRunningAppId() => Drive_SteamAppId

; In a drive copy, Printer.ahk's settings check and helper command are renamed
; (maestro drive, 2.15.0), so they're answered here: off, as a copy without a
; printer is; on, the helper plays drive\printer-replay.jsonl, a recording
; maestro drive copies in, at its own pace. Isolate_MayRun lets the copy run
; the helper only so.
global Drive_PrinterOn := false

PrinterSetupProblem() => Drive_PrinterOn ? "" : Drive_PrinterSetupProblemLive()

PrinterHelperCommand(python) {
    return '"' python '" -I "' A_ScriptDir '\lib\printer_status.py" --replay "' A_ScriptDir '\drive\printer-replay.jsonl" --out "'
        . PrinterStatusFile() '" --parent ' ProcessExist() ' --lease "' PrinterLeaseFile() '"'
}

Drive_Printer(what) {
    global Drive_PrinterOn
    if (what = "on" || what = "off") {
        Drive_PrinterOn := what = "on"
        return "ok"
    }
    if (what = "running")
        return PrinterHelperRunning() ? 1 : 0
    return "refused"
}

global Drive_ExitAsTray := false

Drive_SetExitAsTray() {
    global Drive_ExitAsTray
    Drive_ExitAsTray := true
    return "ok"
}

Drive_Quiet() {
    global ASCS_AscsSoundFiles
    for kind in [ASCS_AscsSoundFiles*]
        ASCS_AscsSoundFiles[kind] := ""
    return "ok"
}

Drive_SetSteam(id) {
    global Drive_SteamAppId
    if !RegExMatch(id, "^\d{0,10}$")
        return "refused"
    Drive_SteamAppId := id
    return "ok"
}

; A stand-in game (2.14.7): a copy of AutoHotkey under the game's program name
; in the copy's drive\standins, running a script there that shows an
; off-screen window titled like the game and never takes focus, so Maestro
; finds the game running. "start|<name.exe>|<title>" or "stop|<name.exe>";
; stop closes only stand-ins, never a real program of that name.
Drive_Standin(detail) {
    parts := StrSplit(detail, "|")
    what := parts[1], name := parts.Length >= 2 ? parts[2] : ""
    if !RegExMatch(name, "i)^[A-Za-z0-9][A-Za-z0-9._-]{0,60}\.exe$")
        return "refused"
    folder := A_ScriptDir "\drive\standins"
    switch what {
        case "start":
            title := parts.Length >= 3 ? parts[3] : SubStr(name, 1, -4)
            if RegExMatch(title, "[`"``\x00-\x1F]")
                return "refused"
            DirCreate(folder)
            exe := folder "\" name
            if !FileExist(exe)
                FileCopy(A_AhkPath, exe)
            script := folder "\" SubStr(name, 1, -4) ".ahk"
            if FileExist(script)
                FileDelete(script)
            FileAppend("#SingleInstance Off`n#NoTrayIcon`nPersistent`n"
                . "window := Gui(`"+ToolWindow -Caption`", `"" title "`")`n"
                . "window.Show(`"x-4000 y-4000 w240 h120 NoActivate`")`n"
                . "SetTimer(() => ExitApp(), -900000)`n", script, "UTF-8")
            Run('"' exe '" "' script '"', folder, , &pid)
            return pid ? pid : "failed"
        case "stop":
            stopped := 0
            for process in ComObjGet("winmgmts:").ExecQuery("Select ProcessId, ExecutablePath from Win32_Process where Name='" name "'") {
                path := ""
                try path := String(process.ExecutablePath)
                if (SubStr(path, 1, StrLen(folder) + 1) = folder "\") {
                    ProcessClose(process.ProcessId)
                    stopped++
                }
            }
            return stopped
    }
    return "unknown"
}

Drive_TestWindowActive() {
    global Drive_Window
    return Drive_Window && WinActive("ahk_id " Drive_Window.Hwnd) ? true : false
}

Drive_TestWindow(what) {
    global Drive_Window, Drive_OtherWindow
    switch what {
        case "open":
            ; Made afresh each time, so it opens on the desktop shown now.
            if Drive_Window
                Drive_Window.Destroy()
            Drive_Window := Gui("+Resize", "Maestro drive test window")
            Drive_Window.Add("Text", "w300", "A window for maestro drive's desktop checks.")
            Drive_Window.Show("x200 y200 w420 h200")
            try WinActivate("ahk_id " Drive_Window.Hwnd)
            WinWaitActive("ahk_id " Drive_Window.Hwnd, , 2)
            return Drive_Window.Hwnd
        case "state":
            if !Drive_Window
                return "none"
            previous := A_DetectHiddenWindows
            DetectHiddenWindows(true)
            active := WinActive("ahk_id " Drive_Window.Hwnd) ? 1 : 0
            DetectHiddenWindows(previous)
            return "desktop=" (WindowDesktop(Drive_Window.Hwnd) + 1) ",active=" active
        case "activate":
            return Drive_Window && ActivateWindow(Drive_Window.Hwnd) ? "ok" : "failed"
        case "focusother":
            ; Another window of the copy's own in front, so the test window isn't
            ; active. Until 2.14.6 this was the taskbar, which can't be put in
            ; front while it's hidden, and the test window stayed active.
            Drive_TestWindowClose(&Drive_OtherWindow)
            Drive_OtherWindow := Gui("", "Maestro drive other window")
            Drive_OtherWindow.Add("Text", "w260", "In front so the test window isn't.")
            Drive_OtherWindow.Show("x660 y200 w300 h120")
            try WinActivate("ahk_id " Drive_OtherWindow.Hwnd)
            WinWaitActive("ahk_id " Drive_OtherWindow.Hwnd, , 2)
            return Drive_TestWindowActive() ? "failed" : "ok"
        case "minimize":
            if !Drive_Window
                return "none"
            WinMinimize("ahk_id " Drive_Window.Hwnd)
            return "ok"
        case "place":                    ; x,y,width,height,min-max
            return Drive_Window ? Drive_TestWindowPlace() : "none"
        case "close":
            Drive_TestWindowClose(&Drive_Window)
            Drive_TestWindowClose(&Drive_OtherWindow)
            return "ok"
    }
    return "unknown"
}

Drive_TestWindowClose(&window) {
    if window
        window.Destroy()
    window := 0
}

; A path inside the copy's data folder: letters, digits, spaces and ._- in each
; part, parts joined by \ or /, never .. or a drive.
Drive_DataPath(relative) {
    relative := StrReplace(relative, "/", "\")
    if (relative = "" || InStr(relative, "..") || InStr(relative, ":") || SubStr(relative, 1, 1) = "\")
        return ""
    for part in StrSplit(relative, "\")
        if !RegExMatch(part, "^[A-Za-z0-9 ._()-]{1,120}$")
            return ""
    return A_ScriptDir "\data\" relative
}

; Only plain names, written inside the copy's drive folder.
Drive_SafeName(name) => RegExMatch(name, "^[A-Za-z0-9][A-Za-z0-9._-]{0,80}$") && !InStr(name, "..")

Drive_Write(detail) {
    split := InStr(detail, "|")
    name := SubStr(detail, 1, split - 1)
    if (!split || !Drive_SafeName(name))
        return "refused"
    target := Drive_Folder "\" name
    if !Drive_Written.Has(name) {
        Drive_Written[name] := true
        if FileExist(target)
            FileDelete(target)
    }
    FileAppend(SubStr(detail, split + 1), target, "UTF-8-RAW")
    return "ok"
}

; The page as WebView2 draws it, as a PNG in drive\shots.
Drive_Capture(id, name) {
    global ASCS_App
    if !Drive_SafeName(name)
        return Drive_Reply(id, "refused")
    DirCreate(Drive_Folder "\shots")
    target := Drive_Folder "\shots\" name ".png"
    stream := 0
    ; STGM_CREATE | STGM_WRITE, FILE_ATTRIBUTE_NORMAL, create
    result := DllCall("shlwapi\SHCreateStreamOnFileEx", "WStr", target, "UInt", 0x1001, "UInt", 0x80, "Int", 1, "Ptr", 0, "Ptr*", &stream, "Int")
    if (result != 0 || !stream)
        return Drive_Reply(id, "no stream: " result)
    done := (outcome) => (ObjRelease(stream), Drive_Reply(id, outcome))
    try ASCS_App.CapturePreviewAsync(0, stream).then((*) => done("ok"), (err) => done("failed"))
    catch as err
        done("failed: " err.Message)
}

; This copy's AutoHotkey and its WebView2 processes: MB working and private,
; how many processes, and CPU ms used so far by all of them and by AutoHotkey.
Drive_Memory() {
    own := ProcessExist()
    profile := A_ScriptDir "\data\WebView2"
    working := 0, privateBytes := 0, count := 0, cpu := 0, cpuOwn := 0
    for process in ComObjGet("winmgmts:").ExecQuery("SELECT ProcessId, CommandLine, WorkingSetSize, PrivatePageCount, KernelModeTime, UserModeTime FROM Win32_Process WHERE Name = 'msedgewebview2.exe' OR ProcessId = " own) {
        commandLine := ""
        try commandLine := String(process.CommandLine)
        if (process.ProcessId != own && !InStr(commandLine, profile))
            continue
        working += Number(process.WorkingSetSize)
        privateBytes += Number(process.PrivatePageCount)
        busy := (Number(process.KernelModeTime) + Number(process.UserModeTime)) / 10000   ; 100 ns units
        cpu += busy
        if (process.ProcessId = own)
            cpuOwn += busy
        count++
    }
    return Round(working / 1048576, 1) "," Round(privateBytes / 1048576, 1) "," count "," Round(cpu) "," Round(cpuOwn)
}
