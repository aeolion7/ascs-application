
#Requires AutoHotkey v2.0 64-bit
#SingleInstance Force
#Warn
#Warn LocalSameAsGlobal, Off
KeyHistory(2)       ; the keyboard hook sees every key: keep only the two a Super tap reads (A_PriorKey; 2.13.1)

SetWorkingDir(A_ScriptDir)

; Hotkeys wait until the window exists (2.0.0): a press of Super while Maestro
; was starting reached for a window that wasn't there yet, and AutoHotkey showed
; an error. Super itself still answers, with a toast; Ctrl+Alt+Shift+A still
; reloads. Both are #SuspendExempt in SuperKey.ahk.
Suspend(true)

; ==========================================
; AEOLIONWARE SUPER COMMAND SYSTEM
; Version 2.22.0
; ==========================================

#Include webview\WebViewToo.ahk
#Include lib\ASCS.Core.ahk

; ==========================================
; GLOBAL VARIABLES
; ==========================================

global ASCS_Version := "2.22.0"
global ASCS_App := ""
global ASCS_WindowIcon := 0
global ASCS_IconPath := A_ScriptDir "\frontend\assets\ascs.ico"

global ASCS_DataDir := A_ScriptDir "\data"
global ASCS_NotesFile := ASCS_DataDir "\notes.json"
global ASCS_LogFile := ASCS_DataDir "\ASCS_Log.txt"
global ASCS_WebViewDataDir := ASCS_DataDir "\WebView2"
global ASCS_VirtualDesktopDllPath := A_ScriptDir "\lib\VirtualDesktopAccessor.dll"
global ASCS_SettingsFile := ASCS_DataDir "\settings.ini"
global ASCS_WorkspaceFile := ASCS_DataDir "\workspace.ini"
global ASCS_WorkspaceDir := ASCS_DataDir "\workspaces"
global ASCS_RulesFile := ASCS_DataDir "\rules.ini"       ; 1.10.0: launch rules
global ASCS_LaunchRules := Map()
global ASCS_RuleAppliedPids := Map()
global ASCS_Notices := []          ; 1.11.0: toasts at the top of the screen
global ASCS_NoticeWindow := 0
global ASCS_StartedAt := A_TickCount   ; 2.0.0: Super waits for the page until 30 s after this; 2.3.0: the daily backup, 5 min
global ASCS_CommandsFile := ASCS_DataDir "\commands.ini"
global ASCS_RoutinesFile := ASCS_DataDir "\routines.txt"   ; 2.12.0: routines, as text
global ASCS_ChordsFile := ASCS_DataDir "\chords.ini"     ; 2.3.0: the Conservatory's saved chords
global ASCS_ChartsDir := ASCS_DataDir "\charts"          ; 2.4.0: the Conservatory's songs, a file each
global ASCS_ExercisesDir := ASCS_DataDir "\counterpoint" ; 2.5.0: counterpoint exercises, a file each
global ASCS_ExportsDir := ASCS_DataDir "\exports"        ; 2.5.0: MusicXML written for notation programs
global ASCS_RhythmsDir := ASCS_DataDir "\rhythms"        ; 2.6.0: the Conservatory's rhythms, a file each
global ASCS_Chords := 0                                  ; 0 = not read yet
global ASCS_ActivityFile := ASCS_DataDir "\activity.log"

; Default window size (2.0.0; 10% shorter since 2.2.0, at the user's request):
; the fullest Podium fits without scrolling. Always capped to the screen.
global ASCS_WindowWidth := 2540
global ASCS_WindowHeight := 1224
; The smallest the window goes (2.14.7): the smallest size every page is laid
; out and checked for. MinSize is the area inside the resize frame (7 px a side,
; ASCS_ResizeFrame for both), so the window asks for that much less and comes
; out at this size.
global ASCS_MinWidth := 1600
global ASCS_MinHeight := 1000
global ASCS_ResizeFrame := 14
global ASCS_AlmanacDir := ASCS_DataDir "\almanac"

; Almanac (1.7.0). The location is fixed to New York City for now.
global ASCS_AlmanacWikipedia := false
global ASCS_Countdowns := []
global ASCS_AlmanacPlace := "New York City"
global ASCS_AlmanacLatitude := 40.7128
global ASCS_AlmanacLongitude := -74.006
global ASCS_AlmanacRetryAt := 0
global ASCS_WeatherEnabled := true        ; 2.0.0: the Weather module's forecast
global ASCS_WeatherRetryAt := 0
global ASCS_NetworkSample := 0           ; the last reading, for speeds and app use
global ASCS_ProcessSample := 0
global ASCS_TimerEnds := 0
; Logs tab (1.7.0): the last stamp sent per source, to skip unchanged refreshes.
global ASCS_LogStamps := Map()

; Games (1.7.0). Defaults match the keyboard macro script; Preferences can
; change them. secrets.ini (RetroAchievements) stays in the uncommitted data folder.
global ASCS_GamePaths := Map(
    "retroarch", "C:\Retroarch\retroarch.exe",
    "dolphin", "C:\dolphin-2512-x64\Dolphin-x64\Dolphin.exe",
    "pcsx2", "C:\PCSX2\pcsx2-qt.exe",
    "pso", EnvGet("USERPROFILE") "\EphineaPSO\online.exe",
    "discord", EnvGet("LOCALAPPDATA") "\Discord\Discord.exe"
)
global ASCS_Headphones := "Headphones (SteelSeries Arctis Nova 5)"
global ASCS_SoundSwitchKey := Map("display", "Ctrl+Alt+F11", "send", "^!{F11}")
global ASCS_ShowCovers := true
global ASCS_GameIndex := Map()
global ASCS_GameListCache := Map()
global ASCS_GameLibraryJson := "[]"
global ASCS_GameLibraryStamp := ""
; 2.17.0: start-up shows the last build's list and builds 20 s later; each
; build reads only the record files whose stamp changed.
global ASCS_GameLibraryFile := ASCS_DataDir "\games-library.json"
global ASCS_GameFilesFile := ASCS_DataDir "\games-files.txt"
global ASCS_GameLibraryBuilt := false       ; built since the start (the index too)
global ASCS_GameLibraryUseSaved := true     ; until built or settings change
global ASCS_GameSavedTitles := Map()        ; id -> title, of the saved list shown
global ASCS_GameLibrarySaved := ""          ; the list as last saved
global ASCS_GameFiles := ""                 ; path -> record, once read
; 2.20.0: start-up's covers come from references saved with the list.
global ASCS_GameCoversFile := ASCS_DataDir "\games-covers.txt"
global ASCS_GameSavedCovers := Map()        ; id -> cover reference, of the saved list shown
global ASCS_GameCoversSaved := ""           ; the references as last saved
global ASCS_CoversSent := Map()             ; id -> the cover reference the page was sent
global ASCS_SecretsFile := ASCS_DataDir "\secrets.ini"
global ASCS_RetroAchievementsAt := 0
global ASCS_RetroAchievementsCache := Map()
global ASCS_RetroAchievementsFetched := Map()  ; 2.2.0: when each reply was fetched, Unix seconds
global ASCS_RaExtraCache := Map()      ; 1.9.0: one game's achievements, recent unlocks
global ASCS_RaPlaytimes := 0           ; 2.20.0: game id -> Map(seconds, at), read from disk when first wanted
global ASCS_RaSyncedAt := 0            ; 2.20.0: when the last whole Sync now ended, Unix seconds, read with the times
global ASCS_RaSync := 0                ; 2.20.0: Sync now while it runs: Map(state, queue, done, total, stop…), else 0
global ASCS_RaSyncGap := 2000          ; 2.20.0: ms from one game's reply to Sync now's next ask
global ASCS_SteamAch := 0             ; 2.22.0: Steam achievements as read, and the work on them (SteamAchievements.ahk)
global ASCS_SteamAchFile := ASCS_DataDir "\steam-achievements.txt"
global ASCS_SteamAchSlice := 2500     ; 2.22.0: entries of Steam's files read a timer tick
global ASCS_SteamImageQueue := []      ; 2.22.0: Steam achievement icons asked for, and their folder
global ASCS_SteamImageFolder := ASCS_DataDir "\steam-images"
global ASCS_HttpRequests := Map()
global ASCS_PsoSession := 0
global ASCS_PsoStarting := false       ; 2.14.0: Super + M4 is switching to the headphones
; 2.14.0: audio switches run in timer steps, one at a time in the order asked.
global ASCS_AudioSwitch := 0           ; the switch under way
global ASCS_AudioSwitches := []        ; the ones waiting
global ASCS_CoverQueue := []
; RetroAchievements images (1.7.0): queue and cache folder.
global ASCS_RaImageQueue := []
; The D-input tester's device, report description and axes while it is open.
global ASCS_HidTester := 0
global ASCS_RaImageFolder := ASCS_DataDir "\ra-images"
; 1.8.0: power actions' delay (seconds, counted down by ASCS) and ASCS's own
; sounds (off / start / show) with the two files they play.
global ASCS_PowerDelay := 5
; 1.8.0: the sound library behind the Sounds view, and its index.
global ASCS_SoundLibrary := "C:\Sounds\all-windows-sounds-main"
; Custom Sounds (2.2.0): a second folder, for sounds that aren't Windows'.
global ASCS_CustomSounds := "C:\Sounds\!windows"
global ASCS_StartupFile := ASCS_DataDir "\startup-sounds.ini"   ; 1.8.1; read by C:\Scripts\SignIn.ahk and Shutdown Sound.ahk
global ASCS_OriginsFile := ASCS_DataDir "\sound-origins.ini"    ; 1.8.1; which original each leveled copy was made from
global ASCS_SoundIndex := Map()
; 1.8.0: the calendar server's state, its process, requests in flight, and
; reminders (pending, and fired in the last day).
global ASCS_CalendarState := Map("state", "starting", "message", "")
global ASCS_CalendarPid := 0
global ASCS_CalendarListener := 0   ; 2.14.1: the process on port 5232 found to be that server
global ASCS_CalendarRequests := Map()
global ASCS_CalendarReminders := []
global ASCS_CalendarFired := Map()
global ASCS_ReminderBalloonAt := 0      ; when the last reminder pop-up showed (A_TickCount)
; 2.18.0: iPhone sync, the iPhone's own server (lib\features\PhoneSync.ahk):
; how it stands, its pairing (0 for none), the job and process it runs in,
; when to try again after it stopped by itself, the last thing it logged, and
; a pairing being made (0 for none).
global ASCS_PhoneState := Map("state", "off", "message", "")
global ASCS_PhonePairing := 0
global ASCS_PhoneJob := 0
global ASCS_PhoneProcess := 0
global ASCS_PhonePid := 0
global ASCS_PhoneRetryAt := 0
global ASCS_PhoneLastNote := ""
global ASCS_PhonePairingRun := 0
; Preferences › iPhone Sync: netsh while it changes the firewall (0 for
; none), and the password's window while it's open.
global ASCS_PhoneFirewallRun := 0
global ASCS_PhonePasswordWindow := 0
global ASCS_SoundLengthQueue := []
global ASCS_SoundLengthsFile := ASCS_DataDir "\sound-lengths.txt"
global ASCS_AscsSoundMode := "show"
; "start" (2.2.0) plays on the first show after Maestro starts, with the start
; screen, in place of the show sound; none until one is chosen in Sounds.
global ASCS_AscsSoundFiles := Map(
    "start", "",
    "show", "C:\Sounds\all-windows-sounds-main\(2001) Windows XP\Windows XP Logon Sound.wav",
    "hide", "C:\Sounds\all-windows-sounds-main\(2001) Windows XP\Windows XP Logoff Sound.wav")
; The PSO session's Discord voice channel (a validated discord:// link, or "").
global ASCS_PsoVoiceChannel := ""
; Now playing's sessions: source -> Map(owner, title, since in Unix seconds;
; 2.20.0: emulator, logId and seen, for the play log).
global ASCS_PlaySessions := Map()
global ASCS_PlaySessionsSeen := false   ; 2.13.0: Now playing has had its first look
global ASCS_PlayLogOpenAt := 0          ; 2.20.0: when the running sessions were last kept (tick)
; The cache cap (2.9.0: set in Preferences › Storage, 500 MB unless changed):
; past it, the least recently shown images are removed down to four-fifths.
global ASCS_RaImageCacheMB := 500
global ASCS_RaImageCacheLimit := 500 * 1024 * 1024
global ASCS_RaImageCacheTarget := 400 * 1024 * 1024
; Power actions (1.7.0): the single-use ticket and any countdown in progress.
global ASCS_PowerTicket := 0
global ASCS_PowerPending := 0

global ASCS_EverythingPath := ""
global ASCS_PageReady := false
global ASCS_HasShown := false           ; the window has been shown this run (2.2.0)
; The start screen (2.2.0): whether it plays (the page says, from the logo swing
; preference and reduced motion), its window while it shows, and its timing.
global ASCS_StartScreenOn := true
global ASCS_StartScreen := ""
global ASCS_StartScreenAt := 0
global ASCS_StartScreenFading := false
global ASCS_StartScreenArt := A_ScriptDir "\frontend\assets\start-screen"
global ASCS_StartScreenArm := ""
global ASCS_StartScreenFrame := 0
global ASCS_StartScreenFrames := []     ; the arm's pictures, by degree
global ASCS_StartScreenSwapped := false
global ASCS_PendingView := "home"
global ASCS_DashboardErrorShown := false
global ASCS_DriveCache := Map()
global ASCS_DriveProbes := Map()
global ASCS_HardwareProbe := 0          ; the inventory worker while it runs
global ASCS_BackupsEnabled := false     ; 2.1.0: the daily backup
global ASCS_BackupsTime := "1800"
global ASCS_BackupsFolder := ""
global ASCS_BackupRun := 0              ; the backup worker while it runs
global ASCS_BackupAttempt := ""         ; when this run of Maestro last tried one
global ASCS_BackupFailure := ""         ; why that failed, when the command left no record
global ASCS_NotesRecovered := false
global ASCS_DesktopAccessorWarningShown := false
global ASCS_LastWindowArrow := Map("direction", "", "at", 0)   ; 2.14.5: the arrow a quarter's second arrow follows
global ASCS_MinimizedGroups := []       ; 2.14.5: what Super + Shift + Up brings back (MinimizedNote)
global ASCS_MinimizeExpected := Map()   ; windows Super + Shift + Down is minimizing, already noted as one group
global ASCS_MinimizeCallback := 0
global ASCS_PendingLauncher := false
global ASCS_SnapGap := 0
global ASCS_PreserveWindowSize := true
global ASCS_ActionHotkeys := Map()
global ASCS_WorkspaceRestorePending := []
global ASCS_WorkspaceClaimed := Map()
global ASCS_HardwareJson := ""
global ASCS_CpuSample := 0
global ASCS_HistoryCpuSample := 0       ; the history's own baseline; see ReadCpuUsage
global ASCS_HardwareDue := false        ; the page needs the hardware details sent
global ASCS_NotesFileTime := ""
global ASCS_PendingLauncherMode := ""
global ASCS_PreviousWindow := 0
global ASCS_Activity := []
global ASCS_ActivityAppends := 0
global ASCS_CustomCommands := []
global ASCS_Routines := []             ; 2.12.0
global ASCS_RoutineRun := ""           ; the routine running: name, steps, index
global ASCS_PrinterPid := 0            ; 2.15.0: the printer status helper this Maestro started,
global ASCS_PrinterPython := ""       ; the Python it runs on, when it started,
global ASCS_PrinterStarted := 0
global ASCS_PrinterSecretsTime := ""   ; and secrets.ini's time then: a refusal waits for it to change
global ASCS_PrinterLogged := ""        ; the printer's state last written to the log
global ASCS_RegisteredKeys := []
global ASCS_SearchTemplate := "https://duckduckgo.com/?q=%s"
; Claude desktop app: its quick-entry shortcut (set in Preferences) and the
; packaged app's ID, used to start it when it isn't running.
global ASCS_ClaudeShortcut := Map("display", "Ctrl+Alt+Space", "send", "^!{Space}")
global ASCS_ClaudeAppId := "Claude_pzs8sxrjxfjjc!Claude"
global ASCS_QuickActions := 0          ; 0 = never customized (frontend defaults)
global ASCS_MetricHistory := NewMetricHistory()   ; 2.0.0: each second, 10 s and minute; see Core
global ASCS_HistoryScale := "tens"     ; the one System is showing
global ASCS_HistorySentSeq := -1       ; what the page has of it
; Defaults; user selections are persisted in settings.ini.
global ASCS_Drives := ["C:", "J:"]

DirCreate(ASCS_DataDir)
DirCreate(ASCS_WebViewDataDir)
DirCreate(ASCS_WorkspaceDir)
LoadUserSettings()
LoadAlmanacSettings()
LoadWeatherSettings()
LoadGameSettings()
LoadSoundSettings()
LoadBackupSettings()
LoadStorageSettings()   ; 2.9.0: the image cache's limit
StartLaunchRules()      ; 1.10.0: the shell hook for launch rules
StartMinimizeWatch()    ; 2.14.5: every minimize noted, for Super + Shift + Up
StartBackupSchedule()   ; 2.1.0: the daily backup while it's on, never in a test build
LoadCustomCommands()
LoadRoutines()
LoadActivity()

ASCS_EverythingPath := FindEverything()
SetTimer(PruneRaImageCache, -60000)             ; trim the image cache once, off the start-up path
SetTimer(TrackPlaySessions, 10000)              ; Now playing's session timer
SetTimer(AscsStartupSound, -1500)               ; "on start" sound, unless Windows just signed in
SetTimer(StartCalendarServer, -2000)            ; the calendar's Radicale server, off the start-up path
SetTimer(StartPhoneSync, -3000)                 ; 2.18.0: the iPhone's server, when a pairing is turned on
SetTimer(ReportStartupTasks, -20000)            ; warns if the old sign-in tasks are still in place
OnExit(StopCalendarServer)
OnExit(StopPhoneSync)

if !FileExist(ASCS_NotesFile)
    FileAppend('{"version":2,"activeId":null,"notes":[]}', ASCS_NotesFile, "UTF-8")

; ==========================================
; WEBVIEW2 INITIALIZATION
; ==========================================

; Every start says so at once (2.0.0), and "Maestro is ready." follows when the
; page has loaded. The toast needs nothing from the window.
ShowNotice("Maestro is tuning up…")

try {
    MonitorGetWorkArea(1, &workLeft, &workTop, &workRight, &workBottom)
    windowWidth := Min(ASCS_WindowWidth, workRight - workLeft - 32)
    windowHeight := Min(ASCS_WindowHeight, workBottom - workTop - 32)
    windowX := workLeft + Floor((workRight - workLeft - windowWidth) / 2)
    windowY := workTop + Floor((workBottom - workTop - windowHeight) / 2)

    ASCS_App := WebViewGui(
        "-Caption +Resize +MinSize" (ASCS_MinWidth - ASCS_ResizeFrame) "x" (ASCS_MinHeight - ASCS_ResizeFrame) " +E0x40000",
        "Aeolionware Maestro",
        ,
        {
            DataDir: ASCS_WebViewDataDir,
            DefaultWidth: windowWidth,
            DefaultHeight: windowHeight
        }
    )

    ASCS_App.Move(windowX, windowY, windowWidth, windowHeight)
    try {
        ASCS_WindowIcon := LoadPicture(
            ASCS_IconPath,
            "Icon1",
            &iconType
        )
        TraySetIcon(ASCS_IconPath)
        ApplyWindowIcon()
        OnMessage(0x404, ReminderBalloonClicked)   ; AHK_NOTIFYICON: the tray icon's messages
    } catch as err {
        WriteLog("Application icon setup failed: " err.Message)
    }

    ; Enable host-to-frontend messaging.
    ASCS_App.Settings.IsWebMessageEnabled := true
    ASCS_App.Settings.AreDevToolsEnabled := false
    ASCS_App.Settings.AreDefaultContextMenusEnabled := false
    ASCS_App.Settings.AreBrowserAcceleratorKeysEnabled := false
    ASCS_App.Settings.IsZoomControlEnabled := false
    ; WebViewToo injects a "global" host object into *.localhost pages that
    ; exposes every AutoHotkey function to page script. ASCS uses only the
    ; allowlisted postMessage bridge, so host objects are disabled entirely.
    ASCS_App.Settings.AreHostObjectsAllowed := false
    DropWorkingFolderMapping(ASCS_App)
    LockDownWebView(ASCS_App)

    ; Register WebView2 events.
    ASCS_App.WebMessageReceived(HandleWebMessage)
    ASCS_App.NavigationStarting(HandleNavigationStarting)
    ASCS_App.NavigationCompleted(HandleNavigationCompleted)
    ASCS_App.NewWindowRequested(HandleNewWindowRequested)

    ; Handle window close without terminating ASCS.
    ASCS_App.OnEvent("Close", HandleClose)
    ASCS_App.OnEvent("Size", HandleASCSSize)

    ; Map the frontend directory to a local HTTPS origin.
    ASCS_App.BrowseFolder(
        A_ScriptDir "\frontend",
        "ascs.localhost"
    )

    ; Load the frontend.
    ASCS_App.Navigate("https://ascs.localhost/index.html")

    ; Keep the application hidden at startup.
    ASCS_App.Hide()
    SetupTrayMenu()
    ReadCpuUsage(&ASCS_HistoryCpuSample)      ; baseline for the history sampler
    SetTimer(SampleMetricHistory, 1000)

    WriteLog("Maestro " ASCS_Version " initialized.")
    RecordActivity("system", "Maestro " ASCS_Version " started")

} catch as err {
    WriteLog("WebView2 initialization failed: " err.Message)

    MsgBox(
        "Maestro could not initialize WebView2.`n`n"
        err.Message,
        "Maestro Startup Error",
        "Iconx"
    )

    ExitApp()
}
Suspend(false)

#Include lib\features\SuperKey.ahk
; ==========================================
; VIEW NAVIGATION
; ==========================================

; Opens the command palette. Modes: "" (everything), "snippets" (paste a
; note; the name is kept from when these were snippets), "workspaces".
ShowCommandLauncher(mode := "") {
    global ASCS_PendingLauncher
    global ASCS_PendingLauncherMode
    global ASCS_PageReady

    if !(mode = "" || mode = "snippets" || mode = "workspaces" || mode = "save-workspace"
        || mode = "games:retroarch" || mode = "games:dolphin" || mode = "games:pcsx2")
        mode := ""
    ShowASCS()
    if ASCS_PageReady {
        SendToFrontend('{"type":"openLauncher","mode":' JsonQuote(mode) '}')
    } else {
        ASCS_PendingLauncher := true
        ASCS_PendingLauncherMode := mode
        SetTimer(DispatchPendingLauncher, -100)
    }
}

; Super tap: hide when ASCS is active; otherwise show it on the view that was
; last open this session (the Podium after a fresh start).
ToggleCommandCenter() {
    global ASCS_App
    global ASCS_PageReady
    global ASCS_StartedAt

    ; Until the page has loaded, the window would open blank. After 30 s it opens
    ; anyway, so a page that never loads can't keep it shut.
    if !IsObject(ASCS_App) || (!ASCS_PageReady && A_TickCount - ASCS_StartedAt < 30000) {
        ShowNotice("Maestro is still tuning up; it's ready in a moment.")
        return
    }
    if WinActive("ahk_id " ASCS_App.Hwnd)
        HandleClose()
    else
        ShowASCS()
}

DispatchPendingLauncher(*) {
    global ASCS_PendingLauncher
    global ASCS_PendingLauncherMode
    global ASCS_PageReady

    if !ASCS_PendingLauncher
        return
    if ASCS_PageReady {
        ASCS_PendingLauncher := false
        SendToFrontend('{"type":"openLauncher","mode":' JsonQuote(ASCS_PendingLauncherMode) '}')
    } else {
        SetTimer(DispatchPendingLauncher, -100)
    }
}

ShowView(view, thisHotkey := "") {
    ShowASCS(view)
}

; Shows and focuses ASCS. With a view, navigates to it; without one, the
; frontend keeps its current view and refreshes it. Nothing slow runs here:
; metrics are scheduled on timers so the window responds immediately.
ShowASCS(view := "") {
    global ASCS_App
    global ASCS_AscsSoundMode
    global ASCS_PageReady
    global ASCS_PendingView
    global ASCS_PreviousWindow
    global ASCS_HasShown
    global ASCS_AscsSoundFiles
    global ASCS_StartScreenOn
    global ASCS_StartScreen

    if !IsObject(ASCS_App)
        return

    if (view != "")
        ASCS_PendingView := view

    ; Remember where the user was, so notes paste into that window and
    ; palette actions can return focus to it.
    foreground := DllCall("GetForegroundWindow", "Ptr")
    if (foreground && foreground != ASCS_App.Hwnd)
        ASCS_PreviousWindow := foreground

    ; WebViewToo's Show() re-applies the current client size, which for a
    ; minimized window is the tiny stub's (then clamped to the minimum size).
    ; So a minimized window is restored first, to its normal size.
    wasVisible := DllCall("IsWindowVisible", "Ptr", ASCS_App.Hwnd, "Int")
    if DllCall("IsIconic", "Ptr", ASCS_App.Hwnd, "Int") {
        DllCall("ShowWindow", "Ptr", ASCS_App.Hwnd, "Int", 9)      ; SW_RESTORE
        WriteLog("Window was minimized when shown; restored to its normal size.")
    }
    ; The first show after a start (2.2.0): the start screen goes up first, so
    ; it's there the moment the window is, and the start sound, if one is
    ; chosen, plays in place of the show sound. Maestro sounds Off silences both.
    first := !wasVisible && !ASCS_HasShown
    if !wasVisible
        ASCS_HasShown := true
    if (first && ASCS_StartScreenOn)
        ShowStartScreen()
    if (first && !IsObject(ASCS_StartScreen))
        FreeStartScreenFrames()
    if !wasVisible
        SetWebViewMemoryLow(false)
    ASCS_App.Show()
    if (!wasVisible && ASCS_PageReady)
        SendToFrontend(WindowShownJson())
    if !wasVisible {
        if (first && ASCS_AscsSoundMode != "off" && ASCS_AscsSoundFiles["start"] != "" && FileExist(ASCS_AscsSoundFiles["start"]))
            PlayAscsSound("start")
        else if (ASCS_AscsSoundMode = "show")
            PlayAscsSound("show")
    }
    ; Maestro's window may be on another desktop (2.7.1), where a plain
    ; WinActivate can't find it: ActivateWindow goes there first.
    if !ActivateWindow(ASCS_App.Hwnd)
        WriteLog("Maestro's window could not be brought forward.")
    EnsureWindowUsable()

    try {
        ASCS_App.MoveFocus(0)
    } catch as err {
        WriteLog("WebView focus failed: " err.Message)
    }

    if ASCS_PageReady {
        if (view != "")
            SendToFrontend(
                '{"type":"navigate","view":' JsonQuote(view) '}'
            )
        else
            SendToFrontend('{"type":"resume"}')
        ReloadNotesIfChangedExternally()
    }

    StartDashboardPolling()
}

; Showing a window that was hidden while minimized can leave it as Windows'
; tiny minimized stub, which can't be resized; a stale maximized state after
; a display change can do the same. So every show checks the window: a
; minimized one is restored, and one that is too small or off every monitor
; is put back at the default size, centered on the monitor under the pointer.
EnsureWindowUsable() {
    global ASCS_App, ASCS_MinWidth, ASCS_MinHeight, ASCS_ResizeFrame
    hwnd := "ahk_id " ASCS_App.Hwnd
    ; Left on another desktop, the window counts as hidden (2.7.1).
    previous := A_DetectHiddenWindows
    DetectHiddenWindows(true)
    try {
        state := WinGetMinMax(hwnd)
        if (state = -1) {
            WinRestore(hwnd)
            WriteLog("Window was minimized when shown; restored.")
        }
        WinGetPos(&x, &y, &width, &height, hwnd)
        onScreen := false
        Loop MonitorGetCount() {
            MonitorGetWorkArea(A_Index, &left, &top, &right, &bottom)
            if (x + 80 < right && x + width - 80 > left && y + 40 < bottom && y > top - 40)
                onScreen := true
        }
        ; Measured against MinSize itself, so a window at its smallest passes
        ; whatever the frame measures.
        if (width >= ASCS_MinWidth - ASCS_ResizeFrame && height >= ASCS_MinHeight - ASCS_ResizeFrame && onScreen)
            return
        WriteLog("Window was " width "x" height " at " x "," y " (state " state "); reset to the default size.")
        if (WinGetMinMax(hwnd) != 0)
            WinRestore(hwnd)
        CoordMode("Mouse", "Screen")
        MouseGetPos(&mouseX, &mouseY)
        monitor := 1
        Loop MonitorGetCount() {
            MonitorGet(A_Index, &left, &top, &right, &bottom)
            if (mouseX >= left && mouseX < right && mouseY >= top && mouseY < bottom)
                monitor := A_Index
        }
        MonitorGetWorkArea(monitor, &left, &top, &right, &bottom)
        width := Min(ASCS_WindowWidth, right - left - 32), height := Min(ASCS_WindowHeight, bottom - top - 32)
        WinMove(left + (right - left - width) // 2, top + (bottom - top - height) // 2, width, height, hwnd)
    } catch as err {
        WriteLog("Window check failed: " err.Message)
    } finally {
        DetectHiddenWindows(previous)
    }
}

ApplyWindowIcon() {
    global ASCS_App
    global ASCS_WindowIcon

    if !ASCS_WindowIcon
        return

    hwnd := ASCS_App.Hwnd
    if !DllCall("IsWindow", "Ptr", hwnd, "Int")
        throw Error("Maestro window handle is invalid")

    DllCall("SendMessageW", "Ptr", hwnd, "UInt", 0x80, "Ptr", 1, "Ptr", ASCS_WindowIcon, "Ptr")
    DllCall("SendMessageW", "Ptr", hwnd, "UInt", 0x80, "Ptr", 0, "Ptr", ASCS_WindowIcon, "Ptr")
}

; ==========================================
; WEBVIEW2 EVENT HANDLERS
; ==========================================

HandleNavigationStarting(sender, args) {
    global ASCS_PageReady

    uri := args.Uri
    if !IsTrustedWebViewUrl(uri) {
        args.Cancel := true
        ; WebViewToo loads its own data: template before ASCS navigates;
        ; canceling that is expected and is not worth logging.
        if !RegExMatch(uri, "i)^data:")
            WriteLog("Blocked navigation outside the Maestro origin.")
        return
    }

    ASCS_PageReady := false
}

HandleNewWindowRequested(sender, args) {
    args.Handled := true
    WriteLog("Blocked a WebView request to open a new window.")
}

; WebViewToo also maps its working folder, all of Maestro with data\, to
; https://ahk.localhost as it builds a window. Nothing of Maestro's loads from
; there, so each window drops it before loading a page. Should that fail, the
; page's CSP and the navigation filter still keep the page from it.
DropWorkingFolderMapping(win) {
    try {
        win.ClearVirtualHostNameToFolderMapping("ahk.localhost")
    } catch as err {
        WriteLog("WebViewToo's ahk.localhost folder mapping wasn't removed: " err.Message)
    }
}

; The rest of a browser's habits, off in each window before its page loads
; (2.20.0). The page asks for no permission (writing to the clipboard needs
; none), so a request is refused rather than prompting. Nothing downloads,
; forms aren't remembered and a file dropped on the window isn't opened. Each
; setting needs a newer interface than WebView2's first, so it's asked for
; first: a runtime without it logs rather than calling past the interface's end.
LockDownWebView(win) {
    try {
        win.wv.add_PermissionRequested(RefuseWebViewPermission)
    } catch as err {
        WriteLog("WebView permission requests aren't refused: " err.Message)
    }
    try {
        webSettings := win.Settings
        ComObjQuery(webSettings, "{cb56846c-4168-4d53-b04f-03b6d6796ff2}")   ; ICoreWebView2Settings4
        webSettings.IsGeneralAutofillEnabled := false
        webSettings.IsPasswordAutosaveEnabled := false
    } catch as err {
        WriteLog("WebView form filling wasn't turned off: " err.Message)
    }
    try {
        ComObjQuery(win.wvc, "{97d418d5-a426-4e49-a151-e1a10f327d9e}")       ; ICoreWebView2Controller4
        win.wvc.AllowExternalDrop := false
    } catch as err {
        WriteLog("WebView file drops weren't turned off: " err.Message)
    }
    ; WebViewToo's own DownloadStarting() misspells the call, so it's made here.
    try {
        ComObjQuery(win.wv, "{20d02d59-6df2-42dc-bd06-f98a694b1302}")        ; ICoreWebView2_4
        win.wv.add_DownloadStarting(CancelWebViewDownload)
    } catch as err {
        WriteLog("WebView downloads aren't canceled: " err.Message)
    }
}

; Every kind is refused but autoplay (COREWEBVIEW2_PERMISSION_KIND 9): that's
; the page's own sound, left as WebView2 has it. State 2 is DENY. Each kind is
; logged once a run.
RefuseWebViewPermission(sender, args) {
    static logged := Map()
    kind := args.PermissionKind
    if (kind = 9)
        return
    args.State := 2
    if !logged.Has(kind) {
        logged[kind] := true
        WriteLog("Refused the page a browser permission (kind " kind ").")
    }
}

CancelWebViewDownload(sender, args) {
    args.Cancel := true
    WriteLog("Canceled a WebView download.")
}

HandleNavigationCompleted(sender, args) {
    ; Status 14 (OperationCanceled) is the expected result of a blocked navigation.
    if (!args.IsSuccess && args.WebErrorStatus != 14)
        WriteLog(
            "Frontend navigation failed. WebErrorStatus: "
            args.WebErrorStatus
        )
}

; ---- The start screen (2.2.0)
; On the first show after Maestro starts, a plain window covers Maestro's: the
; page's color with the mark and the name as the sidebar lays them out, 3.5
; times the size, from frontend\assets\start-screen\ (made by
; tests\preview\start-screen.ps1). Windows draws it at once, while WebView2 is
; still drawing the page beneath it, so all of it is seen. The mark's arm makes
; one movement, out and back on the sidebar's curve (MarkSwingAngle, two of its
; four strokes: the whole swing kept Maestro covered too long): the art is cut into pictures that
; don't overlap, and each step shows the arm's picture for that moment, one per
; degree, so a late step skips ahead rather than slowing the swing. The step
; hands the picture straight to its control (STM_SETIMAGE): AutoHotkey's own
; swap blanked it for a moment (a probe caught 19 blank frames in 700 screen
; grabs; none this way), and steps run each 10 ms, which Windows holds to one
; per 15.6 ms tick (at 16 ms, most waited two ticks). The control keeps a copy
; of each picture and hands back the one before, which is freed. Loading the
; 41 pictures takes about 300 ms, so they're loaded while Maestro is hidden,
; one each 30 ms, and freed when the start screen ends or won't play. It's owned
; by Maestro's window, so it stays above it; clicks pass through it
; (WS_EX_LAYERED | WS_EX_TRANSPARENT) and it never takes focus, so a key or
; click still reaches Maestro, and ends it early. It holds for the movement and
; a moment's rest (1.85 s; the page's redraw takes about 1), then dissolves over 280 ms (120 ms when ended early),
; and the page is told as it starts to, so the name catches its sheen in view;
; the sidebar's logo doesn't swing again. A window too small for the art opens
; without it. The page says whether it plays (SetStartScreen).
; Windows runs the dissolve (AnimateWindow): stepped from a timer, it stuttered
; whenever the script was busy (a probe under load held steps up to 47 ms;
; AnimateWindow kept one step per frame). It holds this thread for the
; dissolve, once a run, and needs the window no longer layered first.

WindowShownJson() {
    global ASCS_StartScreen
    return IsObject(ASCS_StartScreen) ? '{"type":"windowShown","startScreen":true}' : '{"type":"windowShown"}'
}

ShowStartScreen() {
    global ASCS_App, ASCS_StartScreen, ASCS_StartScreenAt, ASCS_StartScreenFading, ASCS_StartScreenArt, ASCS_StartScreenArm, ASCS_StartScreenFrame
    layout := ASCS_StartScreenArt "\layout.ini"
    if (IsObject(ASCS_StartScreen) || !FileExist(layout))
        return
    try {
        WinGetPos(&coverX, &coverY, &coverW, &coverH, ASCS_App.Hwnd)
        artW := Integer(IniRead(layout, "Art", "Width")), artH := Integer(IniRead(layout, "Art", "Height"))
        if (coverW < artW || coverH < artH)
            return
        cover := Gui("-Caption +ToolWindow -DPIScale +Owner" ASCS_App.Hwnd " +E0x80020", "Maestro")
        cover.BackColor := "0D0E17"
        cover.MarginX := 0, cover.MarginY := 0
        artX := (coverW - artW) // 2, artY := (coverH - artH) // 2
        for piece in ["top", "left", "right", "bottom", "arm"] {
            x := Integer(IniRead(layout, piece, "X")), y := Integer(IniRead(layout, piece, "Y"))
            w := Integer(IniRead(layout, piece, "W")), h := Integer(IniRead(layout, piece, "H"))
            if (w > 0 && h > 0)
                picture := cover.AddPicture("x" artX + x " y" artY + y " w" w " h" h, ASCS_StartScreenArt "\" (piece = "arm" ? "arm-00" : piece) ".png")
        }
        WinSetTransparent(255, cover)
        cover.Show("NA x" coverX " y" coverY " w" coverW " h" coverH)
        ASCS_StartScreen := cover
        ASCS_StartScreenArm := picture
        ASCS_StartScreenFrame := 0
        ASCS_StartScreenSwapped := false
        OnMessage(0x0138, StartScreenArmColor)      ; WM_CTLCOLORSTATIC
        ASCS_StartScreenAt := A_TickCount
        ASCS_StartScreenFading := false
        SetTimer(StartScreenStep, 10)
    } catch as err {
        WriteLog("Start screen not shown: " err.Message)
        EndStartScreen()
    }
}

StartScreenStep() {
    global ASCS_StartScreen, ASCS_StartScreenAt, ASCS_StartScreenArm, ASCS_StartScreenFrame, ASCS_StartScreenSwapped
    if !IsObject(ASCS_StartScreen) {
        SetTimer(StartScreenStep, 0)
        return
    }
    elapsed := A_TickCount - ASCS_StartScreenAt
    frame := Round(MarkSwingAngle(elapsed, 2))
    if (frame != ASCS_StartScreenFrame) {
        ASCS_StartScreenFrame := frame
        try {
            previous := SendMessage(0x172, 0, StartScreenFrame(frame), ASCS_StartScreenArm)      ; STM_SETIMAGE, IMAGE_BITMAP
            ; The first handed back is AutoHotkey's own picture, which it frees.
            if (ASCS_StartScreenSwapped && previous)
                DllCall("DeleteObject", "Ptr", previous)
            ASCS_StartScreenSwapped := true
        } catch as err
            WriteLog("Start screen arm not drawn: " err.Message)
    }
    ; A key or click ends it early; not in the first 400 ms, when the key that
    ; showed Maestro is still being let go.
    early := elapsed > 400 && (A_TimeIdleKeyboard < elapsed - 400 || GetKeyState("LButton") || GetKeyState("RButton"))
    if (elapsed >= 1850 || early)
        DissolveStartScreen(early ? 120 : 280)
}

DissolveStartScreen(length) {
    global ASCS_StartScreen, ASCS_StartScreenFading
    SetTimer(StartScreenStep, 0)
    ASCS_StartScreenFading := true
    SendToFrontend('{"type":"startScreenDone"}')
    try {
        WinSetTransparent("Off", ASCS_StartScreen)
        WinSetExStyle("-0x20", ASCS_StartScreen)
        if !DllCall("AnimateWindow", "Ptr", ASCS_StartScreen.Hwnd, "UInt", length, "UInt", 0x90000, "Int")     ; AW_HIDE | AW_BLEND
            WriteLog("Start screen dissolve skipped: AnimateWindow failed.")
    } catch as err
        WriteLog("Start screen dissolve skipped: " err.Message)
    EndStartScreen()
}

; Takes it down at once: when it has dissolved, or when Maestro hides first
; (the page is told then too, so it never waits for it).
EndStartScreen() {
    global ASCS_StartScreen, ASCS_StartScreenFading, ASCS_StartScreenArm, ASCS_StartScreenSwapped
    SetTimer(StartScreenStep, 0)
    if !IsObject(ASCS_StartScreen)
        return
    if !ASCS_StartScreenFading
        SendToFrontend('{"type":"startScreenDone"}')
    if ASCS_StartScreenSwapped {
        try {
            last := SendMessage(0x172, 0, 0, ASCS_StartScreenArm)
            if last
                DllCall("DeleteObject", "Ptr", last)
        }
        ASCS_StartScreenSwapped := false
    }
    try ASCS_StartScreen.Destroy()
    OnMessage(0x0138, StartScreenArmColor, 0)
    ASCS_StartScreen := ""
    ASCS_StartScreenArm := ""
    ASCS_StartScreenFading := false
    FreeStartScreenFrames()
}

; The arm's control fills its background before it draws each picture, and a
; screen grab caught that fill now and then (about once a swing). With no brush
; for it, the fill draws nothing and the last picture stays until the next.
StartScreenArmColor(wParam, lParam, *) {
    global ASCS_StartScreenArm
    if (IsObject(ASCS_StartScreenArm) && lParam = ASCS_StartScreenArm.Hwnd)
        return DllCall("GetStockObject", "Int", 5, "Ptr")      ; NULL_BRUSH, never freed
}

; The arm's picture at a degree, loaded now if it isn't yet.
StartScreenFrame(degree) {
    global ASCS_StartScreenFrames, ASCS_StartScreenArt
    while (ASCS_StartScreenFrames.Length <= degree)
        ASCS_StartScreenFrames.Push(0)
    if !ASCS_StartScreenFrames[degree + 1]
        ASCS_StartScreenFrames[degree + 1] := LoadPicture(ASCS_StartScreenArt "\arm-" Format("{:02}", degree) ".png")
    return ASCS_StartScreenFrames[degree + 1]
}

; Loads the next of the arm's 41 pictures (0 to 40 degrees) while Maestro
; waits for its first show; stops when they're in, or when it won't play.
LoadStartScreenFrame() {
    global ASCS_StartScreenFrames, ASCS_StartScreenOn, ASCS_HasShown
    if (!ASCS_StartScreenOn || ASCS_HasShown) {
        SetTimer(LoadStartScreenFrame, 0)
        return
    }
    loop 41 {
        if (ASCS_StartScreenFrames.Length < A_Index || !ASCS_StartScreenFrames[A_Index]) {
            try StartScreenFrame(A_Index - 1)
            catch as err {
                WriteLog("Start screen arm not loaded: " err.Message)
                SetTimer(LoadStartScreenFrame, 0)
            }
            return
        }
    }
    SetTimer(LoadStartScreenFrame, 0)
}

; ---- Getting ready while hidden (2.2.0)
; Once a run, the pages that take a moment to fill are filled before they're
; first opened: the page asks for the sound library (indexing it holds this
; thread about half a second), Windows' and the startup sounds, the game
; library with its covers, and RetroAchievements (from the site, or from disk
; first). It waits 15 s after the page is ready, out of the sign-in rush, and
; then for 2 s without a key or the mouse, so that half second is unlikely to
; meet a key; never while the start screen is up, where the swing needs this
; thread.
PrepareViews() {
    global ASCS_StartScreen, ASCS_PageReady
    static done := false
    if (done || !ASCS_PageReady)
        return
    if (IsObject(ASCS_StartScreen) || A_TimeIdlePhysical < 2000) {
        SetTimer(PrepareViews, -2000)
        return
    }
    done := true
    SendToFrontend('{"type":"prepareViews"}')
}

FreeStartScreenFrames() {
    global ASCS_StartScreenFrames
    SetTimer(LoadStartScreenFrame, 0)
    for handle in ASCS_StartScreenFrames
        if handle
            DllCall("DeleteObject", "Ptr", handle)
    ASCS_StartScreenFrames := []
}

; The page's say on it: "on" or "off", kept for the next start.
SetStartScreen(value) {
    global ASCS_StartScreenOn, ASCS_SettingsFile, ASCS_HasShown, ASCS_PageReady
    on := value == "on"
    if (on = ASCS_StartScreenOn)
        return
    ASCS_StartScreenOn := on
    if !on
        FreeStartScreenFrames()
    else if (!ASCS_HasShown && ASCS_PageReady)
        SetTimer(LoadStartScreenFrame, 30)
    try IniWrite(value, ASCS_SettingsFile, "Appearance", "StartScreen")
    catch as err
        WriteLog("Start screen preference not saved: " err.Message)
}

; ---- ASCS's own sounds (1.8.0)
; Off, on start (logon when ASCS starts, logoff on Exit), or on show (logon
; when the window appears, logoff when it is hidden). Never at Windows sign-in
; (ASCS starts then) or shutdown (ASCS is closed, not exited, then).

PlayAscsSound(kind, wait := false) {
    global ASCS_AscsSoundFiles
    file := ASCS_AscsSoundFiles[kind]
    if !FileExist(file)
        return
    try SoundPlay(file, wait)
    catch as err
        WriteLog("Maestro sound not played: " err.Message)
}

; Windows' shell host (sihost.exe) starts at sign-in; ASCS starting within two
; minutes of it is part of the sign-in, where the startup sound already plays.
SignedInMomentsAgo() {
    started := ProcessStartUnix(ProcessExist("sihost.exe"))
    return started && DateDiff(A_NowUTC, "19700101000000", "Seconds") - started < 120
}

AscsStartupSound() {
    global ASCS_AscsSoundMode
    if (ASCS_AscsSoundMode = "start" && !SignedInMomentsAgo())
        PlayAscsSound("show")
}

ExitASCS(*) {
    global ASCS_AscsSoundMode
    FlushNotesThen(() => (ASCS_AscsSoundMode = "start" ? PlayAscsSound("hide", true) : 0, ExitApp()))
}

HandleClose(*) {
    global ASCS_App, ASCS_AscsSoundMode

    SendToFrontend('{"type":"flushNotes"}')
    if (ASCS_AscsSoundMode = "show" && DllCall("IsWindowVisible", "Ptr", ASCS_App.Hwnd, "Int"))
        PlayAscsSound("hide")
    ASCS_App.Hide()
    EndStartScreen()
    SetTimer(PushDashboard, 0)
    ; After Windows has finished closing the window, so the logo resetting for
    ; its next swing can't be seen.
    SetTimer(TellPageWindowHidden, -400)
}

TellPageWindowHidden() {
    global ASCS_App
    if DllCall("IsWindowVisible", "Ptr", ASCS_App.Hwnd, "Int")
        return
    SendToFrontend('{"type":"windowHidden"}')
    SetWebViewMemoryLow(true)
}

; While the window is hidden, WebView2 is asked to keep less in memory (2.10.0).
; The page keeps running (the metronome plays on); WebView2 lets caches go and
; builds them again when shown. A runtime too old for it is left as it is.
SetWebViewMemoryLow(low) {
    global ASCS_App
    try ASCS_App.MemoryUsageTargetLevel := low ? 1 : 0
}

HandleASCSSize(guiObj, minMax, width, height) {
    global ASCS_PageReady

    ; Lets the title bar show the maximize or restore glyph, and the page stop
    ; asking for readings while it's minimized.
    if (minMax = -1)
        SendToFrontend('{"type":"windowMinimized","minimized":true}')
    else {
        SendToFrontend('{"type":"windowMinimized","minimized":false}')
        SendToFrontend('{"type":"windowState","maximized":' (minMax = 1 ? "true" : "false") '}')
    }

    if (minMax = -1) {
        SetTimer(PushDashboard, 0)
    } else if ASCS_PageReady {
        SetTimer(PushDashboard, 5000)
    }
}

; ==========================================
; FRONTEND MESSAGE DISPATCH
; ==========================================

HandleWebMessage(sender, args) {
    global ASCS_HardwareDue
    global ASCS_HistoryScale
    global ASCS_HistorySentSeq
    global ASCS_PageReady
    global ASCS_PendingView
    global ASCS_PendingLauncher
    global ASCS_PendingLauncherMode

    ; 2.16.0: a request that holds Maestro a second or more is logged by name.
    started := A_TickCount, messageType := ""
    try {
        if !IsTrustedWebViewUrl(args.Source) {
            WriteLog("Rejected a WebView message from an untrusted origin.")
            return
        }

        message := args.TryGetWebMessageAsString()

        if (message = "")
            return

        separator := InStr(message, "`n")

        if separator {
            messageType := SubStr(message, 1, separator - 1)
            content := SubStr(message, separator + 1)
        } else {
            messageType := message
            content := ""
        }

        if (StrLen(messageType) > 32) {
            WriteLog("Rejected oversized frontend message type.")
            return
        }

        ; Most messages are one rule and a handler, rows of WebMessageTable
        ; (2.14.2: before, a case each below). The rest take steps of their own.
        static messages := WebMessageTable()
        if messages.Has(messageType)
            return RunWebMessage(messages[messageType], content)

        switch messageType {
            case "ClientError":
                ; Script errors in the page, for the log and the Logs tab
                ; (WriteLog strips line breaks and control characters).
                static clientErrors := 0
                if (StrLen(content) <= 400 && ++clientErrors <= 20)
                    WriteLog("Page error: " content)

            case "Ready":
                if (content != "") {
                    WriteLog("Rejected malformed Ready message.")
                    return
                }

                ASCS_PageReady := true

                WriteLog("Frontend ready.")
                ; Once a run: the page can load again (after a failed load) without
                ; Maestro having restarted.
                static announced := false
                if !announced {
                    announced := true
                    ShowNotice("Maestro is ready.")
                }
                if (ASCS_StartScreenOn && !ASCS_HasShown)
                    SetTimer(LoadStartScreenFrame, 30)
                SetTimer(PrepareViews, -15000)

                SendToFrontend(
                    '{"type":"navigate","view":'
                    JsonQuote(ASCS_PendingView) '}'
                )
                if DllCall("IsWindowVisible", "Ptr", ASCS_App.Hwnd, "Int")
                    SendToFrontend(WindowShownJson())

                GetNotes()
                SendSettings()
                SendCustomCommands()
                SendRoutines()
                SendWorkspaces()
                SendActivity()
                SendQuickActions()
                SendBackups()
                SendPhoneSync()    ; 2.18.0: for the attention list
                ; The saved lists at once (2.16.0), before any request can keep
                ; them waiting: after a restart they came eight seconds late.
                SendExercises()
                SendRhythms()
                SendCharts()
                SendChords()
                if FileExist(ASCS_DataDir "\test-build.txt")   ; made by the Maestro command's `try`
                    SendToFrontend('{"type":"testBuild"}')
                if ASCS_PendingLauncher {
                    ASCS_PendingLauncher := false
                    SendToFrontend('{"type":"openLauncher","mode":' JsonQuote(ASCS_PendingLauncherMode) '}')
                }

                StartDashboardPolling()

            case "Launch":
                if (content = "everything")
                    LaunchEverything()
                else if (content = "claude")
                    LaunchClaude()
                else if (content = "explorer"
                    || content = "vivaldi"
                    || content = "terminal" || content = "calculator"
                    || content = "taskmanager"
                    || content = "settings" || content = "downloads"
                    || content = "projects" || content = "snipping"
                    || content = "lock" || content = "mute")
                    LaunchCommand(content)
                else if (content = "reload")
                    ReloadASCS()
                else
                    WriteLog("Rejected invalid launcher identifier.")

            case "GetMetrics":
                if (content = "home" || content = "dashboard") {
                    ASCS_PendingView := content
                    ASCS_HardwareDue := content = "dashboard"
                    ASCS_HistorySentSeq := -1      ; a page opened: send it the history
                    RequestDashboardPush()
                } else if (content = "") {
                    RequestDashboardPush()
                } else {
                    WriteLog("Rejected GetMetrics payload.")
                }

            case "SetHistoryScale":
                ; 2.0.0: which history System's graphs show.
                if IsMetricHistoryScale(content) {
                    ASCS_HistoryScale := content
                    ASCS_HistorySentSeq := -1
                    RequestDashboardPush()
                } else {
                    WriteLog("Rejected SetHistoryScale payload.")
                }

            case "GetAlmanac":
                HandleGetAlmanac()
                SendWeatherSettings()

            case "PowerNow":
                if (content = "lock")
                    DllCall("LockWorkStation")
                else if (content = "display")
                    TurnOffDisplay()

            case "SetMute":
                if (content = "0" || content = "1")
                    SetOutputMute(content = "1")

            case "GetRetroAchievements":
                FetchRetroAchievements(content = "refresh")

            case "GetRaAwards":
                ; The profile's awards (1.11.0); "refresh" to ask again.
                FetchRaAwards(content = "refresh")

            case "GetRaUnlocks":
                ; The last 30 days of unlocks (1.9.0); "refresh" to ask again.
                FetchRaUnlocks(content = "refresh")

            case "GetSoundLibrary":
                SendSoundLibrary(content = "refresh")

            case "GetInUseOrigin":
                if (StrLen(content) <= 100)
                    SendInUseSound(content, true)

            case "SetStartScreen":
                if (content == "on" || content == "off")
                    SetStartScreen(content)

            case "ExportMusicXml":
                if (StrLen(content) <= 524288 + 256)
                    ExportMusicXml(content)
                else
                    WriteLog("Rejected oversized export payload.")

            case "RunCommand":
                if RegExMatch(content, "^\d{1,3}$")
                    SetTimer(RunCustomCommand.Bind(Integer(content), "palette"), -1)
                else
                    WriteLog("Rejected invalid custom command index.")

            ; 2.12.0: routines. Starting one hides Maestro, as restoring an
            ; arrangement does; a page step shows it again.
            case "RunRoutine":
                if (content != "" && StrLen(content) <= 48) {
                    HandleClose()
                    SetTimer(RunRoutine.Bind(content), -150)
                } else
                    WriteLog("Rejected invalid routine name.")

            case "BrowseCommandTarget":
                if RegExMatch(content, "^\d{1,3}\|(app|folder)$")
                    SetTimer(BrowseCommandTarget.Bind(content), -1)
                else
                    WriteLog("Rejected invalid browse request.")

            ; Backups (2.1.0). The folder is never sent by the page: it comes
            ; from Windows' folder picker.
            case "ChooseBackupsFolder":
                if (content = "")
                    SetTimer(ChooseBackupsFolder, -1)
                else
                    WriteLog("Rejected ChooseBackupsFolder payload.")

            ; The console hub (2.9.0), Games › Consoles. A payload is named by
            ; its place in the list Maestro made; a card by its drive letter,
            ; only if Maestro recognized it; a link by a fixed name.
            case "GetConsoles":
                if (content = "" || content = "refresh")
                    SendConsoles(content = "refresh")
                else
                    WriteLog("Rejected GetConsoles payload.")

            case "PushPayload":
                if RegExMatch(content, "^\d{1,2}$") && Integer(content) >= 1 && Integer(content) <= ASCS_Payloads.Length
                    PushPayload(ASCS_Payloads[Integer(content)]["path"])
                else
                    WriteLog("Rejected PushPayload payload.")

            case "GetPayloadBytes":
                if RegExMatch(content, "^\d{1,2}$")
                    SendPayloadBytes(Integer(content))
                else
                    WriteLog("Rejected GetPayloadBytes payload.")

            case "ChoosePayloadFolder":
                if (content = "")
                    SetTimer(ChoosePayloadFolder, -1)
                else
                    WriteLog("Rejected ChoosePayloadFolder payload.")

            case "OpenConsoleCard", "ImportAlbum":
                if RegExMatch(content, "^[A-Z]$")
                    (messageType = "ImportAlbum" ? ImportConsoleAlbum(content) : OpenConsoleCard(content))
                else
                    WriteLog("Rejected " messageType " payload.")

            case "OpenAlbumFolder", "OpenConsoleBackups":
                if (content = "")
                    (messageType = "OpenAlbumFolder" ? OpenAlbumFolder() : OpenConsoleBackups())
                else
                    WriteLog("Rejected " messageType " payload.")

            ; The game notes window (2.9.0): the running game's note for it, as
            ; JSON the window checks; and the palette's open-or-close.
            case "GameNotesWindowState":
                if (StrLen(content) <= 220000 && SubStr(content, 1, 1) = "{")
                    RelayGameNotesState(content)
                else
                    WriteLog("Rejected GameNotesWindowState payload.")

            case "ToggleGameNotes":
                if (content = "")
                    SetTimer(ToggleGameNotesWindow, -1)
                else
                    WriteLog("Rejected ToggleGameNotes payload.")

            ; Storage (2.9.0): the caches' sizes, the image cache's limit, and
            ; clearing a cache. Only Maestro's own cache files are ever deleted.
            case "SetCacheLimit":
                if IsRaImageCacheLimit(content)
                    SetRaImageCacheLimit(content)
                else
                    WriteLog("Rejected SetCacheLimit payload.")

            case "ClearCache":
                if IsStorageCacheId(content)
                    ClearStorageCache(content)
                else
                    WriteLog("Rejected ClearCache payload.")

            case "SaveWorkspace":
                if (StrLen(content) <= 64)
                    SetTimer(SaveWorkspace.Bind(content), -1)

            case "RestoreWorkspace":
                if (StrLen(content) <= 64) {
                    HandleClose()
                    SetTimer(RestoreWorkspace.Bind(content), -150)
                }

            case "AddWorkspaceWindow":
                ; "name|window handle"; AHK reads the app from the window itself.
                if (StrLen(content) <= 70)
                    SetTimer(AddWorkspaceWindow.Bind(content), -1)

            case "PasteNote":
                if (StrLen(content) <= 262144)
                    SetTimer(PasteNote.Bind(content), -1)
                else
                    SendNotice("That note is too large to paste (256 KB limit).")

            case "CopyNote":
                if (StrLen(content) <= 262144)
                    CopyNote(content)
                else
                    SendNotice("That note is too large to copy (256 KB limit).")

            default:
                WriteLog("Rejected unknown frontend message type: " messageType)
        }

    } catch as err {
        WriteLog("Frontend message error: " err.Message)
    } finally {
        NoteSlowMessage(messageType, A_TickCount - started)
    }
}

; At most 20 a run, so a slow request asked for often can't fill the log.
NoteSlowMessage(messageType, ms) {
    global ASCS_StartedAt
    static noted := 0
    if (ms >= 1000 && ++noted <= 20)
        WriteLog(SlowMessageLine(messageType, ms, A_TickCount - ASCS_StartedAt))
}

; The messages whose whole check is one rule before their handler (2.14.2:
; before, a case each in HandleWebMessage's switch). A row is the rule, the
; handler, and what the log says when the rule refuses a payload, if anything.
; The rule:
;   "none"    no payload is looked at, and the handler takes none
;   "any"     the handler takes the payload as it is, and checks it itself
;   "empty"   only an empty payload, and the handler takes none
;   a number  a payload of at most that many characters
;   "^..."    a pattern the whole payload must match
; A name is here or in the switch, never both (the webview tests check).
WebMessageTable() {
    table := Map()
    table["GetNotes"] := ["empty", GetNotes, "Rejected GetNotes payload."]
    table["SaveNotes"] := ["any", SaveNotes]
    table["GetSettings"] := ["empty", SendSettings, "Rejected GetSettings payload."]
    table["SaveSettings"] := ["any", SaveUserSettings]
    table["WindowAction"] := ["any", HandleWindowAction]
    table["GetWeather"] := ["none", HandleGetWeather]
    table["SetWeather"] := ["any", SetWeather]
    table["GetHomeStats"] := [32, HandleGetHomeStats]
    ; 2.15.0: the Printer module's status, read only.
    table["GetPrinter"] := ["empty", HandleGetPrinter, "Rejected GetPrinter payload."]
    ; 2.15.0: its maintenance log, the whole of it with each change.
    table["GetPrinterCare"] := ["empty", SendPrinterCare, "Rejected GetPrinterCare payload."]
    table["SavePrinterCare"] := [8192, SavePrinterCare, "Rejected oversized printer maintenance payload."]
    table["CountdownTimer"] := ["any", CountdownTimer]
    table["SaveAlmanac"] := [2048, SaveAlmanac, "Rejected oversized almanac payload."]
    table["OpenWikipedia"] := [200, OpenWikipedia]
    table["GetLog"] := [32, HandleGetLog]
    table["GetSignInHistory"] := ["none", SendSignInHistory]
    table["GetGames"] := ["none", SendGames]
    table["GetGamesLive"] := ["none", SendGamesLive]
    table["GetRunning"] := ["none", SendRunningApps]
    table["LaunchGame"] := [48, LaunchGame]
    table["GetControllerInput"] := [4, SendControllerInput]
    table["StartControllerTester"] := [24, StartHidTester]
    table["StopControllerTester"] := ["none", StopHidTester]
    table["RumbleController"] := [4, RumbleController]
    table["RenameController"] := [64, RenameController]
    table["OpenBluetoothRename"] := ["none", OpenBluetoothRename]
    table["PowerArm"] := [16, PowerArm]
    table["PowerRun"] := [40, PowerRun]
    table["PowerCancel"] := ["none", CancelPowerAction]
    table["PowerAnyway"] := ["none", PowerAnyway]
    table["GetVolume"] := ["none", SendOutputVolume]
    table["SetVolume"] := [3, SetOutputVolume]
    ; 2.12.0: each app's volume, and media keys, in the power tray.
    table["GetAppVolumes"] := ["none", SendAppVolumes]
    table["SetAppVolume"] := [80, SetAppVolumeMessage]
    table["SetAppMute"] := [80, SetAppMuteMessage]
    table["MediaKey"] := [16, SendMediaKey]
    table["GetRecycleBin"] := ["none", SendRecycleBin]
    table["GetAudioDevices"] := ["none", SendAudioDevices]
    table["SelectAudioDevice"] := [120, SelectAudioDevice]
    table["GetGameDetails"] := [48, SendGameDetails]
    table["ShowGameFile"] := [48, ShowGameFile]
    table["GetCovers"] := [2048, SendCovers]
    table["GetGameSettings"] := ["none", SendGameSettings]
    table["SetShowCovers"] := ["any", SetShowCovers]
    table["SaveGameSettings"] := [4096, SaveGameSettings, "Rejected oversized games settings payload."]
    ; One game's achievements for the achievement browser (1.9.0).
    table["GetRaGame"] := ["any", FetchRaGame]
    ; 2.20.0: every game's time on all devices. The games played (once a day
    ; at most), one game's time by its id, and the times kept.
    table["GetRaCompletion"] := ["empty", FetchRaCompletion, "Rejected GetRaCompletion payload."]
    table["GetRaPlaytime"] := ["D)^\d{1,7}$", FetchRaPlaytime, "Rejected GetRaPlaytime payload."]
    table["GetRaPlaytimes"] := ["empty", SendRaPlaytimes, "Rejected GetRaPlaytimes payload."]
    ; Sync now in Games › Setup, and its Stop.
    table["SyncRaTimes"] := ["empty", StartRaSync, "Rejected SyncRaTimes payload."]
    table["StopRaSync"] := ["empty", StopRaSync, "Rejected StopRaSync payload."]
    ; 2.20.0: the play log's last 15 days, for the activity chart.
    table["GetPlayLog"] := ["empty", SendPlayLog, "Rejected GetPlayLog payload."]
    ; 2.22.0: Steam's achievements, read from its own files: every library
    ; game's count, and one game's list by its app id.
    table["GetSteamAchievements"] := ["D)^(refresh)?$", SendSteamAchievements, "Rejected GetSteamAchievements payload."]
    table["GetSteamGame"] := ["D)^[1-9]\d{0,9}$", SendSteamGame, "Rejected GetSteamGame payload."]
    ; Their icons, up to 20 a message, each "s:<app id>/<file>.jpg".
    table["GetSteamImages"] := ["D)^s:[1-9]\d{0,9}/[0-9A-Za-z_-]{1,96}\.jpg(,s:[1-9]\d{0,9}/[0-9A-Za-z_-]{1,96}\.jpg){0,19}$", SendSteamImages, "Rejected GetSteamImages payload."]
    table["RefreshRaPicture"] := ["none", RefreshRaPicture]
    table["GetRaImages"] := [600, SendRaImages]
    table["GetCalendarState"] := ["none", SendCalendarState]
    table["CalDav"] := [600000, CalendarRequest]
    table["ExportCalendarFile"] := [5300000, ExportCalendarFile]
    table["ImportCalendarFile"] := ["none", ImportCalendarFile]
    table["SetReminders"] := [60000, SetCalendarReminders]
    table["GetSound"] := ["any", SendSound]
    table["PlaySoundNative"] := ["any", PlaySoundNative]
    table["StopSoundNative"] := ["none", StopSoundNative]
    table["ShowSoundFile"] := ["any", ShowSoundFile]
    table["DeleteLeveledSound"] := [500, DeleteLeveledSound]
    table["DeleteLeveledSounds"] := [6000, DeleteLeveledSounds]
    table["RestoreAllSounds"] := ["none", RestoreAllSounds]
    table["SaveLeveledSound"] := [48000000, SaveLeveledSound]
    table["GetInUseSound"] := [100, SendInUseSound]
    table["GetStartupSounds"] := ["none", SendStartupSounds]
    table["SetStartupSound"] := [600, SetStartupSound]
    table["RemoveStartupSound"] := [4, RemoveStartupSound]
    table["SaveStartupOdds"] := [60, SaveStartupOdds]
    table["RestoreStartupSound"] := [10, RestoreStartupSound]
    table["UseLeveledSound"] := [48000000, UseLeveledSound]
    table["RestoreAscsSound"] := [20, RestoreAscsSound]
    table["GetWindowsSounds"] := ["none", SendWindowsSounds]
    table["SetWindowsSound"] := [600, SetWindowsSound]
    table["RestoreWindowsSound"] := [64, RestoreWindowsSound]
    table["PreviewWindowsSound"] := [64, PreviewWindowsSound]
    table["SetAscsSound"] := [600, SetAscsSound]
    table["SetSoundLibrary"] := [400, SetSoundLibrary]
    table["SetCustomSounds"] := [400, SetCustomSounds]
    table["SetupRetroAchievements"] := ["none", SetupRetroAchievements]
    table["OpenRetroAchievementsProfile"] := ["none", OpenRetroAchievementsProfile]
    table["OpenLogFile"] := [32, OpenLogFile]
    table["SaveQuickActions"] := [2048, SaveQuickActions, "Rejected oversized quick actions payload."]
    table["GetChords"] := ["empty", SendChords, "Rejected GetChords payload."]
    table["SaveChords"] := [32768, SaveChords, "Rejected oversized chords payload."]
    table["GetCharts"] := ["empty", SendCharts, "Rejected GetCharts payload."]
    table["SaveChart"] := [65536, SaveChart, "Rejected oversized chart payload."]
    table["DeleteChart"] := [24, DeleteChart, "Rejected DeleteChart payload."]
    table["GetExercises"] := ["empty", SendExercises, "Rejected GetExercises payload."]
    table["SaveExercise"] := [65536, SaveExercise, "Rejected oversized exercise payload."]
    table["DeleteExercise"] := [24, DeleteExercise, "Rejected DeleteExercise payload."]
    table["GetRhythms"] := ["empty", SendRhythms, "Rejected GetRhythms payload."]
    table["SaveRhythm"] := [16384, SaveRhythm, "Rejected oversized rhythm payload."]
    table["DeleteRhythm"] := [24, DeleteRhythm, "Rejected DeleteRhythm payload."]
    table["ShowExport"] := ["empty", ShowExport, "Rejected ShowExport payload."]
    table["SaveCommands"] := [65536, SaveCustomCommands, "Rejected oversized custom command payload."]
    ; 2.12.0: routines (starting one is in the switch).
    table["GetRoutines"] := ["none", SendRoutines]
    table["SaveRoutines"] := [65536, SaveRoutines, "Rejected oversized routines payload."]
    table["StopRoutine"] := ["none", StopRoutine]
    ; Backups (2.1.0; choosing the folder is in the switch).
    table["SaveBackups"] := ["^[01]\|\d{4}$", SaveBackupSettings, "Rejected invalid backup settings."]
    table["BackupNow"] := ["empty", BackupNow, "Rejected BackupNow payload."]
    table["OpenBackupsFolder"] := ["empty", OpenBackupsFolder, "Rejected OpenBackupsFolder payload."]
    ; The console hub (2.9.0; the rest is in the switch).
    table["SetPayloadChoice"] := ["^\d{1,2}\|[01]$", SetPayloadChoice, "Rejected SetPayloadChoice payload."]
    table["SetConsoleUpdated"] := ["^(switch|3ds|wiiu)\|(\d{4}-\d\d-\d\d)?$", SetConsoleUpdated, "Rejected SetConsoleUpdated payload."]
    table["OpenConsoleLink"] := ["^(hekate|atmosphere|luma|aroma)$", OpenConsoleLink, "Rejected OpenConsoleLink payload."]
    ; Storage (2.9.0; the cache's limit and clearing are in the switch).
    table["GetStorage"] := ["empty", SendStorage, "Rejected GetStorage payload."]
    ; 2.18.0: Preferences › iPhone Sync. Addresses are checked again in
    ; PairPhone; the firewall's command is Maestro's own, never the page's.
    table["GetPhoneSync"] := ["empty", GetPhoneSync, "Rejected GetPhoneSync payload."]
    table["PairPhone"] := ["D)^\d{1,3}(\.\d{1,3}){3}\|\d{1,3}(\.\d{1,3}){3}$", PairPhoneMessage, "Rejected PairPhone payload."]
    table["SetPhoneSync"] := ["D)^[01]$", SetPhoneSyncMessage, "Rejected SetPhoneSync payload."]
    table["AllowPhoneFirewall"] := ["empty", AllowPhoneFirewall, "Rejected AllowPhoneFirewall payload."]
    table["RemovePhoneFirewall"] := ["empty", RemovePhoneFirewall, "Rejected RemovePhoneFirewall payload."]
    table["ForgetPhone"] := ["empty", ForgetPhoneMessage, "Rejected ForgetPhone payload."]
    table["DismissPhoneRefused"] := ["D)^\d{9,11}\|\d{1,3}$", DismissPhoneRefused, "Rejected DismissPhoneRefused payload."]
    table["ShowPhoneCertificate"] := ["empty", ShowPhoneCertificate, "Rejected ShowPhoneCertificate payload."]
    table["GetWorkspaces"] := ["none", SendWorkspaces]
    table["DeleteWorkspace"] := [64, DeleteWorkspace]
    ; "old|new" (1.9.0); both names are validated.
    table["RenameWorkspace"] := [130, RenameWorkspace]
    ; One saved window's place and switches (1.10.0); all validated.
    table["SetWorkspaceWindow"] := [120, SetWorkspaceWindow]
    table["RemoveWorkspaceWindow"] := [50, RemoveWorkspaceWindow]
    table["DuplicateWorkspace"] := [130, DuplicateWorkspace]
    table["GetLaunchRules"] := ["none", SendLaunchRules]
    ; A window handle from the open-window list (1.10.0).
    table["RememberWindowRule"] := [20, RememberWindowRule]
    table["RuleFromWorkspaceWindow"] := [50, RuleFromWorkspaceWindow]
    table["SetLaunchRuleEnabled"] := [270, SetLaunchRuleEnabled]
    table["DeleteLaunchRule"] := [270, DeleteLaunchRule]
    table["GetWindows"] := ["none", SendWindowList]
    table["FocusWindow"] := ["any", FocusWindowFromPalette]
    table["SearchWeb"] := [1000, SearchWeb]
    table["OpenNoteLink"] := [2048, OpenNoteLink]
    table["SearchFiles"] := [1000, SearchFiles]
    return table
}

; One message by its row of WebMessageTable.
RunWebMessage(row, content) {
    rule := row[1], handler := row[2]
    if (rule == "none")
        return handler()
    if (rule == "any")
        return handler(content)
    if (rule == "empty") {
        if (content = "")
            return handler()
    } else if IsInteger(rule) {
        if (StrLen(content) <= rule)
            return handler(content)
    } else if RegExMatch(content, rule) {
        return handler(content)
    }
    if (row.Length > 2)
        WriteLog(row[3])
}

StartDashboardPolling() {
    global ASCS_PageReady

    if !ASCS_PageReady
        return

    SampleCpuUsage()   ; baseline for the first reading
    SetTimer(PushDashboard, 5000)
    RequestDashboardPush(300)
}

; Coalesces metric requests into one push on a timer, so that message
; handlers and hotkeys never wait on metric collection.
RequestDashboardPush(delay := 1) {
    SetTimer(PushDashboardOnce, -delay)
}

PushDashboardOnce(*) {
    PushDashboard()
}

IsDashboardWindowVisible() {
    global ASCS_App

    ; Asked before the window exists while starting (2.0.0): no window, nothing to show.
    if !IsObject(ASCS_App)
        return false
    ; Asked of the window itself (2.7.1): found by its handle, a window on
    ; another desktop counted as missing ("Target window not found").
    return DllCall("IsWindowVisible", "Ptr", ASCS_App.Hwnd, "Int")
        && !DllCall("IsIconic", "Ptr", ASCS_App.Hwnd, "Int")
}

HandleWindowAction(action) {
    global ASCS_App

    switch action {
        case "minimize":
            WinMinimize("ahk_id " ASCS_App.Hwnd)
            SetTimer(PushDashboard, 0)

        case "maximize":
            if (WinGetMinMax("ahk_id " ASCS_App.Hwnd) = 1)
                WinRestore("ahk_id " ASCS_App.Hwnd)
            else
                WinMaximize("ahk_id " ASCS_App.Hwnd)

        case "close":
            HandleClose()

        default:
            WriteLog("Rejected invalid window action.")
    }
}

SendToFrontend(json) {
    global ASCS_App
    global ASCS_PageReady

    if !ASCS_PageReady
        return false

    try {
        ASCS_App.PostWebMessageAsJson(json)
        return true
    } catch as err {
        WriteLog("Frontend messaging error: " err.Message)
        return false
    }
}

; A notice in the page's toast, whether or not the window can be seen (2.14.2:
; one place for what 34 sends wrote out). NotifyFrontend sends one only while the
; window shows; ShowNotice uses Maestro's own toast while another window is in front.
SendNotice(message) => SendToFrontend('{"type":"notice","message":' JsonQuote(message) '}')

#Include lib\features\Launcher.ahk
#Include lib\features\Notes.ahk
#Include lib\features\Dashboard.ahk
#Include lib\features\ActivityLog.ahk
#Include lib\features\Tray.ahk
#Include lib\features\ActivityFeed.ahk
#Include lib\features\Almanac.ahk
#Include lib\features\HomeExtras.ahk
#Include lib\features\Printer.ahk
#Include lib\features\Logs.ahk
#Include lib\features\Games.ahk
#Include lib\features\PlayLog.ahk
#Include lib\features\RaTimes.ahk
#Include lib\features\SteamAchievements.ahk
#Include lib\features\Sounds.ahk
#Include lib\features\Calendar.ahk
#Include lib\features\PhoneSync.ahk
#Include lib\features\Power.ahk
#Include lib\features\Mixer.ahk
#Include lib\features\Workspaces.ahk
#Include lib\features\Desktops.ahk
#Include lib\features\Rules.ahk
#Include lib\features\Notices.ahk
#Include lib\features\Commands.ahk
#Include lib\features\Routines.ahk
#Include lib\features\QuickCapture.ahk
#Include lib\features\PaletteWindows.ahk
#Include lib\features\QuickActions.ahk
#Include lib\features\Chords.ahk
#Include lib\features\SavedItems.ahk
#Include lib\features\Charts.ahk
#Include lib\features\Counterpoint.ahk
#Include lib\features\Rhythm.ahk
#Include lib\features\Backups.ahk
#Include lib\features\Storage.ahk
#Include lib\features\GameNotesWindow.ahk
#Include lib\features\Consoles.ahk
