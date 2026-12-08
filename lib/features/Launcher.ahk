; ==========================================
; APPLICATION LAUNCHER
; ==========================================

; 2.16.0: a launch waits up to 30 s for its window (8 s before, which an app
; starting cold just after sign-in could take longer than), and while it waits
; it isn't started again: a second press brings the window forward when it's
; up. A window Windows won't bring forward is tried again, three times in all.
global ASCS_LaunchesPending := Map()        ; target -> when its wait ends
global ASCS_LaunchWait := 30000

RunAndActivate(target, fallbackWindow := "") {
    global ASCS_LaunchesPending, ASCS_LaunchWait
    if LaunchPending(ASCS_LaunchesPending, target, A_TickCount)
        return true
    foregroundAtLaunch := DllCall("GetForegroundWindow", "Ptr")
    pid := 0
    Run(target,,, &pid)

    if (!pid && fallbackWindow = "") {
        WriteLog("Launched application did not provide a process ID: " target)
        return false
    }

    deadline := A_TickCount + ASCS_LaunchWait
    ASCS_LaunchesPending[target] := deadline
    SetTimer(WaitForApplicationWindow.Bind(pid, fallbackWindow, foregroundAtLaunch, deadline, target, 1), -100)
    return true
}

WaitForApplicationWindow(
    pid,
    fallbackWindow,
    foregroundAtLaunch,
    deadline,
    target,
    tries,
    *
) {
    global ASCS_LaunchesPending
    hwnd := LaunchedWindow(pid, fallbackWindow)
    if !hwnd {
        if (A_TickCount >= deadline) {
            ASCS_LaunchesPending.Delete(target)
            WriteLog("Launched application window did not appear: " target)
            return
        }
        SetTimer(WaitForApplicationWindow.Bind(pid, fallbackWindow, foregroundAtLaunch, deadline, target, tries), -100)
        return
    }
    try {
        if IsCloakedByShell(hwnd)
            ActivateLaunchedElsewhere(hwnd, foregroundAtLaunch)
        else
            ActivateLaunchedWindow("ahk_id " hwnd, foregroundAtLaunch)
    } catch as err {
        if LaunchRetry(tries, A_TickCount, deadline) {
            ; Judged against the window in front now, which a desktop switch
            ; changes; a failure on this desktop throws only while it's unchanged.
            SetTimer(WaitForApplicationWindow.Bind(pid, fallbackWindow, DllCall("GetForegroundWindow", "Ptr"), deadline, target, tries + 1), -250)
            return
        }
        WriteLog("Launched application activation failed: " target " | " err.Message)
    }
    ASCS_LaunchesPending.Delete(target)
}

; A launch's window (2.17.0), by its process, else by the window named; 0
; until there is one. Hidden windows are looked at too: AutoHotkey counts a
; window on another desktop as hidden, so one opened there (Vivaldi puts its
; window back on the desktop it was on) was never found and the wait ran out.
LaunchedWindow(pid, fallbackWindow) {
    for criteria in [pid ? "ahk_pid " pid : "", fallbackWindow] {
        if (criteria = "")
            continue
        previous := A_DetectHiddenWindows
        DetectHiddenWindows(true)
        try {
            windows := WinGetList(criteria)
        } finally {
            DetectHiddenWindows(previous)
        }
        shown := []
        for hwnd in windows
            if DllCall("IsWindowVisible", "Ptr", hwnd, "Int")
                shown.Push(hwnd)
        main := Map()
        for hwnd in MainAppWindows(shown)
            main[hwnd] := true
        entries := []
        for hwnd in shown
            entries.Push(Map("hwnd", hwnd, "visible", true, "cloak", WindowCloak(hwnd), "main", main.Has(hwnd)))
        if (found := PickLaunchedWindow(entries))
            return found
    }
    return 0
}

GetExplorerWindows() {
    previousDetectHidden := A_DetectHiddenWindows
    try {
        DetectHiddenWindows(true)
        windows := []
        seen := Map()
        for className in ["CabinetWClass", "ExploreWClass"] {
            for hwnd in WinGetList("ahk_class " className) {
                if !seen.Has(hwnd) && DllCall("IsWindowVisible", "Ptr", hwnd, "Int") {
                    seen[hwnd] := true
                    windows.Push(hwnd)
                }
            }
        }
    } finally {
        DetectHiddenWindows(previousDetectHidden)
    }

    return windows
}

GetTerminalWindows() {
    previousDetectHidden := A_DetectHiddenWindows
    try {
        DetectHiddenWindows(true)
        windows := []
        for hwnd in WinGetList("ahk_exe WindowsTerminal.exe") {
            if DllCall("IsWindowVisible", "Ptr", hwnd, "Int")
                windows.Push(hwnd)
        }
    } finally {
        DetectHiddenWindows(previousDetectHidden)
    }

    return windows
}

FocusExistingApplication(windows, applicationName) => FocusAppWindow(windows, applicationName)

RunAndActivateExplorer(
    target,
    openRequestedFolder := false,
    forceNew := false
) {
    foregroundAtLaunch := DllCall("GetForegroundWindow", "Ptr")
    existingWindows := Map()
    existingExplorerWindows := GetExplorerWindows()
    for hwnd in existingExplorerWindows
        existingWindows[hwnd] := true

    if (existingExplorerWindows.Length && !openRequestedFolder && !forceNew
        && FocusExistingApplication(existingExplorerWindows, "File Explorer"))
        return true

    Run(target)
    deadline := A_TickCount + 8000
    SetTimer(
        WaitForExplorerWindow.Bind(
            existingWindows,
            foregroundAtLaunch,
            deadline,
            target,
            forceNew
        ),
        -100
    )
    return true
}

WaitForExplorerWindow(
    existingWindows,
    foregroundAtLaunch,
    deadline,
    target,
    forceNew,
    *
) {
    try {
        windows := GetExplorerWindows()
        for hwnd in windows {
            if !existingWindows.Has(hwnd) {
                ActivateExplorerWindow(hwnd, foregroundAtLaunch)
                return
            }
        }

        if (A_TickCount >= deadline) {
            if (windows.Length && !forceNew) {
                ActivateExplorerWindow(windows[1], foregroundAtLaunch)
            } else {
                WriteLog("File Explorer window did not appear: " target)
            }
            return
        }

        SetTimer(
            WaitForExplorerWindow.Bind(
                existingWindows,
                foregroundAtLaunch,
                deadline,
                target,
                forceNew
            ),
            -100
        )
    } catch as err {
        WriteLog("File Explorer activation failed: " target " | " err.Message)
    }
}

WaitForNewTerminalWindow(
    existingWindows,
    foregroundAtLaunch,
    deadline,
    *
) {
    try {
        for hwnd in GetTerminalWindows() {
            if !existingWindows.Has(hwnd) {
                ActivateLaunchedWindow(
                    "ahk_id " hwnd,
                    foregroundAtLaunch
                )
                return
            }
        }

        if (A_TickCount >= deadline) {
            WriteLog("New Windows Terminal window did not appear.")
            return
        }

        SetTimer(
            WaitForNewTerminalWindow.Bind(
                existingWindows,
                foregroundAtLaunch,
                deadline
            ),
            -100
        )
    } catch as err {
        WriteLog("New Windows Terminal activation failed: " err.Message)
    }
}

ActivateExplorerWindow(hwnd, foregroundAtLaunch) {
    window := "ahk_id " hwnd
    ActivateLaunchedWindow(window, foregroundAtLaunch)
}

ActivateLaunchedWindow(window, foregroundAtLaunch) {
    if WinActive(window)
        return true

    if (DllCall("GetForegroundWindow", "Ptr") != foregroundAtLaunch)
        return false

    WinActivate(window)
    if WinWaitActive(window,, 1)
        return true

    if (DllCall("GetForegroundWindow", "Ptr") != foregroundAtLaunch)
        return false

    throw Error("Window could not be activated: " window)
}

; A launched window that opened on another desktop (2.17.0): Maestro goes
; there, as a second press would, unless something else came forward since
; the press. Throws when it can't, so the wait tries again.
ActivateLaunchedElsewhere(hwnd, foregroundAtLaunch) {
    if (DllCall("GetForegroundWindow", "Ptr") != foregroundAtLaunch)
        return false
    if ActivateWindow(hwnd)
        return true
    throw Error("Window on another desktop could not be brought forward: ahk_id " hwnd)
}

; Super+C (default letter): Claude's quick-entry prompt. With the Claude
; desktop app running, ASCS presses its quick-entry shortcut and checks that
; a Claude window came forward; if none did, or Claude isn't running, or no
; shortcut is set, it starts the app, which brings its window forward. The
; app is matched by its window class as well as its process name, so the
; Claude Code command-line tool (also claude.exe) is never mistaken for it.
; What goes wrong is said in a notice (2.16.0: a dialog before, but for a
; routine's step), as LaunchVivaldi.
LaunchClaude(thisHotkey := "", *) {
    global ASCS_ClaudeShortcut
    global ASCS_ClaudeAppId

    DetectHiddenWindows(true)
    running := WinExist("ahk_class Chrome_WidgetWin_1 ahk_exe Claude.exe")
    DetectHiddenWindows(false)

    if (running && ASCS_ClaudeShortcut["send"] != "") {
        Send(ASCS_ClaudeShortcut["send"])
        if WinWaitActive("ahk_exe Claude.exe",, 1.5) {
            RecordActivity("launch", "Claude quick entry")
            return
        }
        WriteLog("Claude quick entry did not appear after " ASCS_ClaudeShortcut["display"] "; opening the app instead.")
    }
    try {
        Run("shell:AppsFolder\" ASCS_ClaudeAppId)
        RecordActivity("launch", "Claude")
    } catch as err {
        WriteLog("Claude launch failed: " err.Message)
        RecordActivity("error", "Claude: " err.Message)
        ShowNotice("Unable to open Claude. Is the Claude desktop app installed?")
    }
}

LaunchCommand(command, thisHotkey := "", forceNew := false, *) {
    static labels := Map(
        "explorer", "File Explorer", "vivaldi", "Vivaldi",
        "terminal", "Windows Terminal", "calculator", "Calculator",
        "taskmanager", "Task Manager", "settings", "Windows Settings",
        "downloads", "Downloads", "projects", "Documents",
        "snipping", "Snipping Tool", "lock", "Lock workstation",
        "mute", "Toggle mute"
    )
    userProfile := EnvGet("USERPROFILE")
    if (
        !forceNew
        && (command = "terminal" || command = "explorer")
        && (thisHotkey != "")
        && GetKeyState("Shift", "P")
    )
        forceNew := true

    try {
        switch command {
            case "explorer":
                RunAndActivateExplorer(
                    ; Always a new window, at the "Open File Explorer to" setting;
                    ; /n would ignore that setting and open Documents.
                    "explorer.exe",
                    false,
                    forceNew
                )

            case "vivaldi":
                LaunchVivaldi()

            case "terminal":
                if forceNew {
                    existingWindows := Map()
                    for hwnd in GetTerminalWindows()
                        existingWindows[hwnd] := true
                    foregroundAtLaunch := DllCall("GetForegroundWindow", "Ptr")
                    Run("wt.exe -w new")
                    SetTimer(
                        WaitForNewTerminalWindow.Bind(
                            existingWindows,
                            foregroundAtLaunch,
                            A_TickCount + 8000
                        ),
                        -100
                    )
                } else {
                    if !FocusExistingApplication(GetTerminalWindows(), "Windows Terminal")
                        RunAndActivate(
                            "wt.exe",
                            "ahk_exe WindowsTerminal.exe"
                        )
                }

            case "calculator":
                RunAndActivate("calc.exe", "Calculator")

            case "taskmanager":
                RunAndActivate("taskmgr.exe", "ahk_exe Taskmgr.exe")

            case "settings":
                RunAndActivate("ms-settings:", "ahk_exe SystemSettings.exe")

            case "downloads":
                RunAndActivateExplorer(
                    'explorer.exe "' userProfile '\Downloads"',
                    true
                )

            case "projects":
                RunAndActivateExplorer(
                    'explorer.exe "' userProfile '\Documents"',
                    true
                )

            case "snipping":
                LaunchSnipping()

            case "lock":
                DllCall("LockWorkStation")

            case "mute":
                SoundSetMute(!SoundGetMute())
        }
        if (command != "vivaldi" && labels.Has(command))
            RecordActivity("launch", (forceNew ? "New window: " : "") labels[command])

    } catch as err {
        WriteLog("Launch failed: " command " | " err.Message)
        RecordActivity("error", (labels.Has(command) ? labels[command] : command) ": " err.Message)

        SendToFrontend(
            '{"type":"error","message":"Unable to launch application."}'
        )
    }
}

; What goes wrong is said in a notice (2.16.0: a dialog before, but for a
; routine's step, which it held until it was closed).
LaunchVivaldi() {
    global ASCS_LaunchesPending
    try {
        target := '"' FindVivaldi() '"'
        ; Pressed again while it's still opening (2.16.0): it comes forward when it's up.
        if LaunchPending(ASCS_LaunchesPending, target, A_TickCount) {
            ShowNotice("Vivaldi is still opening.")
            return true
        }
        ; With no main window left (Vivaldi running in the background, say),
        ; a new one is opened (2.10.0).
        if FocusVivaldiWindow(GetVivaldiWindows()) {
            RecordActivity("launch", "Vivaldi")
            return true
        }

        launched := RunAndActivate(target, "ahk_exe vivaldi.exe")
        if !launched
            throw Error("Vivaldi did not open or could not be activated.")
        RecordActivity("launch", "Vivaldi")
        return true
    } catch as err {
        WriteLog("Vivaldi focus or launch failed: " err.Message)
        RecordActivity("error", "Vivaldi: " err.Message)
        ShowNotice("Unable to focus or open Vivaldi.")
        return false
    }
}

GetVivaldiWindows() {
    previousDetectHidden := A_DetectHiddenWindows
    try {
        DetectHiddenWindows(true)
        windows := WinGetList("ahk_exe vivaldi.exe")
    } finally {
        DetectHiddenWindows(previousDetectHidden)
    }

    visibleWindows := []
    for hwnd in windows {
        if DllCall("IsWindowVisible", "Ptr", hwnd, "Int")
            visibleWindows.Push(hwnd)
    }
    return visibleWindows
}

FocusVivaldiWindow(windows) => FocusAppWindow(windows, "Vivaldi")

FindVivaldi() {
    localAppData := EnvGet("LOCALAPPDATA")
    paths := [
        A_ProgramFiles "\Vivaldi\Application\vivaldi.exe",
        A_ProgramFiles " (x86)\Vivaldi\Application\vivaldi.exe",
        localAppData "\Vivaldi\Application\vivaldi.exe"
    ]

    for path in paths {
        if FileExist(path)
            return path
    }

    for root in ["HKCU", "HKLM"] {
        try {
            path := RegRead(
                root "\SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\vivaldi.exe"
            )
            path := Trim(path, '"')
            if FileExist(path)
                return path
        }
    }

    return "vivaldi.exe"
}

