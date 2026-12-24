#Requires AutoHotkey v2.0 64-bit
#SingleInstance Off
#NoTrayIcon
#Warn All, StdOut
#Warn LocalSameAsGlobal, Off   ; test-level variables are globals here

; Unit tests for lib\ASCS.Core.ahk, (2.14.2) lib\features\SavedItems.ahk,
; (2.20.0) lib\features\RaTimes.ahk and (2.22.0) lib\features\SteamAchievements.ahk,
; which write files: each runs on a folder of its own in %TEMP%, removed after,
; with the page, the log, the site and (2.22.0) Steam's folder stood in for
; here. Run through tests\run-tests.ps1, or:
;   AutoHotkey64.exe tests\core.tests.ahk <results-file>
; Writes "PASS n FAIL m" plus one line per failure; exit code 1 on failure.

#Include %A_ScriptDir%\..\lib\ASCS.Core.ahk
#Include %A_ScriptDir%\..\lib\features\SavedItems.ahk
#Include %A_ScriptDir%\..\lib\features\RaTimes.ahk
#Include %A_ScriptDir%\..\lib\features\SteamAchievements.ahk

global Passed := 0
global Failures := []
global ResultsPath := A_Args.Length ? A_Args[1] : A_ScriptDir "\core.results.txt"

; Report unexpected runtime errors instead of showing a blocking dialog.
OnError(ReportCrash)
ReportCrash(err, mode) {
    try FileDelete(ResultsPath)
    FileAppend("PASS 0 FAIL 1`nFAIL: crashed: " err.Message " (" err.What ", line " err.Line ")`n",
        ResultsPath, "UTF-8")
    ExitApp(2)
}

Check(name, condition) {
    global Passed, Failures
    if condition
        Passed++
    else
        Failures.Push(name)
}

Equal(name, actual, expected) {
    Check(name " (expected [" expected "], got [" actual "])", actual == expected)
}

Throws(name, callback, fragment := "") {
    try {
        callback()
    } catch as err {
        Check(name " (message: " err.Message ")", fragment = "" || InStr(err.Message, fragment))
        return
    }
    Check(name " (did not throw)", false)
}

; Stand-ins for the page and the log, for SavedItems.ahk.
global Sent := [], Logged := []
SendToFrontend(json) {
    global Sent
    Sent.Push(json)
    return true
}
WriteLog(message := "") {
    global Logged
    Logged.Push(message)
}
LastSent() => Sent.Length ? Sent[Sent.Length] : ""
LastLogged() => Logged.Length ? Logged[Logged.Length] : ""

; Stand-ins for RaTimes.ahk (2.20.0): the sign-in, where its files go, the
; lines the page is sent, and the site. RaSite holds each reply by endpoint
; and offset or game ("GetGameInfoAndUserProgress|40"); one starting with "!"
; is a failure with that message. Replies come on a timer, as real ones do.
global ASCS_RaPlaytimes := 0, ASCS_RaSyncedAt := 0, ASCS_RaSync := 0, ASCS_RaSyncGap := 10
global RaDir := A_Temp "\maestro-core-tests-ra", RaUser := "Lion", RaSite := Map(), RaAsked := [], RaUrls := [], RaTextSent := []
RetroAchievementsCredentials() => RaUser = "" ? "" : Map("user", RaUser, "key", "k")
RaDiskCachePath(kind) => RaDir "\retroachievements-" kind ".txt"
SendRetroAchievementsText(kind, text) => RaTextSent.Push(kind)
HttpGetAsync(name, url, onDone, maxBytes := 2000000, binary := false, options := 0) {
    global RaAsked, RaUrls, RaSite
    key := RegExMatch(url, "API_(\w+)\.php\?.*&[og]=(\d+)$", &m) ? m[1] "|" m[2] : url
    RaAsked.Push(key), RaUrls.Push(url)
    reply := RaSite.Has(key) ? RaSite[key] : "!nothing for " key
    SetTimer(() => SubStr(reply, 1, 1) = "!" ? onDone(false, SubStr(reply, 2)) : onDone(true, reply), -1)
}
; Waits for Sync now to end, or for `ready`.
WaitRaSync(ready := "") {
    start := A_TickCount
    while (A_TickCount - start < 5000) {
        if (ready ? ready() : !IsObject(ASCS_RaSync))
            return true
        Sleep(5)
    }
    return false
}
SentOfType(type) {
    found := []
    for json in Sent
        if InStr(json, '{"type":"' type '"')
            found.Push(json)
    return found
}

; ------------------------------------------------------------ shortcuts
used := Map()
Equal("key normalizes to lowercase", CheckShortcutKey(" Q ", "Quick Notes", used), "q")
Throws("reserved key rejected", () => CheckShortcutKey("b", "Calc", Map()), "reserved")
; 2.9.0: the console hub.
Equal("a payload path is a whole path to a .bin", IsSafePayloadPath("J:\Console Homebrew\switch's brew\hekate_ctcaer_6.5.1.bin"), true)
Equal("not relative, not another kind, not with cmd's characters", IsSafePayloadPath("hekate.bin") || IsSafePayloadPath("C:\x\a.exe") || IsSafePayloadPath("C:\x\a&b.bin") || IsSafePayloadPath("C:\x\a!.bin") || IsSafePayloadPath("C:\x\a%PATH%.bin") || IsSafePayloadPath('C:\x\a".bin'), false)
Equal("nor climbing", IsSafePayloadPath("C:\x\..\a.bin"), false)
Equal("favorites, relative to TegraRcmGUI's folder", JoinList(ParseTegraFavorites("..\..\Users\me\Downloads\Lockpick_RCM.bin`r`nJ:\brew\hekate.bin`r`n`r`n..\..\..\..\..\x.bin", "C:\Program Files (x86)\TegraRcmGUI")), "C:\Users\me\Downloads\Lockpick_RCM.bin,J:\brew\hekate.bin")
Equal("the preset's payload", ParseTegraPreset("PAYLOAD_FILE=J:\brew\hekate_ctcaer_6.5.1.bin`r`nAUTO_INJECT=FALSE"), "J:\brew\hekate_ctcaer_6.5.1.bin")
Equal("no preset", ParseTegraPreset("AUTO_INJECT=FALSE"), "")
BytesOf(text) {
    bytes := Buffer(StrLen(text), 0)
    loop StrLen(text)
        NumPut("UChar", Ord(SubStr(text, A_Index, 1)) & 0xFF, bytes, A_Index - 1)
    return bytes
}
Equal("hekate's version from its marker", HekateVersion(BytesOf("xxICTCabcICTC651yy")), "6.5.1")
Equal("an old hekate", HekateVersion(BytesOf("ICTC500")), "5.0.0")
Equal("no marker, no version", HekateVersion(BytesOf("Fusee payload")), "")
Equal("Luma's version", LumaVersion(BytesOf("..Luma3DS v13.1.2..")), "13.1.2")
Equal("no Luma, no version", LumaVersion(BytesOf("boot.firm")), "")
CardHas(folders) => (name) => InStr("|" folders "|", "|" name "|") > 0
Equal("a Switch card", ConsoleOfCard(CardHas("atmosphere|Nintendo")), "switch")
Equal("a stock Switch card", ConsoleOfCard(CardHas("Nintendo\Contents")), "switch")
Equal("a 3DS card", ConsoleOfCard(CardHas("Nintendo 3DS|luma")), "3ds")
Equal("a Wii U card", ConsoleOfCard(CardHas("wiiu\environments|wiiu")), "wiiu")
Equal("any other card", ConsoleOfCard(CardHas("DCIM")), "")
Equal("an album photo's place", AlbumTarget("Nintendo\Album\2026\11\08\2026110812345600-ABCDEF.jpg"), "2026\11\2026110812345600-ABCDEF.jpg")
Equal("a clip too", AlbumTarget("Nintendo\Album\2026\11\08\clip.mp4"), "2026\11\clip.mp4")
Equal("nothing else", AlbumTarget("Nintendo\Album\2026\11\08\..\x.jpg") AlbumTarget("Nintendo\Contents\x.jpg") AlbumTarget("Nintendo\Album\2026\11\08\x.exe"), "")
Equal("backups past five go, oldest first", JoinList(BackupsToPrune(["hekate_ipl-20261101-100000.ini", "hekate_ipl-20261105-100000.ini", "hekate_ipl-20261102-100000.ini", "other.txt", "hekate_ipl-20261103-100000.ini", "hekate_ipl-20261104-100000.ini", "hekate_ipl-20261106-100000.ini"], 5)), "hekate_ipl-20261101-100000.ini")
Equal("five or fewer, none go", BackupsToPrune(["a-20261101-100000.ini"], 5).Length, 0)
Equal("a push that smashed the stack", RcmPushResult(0, "Smashed the stack with a 0x7000 byte SETUP request!")["ok"], true)
Equal("no Switch in RCM mode", RcmPushResult(-3, "TegraRcmSmash (32bit) 1.2.1-3 by rajkosto")["message"], "No Switch in RCM mode was found. Hold Volume Up and press Power with the jig in, then try again.")
Equal("anything else says the code", RcmPushResult(-7, "")["message"], "The payload wasn't sent (TegraRcmSmash said -7).")
Throws("G is reserved for the game notes window (2.9.0)", () => CheckShortcutKey("g", "Calc", Map()), "reserved")
Equal("a game note's key: letters and digits", IsGameNoteKey("bravefencermusashi2") && IsGameNoteKey("ゼルダの伝説"), true)
Equal("not punctuation, spaces, line breaks or nothing", IsGameNoteKey("a b") || IsGameNoteKey("a`nb") || IsGameNoteKey("..") || IsGameNoteKey(""), false)
Equal("nor longer than 160", IsGameNoteKey(StrReplace(Format("{:161}", ""), " ", "a")), false)
Throws("duplicate key names owner", () => CheckShortcutKey("q", "Other", used), "Quick Notes")
Throws("digit rejected", () => CheckShortcutKey("1", "Calc", Map()), "single letter")
Throws("required empty rejected", () => CheckShortcutKey("", "Calc", Map()), "single letter")
Equal("optional empty allowed", CheckShortcutKey("", "Cmd", Map(), true), "")

; ------------------------------------------------------------ drives
drives := ParseDriveList("c:, j:")
Equal("drive list parsed", JoinArray(drives, ","), "C:,J:")
Throws("duplicate drives rejected", () => ParseDriveList("C:,c:"), "unique")
Throws("bad drive rejected", () => ParseDriveList("CC:"), "colon")
Throws("13 drives rejected", () => ParseDriveList("C:,D:,E:,F:,G:,H:,I:,J:,K:,L:,M:,N:,O:"), "12")
Throws("empty drive list rejected", () => ParseDriveList(""))

; ------------------------------------------------------------ Explorer names
Throws("invalid character rejected", () => ValidateExplorerItemName("a<b", "folder"), "character")
Throws("device name rejected", () => ValidateExplorerItemName("CON", "folder"), "reserved")
Throws("trailing period rejected", () => ValidateExplorerItemName("x.", "folder"), "period")
Throws("file needs extension", () => ValidateExplorerItemName("notes", "file"), "extension")
ValidateExplorerItemName("notes.txt", "file")
Check("valid file name accepted", true)

; ------------------------------------------------------------ workspaces
Equal("workspace name trimmed", ValidateWorkspaceName("  Coding "), "Coding")
Throws("workspace slash rejected", () => ValidateWorkspaceName("a/b"), "letters")
Throws("workspace device name rejected", () => ValidateWorkspaceName("CON"), "reserved")
Throws("workspace 41 chars rejected", () => ValidateWorkspaceName("a" StrRepeat("b", 40)), "40")
Throws("workspace empty rejected", () => ValidateWorkspaceName(""), "name")
Check("default name: empty", IsDefaultWorkspaceName(""))
Check("default name: case-insensitive", IsDefaultWorkspaceName(" Default "))
Check("named workspace is not default", !IsDefaultWorkspaceName("Coding"))

Check("valid executable accepted", IsValidWorkspaceExecutable(A_AhkPath, "AutoHotkey64.exe"))
Check("process mismatch rejected", !IsValidWorkspaceExecutable(A_AhkPath, "other.exe"))
Check("quoted path rejected", !IsValidWorkspaceExecutable('C:\a"b.exe', 'a"b.exe'))
Check("relative path rejected", !IsValidWorkspaceExecutable("tool.exe", "tool.exe"))
Check("Terminal accepted without readable path",
    IsValidWorkspaceExecutable("C:\Program Files\WindowsApps\X\WindowsTerminal.exe", "WindowsTerminal.exe"))

Equal("Explorer relaunch opens folder",
    GetWorkspaceLaunchCommand(Map("process", "explorer.exe", "folder", A_WinDir, "path", "C:\Windows\explorer.exe")),
    'explorer.exe "' A_WinDir '"')
Equal("Explorer missing folder falls back",
    GetWorkspaceLaunchCommand(Map("process", "explorer.exe", "folder", "C:\no\such\folder", "path", "")),
    "explorer.exe")
; 1.9.2: a new calendar event can be a quick action.
Equal("quick action: new calendar event", ValidateQuickActionId("calendar:new"), "calendar:new")
Equal("quick action: start or stop the metronome", ValidateQuickActionId("metronome:toggle"), "metronome:toggle")
Throws("quick action: an unknown kind", () => ValidateQuickActionId("calc:1"))

; 1.9.1: Super+E and Super+Shift+E both follow "Open File Explorer to"; /n opens Documents.
launcherSource := FileRead(A_ScriptDir "\..\lib\features\Launcher.ahk", "UTF-8")
Check("Explorer is never opened with /n", !InStr(launcherSource, 'explorer.exe /n'))

; 1.9.1: which game RetroArch is running.
Equal("RetroArch: started by ASCS", RetroArchContentFromCommandLine('"C:\Retroarch\retroarch.exe" -L "C:\Retroarch\cores\gx.dll" "J:\Sega\Golden Axe (World).zip#Golden Axe (World).md"'), "Golden Axe (World)")
Equal("RetroArch: no game", RetroArchContentFromCommandLine('"C:\Retroarch\retroarch.exe"'), "")
Equal("RetroArch: only options", RetroArchContentFromCommandLine('retroarch.exe -f --verbose -c "C:\x.cfg"'), "")
Equal("RetroArch: flag then game", RetroArchContentFromCommandLine('retroarch.exe -f "J:\PS1\Musashi.cue"'), "Musashi")
raHistory := [Map("path", "J:\a\Golden Axe (World).zip#g.md", "coreName", "Sega - MS/GG/MD/CD (Genesis Plus GX)"),
    Map("path", "J:\b\Musashi.cue", "coreName", "Sony - PlayStation (Beetle PSX)")]
Equal("RetroArch history: by the core in the title", RetroArchGameFromHistory(raHistory, "RetroArch Beetle PSX 0.9.44"), "Musashi")
Equal("RetroArch history: the menu names no core", RetroArchGameFromHistory(raHistory, "RetroArch"), "")
Equal("RetroArch history: an unknown core", RetroArchGameFromHistory(raHistory, "RetroArch Snes9x 1.6"), "")
Equal("RetroArch title: adds the game", RetroArchTitleWithGame("RetroArch Beetle PSX 0.9", "Musashi"), "RetroArch || Musashi")
Equal("RetroArch title: none at the menu", RetroArchTitleWithGame("RetroArch", "Musashi"), "RetroArch")
Check("RetroArch: a core in the title", RetroArchShowsCore("RetroArch Beetle PSX 0.9 || FPS: 60"))
Check("RetroArch: the menu shows no core", !RetroArchShowsCore("RetroArch"))
Equal("RetroArch: kept while loading", RetroArchKeptGame("Musashi", false, "RetroArch"), "Musashi")
Equal("RetroArch: kept while running", RetroArchKeptGame("Musashi", true, "RetroArch Beetle PSX"), "Musashi")
Equal("RetroArch: dropped after Close Content", RetroArchKeptGame("Musashi", true, "RetroArch"), "")
Equal("RetroArch title: and reads back", EmulatorGameName("retroarch", RetroArchTitleWithGame("RetroArch Beetle PSX", "Musashi")), "Musashi")
Equal("RetroArch title: keeps a title with a game", RetroArchTitleWithGame("RetroArch X || Zelda || FPS: 60", "Other"), "RetroArch X || Zelda || FPS: 60")
Equal("RetroArch title: FPS isn't a game", EmulatorGameName("retroarch", "RetroArch X || FPS: 60"), "")

; 1.9.1: sign-in timings.
signInLine := "2026-11-08 10:28:15  Sign-in: Timeline (ms): taskbar created 2515, Open-Shell started -1, taskbar shown 2515, RetroBar started 2625, RetroBar bar shown 4937, apps started 5171, Keychron started 5515; startup sound The Microsoft Sound (+2.0 dB).wav"
signInTimes := ParseSignInTimeline(signInLine)
Equal("sign-in: RetroBar", signInTimes["retrobar"], 4937)
Equal("sign-in: apps", signInTimes["apps"], 5171)
Equal("sign-in: sound", signInTimes["sound"], "The Microsoft Sound (+2.0 dB).wav")
Equal("sign-in: an older line finishes at its last time", signInTimes["finished"], 5515)
signInFinished := ParseSignInTimeline(StrReplace(signInLine, "Keychron started 5515;", "Keychron started 5515, finished 7204;"))
Equal("sign-in: finished", signInFinished["finished"], 7204)
Equal("sign-in: finished doesn't change the rest", signInFinished["keychron"], 5515)
Equal("sign-in: finished without Keychron", ParseSignInTimeline(StrReplace(signInLine, "Keychron started 5515;", "Keychron started -1, finished 5300;"))["finished"], 5300)
Equal("sign-in: an older line without Keychron", ParseSignInTimeline(StrReplace(signInLine, "Keychron started 5515;", "Keychron started -1;"))["finished"], 5171)
Check("sign-in: the history has it", InStr(SignInHistoryJson(StrReplace(signInLine, "Keychron started 5515;", "Keychron started 5515, finished 7204;")), '"finished":7204'))
Check("sign-in: the plain history shows the file's name", InStr(SignInHistoryJson(signInLine), '"sound":"The Microsoft Sound (+2.0 dB)"'))
soundLibrary := "C:\Sounds"
Equal("sound OS: The Microsoft Sound", SoundOsFromPath("C:\Sounds\(1998) Windows 98\The Microsoft Sound.wav", soundLibrary), "Windows 98")
Equal("sound OS: a Startup file", SoundOsFromPath("C:\Sounds\(2001) Windows XP\Windows XP Startup.wav", soundLibrary), "Windows XP")
Equal("sound OS: plain Startup.wav", SoundOsFromPath("C:\Sounds\(2009) Windows 7\Startup.wav", soundLibrary), "Windows 7")
Equal("sound OS: in a theme folder", SoundOsFromPath("C:\Sounds\(2009) Windows 7\Delta\Windows Logon Sound.wav", soundLibrary), "Windows 7")
Equal("sound OS: start.wav is the Start click", SoundOsFromPath("C:\Sounds\(1998) Windows 98\START.WAV", soundLibrary), "")
Equal("sound OS: another Windows sound", SoundOsFromPath("C:\Sounds\(1998) Windows 98\Chord.wav", soundLibrary), "")
Equal("sound OS: your own folder", SoundOsFromPath("C:\Sounds\My Sounds\Startup.wav", soundLibrary), "")
Equal("sound OS: outside the library", SoundOsFromPath("D:\Music\The Microsoft Sound.wav", soundLibrary), "")
same := path => path
Equal("sound label: a Windows startup sound", SignInSoundLabel("C:\Sounds\(2000) Windows Me\The Microsoft Sound.wav", soundLibrary, same), "Windows Me")
Equal("sound label: a leveled copy by its original", SignInSoundLabel("C:\Sounds\ASCS Leveled\The Microsoft Sound (+2.0 dB).wav", soundLibrary, path => "C:\Sounds\(2000) Windows Me\The Microsoft Sound.wav"), "Windows Me")
Equal("sound label: a custom sound keeps its name", SignInSoundLabel("D:\Music\Fanfare.wav", soundLibrary, same), "Fanfare")
Equal("sound label: no original known keeps its name", SignInSoundLabel("The Microsoft Sound (+9.0 dB).wav", soundLibrary, path => ""), "The Microsoft Sound (+9.0 dB)")
Equal("sound label: Windows' own XP copy", SignInSoundLabel("C:\Windows\Media\Windows XP Startup.wav", soundLibrary, same), "Windows XP")
Check("sign-in: the history uses the label", InStr(SignInHistoryJson(signInLine, , logged => "Windows Me"), '"sound":"Windows Me"'))
Check("sign-in: a logged path isn't taken for a time", ParseSignInTimeline(StrReplace(signInLine, "The Microsoft Sound (+2.0 dB).wav", "C:\Sounds\(1998) Windows 98\The Microsoft Sound.wav"))["retrobar"] = 4937)
Equal("sign-in: time", signInTimes["time"], "2026-11-08T10:28:15")
testRunLine := "2026-11-04 17:23:29  Sign-in: Timeline (ms): taskbar created -1, Open-Shell started -1, taskbar shown -1, RetroBar started -1, RetroBar bar shown -1, apps started 63, Keychron started -1"
Check("sign-in: a test run is left out", !IsObject(ParseSignInTimeline(testRunLine)))
Check("sign-in: a test with the taskbar already up is left out", !IsObject(ParseSignInTimeline("2026-11-03 13:31:01  Sign-in: Timeline (ms): taskbar created 16, Open-Shell started 16, taskbar shown 16, RetroBar started 141, RetroBar bar shown 1250, apps started 1250, Keychron started 1594")))
Check("sign-in: other lines are left out", !IsObject(ParseSignInTimeline("2026-11-08 10:24:31  Configure: done")))
Check("sign-in: newest first", InStr(SignInHistoryJson(StrReplace(signInLine, "10:28:15", "09:00:00") "`r`n" testRunLine "`r`n" signInLine), '[{"time":"2026-11-08T10:28:15"') = 1)
Equal("sign-in: an empty log", SignInHistoryJson(""), "[]")
Check("sign-in: at most ten", StrSplit(SignInHistoryJson(signInLine "`n" signInLine "`n" signInLine, 2), '"time"').Length = 3)

; 1.9.1: suspended system windows aren't part of a workspace.
Check("ghost: cloaked, no desktop, not pinned", IsGhostDesktopWindow(true, -1, false))
Check("ghost: a real window on another desktop stays", !IsGhostDesktopWindow(true, 2, false))
Check("ghost: desktop 0 counts as a desktop", !IsGhostDesktopWindow(true, 0, false))
Check("ghost: a pinned window stays", !IsGhostDesktopWindow(true, -1, true))
Check("ghost: an uncloaked window stays", !IsGhostDesktopWindow(false, -1, false))
Check("saved ghost: -1 without the pin", IsGhostWorkspaceRecord(-1, false))
Check("saved ghost: -1 with the pin is pinned to all", !IsGhostWorkspaceRecord(-1, true))
Check("saved ghost: -2 is the current desktop", !IsGhostWorkspaceRecord(-2, false))
Check("saved ghost: a real desktop stays", !IsGhostWorkspaceRecord(1, false))
Equal("count: one window", WorkspaceCountText(1), "1 window")
Equal("count: one window, one desktop", WorkspaceCountText(1, 1), "1 window")
Equal("count: several on one desktop", WorkspaceCountText(5, 1), "5 windows")
Equal("count: no desktop information", WorkspaceCountText(2, 0), "2 windows")
Equal("count: across desktops", WorkspaceCountText(3, 2), "3 windows across 2 desktops")

; 1.9.1: the sign-in task check.
Equal("sign-in task: all well", StartupTaskWarning(["Startup - Sign-in"]), "")
Check("sign-in task: an old task is named as the cause",
    InStr(StartupTaskWarning(["Startup - Sign-in", "Startup - Play XP Startup Sound"]), "older startup task"))
Check("sign-in task: the state found on 2026-11-08 warns",
    InStr(StartupTaskWarning(["Startup - Play XP Startup Sound", "Startup - RetroBar", "Startup - Open-Shell",
        "Startup - Keychron Assistant", "Startup - Startup Items"]), "Configure-Startup.ps1"))
Check("sign-in task: missing", InStr(StartupTaskWarning([]), "sign-in task is missing"))
Check("sign-in task: names ignore case", StartupTaskWarning(["startup - sign-in"]) = "")
Equal("sign-in task: every name is listed once", RetiredStartupTasks().Length, 8)
Check("sign-in task: the warning fits the activity feed", StrLen(StartupTaskWarning([])) <= 200)

Equal("Terminal relaunch uses wt",
    GetWorkspaceLaunchCommand(Map("process", "WindowsTerminal.exe", "folder", "", "path", "x")),
    "wt.exe -w new")
Equal("other apps relaunch by path",
    GetWorkspaceLaunchCommand(Map("process", "code.exe", "folder", "", "path", "C:\Apps\code.exe")),
    '"C:\Apps\code.exe"')

; Matching: exact titles/folders first, then any window of the same process.
records := [
    Map("process", "WindowsTerminal.exe", "title", "A", "folder", ""),
    Map("process", "WindowsTerminal.exe", "title", "B", "folder", ""),
    Map("process", "explorer.exe", "title", "", "folder", "C:\X"),
    Map("process", "explorer.exe", "title", "", "folder", "C:\Y"),
    Map("process", "code.exe", "title", "Editor", "folder", "")
]
candidates := Map("windowsterminal.exe", [101, 102], "explorer.exe", [201, 202])
titles := Map(101, "B", 102, "Z")
folders := Map(201, "C:\Y", 202, "C:\X")
matches := MatchWorkspaceRecords(records, candidates, Map(), (hwnd) => titles[hwnd], folders)
Equal("exact title wins over order", matches[2], 101)
Equal("unmatched title takes leftover window", matches[1], 102)
Equal("Explorer matched by folder (X)", matches[3], 202)
Equal("Explorer matched by folder (Y)", matches[4], 201)
Check("record without windows is unmatched", !matches.Has(5))
claimed := Map(102, true)
matches := MatchWorkspaceRecords(records, candidates, claimed, (hwnd) => titles[hwnd], folders)
Check("claimed windows are not reused", !matches.Has(1) && matches[2] = 101)

; ------------------------------------------------------------ custom commands
command := ValidateCustomCommand(" Mail ", "URL", "https://mail.example.com/inbox", "M")
Equal("command name trimmed", command["name"], "Mail")
Equal("command kind normalized", command["kind"], "url")
Equal("command key lowercased", command["key"], "m")
Throws("non-http link rejected", () => ValidateCustomCommand("x", "url", "ftp://host"), "http")
Throws("missing app rejected", () => ValidateCustomCommand("x", "app", "C:\no\such\app.exe"), "not found")
Throws("non-exe app rejected", () => ValidateCustomCommand("x", "app", "C:\Windows\win.ini"), ".exe")
Equal("existing app accepted", ValidateCustomCommand("AHK", "app", A_AhkPath)["target"], A_AhkPath)
Equal("existing folder accepted", ValidateCustomCommand("Win", "folder", A_WinDir)["kind"], "folder")
Throws("relative folder rejected", () => ValidateCustomCommand("x", "folder", "Projects"), "full path")
Throws("unknown kind rejected", () => ValidateCustomCommand("x", "script", "a"), "Application")
Throws("pipe in name rejected", () => ValidateCustomCommand("a|b", "url", "https://x.y"), "|")
Throws("long name rejected", () => ValidateCustomCommand(StrRepeat("n", 49), "url", "https://x.y"), "48")

Equal("empty payload", ParseCustomCommandsPayload("").Length, 0)
Equal("one payload row", ParseCustomCommandsPayload("Mail`turl`thttps://x.y`t`n").Length, 1)
Throws("malformed payload rejected", () => ParseCustomCommandsPayload("a`tb`tc"), "malformed")
many := ""
Loop 31
    many .= "n" A_Index "`turl`thttps://x.y`t`n"
Throws("31 commands rejected", () => ParseCustomCommandsPayload(many), "30")

; ------------------------------------------------------------ quick actions
Equal("quick action id trimmed", ValidateQuickActionId(" view:notes "), "view:notes")
Equal("custom command id with spaces", ValidateQuickActionId("cmd:My tool"), "cmd:My tool")
Throws("unknown quick action kind rejected", () => ValidateQuickActionId("exec:calc.exe"), "not valid")
Throws("quick action with a pipe rejected", () => ValidateQuickActionId("cmd:a|b"), "not valid")
Throws("quick action with control characters rejected", () => ValidateQuickActionId("view:notes`tx"), "not valid")
Throws("empty quick action rejected", () => ValidateQuickActionId("view:"), "not valid")
Equal("quick actions parsed, duplicates dropped", JoinArray(ParseQuickActionsPayload("view:notes`nlaunch:terminal`r`nview:notes`n"), ","), "view:notes,launch:terminal")
Equal("empty quick actions allowed", ParseQuickActionsPayload("").Length, 0)
Throws("seven quick actions rejected", () => ParseQuickActionsPayload("view:a`nview:b`nview:c`nview:d`nview:e`nview:f`nview:g"), "6")

; ------------------------------------------------------------ search
Equal("DuckDuckGo template valid", ValidateSearchTemplate(" https://duckduckgo.com/?q=%s "), "https://duckduckgo.com/?q=%s")
Throws("http template rejected", () => ValidateSearchTemplate("http://x.y/?q=%s"), "https")
Throws("template without %s rejected", () => ValidateSearchTemplate("https://x.y/"), "%s")
Equal("URI encoding (ASCII)", UriEncode("a b&c/d"), "a%20b%26c%2Fd")
Equal("URI encoding (UTF-8)", UriEncode("é"), "%C3%A9")
Equal("search URL built", BuildSearchUrl("https://x.y/?q=%s", "two words"), "https://x.y/?q=two%20words")
Equal("search query sanitized", SanitizeSearchQuery(' a"b`tc  d '), "a b c d")
Equal("search query capped", StrLen(SanitizeSearchQuery(StrRepeat("x", 300))), 200)

; ------------------------------------------------------------ activity
line := FormatActivityLine("2026-11-02T10:00:00", "launch", "Opened`nTerminal")
item := ParseActivityLine(line)
Check("activity round trip", IsObject(item) && item["kind"] = "launch" && item["text"] = "Opened Terminal")
Check("unknown activity kind rejected", ParseActivityLine("2026-11-02T10:00:00`thack`tx") = "")
Check("bad activity time rejected", ParseActivityLine("yesterday`tlaunch`tx") = "")
Equal("activity text capped", StrLen(ParseActivityLine(FormatActivityLine("2026-11-02T10:00:00", "note", StrRepeat("x", 500)))["text"]), 200)

; ------------------------------------------------------------ JSON helpers
Equal("JSON quoting", JsonQuote('a"b\c' "`n"), '"a\"b\\c\n"')
Check("valid JSON object accepted", IsValidJsonObject('{"version":2,"notes":[{"a":true,"b":null,"c":-1.5e3}]}'))
Check("truncated JSON rejected", !IsValidJsonObject('{"version":2,"notes":['))
Check("JSON array root rejected", !IsValidJsonObject('[1,2]'))

; ------------------------------------------------------------ key combinations
combo := ParseKeyCombo(" control + alt + space ")
Equal("combo canonical display", combo["display"], "Ctrl+Alt+Space")
Equal("combo send string", combo["send"], "^!{Space}")
Equal("combo modifier order", ParseKeyCombo("Shift+Win+k")["send"], "+#{K}")
Equal("empty combo means none", ParseKeyCombo("  ")["send"], "")
Throws("bare key rejected", () => ParseKeyCombo("Space"), "needs Ctrl")
Throws("shift-only rejected", () => ParseKeyCombo("Shift+A"), "needs Ctrl")
Throws("two keys rejected", () => ParseKeyCombo("Ctrl+A+B"), "exactly one")
Throws("send syntax rejected", () => ParseKeyCombo("Ctrl+{Enter}"), "Space, a letter")
Throws("raw text rejected", () => ParseKeyCombo("Ctrl+hello"), "Space, a letter")
Throws("F24 rejected", () => ParseKeyCombo("Ctrl+F24"), "F1 to F12")
Throws("repeated modifier rejected", () => ParseKeyCombo("Ctrl+Ctrl+A"), "repeats")

; ------------------------------------------------------------ almanac
Equal("yearly countdown date", ValidateCountdownDate(" 12-25 "), "12-25")
Equal("one-off countdown date", ValidateCountdownDate("2027-03-14"), "2027-03-14")
Equal("leap day allowed yearly", ValidateCountdownDate("02-29"), "02-29")
Throws("leap day rejected in a common year", () => ValidateCountdownDate("2027-02-29"), "not a real date")
Throws("month 13 rejected", () => ValidateCountdownDate("13-01"), "not a real date")
Throws("April 31 rejected", () => ValidateCountdownDate("04-31"), "not a real date")
Throws("free text date rejected", () => ValidateCountdownDate("Christmas"), "MM-DD")
Throws("countdown name with pipe rejected", () => ValidateCountdownName("a|b"), "|")
Throws("empty countdown name rejected", () => ValidateCountdownName("  "), "needs a name")
almanac := ParseAlmanacPayload("1`n12-25|Christmas`n`n2027-01-01|Launch")
Equal("almanac payload enables Wikipedia", almanac["wikipedia"], true)
Equal("almanac payload countdowns", almanac["countdowns"].Length, 2)
Equal("almanac payload keeps names", almanac["countdowns"][2]["name"], "Launch")
sorted := ParseAlmanacPayload("0`n2027-01-01|Launch`n12-25|Christmas`n02-14|Valentine's`n2026-12-01|Trip")["countdowns"]
Equal("countdowns sorted: annual first, Jan-Dec, then one-offs by date",
    sorted[1]["name"] "," sorted[2]["name"] "," sorted[3]["name"] "," sorted[4]["name"],
    "Valentine's,Christmas,Trip,Launch")
Equal("almanac payload with no countdowns", ParseAlmanacPayload("0")["countdowns"].Length, 0)
Throws("almanac payload needs a flag", () => ParseAlmanacPayload("yes`n12-25|X"), "invalid shape")
Throws("almanac payload rejects extra fields", () => ParseAlmanacPayload("1`n12-25|X|Y"), "date and a name")
many := "1"
Loop 13
    many .= "`n12-25|Day " A_Index
Throws("almanac payload caps countdowns", () => ParseAlmanacPayload(many), "Up to 12")
Equal("Wikipedia URL is built here", BuildWikipediaUrl("Hughes H-4 Hercules"), "https://en.wikipedia.org/wiki/Hughes_H-4_Hercules")
Equal("Wikipedia URL encodes characters", BuildWikipediaUrl("AC/DC"), "https://en.wikipedia.org/wiki/AC%2FDC")
Throws("title with fragment rejected", () => BuildWikipediaUrl("Page#x"), "Invalid")
Throws("title with traversal rejected", () => BuildWikipediaUrl("../../w/api.php"), "Invalid")
Throws("title with control rejected", () => BuildWikipediaUrl("a`nb"), "Invalid")
Throws("empty title rejected", () => BuildWikipediaUrl(""), "Invalid")
Equal("featured feed URL", AlmanacFeedUrl("featured", "2026", "11", "03"), "https://en.wikipedia.org/api/rest_v1/feed/featured/2026/11/03")
Equal("holidays feed URL", AlmanacFeedUrl("holidays", "2026", "11", "03"), "https://en.wikipedia.org/api/rest_v1/feed/onthisday/holidays/11/03")
Throws("unknown feed rejected", () => AlmanacFeedUrl("news", "2026", "11", "03"), "Unknown")

; ------------------------------------------------------------ games
; Builds a buffer from parts: strings become u32 length + UTF-8; integers
; become a raw u32; "raw:XYZ" is written as plain bytes.
MakeBinary(parts*) {
    total := 0
    for part in parts {
        if IsInteger(part)
            total += 4
        else if (SubStr(part, 1, 4) = "raw:")
            total += StrPut(SubStr(part, 5), "UTF-8") - 1
        else
            total += 4 + StrPut(part, "UTF-8") - 1
    }
    buf := Buffer(total, 0)
    offset := 0
    for part in parts {
        if IsInteger(part) {
            NumPut("UInt", part, buf, offset)
            offset += 4
        } else if (SubStr(part, 1, 4) = "raw:") {
            n := StrPut(SubStr(part, 5), "UTF-8") - 1
            StrPut(SubStr(part, 5), buf.Ptr + offset, n, "UTF-8")
            offset += n
        } else {
            n := StrPut(part, "UTF-8") - 1
            NumPut("UInt", n, buf, offset)
            StrPut(part, buf.Ptr + offset + 4, n, "UTF-8")
            offset += 4 + n
        }
    }
    return buf
}

pt := ParsePcsx2Playtime("SLUS-20812                       143                  1768363854          `r`n20060905-125923                  1664                 1788720551`nnot a line`n")
Equal("PCSX2 playtime lines", pt.Length, 2)
Equal("PCSX2 serial", pt[1]["serial"], "SLUS-20812")
Equal("PCSX2 seconds", pt[1]["seconds"], 143)
Equal("PCSX2 last played", pt[2]["last"], 1788720551)

dt := ParseDolphinTimePlayed("[TimePlayed]`nR8PP01 = 0x0000000004e9788f`n0000000100000002 = 0x00000000001bde60`nBAD = 0x10`n")
Equal("Dolphin keeps disc IDs only", dt.Count, 1)
Equal("Dolphin milliseconds to seconds", dt["R8PP01"], 82409)

rt := ParseRetroArchRuntime('{"version":"1.0","runtime":"11:30:06","last_played":"2026-10-07 19:44:50","play_count":"31","state_slot":"0"}')
Equal("RetroArch runtime seconds", rt["seconds"], 41406)
Equal("RetroArch last played", rt["last"], "2026-10-07T19:44:50")
Equal("RetroArch play count", rt["count"], 31)
Equal("non-runtime text is ignored", ParseRetroArchRuntime('{"x":1}'), "")

history := ParseRetroArchHistory('{"items":[{"path": "J:\\Lib\\PS1\\Brave Fencer Musashi (USA).cue", "label": "Brave Fencer Musashi (USA)", "core_path": "C:\\Retroarch\\cores\\mednafen_psx_libretro.dll", "core_name": "Sony - PlayStation (Beetle PSX)", "crc32": "SLUS-00726|serial", "db_name": "Sony - PlayStation.lpl"},{"path": "J:\x.zip#y.sfc", "label": "Y", "core_path": "DETECT", "core_name": "DETECT", "crc32": "", "db_name": ""}]}')
Equal("history items with a core", history.Length, 1)
Equal("history path unescaped", history[1]["path"], "J:\Lib\PS1\Brave Fencer Musashi (USA).cue")
Equal("history system name", history[1]["db"], "Sony - PlayStation")
Equal("content base name", ContentBaseName("J:\x\Mario Paint (Japan, USA).zip#Mario Paint.sfc"), "Mario Paint (Japan, USA)")
Equal("content file path", ContentFilePath("J:\x\Mario.zip#Mario.sfc"), "J:\x\Mario.zip")
Equal("thumbnail name", RetroArchThumbnailName("Ratchet & Clank: Going *Commando*?"), "Ratchet _ Clank_ Going _Commando__")

ps2 := MakeBinary("raw:GLCE", 34, "J:\Retro Library\PS2\Devil May Cry (Europe).iso", "SLES-50358", "Devil May Cry", 0, 0, "raw:junk", "J:\Retro Library\PS2\Okami (USA).iso", "SLUS-21115", "Okami")
ps2games := ParsePcsx2GameList(ps2, ps2.Size)
Equal("PCSX2 game list entries", ps2games.Count, 2)
Equal("PCSX2 game list title", ps2games["SLUS-21115"]["title"], "Okami")
Equal("PCSX2 game list path", ps2games["SLES-50358"]["path"], "J:\Retro Library\PS2\Devil May Cry (Europe).iso")
bad := MakeBinary("raw:NOPE", 1, "J:\x.iso", "SLUS-00001", "X")
Equal("PCSX2 game list needs its signature", ParsePcsx2GameList(bad, bad.Size).Count, 0)

; 1.9.2: the native byte search, with guard bytes after the range it may read.
guarded := Buffer(16, 0xCC)
Loop 8
    NumPut("UChar", A_Index, guarded, A_Index - 1)
Equal("find byte: first position", FindByte(guarded, 8, 1, 0), 0)
Equal("find byte: last position", FindByte(guarded, 8, 8, 0), 7)
Equal("find byte: not before from", FindByte(guarded, 8, 2, 2), -1)
Equal("find byte: stops at the guard", FindByte(guarded, 8, 0xCC, 0), -1)
Equal("find byte: from at the end", FindByte(guarded, 8, 1, 8), -1)
Equal("find byte: a size past the buffer", FindByte(guarded, 17, 1, 0), -1)
guardIntact := true
Loop 8
    guardIntact := guardIntact && NumGet(guarded, 7 + A_Index, "UChar") = 0xCC
Check("find byte: guard bytes unchanged", guardIntact)

gc := MakeBinary(27, 0, "J:/Retro Library/GCN/Animal Crossing (USA).nkit.iso", "Animal Crossing (USA).nkit.iso", 1, 1, 15, "raw:Animal Crossing", "AnimalCrossing", "GAFE01", "GAFE01", "J:/Retro Library/Wii/Wii Sports (USA).rvz", "Wii Sports (USA).rvz", "RSPE01")
gcgames := ParseDolphinGameList(gc, gc.Size)
Equal("Dolphin game list entries", gcgames.Count, 2)
Equal("Dolphin path uses backslashes", gcgames["GAFE01"]["path"], "J:\Retro Library\GCN\Animal Crossing (USA).nkit.iso")
Equal("Dolphin second entry", gcgames["RSPE01"]["file"], "Wii Sports (USA).rvz")
Equal("title from disc file", GameTitleFromFile("Animal Crossing (USA).nkit.iso"), "Animal Crossing (USA)")

Equal("headphones match despite Windows' instance number", DeviceNameMatches("Headphones (2- SteelSeries Arctis Nova 5)", "Headphones (Steel Series Arctis Nova 5)"), true)
Equal("other devices do not match", DeviceNameMatches("Headset Microphone (2- SteelSeries Arctis Nova 5)", "Headphones (SteelSeries Arctis Nova 5)"), false)
Equal("empty wanted name never matches", DeviceNameMatches("Speakers", ""), false)
Equal("audio switch: the wanted device already on", AudioSwitchStep(0, "Headphones (2- Arctis)", "Headphones (2- Arctis)", "Headphones (Arctis)"), "done")
Equal("audio switch: nothing wanted", AudioSwitchStep(0, "Speakers", "Speakers", ""), "fail")
; SoundSwitch cycles Speakers, Monitor, Headphones: two presses reach the headphones.
Equal("audio switch: the first press", AudioSwitchStep(0, "Speakers", "Speakers", "Headphones"), "press")
Equal("audio switch: on to the next device", AudioSwitchStep(1, "Speakers", "Monitor", "Headphones"), "press")
Equal("audio switch: reached", AudioSwitchStep(2, "Speakers", "Headphones", "Headphones"), "done")
; A device SoundSwitch doesn't list: the cycle comes back round and it stops.
Equal("audio switch: a full cycle", AudioSwitchStep(3, "Speakers", "Speakers", "Headset"), "fail")
Equal("audio switch: one press back to the first is not yet a cycle", AudioSwitchStep(1, "Speakers", "Speakers", "Headset"), "press")
Equal("audio switch: nothing changes after two presses", AudioSwitchStep(2, "Speakers", "Speakers", "Headset"), "fail")
Equal("audio switch: seven presses may try an eighth", AudioSwitchStep(7, "Speakers", "Device 8", "Headset"), "press")
Equal("audio switch: stops after eight presses", AudioSwitchStep(8, "Speakers", "Device 9", "Headset"), "fail")
Equal("audio switch: reached on the eighth press", AudioSwitchStep(8, "Speakers", "Headset", "Headset"), "done")
Equal("headphones are named by their device", AudioDeviceLabel("Headphones (2- SteelSeries Arctis Nova 5)", 3), "Headphones (SteelSeries Arctis Nova 5)")
Equal("a headset counts as headphones", AudioDeviceLabel("Headset (Arctis)", 5), "Headphones (Arctis)")
Equal("a monitor is named by the monitor, not its graphics card", AudioDeviceLabel("LG ULTRAGEAR (NVIDIA High Definition Audio)", 9), "Monitor Speaker (LG ULTRAGEAR)")
Equal("a monitor's instance number goes too", AudioDeviceLabel("2- LG ULTRAGEAR (NVIDIA High Definition Audio)", 9), "Monitor Speaker (LG ULTRAGEAR)")
Equal("speakers keep brackets in the device's name", AudioDeviceLabel("Speakers (Realtek(R) Audio)", 1), "Speakers (Realtek(R) Audio)")
Equal("an unknown kind keeps Windows' name", AudioDeviceLabel("Line Out (Realtek)", 2), "Line Out (Realtek)")
Equal("no form factor keeps Windows' name", AudioDeviceLabel("Line Out (Realtek)", -1), "Line Out (Realtek)")
Equal("a name without brackets is left alone", AudioDeviceLabel("Speakers", 1), "Speakers")
audioList := [{ name: "Headphones (2- SteelSeries Arctis Nova 5)", label: "Headphones (SteelSeries Arctis Nova 5)" }, { name: "LG ULTRAGEAR (NVIDIA High Definition Audio)", label: "Monitor Speaker (LG ULTRAGEAR)" }]
Equal("the field shows a saved name's label", AudioLabelFromName(audioList, "Headphones (SteelSeries Arctis Nova 5)"), "Headphones (SteelSeries Arctis Nova 5)")
Equal("the field shows a monitor's label", AudioLabelFromName(audioList, "LG ULTRAGEAR (NVIDIA High Definition Audio)"), "Monitor Speaker (LG ULTRAGEAR)")
Equal("the field keeps a device that isn't connected", AudioLabelFromName(audioList, "Speakers (USB)"), "Speakers (USB)")
Equal("a chosen label saves Windows' name", AudioNameFromLabel(audioList, "Monitor Speaker (LG ULTRAGEAR)"), "LG ULTRAGEAR (NVIDIA High Definition Audio)")
Equal("typed text that isn't a label is saved as typed", AudioNameFromLabel(audioList, "Speakers (USB)"), "Speakers (USB)")

Equal("executable path accepted", ValidateExecutablePath("C:\Windows\notepad.exe", "Test"), "C:\Windows\notepad.exe")
Equal("empty executable path allowed", ValidateExecutablePath("  ", "Test"), "")
Throws("non-exe rejected", () => ValidateExecutablePath("C:\Windows\win.ini", "Test"), "full path")
Throws("quoted path rejected", () => ValidateExecutablePath('C:\a" -x "b.exe', "Test"), "full path")
Throws("missing exe rejected", () => ValidateExecutablePath("C:\nope\nothing.exe", "Test"), "not found")

Equal("RA user accepted", ValidateRetroAchievementsUser("Lion_Samurai"), "Lion_Samurai")
Throws("RA user with symbols rejected", () => ValidateRetroAchievementsUser("a&y=b"), "not valid")
Throws("RA key with symbols rejected", () => ValidateRetroAchievementsKey("abc&u=x"), "not valid")
Equal("game ids", ValidateGameId("ps2:SLUS-21115") ValidateGameId("gc:GAFE01") ValidateGameId("ra:12"), "ps2:SLUS-21115gc:GAFE01ra:12")
Equal("Steam game id", ValidateGameId("st:1004640"), "st:1004640")
Throws("Steam id with letters rejected", () => ValidateGameId("st:12x"), "Invalid")
Throws("game id with a path rejected", () => ValidateGameId("ra:..\x"), "Invalid")

; ------------------------------------------------------------ Steam
manifest := ParseSteamManifest('"AppState"`n{`n`t"appid"`t`t"1004640"`n`t"name"`t`t"FINAL FANTASY TACTICS - The Ivalice Chronicles"`n`t"installdir"`t`t"FFT"`n`t"LastPlayed"`t`t"1767235720"`n`t"SizeOnDisk"`t`t"10559040113"`n`t"UserConfig"`n`t{`n`t`t"name"`t`t"ignored"`n`t}`n}')
Equal("manifest app id", manifest["appid"], "1004640")
Equal("manifest name (first wins)", manifest["name"], "FINAL FANTASY TACTICS - The Ivalice Chronicles")
Equal("manifest last played", manifest["LastPlayed"], "1767235720")
folders := ParseSteamLibraryFolders('"libraryfolders"`n{`n`t"0"`n`t{`n`t`t"path"`t`t"C:\\Program Files (x86)\\Steam"`n`t}`n`t"1"`n`t{`n`t`t"path"`t`t"D:\\SteamLibrary"`n`t}`n`t"2"`n`t{`n`t`t"path"`t`t"relative\\nope"`n`t}`n}')
Equal("library folders", folders.Length, 2)
Equal("library folder unescaped", folders[2], "D:\SteamLibrary")
playtime := ParseSteamPlaytime('"UserLocalConfigStore"`n{`n"Software"`n{`n"Valve"`n{`n"Steam"`n{`n"apps"`n{`n"413150"`n{`n"LastPlayed"`t"1719884998"`n"Playtime"`t"225"`n"cloud"`n{`n"Playtime"`t"999"`n}`n}`n"105600"`n{`n"Playtime"`t"49"`n}`n}`n}`n}`n}`n"friends"`n{`n"apps"`n{`n"1"`n{`n"Playtime"`t"5"`n}`n}`n}`n}')
Equal("Steam apps with play time", playtime.Count, 2)
Equal("Steam minutes", playtime["413150"]["minutes"], 225)
Equal("nested blocks inside an app are ignored", playtime["413150"]["minutes"] != 999, true)
Equal("Steam last played", playtime["413150"]["last"], 1719884998)
Equal("only Software > Valve > Steam > apps counts", playtime.Has("1"), false)
Equal("Steam tools are not games", IsSteamTool("Steamworks Common Redistributables") && !IsSteamTool("Stardew Valley"), true)

; ------------------------------------------------------------ controllers
Equal("controller key", ControllerKey(0x2DC8, 0x3109), "2DC8:3109")
Equal("controller key masks to 16 bits", ControllerKey(0x12DC8, 0x6009), "2DC8:6009")
Throws("controller key with junk rejected", () => ValidateControllerKey("2DC8:31\x"), "Invalid")
Equal("X-input mode", ControllerMode(0x045E, 0x028E), "X-input")
Equal("Switch mode", ControllerMode(0x057E, 0x2009), "Switch")
Equal("8BitDo D-input mode", ControllerMode(0x2DC8, 0x6009), "D-input")
Equal("maker name", ControllerMaker(0x2DC8), "8BitDo controller")
Equal("receiver recognized", IsReceiverName("Controller (8BitDo Pro 3 Receiver)"), true)
Equal("adapter recognized", IsReceiverName("8BitDo USB Wireless Adapter 2"), true)
Equal("a controller is not a receiver", IsReceiverName("8BitDo Pro 3"), false)
Equal("controller name trimmed", ValidateControllerName("  Lion's Pro 3  "), "Lion's Pro 3")
Equal("empty name resets", ValidateControllerName(""), "")
Throws("long controller name rejected", () => ValidateControllerName(StrRepeat("x", 49)), "48")
Throws("controller name with markup rejected", () => ValidateControllerName("<b>pad"), "48")
Equal("Bluetooth HID connection", HidConnection("{00001124-0000-1000-8000-00805f9b34fb}_VID&0002057e_PID&2009"), "Bluetooth")
Equal("USB HID connection", HidConnection("VID_2DC8&PID_3109&MI_00"), "USB")
ids := HidKeyIds("{00001124-0000-1000-8000-00805f9b34fb}_VID&0002057e_PID&2009")
Equal("Bluetooth HID ids", ControllerKey(ids["vid"], ids["pid"]), "057E:2009")
ids := HidKeyIds("VID_2DC8&PID_3109&MI_00")
Equal("USB HID ids", ControllerKey(ids["vid"], ids["pid"]), "2DC8:3109")
Equal("no ids in other keys", HidKeyIds("ACPI\PNP0303"), 0)

; Stand-ins for SteamAchievements.ahk (2.22.0): Steam's folder (one of the
; tests' own), its account, the library, and what Games.ahk gives it.
global ASCS_SteamAch := 0, ASCS_SteamAchSlice := 2500, ASCS_GameIndex := Map()
global SteamRoot := A_Temp "\maestro-core-tests-steam", ASCS_SteamAchFile := SteamRoot "\steam-achievements.txt"
SteamFolder() => SteamRoot
SteamNewestAccount(steam) => Map("account", "42", "config", "")
FileStamp(path) => FileExist(path) ? FileGetTime(path, "M") "/" FileGetSize(path) : "missing"
HasValue(list, value) {
    for item in list
        if (item = value)
            return true
    return false
}
; Waits for the work on Steam's files to end.
WaitSteamWork() {
    start := A_TickCount
    while (A_TickCount - start < 5000) {
        if (!IsObject(ASCS_SteamAch) || !ASCS_SteamAch["busy"])
            return true
        Sleep(5)
    }
    return false
}

; ------------------------------------------------------------ Steam app names (appinfo.vdf)
HexToBuffer(hex) {
    buf := Buffer(StrLen(hex) // 2)
    Loop buf.Size
        NumPut("UChar", Integer("0x" SubStr(hex, A_Index * 2 - 1, 2)), buf, A_Index - 1)
    return buf
}
appinfo := HexToBuffer("2944560701000000550100000000000090010000780000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000020100000090010000000400000001030000006465636f7900080002000000010400000047616d65000103000000506f7274616c000808e7030000580000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000200000001030000004e6f742077616e7465640008086c02000059000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000020000000103000000506f7274616c203220c3a90008080000000005000000617070696e666f00617070696400636f6d6d6f6e006e616d65007479706500")
wantedApps := Map("400", true, "620", true, "12345", true)
steamNames := ParseSteamAppNames(appinfo, appinfo.Size, wantedApps)
Equal("appinfo names found for wanted apps", steamNames.Count, 2)
Equal("appinfo common name, not a decoy outside common", steamNames["400"], "Portal")
Equal("appinfo UTF-8 name", steamNames["620"], "Portal 2 " Chr(0xE9))
Equal("appinfo skips unwanted apps", steamNames.Has("999"), false)
Equal("appinfo rejects other files", ParseSteamAppNames(HexToBuffer("00112233445566778899aabbccddeeff"), 16, wantedApps).Count, 0)
truncated := HexToBuffer(SubStr("2944560701000000550100000000000090010000780000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000020100000090010000000400000001030000006465636f7900080002000000010400000047616d65000103000000506f7274616c000808e7030000580000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000200000001030000004e6f742077616e7465640008086c02000059000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000020000000103000000506f7274616c203220c3a90008080000000005000000617070696e666f00617070696400636f6d6d6f6e006e616d65007479706500", 1, 200))
Equal("appinfo survives a truncated file", ParseSteamAppNames(truncated, truncated.Size, wantedApps).Count, 0)
; 2.19.0: the sharded cache (0x2A), with a summary the reader skips by its size.
shardHex := "2a4456070100000000000000000100000300000048000000050000001f000000ae000000000000000000000090010000000000004b000000080000000000000000000000e70300004b000000310000000800000000000000000000006c0200007c00000032000000080000000000000000000000617070696e666f00617070696400636f6d6d6f6e006e616d650074797065001111111111111111111111111111111111111111000000000002010000009001000001030000006465636f79000002000000010400000047616d65000103000000506f7274616c0008080811111111111111111111111111111111111111110000000000000200000001030000004e6f742077616e746564000808081111111111111111111111111111111111111111000000000000020000000103000000506f7274616c203220c3a900080808"
shard := HexToBuffer(shardHex)
shardNames := ParseSteamAppNames(shard, shard.Size, wantedApps)
Equal("appinfo shard: names found for wanted apps", shardNames.Count, 2)
Equal("appinfo shard: common name, not a decoy outside common", shardNames["400"], "Portal")
Equal("appinfo shard: UTF-8 name", shardNames["620"], "Portal 2 " Chr(0xE9))
Equal("appinfo shard: skips unwanted apps", shardNames.Has("999"), false)
shardCut := HexToBuffer(SubStr(shardHex, 1, 400))
Equal("appinfo shard: sizes past the file's end yield nothing", ParseSteamAppNames(shardCut, shardCut.Size, wantedApps).Count, 0)
badOffset := ParseSteamAppNames(HexToBuffer(SubStr(shardHex, 1, 96) "ffffffff" SubStr(shardHex, 105)), 321, wantedApps)
Equal("appinfo shard: an entry pointing past the data is skipped, the rest read", (badOffset.Has("400") ? "400 " : "") badOffset.Count, "1")
Equal("appinfo shard of an app id", SteamAppInfoShard("400") SteamAppInfoShard("620") SteamAppInfoShard("220"), "bd6ddf")
Equal("appinfo shard of apps in Steam's appinfo_00", SteamAppInfoShard("16860") SteamAppInfoShard("346850"), "0000")
Equal("appinfo shard of an app id past 2^31", SteamAppInfoShard("4000000000"), "e7")

; ------------------------------------------------------------ RetroAchievements images
badge := RetroAchievementsImage("b:250336")
Equal("badge address", badge["url"], "https://media.retroachievements.org/Badge/250336.png")
Equal("badge cache file", badge["file"], "b-250336.png")
Equal("icon address", RetroAchievementsImage("i:066043")["url"], "https://media.retroachievements.org/Images/066043.png")
Throws("image token with a path rejected", () => RetroAchievementsImage("i:../x"), "Invalid")
Throws("image token with a host rejected", () => RetroAchievementsImage("b:1@evil.example"), "Invalid")
Throws("unknown image kind rejected", () => RetroAchievementsImage("x:1"), "Invalid")
Equal("user picture address", RetroAchievementsImage("u:Some_Player1")["url"], "https://media.retroachievements.org/UserPic/Some_Player1.png")
Equal("user picture cache file", RetroAchievementsImage("u:Some_Player1")["file"], "u-Some_Player1.png")
Throws("user picture with a path rejected", () => RetroAchievementsImage("u:../../x"), "Invalid")
Throws("user picture with a dot rejected", () => RetroAchievementsImage("u:a.b"), "Invalid")
Throws("user picture with a host rejected", () => RetroAchievementsImage("u:a@evil.example"), "Invalid")
Throws("user picture without a name rejected", () => RetroAchievementsImage("u:"), "Invalid")
Equal("cache file names: user picture", IsRaImageCacheFile("u-Some_Player1.png"), true)
Equal("cache file names: a user picture's partial write", IsRaImageCacheFile("u-Some_Player1.png.tmp"), true)
Equal("cache file names: a path in a user's name is left alone", IsRaImageCacheFile("u-..\x.png"), false)
Equal("cache file names: badge", IsRaImageCacheFile("b-250336.png"), true)
Equal("cache file names: partial write", IsRaImageCacheFile("i-066043.png.tmp"), true)
Equal("cache file names: anything else is left alone", IsRaImageCacheFile("notes.txt") || IsRaImageCacheFile("b-1.png.bak") || IsRaImageCacheFile("..\b-1.png"), false)
CacheEntry(name, size, time) => Map("name", name, "size", size, "time", time)
JoinList(items) {
    text := ""
    for item in items
        text .= (A_Index > 1 ? "," : "") item
    return text
}
cacheFiles := [
    CacheEntry("b-3.png", 400, "20261103120000"),
    CacheEntry("b-1.png", 400, "20250101000000"),
    CacheEntry("i-2.png", 400, "20260601000000"),
    CacheEntry("readme.txt", 99999, "20000101000000"),
    CacheEntry("b-9.png.tmp", 10, "20261103120000")
]
Equal("cache under the cap: only the partial write goes", JoinList(RaImagesToPrune(cacheFiles, 1200, 800)), "b-9.png.tmp")
Equal("cache over the cap: least recently used go first, down to the target", JoinList(RaImagesToPrune(cacheFiles, 1000, 800)), "b-9.png.tmp,b-1.png")
Equal("cache far over the cap", JoinList(RaImagesToPrune(cacheFiles, 100, 0)), "b-9.png.tmp,b-1.png,i-2.png,b-3.png")
Equal("empty cache", RaImagesToPrune([], 100, 50).Length, 0)
; 2.22.0: Steam's achievement icons: the address is built here, on Steam's
; image server, from a token whose app id and file are checked.
steamIcon := SteamAchievementImage("s:220/hl2_get_crowbar.jpg")
Equal("Steam icon address", steamIcon["url"], "https://shared.akamai.steamstatic.com/community_assets/images/apps/220/hl2_get_crowbar.jpg")
Equal("Steam icon cache file", steamIcon["file"], "220-hl2_get_crowbar.jpg")
Equal("a hashed Steam icon", SteamAchievementImage("s:1112890/bce51bcb6137158e2413a60fe2e8fb03dbaa3364.jpg")["file"], "1112890-bce51bcb6137158e2413a60fe2e8fb03dbaa3364.jpg")
Throws("a Steam icon with a path rejected", () => SteamAchievementImage("s:220/../x.jpg"), "Invalid")
Throws("a Steam icon in a folder rejected", () => SteamAchievementImage("s:220/a/b.jpg"), "Invalid")
Throws("a Steam icon with a host rejected", () => SteamAchievementImage("s:220/x.jpg@evil.example"), "Invalid")
Throws("a Steam icon that isn't a JPEG rejected", () => SteamAchievementImage("s:220/x.png"), "Invalid")
Throws("a Steam icon with no app rejected", () => SteamAchievementImage("s:0/x.jpg"), "Invalid")
Throws("a Steam icon with a query rejected", () => SteamAchievementImage("s:220/x.jpg?y=1"), "Invalid")
Throws("a Steam icon's name past 96 characters rejected", () => SteamAchievementImage("s:220/" StrRepeat("a", 97) ".jpg"), "Invalid")
Throws("a RetroAchievements token isn't a Steam icon", () => SteamAchievementImage("b:250336"), "Invalid")
Equal("Steam icon cache files", IsSteamImageCacheFile("220-hl2_get_crowbar.jpg") && IsSteamImageCacheFile("220-x.jpg.tmp"), true)
Equal("anything else in its folder is left alone", IsSteamImageCacheFile("b-1.png") || IsSteamImageCacheFile("220-..\x.jpg") || IsSteamImageCacheFile("notes.txt") || IsSteamImageCacheFile("220-x.jpg.bak"), false)
Equal("and a Steam icon isn't a RetroAchievements image", IsRaImageCacheFile("220-x.jpg"), false)
steamCacheFiles := [
    CacheEntry("220-a.jpg", 400, "20261103120000"),
    CacheEntry("220-b.jpg", 400, "20250101000000"),
    CacheEntry("b-1.png", 99999, "20000101000000"),
    CacheEntry("400-c.jpg.tmp", 10, "20261103120000")
]
Equal("Steam's icons trimmed as the images are, their own files only", JoinList(ImagesToPrune(steamCacheFiles, 600, 400, IsSteamImageCacheFile)), "400-c.jpg.tmp,220-b.jpg")
; 2.9.0: Preferences › Storage.
Equal("every offered limit is accepted", IsRaImageCacheLimit("100") && IsRaImageCacheLimit("250") && IsRaImageCacheLimit("500") && IsRaImageCacheLimit("1000"), true)
Equal("an unoffered limit isn't", IsRaImageCacheLimit("300") || IsRaImageCacheLimit("0500"), false)
Equal("junk limits aren't", IsRaImageCacheLimit("") || IsRaImageCacheLimit("1e3") || IsRaImageCacheLimit("-100") || IsRaImageCacheLimit("100000"), false)
Equal("trimming goes to four-fifths", RaImageCacheTarget(500 * 1048576), 400 * 1048576)
Equal("the four caches are known", IsStorageCacheId("images") && IsStorageCacheId("steamImages") && IsStorageCacheId("almanac") && IsStorageCacheId("forecast"), true)
Equal("anything else isn't, in any case", IsStorageCacheId("Images") || IsStorageCacheId("steamimages") || IsStorageCacheId("") || IsStorageCacheId("data") || IsStorageCacheId("images|almanac"), false)
Equal("an almanac feed is the almanac's", IsAlmanacCacheFile("2026-11-16-featured.json") && IsAlmanacCacheFile("2026-11-16-holidays.json"), true)
Equal("other files there aren't", IsAlmanacCacheFile("notes.json") || IsAlmanacCacheFile("2026-11-16-featured.json.bak") || IsAlmanacCacheFile("..\2026-11-16-featured.json"), false)

; ------------------------------------------------------------ Sounds
Equal("sound kind: wav plays in the page", SoundKind("WAV"), "web")
Equal("sound kind: MIDI plays through Windows", SoundKind("mid"), "windows")
Equal("sound kind: raw data isn't listed", SoundKind("raw"), "")
era := ParseSoundEra("(1998) Windows 98")
Equal("era: year and label", era["year"] " " era["label"], "1998 Windows 98")
Equal("era: long label kept", ParseSoundEra("(2015) Windows 10 (Beta) (Insider Preview builds 10074 - 10127)")["label"], "Windows 10 (Beta) (Insider Preview builds 10074 - 10127)")
Equal("era: your own folder", ParseSoundEra("Aeolionware Startup")["year"], 0)

; 1.9.0: workspaces across desktops
targets := WorkspaceDesktopTargets(Map(0, "", 1, "", 2, ""), ["", "", ""])
Equal("desktops: same numbers when unnamed", targets[0] "," targets[1] "," targets[2], "0,1,2")
targets := WorkspaceDesktopTargets(Map(0, "", 2, "Games"), ["Games", "", ""])
Equal("desktops: a named desktop follows its name", targets[2], 0)
Equal("desktops: unnamed keeps its number", targets[0], 0)
targets := WorkspaceDesktopTargets(Map(0, "", 1, "", 3, ""), ["", ""])
Equal("desktops: a missing one has no target", targets[3], -1)
Equal("desktops: one that exists keeps it", targets[1], 1)
Equal("desktops: how many to add for the missing one", WorkspaceDesktopsMissing(targets, ["", ""]), 2)
Equal("desktops: none missing", WorkspaceDesktopsMissing(WorkspaceDesktopTargets(Map(0, ""), [""]), [""]), 0)
targets := WorkspaceDesktopTargets(Map(0, "work", 1, "WORK"), ["Work", ""])
Equal("desktops: a name is taken only once", targets[0] "," targets[1], "0,1")
Equal("desktops: names compare without case", WorkspaceDesktopTargets(Map(4, "music"), ["", "Music"])[4], 1)

; 1.10.0: launch rules' app paths
Equal("rule path: an app", ValidateRulePath("C:\Program Files\Microsoft VS Code\Code.exe"), "C:\Program Files\Microsoft VS Code\Code.exe")
Equal("rule path: trimmed", ValidateRulePath("  D:\Games\a.EXE "), "D:\Games\a.EXE")
for bad in ["", "Code.exe", "C:\Tools\script.ahk", "\\server\share\a.exe", "C:\a\..\b.exe", "C:\a<b>.exe", "C:\x.exe`n", "C:\" StrRepeat("a", 300) ".exe"]
    Throws("rule path refused: " SubStr(bad, 1, 24), ValidateRulePath.Bind(bad), "full path")

; 1.11.0: toasts at the top of the screen
NoticesText(notices) {
    out := ""
    for notice in notices
        out .= (out = "" ? "" : " / ") NoticeLine(notice)
    return out
}
stack := []
NoticeAdd(stack, "One", 1000)
Equal("notice: added", NoticesText(stack), "One")
Equal("notice: lasts three seconds", NoticeNextExpiry(stack, 1000), 3000)
NoticeAdd(stack, "Two", 1500)
NoticeAdd(stack, "One", 2000)
Equal("notice: a repeat moves down and counts", NoticesText(stack), "Two / One ×2")
Equal("notice: a repeat restarts its time", stack[2]["expires"], 5000)
Equal("notice: the next to go is the soonest", NoticeNextExpiry(stack, 2000), 2500)
NoticeAdd(stack, "Three", 2100)
NoticeAdd(stack, "Four", 2200)
Equal("notice: at most three, the oldest goes", NoticesText(stack), "One ×2 / Three / Four")
NoticeExpire(stack, 5000)
Equal("notice: gone when its time is up", NoticesText(stack), "Three / Four")
NoticeExpire(stack, 5200)
Equal("notice: all gone", stack.Length, 0)
Equal("notice: nothing left to wait for", NoticeNextExpiry(stack, 6000), 0)
Check("notice: a late timer still waits a little", (NoticeAdd(stack, "Late", 0), NoticeNextExpiry(stack, 9000) = 1))
stack := []
NoticeAdd(stack, "   ", 0)
Equal("notice: nothing to say", stack.Length, 0)
NoticeAdd(stack, "a`tb`r`nc", 0)
Equal("notice: control characters go, line breaks stay", stack[1]["text"], "a b `nc")
stack := []
NoticeAdd(stack, StrRepeat("x", 500), 0)
Equal("notice: long text is cut", StrLen(stack[1]["text"]), 240)
stack := []
NoticeAdd(stack, "Case", 0), NoticeAdd(stack, "case", 0)
Equal("notice: different case is a different message", stack.Length, 2)
Check("notice: a short line needs no wrap", !NoticeNeedsWrap("Captured selection to Quick Notes."))
Check("notice: a long line wraps", NoticeNeedsWrap(StrRepeat("x", 71)))
Check("notice: short lines together don't", !NoticeNeedsWrap(StrRepeat("x", 60) "`n" StrRepeat("y", 60)))

; 1.10.0: a window that fills the usable screen counts as maximized
Check("fills: exactly", WorkspaceFillsMonitor(0, 0, 1, 1))
Check("fills: off by a few pixels", WorkspaceFillsMonitor(0.002, -0.002, 0.998, 1.003))
Check("fills: not when narrower", !WorkspaceFillsMonitor(0, 0, 0.98, 1))
Check("fills: not when moved over", !WorkspaceFillsMonitor(0.02, 0, 1, 1))
Check("fills: not when it also covers the taskbar", !WorkspaceFillsMonitor(0, 0, 1, 1.02))

; 1.10.0: editing a saved workspace
Throws("workspace name with a trailing newline refused", () => ValidateWorkspaceName("Coding`n"), "letters")
edited := ParseWorkspaceWindowEdit("Coding|2|1|1|0.3|0|0.45|1.0000|0|0|1")
Equal("edit: name", edited["name"], "Coding")
Equal("edit: index", edited["index"], 2)
Equal("edit: desktop", edited["desktop"], 1)
Equal("edit: width", edited["width"], 0.45)
Equal("edit: height", edited["height"], 1.0)
Equal("edit: maximized off", edited["maximized"], false)
Equal("edit: enabled on", edited["enabled"], true)
Equal("edit: Default in any case", ParseWorkspaceWindowEdit("default|1|0|1|0|0|1|1|1|0|1")["name"], "Default")
Equal("edit: pinned goes to every desktop", ParseWorkspaceWindowEdit("Coding|1|2|1|0|0|0.5|0.5|0|1|1")["desktop"], -1)
Equal("edit: a window saved without desktops", ParseWorkspaceWindowEdit("Coding|1|-2|1|0|0|0.5|0.5|0|0|1")["desktop"], -2)
Equal("edit: just inside after rounding", ParseWorkspaceWindowEdit("Coding|1|0|1|0.6667|0|0.3334|1|0|0|1")["x"], 0.6667)
for bad in ["Coding|1|0|1|0|0|1|1|0|0", "Coding|1|0|1|0|0|1|1|0|0|1|1", "a/b|1|0|1|0|0|1|1|0|0|1",
    "Coding|0|0|1|0|0|1|1|0|0|1", "Coding|49|0|1|0|0|1|1|0|0|1", "Coding|x|0|1|0|0|1|1|0|0|1",
    "Coding|1|20|1|0|0|1|1|0|0|1", "Coding|1|-3|1|0|0|1|1|0|0|1", "Coding|1|-1|1|0|0|1|1|0|0|1",
    "Coding|1|0|0|0|0|1|1|0|0|1", "Coding|1|0|17|0|0|1|1|0|0|1",
    "Coding|1|0|1|-0.1|0|1|1|0|0|1", "Coding|1|0|1|1.5|0|1|1|0|0|1", "Coding|1|0|1|0.12345|0|0.5|1|0|0|1", "Coding|1|0|1|1e-1|0|0.5|1|0|0|1",
    "Coding|1|0|1|0|0|0.03|1|0|0|1", "Coding|1|0|1|0|0|1|0.03|0|0|1", "Coding|1|0|1|0.7|0|0.5|1|0|0|1", "Coding|1|0|1|0|0.7|1|0.5|0|0|1",
    "Coding|1|0|1|0|0|1|1|2|0|1", "Coding|1|0|1|0|0|1|1|0|x|1", "Coding|1|0|1|0|0|1|1|0|0|1`n", "Coding|1`n|0|1|0|0|1|1|0|0|1"]
    Throws("edit refused: " StrReplace(bad, "`n", "\n"), ParseWorkspaceWindowEdit.Bind(bad))
windowRef := ParseWorkspaceWindowRef("Coding|3")
Equal("window ref: name", windowRef["name"], "Coding")
Equal("window ref: index", windowRef["index"], 3)
Equal("window ref: Default", ParseWorkspaceWindowRef("|1")["name"], "Default")
for bad in ["Coding", "Coding|1|2", "Coding|0", "Coding|49", "Coding|one", "a/b|1", "Coding|1`n"]
    Throws("window ref refused: " StrReplace(bad, "`n", "\n"), ParseWorkspaceWindowRef.Bind(bad))
Equal("add: an unnamed desktop keeps its number", WorkspaceAddDesktopIndex(["", ""], 1, ""), 1)
Equal("add: found by name", WorkspaceAddDesktopIndex(["Work", "Games"], 0, "Games"), 1)
Equal("add: a new name doesn't take a named desktop's number", WorkspaceAddDesktopIndex(["Work", "Games"], 0, "Mail"), 2)
Equal("add: a new name on an unnamed desktop", WorkspaceAddDesktopIndex(["", "Games"], 0, "Mail"), 0)
Equal("add: past the end keeps its number", WorkspaceAddDesktopIndex(["Work"], 3, ""), 3)
Equal("add: a new name past the end", WorkspaceAddDesktopIndex(["Work"], 3, "Mail"), 3)

; 1.9.0: the achievement browser's game IDs
Equal("ra game: an ID", ValidateRaGameId("14402"), "14402")
for bad in ["", "0", "012", "1234567890", "12a", "1 2", "-5", "14402&u=x"] {
    try {
        ValidateRaGameId(bad)
        Equal("ra game: refused " bad, "accepted", "refused")
    } catch {
        Equal("ra game: refused " bad, "refused", "refused")
    }
}
WavHeader(dataSize, byteRate, withList := false) {
    hex := "52494646" "00000000" "57415645" (withList ? "4C495354" "04000000" "494E464F" : "")
        . "666D7420" "10000000" "0100" "0100" "401F0000" NumHex(byteRate) "0200" "1000"
        . "64617461" NumHex(dataSize)
    return HexToBuffer(hex)
}
NumHex(n) => Format("{:02X}{:02X}{:02X}{:02X}", n & 255, (n >> 8) & 255, (n >> 16) & 255, (n >> 24) & 255)
hdr := WavHeader(16000, 16000)
Equal("wav length: one second", WavSeconds(hdr, hdr.Size), 1)
hdr := WavHeader(88200, 176400, true)
Equal("wav length: after a LIST chunk", WavSeconds(hdr, hdr.Size), 0.5)
hdr := HexToBuffer("4944330300000000000000000000000000000000000000000000000000000000000000000000000000000000")
Equal("wav length: not a WAV", WavSeconds(hdr, hdr.Size), 0)
Equal("library: a normal folder", ValidateSoundLibrary("C:\Sounds\all-windows-sounds-main\"), "C:\Sounds\all-windows-sounds-main")
Throws("library: a drive root", () => ValidateSoundLibrary("C:\"), "Choose a folder")
Throws("library: the Windows folder", () => ValidateSoundLibrary("C:\Windows"), "system or profile")
Throws("library: a profile folder", () => ValidateSoundLibrary("C:\Users\lions"), "system or profile")
Throws("library: relative", () => ValidateSoundLibrary("Sounds"), "Choose a folder")

; 2.2.0: Custom Sounds, a second folder beside the library.
Equal("custom: a library sound keeps its id", SoundIdForPath("C:\Sounds\lib\(2001) Windows XP\a.wav", "C:\Sounds\lib", "C:\Sounds\!windows"), "(2001) Windows XP\a.wav")
Equal("custom: a custom sound's id starts with *", SoundIdForPath("C:\Sounds\!windows\PS3\Trophy.wav", "C:\Sounds\lib", "C:\Sounds\!windows"), "*\PS3\Trophy.wav")
Equal("custom: a path outside both has none", SoundIdForPath("C:\Windows\Media\tada.wav", "C:\Sounds\lib", "C:\Sounds\!windows"), "")
Equal("custom: a folder whose name only starts the same is outside", SoundIdForPath("C:\Sounds\!windows2\a.wav", "C:\Sounds\lib", "C:\Sounds\!windows"), "")
Equal("custom: no custom folder, no custom ids", SoundIdForPath("C:\Sounds\!windows\a.wav", "C:\Sounds\lib", ""), "")
Check("custom: beside the library is fine", !SoundFoldersOverlap("C:\Sounds\all-windows-sounds-main", "C:\Sounds\!windows"))
Check("custom: inside the library overlaps", SoundFoldersOverlap("C:\Sounds", "C:\Sounds\!windows"))
Check("custom: holding the library overlaps", SoundFoldersOverlap("C:\Sounds\!windows\lib", "C:\Sounds\!windows"))

; Network and Top Apps (2.2.0): a rate only over a recent span.
Check("rate: a second apart is a rate", RateSpanUsable(1000, 2000) && RateSpanUsable(0, 10000))
Check("rate: too close is not", !RateSpanUsable(1000, 1499))
Check("rate: across a hidden stretch is not", !RateSpanUsable(1000, 11001) && !RateSpanUsable(1000, 3600000))
Check("rate: time running backward is not", !RateSpanUsable(5000, 1000))

; RetroAchievements kept on disk (2.2.0): only the same user's, only JSON.
raCached := ParseRaDiskCache(RaDiskCacheText("Aeolion", 1762000000, '{"User":"Aeolion"}'), "aeolion")
Check("ra cache: reads back the reply and when it was fetched", raCached && raCached["at"] = 1762000000 && raCached["text"] = '{"User":"Aeolion"}')
Check("ra cache: a list reply reads back", ParseRaDiskCache(RaDiskCacheText("Aeolion", 5, "[]"), "Aeolion") != "")
Check("ra cache: another user's is ignored", ParseRaDiskCache(RaDiskCacheText("Someone", 5, "{}"), "Aeolion") = "")
Check("ra cache: a reply that isn't JSON is ignored", ParseRaDiskCache(RaDiskCacheText("Aeolion", 5, "<html>"), "Aeolion") = "")
Check("ra cache: a bad first line is ignored", ParseRaDiskCache("Aeolion`n{}", "Aeolion") = "" && ParseRaDiskCache("Aeolion`tsoon`n{}", "Aeolion") = "")
Check("ra cache: no user, nothing read", ParseRaDiskCache(RaDiskCacheText("Aeolion", 5, "{}"), "") = "" && ParseRaDiskCache("", "Aeolion") = "")

; The start screen's swing (2.2.0) matches the page's: values sampled from Edge's mark-swing.
Check("swing: at rest before it starts", MarkSwingAngle(0) = 0 && MarkSwingAngle(-5) = 0)
Check("swing: 40 degrees left at the end of the first stroke", Abs(MarkSwingAngle(850) - 40) < .001)
Check("swing: eased like the page", Abs(MarkSwingAngle(100) - 1.3287) < .001 && Abs(MarkSwingAngle(212.5) - 5.7869) < .001)
Check("swing: halfway through a stroke is halfway", Abs(MarkSwingAngle(425) - 20) < .001)
Check("swing: coming back", Abs(MarkSwingAngle(1062.5) - 34.2131) < .001 && Abs(MarkSwingAngle(1700)) < .001)
Check("swing: the second swing", Abs(MarkSwingAngle(2000) - 11.0112) < .001 && Abs(MarkSwingAngle(3300) - 1.3287) < .001)
Check("swing: at rest after it ends", MarkSwingAngle(3400) = 0 && MarkSwingAngle(9000) = 0)
Check("swing: the start screen's one movement goes out and back", Abs(MarkSwingAngle(850, 2) - 40) < .001 && Abs(MarkSwingAngle(1062.5, 2) - 34.2131) < .001)
Check("swing: and is at rest after 1.7 s", MarkSwingAngle(1700, 2) = 0 && MarkSwingAngle(2000, 2) = 0)
Check("custom: the same folder overlaps", SoundFoldersOverlap("C:\Sounds\", "C:\Sounds"))
Check("custom: a name that only starts the same doesn't", !SoundFoldersOverlap("C:\Sounds\lib", "C:\Sounds\lib2"))
Throws("library: parent hops", () => ValidateSoundLibrary("C:\Sounds\..\Windows"), "Choose a folder")
Equal("leveled name", LeveledSoundName("CHIMES", -7.6), "CHIMES (-7.6 dB).wav")
Equal("leveled name: positive, odd characters dropped", LeveledSoundName('Ding: "loud"?', 3.04), "Ding loud (+3.0 dB).wav")
Equal("windows sound: allowlisted", WindowsSoundEvent("Explorer/EmptyRecycleBin")[3], "Empty Recycle Bin")
Throws("windows sound: anything else refused", () => WindowsSoundEvent(".Default/..\..\Run"), "can't be changed")
Throws("windows sound: case must match", () => WindowsSoundEvent(".default/windowslogon"), "can't be changed")

; ------------------------------------------------------------ Calendar
; 2.14.1: the calendar's password goes only to Maestro's own server.
calConfig := "C:\Maestro\data\radicale\config"
calOwn := '"C:\Maestro\data\radicale\venv\Scripts\pythonw.exe" -I -m radicale --config "' calConfig '"'
Equal("own server: as Maestro starts it", IsOwnCalendarServer(calOwn, calConfig), true)
Equal("own server: path case doesn't matter", IsOwnCalendarServer(StrUpper(calOwn), calConfig), true)
Equal("own server: another program isn't", IsOwnCalendarServer('"C:\Tools\listen.exe" 5232', calConfig), false)
Equal("own server: one Windows won't describe isn't", IsOwnCalendarServer("", calConfig), false)
Equal("own server: a config whose path only begins the same isn't", IsOwnCalendarServer('pythonw.exe -m radicale --config "' calConfig '2"', calConfig), false)
Equal("own server: the path named without --config isn't", IsOwnCalendarServer('evil.exe "' calConfig '"', calConfig), false)
Equal("own server: no config known, nothing is", IsOwnCalendarServer(calOwn, ""), false)
calLookups := 0
calLookup(pid) {
    global calLookups, calOwn
    calLookups++
    return pid = 41 ? calOwn : pid = 42 ? '"C:\Tools\listen.exe"' : ""
}
Equal("calendar port: our listener, newly found", CalendarListenerIsOwn([41], 0, calLookup, calConfig), true)
Equal("calendar port: another program", CalendarListenerIsOwn([42], 0, calLookup, calConfig), false)
Equal("calendar port: ours beside another program", CalendarListenerIsOwn([41, 42], 41, calLookup, calConfig), false)
Equal("calendar port: nobody listening", CalendarListenerIsOwn([], 41, calLookup, calConfig), false)
Equal("calendar port: a new process where ours was", CalendarListenerIsOwn([42], 41, calLookup, calConfig), false)
calLookups := 0
Equal("calendar port: the one already known", CalendarListenerIsOwn([41], 41, calLookup, calConfig), true)
Equal("calendar port: the one already known isn't looked up again", calLookups, 0)

Equal("calendar id", ValidateCalendarId("personal"), "personal")
Throws("calendar id: a path", () => ValidateCalendarId("../ascs"), "calendar id")
Equal("calendar id: in capitals, as an iPhone names one", ValidateCalendarId("F090856E-B371-4B6E-A450-CFEA396920EB"), "F090856E-B371-4B6E-A450-CFEA396920EB")
Throws("calendar id: a folder of another", () => ValidateCalendarId("work\..\x"), "calendar id")
Throws("calendar id: a device name Windows doesn't keep as a folder", () => ValidateCalendarId("Nul"), "calendar id")
Equal("calendar id: a name that starts like one", ValidateCalendarId("console"), "console")
Throws("calendar id: empty", () => ValidateCalendarId(""), "calendar id")
Equal("event uid", ValidateEventUid("ascs-20261103-ab12@ascs"), "ascs-20261103-ab12@ascs")
Throws("event uid: slash", () => ValidateEventUid("a/b"), "event id")
Throws("event uid: parent hops", () => ValidateEventUid("a..b"), "event id")
Throws("event uid: leading dot", () => ValidateEventUid(".hidden"), "event id")
Equal("etag", ValidateEtag('"1a2b3c"'), '"1a2b3c"')
Equal("etag: none", ValidateEtag(""), "")
Throws("etag: header injection", () => ValidateEtag('"x"' "`r`nX-Evil: 1"), "event version")
Equal("color", ValidateCalendarColor("#8b6ff5"), "#8B6FF5")
Throws("color: not a color", () => ValidateCalendarColor("red"), "color")
Throws("calendar name: too long", () => ValidateCalendarName(StrRepeat("a", 61)), "1 to 60")
ics := "BEGIN:VCALENDAR`r`nVERSION:2.0`r`nBEGIN:VEVENT`r`nUID:x`r`nEND:VEVENT`r`nEND:VCALENDAR`r`n"
Equal("ics: accepted", ValidateIcs(ics), ics)
Throws("ics: not a calendar", () => ValidateIcs("<html></html>"), "iCalendar")
Throws("ics: two calendars", () => ValidateIcs(ics ics), "one calendar")
Throws("ics: control characters", () => ValidateIcs(StrReplace(ics, "UID:x", "UID:x" Chr(1))), "control")
r := CalDavRequest("maestro", "calendars")
Equal("caldav: list calendars", r["method"] " " r["path"] " depth " r["headers"]["Depth"], "PROPFIND /maestro/ depth 1")
r := CalDavRequest("maestro", "createCalendar", "gaming", , , "Gaming & <Retro>`n#E3C072")
Equal("caldav: create calendar", r["method"] " " r["path"], "MKCOL /maestro/gaming/")
Equal("caldav: names are escaped", InStr(r["body"], "Gaming &amp; &lt;Retro&gt;") > 0 && !InStr(r["body"], "<Retro>"), true)
Equal("caldav: color with alpha", InStr(r["body"], "#E3C072FF") > 0, true)
r := CalDavRequest("maestro", "putEvent", "personal", "abc@ascs", "", ics)
Equal("caldav: a new event never overwrites", r["method"] " " r["path"] " " r["headers"]["If-None-Match"], "PUT /maestro/personal/abc@ascs.ics *")
r := CalDavRequest("maestro", "putEvent", "personal", "abc@ascs", '"e1"', ics)
Equal("caldav: an edit needs the shown version", r["headers"]["If-Match"] (r["headers"].Has("If-None-Match") ? " and none-match" : ""), '"e1"')
r := CalDavRequest("maestro", "deleteEvent", "work", "abc", '"e2"')
Equal("caldav: delete an event", r["method"] " " r["path"] " " r["headers"]["If-Match"], 'DELETE /maestro/work/abc.ics "e2"')
Throws("caldav: unknown operation", () => CalDavRequest("maestro", "propfindEverything"), "Unknown")
Throws("caldav: another account", () => CalDavRequest("../root", "calendars"), "account")
Throws("caldav: a path as calendar", () => CalDavRequest("maestro", "events", "../../etc"), "calendar id")
calFile := "BEGIN:VCALENDAR`r`nVERSION:2.0`r`nBEGIN:VEVENT`r`nUID:a`r`nEND:VEVENT`r`nBEGIN:VEVENT`r`nUID:b`r`nEND:VEVENT`r`nEND:VCALENDAR`r`n"
Equal("calendar file: two events, a leading BOM dropped", SubStr(ValidateCalendarFile(Chr(0xFEFF) calFile), 1, 15), "BEGIN:VCALENDAR")
Throws("calendar file: not iCalendar", () => ValidateCalendarFile("<html>"), "iCalendar")
Throws("calendar file: control characters", () => ValidateCalendarFile(StrReplace(calFile, "UID:a", "UID:" Chr(1))), "control")
reminders := ParseReminderList("1762200000`tDentist`tTue 3:00 PM`n1762200000`tbad`r`nnot-a-time`tx`ty`n1999999999`tToo far`tx`n1762203600`t`tlater", 1762190000)
Equal("reminders: valid lines kept, others dropped", reminders.Length, 2)
Equal("reminders: empty title", reminders[2]["title"], "(No title)")
Equal("reminders: no start or location in the old form", reminders[1]["start"] reminders[1]["location"], "0")
reminders := ParseReminderList("1762200000`tDentist`tToday 3:00 PM`t1762200300`tMain St`n1762200000`tTrip`tToday (all day)`t`t", 1762190000)
Equal("reminders: start and location read", reminders[1]["start"] "|" reminders[1]["location"], "1762200300|Main St")
Equal("reminders: all-day has no start", reminders[2]["start"], 0)
; 2.14.1: one look when the soonest is due, not one every 15 s.
Equal("reminder delay: none pending, no look", NextReminderDelay([], 1762190000), 0)
Equal("reminder delay: the soonest, to the second", NextReminderDelay([Map("at", 1762190200), Map("at", 1762190030)], 1762190000), 30000)
Equal("reminder delay: at least every 5 minutes", NextReminderDelay([Map("at", 1762200000)], 1762190000), 300000)
Equal("reminder delay: one due already looks in a second", NextReminderDelay([Map("at", 1762189990)], 1762190000), 1000)
Equal("reminder delay: one due now looks in a second", NextReminderDelay([Map("at", 1762190000)], 1762190000), 1000)
Equal("reminder text: minutes and place", ReminderBalloonText(reminders[1], 1762200000), "Starts in 5 minutes · Today 3:00 PM`nMain St")
Equal("reminder text: one minute", ReminderBalloonText(Map("start", 1762200060, "when", "Today 3:00 PM", "location", ""), 1762200000), "Starts in 1 minute · Today 3:00 PM")
Equal("reminder text: now", ReminderBalloonText(Map("start", 1762200000, "when", "Today 3:00 PM", "location", ""), 1762200010), "Starting now · Today 3:00 PM")
Equal("reminder text: hours", ReminderBalloonText(Map("start", 1762207200, "when", "Today 5:00 PM", "location", ""), 1762200000), "Starts in 2 hours · Today 5:00 PM")
Equal("reminder text: days", ReminderBalloonText(Map("start", 1762200000 + 86400, "when", "Tomorrow 3:00 PM", "location", ""), 1762200000), "Starts in 1 day · Tomorrow 3:00 PM")
Equal("reminder text: all day", ReminderBalloonText(reminders[2], 1762190000), "Today (all day)")

; ------------------------------------------------------------ 1.8.0 preferences
Equal("power delay none", ValidatePowerDelay("0"), 0)
Equal("power delay 5", ValidatePowerDelay(" 5 "), 5)
Equal("power delay 30", ValidatePowerDelay(30), 30)
Throws("power delay 10 rejected", () => ValidatePowerDelay("10"), "power action delay")
Throws("power delay junk rejected", () => ValidatePowerDelay("5; shutdown"), "power action delay")
Equal("ASCS sounds on show", ValidateAscsSoundMode("Show"), "show")
Equal("ASCS sounds off", ValidateAscsSoundMode("off"), "off")
Throws("Maestro sounds junk rejected", () => ValidateAscsSoundMode("always"), "Maestro sounds")

; ------------------------------------------------------------ PSO voice channel
Equal("voice channel from Copy Link", DiscordChannelUri("https://discord.com/channels/866374224574545931/866374225501749313"), "discord://-/channels/866374224574545931/866374225501749313")
Equal("voice channel from a PTB link, trailing slash", DiscordChannelUri(" https://ptb.discord.com/channels/866374224574545931/866374225501749313/ "), "discord://-/channels/866374224574545931/866374225501749313")
Equal("voice channel from the app link", DiscordChannelUri("discord://-/channels/866374224574545931/866374225501749313"), "discord://-/channels/866374224574545931/866374225501749313")
Equal("voice channel cleared", DiscordChannelUri(""), "")
Throws("voice channel: a message link rejected", () => DiscordChannelUri("https://discord.com/channels/866374224574545931/866374225501749313/1234567890123456789"), "Discord channel link")
Throws("voice channel: direct messages rejected", () => DiscordChannelUri("https://discord.com/channels/@me/866374225501749313"), "Discord channel link")
Throws("voice channel: another site rejected", () => DiscordChannelUri("https://discord.com.evil.example/channels/866374224574545931/866374225501749313"), "Discord channel link")
Throws("voice channel: plain http rejected", () => DiscordChannelUri("http://discord.com/channels/866374224574545931/866374225501749313"), "Discord channel link")
Throws("voice channel: extra text rejected", () => DiscordChannelUri("https://discord.com/channels/866374224574545931/866374225501749313?x=1"), "Discord channel link")

; ------------------------------------------------------------ Now playing: which window
Equal("game name: Dolphin", EmulatorGameName("dolphin", "Dolphin 2512 | JIT64 DC | D3D12 | HLE | Super Paper Mario (R8PP01)"), "Super Paper Mario")
Equal("game name: Dolphin menu", EmulatorGameName("dolphin", "Dolphin 2512"), "")
Equal("game name: RetroArch ignores the FPS counter", EmulatorGameName("retroarch", "RetroArch Beetle PSX HW 0.9.44 || Brave Fencer Musashi (USA) || FPS: 59"), EmulatorGameName("retroarch", "RetroArch Beetle PSX HW 0.9.44 || Brave Fencer Musashi (USA) || FPS: 60"))
Equal("game name: RetroArch menu", EmulatorGameName("retroarch", "RetroArch"), "")
Equal("game name: PCSX2", EmulatorGameName("pcsx2", "Okami [SLUS-21115]"), "Okami")
Equal("game name: PCSX2 main window", EmulatorGameName("pcsx2", "PCSX2 v2.4.0"), "")
Win(title, area) => Map("title", title, "area", area)
Equal("window: the game window wins over a focused game list", PickEmulatorWindow("pcsx2", [Win("PCSX2 v2.4.0", 900000), Win("Okami [SLUS-21115]", 2000000)]), "Okami [SLUS-21115]")
Equal("window: a small game-looking dialog loses to the game", PickEmulatorWindow("pcsx2", [Win("Memory Card Manager", 200000), Win("Okami [SLUS-21115]", 2000000)]), "Okami [SLUS-21115]")
Equal("window: Dolphin's render window wins over its main window", PickEmulatorWindow("dolphin", [Win("Dolphin 2512", 1500000), Win("Dolphin 2512 | JIT64 DC | D3D12 | HLE | Super Paper Mario (R8PP01)", 100)]), "Dolphin 2512 | JIT64 DC | D3D12 | HLE | Super Paper Mario (R8PP01)")
Equal("window: only the menu", PickEmulatorWindow("dolphin", [Win("Dolphin 2512", 1500000)]), "Dolphin 2512")
Equal("window: none", PickEmulatorWindow("dolphin", []), "")

; ------------------------------------------------------------ Now playing sessions
seen := Map("owner", 4120, "title", "RetroArch Mupen64Plus || Paper Mario (USA)", "since", 1000)
Equal("session: new instance starts at its process start", PlaySessionSince(0, 4120, "x", 5000, 900), 900)
Equal("session: unknown process start falls back to now", PlaySessionSince(0, 4120, "x", 5000), 5000)
Equal("session: a start time in the future is ignored", PlaySessionSince(0, 4120, "x", 5000, 9000), 5000)
Equal("session: same instance and game carries on", PlaySessionSince(seen, 4120, "RetroArch Mupen64Plus || Paper Mario (USA)", 5000, 900), 1000)
Equal("session: a new game in the same instance starts now", PlaySessionSince(seen, 4120, "RetroArch Mupen64Plus || Super Mario 64 (USA)", 5000, 900), 5000)
Equal("session: a restarted emulator uses its new start time", PlaySessionSince(seen, 7777, "RetroArch Mupen64Plus || Paper Mario (USA)", 5000, 4800), 4800)

; ------------------------------------------------------------ notification level board
Equal("in use: a Windows event", JoinArray(ParseInUseKey("windows:.Default/SystemAsterisk"), "|"), "windows|.Default/SystemAsterisk")
Equal("in use: an ASCS sound", JoinArray(ParseInUseKey("ascs:reminder"), "|"), "ascs|reminder")
Equal("in use: the timer's sound (2.0.0)", JoinArray(ParseInUseKey("ascs:timer"), "|"), "ascs|timer")
Check("each Maestro sound in use has a label", AscsSoundLabels().Has("timer") && AscsSoundLabels().Count = 5)
Check("the start sound has its own slot (2.2.0)", AscsSoundLabels().Has("start") && AscsSoundLabels()["start"] = "Maestro start")
for bad in ["windows:Explorer/Nope", "ascs:other", "C:\Windows\Media\ding.wav", "windows:", "lib:x"] {
    threw := false
    try ParseInUseKey(bad)
    catch
        threw := true
    Check("in use: refused " bad, threw)
}
Equal("sound path: full path kept", ResolveSoundPath("C:\Windows\media\Windows Ding.wav", "C:\Windows"), "C:\Windows\media\Windows Ding.wav")
Equal("sound path: bare name is in Media", ResolveSoundPath("ding.wav", "C:\Windows"), "C:\Windows\Media\ding.wav")
Equal("sound path: a relative folder is not followed", ResolveSoundPath("..\x\ding.wav", "C:\Windows"), "")
Equal("sound path: none", ResolveSoundPath("", "C:\Windows"), "")
Equal("leveled gain", ValidateLeveledGain("-6.25"), -6.25)
for bad in ["100", "1.234", "-", "6;", ""] {
    threw := false
    try ValidateLeveledGain(bad)
    catch
        threw := true
    Check("leveled gain refused: " bad, threw)
}

; ------------------------------------------------------------ note placeholders
prepared := PrepareNoteText("Dear " Chr(0xE000) ",`r`n" Chr(0xE001) "`r`nThanks", "Sam")
Equal("note text: clipboard filled, cursor mark removed", prepared["text"], "Dear Sam,`r`n`r`nThanks")
Equal("note text: Left presses count a line break as one", prepared["left"], 7)
Equal("note text: no cursor mark, no Left presses", PrepareNoteText("plain", "x")["left"], 0)
Equal("note text: marks inside the clipboard are dropped", PrepareNoteText(Chr(0xE000), "a" Chr(0xE001) "b")["text"], "ab")
Equal("note text: a second cursor mark is removed too", PrepareNoteText("a" Chr(0xE001) "b" Chr(0xE001) "c", "")["text"], "abc")
Equal("note text: the first cursor mark counts", PrepareNoteText("a" Chr(0xE001) "b" Chr(0xE001) "c", "")["left"], 2)
Equal("note text: too far from the end to walk back", PrepareNoteText(Chr(0xE001) StrRepeat("x", 2001), "")["left"], 0)

; ------------------------------------------------------------ unsaved work before power actions
Equal("unsaved: Notepad star", UnsavedWorkApp("*notes.txt - Notepad", "notepad.exe"), "Notepad")
Equal("unsaved: VS Code dot", UnsavedWorkApp(Chr(0x25CF) " app.js - ASCS - Visual Studio Code", "Code.exe"), "Visual Studio Code")
Equal("unsaved: bullet, no dash, process name", UnsavedWorkApp(Chr(0x2022) " draft", "Typora.exe"), "Typora")
Equal("unsaved: en dash separator", UnsavedWorkApp("*Untitled " Chr(0x2013) " Paint", "mspaint.exe"), "Paint")
Equal("unsaved: saved title ignored", UnsavedWorkApp("notes.txt - Notepad", "notepad.exe"), "")
Equal("unsaved: a star later in the title ignored", UnsavedWorkApp("Search * - Explorer", "explorer.exe"), "")
Equal("unsaved: empty title", UnsavedWorkApp("", "x.exe"), "")
Equal("unsaved summary: none", UnsavedWorkSummary([]), "")
Equal("unsaved summary: one", UnsavedWorkSummary(["A"]), "A")
Equal("unsaved summary: two", UnsavedWorkSummary(["A", "B"]), "A and B")
Equal("unsaved summary: four", UnsavedWorkSummary(["A", "B", "C", "D"]), "A, B, C and D")
Equal("unsaved summary: six", UnsavedWorkSummary(["A", "B", "C", "D", "E", "F"]), "A, B, C and 3 more")

; ------------------------------------------------------------ countdowns that have passed
countdownsBefore := [Map("date", "2026-11-03", "name", "Gone"), Map("date", "2026-11-04", "name", "Today"),
    Map("date", "12-25", "name", "Yearly"), Map("date", "2027-01-01", "name", "Ahead")]
countdownsKept := ActiveCountdowns(countdownsBefore, "2026-11-04")
Equal("countdowns: a past one-off is dropped", countdownsKept.Length, 3)
Equal("countdowns: today's one-off stays", countdownsKept[1]["name"], "Today")
Equal("countdowns: yearly stays", countdownsKept[2]["name"], "Yearly")
Equal("countdowns: order kept", countdownsKept[3]["name"], "Ahead")
Equal("countdowns: none", ActiveCountdowns([], "2026-11-04").Length, 0)

; ------------------------------------------------------------ deleting leveled copies
Check("leveled id: a copy in ASCS Leveled", IsLeveledCopyId("ASCS Leveled\CHIMES (-7.6 dB).wav"))
Check("leveled id: any case", IsLeveledCopyId("ascs leveled\ding (+2.0 dB).WAV"))
for bad in ["(1998) Windows 98\CHIMES.wav", "ASCS Leveled\sub\x.wav", "ASCS Leveled\..\x.wav", "ASCS Leveled\x.mid", "ASCS Leveled\", "C:\ASCS Leveled\x.wav", "My ASCS Leveled\x.wav"]
    Check("leveled id: refused " bad, !IsLeveledCopyId(bad))

; ------------------------------------------------------------ Select › Delete lists
deleteIds := ParseDeleteList("ASCS Leveled\a (+1.0 dB).wav`r`n`nascs leveled\A (+1.0 dB).WAV`nASCS Leveled\b (-2.0 dB).wav`n", 10)
Equal("delete list: blanks and repeats (any case) dropped", deleteIds.Length, 2)
Equal("delete list: order kept", deleteIds[2], "ASCS Leveled\b (-2.0 dB).wav")
Throws("delete list: an original refuses the request", () => ParseDeleteList("ASCS Leveled\a.wav`n(1998) Windows 98\CHIMES.wav", 10), "leveled copies")
Throws("delete list: a subfolder refuses the request", () => ParseDeleteList("ASCS Leveled\..\x.wav", 10), "leveled copies")
Throws("delete list: empty", () => ParseDeleteList("`n  `n", 10), "Nothing")
deleteMany := ""
Loop 11
    deleteMany .= "ASCS Leveled\s" A_Index ".wav`n"
Throws("delete list: more than the limit", () => ParseDeleteList(deleteMany, 10), "Too many")
Equal("delete list: exactly the limit", ParseDeleteList(StrReplace(deleteMany, "ASCS Leveled\s11.wav`n"), 10).Length, 10)

; ------------------------------------------------------------ VS Code's unsaved buffers
Check("vscode backup: file", IsVSCodeBackupFolder("C:\Users\me\AppData\Roaming\Code\Backups\af46\file"))
Check("vscode backup: untitled", IsVSCodeBackupFolder("C:\Users\me\AppData\Roaming\Code\Backups\1712345678901\untitled"))
Check("vscode backup: other folders refused", !IsVSCodeBackupFolder("C:\Users\me\AppData\Roaming\Code\Backups\af46")
    && !IsVSCodeBackupFolder("C:\Users\me\AppData\Roaming\Code\Backups\af46\file\deeper")
    && !IsVSCodeBackupFolder("C:\Users\me\AppData\Roaming\Code - Insiders\Backups\af46\file\x"))
Equal("filetime: 1601 epoch", FileTimeToLocalStamp(0, 0), "16010101000000")
Equal("filetime: a known instant in UTC", FileTimeToLocalStamp(134382792210000000, 0), "20261104152021")
Equal("filetime: shifted to local", FileTimeToLocalStamp(134382792210000000, -5 * 3600), "20261104102021")

; ------------------------------------------------------------ Quick Notes groups
groupNote(group) => '{"version":2,"notes":[{"id":"a","title":"t","group":' group ',"content":"x"}]}'
CheckNoteGroups('{"version":2,"notes":[{"id":"a","title":"t","content":"x"}]}')
Check("groups: none is fine", true)
CheckNoteGroups(groupNote('"Claude"'))
Check("groups: a name is fine", true)
CheckNoteGroups(groupNote('"' StrRepeat("g", 60) '"'))
Check("groups: 60 characters is fine", true)
CheckNoteGroups(groupNote('"' StrRepeat(Chr(92) "u00e9", 60) '"'))
Check("groups: escapes count as one character each", true)
CheckNoteGroups('{"notes":[{"content":"say ' Chr(92) '"group' Chr(92) '": ' Chr(92) '"' StrRepeat("x", 80) Chr(92) '""}]}')
Check("groups: the word in a note's text isn't a group", true)
Throws("groups: 61 characters", () => CheckNoteGroups(groupNote('"' StrRepeat("g", 61) '"')), "60 characters")
Throws("groups: a control character", () => CheckNoteGroups(groupNote('"a' Chr(92) 'u0001b"')), "control")
Throws("groups: a tab", () => CheckNoteGroups(groupNote('"a' Chr(92) 'tb"')), "control")
Throws("groups: not text", () => CheckNoteGroups(groupNote("42")), "must be text")
Throws("groups: the second note checked too", () => CheckNoteGroups('{"notes":[{"group":"ok"},{"group" : "' StrRepeat("g", 61) '"}]}'), "60 characters")

; ------------------------------------------------------------ notes history (1.11.2)
Equal("notes history: the name", NotesHistoryName("20261108154233"), "notes-2026-11-08.json")
historyNames(count) {
    names := []
    Loop count
        names.Push("notes-2026-01-" Format("{:02}", A_Index) ".json")
    return names
}
Equal("notes history: under the limit, nothing goes", NotesHistoryToPrune(historyNames(13)).Length, 0)
Equal("notes history: at the limit, nothing goes", NotesHistoryToPrune(historyNames(14)).Length, 0)
Equal("notes history: past it, one goes", NotesHistoryToPrune(historyNames(15)).Length, 1)
Equal("notes history: the oldest goes", NotesHistoryToPrune(historyNames(16))[2], "notes-2026-01-02.json")
Equal("notes history: order doesn't matter", NotesHistoryToPrune(["notes-2026-03-01.json", "notes-2026-01-01.json", "notes-2026-02-01.json"], 2)[1], "notes-2026-01-01.json")
Equal("notes history: other files are never chosen", NotesHistoryToPrune(["notes.json", "notes-2026-01-01.json.bak", "secrets.json", "notes-x.json"], 0).Length, 0)
Equal("notes history: nothing there", NotesHistoryToPrune([]).Length, 0)

; ------------------------------------------------------------ Quick Notes game links (1.11.1)
gameNote(game) => '{"version":2,"notes":[{"id":"a","title":"t","game":' game ',"content":"x"}]}'
CheckNoteGames('{"version":2,"notes":[{"id":"a","title":"t","content":"x"}]}')
Check("game links: none is fine", true)
CheckNoteGames(gameNote('"zeldaocarinaoftime"'))
Check("game links: a key is fine", true)
CheckNoteGames(gameNote('"' StrRepeat("g", 320) '"'))
Check("game links: the longest is fine", true)
CheckNoteGames('{"notes":[{"content":"say ' Chr(92) '"game' Chr(92) '": 42"}]}')
Check("game links: the word in a note's text isn't a link", true)
Throws("game links: too long", () => CheckNoteGames(gameNote('"' StrRepeat("g", 321) '"')), "320 characters")
Throws("game links: a control character", () => CheckNoteGames(gameNote('"a' Chr(92) 'u0001b"')), "control")
Throws("game links: not text", () => CheckNoteGames(gameNote("42")), "must be text")
Throws("game links: the second note checked too", () => CheckNoteGames('{"notes":[{"game":"ok"},{"game" : 7}]}'), "must be text")

; ------------------------------------------------------------ 1.8.1 startup sounds
Equal("startup key: a sign-in slot", ParseInUseKey("startup:3")[2], "3")
Equal("startup key: shutdown", ParseInUseKey("startup:shutdown")[1], "startup")
Equal("startup key: add", ParseInUseKey("startup:add")[2], "add")
for bad in ["startup:0", "startup:9", "startup:12", "startup:", "startup:Shutdown "]
    Throws("startup key refused: " bad, () => ParseInUseKey(bad), "in use")
startupEntry := ParseStartupEntry("88|C:\Sounds\x\Windows XP Startup.wav")
Equal("startup entry: weight and path", startupEntry["weight"] "|" startupEntry["path"], "88|C:\Sounds\x\Windows XP Startup.wav")
Equal("startup entry: zero is allowed", ParseStartupEntry("0|C:\a.WAV")["weight"], 0)
for bad in ["101|C:\a.wav", "-1|C:\a.wav", "x|C:\a.wav", "50|C:\a.mp3", "50", "50|"]
    Check("startup entry refused: " bad, ParseStartupEntry(bad) = "")
Equal("startup odds: read", ValidateStartupOdds(" 88, 10,1 ,1", 4)[1], 88)
Throws("startup odds: must add up to 100", () => ValidateStartupOdds("88,10,1", 3), "add up to 100")
Throws("startup odds: count must match", () => ValidateStartupOdds("100", 2), "match")
Throws("startup odds: whole numbers", () => ValidateStartupOdds("50.5,49.5", 2), "whole number")
Throws("startup odds: at most 100 each", () => ValidateStartupOdds("150,-50", 2), "whole number")
Equal("leveled stem: a chain of gains", LeveledStem("Windows XP Notify (+12.6 dB) 2 (-6.0 dB) (+11.8 dB) (-5.8 dB).wav"), "Windows XP Notify")
Equal("leveled stem: one gain", LeveledStem("CHIMES (-7.6 dB).wav"), "CHIMES")
Equal("leveled stem: numbers in the name stay", LeveledStem("Windows 98 Startup (+1.0 dB).wav"), "Windows 98 Startup")
Equal("leveled stem: not a copy", LeveledStem("The Microsoft Sound.wav"), "The Microsoft Sound")
Equal("leveled name: INI-unsafe characters dropped", LeveledSoundName("a=b [c];d", 1), "ab cd (+1.0 dB).wav")

; ------------------------------------------------------------ hardware names
Equal("hardware: placeholders are dropped", CleanHardwareText("  Default string "), "")
Equal("hardware: any case", CleanHardwareText("TO BE FILLED BY O.E.M."), "")
Equal("hardware: unknown is dropped", CleanHardwareText("Unknown"), "")
Equal("hardware: real text is trimmed", CleanHardwareText("  ASRock  "), "ASRock")
Equal("hardware: part of a placeholder stays", CleanHardwareText("default"), "default")
Equal("hardware: NVMe", DiskBusName("17"), "NVMe")
Equal("hardware: SATA", DiskBusName(11), "SATA")
Equal("hardware: an unlisted bus", DiskBusName("99"), "")
Equal("hardware: solid state", DiskMediaName("4"), "Solid state")
Equal("hardware: hard disk", DiskMediaName("3"), "Hard disk")
Equal("hardware: unspecified media isn't guessed", DiskMediaName("0"), "")
Equal("hardware: healthy", DiskHealthName("0"), "Healthy")
Equal("hardware: unhealthy", DiskHealthName("2"), "Unhealthy")
Equal("hardware: unknown health isn't guessed", DiskHealthName("5"), "")
Equal("hardware: DDR5", MemoryTypeName("34"), "DDR5")
Equal("hardware: DDR4", MemoryTypeName("26"), "DDR4")
Equal("hardware: an unlisted memory type", MemoryTypeName("0"), "")
Equal("hardware: DIMM", MemoryFormName("8"), "DIMM")
Equal("hardware: SODIMM", MemoryFormName("12"), "SODIMM")
Equal("hardware: AMD's ID", ProcessorMakerName("AuthenticAMD"), "AMD")
Equal("hardware: Intel's ID", ProcessorMakerName("GenuineIntel"), "Intel")
Equal("hardware: another maker stays", ProcessorMakerName("Qualcomm"), "Qualcomm")
Equal("hardware: x64", ProcessorArchitectureName("9"), "x64")
Equal("hardware: ARM64", ProcessorArchitectureName("12"), "ARM64")
Equal("hardware: desktop", ComputerKindName("1"), "Desktop")
Equal("hardware: EFI", PartitionKindName("{C12A7328-F81F-11D2-BA4B-00A0C93EC93B}"), "EFI system")
Equal("hardware: reserved", PartitionKindName("{e3c9e316-0b5c-4db8-817d-f92df00215ae}"), "Microsoft reserved")
Equal("hardware: recovery", PartitionKindName("{de94bba4-06d1-4d40-a16a-bfd50179d6ac}"), "Recovery")
Equal("hardware: basic data", PartitionKindName("{ebd0a0a2-b9e5-4433-87c0-68b6b72699c7}"), "Basic data")
Equal("hardware: an MBR partition has no GPT type", PartitionKindName(""), "Data")
Equal("hardware: an MBR system partition", PartitionKindName("", true), "EFI system")
Equal("hardware: another system's partition", PartitionKindName("{0fc63daf-8483-4772-8e79-3d69d8477de4}"), "Other")
Equal("hardware: a CIM date", CimDateIso("20250612000000.000000+000"), "2025-06-12T00:00:00")
Equal("hardware: a CIM date and time", CimDateIso("20261109074601.500000-300"), "2026-11-09T07:46:01")
Equal("hardware: not a date", CimDateIso("yesterday"), "")
Equal("hardware: no date", CimDateIso(""), "")
Equal("hardware: a plain date", CimDateIso("2023-11-27"), "2023-11-27T00:00:00")
Equal("hardware: LG's monitor ID", MonitorMakerName("GSM"), "LG")
Equal("hardware: an unlisted monitor maker stays", MonitorMakerName("XYZ"), "XYZ")
Equal("hardware: a blank monitor maker", MonitorMakerName(""), "")
Equal("hardware: DisplayPort", DisplayConnectionName("10"), "DisplayPort")
Equal("hardware: HDMI", DisplayConnectionName("5"), "HDMI")
Equal("hardware: an unlisted connection", DisplayConnectionName("99"), "")
Equal("hardware: a root device is software", IsSoftwareDeviceId("ROOT\UNNAMED_DEVICE\0000"), true)
Equal("hardware: a software device", IsSoftwareDeviceId("SWD\MMDEVAPI\1"), true)
Equal("hardware: a USB device isn't", IsSoftwareDeviceId("USB\VID_1234"), false)
Equal("hardware: USB sound", SoundBusName("USB\VID_1234"), "USB")
Equal("hardware: built-in sound", SoundBusName("HDAUDIO\FUNC_01"), "HD Audio")
Equal("hardware: Wi-Fi", NetworkKindName("9"), "Wi-Fi")
Equal("hardware: Ethernet", NetworkKindName("14"), "Ethernet")
Equal("json object: names are quoted, values aren't", JsonObjectOf("a", 1, "b", JsonQuote("x")), '{"a":1,"b":"x"}')
Equal("json object: empty", JsonObjectOf(), "{}")

; 2.0.0: Ctrl + click on a link in a note.
Equal("note link: https opens", ValidateNoteLink("https://example.com/a?b=1#c"), "https://example.com/a?b=1#c")
Equal("note link: http opens", ValidateNoteLink("http://example.com"), "http://example.com")
Throws("note link: a file doesn't", () => ValidateNoteLink("file:///C:/Windows/System32/calc.exe"), "web links")
Throws("note link: a script doesn't", () => ValidateNoteLink("javascript:alert(1)"), "web links")
Throws("note link: a program doesn't", () => ValidateNoteLink("C:\Windows\notepad.exe"), "web links")
Throws("note link: spaces don't", () => ValidateNoteLink("https://example.com/a b"), "web links")
Throws("note link: quotes don't", () => ValidateNoteLink('https://example.com/"x'), "web links")
Throws("note link: a control character doesn't", () => ValidateNoteLink("https://example.com/`n"), "web links")
Throws("note link: a user name doesn't", () => ValidateNoteLink("https://bank.com@evil.example/"), "user name")
Equal("note link: an @ after the host is fine", ValidateNoteLink("https://example.com/@me"), "https://example.com/@me")
Throws("note link: too long doesn't", () => ValidateNoteLink("https://example.com/" StrReplace(Format("{:2100}", ""), " ", "a")), "web links")

; 2.14.1: the only page Maestro takes navigation and messages from.
for url in ["https://ascs.localhost/index.html", "https://ascs.localhost", "https://ascs.localhost:443/notes-window.html",
    "https://ASCS.localhost/?view=notes#top", "https://ascs.localhost#top"]
    Equal("own page: " url, IsTrustedWebViewUrl(url), true)
for url in ["http://ascs.localhost/index.html", "https://ahk.localhost/data/secrets.ini", "https://ascs.localhost.example.com/",
    "https://ascs.localhostx/", "https://ascs.localhost:8443/", "https://ascs.localhost@example.com/",
    "https://ascs.localhost:443@example.com/", "https://example.com/?u=https://ascs.localhost/", "data:text/html,hi",
    " https://ascs.localhost/", ""]
    Equal("not its page: [" url "]", IsTrustedWebViewUrl(url), false)

; 2.20.0: web requests go only to https addresses.
for url in ["https://retroachievements.org/API/API_GetUserSummary.php?u=a&y=b&g=5&a=8", "https://media.retroachievements.org/Badge/123.png",
    "HTTPS://en.wikipedia.org/api/rest_v1/feed/featured/2026/12/21", "https://api.open-meteo.com/v1/forecast?latitude=40.71&longitude=-74.01",
    "https://example.com", "https://example.com:443/a#b"]
    Equal("https: " url, IsHttpsUrl(url), true)
for url in ["http://retroachievements.org/API/x.php", "file:///C:/Maestro/data/secrets.ini", "ftp://example.com/", "https://",
    "https:///path", "https://user:pass@example.com/", "https://example.com/a b", "https://example.com/a`r`nHost: x", "https://exa mple.com/",
    "https://example.com/`t", " https://example.com/", "//example.com/", "https:example.com", ""]
    Equal("not https: [" url "]", IsHttpsUrl(url), false)

; ------------------------------------------------------------ processor and memory history (2.0.0)
history := NewMetricHistory()
Loop 9
    AddMetricSample(history, A_Index * 10, 50)
Equal("history: each second is kept", history["seconds"].Length, 9)
Equal("history: nothing for 10 s before the tenth second", history["tens"].Length, 0)
AddMetricSample(history, 100, 50.4)
Equal("history: the tenth second makes a 10 s point", history["tens"].Length, 1)
Equal("history: of the average and the peak", JoinArray(history["tens"][1], ","), "55,50,100,50")
Equal("history: a second's reading is rounded", JoinArray(history["seconds"][10], ","), "100,50")
Loop 50
    AddMetricSample(history, 20, 30)
Equal("history: six 10 s points make a minute", history["minutes"].Length, 1)
Equal("history: whose peak is the highest of them", history["minutes"][1][3], 100)
Equal("history: and whose average is theirs", history["minutes"][1][1], Round((55 + 20 * 5) / 6))
Loop 300
    AddMetricSample(history, 1, 1)
Equal("history: seconds keep 5 minutes", history["seconds"].Length, 300)
Equal("history: the newest last", history["seconds"][300][1], 1)
Equal("history: counts every point a scale has had", history["seq"]["seconds"], 360)
Equal("history: the JSON of a scale", MetricHistoryJson(Map("tens", [[1, 2, 3, 4], [5, 6, 7, 8]]), "tens"), "[[1,2,3,4],[5,6,7,8]]")
Equal("history: an empty scale", MetricHistoryJson(NewMetricHistory(), "minutes"), "[]")
Check("history: the three scales are known", IsMetricHistoryScale("seconds") && IsMetricHistoryScale("tens") && IsMetricHistoryScale("minutes"))
Check("history: nothing else is", !IsMetricHistoryScale("hours") && !IsMetricHistoryScale("") && !IsMetricHistoryScale("Seconds"))
long := NewMetricHistory()
Loop 87000
    AddMetricSample(long, 5, 5)
Equal("history: minutes keep a day", long["minutes"].Length, 1440)
Equal("history: 10 s points keep an hour", long["tens"].Length, 360)
Equal("history: each point keeps its time beside it", long["times"]["minutes"].Length, 1440)
; 2.0.0 manual pass: every point has its time, for the graphs' clock times.
timed := NewMetricHistory()
Loop 60
    AddMetricSample(timed, 10, 10, 1000 + A_Index)
Equal("history: a second's time is its own", timed["times"]["seconds"][1], 1001)
Equal("history: a 10 s point takes its last second's time", JoinArray(timed["times"]["tens"], ","), "1010,1020,1030,1040,1050,1060")
Equal("history: and so does a minute", JoinArray(timed["times"]["minutes"], ","), "1060")
AddMetricSample(timed, 10, 10, 5000)
Equal("history: a gap, such as sleep, shows in the times", timed["times"]["seconds"][61], 5000)
Equal("history: the JSON of a scale's times", MetricHistoryTimesJson(timed, "minutes"), "[1060]")
Equal("history: no times yet", MetricHistoryTimesJson(NewMetricHistory(), "tens"), "[]")
Loop 300
    AddMetricSample(timed, 1, 1, 6000 + A_Index)
Equal("history: times are trimmed with their points", timed["times"]["seconds"].Length, timed["seconds"].Length)
Equal("history: the oldest time goes with the oldest point", timed["times"]["seconds"][1], 6001)
nowHistory := NewMetricHistory()
AddMetricSample(nowHistory, 1, 1)
Check("history: with no time given, it's now", Abs(nowHistory["times"]["seconds"][1] - UnixNow()) <= 2)

; ------------------------------------------------------------ PS2 covers (2.0.0)
Check("a PCSX2 cover is a case at an angle", IsAngledCover("pcsx2", "C:\PCSX2\covers\SCUS-97399.png"))
Check("no cover isn't", !IsAngledCover("pcsx2", ""))
Check("nor is another emulator's", !IsAngledCover("dolphin", "C:\Dolphin\covers\GALE01.png"))

; ------------------------------------------------------------ Podium extras (2.0.0)
Equal("weather: one fixed address, the place to two decimals", WeatherUrl(40.7128, -74.006), "https://api.open-meteo.com/v1/forecast?latitude=40.71&longitude=-74.01&current=temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,wind_speed_10m&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max&temperature_unit=fahrenheit&wind_speed_unit=mph&timezone=auto&forecast_days=3")
Throws("weather: a latitude past 90 is refused", () => WeatherUrl(91, 0), "location")
Throws("weather: text isn't a place", () => WeatherUrl("40&x=1", 0), "location")
Equal("app names: from the path", ProcessFileName("C:\Program Files\Vivaldi\vivaldi.exe"), "vivaldi")
topThree := TopEntries([["a", 1], ["b", 5], ["c", 3], ["d", 4]], 3)
Equal("the largest first", topThree[1][1] topThree[2][1] topThree[3][1], "bdc")
Equal("fewer than asked for", TopEntries([["a", 1]], 4).Length, 1)
net := ReadNetworkTotals()
Check("network: totals are counts", net["in"] >= 0 && net["out"] >= 0 && IsInteger(net["in"]))
apps := ReadProcessUsage()
mine := ""
for key, reading in apps["processes"]
    if (InStr(key, DllCall("GetCurrentProcessId", "UInt") "|") = 1)
        mine := reading
Check("apps: this test is among them, by name", IsObject(mine) && mine["name"] = "AutoHotkey64")
Check("apps: with processor time and memory", IsObject(mine) && mine["cpu"] > 0 && mine["memory"] > 1000000)
; Guard bytes: each call that fills a buffer is given a larger one, its tail set
; to 0xCC, and the tail must be untouched afterward.
GuardedCall(size, call) {
    guarded := Buffer(size + 64, 0)
    Loop 64
        NumPut("UChar", 0xCC, guarded, size + A_Index - 1)
    call(guarded)
    Loop 64
        if (NumGet(guarded, size + A_Index - 1, "UChar") != 0xCC)
            return false
    return true
}
handle := DllCall("OpenProcess", "UInt", 0x1000, "Int", 0, "UInt", DllCall("GetCurrentProcessId", "UInt"), "Ptr")
Check("guard: K32GetProcessMemoryInfo stays within 72 bytes", GuardedCall(72, (b) => (NumPut("UInt", 72, b, 0), DllCall("kernel32\K32GetProcessMemoryInfo", "Ptr", handle, "Ptr", b, "UInt", 72))))
Check("guard: QueryFullProcessImageNameW stays within 520 characters", GuardedCall(1040, (b) => (size := 520, DllCall("QueryFullProcessImageNameW", "Ptr", handle, "UInt", 0, "Ptr", b, "UInt*", &size))))
Check("guard: QueryFullProcessImageNameW in a short buffer too", GuardedCall(8, (b) => (size := 4, DllCall("QueryFullProcessImageNameW", "Ptr", handle, "UInt", 0, "Ptr", b, "UInt*", &size))))
DllCall("CloseHandle", "Ptr", handle)
Check("guard: K32EnumProcesses stays within its byte count", GuardedCall(64, (b) => DllCall("kernel32\K32EnumProcesses", "Ptr", b, "UInt", 64, "UInt*", &bytes := 0)))

; ------------------------------------------------------------ report
StrRepeat(text, count) {
    output := ""
    Loop count
        output .= text
    return output
}

; The notes trash (2.1.0)
CheckNoteTrash('{"version":2,"notes":[],"trash":[]}')
CheckNoteTrash('{"trash":[{"id":"a","deletedAt":"2026-11-10T20:00:00.000Z"},{"id":"b","deletedAt" : "2026-11-10T20:00:00Z"}]}')
Check("a trashed note's time is accepted, with or without milliseconds", true)
Throws("a trashed note's time that is text is rejected", () => CheckNoteTrash('{"trash":[{"deletedAt":"never"}]}'), "isn't a time")
Throws("a trashed note's time that is a number is rejected", () => CheckNoteTrash('{"trash":[{"deletedAt":99999999999999}]}'), "isn't a time")
Throws("a trashed note's time with more after it is rejected", () => CheckNoteTrash('{"trash":[{"deletedAt":"2026-11-10T20:00:00Z<b>"}]}'), "isn't a time")
CheckNoteTrash('{"notes":[{"content":"the text \"deletedAt\": never is only text"}]}')
Check("the words in a note's own text are left alone", true)

; Backups (2.1.0)
Equal("backup time kept", ValidateBackupTime(" 1800 "), "1800")
Equal("backup time at midnight", ValidateBackupTime("0000"), "0000")
Equal("backup time at 23:59", ValidateBackupTime("2359"), "2359")
Throws("backup time 24:00 rejected", () => ValidateBackupTime("2400"), "time of day")
Throws("backup time 18:60 rejected", () => ValidateBackupTime("1860"), "time of day")
Throws("backup time with a colon rejected", () => ValidateBackupTime("18:00"), "time of day")
Throws("backup time empty rejected", () => ValidateBackupTime(""), "time of day")

Equal("backups folder kept", ValidateBackupsFolder("J:\Maestro-Backups", "C:\Maestro"), "J:\Maestro-Backups")
Equal("backups folder loses its last backslash", ValidateBackupsFolder(" J:\Backups\Maestro\ ", "C:\Maestro"), "J:\Backups\Maestro")
Equal("backups folder beside Maestro's is fine", ValidateBackupsFolder("C:\Maestro-Backups", "C:\Maestro"), "C:\Maestro-Backups")
Throws("backups folder empty rejected", () => ValidateBackupsFolder("", "C:\Maestro"), "Choose a folder")
Throws("backups folder a whole drive rejected", () => ValidateBackupsFolder("J:\", "C:\Maestro"), "J:\Maestro-Backups")
Throws("backups folder on a network rejected", () => ValidateBackupsFolder("\\server\share\backups", "C:\Maestro"), "full path")
Throws("backups folder without a drive rejected", () => ValidateBackupsFolder("backups", "C:\Maestro"), "full path")
Throws("backups folder with forward slashes rejected", () => ValidateBackupsFolder("J:/backups", "C:\Maestro"), "full path")
Throws("backups folder climbing out rejected", () => ValidateBackupsFolder("J:\a\..\b", "C:\Maestro"), "full path")
Throws("backups folder with a wildcard rejected", () => ValidateBackupsFolder("J:\back*", "C:\Maestro"), "full path")
Throws("backups folder with a quote rejected", () => ValidateBackupsFolder('J:\back"up', "C:\Maestro"), "full path")
Throws("backups folder with a stream rejected", () => ValidateBackupsFolder("J:\backups:x", "C:\Maestro"), "full path")
Throws("backups folder ending in a dot rejected", () => ValidateBackupsFolder("J:\backups.", "C:\Maestro"), "full path")
Throws("backups folder with a line break rejected", () => ValidateBackupsFolder("J:\back`nups", "C:\Maestro"), "full path")
Throws("backups folder too long rejected", () => ValidateBackupsFolder("J:\" Format("{:0200}", 0), "C:\Maestro"), "full path")
Throws("backups folder inside Maestro rejected", () => ValidateBackupsFolder("C:\Maestro\data\backups", "C:\Maestro"), "own folder")
Throws("backups folder that is Maestro's rejected", () => ValidateBackupsFolder("c:\maestro\", "C:\Maestro\"), "own folder")

Check("backup due when none was ever tried", BackupDue("20261110120000", "1800", "", ""))
Check("backup due with a junk last time", BackupDue("20261110120000", "1800", "yesterday", "ok"))
Check("backup not due before today's time, with yesterday's made", !BackupDue("20261110175959", "1800", "20261109180003", "ok"))
Check("backup due at today's time", BackupDue("20261110180000", "1800", "20261109180003", "ok"))
Check("backup not due again once today's is made", !BackupDue("20261110235959", "1800", "20261110180004", "ok"))
Check("backup due in the morning when the PC was off last evening", BackupDue("20261111080000", "1800", "20261109180003", "ok"))
Check("backup not due in the morning when last evening's was made", !BackupDue("20261111080000", "1800", "20261110180004", "ok"))
Check("a backup made by hand after the time counts", !BackupDue("20261110230000", "1800", "20261110220000", "ok"))
Check("a backup made by hand before the time doesn't", BackupDue("20261110180000", "1800", "20261110160957", "ok"))
Check("backup across a month's end", BackupDue("20261201010000", "1800", "20261129180000", "ok"))
Check("a failed backup isn't retried within the hour", !BackupDue("20261110185900", "1800", "20261110180004", "failed"))
Check("a failed backup is retried after an hour", BackupDue("20261110190004", "1800", "20261110180004", "failed"))
Check("a midnight backup is due just after midnight", BackupDue("20261111000001", "0000", "20261110000005", "ok"))

Check("backup waits through the first 5 minutes after a start", BackupWaitsForStart(0) && BackupWaitsForStart(60000) && BackupWaitsForStart(299999))
Check("backup no longer waits once 5 minutes have passed", !BackupWaitsForStart(300000) && !BackupWaitsForStart(86400000))
Equal("backup detail loses its line breaks", TidyBackupDetail("  one`r`ntwo`tthree  "), "one two three")
Equal("backup detail is capped", StrLen(TidyBackupDetail(Format("{:0300}", 0))), 200)

; Saved chords (2.3.0)
chord := ValidateChord("  G7(♯5,♭9) ", "guitar", "40 45 50 55 59 64", "3 x 3 4 4 4")
Equal("chord name trimmed, kept with its signs", chord["name"], "G7(♯5,♭9)")
Equal("chord shape kept", chord["shape"], "3 x 3 4 4 4")
Equal("chord numbers written plainly", ValidateChord("C", "guitar", "40 045 50 55 59 64", "x 03 2 0 1 0")["shape"], "x 3 2 0 1 0")
Equal("keyboard chord", ValidateChord("C", "keyboard", "", "48 52 55")["shape"], "48 52 55")
Throws("chord without a name or a label rejected", () => ValidateChord("  ", "guitar", "40 45 50 55 59 64", "x 3 2 0 1 0"), "name or a label")
Equal("chord with only a label kept", ValidateChord("", "guitar", "40 45 50 55 59 64", "x 3 2 0 1 0", " Hendrix chord ")["label"], "Hendrix chord")
Equal("chord with a name and a label", ValidateChord("E7♯9", "guitar", "40 45 50 55 59 64", "0 7 6 7 8 x", "Hendrix chord")["name"], "E7♯9")
Throws("chord name that isn't a symbol rejected", () => ValidateChord("Hendrix", "guitar", "40 45 50 55 59 64", "x 3 2 0 1 0"), "symbol")
Throws("chord name with a space rejected", () => ValidateChord("G7 alt", "guitar", "40 45 50 55 59 64", "x 3 2 0 1 0"), "symbol")
Throws("chord label too long rejected", () => ValidateChord("C", "guitar", "40 45 50 55 59 64", "x 3 2 0 1 0", Format("{:041}", 0)), "label")
Throws("chord label with a quote rejected", () => ValidateChord("C", "guitar", "40 45 50 55 59 64", "x 3 2 0 1 0", 'my "C"'), "label")
Throws("chord label with a line break rejected", () => ValidateChord("C", "guitar", "40 45 50 55 59 64", "x 3 2 0 1 0", "a`nb"), "label")
Equal("an old free name becomes the label", JoinArray(MigrateChordName("G7 alt", ""), "|"), "|G7 alt")
Equal("an old free name with a label already is dropped", JoinArray(MigrateChordName("G7 alt", "Mine"), "|"), "|Mine")
Equal("an old symbol name stays the name", JoinArray(MigrateChordName("Am7", ""), "|"), "Am7|")
Equal("an old long name is cut to a label's length", StrLen(MigrateChordName("My favorite voicing of the dominant ninth", "")[2]), 40)
Throws("chord name too long rejected", () => ValidateChord(Format("{:033}", 0), "guitar", "40 45 50 55 59 64", "x 3 2 0 1 0"), "name")
Throws("chord name with a quote rejected", () => ValidateChord('C"', "guitar", "40 45 50 55 59 64", "x 3 2 0 1 0"), "symbol")
Throws("chord name with a tab rejected", () => ValidateChord("C`tD", "guitar", "40 45 50 55 59 64", "x 3 2 0 1 0"), "symbol")
Throws("unknown instrument rejected", () => ValidateChord("C", "banjo", "40 45 50 55 59 64", "x 3 2 0 1 0"), "instrument")
Throws("three strings rejected", () => ValidateChord("C", "guitar", "40 45 50", "x 3 2"), "4 to 7")
Throws("eight strings rejected", () => ValidateChord("C", "guitar", "40 45 50 55 59 64 69 74", "x 3 2 0 1 0 0 0"), "4 to 7")
Throws("tuning out of range rejected", () => ValidateChord("C", "guitar", "40 45 50 55 59 120", "x 3 2 0 1 0"), "range")
Throws("a fret missing rejected", () => ValidateChord("C", "guitar", "40 45 50 55 59 64", "x 3 2 0 1"), "each string")
Throws("fret 25 rejected", () => ValidateChord("C", "guitar", "40 45 50 55 59 64", "x 25 2 0 1 0"), "24")
Throws("capital X rejected", () => ValidateChord("C", "guitar", "40 45 50 55 59 64", "X 3 2 0 1 0"), "each string")
Throws("a negative fret rejected", () => ValidateChord("C", "guitar", "40 45 50 55 59 64", "x -3 2 0 1 0"), "each string")
Throws("no string played rejected", () => ValidateChord("C", "guitar", "40 45 50 55 59 64", "x x x x x x"), "played")
Throws("keyboard with a tuning rejected", () => ValidateChord("C", "keyboard", "40 45 50 55", "48 52 55"), "tuning")
Throws("keyboard keys out of order rejected", () => ValidateChord("C", "keyboard", "", "55 52 48"), "rise")
Throws("keyboard key out of range rejected", () => ValidateChord("C", "keyboard", "", "12 52"), "rise")
Throws("eleven keys rejected", () => ValidateChord("C", "keyboard", "", "40 41 42 43 44 45 46 47 48 49 50"), "1 to 10")
Equal("chords payload parsed", ParseChordsPayload("C`tguitar`t40 45 50 55 59 64`tx 3 2 0 1 0`t`r`n`nC`tkeyboard`t`t48 52 55`tMiddle C`n").Length, 2)
Equal("chords payload keeps a label", ParseChordsPayload("`tkeyboard`t`t48 52 55`tMiddle C")[1]["label"], "Middle C")
Equal("empty chords payload clears the library", ParseChordsPayload("").Length, 0)
Throws("chords payload with a missing field rejected", () => ParseChordsPayload("C`tguitar`tx 3 2 0 1 0"), "malformed")
Throws("chords payload without its label field rejected", () => ParseChordsPayload("C`tkeyboard`t`t48 52 55"), "malformed")
Throws("too many chords rejected", () => ParseChordsPayload("C`tkeyboard`t`t48`t`nD`tkeyboard`t`t50`t`nE`tkeyboard`t`t52`t", 2), "At most 2")
Equal("chords as JSON", ChordsJson([ValidateChord("G7(♯5,♭9)", "guitar", "40 45 50 55 59 64", "3 x 3 4 4 4"), ValidateChord('C', "keyboard", "", "48 52 55", "Middle C")]),
    '[{"name":"G7(♯5,♭9)","label":"","instrument":"guitar","tuning":[40,45,50,55,59,64],"shape":[3,null,3,4,4,4]},{"name":"C","label":"Middle C","instrument":"keyboard","tuning":[],"shape":[48,52,55]}]')

; Chord charts (2.4.0)
chartGood := "Maestro chart 1`nAutumn Study`tC`tmajor`t4/4`nVerse`t2`tCmaj7`tAm7`tDm7 G7`t%`n`t1`tF♯m7♭5 B7(♯5,♭9)`tE7♯9"
Equal("chart kept, line breaks made plain", ValidateChartText(StrReplace(chartGood, "`n", "`r`n") "`r`n"), chartGood)
Equal("chart in 7/8 grouped", SubStr(ValidateChartText(StrReplace(chartGood, "4/4", "7/8:3+2+2")), 1, 40), SubStr(StrReplace(chartGood, "4/4", "7/8:3+2+2"), 1, 40))
Throws("chart without its first line rejected", () => ValidateChartText(SubStr(chartGood, 17)), "malformed")
Throws("chart from a later version rejected", () => ValidateChartText(StrReplace(chartGood, "chart 1", "chart 3")), "malformed")
Throws("chart without a title rejected", () => ValidateChartText(StrReplace(chartGood, "Autumn Study", "")), "title")
Throws("chart title with a quote rejected", () => ValidateChartText(StrReplace(chartGood, "Autumn Study", 'My "tune"')), "title")
Throws("chart title too long rejected", () => ValidateChartText(StrReplace(chartGood, "Autumn Study", Format("{:061}", 0))), "title")
Throws("chart key unknown rejected", () => ValidateChartText(StrReplace(chartGood, "`tC`t", "`tH`t")), "key")
Throws("chart scale with a path rejected", () => ValidateChartText(StrReplace(chartGood, "major", "..\x")), "scale")
Equal("chart in a scale named in camelCase kept", SubStr(ValidateChartText(StrReplace(chartGood, "major", "phrygianDominant")), 1, 50), SubStr(StrReplace(chartGood, "major", "phrygianDominant"), 1, 50))
Throws("chart scale starting with a capital rejected", () => ValidateChartText(StrReplace(chartGood, "major", "Major")), "scale")
Throws("chart time signature unknown rejected", () => ValidateChartText(StrReplace(chartGood, "4/4", "four")), "time")
Throws("chart section played 9 times rejected", () => ValidateChartText(StrReplace(chartGood, "Verse`t2", "Verse`t9")), "1 to 8")
Throws("chart section name too long rejected", () => ValidateChartText(StrReplace(chartGood, "Verse", Format("{:025}", 0))), "24")
Throws("chart bar of five chords rejected", () => ValidateChartText(StrReplace(chartGood, "Dm7 G7", "C D E F G")), "1 to 4")
Throws("chart chord that isn't a symbol rejected", () => ValidateChartText(StrReplace(chartGood, "Am7", "Hendrix")), "symbols")
Throws("chart empty chord rejected", () => ValidateChartText(StrReplace(chartGood, "Dm7 G7", "Dm7  G7")), "symbols")
Throws("chart section starting with % rejected", () => ValidateChartText(StrReplace(chartGood, "Cmaj7`tAm7", "%`tAm7")), "repeated")
Throws("chart % sharing a bar rejected", () => ValidateChartText(StrReplace(chartGood, "`t%", "`t% C")), "repeated")
Throws("chart section with no bars rejected", () => ValidateChartText(chartGood "`nCoda`t1"), "malformed")
manySections := "Maestro chart 1`nT`tC`tmajor`t4/4"
Loop 13
    manySections .= "`nA`t1`tC"
Throws("chart of 13 sections rejected", () => ValidateChartText(manySections), "12")
longSection := "Maestro chart 1`nT`tC`tmajor`t4/4`nA`t1"
Loop 65
    longSection .= "`tC"
Throws("chart section of 65 bars rejected", () => ValidateChartText(longSection), "64")
manyBars := "Maestro chart 1`nT`tC`tmajor`t4/4"
Loop 5 {
    manyBars .= "`nA`t1"
    Loop 52
        manyBars .= "`tC"
}
Throws("chart of 260 bars rejected", () => ValidateChartText(manyBars), "256")
; Voicings written into a chart (2.7.0), in format 2 only.
chartVoiced := StrReplace(StrReplace(chartGood, "chart 1", "chart 2"), "Cmaj7`t", "Cmaj7=48.55.59.64`t")
Equal("chart in format 2 with a voicing kept", ValidateChartText(chartVoiced), chartVoiced)
Equal("chart in format 2 without one kept", ValidateChartText(StrReplace(chartGood, "chart 1", "chart 2")), StrReplace(chartGood, "chart 1", "chart 2"))
Equal("chart voicing of a slash chord kept", SubStr(ValidateChartText(StrReplace(chartVoiced, "E7♯9", "C/E=40.48.55")), -12), "C/E=40.48.55")
Throws("chart voicing in format 1 rejected", () => ValidateChartText(StrReplace(chartVoiced, "chart 2", "chart 1")), "symbols")
Throws("chart voicing falling rejected", () => ValidateChartText(StrReplace(chartVoiced, "48.55.59.64", "48.59.55.64")), "voicing")
Throws("chart voicing with a note twice rejected", () => ValidateChartText(StrReplace(chartVoiced, "48.55.59.64", "48.55.55.64")), "voicing")
Throws("chart voicing below E0 rejected", () => ValidateChartText(StrReplace(chartVoiced, "48.55.59.64", "15.55")), "voicing")
Throws("chart voicing above C8 rejected", () => ValidateChartText(StrReplace(chartVoiced, "48.55.59.64", "48.109")), "voicing")
Throws("chart voicing with a leading zero rejected", () => ValidateChartText(StrReplace(chartVoiced, "48.55.59.64", "048.55")), "voicing")
Throws("chart voicing of 11 notes rejected", () => ValidateChartText(StrReplace(chartVoiced, "48.55.59.64", "40.41.42.43.44.45.46.47.48.49.50")), "voicing")
Throws("chart voicing empty rejected", () => ValidateChartText(StrReplace(chartVoiced, "48.55.59.64", "")), "voicing")
Throws("chart voicing with a space rejected", () => ValidateChartText(StrReplace(chartVoiced, "48.55.59.64", "48. 55")), "voicing")
Throws("chart voicing twice rejected", () => ValidateChartText(StrReplace(chartVoiced, "48.55.59.64", "48=55")), "voicing")
Throws("chart voicing without a chord rejected", () => ValidateChartText(StrReplace(chartVoiced, "Cmaj7=", "=")), "symbols")
Throws("chart % with a voicing rejected", () => ValidateChartText(StrReplace(chartVoiced, "`t%", "`t%=48")), "symbols")
; A chord symbol of 32 characters, 94 bytes, with ten notes: four a bar make 256 bars over 64 KB.
bigChord := "C" StrReplace(Format("{:31}", ""), " ", "♯") "=31.43.50.53.56.59.62.65.68.71"
bigChart := "Maestro chart 2`nT`tC`tmajor`t4/4"
Loop 4 {
    bigChart .= "`nA`t1"
    Loop 64
        bigChart .= "`t" bigChord " " bigChord " " bigChord " " bigChord
}
Throws("chart over 64 KB rejected", () => ValidateChartText(bigChart), "64 KB")
Equal("song id kept", ValidateChartId("k3x9q2m7ab"), "k3x9q2m7ab")
Throws("song id with a path rejected", () => ValidateChartId("..\..\x"), "id")
Throws("song id with capitals rejected", () => ValidateChartId("ABCDEFGH"), "id")
Throws("song id too short rejected", () => ValidateChartId("abc"), "id")

; Counterpoint (2.5.0): exercises as kept, and MusicXML exports.
speciesGood := "Maestro exercise 1`nFirst species, Fux's Dorian`nkind`tspecies`t1`tbelow`nkey`t0`tdorian`nvoice`t1`ttreble`twritten`tCounterpoint`t26w 29w r.w`nvoice`t2`tbass`tgiven`tCantus firmus`t22w 24w 23w"
speciesGood := StrReplace(speciesGood, "r.w", "rw")
Equal("exercise kept, line breaks made plain", ValidateExerciseText(StrReplace(speciesGood, "`n", "`r`n") "`r`n"), speciesGood)
fourGood := "Maestro exercise 1`nFigured bass in A minor`nkind`tfourpart`tfigured`t-`nkey`t0`tminor`nnumerals`ti iv V7 i viio7/V V65`nvoice`t1`ttreble`twritten`tSoprano`trh rh`nvoice`t1`ttreble`twritten`tAlto`trh rh`nvoice`t2`tbass`twritten`tTenor`trh rh`nvoice`t2`tbass`tgiven`tBass`t19h 21+1q~ 21+1q 33-1h."
Equal("four-part exercise kept", ValidateExerciseText(fourGood), fourGood)
; 2.11.0: a style other than the kind's first, on the line after the key.
speciesStyled := StrReplace(speciesGood, "`tdorian`n", "`tdorian`nstyle`trenaissance`n", true)
Equal("species exercise in the Renaissance style kept, its style too", ValidateExerciseText(speciesStyled), speciesStyled)
fourStyled := StrReplace(fourGood, "`tminor`n", "`tminor`nstyle`tbach`n", true)
Equal("four-part exercise in Bach's style kept", ValidateExerciseText(fourStyled), fourStyled)
; 2.16.0: each chord's length, on the line after the numerals, when they aren't a half note each.
fourTimed := StrReplace(fourGood, "viio7/V V65`n", "viio7/V V65`nrhythm`tw h q q h. q`n", true)
Equal("four-part exercise with its chords' lengths kept", ValidateExerciseText(fourTimed), fourTimed)
; 2.16.0: its phrases, after those: each phrase's last chord by number, and its cadence.
fourPhrased := StrReplace(fourTimed, "h. q`n", "h. q`nphrases`tparallel`t3:HC 6:PAC`n", true)
Equal("four-part exercise with its chords' lengths and phrases kept", ValidateExerciseText(fourPhrased), fourPhrased)
fourOnePhrase := StrReplace(fourGood, "viio7/V V65`n", "viio7/V V65`nphrases`tphrase`t6:DC`n", true)
Equal("one phrase, the chords a half note each, kept", ValidateExerciseText(fourOnePhrase), fourOnePhrase)
; 2.16.0: numerals moved by a flat or sharp, and secondaries of them.
fourShifted := StrReplace(fourGood, "i iv V7 i viio7/V V65", "i bVI V7/bVI #ivo7 viio7/V V65", true)
Equal("numerals with a flat or sharp kept", ValidateExerciseText(fourShifted), fourShifted)
Throws("a doubled flat before a numeral rejected", () => ValidateExerciseText(StrReplace(fourShifted, "bVI V7", "bbVI V7")), "Roman")
Throws("a sign after the numeral rejected", () => ValidateExerciseText(StrReplace(fourShifted, "bVI V7", "VIb V7")), "Roman")
; 2.16.0: the Neapolitan sixth (bII6) and the augmented sixths.
fourChromatic := StrReplace(fourGood, "i iv V7 i viio7/V V65", "i bII6 It6 V Fr6 Ger6", true)
Equal("the Neapolitan and augmented sixths kept", ValidateExerciseText(fourChromatic), fourChromatic)
Throws("an augmented sixth with another figure rejected", () => ValidateExerciseText(StrReplace(fourChromatic, "It6", "It65")), "Roman")
Throws("an augmented sixth in lower case rejected", () => ValidateExerciseText(StrReplace(fourChromatic, "Ger6", "ger6")), "Roman")
; 2.16.0: chromatic mediants, an altered dominant and the common-tone diminished seventh.
fourColor := StrReplace(fourGood, "i iv V7 i viio7/V V65", "I cto7 I III bvi V+7", true)
Equal("chromatic mediants, V+7 and ct°7 kept", ValidateExerciseText(fourColor), fourColor)
Throws("a common-tone seventh with a target rejected", () => ValidateExerciseText(StrReplace(fourColor, "cto7", "cto7/V")), "Roman")
Throws("a phrase past the last chord rejected", () => ValidateExerciseText(StrReplace(fourPhrased, "6:PAC", "7:PAC")), "phrases")
Throws("the last phrase short of the last chord rejected", () => ValidateExerciseText(StrReplace(fourPhrased, "6:PAC", "5:PAC")), "last phrase")
Throws("phrases out of order rejected", () => ValidateExerciseText(StrReplace(fourPhrased, "3:HC 6:PAC", "6:HC 3:PAC")), "phrases")
Throws("a period of one phrase rejected", () => ValidateExerciseText(StrReplace(fourPhrased, "3:HC 6:PAC", "6:PAC")), "phrases")
Throws("one phrase of two rejected", () => ValidateExerciseText(StrReplace(fourOnePhrase, "6:DC", "3:HC 6:DC")), "phrases")
Throws("a cadence Maestro doesn't know rejected", () => ValidateExerciseText(StrReplace(fourPhrased, "3:HC", "3:XC")), "phrases")
Throws("a form Maestro doesn't know rejected", () => ValidateExerciseText(StrReplace(fourPhrased, "parallel", "double")), "phrases")
Throws("phrases before the chords' lengths rejected", () => ValidateExerciseText(StrReplace(fourTimed, "`nrhythm", "`nphrases`tphrase`t6:PAC`nrhythm")), "voices")
Throws("phrases for species rejected", () => ValidateExerciseText(StrReplace(speciesGood, "`nvoice", "`nphrases`tphrase`t1:PAC`nvoice", , , 1)), "voices")
; 2.16.0: its goals, after those: kinds of non-chord tones, each once, with how many.
fourGoaled := StrReplace(fourPhrased, "6:PAC`n", "6:PAC`ngoals`tpassing:3 suspension:1`n", true)
Equal("four-part exercise with goals kept", ValidateExerciseText(fourGoaled), fourGoaled)
fourGoalOnly := StrReplace(fourGood, "viio7/V V65`n", "viio7/V V65`ngoals`tanticipation:1`n", true)
Equal("goals alone after the numerals kept", ValidateExerciseText(fourGoalOnly), fourGoalOnly)
fourGoalNew := StrReplace(fourGoaled, "passing:3 suspension:1", "accented:1 sus43:1 twoappoggiatura:1", true)
Equal("goals of 2.16.0's later kinds kept", ValidateExerciseText(fourGoalNew), fourGoalNew)
fourGoalGroup := StrReplace(fourGoaled, "passing:3 suspension:1", "neighborgroup:1 pedal:1 basspedal:1", true)
Equal("a neighbor group, a pedal point and a bass pedal as goals kept", ValidateExerciseText(fourGoalGroup), fourGoalGroup)
Throws("a suspension figure Maestro doesn't ask for rejected", () => ValidateExerciseText(StrReplace(fourGoaled, "suspension:1", "sus65:1")), "goals")
Throws("a goal Maestro doesn't know rejected", () => ValidateExerciseText(StrReplace(fourGoaled, "suspension:1", "cambiata:1")), "goals")
Throws("a goal of none rejected", () => ValidateExerciseText(StrReplace(fourGoaled, "passing:3", "passing:0")), "goals")
Throws("a goal of ten rejected", () => ValidateExerciseText(StrReplace(fourGoaled, "passing:3", "passing:10")), "goals")
Throws("a kind asked for twice rejected", () => ValidateExerciseText(StrReplace(fourGoaled, "suspension:1", "passing:1")), "goals")
Throws("four goals rejected", () => ValidateExerciseText(StrReplace(fourGoaled, "suspension:1", "suspension:1 neighbor:1 anticipation:1")), "goals")
Throws("an empty goals line rejected", () => ValidateExerciseText(StrReplace(fourGoaled, "passing:3 suspension:1", "")), "goals")
Throws("goals before the phrases rejected", () => ValidateExerciseText(StrReplace(fourPhrased, "`nphrases", "`ngoals`tpassing:1`nphrases")), "voices")
Throws("goals for species rejected", () => ValidateExerciseText(StrReplace(speciesGood, "`nvoice", "`ngoals`tpassing:1`nvoice", , , 1)), "voices")
; 2.16.0: a modulation, after the phrases: the pivot's number and the new key.
fourModulated := StrReplace(fourGoaled, "6:PAC`n", "6:PAC`nmodulation`t4`t0`tmajor`n", true)
Equal("four-part exercise with a modulation kept", ValidateExerciseText(fourModulated), fourModulated)
fourModulationOnly := StrReplace(fourGood, "viio7/V V65`n", "viio7/V V65`nmodulation`t2`t-1`tminor`n", true)
Equal("a modulation alone after the numerals kept", ValidateExerciseText(fourModulationOnly), fourModulationOnly)
Throws("a pivot on the first chord rejected", () => ValidateExerciseText(StrReplace(fourModulated, "modulation`t4", "modulation`t1")), "modulation")
Throws("a pivot on the last chord rejected", () => ValidateExerciseText(StrReplace(fourModulated, "modulation`t4", "modulation`t6")), "modulation")
Throws("a modulation past seven sharps rejected", () => ValidateExerciseText(StrReplace(fourModulated, "`t4`t0`tmajor", "`t4`t8`tmajor")), "modulation")
Throws("a modulation to a mode rejected", () => ValidateExerciseText(StrReplace(fourModulated, "`t4`t0`tmajor", "`t4`t0`tdorian")), "modulation")
Throws("a modulation without its key rejected", () => ValidateExerciseText(StrReplace(fourModulated, "`t4`t0`tmajor", "`t4`t0")), "modulation")
fourCommon := StrReplace(fourModulated, "`t4`t0`tmajor", "`t4`t0`tmajor`tcommon")
Equal("a modulation by a common tone kept", ValidateExerciseText(fourCommon), fourCommon)
fourDirect := StrReplace(fourModulated, "`t4`t0`tmajor", "`t4`t0`tmajor`tdirect")
Equal("a modulation at a phrase kept", ValidateExerciseText(fourDirect), fourDirect)
fourEnharmonic := StrReplace(fourModulated, "`t4`t0`tmajor", "`t4`t0`tmajor`tenharmonic")
Equal("a modulation through an enharmonic pivot kept", ValidateExerciseText(fourEnharmonic), fourEnharmonic)
Throws("a modulation reached another way rejected", () => ValidateExerciseText(StrReplace(fourModulated, "`t4`t0`tmajor", "`t4`t0`tmajor`tpivot")), "modulation")
Throws("a modulation with a field after its way rejected", () => ValidateExerciseText(StrReplace(fourModulated, "`t4`t0`tmajor", "`t4`t0`tmajor`tcommon`tx")), "modulation")
Throws("a modulation to the same key rejected", () => ValidateExerciseText(StrReplace(fourModulated, "`t4`t0`tmajor", "`t4`t0`tminor")), "another key")
Throws("a modulation after the goals rejected", () => ValidateExerciseText(StrReplace(fourModulated, "modulation`t4`t0`tmajor`ngoals`tpassing:3 suspension:1", "goals`tpassing:3 suspension:1`nmodulation`t4`t0`tmajor")), "voices")
Throws("a modulation for species rejected", () => ValidateExerciseText(StrReplace(speciesGood, "`nvoice", "`nmodulation`t2`t1`tmajor`nvoice", , , 1)), "voices")
fourFull := StrReplace(fourModulated, "`tminor`n", "`tminor`nstyle`tbach`nmeter`t3/4`n", true)
Equal("four-part exercise with a style, a meter, its chords' lengths, phrases, a modulation and goals kept, at the most lines", ValidateExerciseText(fourFull), fourFull)
Throws("a line more than the most rejected", () => ValidateExerciseText(fourFull "`nvoice`t2`tbass`twritten`tMore`trh"), "malformed")
; 2.17.0: a meter other than 4/4, for four parts, on the line before the numerals.
fourMeter := StrReplace(fourTimed, "`nnumerals", "`nmeter`t3/4`nnumerals", true)
Equal("four parts in 3/4 kept", ValidateExerciseText(fourMeter), fourMeter)
fourTwo := StrReplace(fourGood, "`nnumerals", "`nmeter`t2/4`nnumerals", true)
Equal("four parts in 2/4 kept", ValidateExerciseText(fourTwo), fourTwo)
fourStyledMeter := StrReplace(fourStyled, "`nnumerals", "`nmeter`t3/4`nnumerals", true)
Equal("a meter after the style kept", ValidateExerciseText(fourStyledMeter), fourStyledMeter)
Throws("4/4 written out rejected", () => ValidateExerciseText(StrReplace(fourMeter, "3/4", "4/4")), "meter")
Throws("a meter Maestro doesn't offer rejected", () => ValidateExerciseText(StrReplace(fourMeter, "3/4", "6/8")), "meter")
Throws("a meter with more after it rejected", () => ValidateExerciseText(StrReplace(fourMeter, "3/4", "3/4`t3/4")), "meter")
Throws("a meter after the numerals rejected", () => ValidateExerciseText(StrReplace(fourGood, "V65`n", "V65`nmeter`t3/4`n")), "voices")
Throws("a meter before the style rejected", () => ValidateExerciseText(StrReplace(fourStyled, "`nstyle", "`nmeter`t3/4`nstyle")), "numerals")
Throws("a meter for species rejected", () => ValidateExerciseText(StrReplace(speciesGood, "`nvoice", "`nmeter`t3/4`nvoice", , , 1)), "voices")
Throws("chords' lengths, one short, rejected", () => ValidateExerciseText(StrReplace(fourTimed, "h. q`n", "h.`n")), "rhythm")
Throws("an eighth-note chord rejected", () => ValidateExerciseText(StrReplace(fourTimed, "h. q`n", "h. e`n")), "rhythm")
Throws("chords' lengths before the numerals rejected", () => ValidateExerciseText(StrReplace(fourGood, "`nnumerals", "`nrhythm`th h h h h h`nnumerals")), "numerals")
Throws("chords' lengths for species rejected", () => ValidateExerciseText(StrReplace(speciesGood, "`nvoice", "`nrhythm`tw`nvoice", , , 1)), "voices")
Throws("species in Bach's style rejected", () => ValidateExerciseText(StrReplace(speciesStyled, "renaissance", "bach")), "style")
Throws("four parts in the Renaissance style rejected", () => ValidateExerciseText(StrReplace(fourStyled, "bach", "renaissance")), "style")
Throws("the first style written out rejected", () => ValidateExerciseText(StrReplace(speciesStyled, "renaissance", "fux")), "style")
Throws("a style with more after it rejected", () => ValidateExerciseText(StrReplace(speciesStyled, "renaissance", "renaissance`textra")), "style")
Throws("a style line too many rejected", () => ValidateExerciseText(StrReplace(fourStyled, "`nnumerals", "`nstyle`tbach`nnumerals")), "malformed")
cantusGood := "Maestro exercise 1`nA cantus in D dorian`nkind`tcantus`t-`t-`nkey`t0`tdorian`nvoice`t1`ttreble`twritten`tCantus firmus`t29w 31w 30w rw 29w"
Equal("cantus firmus exercise kept", ValidateExerciseText(cantusGood), cantusGood)
Throws("a cantus firmus with a style rejected", () => ValidateExerciseText(StrReplace(cantusGood, "`nvoice", "`nstyle`trenaissance`nvoice")), "style")
Throws("cantus firmus with a species rejected", () => ValidateExerciseText(StrReplace(cantusGood, "cantus`t-", "cantus`t1")), "kind")
Throws("cantus firmus with a place rejected", () => ValidateExerciseText(StrReplace(cantusGood, "-`t-", "-`tbelow")), "kind")
melodyGood := StrReplace(cantusGood, "kind`tcantus`t-`t-", "kind`tmelody`ttrumpet`t-")
Equal("melody exercise kept (2.6.0)", ValidateExerciseText(melodyGood), melodyGood)
melodyShort := StrReplace(melodyGood, "29w 31w", "29e. 29s 31s. 31t 31t. 31f rs 29q 31w")
Equal("melody with sixteenths, thirty-seconds and sixty-fourths kept", ValidateExerciseText(melodyShort), melodyShort)
Throws("melody with an instrument that isn't a word rejected", () => ValidateExerciseText(StrReplace(melodyGood, "trumpet", "Trumpet 1")), "kind")
Throws("melody with a place rejected", () => ValidateExerciseText(StrReplace(melodyGood, "trumpet`t-", "trumpet`tbelow")), "kind")
Throws("cantus firmus with a second voice rejected", () => ValidateExerciseText(cantusGood "`nvoice`t2`tbass`twritten`tMore`t22w"), "voices")
Throws("cantus firmus with numerals rejected", () => ValidateExerciseText(StrReplace(cantusGood, "`nvoice", "`nnumerals`tI V`nvoice")), "voices")
Throws("cantus firmus without its voice rejected", () => ValidateExerciseText(SubStr(cantusGood, 1, InStr(cantusGood, "`nvoice") - 1)), "malformed")
Throws("exercise from a later version rejected", () => ValidateExerciseText(StrReplace(speciesGood, "exercise 1", "exercise 2")), "malformed")

; Rhythm (2.6.0)
Equal("rhythm id kept", ValidateRhythmId("r1a2b3c4d5"), "r1a2b3c4d5")
Throws("rhythm id with a path rejected", () => ValidateRhythmId("..\\x12345678"), "malformed")
Throws("rhythm id too short rejected", () => ValidateRhythmId("abc"), "malformed")
Throws("rhythm id in capitals rejected", () => ValidateRhythmId("ABCDEFGH"), "malformed")
rhythmGood := "Maestro rhythm 1`nFunk sixteenths`nmeter`t4/4`nsteps`t4`tbars`t1`tswing`t50`nrow`thatClosed`ton`t2121212121212121`nrow`tsnare`toff`t0000100100001000`nrow`tkick`ton`t1000001000100000"
Equal("rhythm kept", ValidateRhythmText(rhythmGood), rhythmGood)
Equal("rhythm kept, line breaks made plain", ValidateRhythmText(StrReplace(rhythmGood, "`n", "`r`n") "`r`n"), rhythmGood)
oddGood := "Maestro rhythm 1`nSeven`nmeter`t7/8:2+3+2`nsteps`t2`tbars`t4`tswing`t66`nrow`tclave`ton`t" StrReplace(Format("{:056}", 0), "0", "1")
Equal("rhythm in 7/8 (2+3+2), four bars of sixteenths, kept", ValidateRhythmText(oddGood), oddGood)
Throws("rhythm from a later version rejected", () => ValidateRhythmText(StrReplace(rhythmGood, "rhythm 1", "rhythm 2")), "malformed")
Throws("rhythm in an unknown meter rejected", () => ValidateRhythmText(StrReplace(rhythmGood, "4/4", "11/8")), "time signature")
Throws("rhythm in 6/8 with 4 steps rejected", () => ValidateRhythmText(StrReplace(rhythmGood, "4/4", "6/8")), "eighths")
Throws("rhythm with five bars rejected", () => ValidateRhythmText(StrReplace(rhythmGood, "bars`t1", "bars`t5")), "steps")
Throws("rhythm with swing over 75 rejected", () => ValidateRhythmText(StrReplace(rhythmGood, "swing`t50", "swing`t80")), "swing")
Throws("rhythm with swing under 50 rejected", () => ValidateRhythmText(StrReplace(rhythmGood, "swing`t50", "swing`t40")), "swing")
Throws("rhythm with an unknown sound rejected", () => ValidateRhythmText(StrReplace(rhythmGood, "row`tkick", "row`tgong")), "row")
Throws("rhythm with a cell of 3 rejected", () => ValidateRhythmText(StrReplace(rhythmGood, "on`t1000", "on`t3000")), "row")
Throws("rhythm with a row too long rejected", () => ValidateRhythmText(StrReplace(rhythmGood, "on`t1000001000100000", "on`t" StrReplace(Format("{:065}", 0), "0", "1"))), "four bars")
Throws("rhythm with an empty row rejected", () => ValidateRhythmText(StrReplace(rhythmGood, "on`t1000001000100000", "on`t")), "row")
Throws("rhythm without rows rejected", () => ValidateRhythmText("Maestro rhythm 1`nEmpty`nmeter`t4/4`nsteps`t4`tbars`t1`tswing`t50"), "malformed")
Throws("rhythm with nine rows rejected", () => ValidateRhythmText(rhythmGood "`nrow`tkick`ton`t1`nrow`tkick`ton`t1`nrow`tkick`ton`t1`nrow`tkick`ton`t1`nrow`tkick`ton`t1`nrow`tkick`ton`t1"), "malformed")
Throws("rhythm with a quote in its title rejected", () => ValidateRhythmText(StrReplace(rhythmGood, "Funk sixteenths", 'Funk "16ths"')), "title")
Throws("rhythm with a title too long rejected", () => ValidateRhythmText(StrReplace(rhythmGood, "Funk sixteenths", Format("{:061}", 0))), "title")
Throws("rhythm with a row's state missing rejected", () => ValidateRhythmText(StrReplace(rhythmGood, "row`tkick`ton`t", "row`tkick`t")), "row")
Throws("rhythm with markup in a sound rejected", () => ValidateRhythmText(StrReplace(rhythmGood, "row`tkick", "row`t<img>")), "row")
Throws("exercise title with a quote rejected", () => ValidateExerciseText(StrReplace(speciesGood, "First species, Fux's Dorian", 'A "study"')), "title")
Throws("exercise title too long rejected", () => ValidateExerciseText(StrReplace(speciesGood, "First species, Fux's Dorian", Format("{:061}", 0))), "title")
Throws("sixth species rejected", () => ValidateExerciseText(StrReplace(speciesGood, "species`t1", "species`t6")), "kind")
Throws("cantus beside rejected", () => ValidateExerciseText(StrReplace(speciesGood, "below", "beside")), "kind")
Throws("four parts as a chorale rejected", () => ValidateExerciseText(StrReplace(fourGood, "figured", "chorale")), "kind")
Throws("eight sharps rejected", () => ValidateExerciseText(StrReplace(speciesGood, "key`t0", "key`t8")), "key")
Throws("a mode with a path rejected", () => ValidateExerciseText(StrReplace(speciesGood, "dorian", "..\x")), "key")
Throws("a numeral that isn't one rejected", () => ValidateExerciseText(StrReplace(fourGood, "V65", "X65")), "Roman")
Throws("a figure that isn't one rejected", () => ValidateExerciseText(StrReplace(fourGood, "V65", "V66")), "Roman")
Throws("one chord rejected", () => ValidateExerciseText(StrReplace(fourGood, "i iv V7 i viio7/V V65", "i")), "2 to 32")
Throws("a third voice in species rejected", () => ValidateExerciseText(speciesGood "`nvoice`t2`tbass`twritten`tMore`t22w"), "voices")
Throws("a missing voice in four parts rejected", () => ValidateExerciseText(SubStr(fourGood, 1, InStr(fourGood, "`nvoice`t2`tbass`tgiven") - 1)), "voices")
Throws("a voice on a third staff rejected", () => ValidateExerciseText(StrReplace(speciesGood, "voice`t2`tbass", "voice`t3`tbass")), "voice")
Equal("an alto clef kept (2.7.0)", ValidateExerciseText(StrReplace(speciesGood, "treble", "alto")), StrReplace(speciesGood, "treble", "alto"))
Equal("a tenor clef kept (2.7.0)", ValidateExerciseText(StrReplace(speciesGood, "bass", "tenor")), StrReplace(speciesGood, "bass", "tenor"))
Throws("a clef with an 8 under it rejected", () => ValidateExerciseText(StrReplace(speciesGood, "treble", "treble8")), "voice")
Throws("a clef that isn't one rejected", () => ValidateExerciseText(StrReplace(speciesGood, "treble", "mezzo")), "voice")
Throws("a voice's name with a quote rejected", () => ValidateExerciseText(StrReplace(speciesGood, "Counterpoint", 'A "voice"')), "name")
Throws("a note that isn't one rejected", () => ValidateExerciseText(StrReplace(speciesGood, "26w", "26x")), "note")
Throws("a length that isn't one rejected", () => ValidateExerciseText(StrReplace(speciesGood, "26w", "26z")), "note")
Throws("a triple sharp rejected", () => ValidateExerciseText(StrReplace(speciesGood, "26w", "26+3w")), "note")
Throws("a note with a script rejected", () => ValidateExerciseText(StrReplace(speciesGood, "26w", "<script>")), "note")
tooMany := "rq"
Loop 512
    tooMany .= " rq"
Throws("513 notes rejected", () => ValidateExerciseText(StrReplace(speciesGood, "26w 29w rw", tooMany)), "512")
Equal("exercise id kept", ValidateExerciseId("k3x9q2m7ab12"), "k3x9q2m7ab12")
Throws("exercise id with a path rejected", () => ValidateExerciseId("..\..\x"), "id")
Equal("export name from a title", ExportFileName("Second species, Fux's Dorian"), "Second species, Fux's Dorian")
Equal("export name without a path", ExportFileName("..\..\Windows\evil"), "Windows evil")
Equal("export name without forbidden characters", ExportFileName('A: "b" <c>|d?*'), "A b c d")
Equal("export name never a device", ExportFileName("NUL"), "Exercise NUL")
Equal("export name never a device, with an extension", ExportFileName("com1.txt"), "Exercise com1.txt")
Equal("export name when nothing is left", ExportFileName("..."), "Exercise")
Equal("export name at most 60 characters", StrLen(ExportFileName(Format("{:070}", 0))), 60)
xmlGood := MusicXmlHead() "`n  <part-list></part-list>`n</score-partwise>`n"
Equal("MusicXML kept", ValidateMusicXml(xmlGood), xmlGood)
Throws("MusicXML without its declaration rejected", () => ValidateMusicXml(SubStr(xmlGood, 10)), "MusicXML")
Throws("MusicXML with an entity rejected", () => ValidateMusicXml(StrReplace(xmlGood, "<part-list>", "<!ENTITY x SYSTEM 'file:///c:/'><part-list>")), "MusicXML")
Throws("MusicXML unfinished rejected", () => ValidateMusicXml(SubStr(xmlGood, 1, -20)), "MusicXML")
Throws("MusicXML with a control character rejected", () => ValidateMusicXml(StrReplace(xmlGood, "<part-list>", Chr(1) "<part-list>")), "MusicXML")
bigXml := MusicXmlHead()
Loop 600
    bigXml .= Format("{:01000}", 0)
Throws("MusicXML over 512 KB rejected", () => ValidateMusicXml(bigXml "</score-partwise>"), "large")

; Bringing an app's window forward (2.7.1).
focusWindow := (hwnd, here, desktop) => Map("hwnd", hwnd, "here", here, "desktop", desktop)
Equal("focus: a window on this desktop first", PickFocusWindow([focusWindow(1, false, 2), focusWindow(2, true, 0), focusWindow(3, true, 0)])["hwnd"], 2)
Equal("focus: else the first on a desktop known", PickFocusWindow([focusWindow(1, false, -1), focusWindow(2, false, 3)])["hwnd"], 2)
Equal("focus: one pinned or unknown doesn't stop the rest", PickFocusWindow([focusWindow(1, false, -1), focusWindow(2, false, -1)])["hwnd"], 1)
Equal("focus: no windows, nothing", PickFocusWindow([]), "")

; Only an app's main window is brought forward (2.10.0).
Equal("main window: a browser's window", IsMainAppWindow(0x16CF0000, 0x100, false, 3456, 1411), true)
Equal("main window: a tool window isn't", IsMainAppWindow(0x16CF0000, 0x180, false, 800, 600), false)
Equal("main window: a never-activated popup isn't", IsMainAppWindow(0x16CF0000, 0x08000000, false, 800, 600), false)
Equal("main window: an owned window isn't", IsMainAppWindow(0x16CF0000, 0, true, 800, 600), false)
Equal("main window: one without a caption isn't", IsMainAppWindow(0x96000000, 0, false, 800, 600), false)
Equal("main window: a tiny helper isn't", IsMainAppWindow(0x16CF0000, 0, false, 1, 1), false)

; The desktop a gesture goes to (2.10.0).
Equal("gesture: right from the first", AdjacentDesktop(0, 1, 3), 1)
Equal("gesture: left from the second", AdjacentDesktop(1, -1, 3), 0)
Equal("gesture: nothing left of the first", AdjacentDesktop(0, -1, 3), -1)
Equal("gesture: nothing right of the last", AdjacentDesktop(2, 1, 3), -1)
Equal("gesture: unknown desktop, nothing", AdjacentDesktop(-1, 1, 3), -1)
Equal("gesture: one desktop, nowhere to go", AdjacentDesktop(0, 1, 1), -1)
Equal("gesture: Ctrl and Win with the arrow", IsDesktopGesture(true, true), true)
Equal("gesture: Super + arrow on the keyboard isn't", IsDesktopGesture(false, false), false)
Equal("gesture: Ctrl alone isn't", IsDesktopGesture(true, false), false)

; The tray's volume, as the page asks for it (2.11.0).
Equal("volume: 0", VolumeLevel("0"), 0)
Equal("volume: 62", VolumeLevel("62"), 62)
Equal("volume: 100", VolumeLevel("100"), 100)
Equal("volume: leading zeros", VolumeLevel("007"), 7)
Equal("volume: past 100", VolumeLevel("101"), "")
Equal("volume: negative", VolumeLevel("-5"), "")
Equal("volume: a decimal", VolumeLevel("50.5"), "")
Equal("volume: a space", VolumeLevel(" 50"), "")
Equal("volume: empty", VolumeLevel(""), "")
Equal("volume: four digits", VolumeLevel("0100"), "")
Equal("volume: hex", VolumeLevel("0x10"), "")

; Routines (2.12.0).
StepText(step) => step["kind"] ":" step["arg"]
Equal("routine: name trimmed", ValidateRoutineName("  Evening  "), "Evening")
Throws("routine: empty name", () => ValidateRoutineName("  "), "1–48")
Throws("routine: long name", () => ValidateRoutineName(StrRepeat("r", 49)), "1–48")
Throws("routine: pipe in name", () => ValidateRoutineName("a|b"), "|")
Throws("routine: tab in name", () => ValidateRoutineName("a`tb"), "control")
Equal("step: arrangement by name", StepText(ValidateRoutineStep("workspace", "Music")), "workspace:Music")
Equal("step: the default arrangement, any spelling", StepText(ValidateRoutineStep("Workspace", "default")), "workspace:Default")
Throws("step: an arrangement name that can't be a file", () => ValidateRoutineStep("workspace", "..\x"), "letters")
Equal("step: desktop 2", StepText(ValidateRoutineStep("desktop", "02")), "desktop:2")
Throws("step: desktop 0", () => ValidateRoutineStep("desktop", "0"), "1 to 20")
Throws("step: desktop 21", () => ValidateRoutineStep("desktop", "21"), "1 to 20")
Throws("step: desktop by name", () => ValidateRoutineStep("desktop", "Work"), "number")
Equal("step: volume 30", StepText(ValidateRoutineStep("volume", "30")), "volume:30")
Throws("step: volume 101", () => ValidateRoutineStep("volume", "101"), "0 to 100")
Equal("step: one of the palette's apps", StepText(ValidateRoutineStep("launch", "Terminal")), "launch:terminal")
Throws("step: lock isn't a routine's to do", () => ValidateRoutineStep("launch", "lock"), "can't be opened")
Throws("step: nor reload", () => ValidateRoutineStep("launch", "reload"), "can't be opened")
Throws("step: nor a program path", () => ValidateRoutineStep("launch", "C:\Windows\notepad.exe"), "can't be opened")
Equal("step: a custom command by name", StepText(ValidateRoutineStep("command", " Mail ")), "command:Mail")
Throws("step: a command name with a pipe", () => ValidateRoutineStep("command", "a|b"), "custom command")
Equal("step: a game by id", StepText(ValidateRoutineStep("game", "st:620")), "game:st:620")
Throws("step: a game by path", () => ValidateRoutineStep("game", "C:\Games\x.iso"), "game id")
Equal("step: a page", StepText(ValidateRoutineStep("page", "Conservatory")), "page:conservatory")
Throws("step: not a page", () => ValidateRoutineStep("page", "secrets"), "page")
Equal("step: play or pause", StepText(ValidateRoutineStep("media", "PlayPause")), "media:playpause")
Throws("step: not a media key", () => ValidateRoutineStep("media", "volumeup"), "media")
Equal("step: wait 5", StepText(ValidateRoutineStep("wait", "5")), "wait:5")
Throws("step: wait 0", () => ValidateRoutineStep("wait", "0"), "1 to 600")
Throws("step: wait past ten minutes", () => ValidateRoutineStep("wait", "601"), "1 to 600")
Throws("step: wait a fraction", () => ValidateRoutineStep("wait", "1.5"), "1 to 600")
Throws("step: power isn't a step", () => ValidateRoutineStep("power", "shutdown"), "can't do")
Throws("step: nor an audio device", () => ValidateRoutineStep("device", "Speakers"), "can't do")
Throws("step: nor running a program", () => ValidateRoutineStep("run", "cmd.exe"), "can't do")
routineText := "routine`tEvening`r`nstep`tworkspace`tMusic`r`nstep`twait`t3`r`n`r`nroutine`tPlay`nstep`tgame`tst:620`n"
parsed := ParseRoutines(routineText)
Equal("routines: two read", parsed["routines"].Length, 2)
Equal("routines: steps in order", StepText(parsed["routines"][1]["steps"][2]), "wait:3")
Equal("routines: written back the same", FormatRoutines(parsed["routines"]), StrReplace(StrReplace(routineText, "`r`n", "`n"), "`n`n", "`n"))
Equal("routines: a routine with no steps yet", ParseRoutines("routine`tLater")["routines"][1]["steps"].Length, 0)
Equal("routines: nothing", ParseRoutines("")["routines"].Length, 0)
Throws("routines: two with one name, any case", () => ParseRoutines("routine`tPlay`nroutine`tplay"), "Two routines")
Throws("routines: a step before any routine", () => ParseRoutines("step`twait`t3"), "before any routine")
Throws("routines: a line that's neither", () => ParseRoutines("routine`tA`nrun`tcmd.exe"), "isn't a routine, a trigger or a step")
Throws("routines: a step with an extra field", () => ParseRoutines("routine`tA`nstep`twait`t3`tx"), "isn't a routine, a trigger or a step")
manySteps := "routine`tLong`n"
Loop 41
    manySteps .= "step`twait`t1`n"
Throws("routines: at most 40 steps", () => ParseRoutines(manySteps), "40 steps")
manyRoutines := ""
Loop 31
    manyRoutines .= "routine`tR" A_Index "`n"
Throws("routines: at most 30", () => ParseRoutines(manyRoutines), "30 routines")
lenient := ParseRoutines("routine`tGood`nstep`tpower`toff`nstep`twait`t2`nroutine`tgood`nstep`twait`t9`nroutine`tAlso`nstep`tvolume`t40", true)
Equal("routines, loading: the good ones load", lenient["routines"].Length, 2)
Equal("routines, loading: a bad step is left out", StepText(lenient["routines"][1]["steps"][1]) "|" lenient["routines"][1]["steps"].Length, "wait:2|1")
Equal("routines, loading: a dropped routine's steps go with it", lenient["routines"][2]["name"] "|" lenient["routines"][2]["steps"].Length, "Also|1")
Equal("routines, loading: each problem listed", lenient["problems"].Length, 2)
Equal("routines: found by name, any case", FindRoutine(parsed["routines"], " evening ")["name"], "Evening")
Equal("routines: not found", FindRoutine(parsed["routines"], "Morning"), "")
; Routines a game starts (2.13.0).
Equal("trigger: by hand", ValidateRoutineTrigger(" "), "")
Equal("trigger: any game", ValidateRoutineTrigger("Any"), "any")
Equal("trigger: a source", ValidateRoutineTrigger(" RetroArch "), "retroarch")
Equal("trigger: a Steam game", ValidateRoutineTrigger("st:620"), "st:620")
Throws("trigger: not another kind of game", () => ValidateRoutineTrigger("ra:123"), "Steam game starts")
Throws("trigger: not a program", () => ValidateRoutineTrigger("notepad.exe"), "by hand")
Throws("trigger: not a path", () => ValidateRoutineTrigger("C:\Games\x.exe"), "by hand")
triggered := ParseRoutines("routine`tGaming`nwhen`tany`nstep`tvolume`t40`nroutine`tPortal`nwhen`tst:620`nroutine`tLater`n")
Equal("triggers: read", triggered["routines"][1]["when"] "|" triggered["routines"][2]["when"] "|" triggered["routines"][3]["when"], "any|st:620|")
Equal("triggers: written back the same", FormatRoutines(triggered["routines"]), "routine`tGaming`nwhen`tany`nstep`tvolume`t40`nroutine`tPortal`nwhen`tst:620`nroutine`tLater`n")
Equal("triggers: an empty one is by hand", ParseRoutines("routine`tA`nwhen`t")["routines"][1]["when"], "")
Throws("triggers: two on one routine", () => ParseRoutines("routine`tA`nwhen`tany`nwhen`tsteam"), "two triggers")
Throws("triggers: one trigger, two routines", () => ParseRoutines("routine`tA`nwhen`tsteam`nroutine`tB`nwhen`tSteam"), "same time")
Throws("triggers: before any routine", () => ParseRoutines("when`tany"), "before any routine")
Throws("triggers: a triggered routine can't start a game", () => ParseRoutines("routine`tA`nwhen`tany`nstep`tgame`tst:620"), "can't start a game")
Throws("triggers: nor be triggered once it starts one", () => ParseRoutines("routine`tA`nstep`tgame`tst:620`nwhen`tany"), "starts a game")
Throws("triggers: a bad one", () => ParseRoutines("routine`tA`nwhen`tboot"), "by hand")
lenientTriggers := ParseRoutines("routine`tA`nwhen`tsteam`nroutine`tB`nwhen`tsteam`nstep`twait`t2`nroutine`tC`nwhen`tany`nstep`tgame`tst:620`nstep`twait`t1", true)
Equal("triggers, loading: a taken trigger is left out", lenientTriggers["routines"][2]["when"] "|" lenientTriggers["routines"][2]["steps"].Length, "|1")
Equal("triggers, loading: a game step under a trigger is left out", lenientTriggers["routines"][3]["when"] "|" lenientTriggers["routines"][3]["steps"].Length, "any|1")
Equal("triggers, loading: each problem listed", lenientTriggers["problems"].Length, 2)
starts := ParseRoutines("routine`tAny`nwhen`tany`nroutine`tSteam`nwhen`tsteam`nroutine`tPortal`nwhen`tst:620`nroutine`tHand`n")["routines"]
StartName(started) => (startPick := GameStartRoutine(starts, started)) = "" ? "" : startPick["name"]
Equal("game start: the game itself first", StartName([Map("source", "steam", "id", "st:620")]), "Portal")
Equal("game start: then its source", StartName([Map("source", "steam", "id", "st:400")]), "Steam")
Equal("game start: then any game", StartName([Map("source", "dolphin", "id", "")]), "Any")
Equal("game start: the most particular of two at once", StartName([Map("source", "pcsx2", "id", ""), Map("source", "steam", "id", "st:620")]), "Portal")
Equal("game start: nothing started", StartName([]), "")
Equal("source: named", PlaySourceName("pcsx2") "|" PlaySourceName("retroarch"), "PCSX2|RetroArch")
Equal("source: unknown", PlaySourceName("x"), "a game")
Equal("game start: no triggers, no routine", GameStartRoutine(ParseRoutines("routine`tHand`n")["routines"], [Map("source", "pso", "id", "")]), "")
SessionsText(list) {
    listed := ""
    for session in list
        listed .= session["source"] ":" session["id"] ";"
    return listed
}
Equal("sessions: a new one", SessionsText(StartedPlaySessions(Map(), Map("pso", Map("owner", 40)))), "pso:;")
Equal("sessions: the same one", SessionsText(StartedPlaySessions(Map("pso", Map("owner", 40)), Map("pso", Map("owner", 40)))), "")
Equal("sessions: a new process", SessionsText(StartedPlaySessions(Map("dolphin", Map("owner", 40)), Map("dolphin", Map("owner", 41)))), "dolphin:;")
Equal("sessions: another Steam game", SessionsText(StartedPlaySessions(Map("steam", Map("owner", "620")), Map("steam", Map("owner", "400", "id", "st:400")))), "steam:st:400;")
Equal("sessions: one closing isn't a start", SessionsText(StartedPlaySessions(Map("steam", Map("owner", "620")), Map())), "")
; The per-app mixer (2.12.0).
Equal("app: a program", AppVolumeId(" Vivaldi.exe "), "vivaldi.exe")
Equal("app: Windows' sounds", AppVolumeId("System"), "system")
Equal("app: Maestro", AppVolumeId("maestro"), "maestro")
Equal("app: not a path", AppVolumeId("C:\x\vivaldi.exe"), "")
Equal("app: not another kind", AppVolumeId("vivaldi.dll"), "")
Equal("app: not a climb", AppVolumeId("..\x.exe"), "")
Equal("app: nothing", AppVolumeId(""), "")
Equal("app volume: read", ParseAppVolume("Steam.exe|30")["app"] "/" ParseAppVolume("Steam.exe|30")["level"], "steam.exe/30")
Equal("app volume: past 100", ParseAppVolume("steam.exe|101"), "")
Equal("app volume: no level", ParseAppVolume("steam.exe"), "")
Equal("app volume: an extra part", ParseAppVolume("steam.exe|30|1"), "")
Equal("app volume: a bad app", ParseAppVolume("cmd /c x|30"), "")
Equal("app label: Windows' sounds", AppVolumeLabel("system", "@%SystemRoot%\System32\AudioSrv.Dll,-202"), "System sounds")
Equal("app label: a resource name isn't shown", AppVolumeLabel("steam.exe", "@x.dll,-1"), "Steam")
Equal("app label: WebView2", AppVolumeLabel("msedgewebview2.exe"), "Edge WebView2")
Equal("app label: other scripts", AppVolumeLabel("autohotkey64.exe"), "AutoHotkey")
Equal("app label: a capital, nothing else changed", AppVolumeLabel("soundSwitch.exe"), "SoundSwitch")
Equal("app label: a plain name is", AppVolumeLabel("spotify.exe", "Spotify"), "Spotify")
Equal("step: an app's volume", StepText(ValidateRoutineStep("appvolume", "Vivaldi.exe|40")), "appvolume:vivaldi.exe|40")
Throws("step: an app's volume needs a level", () => ValidateRoutineStep("appvolume", "vivaldi.exe"), "level")
Equal("routines: a wait waits its time", RoutineStepDelay(Map("kind", "wait", "arg", "3")), 3000)
Equal("routines: other steps, a moment", RoutineStepDelay(Map("kind", "desktop", "arg", "2")), 250)

; Base64 (2.14.2): the standard's own examples (RFC 4648), the calendar's UTF-8
; sign-in, the alphabet's last two characters, and one line however long.
for pair in [["", ""], ["f", "Zg=="], ["fo", "Zm8="], ["foo", "Zm9v"], ["foob", "Zm9vYg=="], ["fooba", "Zm9vYmE="], ["foobar", "Zm9vYmFy"]]
    Equal("base64: [" pair[1] "]", Base64Text(pair[1]), pair[2])
Equal("base64: UTF-8, as the calendar signs in", Base64Text("user:p" Chr(0xE4) "ssw" Chr(0xF6) "rd"), "dXNlcjpww6Rzc3fDtnJk")
b64Bytes := Buffer(3)
NumPut("UChar", 0x00, "UChar", 0xFF, "UChar", 0xFE, b64Bytes)
Equal("base64: bytes, with + and /", BytesToBase64(b64Bytes, 3), "AP/+")
Equal("base64: only the bytes asked for", BytesToBase64(b64Bytes, 1), "AA==")
Equal("base64: no bytes", BytesToBase64(b64Bytes, 0), "")
b64Long := Base64Text(StrReplace(Format("{:200}", ""), " ", "a"))
Check("base64: a long one stays on one line", StrLen(b64Long) = 268 && !InStr(b64Long, "`n") && !InStr(b64Long, "`r"))

; A window's visible frame in its work area (2.14.2: arrangements and launch
; rules share it): the left half of a second monitor, then a maximized window
; whose borders hang past the edges, then a work area with no width.
framePlace := VisibleFrameFractions(Map("monitor", 2, "x", 2553, "y", 0, "width", 1294, "height", 1407,
    "leftInset", 7, "topInset", 0, "rightInset", 7, "bottomInset", 7,
    "workLeft", 2560, "workTop", 0, "workRight", 5120, "workBottom", 1400))
Equal("visible frame: its monitor", framePlace["monitor"], 2)
Equal("visible frame: from the work area's left", framePlace["x"], 0)
Equal("visible frame: and top", framePlace["y"], 0)
Equal("visible frame: without the borders, half as wide", framePlace["width"], 0.5)
Equal("visible frame: and as tall", framePlace["height"], 1)
Equal("visible frame: half doesn't fill", framePlace["fills"], false)
framePlace := VisibleFrameFractions(Map("monitor", 1, "x", -8, "y", -8, "width", 2576, "height", 1416,
    "leftInset", 8, "topInset", 8, "rightInset", 8, "bottomInset", 8,
    "workLeft", 0, "workTop", 0, "workRight", 2560, "workBottom", 1400))
Equal("visible frame: maximized fills", framePlace["fills"], true)
framePlace := VisibleFrameFractions(Map("monitor", 1, "x", 10, "y", 0, "width", 0, "height", 0,
    "leftInset", 0, "topInset", 0, "rightInset", 0, "bottomInset", 0,
    "workLeft", 0, "workTop", 0, "workRight", 0, "workBottom", 0))
Equal("visible frame: no work area doesn't divide by zero", framePlace["x"], 10)

; Saved items (2.14.2): songs, exercises and rhythms share SavedItems.ahk. Here
; it keeps songs in a folder of its own.
savedDir := A_Temp "\maestro-core-tests-saved"
try DirDelete(savedDir, true)
savedKind := Map("dir", savedDir, "ext", "chart", "maxBytes", 65536, "a", "A chart", "shown", "songs",
    "scope", "charts", "id", ValidateChartId, "text", ValidateChartText)
savedOther := StrReplace(chartGood, "Autumn Study", "Winter Study")
SendSavedItems(savedKind)
Equal("saved: none yet, and no folder", LastSent(), '{"type":"charts","items":[]}')
SaveSavedItem(savedKind, "abcdefgh`n" chartGood)
Equal("saved: one saved", LastSent(), '{"type":"chartSaved","id":"abcdefgh"}')
Equal("saved: as sent", FileRead(savedDir "\abcdefgh.chart", "UTF-8"), chartGood)
SaveSavedItem(savedKind, "abcdefgh`r`n" savedOther)
Equal("saved: saved again over itself, a CRLF after the id", FileRead(savedDir "\abcdefgh.chart", "UTF-8") "|" CountSavedItems(savedKind), savedOther "|1")
FileAppend("stale", savedDir "\ijklmnop.chart.tmp", "UTF-8-RAW")
SaveSavedItem(savedKind, "ijklmnop`n" chartGood)
Equal("saved: a leftover temporary file doesn't stay", FileExist(savedDir "\ijklmnop.chart.tmp") "|" FileRead(savedDir "\ijklmnop.chart", "UTF-8"), "|" chartGood)
SaveSavedItem(savedKind, "abcdefgh")
Equal("saved: without its line refused", LastSent(), '{"type":"error","scope":"charts","message":"A chart is malformed."}')
Equal("saved: and logged", LastLogged(), "Chart save failed: A chart is malformed.")
SaveSavedItem(savedKind, "..\..\x`n" chartGood)
Check("saved: an id that climbs refused", InStr(LastSent(), '"scope":"charts"') && !FileExist(A_Temp "\x.chart"))
FileAppend(StrReplace(Format("{:70000}", ""), " ", "x"), savedDir "\toolarge1.chart", "UTF-8-RAW")
FileAppend("garbage", savedDir "\invalid01.chart", "UTF-8-RAW")
SendSavedItems(savedKind)
Equal("saved: listed, files too large or not valid left out, each with its file's last change (2.16.0)", LastSent(),
    '{"type":"charts","items":[{"id":"abcdefgh","text":' JsonQuote(savedOther) ',"modified":"' FileGetTime(savedDir "\abcdefgh.chart") '"},{"id":"ijklmnop","text":' JsonQuote(chartGood) ',"modified":"' FileGetTime(savedDir "\ijklmnop.chart") '"}]}')
Check("saved: the last change as local time to the second", RegExMatch(LastSent(), '"modified":"20\d{12}"'))
Equal("saved: and each logged", Logged[Logged.Length - 1] " / " LastLogged(), "Skipped chart invalid01.chart: A chart is malformed. / Skipped chart toolarge1.chart: It's too large.")
Equal("saved: the limit counts every file", CountSavedItems(savedKind), 4)
loop 96
    SaveSavedItem(savedKind, Format("fill{:04}", A_Index) "`n" chartGood)
Equal("saved: up to 100", CountSavedItems(savedKind), 100)
SaveSavedItem(savedKind, "fill0097`n" chartGood)
Equal("saved: the 101st refused", LastSent(), '{"type":"error","scope":"charts","message":"Maestro keeps up to 100 songs. Delete one to save another."}')
SaveSavedItem(savedKind, "abcdefgh`n" chartGood)
Equal("saved: one already there still saves at the limit", LastSent(), '{"type":"chartSaved","id":"abcdefgh"}')
DeleteSavedItem(savedKind, "abcdefgh")
Equal("saved: deleted", LastSent() "|" FileExist(savedDir "\abcdefgh.chart") "|" CountSavedItems(savedKind), '{"type":"chartDeleted","id":"abcdefgh"}||99')
DeleteSavedItem(savedKind, "abcdefgh")
Equal("saved: deleting one that's gone says it's gone", LastSent(), '{"type":"chartDeleted","id":"abcdefgh"}')
DeleteSavedItem(savedKind, "..\fill0001")
Equal("saved: a delete that climbs refused, nothing deleted", InStr(LastSent(), '"type":"error"') "|" CountSavedItems(savedKind), "2|99")
SaveSavedItem(savedKind, "fill0097`n" chartGood)
Equal("saved: room again after a delete", LastSent(), '{"type":"chartSaved","id":"fill0097"}')
try DirDelete(savedDir, true)

; What HttpGetAsync takes for the almanac's feeds and the weather (2.14.2).
Equal("feed: an object kept", AlmanacFeedChecked(' {"tfa":{}} ' "`n"), "")
Throws("feed: an array refused", () => AlmanacFeedChecked("[1,2]"), "not a JSON object")
Throws("feed: a page refused", () => AlmanacFeedChecked("<html>busy</html>"), "not a JSON object")
Throws("feed: over 1.5 million characters refused", () => AlmanacFeedChecked("{" StrReplace(Format("{:1500000}", ""), " ", "a") "}"), "too large")
Equal("feed: 1.5 million characters kept", AlmanacFeedChecked("{" StrReplace(Format("{:1499998}", ""), " ", "a") "}"), "")
Equal("forecast: kept", WeatherChecked('{"current":{"temperature_2m":41.2}}'), "")
Throws("forecast: without its current conditions refused", () => WeatherChecked('{"hourly":{}}'), "not a forecast")
Throws("forecast: a page refused", () => WeatherChecked('<html>"current"</html>'), "not a forecast")

; Super chords (2.14.3): one fires only while Windows has Super down too, and
; within 30 s of the press Maestro saw begin.
Equal("super chord: a press held a moment", SuperChordRefusal(100000, 100250, true), "")
Equal("super chord: a press not noted yet, as Windows has it down", SuperChordRefusal(0, 100250, true), "")
Equal("super chord: refused while Windows has Super up", SuperChordRefusal(100000, 100250, false), "Windows has Super up")
Equal("super chord: refused while Windows has it up, with no press noted", SuperChordRefusal(0, 100250, false), "Windows has Super up")
Equal("super chord: held 30 s, still a chord", SuperChordRefusal(100000, 130000, true), "")
Equal("super chord: refused past 30 s", SuperChordRefusal(100000, 130001, true), "Super has been down for over 30 s")

; An INI file built in memory (2.14.5), as saving an arrangement writes it now:
; laid out as IniWrite lays out the same writes, byte for byte.
ini := IniTextNew()
IniTextSet(ini, "Workspace", "WindowCount", 2)
IniTextSet(ini, "Workspace", "Name", "Default")
IniTextSet(ini, "Monitors", 1, "1.7778")
IniTextSet(ini, "workspace", "Desktops", 2)
IniTextSet(ini, "WORKSPACE", "name", "Again")
Equal("ini text: sections in order, a later key at its section's end, a key written again in its place", IniText(ini), "[Workspace]`r`nWindowCount=2`r`nName=Again`r`nDesktops=2`r`n[Monitors]`r`n1=1.7778`r`n")
iniDir := A_Temp "\maestro-core-tests-ini"
try DirDelete(iniDir, true)
DirCreate(iniDir)
iniWrites := [
    ["Workspace", "WindowCount", 2], ["Workspace", "Name", "Default"], ["Workspace", "Saved", "2026-11-30T15:00:00"],
    ["Monitors", 1, "1.7778"], ["Monitors", 2, "0.5625"],
    ["Workspace", "Desktops", 2], ["Desktops", 0, "Desktop 1"], ["Desktops", 1, "Games ☕"],
    ["Window1", "folder", ""], ["Window1", "maximized", true], ["Window1", "path", "C:\Program Files\App\app.exe"],
    ["Window1", "title", "  padded  "], ["Window1", "x", 0.125], ["Window1", "y", -0.5],
    ["Window2", "title", 'a=b; [c] "quoted" Café — ünï ☕'], ["Window2", "path", "D:\"], ["Window2", "monitor", 1],
    ["window2", "MONITOR", 2]
]
ini := IniTextNew()
for write in iniWrites {
    IniWrite(write[3], iniDir "\each.ini", write[1], write[2])
    IniTextSet(ini, write[1], write[2], write[3])
}
FileAppend(IniText(ini), iniDir "\once.ini", "UTF-16")
Equal("ini text: reads as IniWrite wrote it", FileRead(iniDir "\once.ini"), FileRead(iniDir "\each.ini"))
Check("ini text: the same bytes, the byte-order mark included", SameBytes(FileRead(iniDir "\each.ini", "RAW"), FileRead(iniDir "\once.ini", "RAW")))
iniSame := true
for write in iniWrites
    iniSame := iniSame && IniRead(iniDir "\once.ini", write[1], write[2], "<none>") == IniRead(iniDir "\each.ini", write[1], write[2], "<none>")
Check("ini text: every key reads back as IniWrite's", iniSame)
try DirDelete(iniDir, true)

; Super + arrows (2.14.5): each arrow acts at once; Left or Right, then Up or
; Down within 150 ms, is a quarter; Up or Down first, then a side, is refused.
ArrowPlanText(last, direction) {
    plan := WindowArrowPlan(last, direction)
    return plan.kind " " plan.target
}
Equal("arrows: Left alone is the left half", ArrowPlanText("", "left"), "move left")
Equal("arrows: Up alone maximizes", ArrowPlanText("", "up"), "move up")
Equal("arrows: Down alone restores or minimizes", ArrowPlanText("", "down"), "move down")
Equal("arrows: Left, then Up, is the top-left quarter", ArrowPlanText("left", "up"), "quarter top-left")
Equal("arrows: Left, then Down, is the bottom-left quarter", ArrowPlanText("left", "down"), "quarter bottom-left")
Equal("arrows: Right, then Up, is the top-right quarter", ArrowPlanText("right", "up"), "quarter top-right")
Equal("arrows: Right, then Down, is the bottom-right quarter", ArrowPlanText("right", "down"), "quarter bottom-right")
Equal("arrows: Up, then Left, is refused with the way to do it", ArrowPlanText("up", "left"), "refuse Quarters start with Left or Right: Super + Left, then Up.")
Equal("arrows: Down, then Right, is refused with the way to do it", ArrowPlanText("down", "right"), "refuse Quarters start with Left or Right: Super + Right, then Down.")
Equal("arrows: Left, then Right, is the right half", ArrowPlanText("left", "right"), "move right")
Equal("arrows: Left, then Left, is the left half again", ArrowPlanText("left", "left"), "move left")
Equal("arrows: Up, then Down, restores", ArrowPlanText("up", "down"), "move down")
Equal("arrows: Down, then Up, maximizes", ArrowPlanText("down", "up"), "move up")

; Bringing back minimized windows (2.14.5): every minimize noted as a group,
; newest last; Super + Shift + Up brings back the newest group with a window
; still minimized on this desktop.
GroupsText(list) {
    text := ""
    for windows in list {
        part := ""
        for hwnd in windows
            part .= (part = "" ? "" : ",") hwnd
        text .= "[" part "]"
    }
    return text
}
groups := []
MinimizedNote(groups, [11])
MinimizedNote(groups, [22, 23])
MinimizedNote(groups, [33])
Equal("bring back: each minimize noted, newest last", GroupsText(groups), "[11][22,23][33]")
MinimizedNote(groups, [11])
Equal("bring back: a window minimized again moves to the newest", GroupsText(groups), "[22,23][33][11]")
MinimizedNote(groups, [23, 44])
Equal("bring back: a window joins a new group and leaves its old one", GroupsText(groups), "[22][33][11][23,44]")
MinimizedNote(groups, [])
Equal("bring back: an empty group isn't noted", GroupsText(groups), "[22][33][11][23,44]")
capped := []
loop 25
    MinimizedNote(capped, [A_Index], 20)
Equal("bring back: at most 20 groups, the oldest dropped", GroupsText(capped), "[6][7][8][9][10][11][12][13][14][15][16][17][18][19][20][21][22][23][24][25]")

states := Map(11, "here", 22, "here", 33, "gone", 23, "elsewhere", 44, "here")
StateOf(hwnd) => states.Has(hwnd) ? states[hwnd] : "gone"
picked := MinimizedPick(groups, StateOf)
Equal("bring back: the newest group's windows here", GroupsText([picked]), "[44]")
Equal("bring back: one on another desktop stays for later", GroupsText(groups), "[22][33][11][23]")
picked := MinimizedPick(groups, StateOf)
Equal("bring back: a group with none here is passed over, and kept", GroupsText([picked]), "[11]")
Equal("bring back: what's brought back is forgotten", GroupsText(groups), "[22][33][23]")
picked := MinimizedPick(groups, StateOf)
Equal("bring back: a group whose windows are gone is dropped", GroupsText([picked]), "[22]")
Equal("bring back: only the one elsewhere is left", GroupsText(groups), "[23]")
picked := MinimizedPick(groups, StateOf)
Equal("bring back: nothing here, nothing brought back", picked.Length, 0)
Equal("bring back: and the one elsewhere still waits", GroupsText(groups), "[23]")
states[23] := "here"
picked := MinimizedPick(groups, StateOf)
Equal("bring back: there once you're on its desktop", GroupsText([picked]), "[23]")
Equal("bring back: then nothing is left", GroupsText(groups), "")
group := []
MinimizedNote(group, [5, 6, 7])
states := Map(5, "here", 6, "here", 7, "here")
Equal("bring back: a group comes back whole, in its order (the first was in front)", GroupsText([MinimizedPick(group, StateOf)]), "[5,6,7]")

; ---- Printer settings (2.15.0)
fp := "8FDB209028392AD9A89D1D0637B1346BABC1D5F5A30DB55989A477DB6D713FA5"
Equal("printer: good settings have no problem", PrinterSettingsProblem("192.168.68.66", "22E8AJ631404508", "ab12CD34", fp), "")
Equal("printer: 10/8 and 172.16/12 are home too", PrinterSettingsProblem("10.0.0.5", "22E8AJ631404508", "ab12CD34", fp) PrinterSettingsProblem("172.31.255.1", "22E8AJ631404508", "ab12CD34", fp), "")
Equal("printer: a fingerprint may have colons and lower case", PrinterSettingsProblem("192.168.1.2", "22E8AJ631404508", "ab12CD34", "8f:db:" SubStr(fp, 5)), "")
for host in ["8.8.8.8", "172.32.0.1", "127.0.0.1", "169.254.1.1", "100.64.0.1", "192.168.068.66", "192.168.1.256", "printer.local", "", "192.168.1"]
    Check("printer: refuses Host " (host = "" ? "(empty)" : host), InStr(PrinterSettingsProblem(host, "22E8AJ631404508", "ab12CD34", fp), "Host under [Printer]"))
Check("printer: refuses a lower-case serial", InStr(PrinterSettingsProblem("192.168.1.2", "22e8aj631404508", "ab12CD34", fp), "Serial"))
Check("printer: refuses an access code with a space", InStr(PrinterSettingsProblem("192.168.1.2", "22E8AJ631404508", "ab12 CD34", fp), "AccessCode"))
Check("printer: refuses a short fingerprint", InStr(PrinterSettingsProblem("192.168.1.2", "22E8AJ631404508", "ab12CD34", "8FDB"), "Fingerprint"))
Check("printer: no message repeats the access code", !InStr(PrinterSettingsProblem("192.168.1.2", "22E8AJ631404508", "secret code", fp), "secret"))
Equal("python: a venv's home", PythonHomeFromVenvConfig("home = C:\Py\pythoncore-3.14-64`r`ninclude-system-site-packages = false`r`n"), "C:\Py\pythoncore-3.14-64")
Equal("python: no home line", PythonHomeFromVenvConfig("version = 3.14.2`n"), "")
; The printer's maintenance log (2.15.0).
care := ParsePrinterCare("task`tLubricate the lead screws`t90`ndone`t2026-09-03`ndone`t2026-11-12`ndone`t2026-11-12`ntask`tCold pull`t0`n", false, "2026-12-02")
Equal("care: tasks and their intervals", care.Length "|" care[1]["name"] "|" care[1]["every"] "|" care[2]["every"], "2|Lubricate the lead screws|90|0")
Equal("care: days each once, newest first", care[1]["done"][1] "," care[1]["done"][2] "," care[1]["done"].Length, "2026-11-12,2026-09-03,2")
Equal("care: written back as kept", FormatPrinterCare(care), "task`tLubricate the lead screws`t90`ndone`t2026-11-12`ndone`t2026-09-03`ntask`tCold pull`t0`n")
Equal("care: as the page reads it", PrinterCareJson(care), '[{"name":"Lubricate the lead screws","every":90,"done":["2026-11-12","2026-09-03"]},{"name":"Cold pull","every":0,"done":[]}]')
Equal("care: an empty log", PrinterCareJson(ParsePrinterCare("", false, "2026-12-02")) FormatPrinterCare([]), "[]")
Check("care: a name's quotes and backslashes are sent as JSON", InStr(PrinterCareJson(ParsePrinterCare('task`tThe "Z" rod \ clean`t0', false, "2026-12-02")), '"The \"Z\" rod \\ clean"'))
Throws("care: a day to come is refused", () => ParsePrinterCare("task`tA`t7`ndone`t2026-12-03", false, "2026-12-02"), "to today")
Throws("care: a day that doesn't exist is refused", () => ParsePrinterCare("task`tA`t7`ndone`t2026-02-30", false, "2026-12-02"), "to today")
Throws("care: a day before 2000 is refused", () => ParsePrinterCare("task`tA`t7`ndone`t1999-12-31", false, "2026-12-02"), "to today")
Throws("care: two tasks of one name, whatever its case", () => ParsePrinterCare("task`tCold pull`t0`ntask`tCOLD PULL`t0", false, "2026-12-02"), "Two tasks")
Throws("care: an interval past 730 days", () => ParsePrinterCare("task`tA`t731", false, "2026-12-02"), "every 0 to 730")
Throws("care: an interval that isn't a whole number", () => ParsePrinterCare("task`tA`t7.5", false, "2026-12-02"), "every 0 to 730")
Throws("care: a name too long", () => ParsePrinterCare("task`t" StrReplace(Format("{:49}", ""), " ", "x") "`t0", false, "2026-12-02"), "characters")
Throws("care: a name with a control character", () => ParsePrinterCare("task`tA" Chr(7) "B`t0", false, "2026-12-02"), "control")
Throws("care: a date before any task", () => ParsePrinterCare("done`t2026-11-12", false, "2026-12-02"), "before any task")
Throws("care: a line that's neither a task nor a date", () => ParsePrinterCare("task`tA`t7`nnote`thello", false, "2026-12-02"), "a task or a date")
tooMany := ""
loop 13
    tooMany .= "task`tTask " A_Index "`t0`n"
Throws("care: at most 12 tasks", () => ParsePrinterCare(tooMany, false, "2026-12-02"), "At most 12")
byHand := ParsePrinterCare("done`t2026-11-12`ntask`tA`t999`ndone`t2026-11-01`ntask`tB`t7`ndone`t2026-13-01`ndone`t2026-11-20`nnonsense`n", true, "2026-12-02")
Equal("care: kept by hand, bad lines are passed over, and a bad task's days", byHand.Length "|" byHand[1]["name"] "|" byHand[1]["done"].Length "|" byHand[1]["done"][1], "1|B|1|2026-11-20")
manyDays := "task`tA`t7`n"
loop 25
    manyDays .= "done`t" FormatTime(DateAdd("20261202", -A_Index, "Days"), "yyyy-MM-dd") "`n"
keptDays := ParsePrinterCare(manyDays, false, "2026-12-02")
Equal("care: the newest 20 days are kept", keptDays[1]["done"].Length "|" keptDays[1]["done"][1] "|" keptDays[1]["done"][20], "20|2026-12-01|2026-11-12")

; ---- A launch waiting for its window (2.16.0)
pendingLaunches := Map("vivaldi", 40000)
Check("launch: still waiting before its wait ends", LaunchPending(pendingLaunches, "vivaldi", 39999))
Check("launch: not once it has ended, nor another's", !LaunchPending(pendingLaunches, "vivaldi", 40000) && !LaunchPending(pendingLaunches, "everything", 1000))
Check("launch: tried again after a first or second failure, with time to spare", LaunchRetry(1, 1000, 30000) && LaunchRetry(2, 1000, 30000))
Check("launch: not after the third, nor too near the end", !LaunchRetry(3, 1000, 30000) && !LaunchRetry(1, 29500, 30000))

; ---- Which launched window to bring forward (2.17.0)
launched(hwnd, visible, cloak, main) => Map("hwnd", hwnd, "visible", visible, "cloak", cloak, "main", main)
Equal("launched: a main window on another desktop is found (it wasn't before 2.17.0)", PickLaunchedWindow([launched(7, true, 2, true)]), 7)
Equal("launched: a main window here comes first", PickLaunchedWindow([launched(7, true, 2, true), launched(8, true, 0, true)]), 8)
Equal("launched: a main window elsewhere before a helper here", PickLaunchedWindow([launched(5, true, 0, false), launched(7, true, 2, true)]), 7)
Equal("launched: a window here without a caption still counts, as before", PickLaunchedWindow([launched(5, true, 0, false)]), 5)
Equal("launched: a helper on another desktop doesn't", PickLaunchedWindow([launched(6, true, 2, false)]), 0)
Equal("launched: nor a hidden window, nor a suspended app's", PickLaunchedWindow([launched(3, false, 0, true), launched(4, true, 1, true), launched(9, true, 4, true)]), 0)
Equal("launched: none, nothing", PickLaunchedWindow([]), 0)

; ---- The saved game list (2.17.0)
savedOne := GameLibraryItemJson("ra:12", 'Zelda "Link" \ Tab`tEnd', "retroarch", "Nintendo - SNES", 3600, "2026-12-01T10:00:00", 3, true, true, true, false)
savedTwo := GameLibraryItemJson("st:620", "Portal 2", "steam", "PC", 0, "", 0, true, false, false, false)
savedList := "[" savedOne "," savedTwo "]"
savedRead := SavedGameTitles(savedList)
Equal("saved list: what the build writes is read back, titles unescaped", IsObject(savedRead) ? savedRead.Count "|" savedRead["ra:12"] "|" savedRead["st:620"] : "refused", '2|Zelda "Link" \ Tab`tEnd|Portal 2')
Equal("saved list: an empty one is read as empty", IsObject(SavedGameTitles("[]")) ? SavedGameTitles("[]").Count : "refused", 0)
Equal("saved list: a title cut to 160 characters, as the page gets it", SavedGameTitles("[" GameLibraryItemJson("gc:GALE01", StrRepeat("a", 200), "dolphin", "GameCube", 1, "", 0, false, true, false, false) "]")["gc:GALE01"], StrRepeat("a", 160))
Check("saved list: something between items is refused", SavedGameTitles("[" savedOne ',"x":1,' savedTwo "]") = "")
Check("saved list: so is a key added to an item", SavedGameTitles("[" StrReplace(savedTwo, '"plays":0', '"plays":0,"type":"error"') "]") = "")
Check("saved list: an item closing the list early", SavedGameTitles("[" savedOne "]," savedTwo "]") = "")
Check("saved list: a bad id, a repeated one, or no list at all", SavedGameTitles(StrReplace(savedList, "st:620", "st:abc")) = "" && SavedGameTitles("[" savedOne "," savedOne "]") = "" && SavedGameTitles('{"id":1}') = "" && SavedGameTitles("") = "")
Check("saved list: a number that isn't a whole one", SavedGameTitles(StrReplace(savedList, '"seconds":3600', '"seconds":36.5')) = "")

; ---- Saved cover references (2.20.0)
coverTitles := Map("ra:1", "A", "ra:2", "B", "st:620", "Portal 2")
coverRefs := Map("ra:1", "C:\RetroArch\thumbnails\Nintendo - SNES\Named_Boxarts\A.png", "st:620", "steam:C:\Program Files (x86)\Steam|620")
coverText := SavedCoversText(coverRefs)
coverRead := ParseSavedCovers(coverText, coverTitles)
Equal("saved covers: what the build writes is read back", IsObject(coverRead) ? coverRead.Count "|" coverRead["ra:1"] "|" coverRead["st:620"] : "refused",
    "2|C:\RetroArch\thumbnails\Nintendo - SNES\Named_Boxarts\A.png|steam:C:\Program Files (x86)\Steam|620")
Equal("saved covers: none is read as none", IsObject(ParseSavedCovers("", coverTitles)) ? ParseSavedCovers("", coverTitles).Count : "refused", 0)
Check("saved covers: each kind of reference the build makes", IsSavedCoverRef("D:\PCSX2\covers\SLUS-20062.jpg") && IsSavedCoverRef("E:\Dolphin\Cache\GameCovers\GALE01.PNG")
    && IsSavedCoverRef("C:\Steam\appcache\librarycache\620_library_600x900.jpg") && IsSavedCoverRef("steam:C:\Program Files (x86)\Steam|620"))
Check("saved covers: nothing else: another kind of file, a share, a step up, a stream, a relative path, a control character",
    !IsSavedCoverRef("C:\Windows\win.ini") && !IsSavedCoverRef("\\host\share\a.png") && !IsSavedCoverRef("C:\covers\..\a.png") && !IsSavedCoverRef("C:\covers\.\a.png")
    && !IsSavedCoverRef("steam:C:\Steam\..|620") && !IsSavedCoverRef("steam:C:\Steam|62a") && !IsSavedCoverRef("C:\a.png:b.png") && !IsSavedCoverRef("covers\a.png")
    && !IsSavedCoverRef("C:\a`n.png") && !IsSavedCoverRef("C:\a.png`r") && !IsSavedCoverRef("steam:C:\Steam|620`r") && !IsSavedCoverRef("C:\" StrRepeat("a", 600) ".png"))
Check("saved covers: a game not in the saved list, a repeated one, a line out of shape or a carriage return refuses the file",
    ParseSavedCovers(coverText "ra:9`tC:\x.png`n", coverTitles) = "" && ParseSavedCovers(coverText coverText, coverTitles) = ""
    && ParseSavedCovers(coverText "ra:2`n", coverTitles) = "" && ParseSavedCovers(StrReplace(coverText, "`n", "`r`n"), coverTitles) = "")
staleSent := Map("ra:1", "C:\a.png", "ra:2", "C:\b.png", "ra:3", "C:\c.png", "st:5", "steam:C:\S|5")
staleNow := Map("ra:1", "C:\a.png", "ra:2", "C:\c.png", "st:5", "steam:C:\S|5")
Equal("stale covers: a game gone, or its id now another game's cover", JoinList(StaleCoverIds(staleSent, staleNow)), "ra:2,ra:3")
Equal("stale covers: none while each still fits", StaleCoverIds(staleNow, staleNow).Length, 0)

; ---- Game records read before (2.17.0)
gameFiles := Map(
    "C:\RA\logs\core\Zelda.lrtl", RuntimeGameFile(Map("seconds", 3725, "last", "2026-12-01T10:00:00", "count", 4), "20261201100000/120"),
    "C:\Steam\steamapps\appmanifest_620.acf", ManifestGameFile(Map("appid", "620", "name", "Portal`t2", "installdir", "Portal 2", "SizeOnDisk", "123", "Other", "x"), "20261130090000/900"))
readBack := ParseGameFilesCache(GameFilesCacheText(gameFiles))
runtimeBack := readBack["C:\RA\logs\core\Zelda.lrtl"], manifestBack := readBack["C:\Steam\steamapps\appmanifest_620.acf"]
Equal("game files: a runtime log's record is read back", runtimeBack["kind"] "|" runtimeBack["stamp"] "|" runtimeBack["seconds"] "|" runtimeBack["last"] "|" runtimeBack["count"], "rt|20261201100000/120|3725|2026-12-01T10:00:00|4")
Equal("game files: a manifest's, a tab in a name a space, and only the fields used", manifestBack["appid"] "|" manifestBack["name"] "|" manifestBack["LastPlayed"] "|" manifestBack["SizeOnDisk"] "|" GameFileManifest(manifestBack).Count, "620|Portal 2||123|4")
Check("game files: known while its stamp is the same", IsObject(KnownGameFile(readBack, "C:\RA\logs\core\Zelda.lrtl", "rt", "20261201100000/120")))
Check("game files: read again when it changed, or was another kind", KnownGameFile(readBack, "C:\RA\logs\core\Zelda.lrtl", "rt", "20261201100001/120") = "" && KnownGameFile(readBack, "C:\RA\logs\core\Zelda.lrtl", "mf", "20261201100000/120") = "" && KnownGameFile(readBack, "C:\nothing", "rt", "x") = "")
badLines := "Maestro game files 1`nrt`tC:\a`tnotastamp`t1`t`t1`nrt`tC:\b`t20261201100000/1`tlots`t`t1`nrt`tC:\c`t20261201100000/1`t5`tyesterday`t1`nmf`tC:\d`t20261201100000/1`t620`n"
Equal("game files: lines out of place are passed over", ParseGameFilesCache(badLines).Count, 0)
Equal("game files: nothing without the heading", ParseGameFilesCache("rt`tC:\a`t20261201100000/1`t5`t`t1").Count, 0)

; ---- A slow request (2.16.0)
Equal("slow: a request named, in the first two minutes", SlowMessageLine("GetRecycleBin", 7210, 9400), "Slow: GetRecycleBin took 7210 ms, 9 s after the start.")
Equal("slow: later, no time from the start", SlowMessageLine("GetAudioDevices", 1500, 600000), "Slow: GetAudioDevices took 1500 ms.")
Equal("slow: a name that isn't a plain word isn't logged", SlowMessageLine("Get`tX|y", 2000, 600000), "Slow: A request took 2000 ms.")
Equal("slow: nor an empty one", SlowMessageLine("", 2000, 600000), "Slow: A request took 2000 ms.")

; ---- iPhone sync (2.18.0)
Equal("phone: a home address", ValidatePrivateAddress("192.168.68.53") "|" ValidatePrivateAddress("10.0.0.2") "|" ValidatePrivateAddress("172.31.255.1"), "192.168.68.53|10.0.0.2|172.31.255.1")
for bad in ["127.0.0.1", "8.8.8.8", "172.32.0.1", "192.169.0.1", "192.168.68.256", "192.168.068.53", "192.168.68", "192.168.68.53 ", " 192.168.68.53", "192.168.68.53/24", "", "::1", "192.168.68.53`n"]
    Throws("phone: not a home address: [" bad "]", ValidatePrivateAddress.Bind(bad), "home network")
Check("phone: an address, asked whether it's one", IsPrivateAddress("10.0.0.2") && !IsPrivateAddress("8.8.8.8") && !IsPrivateAddress(""))
homeAdapters := [Map("up", true, "addresses", ["192.168.56.1"], "routers", []), Map("up", true, "addresses", ["192.168.68.53"], "routers", ["192.168.68.1"]),
    Map("up", false, "addresses", ["10.0.0.9"], "routers", ["10.0.0.1"]), Map("up", true, "addresses", ["8.8.4.4", "172.16.0.5"], "routers", ["172.16.0.1"]),
    Map("up", true, "addresses", ["192.168.9.9"], "routers", ["0.0.0.0"]), Map("up", true, "addresses", ["127.0.0.1"], "routers", [])]
homeFound := ""
for ip in RoutedHomeAddresses(homeAdapters)
    homeFound .= ip " "
Equal("phone: this PC's addresses are those with a router, so not a virtual machine's", homeFound, "192.168.68.53 172.16.0.5 ")
Equal("phone: none when nothing has one", RoutedHomeAddresses([homeAdapters[1]]).Length, 0)
Equal("phone: a hardware address, from colons and lower case", NormalizeMac("78:20:51:2f:95:8c"), "78-20-51-2F-95-8C")
for bad in ["00-00-00-00-00-00", "78-20-51-2F-95", "78-20:51-2F-95-8C", "78205 12F958C", "zz-20-51-2F-95-8C"]
    Throws("phone: not a hardware address: [" bad "]", NormalizeMac.Bind(bad), "hardware address")

config := PhoneServerConfig("192.168.68.53", "C:\M\data\radicale\phone", "C:\M\data\radicale\collections")
Check("phone: the server listens on the address and port alone", InStr(config, "`r`nhosts = 192.168.68.53:5240`r`n") && !InStr(config, "0.0.0.0") && !InStr(config, "127.0.0.1"))
Check("phone: with TLS 1.3 and the pairing's certificate", InStr(config, "ssl = True`r`nprotocol = TLSv1.3`r`ncertificate = C:\M\data\radicale\phone\cert.pem`r`nkey = C:\M\data\radicale\phone\key.pem`r`n"))
Check("phone: its own users, the same calendars", InStr(config, "htpasswd_filename = C:\M\data\radicale\phone\users`r`n") && InStr(config, "filesystem_folder = C:\M\data\radicale\collections`r`n"))
Check("phone: no deleting or replacing a whole calendar, no web page", InStr(config, "type = owner_only`r`npermit_delete_collection = False`r`npermit_overwrite_collection = False`r`n") && InStr(config, "[web]`r`ntype = none`r`n"))
Check("phone: requests are logged, for the status", InStr(config, "[logging]`r`nlevel = info`r`n"))
Throws("phone: the server never listens beyond the home network", PhoneServerConfig.Bind("0.0.0.0", "C:\x", "C:\y"), "home network")

pairingRaw := Map("Phone", "192.168.68.52", "Address", "192.168.68.53", "Network", "{4e4ac8b8-aa52-459e-834d-040bf4934e4d}",
    "NetworkName", "jowifi 6", "Gateway", "192.168.68.1", "GatewayMac", "78-20-51-2f-95-8c",
    "Fingerprint", "c7db1801968820a66bd6a2fdb845ed97e4683a3abb0912b57df38df62b89c4f3", "Expires", "20290310193216", "Enabled", "1")
pairing := ParsePhonePairing(pairingRaw)
Equal("phone: a pairing read, its ids in capitals", pairing["Network"] "|" pairing["GatewayMac"] "|" SubStr(pairing["Fingerprint"], 1, 6) "|" pairing["Enabled"], "{4E4AC8B8-AA52-459E-834D-040BF4934E4D}|78-20-51-2F-95-8C|C7DB18|1")
for key, bad in Map("Phone", "8.8.8.8", "Address", "", "Gateway", "x", "Network", "4e4ac8b8-aa52-459e-834d-040bf4934e4d", "NetworkName", "", "GatewayMac", "00-00-00-00-00-00",
    "Fingerprint", "c7db18", "Expires", "20291340000000", "Enabled", "yes") {
    broken := pairingRaw.Clone(), broken[key] := bad
    Throws("phone: a pairing with a bad " key, ParsePhonePairing.Bind(broken), key)
}
broken := pairingRaw.Clone(), broken["Phone"] := "192.168.68.53"
Throws("phone: a pairing giving the iPhone the PC's address", ParsePhonePairing.Bind(broken), "PC's own address")
broken := pairingRaw.Clone(), broken.Delete("Fingerprint")
Throws("phone: a pairing missing a value", ParsePhonePairing.Bind(broken), "Fingerprint")

home := [Map("id", "{D4008F1B-918E-4361-B707-0024FDB81AB8}", "name", "ProtonVPN", "mac", ""), Map("id", "{4E4AC8B8-AA52-459E-834D-040BF4934E4D}", "name", "jowifi 6", "mac", "78-20-51-2F-95-8C")]
ips := ["192.168.56.1", "192.168.68.53", "10.2.0.2"]
Check("phone: at home", PhoneNetworkMatches(pairing, ips, home))
Check("phone: not when the PC has another address", !PhoneNetworkMatches(pairing, ["192.168.68.54"], home))
Check("phone: not on another network with the same address", !PhoneNetworkMatches(pairing, ips, [Map("id", "{11111111-2222-3333-4444-555555555555}", "name", "Cafe", "mac", "78-20-51-2F-95-8C")]))
Check("phone: not behind another router on the same network", !PhoneNetworkMatches(pairing, ips, [Map("id", pairing["Network"], "name", "jowifi 6", "mac", "AA-BB-CC-DD-EE-FF")]))
Check("phone: not when the router isn't known", !PhoneNetworkMatches(pairing, ips, [Map("id", pairing["Network"], "name", "jowifi 6", "mac", "")]))
Check("phone: not when nothing could be read", !PhoneNetworkMatches(pairing, [], []) && !PhoneNetworkMatches(pairing, ips, []))

serverLog := "[2026-12-11 19:38:17 -0500] [12972] [INFO] Listening on '192.168.68.53:5240' with SSL`n"
    . "[2026-12-11 19:38:20 -0500] [12972/Thread-1 (process_request_thread)] [INFO] PROPFIND request for '/maestro/' with depth '0' received from 192.168.68.52 TLSv1.3 TLS_AES_256_GCM_SHA384`r`n"
    . "[2026-12-11 19:38:21 -0500] [12972/Thread-2 (process_request_thread)] [INFO] PROPFIND request for '/maestro/' with depth '0' received from 192.168.68.99 TLSv1.3 TLS_AES_256_GCM_SHA384`n"
    . "[2026-12-11 19:38:22 -0500] [12972/Thread-1 (process_request_thread)] [INFO] Successful login: 'maestro' (htpasswd)`n"
    . "[2026-12-11 19:38:23 -0500] [12972/Thread-2 (process_request_thread)] [WARNING] Failed login attempt from 192.168.68.99: 'maestro' (htpasswd)`n"
    . "[2026-12-11 19:38:24 -0500] [12972/Thread-3 (process_request_thread)] [ERROR] An exception occurred during request: SSL handshake failed: [SSL: UNSUPPORTED_PROTOCOL] unsupported protocol (_ssl.c:1081) client 192.168.68.52`n"
    . "not a log line`n[2026-12-11 19:38:25 -0500] [12972] [CRITICAL] An exception occurred during startup: [WinError 10048] Only one usage of each socket address`n"
logStatus := PhoneLogStatus(serverLog)
Equal("phone log: listening, and the last sign-in and where from", logStatus["listening"] "|" logStatus["seen"] "|" logStatus["seenFrom"], "2026-12-11 19:38:17|2026-12-11 19:38:22|192.168.68.52")
Equal("phone log: a sign-in refused", logStatus["failures"] "|" logStatus["lastFailure"] "|" logStatus["failedFrom"], "1|2026-12-11 19:38:23|192.168.68.99")
Equal("phone log: a handshake that wasn't TLS 1.3, apart from errors", logStatus["handshakes"] "|" SubStr(logStatus["error"], 1, 45), "1|An exception occurred during startup: [WinErr")
; What the iPhone collected, from the lines of a real sync (2026-12-13): a calendar's
; events listed, what changed in one, and looks that asked for neither.
syncLog := ""
for line in ["19:31:43 -0500] [1/Thread-21 (p)] [INFO] PROPFIND response status for '/maestro/work/' with depth '0' in 0.411 seconds gzip 319 bytes (sync-token getctag): 207 Multi-Status",
    "19:31:45 -0500] [1/Thread-24 (p)] [INFO] PROPFIND response status for '/maestro/work/' with depth '1' in 0.392 seconds gzip 404 bytes (getetag): 207 Multi-Status",
    "19:31:46 -0500] [1/Thread-27 (p)] [INFO] REPORT response status for '/maestro/work/' in 0.390 seconds gzip 637 bytes (getetag): 207 Multi-Status",
    "19:34:13 -0500] [1/Thread-32 (p)] [INFO] REPORT response status for '/maestro/personal/' with depth '1' in 0.394 seconds gzip 364 bytes (getetag sync-collection): 207 Multi-Status",
    "19:34:20 -0500] [1/Thread-36 (p)] [INFO] REPORT response status for '/maestro/gaming/' with depth '1' in 0.394 seconds gzip 364 bytes (sync-token getetag sync-collection): 207 Multi-Status",
    "19:35:00 -0500] [1/Thread-33 (p)] [NOTICE] REPORT response status for '/maestro/personal/' with depth '1' in 0.394 seconds gzip 364 bytes (getetag sync-collection): 404 Not Found",
    "19:36:00 -0500] [1/Thread-34 (p)] [INFO] PROPFIND response status for '/maestro/' with depth '1' in 0.404 seconds gzip 1709 bytes (sync-token getctag): 207 Multi-Status",
    "19:36:00 -0500] [1/Thread-35 (p)] [INFO] PROPFIND response status for '/maestro/F090856E-B371-4B6E-A450-CFEA396920EB/' with depth '1' in 0.404 seconds gzip 1709 bytes (getetag): 207 Multi-Status"]
    syncLog .= "[2026-12-13 " line "`n"
fetched := PhoneLogStatus(syncLog)["fetched"]
Equal("phone log: when each calendar was last collected, and only then, the iPhone's own too", PhoneFetchedText(fetched),
    "F090856E-B371-4B6E-A450-CFEA396920EB`t1797208560`ngaming`t1797208460`npersonal`t1797208453`nwork`t1797208305`n")
Equal("phone log: its times are the same moment whatever the clock's offset", UnixFromLogTime("2026-07-01 12:00:00", "-0400") "|" UnixFromLogTime("2026-07-01 21:30:00", "+0530"), "1782921600|1782921600")
Equal("phone fetched: read back", PhoneFetchedText(ParsePhoneFetched(PhoneFetchedText(fetched))), PhoneFetchedText(fetched))
Equal("phone fetched: anything else in the file is left out", PhoneFetchedText(ParsePhoneFetched("..\x`t1797208453`nwork`tsoon`nWo rk`t1797208453`r`nFamily-1`t1797208453`r`n")), "Family-1`t1797208453`n")
Check("calendar folder: one that says nothing of what it holds, or holds events, counts",
    CollectionHoldsEvents('{"D:displayname": "Work", "tag": "VCALENDAR"}') && CollectionHoldsEvents('{"C:supported-calendar-component-set": "VEVENT,VTODO", "tag": "VCALENDAR"}'))
Check("calendar folder: an iPhone's Reminders list doesn't", !CollectionHoldsEvents('{"C:supported-calendar-component-set": "VTODO", "D:displayname": "Reminders", "tag": "VCALENDAR"}'))
Equal("phone fetched: the later time wins", PhoneFetchedText(MergePhoneFetched(Map("work", 1797208305, "gaming", 1797208000), Map("work", 1797208300, "personal", 1797208453))),
    "gaming`t1797208000`npersonal`t1797208453`nwork`t1797208305`n")
writtenFile := A_Temp "\maestro-core-tests-written.txt"
try FileDelete(writtenFile)
FileAppend("x", writtenFile)
Check("file time: a file written now", Abs(UnixFromFileTime(FileWrittenAt(writtenFile)) - DateDiff(A_NowUTC, "19700101000000", "Seconds")) <= 2)
FileDelete(writtenFile)
Equal("file time: none for what isn't there", FileWrittenAt(writtenFile), 0)
; Changes of the iPhone's that were refused, from the lines of a real one
; (2026-12-14), with the answers that lose nothing among them.
item := (name, calendar := "gaming") => calendar "/" name ".ics"
answered := (time, thread, method, path, answer) => "[2026-12-14 " time " -0500] [1/Thread-" thread " (p)] [NOTICE] " method " response status for '/maestro/" path "' in 0.395 seconds gzip 40 bytes: " answer "`n"
refusedLog := answered("21:36:54", 65, "PUT", item("118E549C-5545"), "201 Created")
    . "[2026-12-14 21:47:13 -0500] [1/Thread-86 (p)] [WARNING] Precondition failed on PUT request for '/maestro/gaming/118E549C-5545.ics' (HTTP_IF_MATCH: `"47eda5`", item has different etag: `"6130d2`")`n"
    . answered("21:47:13", 86, "PUT", item("118E549C-5545"), "412 Precondition Failed")
    . answered("21:47:20", 87, "DELETE", item("Lesson", "F090856E-B371"), "412 Precondition Failed")
    . answered("21:47:21", 88, "DELETE", item("Gone"), "404 Not Found")
    . answered("21:47:22", 89, "PUT", item("Stranger"), "401 Unauthorized")
    . answered("21:47:23", 90, "PUT", item("Slow"), "408 Request Timeout")
    . "[2026-12-14 21:47:24 -0500] [1/Thread-91 (p)] [WARNING] Precondition failed on PUT request for '/maestro/gaming/Twice.ics' (HTTP_IF_NONE_MATCH: *, creation requested but item found with etag: `"1`")`n"
    . answered("21:47:24", 91, "PUT", item("Twice"), "412 Precondition Failed")
    . answered("21:47:25", 92, "PUT", item("Full"), "507 Insufficient Storage")
    . answered("21:47:26", 93, "PUT", item("Bad"), "400 Bad Request")
    . answered("21:48:00", 94, "PUT", item("Full"), "204 No Content")
    . answered("21:48:01", 95, "PUT", item("118E549C-5545"), "204 No Content")
    . answered("21:48:02", 96, "PUT", "gaming/..\..\x.ics", "412 Precondition Failed")
    . answered("21:48:03", 97, "PUT", "gaming/.Radicale.props", "412 Precondition Failed")
refusedNow := PhoneLogStatus(refusedLog)["refused"]
Equal("phone refused: what changed here first, and what the server can't take; a later change leaves the first listed", PhoneRefusedText(refusedNow, 0),
    "1797302840`tDELETE`t412`tF090856E-B371/Lesson.ics`n1797302833`tPUT`t412`tgaming/118E549C-5545.ics`n1797302846`tPUT`t400`tgaming/Bad.ics`n")
newest := ""
for path in NewestPhoneRefused(refusedNow)
    newest .= path " "
Equal("phone refused: the newest first", newest, "gaming/Bad.ics F090856E-B371/Lesson.ics gaming/118E549C-5545.ics ")
readBack := ParsePhoneRefused(PhoneRefusedText(refusedNow, 1797302000))
Equal("phone refused: kept and read back, with when they were last dismissed", PhoneRefusedText(readBack["changes"], readBack["dismissed"]), PhoneRefusedText(refusedNow, 1797302000))
Equal("phone refused: anything else in the file is left out", PhoneRefusedText(ParsePhoneRefused("dismissed`tnever`n1797302833`tPUT`t412`t..\x.ics`n1797302833`tPUT`t412`twork/../../x.ics`n"
    . "1797302833`tPUT`t412`twork/C:x.ics`n1797302833`tRUN`t412`twork/a.ics`nsoon`tPUT`t412`twork/a.ics`n1797302833`tPUT`t412`twork/a b@c.ics`r`n")["changes"], 0), "1797302833`tPUT`t412`twork/a b@c.ics`n")
Equal("phone refused: dismissed ones go, and only those", PhoneRefusedText(MergePhoneRefused(Map(), refusedNow, 1797302840), 0), "1797302846`tPUT`t400`tgaming/Bad.ics`n")
Equal("phone refused: the later refusal of an event counts", PhoneRefusedText(MergePhoneRefused(Map("work/a.ics", Map("at", 1797302000, "method", "PUT", "status", 412)),
    Map("work/a.ics", Map("at", 1797302900, "method", "DELETE", "status", 412)), 0), 0), "1797302900`tDELETE`t412`twork/a.ics`n")
ics := "BEGIN:VCALENDAR`r`nBEGIN:VEVENT`r`nUID:a`r`nRECURRENCE-ID:20261221T220000`r`nSUMMARY:One date`r`nEND:VEVENT`r`n"
    . "BEGIN:VEVENT`r`nUID:a`r`nBEGIN:VALARM`r`nSUMMARY:An alert`r`nEND:VALARM`r`nSUMMARY;X-A=`"b:c`":Gaming\, then a long`r`n er dinner\; C:\\new\nHome`r`nEND:VEVENT`r`nEND:VCALENDAR`r`n"
Equal("event title: the series' own, unfolded and unescaped, not its alert's or one date's", IcsEventTitle(ics), "Gaming, then a longer dinner; C:\new Home")
Equal("event title: one changed date's when that's all there is", IcsEventTitle("BEGIN:VEVENT`nRECURRENCE-ID:1`nSUMMARY:Moved`nEND:VEVENT`n"), "Moved")
Equal("event title: none, and no more than 120 characters", IcsEventTitle("BEGIN:VEVENT`nUID:a`nEND:VEVENT") "|" StrLen(IcsEventTitle("BEGIN:VEVENT`nSUMMARY:" Format("{:0200}", 1) "`nEND:VEVENT")), "|120")
emptyStatus := PhoneLogStatus("")
Equal("phone log: an empty log says nothing", emptyStatus["listening"] emptyStatus["seen"] emptyStatus["failures"] emptyStatus["handshakes"] emptyStatus["error"], "00")

Equal("phone: days left on the certificate", PhoneCertificateDaysLeft("20290310193216", "20261211193216"), 820)
Equal("phone: none left once it's expired", PhoneCertificateDaysLeft("20261210000000", "20261211000000"), -1)

bytes := Buffer(20, 0)
loop 20
    NumPut("UChar", (A_Index - 1) * 13 + 7, bytes, A_Index - 1)
password := PhonePassword(bytes)
Check("phone: a password of four groups of five, easy letters only (" password ")", RegExMatch(password, "^[a-km-np-z2-9]{5}(-[a-km-np-z2-9]{5}){3}$"))
NumPut("UChar", 255, bytes, 0)
Equal("phone: each byte picks one of 32", SubStr(PhonePassword(bytes), 1, 1), "9")
Throws("phone: the password needs 20 bytes", PhonePassword.Bind(Buffer(19, 0)), "20 random bytes")

Equal("phone: the fingerprint as iOS shows it, two lines of 16 pairs", PhoneFingerprintLines("c7db1801968820a66bd6a2fdb845ed97e4683a3abb0912b57df38df62b89c4f3"),
    "C7 DB 18 01 96 88 20 A6 6B D6 A2 FD B8 45 ED 97`nE4 68 3A 3A BB 09 12 B5 7D F3 8D F6 2B 89 C4 F3")
Equal("phone: nothing for what isn't a fingerprint", PhoneFingerprintLines("c7db18") PhoneFingerprintLines("zz" SubStr(Format("{:064}", 0), 3)) PhoneFingerprintLines(Format("{:064}", 0) "`n"), "")

; ---- iPhone sync's firewall rule (2.18.0)
Equal("firewall: a public network's profile, then private and domain", PhoneFirewallProfile(0) "|" PhoneFirewallProfile(1) "|" PhoneFirewallProfile(2), "4|2|1")
Equal("firewall: no profile for a category Windows doesn't have", PhoneFirewallProfile(3) "|" PhoneFirewallProfile(""), "0|0")
Equal("firewall: one address, as the firewall writes it", FirewallAddress("192.168.68.53/255.255.255.255") "|" FirewallAddress("192.168.68.53/32") "|" FirewallAddress("192.168.68.53"), "192.168.68.53|192.168.68.53|192.168.68.53")
Equal("firewall: a range, a list or anything stays as written", FirewallAddress("192.168.68.0/255.255.255.0") "|" FirewallAddress("192.168.68.52,192.168.68.54") "|" FirewallAddress("*"), "192.168.68.0/255.255.255.0|192.168.68.52,192.168.68.54|*")
fwProgram := "C:\Users\me\AppData\Local\Python\pythoncore-3.14-64\pythonw.exe"
Equal("firewall: the program, a full path to pythonw", CheckFirewallProgram(fwProgram), fwProgram)
for bad in ["pythonw.exe", "C:\Python\python.exe", 'C:\Py"thon\pythonw.exe', "C:\%TEMP%\pythonw.exe", "\\server\share\pythonw.exe", "C:\Python\pythonw.exe`r`nx", "C:\Python\pythonw.exe`n"]
    Throws("firewall: not a program for a rule: [" bad "]", CheckFirewallProgram.Bind(bad), "firewall rule")
fwExpected := Map("program", fwProgram, "address", "192.168.68.53", "phone", "192.168.68.52", "profile", 4)
Equal("firewall: adding the rule names everything it allows",
    PhoneFirewallCommand("add", fwExpected),
    'advfirewall firewall add rule name="Maestro iPhone sync" dir=in action=allow enable=yes program="' fwProgram '" protocol=TCP localport=5240 remoteport=any localip=192.168.68.53 remoteip=192.168.68.52 profile=public interfacetype=wireless edge=no')
Check("firewall: putting it right sets all of it anew, by name", InStr(PhoneFirewallCommand("set", fwExpected), 'advfirewall firewall set rule name="Maestro iPhone sync" new dir=in action=allow enable=yes program="') = 1)
Equal("firewall: removing it, by name alone", PhoneFirewallCommand("delete"), 'advfirewall firewall delete rule name="Maestro iPhone sync"')
Check("firewall: a private network's rule is for private networks", InStr(PhoneFirewallCommand("add", Map("program", fwProgram, "address", "192.168.68.53", "phone", "192.168.68.52", "profile", 2)), " profile=private "))
Throws("firewall: no other action", PhoneFirewallCommand.Bind("show", fwExpected), "firewall action")
Throws("firewall: no profile Windows doesn't have", PhoneFirewallCommand.Bind("add", Map("program", fwProgram, "address", "192.168.68.53", "phone", "192.168.68.52", "profile", 7)), "kind of network")
Throws("firewall: no address beyond the home network", PhoneFirewallCommand.Bind("add", Map("program", fwProgram, "address", "192.168.68.53", "phone", "any", "profile", 4)), "home network")
Throws("firewall: no program netsh would read otherwise", PhoneFirewallCommand.Bind("add", Map("program", 'C:\a" dir=out x="\pythonw.exe', "address", "192.168.68.53", "phone", "192.168.68.52", "profile", 4)), "firewall rule")

fwRule := Map("direction", 1, "action", 1, "enabled", -1, "protocol", 6, "localPorts", "5240", "remotePorts", "*",
    "localAddresses", "192.168.68.53/255.255.255.255", "remoteAddresses", "192.168.68.52/255.255.255.255", "profiles", 4,
    "interfaceTypes", "Wireless", "edge", 0, "program", StrLower(fwProgram))
Equal("firewall: the rule as netsh makes it is right (the program's case aside)", PhoneFirewallRuleDiff(fwRule, fwExpected), "")
for key, bad in Map("direction", 2, "action", 0, "enabled", 0, "program", "C:\Other\pythonw.exe", "protocol", 17, "localPorts", "5232",
    "remotePorts", "443", "localAddresses", "*", "remoteAddresses", "192.168.68.0/255.255.255.0", "profiles", 6, "interfaceTypes", "All", "edge", -1) {
    changed := fwRule.Clone(), changed[key] := bad
    Check("firewall: a rule with another " key " isn't right", PhoneFirewallRuleDiff(changed, fwExpected) != "")
}
fwGuarded := Map("enabled", -1, "allowsIn", false, "blocksAll", 0)
fwState := (own, others := [], profile := fwGuarded) => PhoneFirewallState(own, others, profile, fwExpected)["state"]
Equal("firewall: ready with the rule, and nothing else for the program", fwState([fwRule]), "ready")
Equal("firewall: missing with no rule", fwState([]), "missing")
wrongRule := fwRule.Clone(), wrongRule["remoteAddresses"] := "*"
Equal("firewall: differs, saying how, when a rule of its name isn't right", fwState([fwRule, wrongRule]) "|" PhoneFirewallState([wrongRule], [], fwGuarded, fwExpected)["detail"], "differs|it lets in another address than the iPhone's")
Equal("firewall: another rule letting the program in is wider", fwState([fwRule], [Map("direction", 1, "action", 1, "enabled", -1, "profiles", 7)]), "wider")
Equal("firewall: one that blocks it wins over the rule", fwState([fwRule], [Map("direction", 1, "action", 0, "enabled", -1, "profiles", 4)]), "blocked")
Equal("firewall: rules that are off, outgoing or for other networks don't count", fwState([fwRule], [Map("direction", 1, "action", 1, "enabled", 0, "profiles", 4),
    Map("direction", 2, "action", 1, "enabled", -1, "profiles", 4), Map("direction", 1, "action", 0, "enabled", -1, "profiles", 3)]), "ready")
; Rules as Windows keeps them in the registry. Microsoft's own that name no program are each for an app's package.
openRule := "v2.33|Action=Allow|Active=TRUE|Dir=In|Protocol=6|LPort=5240|Name=Everything in|"
opens := (text, profile := 4) => FirewallOpenRule(text, 5240, profile)
Equal("firewall: a rule for every program on the port is found, by name", opens(openRule), "Everything in")
for name, text in Map("with no port", "v2.33|Action=Allow|Active=TRUE|Dir=In|Protocol=6|Name=x|", "with no protocol", "v2.33|Action=Allow|Active=TRUE|Dir=In|Name=x|",
    "any protocol", "v2.33|Action=Allow|Active=TRUE|Dir=In|Protocol=256|Name=x|", "one port of several", "v2.33|Action=Allow|Active=TRUE|Dir=In|Protocol=6|LPort=80|LPort=5240|Name=x|",
    "a range", "v2.33|Action=Allow|Active=TRUE|Dir=In|Protocol=6|LPort2_10=5000-6000|Name=x|", "on public networks", "v2.33|Action=Allow|Active=TRUE|Dir=In|Profile=Private|Profile=Public|Name=x|",
    "from some addresses", "v2.33|Action=Allow|Active=TRUE|Dir=In|Protocol=6|LPort=5240|RA4=LocalSubnet|Name=x|", "with an owner alone", "v2.33|Action=Allow|Active=TRUE|Dir=In|Name=x|LUOwn=S-1-5-21-1|")
    Equal("firewall: so is one " name, opens(text), "x")
Equal("firewall: and one with no name", opens("v2.33|Action=Allow|Active=TRUE|Dir=In|"), "a rule with no name")
for name, text in Map("for a program", openRule "App=C:\x.exe|", "for a service", openRule "Svc=RpcSs|", "for an app's package", openRule "PFN=Microsoft.XboxGamingOverlay_8wekyb3d8bbwe|LUOwn=S-1-5-21-1|",
    "for an app by its id", openRule "AppPkgId=S-1-15-2-1|", "that's off", StrReplace(openRule, "Active=TRUE", "Active=FALSE"), "that blocks", StrReplace(openRule, "Action=Allow", "Action=Block"),
    "for outgoing", StrReplace(openRule, "Dir=In", "Dir=Out"), "for UDP", StrReplace(openRule, "Protocol=6", "Protocol=17"), "for another port", StrReplace(openRule, "5240", "5232"),
    "for a range beside it", StrReplace(openRule, "LPort=5240", "LPort2_10=5241-5300"), "for a named port", StrReplace(openRule, "LPort=5240", "LPort=RPC-EPMap"),
    "for private networks", openRule "Profile=Private|")
    Equal("firewall: not one " name, opens(text), "")
Equal("firewall: a private network's rule counts there", opens(openRule "Profile=Private|", 2), "Everything in")
openState := PhoneFirewallState([fwRule], [Map("direction", 1, "action", 1, "enabled", true, "profiles", 4, "name", "Everything in")], fwGuarded, fwExpected)
Check("firewall: such a rule keeps the server from starting, and is named", openState["state"] = "wider" && InStr(openState["detail"], "“Everything in”") && InStr(openState["detail"], "port 5240"))
Equal("firewall: off for the network's kind, the server never starts", fwState([fwRule], [], Map("enabled", 0, "allowsIn", false, "blocksAll", 0)), "off")
Equal("firewall: nor when it lets everything in by default", fwState([fwRule], [], Map("enabled", -1, "allowsIn", true, "blocksAll", 0)), "off")
Equal("firewall: blocking everything incoming is said", fwState([fwRule], [], Map("enabled", -1, "allowsIn", false, "blocksAll", -1)), "blocked")

; ------------------------------------------------------------ the play log (2.20.0)
Equal("play log: a session", PlayLogLine(1766000000, 1766003600, "dolphin", "gc:R8PE01", "Super Paper Mario"),
    "1766000000`t1766003600`tdolphin`tgc:R8PE01`tSuper Paper Mario")
Equal("play log: under a minute isn't kept", PlayLogLine(1766000000, 1766000059, "retroarch", "", "Golden Axe"), "")
Equal("play log: nor one with no game", PlayLogLine(1766000000, 1766003600, "retroarch", "", "  "), "")
Equal("play log: nor another program or a made-up id", PlayLogLine(1766000000, 1766003600, "notepad", "", "x") PlayLogLine(1766000000, 1766003600, "steam", "st:../x", "x"), "")
Equal("play log: a name loses tabs and line breaks", PlayLogLine(1766000000, 1766003600, "pcsx2", "", "Okami`tHD`r`nx"), "1766000000`t1766003600`tpcsx2`t`tOkami HD x")
Equal("play log: and is kept to 200 characters", StrLen(StrSplit(PlayLogLine(1766000000, 1766003600, "pso", "", StrRepeat("a", 300)), "`t")[5]), 200)
logText := "1766000000`t1766003600`tdolphin`tgc:R8PE01`tSuper Paper Mario`n"
    . "not a session`n1766100000`t1766000000`tretroarch`t`tbackwards`n"
    . "1766200000`t1766207200`tsteam`tst:620`tPortal 2`r`n1766300000`t1766303600`tdolphin`tgc:R8PE01`tSuper Paper Mario`n"
logged := ParsePlayLog(logText)
Equal("play log: read back, passing over what isn't a session", logged.Length, 3)
Equal("play log: each with its parts", logged[2]["emulator"] "|" logged[2]["id"] "|" logged[2]["title"] "|" (logged[2]["end"] - logged[2]["start"]), "steam|st:620|Portal 2|7200")
Equal("play log: only those ending after a time", ParsePlayLog(logText, 1766207200).Length, 2)
Equal("play log: Dolphin's game ID from its title", DolphinTitleId("Dolphin 2412 | JIT64 DC | Direct3D 11 | HLE | Super Paper Mario (R8PE01)"), "gc:R8PE01")
Equal("play log: and none without one", DolphinTitleId("Dolphin 2412 | JIT64 DC | Direct3D 11 | HLE | Super Paper Mario"), "")
lastById := PlayLogLastById(logged)
Equal("play log: each game's last end", lastById["gc:R8PE01"] "|" lastById["st:620"] "|" lastById.Count, "1766303600|1766207200|2")
running := Map("dolphin", Map("owner", 4120, "since", 1766400000, "emulator", "dolphin", "logId", "gc:R8PE01", "title", "Super Paper Mario"),
    "retroarch", Map("owner", 77, "since", 1766400000, "emulator", "retroarch", "logId", "", "title", ""))
reopened := ParsePlayLogOpen(PlayLogOpenText(running, 1766400500))
Equal("play log: running sessions kept and read back, one with no game left out", reopened.Count, 1)
Equal("play log: with their parts", reopened["dolphin"]["owner"] "|" reopened["dolphin"]["since"] "|" reopened["dolphin"]["seen"] "|" reopened["dolphin"]["logId"] "|" reopened["dolphin"]["title"],
    "4120|1766400000|1766400500|gc:R8PE01|Super Paper Mario")
openOne := reopened["dolphin"]
Equal("play log: the same process and game carry on", PlayLogContinues(openOne, 4120, "Super Paper Mario", 1766409999, 1766399990), true)
Equal("play log: not a new process given the same id", PlayLogContinues(openOne, 4120, "Super Paper Mario", 1766409999, 1766400400), false)
Equal("play log: nor another game", PlayLogContinues(openOne, 4120, "Okami", 1766400510, 1766399990), false)
steamOpen := Map("owner", "620", "since", 1766400000, "seen", 1766400500, "title", "Portal 2")
Equal("play log: Steam's game carries on across a reload", PlayLogContinues(steamOpen, "620", "Portal 2", 1766400600), true)
Equal("play log: but not after Maestro was away", PlayLogContinues(steamOpen, "620", "Portal 2", 1766400700), false)

; ------------------------------------------------------------ time on all devices (2.20.0)
Equal("ra time: a record's seconds", RaPlaytimeFromReply('{"ID":1,"Title":"Golden Axe","UserTotalPlaytime":50400,"Achievements":{}}'), 50400)
Equal("ra time: none recorded", RaPlaytimeFromReply('{"ID":1,"UserTotalPlaytime":null}'), 0)
Equal("ra time: not said", RaPlaytimeFromReply('{"ID":1,"Title":"Golden Axe"}'), -1)
kept := Map("1", Map("seconds", 50400, "at", 1766000000), "228", Map("seconds", 60, "at", 1766000100))
readBack := ParseRaPlaytimes(RaPlaytimesText("Lion", kept) "junk`n0`t1`t1766000000`n", "lion")
Equal("ra time: kept and read back, its user's name without case", readBack.Count "|" readBack["1"]["seconds"] "|" readBack["228"]["at"], "2|50400|1766000100")
Equal("ra time: another user's aren't read", ParseRaPlaytimes(RaPlaytimesText("Lion", kept), "Someone").Count, 0)
syncedText := RaPlaytimesText("Lion", kept, 1766500000)
Equal("ra time: the last whole sync kept and read back", RaPlaytimesSyncedAt(syncedText, "lion") "|" ParseRaPlaytimes(syncedText, "Lion").Count, "1766500000|2")
Equal("ra time: no sync yet, or another user's", RaPlaytimesSyncedAt(RaPlaytimesText("Lion", kept), "Lion") "|" RaPlaytimesSyncedAt(syncedText, "Someone"), "0|0")

; Sync now (2.20.0): the parts.
Equal("sync: each game once, across pages, in the list's order", JoinList(RaCompletionIds('{"Total":3,"Results":[{"GameID":11},{"GameID":"40"}]}' Chr(30) '{"Results":[{"GameID":40},{"GameID":41},{"GameID":0}]}')), "11,40,41")
recentPage := ParseRaRecentPlayed('[{"GameID":40,"Title":"A","LastPlayed":"2026-06-01 12:00:00"},{"GameID":77,"LastPlayed":"2026-05-01 08:30:00"},{"GameID":78,"LastPlayed":"soon"},{"GameID":40,"LastPlayed":"2026-04-01 00:00:00"}]')
juneFirst := DateDiff("20260601120000", "19700101000000", "Seconds"), mayFirst := DateDiff("20260501083000", "19700101000000", "Seconds")
Equal("sync: a page of the recently played list, a game's newest time kept", recentPage["count"] "|" recentPage["played"].Count "|" recentPage["played"]["40"] "|" recentPage["played"]["77"],
    "4|2|" juneFirst "|" mayFirst)
Equal("sync: the page's oldest", recentPage["oldest"], DateDiff("20260401000000", "19700101000000", "Seconds"))
fullPage := Map("count", 50, "oldest", juneFirst)
Equal("sync: a full page newer than the last sync goes on", RaRecentGoesOn(fullPage, 0, juneFirst - 1), true)
Equal("sync: not past the last sync, a short page or 2,000 games",
    RaRecentGoesOn(fullPage, 0, juneFirst) || RaRecentGoesOn(Map("count", 49, "oldest", juneFirst), 0, 0) || RaRecentGoesOn(fullPage, 1950, 0), false)
queueTimes := Map("11", Map("seconds", 100, "at", juneFirst), "40", Map("seconds", 100, "at", juneFirst - 60))
Equal("sync: never timed, or played there since, and a recently played game not yet listed",
    JoinList(RaSyncQueue(["11", "40", "41"], Map("11", juneFirst - 5, "40", juneFirst, "77", mayFirst), queueTimes)), "40,41,77")

; Sync now, through the functions the page's messages run, with the site stood in.
try DirDelete(RaDir, true)
DirCreate(RaDir)
FileAppend(RaPlaytimesText("Lion", Map("11", Map("seconds", 100, "at", 1766000000), "40", Map("seconds", 50, "at", 1766000000))), RaDiskCachePath("playtime"), "UTF-8-RAW")
RaSite["GetUserCompletionProgress|0"] := '{"Count":3,"Total":3,"Results":[{"GameID":11,"Title":"A"},{"GameID":40,"Title":"B"},{"GameID":41,"Title":"C"}]}'
RaSite["GetUserRecentlyPlayedGames|0"] := '[{"GameID":40,"LastPlayed":"2026-06-01 12:00:00"},{"GameID":77,"LastPlayed":"2026-05-01 08:30:00"}]'
RaSite["GetGameInfoAndUserProgress|40"] := '{"ID":40,"UserTotalPlaytime":7200}'
RaSite["GetGameInfoAndUserProgress|41"] := '{"ID":41,"UserTotalPlaytime":null}'
RaSite["GetGameInfoAndUserProgress|77"] := '{"ID":77,"UserTotalPlaytime":360}'
Sent := [], Logged := [], RaAsked := []
SendRaPlaytimes()
Equal("sync button: before any, idle and never synced", LastSent(), '{"type":"raSync","state":"idle","done":0,"total":0,"synced":0,"message":""}')
Sent := []
StartRaSync()
Check("sync button: runs to the end", WaitRaSync())
Equal("sync button: the list, the recently played list, then each game due, one at a time", JoinList(RaAsked),
    "GetUserCompletionProgress|0,GetUserRecentlyPlayedGames|0,GetGameInfoAndUserProgress|40,GetGameInfoAndUserProgress|41,GetGameInfoAndUserProgress|77")
Equal("sync button: the address, with the key in it and nowhere else", RaUrls[1], "https://retroachievements.org/API/API_GetUserCompletionProgress.php?z=Lion&y=k&u=Lion&c=500&o=0")
Equal("sync button: the recently played list, 50 a page", RaUrls[2], "https://retroachievements.org/API/API_GetUserRecentlyPlayedGames.php?z=Lion&y=k&u=Lion&c=50&o=0")
syncStates := SentOfType("raSync")
Check("sync button: says it's getting the list, then how far it's got", InStr(syncStates[1], '"state":"listing"') && InStr(syncStates[2], '"state":"running","done":0,"total":3') && InStr(syncStates[3], '"done":1,"total":3'))
Check("sync button: ends done, with when", RegExMatch(LastSent(), '^\{"type":"raSync","state":"done","done":3,"total":3,"synced":(\d{10}),"message":""\}$', &endSaid) && Integer(endSaid[1]) = ASCS_RaSyncedAt)
Equal("sync button: each time sent as it came", SentOfType("raPlaytime").Length, 3)
Equal("sync button: the list sent to the page", JoinList(RaTextSent), "completion")
syncFile := FileRead(RaDiskCachePath("playtime"), "UTF-8")
syncKept := ParseRaPlaytimes(syncFile, "Lion")
Equal("sync button: times kept, none recorded as 0, one not due left alone", syncKept["40"]["seconds"] "|" syncKept["41"]["seconds"] "|" syncKept["77"]["seconds"] "|" syncKept["11"]["at"], "7200|0|360|1766000000")
Equal("sync button: the sync kept with them", RaPlaytimesSyncedAt(syncFile, "Lion"), ASCS_RaSyncedAt)
Equal("sync button: logged", LastLogged(), "RetroAchievements sync done: 3 of 3 games asked.")
RaAsked := []
StartRaSync()
WaitRaSync()
Equal("sync button: again at once, nothing due, the list read only back to the last sync", JoinList(RaAsked), "GetUserCompletionProgress|0,GetUserRecentlyPlayedGames|0")
Check("sync button: and done", InStr(LastSent(), '"state":"done","done":0,"total":0'))
syncedBefore := ASCS_RaSyncedAt
RaSite["GetUserCompletionProgress|0"] := '{"Count":4,"Total":4,"Results":[{"GameID":11},{"GameID":40},{"GameID":41},{"GameID":42}]}'
RaSite["GetGameInfoAndUserProgress|42"] := "!HTTP 429"
StartRaSync()
WaitRaSync()
Equal("sync button: an error stops it, said with how far it got", LastSent(), '{"type":"raSync","state":"error","done":0,"total":1,"synced":' syncedBefore ',"message":"HTTP 429"}')
Equal("sync button: logged with its reason", LastLogged(), "RetroAchievements sync stopped by an error (HTTP 429): 0 of 1 games asked.")
RaSite["GetUserCompletionProgress|0"] := '{"Count":5,"Total":5,"Results":[{"GameID":11},{"GameID":40},{"GameID":41},{"GameID":43},{"GameID":44}]}'
RaSite["GetGameInfoAndUserProgress|43"] := '{"ID":43,"UserTotalPlaytime":60}'
RaSite["GetGameInfoAndUserProgress|44"] := '{"ID":44,"UserTotalPlaytime":60}'
ASCS_RaSyncGap := 400, RaAsked := []
StartRaSync()
Check("sync button: between two asks", WaitRaSync(() => IsObject(ASCS_RaSync) && ASCS_RaSync["waiting"]))
StartRaSync()
FetchRaPlaytime("11")
Equal("sync button: while it runs, another Sync now and the page's own ask wait", JoinList(RaAsked), "GetUserCompletionProgress|0,GetUserRecentlyPlayedGames|0,GetGameInfoAndUserProgress|43")
StopRaSync()
Equal("sync button: Stop between asks ends it at once", LastSent(), '{"type":"raSync","state":"stopped","done":1,"total":2,"synced":' syncedBefore ',"message":""}')
Sleep(450)
Equal("sync button: and nothing more is asked", RaAsked.Length, 3)
ASCS_RaSyncGap := 10
RaUser := ""
StartRaSync()
Equal("sync button: not set up", LastSent(), '{"type":"raSync","state":"error","done":0,"total":0,"synced":' syncedBefore ',"message":"RetroAchievements isn`'t set up"}')
RaUser := "Lion"
try DirDelete(RaDir, true)

; ------------------------------------------------------------ Steam achievements (2.22.0)
; Binary KeyValues built for the tests: KvHex([[key, value], ...]), a table as
; a nested Array, a string as type 0x01 and an integer as 0x02; KvFile adds the
; end that closes the file.
Utf8Hex(text) {
    size := StrPut(text, "UTF-8")
    bytes := Buffer(size)
    StrPut(text, bytes, "UTF-8")
    hex := ""
    Loop size - 1
        hex .= Format("{:02x}", NumGet(bytes, A_Index - 1, "UChar"))
    return hex
}
Int32Hex(number) {
    hex := ""
    Loop 4
        hex .= Format("{:02x}", (number >> (8 * (A_Index - 1))) & 0xFF)
    return hex
}
KvHex(entries) {
    hex := ""
    for pair in entries {
        if (pair[2] is Array)
            hex .= "00" Utf8Hex(pair[1]) "00" KvHex(pair[2]) "08"
        else if (Type(pair[2]) = "Integer")
            hex .= "02" Utf8Hex(pair[1]) "00" Int32Hex(pair[2])
        else
            hex .= "01" Utf8Hex(pair[1]) "00" Utf8Hex(pair[2]) "00"
    }
    return hex
}
KvFile(entries) => HexToBuffer(KvHex(entries) "08")
KvDump(table) {
    text := ""
    for key, value in table
        text .= key "=" (value is Map ? "{" KvDump(value) "}" : value) ";"
    return text
}
KvRead(data, budget := 1000000, maxEntries := 1000000) {
    reader := SteamKvReader(data, data.Size, maxEntries)
    Loop 100000
        if reader.Read(budget)
            break
    return reader
}
WriteBytes(path, data) {
    handle := FileOpen(path, "w")
    handle.RawWrite(data, data.Size)
    handle.Close()
}

; The string reader: native, and byte by byte where the bytes aren't UTF-8.
text := HexToBuffer("61626300646500")
cursor := 0
Equal("steam: a string to its NUL", ReadCStringFast(text, text.Size, &cursor) "|" cursor, "abc|4")
Equal("steam: the next string after it", ReadCStringFast(text, text.Size, &cursor) "|" cursor, "de|7")
cursor := 0
Equal("steam: a string with no NUL reads as none, to the end", ReadCStringFast(text, 3, &cursor) "|" cursor, "|3")

; The reader: every type, both ends, and a file read in slices as in one go.
kinds := HexToBuffer("01730061626300" "026900feffffff" "0366000000c03f" "04700007000000" "06630001020304"
    . "077500ffffffffffffffff" "0a6c00feffffffffffffff" "007400" "016b007600" "08" "0b")
reader := KvRead(kinds)
Check("steam: every type reads", !reader.damaged)
Equal("steam: string, int32, float, pointer, color", reader.root["s"] "|" reader.root["i"] "|" reader.root["f"] "|" reader.root["p"] "|" reader.root["c"], "abc|-2|1.5|7|67305985")
Equal("steam: uint64 and int64", reader.root["u"] "|" reader.root["l"], "-1|-2")
Equal("steam: a table, and 0x0B ends the file", reader.root["t"]["k"], "v")
Equal("steam: keys keep their case", reader.root.Has("S"), false)
whole := KvDump(KvRead(kinds).root)
Equal("steam: read 1 entry a slice, the same as in one go", KvDump(KvRead(kinds, 1).root), whole)
sliced := SteamKvReader(kinds, kinds.Size)
Equal("steam: a slice that doesn't reach the end says so", sliced.Read(2) "|" sliced.done, "0|0")
Equal("steam: an empty file is read, and holds nothing", KvRead(Buffer(0)).damaged "|" KvRead(Buffer(0)).root.Count, "0|0")
for name, hex in Map("an unknown type", "05610000" "08", "a key with no NUL", "016b", "a number past the end", "026b000100",
        "a string past the end", "016b00616263", "a table still open", "0074000161006200")
    Check("steam: damaged by " name, KvRead(HexToBuffer(hex)).damaged)
deep := "", deepEnd := ""
Loop 63
    deep .= "006100", deepEnd .= "08"
Check("steam: 63 tables deep is read", !KvRead(HexToBuffer(deep deepEnd "08")).damaged)
Check("steam: 64 deep is damaged", KvRead(HexToBuffer(deep "006100" deepEnd "08" "08")).damaged)
Check("steam: more entries than allowed is damaged", KvRead(KvFile([["a", 1], ["b", 2], ["c", 3]]), 100, 2).damaged)
Check("steam: as many as allowed isn't", !KvRead(KvFile([["a", 1], ["b", 2]]), 100, 2).damaged)
badText := KvRead(HexToBuffer("016b0041ff4200" "016e004f4b00" "08"))
Equal("steam: bytes that aren't UTF-8 are read byte by byte, and the next entry follows", badText.damaged "|" StrLen(badText.root["k"]) "|" badText.root["n"], "0|3|OK")

; A schema and its unlocks, as Steam writes them.
hexIcon := "0123456789abcdef0123456789abcdef01234567.jpg"
steamSchema := [["100", [["gamename", "Test Quest"], ["version", "3"], ["stats", [
    ["1", [["type", "ACHIEVEMENTS"], ["id", 1], ["bits", [
        ["0", [["name", "FIRST"], ["display", [["name", [["french", "Premiers pas"], ["english", "First Steps"]]],
            ["desc", [["english", "Finish the`ttutorial"]]], ["hidden", 0], ["icon", hexIcon], ["icon_gray", "fedcba9876543210fedcba9876543210fedcba98.jpg"]]]]],
        ["10", [["name", "TENTH"], ["display", [["name", "Plain Name"], ["desc", "Plain desc"], ["hidden", 1],
            ["icon", "ep1_old_style.jpg"], ["icon_gray", "..\escape.jpg"]]]]],
        ["2", [["name", "KILLS"], ["display", [["name", [["french", "Seulement"]]]]],
            ["progress", [["min_val", 0], ["max_val", 50], ["value", [["operation", "statvalue"], ["operand1", "Kills"]]]]]]],
        ["3", [["name", "BADPROGRESS"], ["bit", 5], ["display", [["name", [["english", "Counted Wrong"]]]]],
            ["progress", [["min_val", 0], ["max_val", 9], ["value", [["operation", "statvalue"], ["operand1", "Nothing"]]]]]]],
        ["4", "not a table"],
        ["40", [["name", "TOOFAR"]]]]]]],
    ["3", [["type", "INT"], ["name", "Kills"], ["min", 0]]],
    ["2", [["type", "4"], ["bits", [
        ["0", [["name", "SECOND_STAT"], ["display", [["name", [["english", "Other Stat"]]]]]]],
        ["1", [["name", "SAME_BIT"], ["bit", 0]]]]]]],
    ["x", [["bits", [["0", [["name", "NOT_A_STAT"]]]]]]]]]]]]
steamUnlocks := [["cache", [["crc", 123], ["PendingChanges", 0],
    ["1", [["data", 1 | 32 | 1024 | 1048576], ["AchievementTimes", [["0", 1700000000], ["5", 1700000500], ["10", 1700000100], ["20", 1700000900]]]]],
    ["2", [["data", 0]]],
    ["3", [["data", 37]]]]]]
schema := SteamSchemaAchievements(KvRead(KvFile(steamSchema)).root, 100)
keys := ""
for item in schema["achievements"]
    keys .= item["key"] "@" item["stat"] ":" item["bit"] " "
Equal("steam: achievements in Steam's order, by stat then bit, numerically", keys, "FIRST@1:0 KILLS@1:2 BADPROGRESS@1:5 TENTH@1:10 SECOND_STAT@2:0 ")
Equal("steam: the game's name", schema["title"], "Test Quest")
first := schema["achievements"][1], kills := schema["achievements"][2], tenth := schema["achievements"][4]
Equal("steam: English, whatever the order of languages", first["name"], "First Steps")
Equal("steam: a description as one line", first["desc"], "Finish the tutorial")
Equal("steam: the first language when there's no English", kills["name"], "Seulement")
Equal("steam: a name kept as plain text", tenth["name"] "|" tenth["desc"], "Plain Name|Plain desc")
Equal("steam: hidden", first["hidden"] "|" tenth["hidden"], "0|1")
Equal("steam: icons by file name, an older game's named too", first["icon"] "|" tenth["icon"], hexIcon "|ep1_old_style.jpg")
Equal("steam: an icon name that's a path is left out", tenth["gray"], "")
Equal("steam: progress toward the game's own stat", kills["progress"]["stat"] "|" kills["progress"]["min"] "|" kills["progress"]["max"], "3|0|50")
Equal("steam: progress toward a stat it doesn't have is left out", schema["achievements"][3]["progress"], 0)
Equal("steam: a schema for another app holds nothing", SteamSchemaAchievements(KvRead(KvFile(steamSchema)).root, 200)["achievements"].Length, 0)
game := SteamAchievementsWithUnlocks(schema, SteamUserStats(KvRead(KvFile(steamUnlocks)).root))
Equal("steam: possible, unlocked and the newest, a bit with no achievement left out", game["possible"] "|" game["unlocked"] "|" game["newest"], "5|3|1700000500")
Equal("steam: what's unlocked, and when", first["unlocked"] "|" first["time"] "|" kills["unlocked"] "|" tenth["time"], "1|1700000000|0|1700000100")
Equal("steam: the count toward one", kills["now"], 37)
newest := ""
for item in SteamNewestUnlocks(game["achievements"], 2)
    newest .= item["key"] " "
Equal("steam: the newest unlocks, newest first", newest, "BADPROGRESS TENTH ")
everything := SteamAchievementsWithUnlocks(SteamSchemaAchievements(KvRead(KvFile(steamSchema)).root, 100),
    SteamUserStats(KvRead(KvFile([["cache", [["1", [["data", -1]]]]]])).root))
Equal("steam: data -1 is every bit, unlocked with no time kept", everything["unlocked"] "|" everything["newest"] "|" everything["achievements"][1]["time"], "4|0|0")
Equal("steam: no unlocks file, nothing unlocked", SteamAchievementsWithUnlocks(SteamSchemaAchievements(KvRead(KvFile(steamSchema)).root, 100), Map())["unlocked"], 0)

; What's kept, and the page's summary and list.
recent := []
for item in SteamNewestUnlocks(game["achievements"], 12)
    recent.Push(Map("time", item["time"], "icon", item["icon"], "name", item["name"]))
keptGames := Map("100", Map("schemaStamp", "20261222120000/5000", "userStamp", "missing", "possible", 5, "unlocked", 3, "newest", 1700000500, "recent", recent),
    "7", Map("schemaStamp", "20261222120000/10", "userStamp", "20261222120001/20", "possible", 0, "unlocked", 0, "newest", 0, "recent", []))
keptText := SteamAchievementsText("42", keptGames)
Equal("steam: what's kept, read back", SteamAchievementsText("42", ParseSteamAchievementsText(keptText, "42")), keptText)
Equal("steam: another account's isn't read", ParseSteamAchievementsText(keptText, "43").Count, 0)
for name, line in Map("a stamp that isn't one", "game`t9`tyesterday`tmissing`t1`t0`t0", "more unlocked than possible", "game`t9`tmissing`tmissing`t1`t2`t0",
        "an app id that isn't one", "game`t9a`tmissing`tmissing`t1`t0`t0", "a field short", "game`t9`tmissing`tmissing`t1`t0")
    Equal("steam: kept line left out: " name, ParseSteamAchievementsText("maestro steam achievements 1`t42`n" line "`n", "42").Count, 0)
for name, line in Map("an icon that's a path", "unlock`t9`t5`t..\x.jpg`tName", "a name too long", "unlock`t9`t5`t-`t" StrReplace(Format("{:161}", ""), " ", "n"),
        "a game not kept", "unlock`t8`t5`t-`tName")
    Equal("steam: kept unlock left out: " name, ParseSteamAchievementsText("maestro steam achievements 1`t42`ngame`t9`tmissing`tmissing`t1`t1`t5`n" line "`n", "42")["9"]["recent"].Length, 0)
summary := SteamAchievementsJson(keptGames, 1700001000)
Equal("steam: the summary, games with achievements and the newest unlocks", summary,
    '{"type":"steamAchievements","state":"ok","games":{"st:100":[5,3,1700000500]},"recent":[["st:100",1700000500,"Counted Wrong",""],'
    . '["st:100",1700000100,"Plain Name","ep1_old_style.jpg"],["st:100",1700000000,"First Steps","' hexIcon '"]],"at":1700001000}')
list := SteamGameJson("100", game, 1700002000)
Check("steam: the list starts with the game", InStr(list, '{"type":"steamGame","id":"st:100","title":"Test Quest","updated":1700002000,"achievements":[{"key":"FIRST","name":"First Steps"') = 1)
Check("steam: a locked achievement counted toward", InStr(list, '{"key":"KILLS","name":"Seulement","desc":"","hidden":false,"icon":"","gray":"","unlocked":false,"time":0,"progress":[37,50]}'))
Check("steam: a hidden one, unlocked", InStr(list, '"name":"Plain Name","desc":"Plain desc","hidden":true,"icon":"ep1_old_style.jpg","gray":"","unlocked":true,"time":1700000100}'))

; The feature, on a Steam folder of the tests' own: a game in the library with
; its two files, one in the library with none, and another account's unlocks.
try DirDelete(SteamRoot, true)
DirCreate(SteamRoot "\appcache\stats")
statsDir := SteamRoot "\appcache\stats"
WriteBytes(statsDir "\UserGameStatsSchema_100.bin", KvFile(steamSchema))
WriteBytes(statsDir "\UserGameStats_42_100.bin", KvFile(steamUnlocks))
WriteBytes(statsDir "\UserGameStats_99_100.bin", KvFile([["cache", [["1", [["data", -1]]]]]]))
ASCS_GameIndex := Map("st:100", Map(), "st:200", Map(), "ra:5", Map())
ASCS_SteamAch := 0, ASCS_SteamAchSlice := 3    ; a file read over many ticks
Sent := []
SendSteamAchievements("")
Check("steam: the first look ends", WaitSteamWork())
summaries := SentOfType("steamAchievements")
Equal("steam: nothing kept yet, so one summary, once read", summaries.Length, 1)
Check("steam: the game's count, this account's unlocks", summaries.Length && InStr(summaries[1], '"games":{"st:100":[5,3,1700000500]}'))
kept := FileExist(ASCS_SteamAchFile) ? FileRead(ASCS_SteamAchFile, "UTF-8") : ""
Check("steam: kept with the files' stamps", InStr(kept, "game`t100`t" FileStamp(statsDir "\UserGameStatsSchema_100.bin") "`t" FileStamp(statsDir "\UserGameStats_42_100.bin") "`t5`t3`t1700000500`n"))
Equal("steam: a game Steam has no list for isn't kept", InStr(kept, "game`t200"), 0)
Sent := []
SendSteamAchievements("refresh")
WaitSteamWork()
Equal("steam: unchanged, the kept summary alone is sent", SentOfType("steamAchievements").Length, 1)
ASCS_SteamAch := 0
Sent := []
SendSteamAchievements("")
Check("steam: a new session sends what was kept, at once", Sent.Length && InStr(Sent[1], '"st:100":[5,3,1700000500]'))
WaitSteamWork()
; Asked before the library is built: an empty summary, then the build fills it.
FileDelete(ASCS_SteamAchFile)
ASCS_SteamAch := 0, ASCS_GameIndex := Map()
Sent := []
SendSteamAchievements("")
WaitSteamWork()
Check("steam: asked before the library, an empty summary is still sent", SentOfType("steamAchievements").Length = 1 && InStr(LastSent(), '"games":{}'))
; Just after start-up the page shows games from its kept list before the
; library is built: a list asked for then waits for the build, not refused.
Sent := []
SendSteamGame("100")
Equal("steam: a list asked for before the library is built waits", Sent.Length, 0)
ASCS_GameIndex := Map("st:100", Map(), "st:200", Map(), "ra:5", Map())
SteamAchievementsLibraryBuilt()
WaitSteamWork()
Check("steam: once the library is built, its games are read", InStr(LastSent(), '"st:100":[5,3,1700000500]'))
Check("steam: and the list asked for meanwhile is sent", SentOfType("steamGame").Length = 1 && InStr(SentOfType("steamGame")[1], '"id":"st:100","title":"Test Quest"'))
Equal("steam: nothing is left waiting", ASCS_SteamAch["waiting"].Length, 0)
Sent := []
SendSteamGame("100")
Check("steam: one game's list is read", WaitSteamWork())
lists := SentOfType("steamGame")
Check("steam: its list is sent, as of its unlocks file", lists.Length = 1 && InStr(lists[1], '"id":"st:100","title":"Test Quest","updated":' SteamFileUnix(statsDir "\UserGameStats_42_100.bin") ','))
Sent := []
SendSteamGame("300")
Equal("steam: a game not in the library isn't read", LastSent(), '{"type":"steamGame","id":"st:300","error":"This game isn`'t in the library."}')
SendSteamGame("200")
WaitSteamWork()
Equal("steam: a library game Steam has no list for", LastSent(), '{"type":"steamGame","id":"st:200","error":"Steam has no achievements on this PC for this game."}')
; While the game runs: its unlocks change, and the summary and its open list follow.
Sent := []
CheckSteamAchievementsLive("100")
Equal("steam: unchanged unlocks, nothing read", ASCS_SteamAch["busy"] "|" Sent.Length, "0|0")
steamUnlocks[1][2][4] := ["2", [["data", 1], ["AchievementTimes", [["0", 1700000200]]]]]
WriteBytes(statsDir "\UserGameStats_42_100.bin", KvFile(steamUnlocks))
CheckSteamAchievementsLive("100")
WaitSteamWork()
Check("steam: changed unlocks, the summary follows", SentOfType("steamAchievements").Length = 1 && InStr(SentOfType("steamAchievements")[1], '"st:100":[5,4,1700000500]'))
Check("steam: and so does the list the page has", SentOfType("steamGame").Length = 1 && InStr(SentOfType("steamGame")[1], '"key":"SECOND_STAT"'))
CheckSteamAchievementsLive("999")
Equal("steam: a game not kept isn't looked at", ASCS_SteamAch["busy"], false)
; A damaged list: logged, kept as none so it isn't read again, and out of the summary.
WriteBytes(statsDir "\UserGameStatsSchema_100.bin", HexToBuffer("007300016b00"))
Sent := [], Logged := []
SendSteamAchievements("")
WaitSteamWork()
Check("steam: a damaged list is logged", InStr(LastLogged(), "app 100's files couldn't be read"))
Check("steam: and left out of the summary", InStr(LastSent(), '"games":{}'))
Check("steam: and kept as none", InStr(FileRead(ASCS_SteamAchFile, "UTF-8"), "game`t100`t" FileStamp(statsDir "\UserGameStatsSchema_100.bin") "`t" FileStamp(statsDir "\UserGameStats_42_100.bin") "`t0`t0`t0"))
DirDelete(statsDir, true)
SendSteamAchievements("")
Equal("steam: no stats folder, no Steam achievements", LastSent(), '{"type":"steamAchievements","state":"none"}')
ASCS_SteamAch := 0, ASCS_SteamAchSlice := 2500
try DirDelete(SteamRoot, true)

SameBytes(a, b) {
    if (a.Size != b.Size)
        return false
    loop a.Size
        if (NumGet(a, A_Index - 1, "UChar") != NumGet(b, A_Index - 1, "UChar"))
            return false
    return true
}

report := "PASS " Passed " FAIL " Failures.Length "`n"
for failure in Failures
    report .= "FAIL: " failure "`n"
try FileDelete(ResultsPath)
FileAppend(report, ResultsPath, "UTF-8")
ExitApp(Failures.Length ? 1 : 0)
