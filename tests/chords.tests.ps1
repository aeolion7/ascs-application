<#
    Super chords, pressed as a keyboard presses them (2.14.4). As Super goes down,
    before Windows has it down, AutoHotkey asks whether any Super chord could fire;
    2.14.3's check answered no there, so it refused every chord, and only keys sent
    the way a keyboard sends them show that (AutoHotkey's own Send is handled
    differently by its hooks). A probe made from lib\features\SuperKey.ahk's chords
    (the always-live one, in its place before the first chord that waits on
    SuperChordAllowed, which the probe's one chord stands in for) holds vk98 as Super
    and presses vk99 as a letter: key codes no keyboard has. They go to the window in
    front, which ignores them, and the running Maestro's hook lets them by. An elevated
    window in front blocks them, and the suite says so.
    Prints "PASS n FAIL m", then each failure. Usage: pwsh -File tests\chords.tests.ps1
#>
[CmdletBinding()]
param()
$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot -Parent
$work = Join-Path ([IO.Path]::GetTempPath()) "ascs-tests\chords"
New-Item -ItemType Directory -Force $work | Out-Null
$ahk = @(
    "$env:ProgramFiles\AutoHotkey\v2\AutoHotkey64.exe",
    "$env:ProgramFiles\AutoHotkey\AutoHotkey64.exe"
) | Where-Object { Test-Path $_ } | Select-Object -First 1
if (-not $ahk) { throw "AutoHotkey v2 (64-bit) was not found." }

# Each script makes its second argument, a flag file, once its hotkeys are live
# (a timer runs when the auto-execute section is done), so its output is read
# only after it has stopped; and each stops itself if the suite doesn't.
$probeScript = @'
#Requires AutoHotkey v2.0
#SingleInstance Off
#NoTrayIcon
Persistent
global out := A_Args[1]
OnError(Fail)
Fail(e, *) {
    FileAppend("error " e.Message "`n", out, "UTF-8")
    ExitApp(1)
}
Say(text) => FileAppend(text "`n", out, "UTF-8")

~vk98::Say("super")
{{CHORDS}}

; As SuperChordAllowed: does Windows have Super down?
Allowed() {
    down := GetKeyState("vk98")
    Say("asked " (down ? "down" : "up"))
    return down
}

SetTimer(() => FileAppend("", A_Args[2]), -1)
SetTimer(() => ExitApp(), -15000)
'@

# Installed before the probe, so its hook runs after the probe's: Windows never
# gets vk98, while the probe's hook saw it go down, as when a hook misses a release.
$blockerScript = @'
#Requires AutoHotkey v2.0
#SingleInstance Off
#NoTrayIcon
Persistent
OnError((e, *) => (FileAppend("error " e.Message "`n", A_Args[1], "UTF-8"), ExitApp(1)))
$vk98::return
SetTimer(() => FileAppend("", A_Args[2]), -1)
SetTimer(() => ExitApp(), -15000)
'@

# Plain SendInput, without the mark AutoHotkey puts on what it sends.
$senderScript = @'
#Requires AutoHotkey v2.0
#SingleInstance Off
#NoTrayIcon
global out := A_Args[1]
OnError(Fail)
Fail(e, *) {
    FileAppend("error " e.Message "`n", out, "UTF-8")
    ExitApp(1)
}
Key(vk, up := false) {
    input := Buffer(40, 0)                  ; INPUT, 64-bit
    NumPut("UInt", 1, input, 0)             ; INPUT_KEYBOARD
    NumPut("UShort", vk, input, 8)          ; wVk
    NumPut("UInt", up ? 2 : 0, input, 12)   ; KEYEVENTF_KEYUP
    DllCall("SendInput", "UInt", 1, "Ptr", input, "Int", 40, "UInt")
}
WindowsHas(vk) => (DllCall("GetAsyncKeyState", "Int", vk, "Short") & 0x8000) ? 1 : 0

try {
    Key(0x98)
    Sleep(300)
    Key(0x99)
    Sleep(60)
    FileAppend("letter " WindowsHas(0x99) "`n", out, "UTF-8")
} finally {
    Key(0x99, true)
    Sleep(300)
    Key(0x98, true)
}
ExitApp()
'@

# SuperKey.ahk's chords for the probe, in file order: those outside any #HotIf
# as they are, on vk98, and the first that waits on SuperChordAllowed as the
# probe's chord. -WithoutKeepers leaves the ones outside out, as 2.14.3 had it.
function Get-ProbeChords([string]$Keys, [switch]$WithoutKeepers) {
    $hotIf = ''; $guardedSeen = $false; $lines = @()
    foreach ($line in ($Keys -split "`r?`n")) {
        if ($line -match '^#HotIf\b\s*(.*)$') { $hotIf = $Matches[1].Trim(); continue }
        if ($line -notmatch '^F24 & (\S+?)::') { continue }
        if ($hotIf -eq 'SuperChordAllowed()') {
            if (-not $guardedSeen) { $lines += '#HotIf Allowed()', 'vk98 & vk99::Say("chord")', '#HotIf' }
            $guardedSeen = $true
        } elseif (-not $WithoutKeepers) {
            $lines += "vk98 & $($Matches[1])::return"
        }
    }
    return $lines -join "`r`n"
}

function Start-Script([string]$Name, [string]$Code, [string]$Out) {
    $file = Join-Path $work "$Name.ahk"
    [IO.File]::WriteAllText($file, $Code)
    Remove-Item $Out, "$Out.stdout", "$Out.ready" -ErrorAction SilentlyContinue
    return Start-Process $ahk -ArgumentList "/ErrorStdOut=UTF-8", "`"$file`"", "`"$Out`"", "`"$Out.ready`"" `
        -RedirectStandardOutput "$Out.stdout" -PassThru -NoNewWindow
}

function Read-Lines([string]$File) {
    $lines = @()
    if (Test-Path $File) { $lines += @(Get-Content $File -Encoding utf8) }
    if ((Test-Path "$File.stdout") -and (Get-Item "$File.stdout").Length) { $lines += "error " + (Get-Content "$File.stdout" -Raw -Encoding utf8).Trim() }
    return $lines
}

function Wait-Ready([string]$Out, [string]$Name) {
    $deadline = [DateTime]::Now.AddSeconds(10)
    while ([DateTime]::Now -lt $deadline) {
        if (Test-Path "$Out.ready") {
            Start-Sleep -Milliseconds 200
            return
        }
        Start-Sleep -Milliseconds 50
    }
    throw "The $Name didn't start: $((Read-Lines $Out) -join '; ')"
}

# One press: Super held, the letter pressed and let go, Super let go.
function Invoke-Press([string]$Name, [string]$Chords, [switch]$Blocked) {
    $probeOut = Join-Path $work "$Name.probe.txt"
    $senderOut = Join-Path $work "$Name.sender.txt"
    $started = @()
    try {
        if ($Blocked) {
            $blockerOut = Join-Path $work "$Name.blocker.txt"
            $started += Start-Script "$Name-blocker" $blockerScript $blockerOut
            Wait-Ready $blockerOut "blocker"
        }
        $started += Start-Script "$Name-probe" $probeScript.Replace('{{CHORDS}}', $Chords) $probeOut
        Wait-Ready $probeOut "probe"
        $sending = Start-Script "$Name-sender" $senderScript $senderOut
        if (-not $sending.WaitForExit(10000)) { $sending.Kill($true); throw "The sender didn't finish." }
        Start-Sleep -Milliseconds 200
    } finally {
        foreach ($process in $started) { if (-not $process.HasExited) { $process.Kill($true) } }
    }
    return [pscustomobject]@{ Name = $Name; Probe = @(Read-Lines $probeOut); Sender = @(Read-Lines $senderOut) }
}

$keys = Get-Content (Join-Path $root "lib\features\SuperKey.ahk") -Raw -Encoding utf8
$held = Invoke-Press "held" (Get-ProbeChords $keys)
$bare = Invoke-Press "bare" (Get-ProbeChords $keys -WithoutKeepers)
$stale = Invoke-Press "stale" (Get-ProbeChords $keys) -Blocked

$checks = [ordered]@{}
$notes = @()
foreach ($press in $held, $bare, $stale) {
    $errors = @(($press.Probe + $press.Sender) | Where-Object { $_ -like 'error *' })
    if ($errors.Count) { $notes += "FAIL: $($press.Name): $($errors -join '; ')" }
    if ($press.Probe -notcontains 'super') { $notes += "FAIL: $($press.Name): the keys never reached the probe (an elevated window in front blocks them)" }
}
$checks["a chord fires while Super is held"] = ($held.Probe -contains 'chord' -and $held.Sender -contains 'letter 0')
$checks["and its check is asked only as the letter goes down, with Windows holding Super"] = ($held.Probe -contains 'asked down' -and $held.Probe -notcontains 'asked up')
$checks["without the always-live chord, a held Super's chord is refused, as in 2.14.3"] = ($bare.Probe -contains 'super' -and $bare.Probe -notcontains 'chord' -and $bare.Probe -contains 'asked up' -and $bare.Sender -contains 'letter 1')
$checks["a chord is refused while Windows has Super up, and its letter reaches Windows"] = ($stale.Probe -contains 'super' -and $stale.Probe -notcontains 'chord' -and $stale.Probe -contains 'asked up' -and $stale.Sender -contains 'letter 1')

$bad = @($checks.Keys | Where-Object { -not $checks[$_] })
$failures = $bad.Count + $notes.Count
"PASS $($checks.Count - $bad.Count) FAIL $failures"
$bad | ForEach-Object { "FAIL: $_" }
$notes
foreach ($press in $held, $bare, $stale) {
    if ($failures) { "  $($press.Name): probe [$($press.Probe -join ', ')] sender [$($press.Sender -join ', ')]" }
}
if ($failures) { exit 1 }
