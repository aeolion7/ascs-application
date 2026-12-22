<#
    Runs Maestro's automated checks:
      * core     tests\core.tests.ahk — lib\ASCS.Core.ahk (validators, workspace matching, search, activity),
                 (2.14.2) lib\features\SavedItems.ahk on a folder of its own in %TEMP%, and (2.20.0)
                 lib\features\RaTimes.ahk, Sync now included, with RetroAchievements' site stood in
      * printer  (2.15.0) tests\printer.tests.py — the Printer module's helper, with a stand-in for the printer
      * radicale (2.18.0) tests\radicale.tests.ps1 — the calendar account's renaming, the iPhone's pairing,
                 and a real server on 127.0.0.1:5241 started as Maestro starts the iPhone's
      * timers   no timer is set both repeating and one-shot
      * startup  hotkeys wait for the window, the start notices, the daily backup waits for start-up,
                 and no script keeps a key history
      * chords   tests\chords.tests.ps1 (2.14.4) — Super chords pressed as a keyboard presses them,
                 with two key codes no keyboard has standing in for Super and a letter
      * webview  (2.14.1) the WebView stays a page: no host objects or DevTools, WebViewToo's folder
                 mapping dropped, navigation and messages only from Maestro's page, each page's CSP;
                 (2.20.0) permissions refused, downloads canceled, form filling and file drops off
      * frontend tests\frontend.tests.html — the frontend modules' pure logic, in headless Edge
      * smoke    tests\smoke.js (1.9.0) — the real page, every module and stylesheet, with a stand-in
                 for WebView2: every view opens without script errors, every message it sends is
                 in ASCS.ahk's allowlist, and (2.2.0) loading shapes, motion and the seven type sizes
      * noframes (2.14.5) the smoke page again, with animation frames that never come, so no check
                 passes only when a frame happens to come before a timer
      * cli     tests\cli.tests.ps1 — the maestro command, against throwaway repositories
    None of them touches the running Maestro or the data folder; the chords suite's two key
    codes go to the window in front, which ignores them.
    Usage:  pwsh -File tests\run-tests.ps1      Exit code 0 when everything passes.
#>
$ErrorActionPreference = "Stop"
$root = Split-Path $PSScriptRoot -Parent
$work = Join-Path ([IO.Path]::GetTempPath()) "ascs-tests"
New-Item -ItemType Directory -Force $work | Out-Null
$failed = $false

function Show-Result([string]$Suite, [string]$Text) {
    $first = ($Text -split "`n")[0]
    if ($first -match '^PASS (\d+) FAIL (\d+)') {
        $color = if ([int]$Matches[2] -eq 0) { "Green" } else { "Red" }
        Write-Host ("{0,-10} {1}" -f $Suite, $first) -ForegroundColor $color
        ($Text -split "`n" | Select-Object -Skip 1 | Where-Object { $_ }) | ForEach-Object { Write-Host "  $_" -ForegroundColor Red }
        return [int]$Matches[2] -eq 0
    }
    Write-Host "$Suite did not report results." -ForegroundColor Red
    if ($Text) { Write-Host $Text }
    return $false
}

# --- AutoHotkey core tests
$ahk = @(
    "$env:ProgramFiles\AutoHotkey\v2\AutoHotkey64.exe",
    "$env:ProgramFiles\AutoHotkey\AutoHotkey64.exe"
) | Where-Object { Test-Path $_ } | Select-Object -First 1
if (-not $ahk) { throw "AutoHotkey v2 (64-bit) was not found." }
$coreResults = Join-Path $work "core.txt"
$coreOutput = Join-Path $work "core.out"
Remove-Item $coreResults, $coreOutput -ErrorAction SilentlyContinue
$process = Start-Process $ahk -ArgumentList "/ErrorStdOut=UTF-8", "`"$root\tests\core.tests.ahk`"", "`"$coreResults`"" `
    -RedirectStandardOutput $coreOutput -PassThru -NoNewWindow
if (-not $process.WaitForExit(30000)) { $process.Kill(); throw "AutoHotkey tests timed out (a dialog may be open)." }
$warnings = if (Test-Path $coreOutput) { (Get-Content $coreOutput -Raw) } else { "" }
if ($warnings) { Write-Host "AutoHotkey output:`n$warnings" -ForegroundColor Yellow; $failed = $true }
$text = if (Test-Path $coreResults) { Get-Content $coreResults -Raw -Encoding utf8 } else { "" }
if (-not (Show-Result "core" $text)) { $failed = $true }

# --- 2.15.0: the Printer module's helper, lib\printer_status.py, on the Python Maestro
# runs it with: the one the calendar server's venv was made from, else the newest in
# %LOCALAPPDATA%\Python. No network: its connection is a stand-in.
$python = $null
foreach ($data in (Join-Path $root "data"), (Join-Path (Split-Path $root -Parent) "data")) {
    $venvConfig = Join-Path $data "radicale\venv\pyvenv.cfg"
    if ($python -or -not (Test-Path $venvConfig)) { continue }
    $pythonHome = [regex]::Match((Get-Content $venvConfig -Raw), '(?m)^\s*home\s*=\s*(.+?)\s*$').Groups[1].Value
    if ($pythonHome -and (Test-Path (Join-Path $pythonHome "python.exe"))) { $python = Join-Path $pythonHome "python.exe" }
}
if (-not $python) {
    $python = Get-ChildItem "$env:LOCALAPPDATA\Python" -Directory -Filter "pythoncore-3.*-64" -ErrorAction SilentlyContinue |
        Where-Object { Test-Path (Join-Path $_.FullName "python.exe") } |
        Sort-Object { [version]($_.Name -replace '^pythoncore-|-64$', '') } | Select-Object -Last 1 | ForEach-Object { Join-Path $_.FullName "python.exe" }
}
$text = if ($python) { (& $python -I -B (Join-Path $PSScriptRoot "printer.tests.py") 2>&1 | ForEach-Object { "$_" }) -join "`n" } else { "Python was not found (the Printer module needs it)." }
if (-not (Show-Result "printer" $text)) { $failed = $true }

# --- 2.18.0: the calendar server's scripts and the iPhone's server, on folders and a port of their own
$text = (& pwsh -NoProfile -File (Join-Path $PSScriptRoot "radicale.tests.ps1") 2>&1 | ForEach-Object { "$_" }) -join "`n"
if (-not (Show-Result "radicale" $text)) { $failed = $true }
# --- A timer is either repeating or one-shot. SetTimer with a negative period
# replaces a repeating timer of the same function, which silently stopped System's
# readings for every release up to 2.0.0. Each call is read whole, past strings and
# nested parentheses (2.14.2: a period such as `delay ? -delay : 0` went unread, so
# its timer went unchecked). A period of 0 stops a timer, one with a leading minus
# runs it once and any other repeats; each branch of `a ? b : c` counts. A bound or
# arrow function is a new timer at each call, so only named functions are compared,
# and a callback or period the check can't read fails rather than being skipped.

# The parts of some AutoHotkey code split at a character outside strings and brackets.
function Split-AhkCode([string]$Code, [char]$At) {
    $depth = 0; $quote = ''; $from = 0
    for ($i = 0; $i -lt $Code.Length; $i++) {
        $c = $Code[$i]
        if ($quote) { if ($c -eq '`') { $i++ } elseif ($c -eq $quote) { $quote = '' } }
        elseif ($c -eq '"' -or $c -eq "'") { $quote = [string]$c }
        elseif ('([{'.Contains($c)) { $depth++ }
        elseif (')]}'.Contains($c)) { $depth-- }
        elseif ($c -eq $At -and $depth -eq 0) { $Code.Substring($from, $i - $from).Trim(); $from = $i + 1 }
    }
    $Code.Substring($from).Trim()
}

# Each SetTimer call's arguments, one array per call.
function Get-SetTimerArguments([string]$Code) {
    foreach ($call in [regex]::Matches($Code, '(?<![\w.])SetTimer\(')) {
        $from = $call.Index + $call.Length; $depth = 1; $quote = ''
        for ($i = $from; $i -lt $Code.Length; $i++) {
            $c = $Code[$i]
            if ($quote) { if ($c -eq '`') { $i++ } elseif ($c -eq $quote) { $quote = '' } }
            elseif ($c -eq '"' -or $c -eq "'") { $quote = [string]$c }
            elseif ($c -eq '(') { $depth++ }
            elseif ($c -eq ')') { $depth--; if (-not $depth) { break } }
        }
        , @(Split-AhkCode $Code.Substring($from, $i - $from) ',')
    }
}

# What a period does, per branch: off, once or repeat, or "" for one that can't be read.
function Get-TimerKinds([string]$Period) {
    $branches = @(Split-AhkCode $Period '?')
    $values = if ($branches.Count -eq 1) { @($Period) } elseif ($branches.Count -eq 2) { @(Split-AhkCode $branches[1] ':') } else { @() }
    if (-not $values.Count -or ($branches.Count -eq 2 -and $values.Count -ne 2)) { return "" }
    foreach ($value in $values) {
        if ($value -eq "0") { "off" }
        elseif ($value -match '^-') { "once" }
        elseif ($value -match '^(\d+|[A-Za-z_]\w*(\(.*\))?)$') { "repeat" }
        else { "" }
    }
}

# Which named timers some AutoHotkey code sets, and how; and the calls it can't read.
function Measure-TimerUses([string[]]$Codes) {
    $uses = @{}; $unread = [Collections.Generic.List[string]]::new()
    foreach ($code in $Codes) {
        foreach ($arguments in Get-SetTimerArguments $code) {
            $callback = $arguments[0]
            $branches = @(Split-AhkCode $callback '?')
            $picked = if ($branches.Count -eq 2) { @(Split-AhkCode $branches[1] ':') } else { @() }
            if ($callback -match '^\w+$') { $names = @($callback) }
            elseif ($picked.Count -eq 2 -and @($picked -match '^\w+$').Count -eq 2) { $names = $picked }
            elseif ($callback -match '\.Bind\(|=>') { continue }
            else { $names = @() }
            # With no period given, a new timer repeats every 250 ms.
            $kinds = if ($arguments.Count -ge 2) { @(Get-TimerKinds $arguments[1]) } else { @("repeat") }
            if (-not $names.Count -or $kinds -contains "") { $unread.Add("SetTimer($($arguments -join ', '))"); continue }
            foreach ($name in $names) {
                foreach ($kind in $kinds | Where-Object { $_ -ne "off" }) {
                    if (-not $uses.ContainsKey($name)) { $uses[$name] = [Collections.Generic.HashSet[string]]::new() }
                    [void]$uses[$name].Add($kind)
                }
            }
        }
    }
    [pscustomobject]@{ Uses = $uses; Mixed = @($uses.Keys | Where-Object { $uses[$_].Count -gt 1 } | Sort-Object); Unread = $unread.ToArray() }
}

$sources = @(Join-Path $root "ASCS.ahk") + @(Get-ChildItem (Join-Path $root "lib\features") -Filter *.ahk | ForEach-Object FullName)
$timers = Measure-TimerUses @($sources | ForEach-Object { Get-Content $_ -Raw -Encoding utf8 })
# The check tries itself on a sample: two timers set both ways behind expressions, a
# callback that picks one of two names, a string holding a comma and a parenthesis,
# and one period it can't read.
$sample = Measure-TimerUses @(@'
SetTimer(Tick, 1000)
SetTimer(Tick, wait ? -wait : 0)
SetTimer(Beat, -Max(1, seconds * 1000))
SetTimer(Beat, 500)
SetTimer(Calm, on ? 60000 : 0)
SetTimer(ready ? Left : Right, -1)
SetTimer(Show.Bind("a, b (c"), -1)
SetTimer(() => MsgBox("x: y ? z"), -1)
SetTimer(Odd, delay ?? 5)
'@)
$sampleRead = ($sample.Mixed -join ",") -eq "Beat,Tick" -and $sample.Uses.Count -eq 5 -and $sample.Unread.Count -eq 1
$report = @("PASS $($timers.Uses.Count - $timers.Mixed.Count) FAIL $($timers.Mixed.Count + $timers.Unread.Count + [int](-not $sampleRead))") +
    @($timers.Mixed | ForEach-Object { "FAIL: $_ is set both repeating and one-shot" }) +
    @($timers.Unread | ForEach-Object { "FAIL: can't tell what this timer runs or how often: $_" }) +
    @(if (-not $sampleRead) { "FAIL: the check misread its own sample" })
if (-not (Show-Result "timers" ($report -join "`n"))) { $failed = $true }

# --- Hotkeys wait for the window. A hotkey can run while the start-up code is
# still waiting on WebView2, and Super reached for a window that wasn't there yet.
$main = Get-Content (Join-Path $root "ASCS.ahk") -Raw -Encoding utf8
$keys = Get-Content (Join-Path $root "lib\features\SuperKey.ahk") -Raw -Encoding utf8
# A function written at the start of a line, to the brace that closes it there.
function Get-FunctionBody([string]$text, [string]$name) { return [regex]::Match($text, "(?ms)^$name\(.*?^\}").Value }
$launcher = Get-Content (Join-Path $root "ASCS.Launcher.ahk") -Raw -Encoding utf8
$launching = Get-Content (Join-Path $root "lib\features\Launcher.ahk") -Raw -Encoding utf8
$routines = Get-Content (Join-Path $root "lib\features\Routines.ahk") -Raw -Encoding utf8
$notesFeature = Get-Content (Join-Path $root "lib\features\Notes.ahk") -Raw -Encoding utf8
# 2.16.0: a notice and never a dialog, for a routine's step or a key's.
function Test-NoticeNotDialog([string]$body) {
    return $body -notmatch 'MsgBox\(' -and $body -match 'ShowNotice\('
}
$keyHistory = [regex]::Match($main, '(?m)^KeyHistory\((\d+)\)').Groups[1].Value
$readsPriorKey = ($main -match 'A_PriorKey') -or @(Get-ChildItem -LiteralPath (Join-Path $root "lib") -Filter *.ahk -Recurse | Where-Object { (Get-Content -LiteralPath $_.FullName -Raw -Encoding utf8) -match 'A_PriorKey' }).Count -gt 0
# 2.14.3: every Super chord, written or registered as Maestro runs, waits on
# SuperChordAllowed, so a hook that still believes Super is held can't turn letters into chords.
# 2.14.4: all but one, on a key code no keyboard has, ahead of the rest, which keeps
# Super a chord key as it goes down (the chords suite shows why).
$hotIf = ''; $unguardedChords = @(); $guardedReload = $false; $keepers = @(); $guardedSeen = $false
foreach ($line in ($keys -split "`r?`n")) {
    if ($line -match '^#HotIf\b\s*(.*)$') { $hotIf = $Matches[1].Trim() }
    elseif ($line -match '^F24 & vk9[7-9a-fA-F]::return\s*$' -and $hotIf -eq '' -and -not $guardedSeen) { $keepers += $line }
    elseif ($line -match '^F24 & .*::' -and $hotIf -ne 'SuperChordAllowed()') { $unguardedChords += $line }
    elseif ($line -match '^F24 & .*::') { $guardedSeen = $true }
    elseif ($line -match '^\$\^!\+a::' -and $hotIf -ne '') { $guardedReload = $true }
}
$registering = @([regex]::Matches($keys, '(?ms)^\w+\([^\r\n]*\) \{\r?\n.*?^\}') | Where-Object { $_.Value.Contains('"F24 & "') } | ForEach-Object { $_.Value })
$unguardedRegistering = @($registering | Where-Object {
    $guard = $_.IndexOf('HotIf(SuperChordAllowed)')
    $guard -lt 0 -or $guard -gt $_.IndexOf('"F24 & "') -or $_.LastIndexOf('HotIf()') -lt $_.LastIndexOf('"F24 & "')
})
$checks = [ordered]@{
    "hotkeys are suspended before the window is made" = ($main.IndexOf("Suspend(true)") -ge 0 -and $main.IndexOf("Suspend(true)") -lt $main.IndexOf("ASCS_App := WebViewGui("))
    "and come back once it exists" = ($main.IndexOf("Suspend(false)") -gt $main.IndexOf("ASCS_App := WebViewGui("))
    "Super still answers while starting" = ($keys -match '(?s)#SuspendExempt\s*~F24::')
    "and doesn't reach for a missing window" = ($main -match '(?s)ToggleCommandCenter\(\) \{.*?IsObject\(ASCS_App\).*?ASCS_App\.Hwnd')
    "nor does System's visibility check, which runs while starting" = ($main -match '(?s)IsDashboardWindowVisible\(\) \{.*?IsObject\(ASCS_App\).*?ASCS_App\.Hwnd')
    "only Super and reload are exempt" = ([regex]::Matches($keys, '(?m)^#SuspendExempt\s*$').Count -eq 2 -and [regex]::Matches($main, '(?m)^#SuspendExempt').Count -eq 0)
    "or open blank while the page loads" = ($main -match '(?s)ToggleCommandCenter\(\) \{.*?!ASCS_PageReady.*?ASCS_App\.Hwnd')
    "every start says it's tuning up, before WebView2" = ($main.IndexOf('ShowNotice("Maestro is tuning up') -ge 0 -and $main.IndexOf('ShowNotice("Maestro is tuning up') -lt $main.IndexOf("ASCS_App := WebViewGui(") -and $main -notmatch 'A_Args\[1\] = "--starting"')
    "Maestro says when it's ready" = ($main -match 'ShowNotice\("Maestro is ready\."\)')
    "the daily backup waits for start-up to finish" = ((Get-Content (Join-Path $root "lib\features\Backups.ahk") -Raw -Encoding utf8) -match '(?s)CheckBackupDue\(\*\) \{.*?BackupWaitsForStart\(A_TickCount - ASCS_StartedAt\).*?RunBackup\(\)')
    # 2.14.1: the minute check runs only while backups are on, and a reminder is looked at when due.
    "the backup check runs only while backups are on, and saving starts or stops it" = ((Get-Content (Join-Path $root "lib\features\Backups.ahk") -Raw -Encoding utf8) -match '(?s)StartBackupSchedule\(\) \{[^}]*SetTimer\(CheckBackupDue, ASCS_BackupsEnabled && !BackupsOff\(\) \? 60000 : 0\).*?SaveBackupSettings\(content\) \{.*?ASCS_BackupsEnabled := enabled.*?StartBackupSchedule\(\)' -and $main.IndexOf("LoadBackupSettings()") -lt $main.IndexOf("StartBackupSchedule()   ;"))
    # 2.20.0: PowerShell 7 from where only Windows and administrators can write, and https alone.
    "the backup starts PowerShell through FindPowerShell, never from the PATH" = ((Get-Content (Join-Path $root "lib\features\Backups.ahk") -Raw -Encoding utf8) -match '(?s)RunBackup\(\) \{.*?pwsh := FindPowerShell\(\)\s+if \(pwsh = ""\) \{.*?Run\(''"'' pwsh ''" -NoLogo' -and (Get-Content (Join-Path $root "lib\features\Backups.ahk") -Raw -Encoding utf8) -notmatch 'Run(Wait)?\(\s*["'']pwsh')
    "a web request goes only to an https address" = ((Get-Content (Join-Path $root "lib\features\Games.ahk") -Raw -Encoding utf8) -match '(?s)HttpGetAsync\([^)]*\) \{[^}]*?try \{\s+if !IsHttpsUrl\(url\)\s+throw [^\r\n]+\s+request := ComObject\("WinHttp\.WinHttpRequest\.5\.1"\)')
    "reminders are looked at when one is due, not every 15 s" = ((Get-Content (Join-Path $root "lib\features\Calendar.ahk") -Raw -Encoding utf8) -match '(?s)SetCalendarReminders\(content\) \{[^}]*ScheduleCalendarReminders\(now\).*?FireCalendarReminders\(\) \{.*?ScheduleCalendarReminders\(now\)\s*\}' -and (Get-Content (Join-Path $root "lib\features\Calendar.ahk") -Raw -Encoding utf8) -notmatch 'SetTimer\(FireCalendarReminders, [^)]*15000')
    "the launcher uses the toast, not a tooltip" = ((Get-Content (Join-Path $root "ASCS.Launcher.ahk") -Raw -Encoding utf8) -notmatch 'ToolTip\(')
    # 2.13.0: the keyboard hook sees every key, so key history stays as short as it can.
    # 2.13.1: a Super tap reads A_PriorKey, which is blank with fewer than two events
    # (2.13.0's none left the tap doing nothing). The launcher reads no prior key.
    "Maestro keeps at most two key events" = ($keyHistory -match '^\d+$' -and [int]$keyHistory -le 2)
    "but the two a Super tap needs" = (-not $readsPriorKey -or ($keyHistory -match '^\d+$' -and [int]$keyHistory -ge 2))
    "the launcher keeps none" = ($launcher -match '(?m)^KeyHistory\(0\)' -and $launcher -notmatch 'A_PriorKey')
    "every Super chord written out waits on SuperChordAllowed" = ([regex]::Matches($keys, '(?m)^F24 & ').Count -gt 0 -and $unguardedChords.Count -eq 0)
    "but one, on a key code no keyboard has, ahead of the rest" = ($keepers.Count -eq 1)
    "and so does every one registered as Maestro runs" = ($registering.Count -ge 2 -and $unguardedRegistering.Count -eq 0)
    "but the reload keys don't" = (-not $guardedReload)
    "which asks Windows whether Super is down" = ($keys -match '(?s)SuperChordAllowed\(\*\) \{.*?GetKeyState\("F24"\).*?SuperChordRefusal\(')
    # 2.14.5: an arrangement is written once, not key by key (IniWrite rewrote the file for each).
    "saving an arrangement writes its file once" = ([regex]::Match($keys, '(?ms)^SaveWorkspace\(.*?^\}').Value -match 'FileAppend\(IniText\(ini\), tempPath, "UTF-16"\)' -and [regex]::Match($keys, '(?ms)^SaveWorkspace\(.*?^\}').Value -notmatch 'IniWrite\(')
    "Super notes when each press begins and ends" =($keys -match '~F24:: \{\s*SuperPress\(\)\.start := A_TickCount\s*KeyWait\("F24"\)\s*SuperPress\(\)\.start := 0')
    # 2.14.5: an arrow acts at once (a quarter starts with Left or Right, WindowArrowPlan),
    # and moving windows skips AutoHotkey's 100 ms pause after each window command.
    "Super + an arrow acts at once, by WindowArrowPlan" = ((Get-FunctionBody $keys 'HandleWindowDirection') -match 'WindowArrowPlan\(' -and (Get-FunctionBody $keys 'HandleWindowDirection') -notmatch 'SetTimer\(')
    "moving windows skips the pause after each command" = (@('PositionActiveWindow', 'MoveActiveWindowToAdjacentMonitor', 'PlaceWorkspaceWindow', 'BringBackMinimized', 'MinimizeWindowsAsGroup' | Where-Object { (Get-FunctionBody $keys $_) -notmatch '(?m)^\s*SetWinDelay\(-1\)' }).Count -eq 0)
    "every minimize is noted for Super + Shift + Up" = ($main -match '(?m)^StartMinimizeWatch\(\)' -and (Get-FunctionBody $keys 'StartMinimizeWatch') -match 'SetWinEventHook", "UInt", 0x16, "UInt", 0x16')
    # 2.14.6: a routine's Vivaldi, Everything and Claude steps show a notice, not a dialog,
    # which held the routine until it was closed; 2.16.0: so does every launch of them.
    "a routine's Vivaldi step opens no dialog" = ((Get-FunctionBody $routines 'DoRoutineStep') -match 'case "vivaldi": LaunchVivaldi\(\)' -and (Test-NoticeNotDialog (Get-FunctionBody $launching 'LaunchVivaldi')))
    "nor its Everything step" = ((Get-FunctionBody $routines 'DoRoutineStep') -match 'case "everything": LaunchEverything\(\)' -and (Test-NoticeNotDialog (Get-FunctionBody $notesFeature 'LaunchEverything')))
    "nor its Claude step" = ((Get-FunctionBody $routines 'DoRoutineStep') -match 'case "claude": LaunchClaude\(\)' -and (Test-NoticeNotDialog (Get-FunctionBody $launching 'LaunchClaude')))
    # 2.16.0: a launch waits 30 s for its window, isn't started again meanwhile, and Vivaldi says it's still opening.
    "a launch waits 30 s for its window" = ($launching -match '(?m)^global ASCS_LaunchWait := 30000\s*$' -and (Get-FunctionBody $launching 'RunAndActivate') -match 'LaunchPending\(ASCS_LaunchesPending, target, A_TickCount\)')
    "and tries again to bring it forward" = ((Get-FunctionBody $launching 'WaitForApplicationWindow') -match 'LaunchRetry\(tries, A_TickCount, deadline\)')
    # 2.17.0: a window that opens on another desktop is found (AutoHotkey counts it as
    # hidden, so a plain WinExist never saw it) and Maestro goes there.
    "a launched window on another desktop is found" = ((Get-FunctionBody $launching 'WaitForApplicationWindow') -match 'LaunchedWindow\(pid, fallbackWindow\)' -and (Get-FunctionBody $launching 'WaitForApplicationWindow') -notmatch 'WinExist\(' -and (Get-FunctionBody $launching 'LaunchedWindow') -match '(?s)DetectHiddenWindows\(true\).*PickLaunchedWindow\(entries\)')
    "and Maestro goes to its desktop" = ((Get-FunctionBody $launching 'WaitForApplicationWindow') -match 'IsCloakedByShell\(hwnd\)\s+ActivateLaunchedElsewhere\(hwnd, foregroundAtLaunch\)' -and (Get-FunctionBody $launching 'ActivateLaunchedElsewhere') -match '(?s)GetForegroundWindow.*?ActivateWindow\(hwnd\)')
    "Vivaldi pressed again while opening isn't launched again" = ((Get-FunctionBody $launching 'LaunchVivaldi') -match '(?s)LaunchPending\(.*?ShowNotice\("Vivaldi is still opening\."\).*?FocusVivaldiWindow\(')
    # 2.14.7: the window goes no smaller than the pages are laid out for, one setting
    # that the window and the check on every show both read.
    "the window goes no smaller than 1600 x 1000" = ($main -match '(?m)^global ASCS_MinWidth := 1600\s*$' -and $main -match '(?m)^global ASCS_MinHeight := 1000\s*$' -and $main -match '\+MinSize" \(ASCS_MinWidth - ASCS_ResizeFrame\) "x" \(ASCS_MinHeight - ASCS_ResizeFrame\)' -and $main -notmatch 'MinSize\d')
    "and a window found smaller on show is put back" = ((Get-FunctionBody $main 'EnsureWindowUsable') -match 'width >= ASCS_MinWidth - ASCS_ResizeFrame && height >= ASCS_MinHeight - ASCS_ResizeFrame && onScreen')
}
$bad = @($checks.Keys | Where-Object { -not $checks[$_] })
$report = @("PASS $($checks.Count - $bad.Count) FAIL $($bad.Count)") + @($bad | ForEach-Object { "FAIL: $_" })
if (-not (Show-Result "startup" ($report -join "`n"))) { $failed = $true }

# --- 2.14.4: Super chords, pressed as a keyboard presses them
$text = (& pwsh -NoProfile -File (Join-Path $PSScriptRoot "chords.tests.ps1") 2>&1 | ForEach-Object { "$_" }) -join "`n"
if (-not (Show-Result "chords" $text)) { $failed = $true }

# --- 2.14.1: the WebView stays a page. WebViewToo gives every *.localhost page a
# host object that reaches any AutoHotkey function, and maps its working folder
# (all of Maestro, data\ included) to ahk.localhost; one setting and one call hold
# those back in each window, so a change that drops either fails here.
function Get-Between([string]$text, [string]$from, [string]$to) {
    $start = $text.IndexOf($from, [StringComparison]::Ordinal)
    $end = if ($start -ge 0) { $text.IndexOf($to, $start, [StringComparison]::Ordinal) } else { -1 }
    if ($end -lt 0) { return "" }
    return $text.Substring($start, $end - $start)
}
# The messages ASCS.ahk accepts (2.14.2): the cases of HandleWebMessage's switch
# and the rows of WebMessageTable.
function Get-MessageNames([string]$text) {
    $dispatch = [regex]::Match($text, '(?ms)^HandleWebMessage\(.*?^}')
    $table = [regex]::Match($text, '(?ms)^WebMessageTable\(.*?^}')
    if (-not $dispatch.Success -or -not $table.Success) { throw "The message dispatch wasn't found in ASCS.ahk." }
    [pscustomobject]@{
        Cases = @([regex]::Matches($dispatch.Value, '(?m)^\s*case (.+):\s*$') | ForEach-Object {
            [regex]::Matches($_.Groups[1].Value, '"([A-Za-z]+)"') | ForEach-Object { $_.Groups[1].Value }
        })
        Rows = @([regex]::Matches($table.Value, '(?m)^\s*table\["([A-Za-z]+)"\] := \[') | ForEach-Object { $_.Groups[1].Value })
    }
}
$notesWindow = Get-Content (Join-Path $root "lib\features\GameNotesWindow.ahk") -Raw -Encoding utf8
$toolkit = Get-Content (Join-Path $root "webview\WebViewToo.ahk") -Raw -Encoding utf8
$appScripts = @(Get-ChildItem -LiteralPath $root -Filter *.ahk -File) + @(Get-ChildItem -LiteralPath (Join-Path $root "lib") -Filter *.ahk -File -Recurse) |
    ForEach-Object { Get-Content -LiteralPath $_.FullName -Raw -Encoding utf8 }
$windows = [ordered]@{
    "the main window" = Get-Between $main "ASCS_App := WebViewGui(" 'ASCS_App.Navigate("https://ascs.localhost/index.html")'
    "the game notes window" = Get-Between $notesWindow "win := WebViewGui(" 'win.Navigate("https://ascs.localhost/notes-window.html")'
}
$checks = [ordered]@{}
foreach ($name in $windows.Keys) {
    $setup = $windows[$name]
    $checks["$name allows no host objects before its page loads"] = $setup -match 'Settings\.AreHostObjectsAllowed := false'
    $checks["$name has no DevTools"] = $setup -match 'Settings\.AreDevToolsEnabled := false'
    $checks["$name drops the ahk.localhost folder mapping before its page loads"] = $setup -match 'DropWorkingFolderMapping\((ASCS_App|win)\)'
    $checks["$name filters navigation and new windows"] = $setup -match 'NavigationStarting\(HandleNavigationStarting\)' -and $setup -match 'NewWindowRequested\(HandleNewWindowRequested\)'
    $checks["$name refuses permissions and downloads, forms and drops before its page loads"] = $setup -match 'LockDownWebView\((ASCS_App|win)\)'
}
# 2.20.0: the rest of a browser's habits. Each setting is asked for by the
# interface that brings it, as the vendored classes declare them.
$lockDown = Get-Between $main "LockDownWebView(win) {" "`n}"
$checks["the lockdown refuses permissions, cancels downloads and turns off form filling and drops"] =
    $lockDown -match 'add_PermissionRequested\(RefuseWebViewPermission\)' -and $lockDown -match 'add_DownloadStarting\(CancelWebViewDownload\)' -and
    $lockDown -match 'IsGeneralAutofillEnabled := false' -and $lockDown -match 'IsPasswordAutosaveEnabled := false' -and $lockDown -match 'AllowExternalDrop := false' -and
    (Get-Between $main "RefuseWebViewPermission(sender, args) {" "`n}") -match '(?s)if \(kind = 9\)\s*return\s*args\.State := 2' -and
    (Get-Between $main "CancelWebViewDownload(sender, args) {" "`n}") -match 'args\.Cancel := true'
$interfaces = [ordered]@{
    'cb56846c-4168-4d53-b04f-03b6d6796ff2' = 'IsPasswordAutosaveEnabled'
    '97d418d5-a426-4e49-a151-e1a10f327d9e' = 'AllowExternalDrop'
    '20d02d59-6df2-42dc-bd06-f98a694b1302' = 'add_DownloadStarting'
}
$checks["each interface the lockdown asks for is the one that brings its setting"] = @($interfaces.Keys | Where-Object {
    -not ($lockDown -match [regex]::Escape("{$_}") -and
        $toolkit -match ("(?s)static IID_\d+ := '\{" + [regex]::Escape($_) + "\}'(?:(?!static IID_).)*?\b" + $interfaces[$_] + "\b"))
}).Count -eq 0
$checks["no script turns form filling or file drops back on, or calls WebViewToo's misspelled DownloadStarting"] =
    -not ($appScripts | Where-Object { $_ -match '(IsGeneralAutofillEnabled|IsPasswordAutosaveEnabled|AllowExternalDrop)\s*:=\s*(true|1)\b' -or $_ -match '\.DownloadStarting\(' })
$checks["the mapping dropped is the one WebViewToo makes"] = $toolkit -match '_DefaultHost := "ahk\.localhost"' -and $toolkit -match 'this\.BrowseFolder\(A_WorkingDir\)' -and
    (Get-Between $main "DropWorkingFolderMapping(win) {" "`n}") -match 'ClearVirtualHostNameToFolderMapping\("ahk\.localhost"\)'
$checks["no script turns host objects or DevTools on"] = -not ($appScripts | Where-Object { $_ -match '(AreHostObjectsAllowed|AreDevToolsEnabled)\s*:=\s*(true|1)\b' })
$checks["no script hands the page a host object"] = -not ($appScripts | Where-Object { $_ -match '\b(AddHostObjectToScript|AddHostObjectToScriptWithOrigins|AddCallbackToScript)\s*\(' })
$checks["navigation away from Maestro's page is canceled"] = $main -match '(?s)HandleNavigationStarting\(sender, args\) \{\s*global [^\n]*\s*uri := args\.Uri\s*if !IsTrustedWebViewUrl\(uri\) \{\s*args\.Cancel := true'
$handler = Get-Between $main "HandleWebMessage(sender, args) {" "TryGetWebMessageAsString"
$checks["the main window checks a message's origin before reading it"] = $handler -match 'if !IsTrustedWebViewUrl\(args\.Source\) \{\s*WriteLog\([^)]*\)\s*return'
# 2.14.2: most messages are rows of WebMessageTable, looked up only once the
# origin and the type's length are checked; a name is one row or one case.
$dispatch = Get-Between $main "HandleWebMessage(sender, args) {" "`n}"
$origin = $dispatch.IndexOf("IsTrustedWebViewUrl(args.Source)", [StringComparison]::Ordinal)
$typeLength = $dispatch.IndexOf("StrLen(messageType) > 32", [StringComparison]::Ordinal)
$lookup = $dispatch.IndexOf("messages.Has(messageType)", [StringComparison]::Ordinal)
$checks["the main window looks a message up in its table only after its origin and type's length"] = $origin -ge 0 -and $typeLength -gt $origin -and $lookup -gt $typeLength
$messages = Get-MessageNames $main
$checks["each message is one row of the table or one case of the switch"] = $messages.Rows.Count -ge 50 -and $messages.Cases.Count -ge 10 -and
    @(@($messages.Cases) + @($messages.Rows) | Group-Object -CaseSensitive | Where-Object Count -gt 1).Count -eq 0
$handler = Get-Between $notesWindow "HandleNotesWindowMessage(sender, args) {" "TryGetWebMessageAsString"
$checks["the game notes window checks a message's origin before reading it"] = $handler -match 'if !RegExMatch\(args\.Source, "i\)\^https://ascs\\\.localhost\(\?::443\)\?/notes-window\\\.html\(\?:\[\?#\]\|\$\)"\) \{\s*WriteLog\([^)]*\)\s*return'
foreach ($page in "index.html", "notes-window.html") {
    $html = Get-Content (Join-Path $root "frontend\$page") -Raw -Encoding utf8
    $policy = [regex]::Match($html, '<meta http-equiv="Content-Security-Policy" content="([^"]*)">')
    $directives = @{}
    foreach ($part in $policy.Groups[1].Value -split ';') {
        $words = @($part.Trim() -split '\s+' | Where-Object { $_ })
        if ($words.Count) { $directives[$words[0]] = ($words | Select-Object -Skip 1) -join " " }
    }
    $firstScript = $html.IndexOf("<script", [StringComparison]::Ordinal)
    $checks["$page sets its policy before any script"] = $policy.Success -and ($firstScript -lt 0 -or $policy.Index -lt $firstScript)
    $checks["$page runs only its own script files"] = $directives["script-src"] -eq "'self'" -and $directives["default-src"] -eq "'self'"
    $checks["$page connects nowhere, frames nothing, embeds nothing, posts no forms"] =
        @("connect-src", "frame-src", "object-src", "base-uri", "form-action" | Where-Object { $directives[$_] -ne "'none'" }).Count -eq 0
}
$bad = @($checks.Keys | Where-Object { -not $checks[$_] })
$report = @("PASS $($checks.Count - $bad.Count) FAIL $($bad.Count)") + @($bad | ForEach-Object { "FAIL: $_" })
if (-not (Show-Result "webview" ($report -join "`n"))) { $failed = $true }

# --- Frontend tests in headless Edge
$edge = @(
    "${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe",
    "$env:ProgramFiles\Microsoft\Edge\Application\msedge.exe"
) | Where-Object { Test-Path $_ } | Select-Object -First 1
if (-not $edge) { throw "Microsoft Edge was not found." }
# 2.14.4: a new profile signed in to Windows' Microsoft account, started Edge Sync and looked for
# updates. These keep the browser to the page, as in tests\preview\preview.ps1.
$edgeQuiet = @("--headless=new", "--disable-gpu", "--allow-file-access-from-files", "--no-first-run", "--disable-sync",
    "--disable-features=msImplicitSignin", "--disable-background-networking", "--disable-component-update")
# 2.18.0: with __COMPAT_LAYER set (RunAsInvoker, as some shells set it), Edge starts itself
# again and the page it dumps comes back empty, so it's left out of Edge's environment.
$edgeEnvironment = @{ __COMPAT_LAYER = $null }
$dom = Join-Path $work "palette.html"
$url = "file:///" + ($root.Replace('\', '/')) + "/tests/frontend.tests.html"
$process = Start-Process $edge -ArgumentList ($edgeQuiet + @("--user-data-dir=`"$work\edge`"",
    "--virtual-time-budget=2000", "--dump-dom", $url)) -RedirectStandardOutput $dom -RedirectStandardError (Join-Path $work "edge.err") -PassThru -NoNewWindow -Environment $edgeEnvironment
if (-not $process.WaitForExit(40000)) { $process.Kill($true); throw "Edge timed out." }
$html = Get-Content $dom -Raw -Encoding utf8
$match = [regex]::Match($html, '<pre id="results">([\s\S]*?)</pre>')
$text = if ($match.Success) { [Net.WebUtility]::HtmlDecode($match.Groups[1].Value) } else { "" }
if (-not (Show-Result "frontend" $text)) { $failed = $true }

# --- Smoke test: the real page in headless Edge
# A copy of index.html in the work folder: its base is the frontend folder, so
# every module and stylesheet loads from the repo; the stand-in for WebView2
# (tests\smoke.js) and the allowlist go in before the page's own scripts. The
# Content-Security-Policy is left out of the copy only, since it would block
# those two from outside the frontend folder.
$frontend = "file:///" + ($root.Replace('\', '/')) + "/frontend/"
$page = Get-Content (Join-Path $root "frontend\index.html") -Raw -Encoding utf8
$page = $page.Replace("<head>", "<head>`n<base href=`"$frontend`">")
$page = [regex]::Replace($page, '\s*<meta http-equiv="Content-Security-Policy"[^>]*>', '')
$messages = Get-MessageNames (Get-Content (Join-Path $root "ASCS.ahk") -Raw -Encoding utf8)
$allowed = @($messages.Cases) + @($messages.Rows)
$allowlist = Join-Path $work "smoke-allowlist.js"
# What ASCS accepts as a quick action, so the test can hold every item the picker offers to it.
$quickPattern = [regex]::Match((Get-Content "$root\lib\ASCS.Core.ahk" -Raw), '(?s)ValidateQuickActionId\(id\).*?RegExMatch\(id, "([^"]+)"\)').Groups[1].Value
if (-not $quickPattern) { throw "The quick action rule was not found." }
Set-Content $allowlist ("window.SMOKE_ALLOWLIST = " + (ConvertTo-Json @($allowed | Sort-Object -Unique) -Compress) + ";`nwindow.SMOKE_QUICK_PATTERN = " + (ConvertTo-Json $quickPattern) + ";") -Encoding utf8
$inject = "  <script src=`"file:///$($allowlist.Replace('\', '/'))`"></script>`n  <script src=`"file:///$($root.Replace('\', '/'))/tests/smoke.js`"></script>`n"
$first = $page.IndexOf("  <script src=")
if ($first -lt 0) { throw "No scripts found in index.html." }
$page = $page.Insert($first, $inject)
# A copy of the page, run in headless Edge; returns what smoke.js reports.
function Invoke-SmokePage([string]$Html, [string]$Name) {
    $file = Join-Path $work "$Name.html"
    Set-Content $file $Html -Encoding utf8
    $dom = Join-Path $work "$Name.out.html"
    # Virtual time, so the budget costs no real time. 2.2.0's checks wait for
    # things that move (counting, sliding), which outran 6 s.
    $process = Start-Process $edge -ArgumentList ($edgeQuiet + @("--user-data-dir=`"$work\edge`"", "--window-size=1600,1000",
        "--virtual-time-budget=20000", "--dump-dom", ("file:///" + $file.Replace('\', '/')))) -RedirectStandardOutput $dom -RedirectStandardError (Join-Path $work "$Name.err") -PassThru -NoNewWindow -Environment $edgeEnvironment
    if (-not $process.WaitForExit(60000)) { $process.Kill($true); throw "Edge timed out on the $Name test." }
    $match = [regex]::Match((Get-Content $dom -Raw -Encoding utf8), '<pre id="results">([\s\S]*?)</pre>')
    if ($match.Success) { [Net.WebUtility]::HtmlDecode($match.Groups[1].Value) } else { "" }
}
if (-not (Show-Result "smoke" (Invoke-SmokePage $page "smoke"))) { $failed = $true }

# --- 2.14.5: the smoke page again, with animation frames that never come. Under
# virtual time, headless Edge draws a frame when it gets round to it, so a check that
# waited for one against a timer passed only when the frame won (2.14.4's two Rules
# checks failed in 3 runs of 6). Here such a check fails every time. A check that needs
# a frame runs the frames its code asks for itself, as those two do.
$noFrames = "  <script>{ let frame = 0; window.requestAnimationFrame = () => ++frame; window.cancelAnimationFrame = () => {}; }</script>`n"
if (-not (Show-Result "noframes" (Invoke-SmokePage $page.Insert($first, $noFrames) "noframes"))) { $failed = $true }

# --- The Maestro command line, against throwaway repositories
$text = (& pwsh -NoProfile -File (Join-Path $PSScriptRoot "cli.tests.ps1") 2>&1 | ForEach-Object { "$_" }) -join "`n"
if (-not (Show-Result "cli" $text)) { $failed = $true }

if ($failed) { exit 1 }
Write-Host "All tests passed." -ForegroundColor Green
