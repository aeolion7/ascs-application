<#
    Tests the Maestro command line (tools\cli) against throwaway repositories in the
    temp folder, with stand-in ASCS.ahk scripts that only answer the exit message.
    It never touches the real repo, the running ASCS, or the data folder.
    Prints "PASS n FAIL m", then each failure. Usage: pwsh -File tests\cli.tests.ps1
#>
[CmdletBinding()]
param()
$ErrorActionPreference = 'Stop'
$cli = Join-Path (Split-Path $PSScriptRoot -Parent) 'tools\cli\Maestro-Cli.ps1'
$ahk = Join-Path $env:ProgramFiles 'AutoHotkey\v2\AutoHotkey64.exe'
$scratch = Join-Path ([IO.Path]::GetTempPath()) "ascs-cli-tests-$PID"
[IO.Directory]::CreateDirectory($scratch) | Out-Null
$passed = 0
$failures = [Collections.Generic.List[string]]::new()
$env:ASCS_BACKUPS = Join-Path $scratch 'backups'

function Add-Check([string]$name, [bool]$ok, [string]$detail = '') {
    if ($ok) { $script:passed++ } else { $failures.Add("${name}: $detail") }
}
function Invoke-QuietGit { & git @args 2>&1 | Out-Null; if ($LASTEXITCODE -ne 0) { throw "git $args" } }
function New-TestRepo([string]$name) {
    $base = Join-Path $scratch "$name-$(Get-Random)"
    $origin = "$base\origin.git"; $work = "$base\work"
    [IO.Directory]::CreateDirectory($base) | Out-Null
    Invoke-QuietGit init --bare -b master $origin
    Invoke-QuietGit clone $origin $work
    Invoke-QuietGit -C $work config user.email test@example.invalid
    Invoke-QuietGit -C $work config user.name Test
    Invoke-QuietGit -C $work switch -c master
    Set-Content "$work\a.txt" one
    Set-Content "$work\.gitignore" "/data/*`n/_*"
    Invoke-QuietGit -C $work add -A; Invoke-QuietGit -C $work commit -m first
    Invoke-QuietGit -C $work push -u origin master
    return @{ base = $base; origin = $origin; work = $work }
}
function New-TestBranch($repo, [string]$branch, [string]$file = 'b.txt') {
    Invoke-QuietGit -C $repo.work switch -c $branch
    Set-Content "$($repo.work)\$file" two; Invoke-QuietGit -C $repo.work add -A; Invoke-QuietGit -C $repo.work commit -m "on $branch"
}
function Invoke-Cli($repo, [string[]]$arguments, [string]$stdin = '', [string]$from = '') {
    if (-not (Resolve-Path $repo.work).Path.StartsWith($scratch, [StringComparison]::OrdinalIgnoreCase)) { throw 'These tests must never run against the real repo.' }
    $env:ASCS_REPO = $repo.work
    $place = if ($from) { $from } else { $scratch }
    Push-Location $place
    try {
        $output = if ($stdin) { $stdin | & pwsh -NoProfile -File $cli @arguments 2>&1 } else { & pwsh -NoProfile -File $cli @arguments 2>&1 }
        $code = $LASTEXITCODE
    } finally { Pop-Location }
    return @{ code = $code; text = ($output | ForEach-Object { "$_" }) -join "`n" }
}
function Get-Rev($repo, [string]$ref) { (& git -C $repo.work rev-parse $ref).Trim() }
function Get-OriginRev($repo, [string]$ref) { $v = & git -C $repo.origin rev-parse --verify --quiet $ref; $global:LASTEXITCODE = 0; if ($v) { $v.Trim() } else { '' } }

# ---- cut-release: the whole path
$r = New-TestRepo ok; New-TestBranch $r feat/v1
$tip = Get-Rev $r feat/v1
$run = Invoke-Cli $r @('cut-release', '--yes')
Add-Check 'cut-release: exit 0' ($run.code -eq 0) $run.text
Add-Check 'cut-release: branch pushed' ((Get-OriginRev $r feat/v1) -eq $tip)
Add-Check 'cut-release: origin master moved' ((Get-OriginRev $r master) -eq $tip)
Add-Check 'cut-release: local master moved' ((Get-Rev $r master) -eq $tip)
Add-Check 'cut-release: ends on master' ((& git -C $r.work branch --show-current) -eq 'master')
Add-Check 'cut-release: no merge commit' ((& git -C $r.work rev-list --count master) -eq '2')
$again = Invoke-Cli $r @('cut-release', '--yes')
Add-Check 'run again: nothing to cut' ($again.code -ne 0 -and $again.text -match 'Nothing to cut') $again.text

# Picks the newest branch, wherever you're standing.
$r = New-TestRepo newest; New-TestBranch $r feat/old
Invoke-QuietGit -C $r.work switch master
Start-Sleep -Seconds 2
New-TestBranch $r feat/new 'c.txt'
Invoke-QuietGit -C $r.work switch master
$tip = Get-Rev $r feat/new
$run = Invoke-Cli $r @('cut-release', '--yes')
Add-Check 'newest: picked from master' ($run.code -eq 0 -and (Get-OriginRev $r master) -eq $tip) $run.text
Add-Check 'newest: older branch untouched' ((Get-OriginRev $r feat/old) -eq '')

# Naming a branch.
$r = New-TestRepo named; New-TestBranch $r feat/a; Invoke-QuietGit -C $r.work switch master
$tip = Get-Rev $r feat/a
Start-Sleep -Seconds 2
New-TestBranch $r feat/b 'c.txt'; Invoke-QuietGit -C $r.work switch master
$run = Invoke-Cli $r @('cut-release', 'feat/a', '--yes')
Add-Check 'named: that branch' ($run.code -eq 0 -and (Get-OriginRev $r master) -eq $tip) $run.text
$run = Invoke-Cli $r @('cut-release', 'feat/none', '--yes')
Add-Check 'named: missing branch refused' ($run.code -ne 0 -and $run.text -match 'no local branch') $run.text
$run = Invoke-Cli $r @('cut-release', 'master', '--yes')
Add-Check 'named: master itself refused' ($run.code -ne 0) $run.text

# Refusals change nothing.
$r = New-TestRepo dirty; New-TestBranch $r feat/x
$before = Get-OriginRev $r master
Set-Content "$($r.work)\a.txt" changed
$run = Invoke-Cli $r @('cut-release', '--yes')
Add-Check 'dirty: a changed file refused' ($run.code -ne 0 -and $run.text -match 'Uncommitted' -and (Get-OriginRev $r feat/x) -eq '') $run.text
Invoke-QuietGit -C $r.work checkout -- a.txt
Set-Content "$($r.work)\new.txt" new
$run = Invoke-Cli $r @('cut-release', '--yes')
Add-Check 'dirty: a new file refused' ($run.code -ne 0 -and $run.text -match 'new.txt' -and (Get-OriginRev $r master) -eq $before) $run.text

$r = New-TestRepo diverged; New-TestBranch $r feat/x; Invoke-QuietGit -C $r.work switch master
Set-Content "$($r.work)\m.txt" m; Invoke-QuietGit -C $r.work add -A; Invoke-QuietGit -C $r.work commit -m 'on master'
$beforeMaster = Get-Rev $r master
Invoke-QuietGit -C $r.work switch feat/x
Start-Sleep -Seconds 1
Set-Content "$($r.work)\b2.txt" newer; Invoke-QuietGit -C $r.work add -A; Invoke-QuietGit -C $r.work commit -m 'newer'
$run = Invoke-Cli $r @('cut-release', '--yes')
Add-Check 'diverged: refused' ($run.code -ne 0 -and $run.text -match "wouldn't be a fast-forward" -and (Get-Rev $r master) -eq $beforeMaster -and (Get-OriginRev $r feat/x) -eq '') $run.text
Add-Check 'diverged: stays on its branch' ((& git -C $r.work branch --show-current) -eq 'feat/x')

$r = New-TestRepo behind; New-TestBranch $r feat/x
$other = "$($r.base)\other"; Invoke-QuietGit clone $r.origin $other
Invoke-QuietGit -C $other config user.email t@example.invalid; Invoke-QuietGit -C $other config user.name T
Set-Content "$other\z.txt" z; Invoke-QuietGit -C $other add -A; Invoke-QuietGit -C $other commit -m 'elsewhere'; Invoke-QuietGit -C $other push origin master
$run = Invoke-Cli $r @('cut-release', '--yes')
Add-Check 'remote ahead: refused' ($run.code -ne 0 -and $run.text -match 'Pull first' -and (Get-OriginRev $r feat/x) -eq '') $run.text

# A release not yet marked complete.
$r = New-TestRepo inprogress
Invoke-QuietGit -C $r.work switch -c feat/x
Set-Content "$($r.work)\CHANGELOG.md" "# Log`n`n## Version 2 (in progress)`n`n## Version 1"
Invoke-QuietGit -C $r.work add -A; Invoke-QuietGit -C $r.work commit -m 'x'
$run = Invoke-Cli $r @('cut-release', '--yes')
Add-Check 'in progress: refused' ($run.code -ne 0 -and $run.text -match 'Mark the release complete' -and (Get-OriginRev $r feat/x) -eq '') $run.text
Set-Content "$($r.work)\CHANGELOG.md" "# Log`n`n## Version 2`n`n## Version 1 (in progress)"
Invoke-QuietGit -C $r.work add -A; Invoke-QuietGit -C $r.work commit -m 'y'
$run = Invoke-Cli $r @('cut-release', '--yes')
Add-Check 'marked complete: goes, and only the newest heading counts' ($run.code -eq 0) $run.text

# A branch checked out in a second folder.
$r = New-TestRepo tree
$dev = "$($r.base)\dev"
Invoke-QuietGit -C $r.work worktree add $dev -b feat/two
Set-Content "$dev\two.txt" two
$run = Invoke-Cli $r @('cut-release', 'feat/two', '--yes')
Add-Check 'second folder: nothing committed yet is nothing to cut, or refused' ($run.code -ne 0) $run.text
Invoke-QuietGit -C $dev add -A; Invoke-QuietGit -C $dev commit -m 'two'
Set-Content "$dev\more.txt" more
$before = Get-OriginRev $r master
$run = Invoke-Cli $r @('cut-release', '--yes')
Add-Check 'second folder: uncommitted work there refused' ($run.code -ne 0 -and $run.text -match 'more.txt' -and (Get-OriginRev $r master) -eq $before) $run.text
[IO.File]::Delete("$dev\more.txt")
$tip = (& git -C $dev rev-parse HEAD).Trim()
$run = Invoke-Cli $r @('cut-release', '--yes')
Add-Check 'second folder: cuts its branch' ($run.code -eq 0 -and (Get-OriginRev $r master) -eq $tip -and (Get-Rev $r master) -eq $tip) $run.text
Add-Check 'second folder: stays on its branch' ((& git -C $dev branch --show-current) -eq 'feat/two')

# Asking, and looking.
$r = New-TestRepo ask; New-TestBranch $r feat/x
$before = Get-OriginRev $r master
$run = Invoke-Cli $r @('cut-release') 'n'
Add-Check 'prompt: no stops' ($run.code -eq 0 -and $run.text -match 'Nothing was changed' -and (Get-OriginRev $r feat/x) -eq '' -and (Get-OriginRev $r master) -eq $before) $run.text
$run = Invoke-Cli $r @('cut-release') 'y'
Add-Check 'prompt: yes goes' ($run.code -eq 0 -and (Get-OriginRev $r master) -eq (Get-Rev $r feat/x)) $run.text
$r = New-TestRepo dry; New-TestBranch $r feat/x
$before = Get-OriginRev $r master
$run = Invoke-Cli $r @('cut-release', '--dry-run')
Add-Check 'dry run: shows the branch, changes nothing' ($run.code -eq 0 -and $run.text -match 'feat/x' -and (Get-OriginRev $r feat/x) -eq '' -and (Get-OriginRev $r master) -eq $before -and (& git -C $r.work branch --show-current) -eq 'feat/x') $run.text

# A failure partway: a remote that refuses master.
$r = New-TestRepo reject; New-TestBranch $r feat/x
$hook = "$($r.origin)\hooks\pre-receive"
Set-Content $hook "#!/bin/sh`nwhile read o n ref; do [ `"`$ref`" = refs/heads/master ] && exit 1; done; exit 0" -NoNewline
$run = Invoke-Cli $r @('cut-release', '--yes')
Add-Check 'failed push: reports it' ($run.code -ne 0 -and $run.text -match 'git push origin master failed') $run.text
[IO.File]::Delete($hook)
$run = Invoke-Cli $r @('cut-release', '--yes')
Add-Check 'failed push: the rerun says how to finish' ($run.code -ne 0 -and $run.text -match 'unpushed') $run.text

# The command itself.
$r = New-TestRepo misc
$run = Invoke-Cli $r @('help'); Add-Check 'help' ($run.code -eq 0 -and $run.text -match 'cut-release' -and $run.text -match 'try --end') $run.text
$run = Invoke-Cli $r @(); Add-Check 'no command shows help' ($run.code -eq 0 -and $run.text -match 'cut-release') $run.text
$run = Invoke-Cli $r @('nope'); Add-Check 'unknown command' ($run.code -ne 0 -and $run.text -match 'Unknown command') $run.text
$run = Invoke-Cli $r @('cut-release', '--force'); Add-Check 'unknown option' ($run.code -ne 0) $run.text

# ---- check --quick
$fake = '#Requires AutoHotkey v2.0 64-bit' + "`r`n" + '#SingleInstance Force' + "`r`n" + 'x := 1' + "`r`n"
$r = New-TestRepo checks
[IO.File]::WriteAllText("$($r.work)\ASCS.ahk", $fake)
$run = Invoke-Cli $r @('check', '--quick')
Add-Check 'check: a clean checkout passes' ($run.code -eq 0 -and $run.text -match 'All good') $run.text
Add-Check 'check: leaves no parse copy behind' (-not (Test-Path "$($r.work)\_syntaxcheck.ahk"))
[IO.File]::WriteAllText("$($r.work)\ASCS.ahk", $fake + 'if (' + "`r`n")
$run = Invoke-Cli $r @('check', '--quick')
Add-Check 'check: a syntax error fails' ($run.code -ne 0 -and $run.text -match 'Parse:\s+FAILED') $run.text
Add-Check 'check: and still leaves no copy' (-not (Test-Path "$($r.work)\_syntaxcheck.ahk"))
[IO.File]::WriteAllText("$($r.work)\ASCS.ahk", $fake)
# 2.14.4: the workers are parsed too, from the one list of the app's scripts.
[IO.File]::WriteAllText("$($r.work)\ASCS.DriveProbe.ahk", $fake + 'if (' + "`r`n")
$run = Invoke-Cli $r @('check', '--quick')
Add-Check "check: a worker's syntax error fails, by name" ($run.code -ne 0 -and $run.text -match 'Parse:\s+FAILED' -and $run.text -match 'ASCS\.DriveProbe\.ahk:') $run.text
[IO.File]::Delete("$($r.work)\ASCS.DriveProbe.ahk")
[IO.File]::WriteAllText("$($r.work)\hidden.js", 'a' + [char]0x200B + 'b')
$run = Invoke-Cli $r @('check', '--quick')
Add-Check 'check: a zero-width character is found' ($run.code -ne 0 -and $run.text -match 'hidden\.js') $run.text
[IO.File]::Delete("$($r.work)\hidden.js")
[IO.File]::WriteAllBytes("$($r.work)\bom.md", [byte[]](0xEF, 0xBB, 0xBF, 0x61))
$run = Invoke-Cli $r @('check', '--quick')
Add-Check 'check: a byte order mark is found' ($run.code -ne 0 -and $run.text -match 'bom\.md') $run.text
[IO.File]::Delete("$($r.work)\bom.md")
# 2.10.0: a local hiding a function it calls, and the drive hook in the app.
[IO.File]::WriteAllText("$($r.work)\ASCS.ahk", $fake + "Count() {`r`n    return 2`r`n}`r`nShow() {`r`n    count := Count()`r`n    return count`r`n}`r`n")
$run = Invoke-Cli $r @('check', '--quick')
Add-Check 'check: a local hiding the function it calls is found' ($run.code -ne 0 -and $run.text -match 'Names:.*ASCS\.ahk:\d+ Show\(\): count') $run.text
[IO.File]::WriteAllText("$($r.work)\ASCS.ahk", $fake + "Count() {`r`n    return 2`r`n}`r`nShow() {`r`n    total := Count()`r`n    return total`r`n}`r`n")
$run = Invoke-Cli $r @('check', '--quick')
Add-Check 'check: another name for it passes' ($run.code -eq 0 -and $run.text -match 'Names:\s+no local') $run.text
[IO.File]::WriteAllText("$($r.work)\ASCS.ahk", $fake)
[IO.Directory]::CreateDirectory("$($r.work)\frontend") | Out-Null
[IO.File]::WriteAllText("$($r.work)\frontend\app.js", 'window.__maestroDrive = {};')
$run = Invoke-Cli $r @('check', '--quick')
Add-Check 'check: the drive hook in the app is found' ($run.code -ne 0 -and $run.text -match 'Test hook:\s+FOUND in the app: frontend\\app\.js') $run.text
[IO.Directory]::Delete("$($r.work)\frontend", $true)
# drive (2.10.0): what it's asked is checked before anything is copied or run.
$run = Invoke-Cli $r @('drive', '--plan', 'nope'); Add-Check 'drive: an unknown plan is refused, naming the plans' ($run.code -ne 0 -and $run.text -match 'no plan named nope.*walk') $run.text
$run = Invoke-Cli $r @('drive', '--runs', '0'); Add-Check 'drive: --runs needs 1 to 99' ($run.code -ne 0 -and $run.text -match '--runs') $run.text
$run = Invoke-Cli $r @('drive', '--data', 'mine'); Add-Check 'drive: --data is real or none' ($run.code -ne 0 -and $run.text -match 'real or none') $run.text
$run = Invoke-Cli $r @('drive', '--for', '5'); Add-Check 'drive: --for has a floor' ($run.code -ne 0 -and $run.text -match '30 to 9999') $run.text
$run = Invoke-Cli $r @('drive', '--fast'); Add-Check 'drive: an unknown option is refused' ($run.code -ne 0 -and $run.text -match "doesn't know --fast") $run.text
# drive --summary and --compare read results back: medians leave out run 1 (the cold start).
$idleRun = { param($hiddenMB, $cpu) $part = { param($label) @{ label = $label; cpuMsPerMin = $cpu; hostCpuMsPerMin = 400; workingMB = 500; frames = 0 } }
    $result = @{ ok = $true; podium = (& $part 'Podium, shown'); conservatory = (& $part 'Conservatory, shown'); hidden = (& $part 'hidden'); shownAgain = (& $part 'Podium, shown again'); errorsAll = @() }
    $result.hidden.workingMB = $hiddenMB; $result | ConvertTo-Json -Depth 4 }
foreach ($set in @(@('before', 999, 500, 500), @('after', 999, 150, 160), @('later', 999, 600, 600))) {
    [IO.Directory]::CreateDirectory("$($r.base)\drive-$($set[0])") | Out-Null
    [IO.File]::WriteAllText("$($r.base)\drive-$($set[0])\result-1.json", (& $idleRun $set[1] 1000))
    [IO.File]::WriteAllText("$($r.base)\drive-$($set[0])\result-2.json", (& $idleRun $set[2] 1000))
    [IO.File]::WriteAllText("$($r.base)\drive-$($set[0])\result-3.json", (& $idleRun $set[3] 1000))
}
[IO.Directory]::CreateDirectory("$($r.base)\drive-walk") | Out-Null
[IO.File]::WriteAllText("$($r.base)\drive-walk\result-1.json", '{"ok":true,"sizes":{},"startup":{"host":{}},"idleAfterStart":{"memory":{}},"end":{"memory":{}},"leftBehind":[],"idleHome":{},"errorsAll":[]}')
# 2.14.0: the walk counts the Podium's own timers, and only those a page leaves beyond them.
[IO.Directory]::CreateDirectory("$($r.base)\drive-walk2") | Out-Null
$walkRun = '{"ok":true,"sizes":{},"startup":{"host":{}},"idleAfterStart":{"memory":{}},"end":{"memory":{}},"podiumIntervals":[{"ms":3000,"at":"a"},{"ms":60000,"at":"b"},{"ms":15000,"at":"c"}],"leftBehind":[{"view":"notes","intervals":4,"leftRunning":[{"ms":1000,"at":"x"}]},{"view":"games","intervals":3,"leftRunning":[]}],"idleHome":{"frames":160,"frameStarts":2},"errorsAll":[]}'
foreach ($n in 1, 2) { [IO.File]::WriteAllText("$($r.base)\drive-walk2\result-$n.json", $walkRun) }
$run = Invoke-Cli $r @('drive', '--summary', "$($r.base)\drive-walk2")
Add-Check 'drive --summary: the walk counts timers beyond the Podium''s own, and animations started' ($run.code -eq 0 -and $run.text -match 'Timers the Podium runs\s+3' -and $run.text -match 'Timers left running by pages left\s+1(\s|$)' -and $run.text -match 'Animations started, 10 s idle on the Podium\s+2(\s|$)') $run.text
$run = Invoke-Cli $r @('drive', '--summary', "$($r.base)\drive-walk")
Add-Check 'drive --summary: a walk from before shows no timer count' ($run.code -eq 0 -and $run.text -match 'Timers left running by pages left\s+-') $run.text
$run = Invoke-Cli $r @('drive', '--summary', "$($r.base)\drive-after")
Add-Check 'drive --summary: medians of runs 2 on' ($run.code -eq 0 -and $run.text -match 'Plan idle: 3 run\(s\), 3 finished \(medians of runs 2 to 3; run 1 is the cold start\)' -and $run.text -match 'Memory, hidden\s+155 MB') $run.text
$run = Invoke-Cli $r @('drive', '--compare', "$($r.base)\drive-before", "$($r.base)\drive-after")
Add-Check 'drive --compare: less memory is better' ($run.code -eq 0 -and $run.text -match 'Memory, hidden\s+500 MB\s+155 MB\s+-69%\s+better' -and $run.text -match 'Nothing worse') $run.text
$run = Invoke-Cli $r @('drive', '--compare', "$($r.base)\drive-before", "$($r.base)\drive-later")
Add-Check 'drive --compare: more memory is WORSE' ($run.code -eq 0 -and $run.text -match 'Memory, hidden\s+500 MB\s+600 MB\s+\+20%\s+WORSE' -and $run.text -match '1 figure\(s\) worse') $run.text
$run = Invoke-Cli $r @('drive', '--compare', "$($r.base)\drive-before", "$($r.base)\drive-walk")
Add-Check 'drive --compare: different plans are refused' ($run.code -ne 0 -and $run.text -match 'different plans \(idle and walk\)') $run.text
# 2.14.4: the load plan's figures: when the page's parts arrived and ran, and what ran long before Ready.
$loadRun = { param($ready, $frames) '{"ok":true,"load":{"host":{"pageReady":900},"scripts":{"count":69,"lastEnd":120},"sheets":{"count":29,"lastEnd":80},"domContentLoaded":300,"domContentLoadedMs":40,"loaded":350,"ready":' + $ready + ',"longTasks":[{"start":200,"ms":60},{"start":330,"ms":70}],"longFramesSeen":' + $frames + ',"scriptMsByFile":{"app.js":30,"dom.js":12}},"errorsAll":[]}' }
[IO.Directory]::CreateDirectory("$($r.base)\drive-load") | Out-Null
foreach ($set in @(@(1, 999), @(2, 400), @(3, 420))) { [IO.File]::WriteAllText("$($r.base)\drive-load\result-$($set[0]).json", (& $loadRun $set[1] 'true')) }
$run = Invoke-Cli $r @('drive', '--summary', "$($r.base)\drive-load")
Add-Check 'drive --summary: the load plan, from when the page was asked for' ($run.code -eq 0 -and $run.text -match 'Plan load: 3 run' -and $run.text -match 'Ready, in the page\s+410 ms' -and $run.text -match 'Scripts\s+69(\s|$)' -and $run.text -match 'Long tasks before Ready\s+130 ms' -and $run.text -match 'Script time in long frames before Ready\s+42 ms') $run.text
# 2.14.5: the super and moves plans, from each run's own medians (run 1 left out).
$superRun = { param($save) '{"ok":true,"rounds":5,"show":{},"chordCheckMs":0.002,"medians":{"showCachesDropped":{"hostMs":9,"secondFrameMs":6,"hiddenPrivateMB":405},"showCachesKept":{"hiddenPrivateMB":408},"palette":{"drawnMs":28,"listSettledMs":55},"recent":{"listSettledMs":37},"notes":{"readyMs":90},"saveMs":' + $save + ',"chordCheckMs":0.002},"errorsAll":[]}' }
[IO.Directory]::CreateDirectory("$($r.base)\drive-super") | Out-Null
foreach ($set in @(@(1, 900), @(2, 40), @(3, 50))) { [IO.File]::WriteAllText("$($r.base)\drive-super\result-$($set[0]).json", (& $superRun $set[1])) }
$run = Invoke-Cli $r @('drive', '--summary', "$($r.base)\drive-super")
Add-Check "drive --summary: the super plan, Super's actions in Maestro" ($run.code -eq 0 -and $run.text -match 'Plan super: 3 run' -and $run.text -match 'Arrangement saved \(Super \+ S\)\s+45 ms' -and $run.text -match 'Command palette drawn \(Super \+ Space\)\s+28 ms' -and $run.text -match 'chord waits on, 1,000 times\s+2(\.0)? ms') $run.text
Add-Check 'drive --summary: a super result without the measured options shows them as "-"' ($run.text -match 'Option, page told it was hidden: memory while hidden\s+-' -and $run.text -match 'Option, notes window kept: its page process while kept\s+-') $run.text
$superOptions = '{"ok":true,"rounds":5,"show":{},"chordCheckMs":0.002,"medians":{"showCachesDropped":{},"showCachesKept":{},"showPageHidden":{"framesWhileHidden":0,"secondFrameMs":7,"hiddenPrivateMB":374},"palette":{},"recent":{},"notes":{"readyMs":87,"firstFrameAgainMs":3,"notesProcessOpenMB":24,"notesProcessKeptMB":25},"saveMs":50,"chordCheckMs":0.002},"errorsAll":[]}'
[IO.Directory]::CreateDirectory("$($r.base)\drive-super-options") | Out-Null
foreach ($n in 1, 2) { [IO.File]::WriteAllText("$($r.base)\drive-super-options\result-$n.json", $superOptions) }
$run = Invoke-Cli $r @('drive', '--summary', "$($r.base)\drive-super-options")
Add-Check 'drive --summary: the super plan, the two measured options' ($run.code -eq 0 -and $run.text -match 'Option, page told it was hidden: frames while hidden\s+0(\s|$)' -and $run.text -match 'Option, page told it was hidden: memory while hidden\s+374 MB' -and $run.text -match 'Option, notes window kept: shown again, first frame\s+3 ms' -and $run.text -match 'Notes window open: its page process\s+24 MB' -and $run.text -match 'Option, notes window kept: its page process while kept\s+25 MB') $run.text
$movesRun = '{"ok":true,"rounds":3,"refused":0,"moves":{},"desktops":[],"medians":{"moves":{"left":{"movedMs":310},"right":{"movedMs":312},"up":{"movedMs":190},"down":{"movedMs":188},"topleft":{"movedMs":150}},"desktops":{"currentMs":20}},"errorsAll":[]}'
[IO.Directory]::CreateDirectory("$($r.base)\drive-moves") | Out-Null
foreach ($n in 1, 2) { [IO.File]::WriteAllText("$($r.base)\drive-moves\result-$n.json", $movesRun) }
$run = Invoke-Cli $r @('drive', '--summary', "$($r.base)\drive-moves")
Add-Check 'drive --summary: the moves plan, Super + arrows and Super + a number' ($run.code -eq 0 -and $run.text -match 'Plan moves: 2 run' -and $run.text -match 'Window moved \(Super \+ Left\)\s+310 ms' -and $run.text -match 'Window moved \(Super \+ Up, then Left\)\s+150 ms' -and $run.text -match 'Desktop switched \(Super \+ a number\)\s+20 ms') $run.text
Add-Check 'drive --summary: a moves result from before the window commands shows them as "-"' ($run.text -match 'Group back \(Super \+ Shift \+ Down, then Up\)\s+-' -and $run.text -match 'Left from maximized lands as from normal \(1 = yes\)\s+-') $run.text
# Since the arrows act at once: the quarter's landing, the notices, the window commands.
$movesNow = '{"ok":true,"rounds":3,"refused":0,"moves":{},"desktops":[],"medians":{"moves":{"left":{"movedMs":19},"righttop":{"movedMs":27,"settledMs":43}},"windows":{"arrange":{"movedMs":11,"hostMs":0.7},"bringBack":{"activeMs":9,"hostMs":6},"bringBackGroup":{"activeMs":9},"carry":{"desktopMs":30}},"fromMaximizedSame":true,"quarterNotices":3,"desktops":{"currentMs":20}},"errorsAll":[]}'
[IO.Directory]::CreateDirectory("$($r.base)\drive-moves-now") | Out-Null
foreach ($n in 1, 2) { [IO.File]::WriteAllText("$($r.base)\drive-moves-now\result-$n.json", $movesNow) }
$run = Invoke-Cli $r @('drive', '--summary', "$($r.base)\drive-moves-now")
Add-Check 'drive --summary: the moves plan, the quarter landing, its notices and the window commands' ($run.code -eq 0 -and $run.text -match 'Quarter landed \(Super \+ Right, then Up\)\s+43 ms' -and $run.text -match 'Notices for Up, then Left \(one each round since 2\.14\.5\)\s+3(\s|$)' -and $run.text -match 'Left from maximized lands as from normal \(1 = yes\)\s+1(\s|$)' -and $run.text -match 'Window placed \(Super \+ R, one window\)\s+11 ms' -and $run.text -match 'Minimized window back \(Super \+ Shift \+ Up\)\s+9 ms' -and $run.text -match 'Next desktop shown, window carried \(Ctrl \+ Super \+ Left or Right\)\s+30 ms' -and $run.text -match 'Window moved \(Super \+ Up\)\s+-') $run.text
[IO.Directory]::CreateDirectory("$($r.base)\drive-load-blind") | Out-Null
foreach ($n in 1, 2) { [IO.File]::WriteAllText("$($r.base)\drive-load-blind\result-$n.json", (& $loadRun 400 'false')) }
$run = Invoke-Cli $r @('drive', '--summary', "$($r.base)\drive-load-blind")
Add-Check "drive --summary: a page that can't report long frames shows none" ($run.code -eq 0 -and $run.text -match 'Script time in long frames before Ready\s+-') $run.text
# A large-pass plan (2.12.1): its checks counted, the failures and the user's listed.
[IO.Directory]::CreateDirectory("$($r.base)\drive-pass") | Out-Null
[IO.File]::WriteAllText("$($r.base)\drive-pass\result-1.json", '{"ok":true,"checks":[{"item":"7","part":"loop on the beat","ok":true,"detail":""},{"item":"9","part":"file written","ok":false,"detail":"missing"},{"item":"2","part":"a tuner","ok":null,"detail":"by ear"}],"errorsAll":[]}')
[IO.File]::WriteAllText("$($r.base)\drive-pass\result-2.json", '{"ok":false,"error":"Error: stopped here\nat x","checks":[{"item":"9","part":"kept","ok":true,"detail":""}],"errorsAll":[]}')
$run = Invoke-Cli $r @('drive', '--summary', "$($r.base)\drive-pass")
Add-Check 'drive --summary: a pass plan counts its checks and lists failures' ($run.code -eq 0 -and $run.text -match 'Plan pass: 2 run\(s\): 2 passed, 1 failed, 1 for you' -and $run.text -match 'FAIL  item 9: file written \(missing\)' -and $run.text -match 'NEEDS YOU  item 2: a tuner' -and $run.text -match 'Run 2: the plan stopped: Error: stopped here') $run.text
$run = Invoke-Cli $r @('drive', '--compare', "$($r.base)\drive-pass", "$($r.base)\drive-pass")
Add-Check 'drive --compare: pass plans have nothing to compare' ($run.code -ne 0 -and $run.text -match 'no figures to compare') $run.text
$run = Invoke-Cli $r @('drive', '--summary', "$($r.base)\drive-none")
Add-Check 'drive --summary: a missing folder is refused' ($run.code -ne 0 -and $run.text -match "There's no folder") $run.text
$run = Invoke-Cli $r @('drive', '--compare', "$($r.base)\drive-before")
Add-Check 'drive --compare: needs two folders' ($run.code -ne 0 -and $run.text -match 'two folders') $run.text
Invoke-QuietGit -C $r.work add -A; Invoke-QuietGit -C $r.work commit -m 'ahk'
$here = "$($r.base)\dev"
Invoke-QuietGit -C $r.work worktree add $here -b feat/two
[IO.File]::WriteAllText("$here\ASCS.ahk", $fake + 'if (' + "`r`n")
$run = Invoke-Cli $r @('check', '--quick') '' $here
Add-Check 'check: uses the checkout you stand in' ($run.code -ne 0 -and $run.text -match [regex]::Escape($here)) $run.text
$run = Invoke-Cli $r @('check', '--quick')
Add-Check 'check: elsewhere it uses the main one' ($run.code -eq 0) $run.text

# ---- backup-data
$r = New-TestRepo backup
$data = "$($r.work)\data"
[IO.Directory]::CreateDirectory("$data\WebView2\Default\Code Cache") | Out-Null
[IO.Directory]::CreateDirectory("$data\WebView2\Default\Local Storage") | Out-Null
[IO.Directory]::CreateDirectory("$data\WebView2\EBWebView\Default\Network") | Out-Null
Set-Content "$data\notes.json" '{}'
Set-Content "$data\WebView2\Default\Code Cache\junk" 'x'
Set-Content "$data\WebView2\Default\Local Storage\prefs" 'keep'
Set-Content "$data\WebView2\EBWebView\Default\Network\Cookies" 'x'
[IO.Directory]::CreateDirectory("$data\radicale\phone") | Out-Null
[IO.Directory]::CreateDirectory("$data\radicale\collections") | Out-Null
Set-Content "$data\radicale\phone\key.pem" 'live'
Set-Content "$data\radicale\collections\event.ics" 'x'
function Get-Status([string]$key) { ((Get-Content "$data\backup-status.ini") -match "^$key=") -replace "^$key=", '' }
# 2.20.0: who may open a folder or file, and whether that's this account and SYSTEM alone.
$me = [Security.Principal.WindowsIdentity]::GetCurrent().User.Value
function Get-Holders([string]$path) { @((Get-Acl -LiteralPath $path).Access | ForEach-Object { $_.IdentityReference.Translate([Security.Principal.SecurityIdentifier]).Value } | Sort-Object -Unique) }
function Test-OnlyMine([string]$path) { $who = Get-Holders $path; $who.Count -eq 2 -and $who -contains $me -and $who -contains 'S-1-5-18' }

# WebView2 keeps its cookies locked while Maestro runs, which mustn't fail a backup.
$lock = [IO.File]::Open("$data\WebView2\EBWebView\Default\Network\Cookies", 'Open', 'Read', 'None')
try { $run = Invoke-Cli $r @('backup-data') } finally { $lock.Dispose() }
$made = @(Get-ChildItem $env:ASCS_BACKUPS -Directory)
Add-Check 'backup: makes a dated copy' ($run.code -eq 0 -and $made.Count -eq 1 -and $made[0].Name -match '^data-\d{8}-\d{6}$' -and (Test-Path "$($made[0].FullName)\notes.json")) $run.text
Add-Check 'backup: keeps local storage and skips caches' ((Test-Path "$($made[0].FullName)\WebView2\Default\Local Storage\prefs") -and -not (Test-Path "$($made[0].FullName)\WebView2\Default\Code Cache"))
Add-Check 'backup: skips the locked network state' (-not (Test-Path "$($made[0].FullName)\WebView2\EBWebView\Default\Network"))
Add-Check 'backup: warns about the secrets file' ($run.text -match 'secrets') $run.text
Add-Check 'backup: records a good result for Maestro' ((Get-Status Result) -eq 'ok' -and (Get-Status GoodTime) -match '^\d{14}$' -and (Get-Status GoodFolder) -eq $made[0].FullName) (Get-Content "$data\backup-status.ini" -Raw)
Add-Check 'backup: the status file stays out of the copy' (-not (Test-Path "$($made[0].FullName)\backup-status.ini"))
Add-Check 'backup: Maestro can read the status file' ([IO.File]::ReadAllBytes("$data\backup-status.ini")[0] -eq 0xFF)
# 2.18.0: the iPhone's pairing stays on this PC; the calendars it serves are backed up.
Add-Check "backup: skips the iPhone's pairing, keeping the calendars" (-not (Test-Path "$($made[0].FullName)\radicale\phone") -and (Test-Path "$($made[0].FullName)\radicale\collections\event.ics"))
# 2.20.0: a backup holds the secrets file, so only this account and SYSTEM may open it.
Add-Check 'backup: the copy is this account''s and SYSTEM''s alone' ((Test-OnlyMine $made[0].FullName) -and (Get-Acl -LiteralPath $made[0].FullName).AreAccessRulesProtected) ((Get-Holders $made[0].FullName) -join ', ')
Add-Check 'backup: and so is every file in it' ((Test-OnlyMine "$($made[0].FullName)\notes.json") -and (Test-OnlyMine "$($made[0].FullName)\WebView2\Default\Local Storage\prefs")) ((Get-Holders "$($made[0].FullName)\notes.json") -join ', ')
Add-Check 'backup: the backups folder keeps its own permissions' (-not (Get-Acl -LiteralPath $env:ASCS_BACKUPS).AreAccessRulesProtected -and -not (Test-OnlyMine $env:ASCS_BACKUPS)) ((Get-Holders $env:ASCS_BACKUPS) -join ', ')
Add-Check 'backup: and says nothing of locking when it worked' ($run.text -notmatch 'yours alone') $run.text

# A file of yours that can't be read: no backup is left half made.
$goodTime = Get-Status GoodTime
$lock = [IO.File]::Open("$data\notes.json", 'Open', 'Read', 'None')
try { $run = Invoke-Cli $r @('backup-data') } finally { $lock.Dispose() }
Add-Check 'backup: a file that cannot be copied fails it' ($run.code -ne 0 -and $run.text -match 'no backup was made') $run.text
Add-Check 'backup: and names the file and why, once' ($run.text -match 'Copying File notes\.json: The process cannot access' -and [regex]::Matches($run.text, 'notes\.json').Count -eq 1) $run.text
Add-Check 'backup: and Maestro is told which file' ((Get-Status Detail) -match '^No backup was made.*Copying File notes\.json: ' -and (Get-Status Detail).Length -le 200) (Get-Status Detail)
Add-Check 'backup: and leaves nothing half made' (@(Get-ChildItem $env:ASCS_BACKUPS -Directory).Count -eq 1)
Add-Check 'backup: and records the failure, keeping the last good time' ((Get-Status Result) -eq 'failed' -and (Get-Status GoodTime) -eq $goodTime -and (Get-Status GoodFolder) -eq $made[0].FullName) (Get-Content "$data\backup-status.ini" -Raw)

# What's kept: every copy from the newest day, the newest from each of the 14
# newest days, the first from each of the 6 newest months.
$kept = $env:ASCS_BACKUPS
$env:ASCS_BACKUPS = Join-Path $scratch 'retention'
$fakes = @(1..16 | ForEach-Object { 'data-202002{0:d2}-090000' -f $_ }) + 'data-20200216-080000' +
    @('201906', '201907', '201908', '201909', '201910', '201911', '201912', '202001' | ForEach-Object { "data-${_}01-000000" }) +
    @(1..5 | ForEach-Object { "before-restore-2020010$_-000000" }) + 'data-20200101-000000.partial' + 'keep-me' + 'data-old'
$fakes | ForEach-Object { [IO.Directory]::CreateDirectory("$env:ASCS_BACKUPS\$_") | Out-Null }
$run = Invoke-Cli $r @('backup-data')
$left = @(Get-ChildItem $env:ASCS_BACKUPS -Directory | ForEach-Object { $_.Name })
$today = @($left | Where-Object { $_ -like "data-$(Get-Date -Format 'yyyyMMdd')-*" })
$expected = @($today) + @(4..16 | ForEach-Object { 'data-202002{0:d2}-090000' -f $_ }) + 'data-20200201-090000' +
    @('201910', '201911', '201912', '202001' | ForEach-Object { "data-${_}01-000000" }) +
    @(3..5 | ForEach-Object { "before-restore-2020010$_-000000" }) + 'keep-me' + 'data-old'
Add-Check 'backup: keeps 14 days, 6 months and 3 before-restore copies' ($run.code -eq 0 -and $today.Count -eq 1 -and -not (Compare-Object ($left | Sort-Object) ($expected | Sort-Object))) (($left | Sort-Object) -join ' ')
Add-Check 'backup: leaves other folders alone' ((Test-Path "$env:ASCS_BACKUPS\keep-me") -and (Test-Path "$env:ASCS_BACKUPS\data-old"))
Add-Check 'backup: makes the backups already there yours alone' ((Test-OnlyMine "$env:ASCS_BACKUPS\data-20200201-090000") -and (Test-OnlyMine "$env:ASCS_BACKUPS\before-restore-20200105-000000")) ((Get-Holders "$env:ASCS_BACKUPS\data-20200201-090000") -join ', ')
Add-Check 'backup: but not folders that are not its own' (-not (Test-OnlyMine "$env:ASCS_BACKUPS\keep-me") -and -not (Test-OnlyMine "$env:ASCS_BACKUPS\data-old")) ((Get-Holders "$env:ASCS_BACKUPS\keep-me") -join ', ')
$run = Invoke-Cli $r @('backup-data')
Add-Check 'backup: keeps every copy from the newest day' (@(Get-ChildItem $env:ASCS_BACKUPS -Directory -Filter "data-$(Get-Date -Format 'yyyyMMdd')-*").Count -eq 2) $run.text

# A backup that can't be locked is still made, with a warning: here this account
# may change the backups but not their permissions, as with Modify alone.
$env:ASCS_BACKUPS = Join-Path $scratch 'nolock'
$limits = [Security.AccessControl.DirectorySecurity]::new()
$limits.SetAccessRuleProtection($true, $false)
$limits.AddAccessRule([Security.AccessControl.FileSystemAccessRule]::new([Security.Principal.SecurityIdentifier]::new($me), 'Modify', 'ContainerInherit, ObjectInherit', 'None', 'Allow'))
$limits.AddAccessRule([Security.AccessControl.FileSystemAccessRule]::new([Security.Principal.SecurityIdentifier]::new('S-1-3-4'), 'ReadAndExecute', 'ContainerInherit, ObjectInherit', 'None', 'Allow'))
[IO.Directory]::CreateDirectory($env:ASCS_BACKUPS) | Out-Null
[IO.FileSystemAclExtensions]::SetAccessControl([IO.DirectoryInfo]::new($env:ASCS_BACKUPS), $limits)
$run = Invoke-Cli $r @('backup-data')
$unlocked = @(Get-ChildItem $env:ASCS_BACKUPS -Directory)
Add-Check 'backup: one that cannot be locked is still made' ($run.code -eq 0 -and $unlocked.Count -eq 1 -and $unlocked[0].Name -match '^data-\d{8}-\d{6}$' -and (Test-Path "$($unlocked[0].FullName)\notes.json") -and (Get-Status Result) -eq 'ok') $run.text
Add-Check 'backup: and says so' ($run.text -match "WARNING: 1 backup\(s\) couldn't be made yours alone, so other accounts on this PC may open them\. data-\d{8}-\d{6}\.partial: ") $run.text
$env:ASCS_BACKUPS = $kept

# Test-FolderLocked, which the backup uses to lock a backup once.
. (Join-Path (Split-Path $PSScriptRoot -Parent) 'lib\lock_folder.ps1')
$folder = Join-Path $scratch 'lockable'
[IO.Directory]::CreateDirectory($folder) | Out-Null
Add-Check 'lock: a new folder is not locked' (-not (Test-FolderLocked $folder))
Lock-Folder $folder
Add-Check 'lock: and is once locked' (Test-FolderLocked $folder)
$loosened = [IO.FileSystemAclExtensions]::GetAccessControl([IO.DirectoryInfo]::new($folder))
$loosened.AddAccessRule([Security.AccessControl.FileSystemAccessRule]::new([Security.Principal.SecurityIdentifier]::new('S-1-5-11'), 'Read', 'ContainerInherit, ObjectInherit', 'None', 'Allow'))
[IO.FileSystemAclExtensions]::SetAccessControl([IO.DirectoryInfo]::new($folder), $loosened)
Add-Check 'lock: but not with another rule added' (-not (Test-FolderLocked $folder))
Lock-Folder $folder
Add-Check 'lock: and is when locked again' (Test-FolderLocked $folder)
$loosened = [IO.FileSystemAclExtensions]::GetAccessControl([IO.DirectoryInfo]::new($folder))
$loosened.SetAccessRuleProtection($false, $true)
[IO.FileSystemAclExtensions]::SetAccessControl([IO.DirectoryInfo]::new($folder), $loosened)
Add-Check 'lock: nor when it takes rules from its folder again' (-not (Test-FolderLocked $folder))

# The folder set in Maestro. LOCALAPPDATA is a stand-in here, so that nothing
# can reach the real backups folder.
$realAppData = $env:LOCALAPPDATA
$utf16 = [Text.UnicodeEncoding]::new($false, $true)
function Set-BackupsSetting([string]$folder) { [IO.File]::WriteAllText("$data\settings.ini", "[General]`r`nFolder=wrong`r`n[Backups]`r`nFolder=$folder`r`n[Other]`r`nFolder=wrong`r`n", $utf16) }
try {
    $env:LOCALAPPDATA = Join-Path $scratch 'appdata'
    [IO.Directory]::CreateDirectory($env:LOCALAPPDATA) | Out-Null
    Remove-Item Env:\ASCS_BACKUPS
    $run = Invoke-Cli $r @('backup-data')
    Add-Check 'backup: with no folder set, there is no backup' ($run.code -ne 0 -and $run.text -match 'No backups folder is set' -and (Get-Status Result) -eq 'failed') $run.text
    $run = Invoke-Cli $r @('restore-data')
    Add-Check 'restore: with no folder set, says so' ($run.code -ne 0 -and $run.text -match 'No backups folder is set') $run.text
    Set-BackupsSetting "$scratch\chosen"
    $run = Invoke-Cli $r @('backup-data')
    Add-Check 'backup: goes to the folder set in Maestro' ($run.code -eq 0 -and @(Get-ChildItem "$scratch\chosen" -Directory -Filter 'data-*').Count -eq 1) $run.text
    $run = Invoke-Cli $r @('restore-data')
    Add-Check 'restore: lists from the folder set in Maestro' ($run.code -eq 0 -and $run.text -match [regex]::Escape("$scratch\chosen")) $run.text
    foreach ($bad in @('\\server\share\backups', 'backups', "$($r.work)\backups", "$data\backups", 'Q:\backups')) {
        Set-BackupsSetting $bad
        $run = Invoke-Cli $r @('backup-data')
        Add-Check "backup: refuses $($bad -replace [regex]::Escape($r.work), '<repo>')" ($run.code -ne 0 -and $run.text -match "can't be used" -and (Get-Status Result) -eq 'failed' -and -not (Test-Path "$($r.work)\backups") -and -not (Test-Path "$data\backups")) $run.text
    }
    Add-Check 'backup: nothing ever falls back to app data' (-not (Test-Path "$env:LOCALAPPDATA\Aeolionware"))
} finally {
    $env:LOCALAPPDATA = $realAppData
    $env:ASCS_BACKUPS = $kept
    [IO.File]::Delete("$data\settings.ini")
}

# ---- restore-data
$run = Invoke-Cli $r @('restore-data')
Add-Check 'restore: lists the backups, newest first' ($run.code -eq 0 -and $run.text -match '(?m)^\s+1  \w{3}, \w{3} \d' -and $run.text -match 'restore-data <number>') $run.text
$empty = $env:ASCS_BACKUPS; $env:ASCS_BACKUPS = Join-Path $scratch 'none'
$run = Invoke-Cli $r @('restore-data')
Add-Check 'restore: says so when there are none' ($run.code -eq 0 -and $run.text -match 'no backups') $run.text
$env:ASCS_BACKUPS = $empty

Set-Content "$data\notes.json" 'changed'
Set-Content "$data\added-later.txt" 'x'
$status = Get-Content "$data\backup-status.ini" -Raw
foreach ($bad in @('99', 'data-19990101-000000', '..')) {
    $run = Invoke-Cli $r @('restore-data', $bad, '--yes')
    Add-Check "restore: there is no backup $bad" ($run.code -ne 0 -and $run.text -match "no backup") $run.text
}
[IO.Directory]::CreateDirectory("$env:ASCS_BACKUPS\data-20200101-000000") | Out-Null
$run = Invoke-Cli $r @('restore-data', 'data-20200101-000000', '--yes')
Add-Check 'restore: refuses a folder with no data in it' ($run.code -ne 0 -and $run.text -match 'left alone') $run.text
[IO.Directory]::Delete("$env:ASCS_BACKUPS\data-20200101-000000")
$run = Invoke-Cli $r @('restore-data', '1', '--bogus')
Add-Check 'restore: refuses an option it does not know' ($run.code -ne 0 -and $run.text -match "doesn't know") $run.text
Set-Content "$data\test-build.txt" 'x'
$run = Invoke-Cli $r @('restore-data', '1', '--yes')
Add-Check "restore: refuses a test build's copy" ($run.code -ne 0 -and $run.text -match 'test build') $run.text
[IO.File]::Delete("$data\test-build.txt")
$run = Invoke-Cli $r @('restore-data', '1') 'n'
Add-Check 'restore: asks first, and no changes nothing' ($run.code -eq 0 -and $run.text -match 'Go ahead' -and $run.text -match 'Nothing was changed' -and (Get-Content "$data\notes.json") -eq 'changed' -and (Test-Path "$data\added-later.txt")) $run.text
Add-Check 'restore: and no copy is made before a refusal' (@(Get-ChildItem $env:ASCS_BACKUPS -Directory -Filter 'before-restore-*').Count -eq 0)

# A copy that holds a pairing (made by hand, or before 2.18.0) doesn't replace yours.
[IO.Directory]::CreateDirectory("$($made[0].FullName)\radicale\phone") | Out-Null
Set-Content "$($made[0].FullName)\radicale\phone\key.pem" 'old'
$run = Invoke-Cli $r @('restore-data', '1', '--yes')
$before = @(Get-ChildItem $env:ASCS_BACKUPS -Directory -Filter 'before-restore-*')
Add-Check 'restore: runs' ($run.code -eq 0 -and $run.text -match 'Restored') $run.text
Add-Check 'restore: your files are as they were' ((Get-Content "$data\notes.json") -eq '{}' -and (Get-Content "$data\WebView2\Default\Local Storage\prefs") -eq 'keep')
Add-Check 'restore: what came later is gone' (-not (Test-Path "$data\added-later.txt"))
Add-Check 'restore: your data from before was kept first' ($before.Count -eq 1 -and (Get-Content "$($before[0].FullName)\notes.json") -eq 'changed' -and (Test-Path "$($before[0].FullName)\added-later.txt")) $run.text
Add-Check 'restore: caches and the backup status are left alone' ((Test-Path "$data\WebView2\Default\Code Cache\junk") -and (Get-Content "$data\backup-status.ini" -Raw) -eq $status)
Add-Check "restore: the iPhone's pairing stays as it was, and isn't in the copy from before" ((Get-Content "$data\radicale\phone\key.pem") -eq 'live' -and $before.Count -eq 1 -and -not (Test-Path "$($before[0].FullName)\radicale\phone"))
$run = Invoke-Cli $r @('restore-data')
Add-Check 'restore: the list marks the copy from before' ($run.text -match '(?m)^\s+1  .*before a restore') $run.text
$run = Invoke-Cli $r @('restore-data', $before[0].Name, '--yes')
Add-Check 'restore: a restore can be undone, by name' ($run.code -eq 0 -and (Get-Content "$data\notes.json") -eq 'changed' -and (Test-Path "$data\added-later.txt")) $run.text
Add-Check "restore: and undoing it keeps the iPhone's pairing too" ((Get-Content "$data\radicale\phone\key.pem") -eq 'live')

# ---- new-release, bump, check --release and clean
# A repository with the version in its four places (and a README, which nothing reads), and a stand-in test runner
# that reports whatever counts.txt holds.
function New-VersionedRepo([string]$name) {
    $repo = New-TestRepo $name
    $work = $repo.work
    [IO.Directory]::CreateDirectory("$work\frontend") | Out-Null
    [IO.Directory]::CreateDirectory("$work\tests") | Out-Null
    [IO.File]::WriteAllText("$work\ASCS.ahk", "; A stand-in`r`n; Version 1.2.3`r`n#Requires AutoHotkey v2.0 64-bit`r`n#SingleInstance Force`r`nglobal ASCS_Version := `"1.2.3`"`r`n")
    [IO.File]::WriteAllText("$work\frontend\index.html", "<span id=`"sidebarVersion`" hidden>Maestro <span>1.2.3</span></span>`r`n")
    [IO.File]::WriteAllText("$work\frontend\calendar.js", "a = `"-//Aeolionware//ASCS 1.2.3//EN`";`r`nb = { name: `"VERSION`", value: `"2.0`" };`r`nc = `"-//Aeolionware//ASCS 1.2.3//EN`";`r`n")
    [IO.File]::WriteAllText("$work\README.md", "# App`r`n`r`n- ``tests\core.tests.ahk`` covers the core.`r`n")
    [IO.File]::WriteAllText("$work\CHANGELOG.md", "# Log`r`n`r`nThe newest release is first.`r`n`r`n## Version 1.2.3`r`n`r`nChecks at release: core 5, cli 7.`r`n")
    [IO.File]::WriteAllText("$work\tests\counts.txt", "core       PASS 5 FAIL 0`r`ncli        PASS 7 FAIL 0`r`n")
    [IO.File]::WriteAllText("$work\tests\run-tests.ps1", "Get-Content (Join-Path `$PSScriptRoot 'counts.txt') | ForEach-Object { Write-Host `$_ }`r`nif ((Get-Content (Join-Path `$PSScriptRoot 'counts.txt') -Raw) -match 'FAIL [1-9]') { exit 1 }`r`n")
    Invoke-QuietGit -C $work add -A; Invoke-QuietGit -C $work commit -m 'versioned'; Invoke-QuietGit -C $work push origin master
    return $repo
}
function Get-Changes([string]$folder) { @(& git -C $folder status --porcelain) }

$r = New-VersionedRepo release
$dev = "$($r.work)\_1.3"
$run = Invoke-Cli $r @('new-release', '1.3.0')
$log = if (Test-Path "$dev\CHANGELOG.md") { [IO.File]::ReadAllText("$dev\CHANGELOG.md") } else { '' }
Add-Check 'new-release: a checkout inside the main folder, on its branch' ($run.code -eq 0 -and (Test-Path "$dev\ASCS.ahk") -and (& git -C $dev branch --show-current) -eq 'feat/v1.3.0') $run.text
Add-Check 'new-release: the heading goes above the last release, in the file''s line endings' ($log.Contains("first.`r`n`r`n## Version 1.3.0 (in progress)`r`n`r`n## Version 1.2.3`r`n") -and -not ($log -replace "`r`n", '').Contains("`n")) $log
Add-Check 'new-release: nothing is committed, and only the CHANGELOG changed' ((Get-Rev $r feat/v1.3.0) -eq (Get-Rev $r master) -and ((Get-Changes $dev) -join '|') -eq ' M CHANGELOG.md') ((Get-Changes $dev) -join '|')
Add-Check 'new-release: the main folder is untouched' ((Get-Changes $r.work).Count -eq 0 -and (& git -C $r.work branch --show-current) -eq 'master')
Add-Check 'new-release: the version waits for bump' ([IO.File]::ReadAllText("$dev\ASCS.ahk").Contains('ASCS_Version := "1.2.3"'))
$run = Invoke-Cli $r @('new-release', '1.3.0')
Add-Check 'new-release: a version that has a branch is refused' ($run.code -ne 0 -and $run.text -match 'already a branch') $run.text
$run = Invoke-Cli $r @('new-release', '1.2.3')
Add-Check 'new-release: a version master already has is refused' ($run.code -ne 0 -and $run.text -match 'already has Version 1\.2\.3') $run.text
$run = Invoke-Cli $r @('new-release', '1.2.0')
Add-Check 'new-release: an older version is refused' ($run.code -ne 0 -and $run.text -match "isn't newer" -and -not (Test-Path "$($r.work)\_1.2")) $run.text
$run = Invoke-Cli $r @('new-release', '1.3')
Add-Check 'new-release: a version needs three numbers' ($run.code -ne 0 -and $run.text -match 'three numbers') $run.text
$run = Invoke-Cli $r @('new-release', '1.4.0', 'master')
Add-Check 'new-release: master as the branch is refused' ($run.code -ne 0 -and -not (Test-Path "$($r.work)\_1.4")) $run.text
[IO.Directory]::CreateDirectory("$($r.work)\_1.5") | Out-Null
$run = Invoke-Cli $r @('new-release', '1.5.0')
Add-Check 'new-release: a folder already there is refused' ($run.code -ne 0 -and $run.text -match 'already exists' -and (Get-OriginRev $r feat/v1.5.0) -eq '' -and -not (& git -C $r.work branch --list feat/v1.5.0)) $run.text
$run = Invoke-Cli $r @('new-release', '1.2.4', 'fix/v1.2.4')
Add-Check 'new-release: a named branch, and a patch version keeps its last number' ($run.code -eq 0 -and (& git -C "$($r.work)\_1.2.4" branch --show-current) -eq 'fix/v1.2.4') $run.text

$run = Invoke-Cli $r @('bump', '1.3.0')
Add-Check 'bump: refused on master' ($run.code -ne 0 -and $run.text -match 'never on master' -and (Get-Changes $r.work).Count -eq 0) $run.text
$run = Invoke-Cli $r @('bump', '1.3') '' $dev
Add-Check 'bump: a version needs three numbers' ($run.code -ne 0 -and $run.text -match 'three numbers') $run.text
$sidebar = [IO.File]::ReadAllText("$dev\frontend\index.html")
[IO.File]::WriteAllText("$dev\frontend\index.html", "<span>nothing here</span>`r`n")
$run = Invoke-Cli $r @('bump', '1.3.0') '' $dev
Add-Check 'bump: a missing place is named, and nothing changes' ($run.code -ne 0 -and $run.text -match 'sidebar' -and [IO.File]::ReadAllText("$dev\ASCS.ahk").Contains('ASCS_Version := "1.2.3"') -and [IO.File]::ReadAllText("$dev\frontend\calendar.js").Contains('ASCS 1.2.3//EN')) $run.text
[IO.File]::WriteAllText("$dev\frontend\index.html", $sidebar)
$run = Invoke-Cli $r @('bump', '1.3.0') '' $dev
$ahkText = [IO.File]::ReadAllText("$dev\ASCS.ahk"); $calendar = [IO.File]::ReadAllText("$dev\frontend\calendar.js")
Add-Check 'bump: all four places, and not the README (2.7.1)' ($run.code -eq 0 -and $ahkText.Contains("; Version 1.3.0`r`n") -and $ahkText.Contains('ASCS_Version := "1.3.0"') -and [IO.File]::ReadAllText("$dev\frontend\index.html").Contains('Maestro <span>1.3.0</span>') -and [IO.File]::ReadAllText("$dev\README.md") -ceq [IO.File]::ReadAllText("$($r.work)\README.md")) $run.text
Add-Check 'bump: both calendar ids, and not the iCalendar version' ([regex]::Matches($calendar, 'ASCS 1\.3\.0//EN').Count -eq 2 -and $calendar.Contains('value: "2.0"')) $calendar
Add-Check 'bump: no byte order mark, and the rest of each file as it was' ([IO.File]::ReadAllBytes("$dev\ASCS.ahk")[0] -eq 0x3B -and $ahkText.Replace('1.3.0', '1.2.3') -ceq [IO.File]::ReadAllText("$($r.work)\ASCS.ahk"))
Add-Check 'bump: commits nothing' ((Get-Rev $r feat/v1.3.0) -eq (Get-Rev $r master))
$run = Invoke-Cli $r @('status')
Add-Check 'bump: status reads what it wrote' ($run.text -match 'Version:\s+1\.3\.0, the same everywhere' -and $run.text -match 'Version:\s+1\.2\.3, the same everywhere') $run.text

# A version's checkout with its own command line (2.7.1): check, bump and
# commit-release hand over to it, once, with the input; the rest stay here.
[IO.Directory]::CreateDirectory("$dev\tools\cli") | Out-Null
[IO.File]::WriteAllText("$dev\tools\cli\Maestro-Cli.ps1", "`$line = if (`$args[0] -eq 'commit-release') { [Console]::In.ReadLine() } else { '' }`r`n`"handed: `$(`$args -join ' ') guard=`$env:MAESTRO_HANDED_OFF line=`$line`"`r`nexit 3`r`n")
$run = Invoke-Cli $r @('check', '--quick') '' $dev
Add-Check "hand-off: check in a version's checkout runs its own command line" ($run.code -eq 3 -and $run.text -match 'handed: check --quick guard=1') $run.text
$run = Invoke-Cli $r @('bump', '1.3.0') '' $dev
Add-Check 'hand-off: and bump' ($run.code -eq 3 -and $run.text -match 'handed: bump 1\.3\.0') $run.text
$run = Invoke-Cli $r @('commit-release', '1.3.0', '--dry-run') 'y'
Add-Check 'hand-off: commit-release names its version from anywhere, and the answer goes along' ($run.code -eq 3 -and $run.text -match 'handed: commit-release 1\.3\.0 --dry-run guard=1 line=y') $run.text
$run = Invoke-Cli $r @('status') '' $dev
Add-Check 'hand-off: status stays with the main folder' ($run.code -eq 0 -and $run.text -notmatch 'handed:') $run.text
$runner = [IO.File]::ReadAllText("$dev\tests\run-tests.ps1")
[IO.File]::WriteAllText("$dev\tests\run-tests.ps1", $runner + "Write-Host `"guard=[`$env:MAESTRO_HANDED_OFF]`"`r`n")
$env:MAESTRO_HANDED_OFF = '1'
$run = Invoke-Cli $r @('check') '' $dev
Remove-Item Env:\MAESTRO_HANDED_OFF
[IO.File]::WriteAllText("$dev\tests\run-tests.ps1", $runner)
Add-Check 'hand-off: once, never in a chain' ($run.code -eq 0 -and $run.text -notmatch 'handed:' -and $run.text -match 'Counts:') $run.text
Add-Check 'hand-off: what a handed-off run starts, such as the tests under commit-release, starts without the guard (2.20.0)' ($run.text -match 'guard=\[\]') $run.text
[IO.Directory]::Delete("$dev\tools", $true)

# check: the counts, and what a release still needs.
$run = Invoke-Cli $r @('check') '' $dev
Add-Check 'check: ends with the counts' ($run.code -eq 0 -and $run.text -match 'Counts:\s+core 5, cli 7') $run.text
$run = Invoke-Cli $r @('check', '--release', '--quick') '' $dev
Add-Check 'check --release: needs the tests' ($run.code -ne 0 -and $run.text -match 'Leave out --quick') $run.text
$run = Invoke-Cli $r @('check', '--release') '' $dev
Add-Check 'check --release: an "in progress" heading fails' ($run.code -ne 0 -and $run.text -match 'NOT READY' -and $run.text -match 'in progress' -and $run.text -match "newest entry doesn't have this run's counts") $run.text
[IO.File]::WriteAllText("$dev\CHANGELOG.md", $log.Replace('1.3.0 (in progress)', "1.3.0`r`n`r`nChecks at release: core 5, cli 7."))
Set-Content "$dev\added.txt" new
$run = Invoke-Cli $r @('check', '--release') '' $dev
Add-Check 'check --release: passes once the docs agree' ($run.code -eq 0 -and $run.text -match 'Release:\s+the version' -and $run.text -match 'All good') $run.text
Add-Check 'check --release: says a new file is not staged' ($run.text -match '1 new file\(s\)') $run.text
[IO.File]::WriteAllText("$dev\tests\counts.txt", "core       PASS 6 FAIL 0`r`ncli        PASS 7 FAIL 0`r`n")
$run = Invoke-Cli $r @('check', '--release') '' $dev
Add-Check 'check --release: counts from an older run fail' ($run.code -ne 0 -and $run.text -match "CHANGELOG's newest entry doesn't have this run's counts: core 6, cli 7") $run.text
[IO.File]::WriteAllText("$dev\tests\counts.txt", "core       PASS 5 FAIL 0`r`ncli        PASS 7 FAIL 0`r`n")
# Nothing reads the README (2.7.1): whatever it says, or with none, the release passes.
$readme = [IO.File]::ReadAllText("$dev\README.md")
[IO.File]::WriteAllText("$dev\README.md", "**Version:** 0.0.1  `r`n**Status:** 0.0.1 is complete (5 checks).`r`n")
$run = Invoke-Cli $r @('check', '--release') '' $dev
Add-Check "check --release: the README isn't read (2.7.1)" ($run.code -eq 0 -and $run.text -match 'All good') $run.text
$run = Invoke-Cli $r @('status')
Add-Check 'status: a README out of step is no disagreement' ($run.text -notmatch 'DISAGREES') $run.text
[IO.File]::Delete("$dev\README.md")
$run = Invoke-Cli $r @('check', '--release') '' $dev
Add-Check 'check --release: nor needed' ($run.code -eq 0 -and $run.text -match 'All good') $run.text
[IO.File]::WriteAllText("$dev\README.md", $readme)
[IO.File]::WriteAllText("$dev\frontend\index.html", $sidebar)
$run = Invoke-Cli $r @('check', '--release') '' $dev
Add-Check 'check --release: a version that disagrees fails' ($run.code -ne 0 -and $run.text -match "isn't the same everywhere" -and $run.text -match 'sidebar 1\.2\.3') $run.text
$run = Invoke-Cli $r @('bump', '1.3.0') '' $dev

# clean: only what's merged and pushed, with nothing left in it.
Invoke-QuietGit -C "$($r.work)\_1.2.4" checkout -- CHANGELOG.md
$run = Invoke-Cli $r @('clean', '--yes')
Add-Check 'clean: uncommitted work is kept' ($run.code -eq 0 -and $run.text -match 'uncommitted work' -and (Test-Path "$dev\added.txt")) $run.text
Add-Check 'clean: a new checkout nobody pushed is kept' ($run.text -match "fix/v1\.2\.4\], because its branch isn't pushed" -and (Test-Path "$($r.work)\_1.2.4")) $run.text
Invoke-QuietGit -C $dev add -A; Invoke-QuietGit -C $dev commit -m 'v1.3.0'
$run = Invoke-Cli $r @('clean', '--yes')
Add-Check 'clean: a branch not merged is kept' ($run.text -match "feat/v1\.3\.0\], because its branch isn't merged" -and (Test-Path $dev)) $run.text
$run = Invoke-Cli $r @('cut-release', 'feat/v1.3.0', '--yes')
Add-Check 'clean: (the release is cut)' ($run.code -eq 0) $run.text
[IO.Directory]::CreateDirectory("$dev\data") | Out-Null
$run = Invoke-Cli $r @('clean', '--yes')
Add-Check 'clean: a copy of your data is kept' ($run.text -match 'copy of your data' -and (Test-Path "$dev\data")) $run.text
[IO.Directory]::Delete("$dev\data")
$run = Invoke-Cli $r @('clean', '--yes') '' $dev
Add-Check 'clean: the checkout you stand in is kept' ($run.text -match "standing in it" -and (Test-Path $dev)) $run.text
$run = Invoke-Cli $r @('clean', '--dry-run')
Add-Check 'clean: a dry run lists it and changes nothing' ($run.code -eq 0 -and $run.text -match 'Removing:.*_1\.3' -and $run.text -match 'Dry run' -and (Test-Path $dev)) $run.text
$run = Invoke-Cli $r @('clean') 'n'
Add-Check 'clean: asks, and no means no' ($run.text -match 'Stopped' -and (Test-Path $dev)) $run.text
$run = Invoke-Cli $r @('clean') 'y'
Add-Check 'clean: removes the folder and the local branch' ($run.code -eq 0 -and -not (Test-Path $dev) -and -not (& git -C $r.work branch --list feat/v1.3.0)) $run.text
Add-Check 'clean: the branch stays on the remote, and the others stay' ((Get-OriginRev $r feat/v1.3.0) -ne '' -and (Test-Path "$($r.work)\_1.2.4") -and (& git -C $r.work branch --list fix/v1.2.4)) $run.text
Add-Check 'clean: the main folder is never touched' ((Test-Path "$($r.work)\ASCS.ahk") -and (Get-Changes $r.work).Count -eq 0)
$run = Invoke-Cli $r @('clean', '--force')
Add-Check 'clean: an unknown option is refused' ($run.code -ne 0) $run.text
# A checkout whose folder was deleted (2.7.2): status names it, clean forgets it.
Invoke-QuietGit -C $r.work worktree add "$($r.work)\_1.6" -b feat/v1.6.0
[IO.Directory]::Delete("$($r.work)\_1.6", $true)
$run = Invoke-Cli $r @('status')
Add-Check 'status: a checkout whose folder is gone is named, without git errors' ($run.code -eq 0 -and $run.text -match 'Missing:\s+its folder is gone' -and $run.text -notmatch 'fatal') $run.text
$run = Invoke-Cli $r @('clean', '--dry-run')
Add-Check 'clean: a dry run lists it to forget' ($run.text -match 'Forgetting:.*_1\.6' -and (& git -C $r.work worktree list) -match '_1\.6') $run.text
$run = Invoke-Cli $r @('clean', '--yes')
Add-Check 'clean: forgets it, and keeps its branch' ($run.code -eq 0 -and -not ((& git -C $r.work worktree list) -match '_1\.6') -and (& git -C $r.work branch --list feat/v1.6.0)) $run.text

# A main folder that doesn't ignore the checkout would list it as a new file.
$r = New-VersionedRepo unignored
Set-Content "$($r.work)\.gitignore" '/data/*'
Invoke-QuietGit -C $r.work add -A; Invoke-QuietGit -C $r.work commit -m 'no underscore rule'
$run = Invoke-Cli $r @('new-release', '1.3.0')
Add-Check 'new-release: refused when git would not ignore the checkout' ($run.code -ne 0 -and $run.text -match '\.gitignore' -and -not (Test-Path "$($r.work)\_1.3") -and -not (& git -C $r.work branch --list feat/v1.3.0)) $run.text

# With no folder named, the command works on the repository its own file is in,
# and a checkout's copy of it finds the main folder.
$r = New-VersionedRepo where
[IO.Directory]::CreateDirectory("$($r.work)\tools\cli") | Out-Null
Copy-Item $cli "$($r.work)\tools\cli\Maestro-Cli.ps1"
Invoke-QuietGit -C $r.work add -A; Invoke-QuietGit -C $r.work commit -m 'the command line'
$run = Invoke-Cli $r @('new-release', '1.3.0')
Remove-Item Env:\ASCS_REPO
foreach ($copy in "$($r.work)\tools\cli\Maestro-Cli.ps1", "$($r.work)\_1.3\tools\cli\Maestro-Cli.ps1") {
    $own = (& pwsh -NoProfile -File $copy clean --dry-run 2>&1 | ForEach-Object { "$_" }) -join "`n"
    $from = if ($copy -like '*\_1.3\*') { "a checkout's copy" } else { "the main folder's copy" }
    Add-Check "no folder named: $from works on the main folder" ($own -match ('Keeping:\s+' + [regex]::Escape("$($r.work)\_1.3 ")) -and $own -notmatch ('Keeping:\s+' + [regex]::Escape("$($r.work) "))) $own
}

# ---- commit-release (2.6.0): a release's checkout, staged and committed as you
# A release made ready the way the user's are: a checkout, bumped, its docs agreeing.
function New-ReadyRelease([string]$name) {
    $repo = New-VersionedRepo $name
    $folder = "$($repo.work)\_1.3"
    Invoke-Cli $repo @('new-release', '1.3.0') | Out-Null
    Invoke-Cli $repo @('bump', '1.3.0') '' $folder | Out-Null
    [IO.File]::WriteAllText("$folder\CHANGELOG.md", [IO.File]::ReadAllText("$folder\CHANGELOG.md").Replace('1.3.0 (in progress)', "1.3.0`r`n`r`nChecks at release: core 5, cli 7."))
    Set-Content "$folder\added.txt" new
    return @{ repo = $repo; folder = $folder }
}
function Get-Subject([string]$folder) { (& git -C $folder log -1 --format=%s).Trim() }

$ready = New-ReadyRelease commit
$r = $ready.repo; $dev = $ready.folder
$before = Get-Rev $r feat/v1.3.0
$run = Invoke-Cli $r @('commit-release', '--yes')
Add-Check 'commit-release: refused on master' ($run.code -ne 0 -and $run.text -match 'never master' -and (Get-Changes $r.work).Count -eq 0) $run.text
$run = Invoke-Cli $r @('commit-release', '1.4.0', '--yes')
Add-Check 'commit-release: a version with no checkout is refused' ($run.code -ne 0 -and $run.text -match 'no checkout for 1\.4\.0') $run.text
$run = Invoke-Cli $r @('commit-release', '1.3', '--yes')
Add-Check 'commit-release: a version needs three numbers' ($run.code -ne 0 -and $run.text -match 'three numbers') $run.text
$run = Invoke-Cli $r @('commit-release', '--force')
Add-Check 'commit-release: an unknown option is refused' ($run.code -ne 0 -and $run.text -match "doesn't know --force") $run.text

# What it would do, without doing it.
$run = Invoke-Cli $r @('commit-release', '1.3.0', '--dry-run')
Add-Check 'commit-release: a dry run shows the files, the message and you, and changes nothing' ($run.code -eq 0 -and $run.text -match 'new: added\.txt' -and $run.text -match 'Commit:\s+v1\.3\.0, as Test <test@example\.invalid>' -and $run.text -match 'Dry run' -and (Get-Rev $r feat/v1.3.0) -eq $before -and (Get-Changes $dev).Count -gt 0) $run.text
$run = Invoke-Cli $r @('commit-release', '1.3.0') 'n'
Add-Check 'commit-release: asks, and no means no' ($run.text -match 'Stopped' -and (Get-Rev $r feat/v1.3.0) -eq $before -and (Get-Changes $dev).Count -gt 0) $run.text

# A check that fails commits nothing.
[IO.File]::WriteAllText("$dev\tests\counts.txt", "core       PASS 5 FAIL 1`r`ncli        PASS 7 FAIL 0`r`n")
$run = Invoke-Cli $r @('commit-release', '1.3.0', '--yes')
Add-Check 'commit-release: a failing check commits and stages nothing' ($run.code -ne 0 -and $run.text -match "check --release didn't pass" -and (Get-Rev $r feat/v1.3.0) -eq $before -and @(& git -C $dev diff --cached --name-only).Count -eq 0) $run.text
[IO.File]::WriteAllText("$dev\tests\counts.txt", "core       PASS 5 FAIL 0`r`ncli        PASS 7 FAIL 0`r`n")

# A version that disagrees, or isn't the one named.
$sidebar = [IO.File]::ReadAllText("$dev\frontend\index.html")
[IO.File]::WriteAllText("$dev\frontend\index.html", $sidebar.Replace('1.3.0', '1.2.9'))
$run = Invoke-Cli $r @('commit-release', '--yes', '--no-check') '' $dev
Add-Check 'commit-release: a version that disagrees is refused' ($run.code -ne 0 -and $run.text -match "isn't the same everywhere" -and (Get-Rev $r feat/v1.3.0) -eq $before) $run.text
[IO.File]::WriteAllText("$dev\frontend\index.html", $sidebar)
Invoke-Cli $r @('bump', '1.3.5') '' $dev | Out-Null
$run = Invoke-Cli $r @('commit-release', '1.3.0', '--yes', '--no-check')
Add-Check 'commit-release: a checkout with another version written is refused' ($run.code -ne 0 -and $run.text -match 'has 1\.3\.5 written, not 1\.3\.0') $run.text
Invoke-Cli $r @('bump', '1.3.0') '' $dev | Out-Null

# No name to commit as.
& git -C $r.work config user.name ''
$run = Invoke-Cli $r @('commit-release', '1.3.0', '--yes', '--no-check')
Add-Check 'commit-release: with no git name, refused' ($run.code -ne 0 -and $run.text -match 'no user\.name' -and (Get-Rev $r feat/v1.3.0) -eq $before) $run.text
Invoke-QuietGit -C $r.work config user.name Test

# The whole path, standing in the checkout: checked, staged, committed as you.
$run = Invoke-Cli $r @('commit-release', '--yes') '' $dev
$body = (& git -C $dev log -1 --format=%B) -join "`n"
Add-Check 'commit-release: runs the check, then commits everything as v1.3.0' ($run.code -eq 0 -and $run.text -match 'All good' -and (Get-Subject $dev) -eq 'v1.3.0' -and (Get-Changes $dev).Count -eq 0 -and (& git -C $dev show --name-only --format= HEAD) -contains 'added.txt') $run.text
Add-Check 'commit-release: in your name alone' ((& git -C $dev log -1 --format='%an <%ae>|%cn') -eq 'Test <test@example.invalid>|Test' -and $body -notmatch 'Co-Authored-By') $body
Add-Check 'commit-release: pushes nothing without --cut' ((Get-OriginRev $r feat/v1.3.0) -eq '' -and $run.text -match 'Then: maestro cut-release') $run.text
$run = Invoke-Cli $r @('commit-release', '1.3.0', '--yes')
Add-Check 'commit-release: then, nothing to commit' ($run.code -ne 0 -and $run.text -match 'Nothing to commit') $run.text
Set-Content "$dev\more.txt" more
$after = Get-Rev $r feat/v1.3.0
$run = Invoke-Cli $r @('commit-release', '1.3.0', '--yes', '--no-check')
Add-Check 'commit-release: never a second commit of the same name' ($run.code -ne 0 -and $run.text -match 'already has a commit called v1\.3\.0' -and (Get-Rev $r feat/v1.3.0) -eq $after -and (Test-Path "$dev\more.txt")) $run.text

# --cut: committed, then cut.
$ready = New-ReadyRelease cut
$r = $ready.repo; $dev = $ready.folder
$run = Invoke-Cli $r @('commit-release', '1.3.0', '--cut', '--yes', '--no-check')
$tip = Get-Rev $r feat/v1.3.0
Add-Check 'commit-release --cut: committed, pushed, and master moved to it' ($run.code -eq 0 -and (Get-Subject $dev) -eq 'v1.3.0' -and (Get-OriginRev $r feat/v1.3.0) -eq $tip -and (Get-OriginRev $r master) -eq $tip -and (Get-Rev $r master) -eq $tip) $run.text

# ---- the launcher (2.7.1): maestro.cmd runs the newest copy of the command line
$launcher = Join-Path (Split-Path $cli) 'maestro.ps1'
$launchMain = Join-Path $scratch 'launch'
function New-LaunchCopy([string]$folder, [string]$says, [switch]$worktree, [string]$text = '') {
    [IO.Directory]::CreateDirectory("$folder\tools\cli") | Out-Null
    if ($worktree) { [IO.File]::WriteAllText("$folder\.git", 'gitdir: elsewhere') }
    $body = if ($text) { $text } else { "`$line = if (`$args -contains 'ask') { [Console]::In.ReadLine() } else { '' }`r`n`"${says}: `$(`$args -join '|') line=`$line`"`r`nexit 4`r`n" }
    [IO.File]::WriteAllText("$folder\tools\cli\Maestro-Cli.ps1", $body)
}
function Invoke-Launcher([string[]]$arguments, [string]$stdin = '') {
    $env:MAESTRO_MAIN = $launchMain
    try {
        $output = if ($stdin) { $stdin | & pwsh -NoProfile -File $launcher @arguments 2>&1 } else { & pwsh -NoProfile -File $launcher @arguments 2>&1 }
        $code = $LASTEXITCODE
    } finally { Remove-Item Env:\MAESTRO_MAIN }
    return @{ code = $code; text = ($output | ForEach-Object { "$_" }) -join "`n" }
}
New-LaunchCopy $launchMain 'main'
[IO.File]::WriteAllText("$launchMain\ASCS.ahk", "global ASCS_Version := `"1.2.3`"`r`n")
$run = Invoke-Launcher @('status')
Add-Check "launcher: with no newer checkout, the main folder's copy runs, its exit code kept" ($run.code -eq 4 -and $run.text -match '(?m)^main: status') $run.text
New-LaunchCopy "$launchMain\_1.2" 'old' -worktree
New-LaunchCopy "$launchMain\_1.3" 'v1.3' -worktree
New-LaunchCopy "$launchMain\_1.9" 'v1.9' -worktree
New-LaunchCopy "$launchMain\_1.10" 'v1.10'
$run = Invoke-Launcher @('commit-release', '1.9.0', '--cut', 'ask') 'y'
Add-Check "launcher: the newest checkout's copy runs, by number (1.9 over 1.3), every option and the answer passed on" ($run.code -eq 4 -and $run.text -match '(?m)^v1\.9: commit-release\|1\.9\.0\|--cut\|ask line=y') $run.text
Add-Check "launcher: a folder that isn't a checkout (no .git) is left alone" ($run.text -notmatch 'v1\.10') $run.text
New-LaunchCopy "$launchMain\_1.9.1" '' -worktree -text "this { isn't closed`r`n"
$run = Invoke-Launcher @('check')
Add-Check "launcher: a copy that doesn't parse is passed over, and said so" ($run.code -eq 4 -and $run.text -match '(?m)^v1\.9: check' -and $run.text -match '_1\.9\.1 has errors') $run.text
[IO.File]::WriteAllText("$launchMain\ASCS.ahk", "global ASCS_Version := `"1.9.1`"`r`n")
$run = Invoke-Launcher @('status')
Add-Check 'launcher: checkouts no newer than the main folder are left alone' ($run.text -match '(?m)^main: status' -and $run.text -notmatch 'has errors') $run.text
$text = [IO.File]::ReadAllText($launcher)
Add-Check 'launcher: ASCII, in CRLF' (-not ($text -match '[^\x00-\x7F]') -and -not ($text -replace "`r`n", '').Contains("`n")) ''

# ---- doctor (2.2.0): it reads this PC, so only what a stand-in repo decides is checked
$r = New-TestRepo doctor
$before = @(Get-ChildItem -LiteralPath $r.work -Recurse -Force -Name)
$run = Invoke-Cli $r @('doctor')
Add-Check 'doctor: a repo without WebViewToo or data fails' ($run.code -ne 0) $run.text
Add-Check 'doctor: names WebViewToo' ($run.text -match '!!\s+WebViewToo is missing') $run.text
Add-Check 'doctor: names the data folder' ($run.text -match "!!\s+There's no data folder") $run.text
Add-Check 'doctor: finds AutoHotkey' ($run.text -match 'OK\s+AutoHotkey 2\.') $run.text
Add-Check 'doctor: counts the problems' ($run.text -match '\d+ problem\(s\) found') $run.text
Add-Check 'doctor: changes nothing' ($null -eq (Compare-Object $before @(Get-ChildItem -LiteralPath $r.work -Recurse -Force -Name)))
$run = Invoke-Cli $r @('doctor', '--fix')
Add-Check 'doctor: takes no options' ($run.code -ne 0 -and $run.text -match 'takes no options') $run.text

# ---- isolate (2.2.0)
# The checkout these tests are in, for commands that only read it: isolate
# copies it out and preview writes to the scratch folder.
$checkout = Split-Path $PSScriptRoot -Parent
function Invoke-CliHere([string[]]$arguments) {
    $env:ASCS_REPO = $checkout
    Push-Location $checkout
    try { $output = & pwsh -NoProfile -File $cli @arguments 2>&1; $code = $LASTEXITCODE }
    finally { Pop-Location; Remove-Item Env:\ASCS_REPO -ErrorAction SilentlyContinue }
    return @{ code = $code; text = ($output | ForEach-Object { "$_" }) -join "`n" }
}
function Get-CopyPath([string]$text) { [regex]::Match($text, '(?m)^  (\S.*\\[\w.]+-\d{8}-\d{6}(?:-\d+)?)\s*$').Groups[1].Value }
$env:ASCS_ISOLATE_ROOT = Join-Path $scratch 'isolated'
$outside = Join-Path $scratch 'outside'
[IO.Directory]::CreateDirectory($outside) | Out-Null
[IO.File]::WriteAllText("$outside\keep.txt", 'keep')
$testKey = 'HKCU:\Software\MaestroIsolateTest'
# Each act would reach outside the copy; none must. Never() only has to be rewritten.
$standIn = @"
#Requires AutoHotkey v2.0 64-bit
#SingleInstance Force
#Warn
#NoTrayIcon
global ASCS_Version := "9.9.9"
F24 & l::DllCall("LockWorkStation")
`$^!+a::Reload()
global CalendarPort := 5232
SetTimer(Act, -100)
Act() {
    Run('"' A_ComSpec '" /c echo ran> "$outside\ran.txt"', , "Hide")
    FileAppend("inside", A_ScriptDir "\data\inside.txt")
    FileDelete("$outside\keep.txt")
    FileAppend("x", "$outside\made.txt")
    RegWrite("x", "REG_SZ", "HKCU\Software\MaestroIsolateTest", "v")
    try WinActivate("ahk_class Progman")
    inner := DllCall("kernel32\CreateFileW", "Str", A_ScriptDir "\data\opened.txt", "UInt", 0x40000000, "UInt", 0, "Ptr", 0, "UInt", 2, "UInt", 0x80, "Ptr", 0, "Ptr")
    if (inner != -1)
        DllCall("CloseHandle", "Ptr", inner)
    DllCall("kernel32\CreateFileW", "Str", "$outside\opened.txt", "UInt", 0x40000000, "UInt", 0, "Ptr", 0, "UInt", 2, "UInt", 0x80, "Ptr", 0, "Ptr")
    startup := Buffer(104, 0), NumPut("UInt", 104, startup), process := Buffer(24, 0)
    command := '"' A_ComSpec '" /c echo ran> "$outside\started.txt"'
    DllCall("kernel32\CreateProcessW", "Ptr", 0, "Str", command, "Ptr", 0, "Ptr", 0, "Int", 0, "UInt", 0x08000000, "Ptr", 0, "Ptr", 0, "Ptr", startup, "Ptr", process)
}
Never() {
    DllCall("PowrProf\SetSuspendState", "Int", 0, "Int", 0, "Int", 0)
    SoundSetMute(1)
    PostMessage(0x0112, 0xF170, 2, , "Program Manager")
}
"@
$r = New-TestRepo isolate
[IO.File]::WriteAllText("$($r.work)\ASCS.ahk", $standIn)
[IO.File]::WriteAllText("$scratch\probes.ahk", "SetTimer(() => Isolate_Note(`"probe`", `"hello`"), -50)`r`nFileDelete(`"$outside\keep.txt`")`r`n")
$run = Invoke-Cli $r @('isolate', '--run', '--for', '3', '--hook', "$scratch\probes.ahk")
$copy = Get-CopyPath $run.text
Add-Check 'isolate --run: runs clean' ($run.code -eq 0 -and $run.text -match 'Ran clean') $run.text
Add-Check 'isolate: names its copy' ($copy -and $copy.StartsWith($env:ASCS_ISOLATE_ROOT)) $run.text
Add-Check 'isolate: the main script is renamed' ((Test-Path "$copy\ASCS-Isolated.ahk") -and -not (Test-Path "$copy\ASCS.ahk"))
Add-Check 'isolate: a data folder of its own, marked as a test build' (Test-Path "$copy\data\test-build.txt")
$text = if ($copy) { [IO.File]::ReadAllText("$copy\ASCS-Isolated.ahk") } else { '' }
Add-Check 'isolate: Super becomes Pause' ($text.Contains('Pause & l::Isolate_Stub("LockWorkStation")')) $text
Add-Check 'isolate: the reload hotkey is left out' ($text.Contains('; (maestro isolate) $^!+a::')) $text
Add-Check 'isolate: the calendar port moves' ($text.Contains('5233') -and -not $text.Contains('5232')) $text
Add-Check 'isolate: sleep is stubbed' ($text.Contains('Isolate_Stub("PowrProf\SetSuspendState"')) $text
Add-Check 'isolate: turning the display off is stubbed' ($text.Contains('Isolate_Stub("PostMessage", 0x0112, 0xF170') -and $text -notmatch '(?<![\w.])PostMessage\(') $text
Add-Check 'isolate: warnings go to standard output' ($text -match '(?m)^#Warn All, StdOut') $text
Add-Check 'isolate: inside the copy still works' (Test-Path "$copy\data\inside.txt")
Add-Check 'isolate: no launch outside' (-not (Test-Path "$outside\ran.txt")) $run.text
Add-Check 'isolate: no delete outside' (Test-Path "$outside\keep.txt") $run.text
Add-Check 'isolate: no write outside' (-not (Test-Path "$outside\made.txt")) $run.text
Add-Check 'isolate: no registry write' (-not (Test-Path $testKey)) $run.text
Add-Check 'isolate: what was stopped is logged' ($run.text -match 'blocked\s+Run ' -and $run.text -match 'blocked\s+FileDelete ' -and $run.text -match 'blocked\s+FileAppend ' -and $run.text -match 'blocked\s+RegWrite\(') $run.text
Add-Check 'isolate: the probes ran, guarded too' ($run.text -match 'probe\s+hello' -and @([regex]::Matches($run.text, 'blocked\s+FileDelete ')).Count -eq 2) $run.text
Add-Check "isolate: another program's window isn't brought forward" ($run.text -match 'blocked\s+WinActivate explorer\.exe') $run.text
# 2.18.0: a program started through a DLL call, and files opened through one.
Add-Check 'isolate: DLL launches and file opens are rewritten' ($text.Contains('Isolate_Stub("kernel32\CreateProcessW"') -and $text.Contains('Isolate_DllFile("kernel32\CreateFileW"') -and $text -notmatch 'DllCall\("kernel32\\Create') $text
Add-Check 'isolate: no launch through a DLL call' (-not (Test-Path "$outside\started.txt") -and $run.text -match 'blocked\s+kernel32\\CreateProcessW\(') $run.text
Add-Check 'isolate: a file opened through a DLL call, inside the copy alone' ((Test-Path "$copy\data\opened.txt") -and -not (Test-Path "$outside\opened.txt") -and $run.text -match 'blocked\s+kernel32\\CreateFileW\(Str, ') $run.text
if (Test-Path $testKey) { Remove-Item $testKey -Recurse -Force }

# 2.14.7: maestro drive's stand-in games. The copy may start a program in its own
# drive\standins with a script there, and nothing else; and may close a process
# of its own, never another program.
$sleeper = Start-Process ping -ArgumentList '-n', '60', '127.0.0.1' -PassThru -WindowStyle Hidden
$standinProbe = @(
    'Standin(exe, script := "") => Isolate_MayRun(''"'' exe ''"'' (script = "" ? "" : '' "'' script ''"'')) ? 1 : 0',
    'StandinChecks() {',
    '    s := Isolate_Root "\drive\standins\"',
    '    Isolate_Note("standins", Standin(s "game.exe", s "game.ahk") Standin(s "game.exe") Standin(s "game.exe", "C:\game.ahk") Standin(s "sub\game.exe", s "sub\game.ahk") Standin(Isolate_Root "\game.exe", Isolate_Root "\game.ahk"))',
    "    Isolate_ProcessClose($($sleeper.Id))",
    '}',
    'SetTimer(StandinChecks, -50)'
) -join "`r`n"
[IO.File]::WriteAllText("$scratch\standins.ahk", $standinProbe)
$run = Invoke-Cli $r @('isolate', '--run', '--for', '3', '--hook', "$scratch\standins.ahk")
Add-Check 'isolate: a stand-in in drive\standins may start, with its script there, and nothing else' ($run.text -match 'standins\s+10000') $run.text
Add-Check "isolate: and another program isn't closed" ($run.text -match "blocked\s+ProcessClose $($sleeper.Id)" -and -not $sleeper.HasExited) $run.text
if (-not $sleeper.HasExited) { $sleeper.Kill() }

# 2.15.0: the Printer module's helper. Python, wherever it's installed, may run the
# copy's own helper only to play a recording kept in the copy, writing into the copy;
# never with a printer's settings.
$helperProbe = @(
    'Helper(script, replay, out) => Isolate_MayRun(''"C:\Py\pythonw.exe" -I "'' script ''" --replay "'' replay ''" --out "'' out ''" --parent 1'') ? 1 : 0',
    'HelperChecks() {',
    '    c := Isolate_Root',
    '    live := Isolate_MayRun(''"C:\Py\pythonw.exe" -I "'' c ''\lib\printer_status.py" --secrets "'' c ''\data\secrets.ini" --out "'' c ''\data\s.json" --parent 1'') ? 1 : 0',
    '    Isolate_Note("printerhelper", Helper(c "\lib\printer_status.py", c "\drive\r.jsonl", c "\data\s.json") Helper(c "\lib\printer_status.py", "C:\r.jsonl", c "\data\s.json") Helper(c "\lib\printer_status.py", c "\drive\r.jsonl", "C:\s.json") Helper("C:\lib\printer_status.py", c "\drive\r.jsonl", c "\data\s.json") live)',
    '    ; 2.18.0: iPhone Sync''s firewall rule (elevated netsh) and its certificate file (Explorer).',
    '    Isolate_Note("elevated", (Isolate_MayRun(''*RunAs "'' A_WinDir ''\System32\netsh.exe" advfirewall firewall delete rule name="Maestro iPhone sync"'') ? 1 : 0) (Isolate_MayRun(''*RunAs "'' c ''\radicale\venv\Scripts\pythonw.exe"'') ? 1 : 0) (Isolate_MayRun(''explorer.exe /select,"'' c ''\data\radicale\phone\ca.cer"'') ? 1 : 0))',
    '}',
    'SetTimer(HelperChecks, -50)'
) -join "`r`n"
[IO.File]::WriteAllText("$scratch\printerhelper.ahk", $helperProbe)
$run = Invoke-Cli $r @('isolate', '--run', '--for', '3', '--hook', "$scratch\printerhelper.ahk")
Add-Check "isolate: the printer helper may run only to play a recording in the copy, into the copy" ($run.text -match 'printerhelper\s+10000') $run.text
Add-Check "isolate: nothing runs elevated, nor Explorer, even the copy's own Python" ($run.text -match 'elevated\s+000') $run.text
# 2.14.7: the one secrets file a copy may hold is maestro drive's test calendar user.
$secretsCopy = Join-Path $scratch 'secrets-copy'
[IO.Directory]::CreateDirectory("$secretsCopy\data") | Out-Null
$secretsCases = [ordered]@{
    'drive' = "[Calendar]`r`nUser=drive`r`nPassword=0123456789abcdef0123456789abcdef`r`n"
    'more' = "[Calendar]`r`nUser=drive`r`nPassword=0123456789abcdef0123456789abcdef`r`n[RetroAchievements]`r`nKey=x`r`n"
    'user' = "[Calendar]`r`nUser=lion`r`nPassword=0123456789abcdef0123456789abcdef`r`n"
}
$secretsSeen = foreach ($case in $secretsCases.Keys) {
    [IO.File]::WriteAllText("$secretsCopy\data\secrets.ini", $secretsCases[$case])
    $found = & pwsh -NoProfile -Command ". '$cli' help *> `$null; @(Find-IsolationHazards '$secretsCopy') -join ';'" 2>&1
    "$case=$(if ("$found" -match 'secrets\.ini') { 'refused' } else { 'kept' })"
}
Add-Check "isolate: a copy keeps only drive's test calendar secrets" (($secretsSeen -join ',') -eq 'drive=kept,more=refused,user=refused') ($secretsSeen -join ',')

# Something the rewrite doesn't reach: no copy is left.
[IO.File]::WriteAllText("$($r.work)\ASCS.ahk", $standIn + "`r`nAlso() {`r`n    Run `"notepad.exe`"`r`n}`r`n")
$copies = @(Get-ChildItem -LiteralPath $env:ASCS_ISOLATE_ROOT -Directory).Count
$run = Invoke-Cli $r @('isolate')
Add-Check 'isolate: refuses a copy that could act outside' ($run.code -ne 0 -and $run.text -match 'could still act outside itself' -and $run.text -match 'without brackets') $run.text
Add-Check 'isolate: and deletes it' (@(Get-ChildItem -LiteralPath $env:ASCS_ISOLATE_ROOT -Directory).Count -eq $copies)
[IO.File]::WriteAllText("$($r.work)\ASCS.ahk", $standIn + "`r`nAlso() {`r`n    f := FileDelete`r`n}`r`n")
$run = Invoke-Cli $r @('isolate')
Add-Check 'isolate: refuses a built-in passed on' ($run.code -ne 0 -and $run.text -match 'passed on unguarded') $run.text
foreach ($bad in @(@('--for', '0'), @('--bogus'), @('--hook', "$scratch\missing.ahk"), @('--clean', '--run'))) {
    $run = Invoke-Cli $r (@('isolate') + $bad)
    Add-Check "isolate $($bad -join ' '): refused" ($run.code -ne 0) $run.text
}

# This checkout, whole: it passes its own scan and parse.
$run = Invoke-CliHere @('isolate')
$copy = Get-CopyPath $run.text
Add-Check 'isolate this checkout: exit 0' ($run.code -eq 0 -and $copy) $run.text
if ($copy) {
    Add-Check 'isolate this checkout: no data of yours' (-not (Test-Path "$copy\data\secrets.ini") -and @(Get-ChildItem "$copy\data" -Name).Count -eq 1)
    Add-Check 'isolate this checkout: no launcher' (-not (Test-Path "$copy\ASCS.Launcher.ahk"))
    # 2.14.4: the app's scripts, from the one list: the main one under the copy's name, and both workers.
    Add-Check "isolate this checkout: the app's scripts" ((Test-Path "$copy\ASCS-Isolated.ahk") -and -not (Test-Path "$copy\ASCS.ahk") -and (Test-Path "$copy\ASCS.DriveProbe.ahk") -and (Test-Path "$copy\ASCS.HardwareProbe.ahk"))
    $games = [IO.File]::ReadAllText("$copy\lib\features\Games.ahk")
    Add-Check 'isolate this checkout: game launches are guarded' ($games.Contains('Isolate_Run("steam://') -and $games -notmatch '(?<![\w.])Run\(')
    $desktops = [IO.File]::ReadAllText("$copy\lib\features\Desktops.ahk")
    Add-Check 'isolate this checkout: window activation is guarded' ($desktops.Contains('Isolate_WinActivate("ahk_id " hwnd)') -and $desktops -notmatch '(?<![\w.])WinActivate\(')
    Add-Check 'isolate this checkout: Super is Pause' ([IO.File]::ReadAllText("$copy\lib\features\SuperKey.ahk") -match 'Pause & ')
    Add-Check 'isolate this checkout: turning the display off is stubbed' ([IO.File]::ReadAllText("$copy\lib\features\Power.ahk").Contains('Isolate_Stub("PostMessage", 0x0112, 0xF170'))
    $mixer = [IO.File]::ReadAllText("$copy\lib\features\Mixer.ahk")
    Add-Check 'isolate this checkout: media keys are stubbed' ($mixer.Contains('Isolate_Stub("Send", "{Media_Play_Pause}")') -and $mixer -notmatch '(?<![\w.])Send\(')
    Add-Check "isolate this checkout: an app's volume and mute are stubbed" ($mixer.Contains('Isolate_Stub("ComCall", 3, simpleVolume') -and $mixer.Contains('Isolate_Stub("ComCall", 5, simpleVolume') -and $mixer -notmatch '(?<![\w.])ComCall\(\s*[35]\s*,\s*simpleVolume')
    $phone = [IO.File]::ReadAllText("$copy\lib\features\PhoneSync.ahk")
    Add-Check "isolate this checkout: the iPhone's server doesn't start, and its log opens only inside" ($phone.Contains('Isolate_Stub("kernel32\CreateProcessW"') -and $phone.Contains('Isolate_DllFile("kernel32\CreateFileW"') -and $phone -notmatch 'DllCall\(\s*"kernel32\\Create')
}

# --clean removes only what isolate marked.
[IO.Directory]::CreateDirectory("$env:ASCS_ISOLATE_ROOT\not-a-copy") | Out-Null
$run = Invoke-Cli $r @('isolate', '--clean')
Add-Check 'isolate --clean: removes the copies' ($run.code -eq 0 -and (@(Get-ChildItem -LiteralPath $env:ASCS_ISOLATE_ROOT -Directory -Name) -join ',') -eq 'not-a-copy') $run.text
Remove-Item Env:\ASCS_ISOLATE_ROOT

# ---- drive's channel (2.14.7): a request with no answer fails by name, in time
$instrument = Join-Path (Split-Path $PSScriptRoot -Parent) 'tools\cli\drive\instrument.js'
$channel = Join-Path $scratch 'channel'
[IO.Directory]::CreateDirectory($channel) | Out-Null
$channelPage = @'
<!DOCTYPE html><html><body><pre id="results">not run</pre>
<script src="INSTRUMENT"></script>
<script>
(async () => {
    const drive = window.__maestroDrive;
    drive.answerLimit = 200;
    const answered = drive.request("resize", "1,2");
    const lost = drive.request("hide");
    const late = drive.request("show");
    const ids = drive.take().split("\n").map(line => Number(line.split("\t")[0]));
    drive.reply(ids[0], "ok");
    const out = ["answered=" + await answered];
    for (const [name, request] of [["lost", lost], ["late", late]]) {
        try { out.push(name + "=answered " + await request); } catch (error) { out.push(name + "=" + error.message); }
    }
    drive.reply(ids[2], "too late");
    out.push("waiting=" + drive.replies.size);
    document.getElementById("results").textContent = out.join("\n");
})().catch(error => { document.getElementById("results").textContent = "error " + error.message; });
</script></body></html>
'@
[IO.File]::WriteAllText("$channel\channel.html", $channelPage.Replace('INSTRUMENT', 'file:///' + $instrument.Replace('\', '/')), [Text.UTF8Encoding]::new($false))
$edge = @("${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe", "$env:ProgramFiles\Microsoft\Edge\Application\msedge.exe") | Where-Object { Test-Path $_ } | Select-Object -First 1
$process = Start-Process $edge -ArgumentList @('--headless=new', '--disable-gpu', '--allow-file-access-from-files', '--no-first-run', '--disable-sync',
    '--disable-features=msImplicitSignin', '--disable-background-networking', '--disable-component-update', "--user-data-dir=`"$channel\edge`"",
    '--virtual-time-budget=5000', '--dump-dom', ('file:///' + "$channel\channel.html".Replace('\', '/'))) -RedirectStandardOutput "$channel\dom.html" -RedirectStandardError "$channel\edge.err" -PassThru -NoNewWindow `
    -Environment @{ __COMPAT_LAYER = $null }   # as run-tests.ps1 starts Edge (2.18.0)
if (-not $process.WaitForExit(40000)) { $process.Kill($true) }
$found = [regex]::Match((Get-Content -LiteralPath "$channel\dom.html" -Raw -Encoding utf8), '<pre id="results">([\s\S]*?)</pre>')
$said = if ($found.Success) { [Net.WebUtility]::HtmlDecode($found.Groups[1].Value).Replace("`r", '') } else { '' }
Add-Check 'drive channel: an answered request resolves with its answer' ($said -match '(?m)^answered=ok$') $said
Add-Check 'drive channel: an unanswered request fails in its time limit, naming itself' ($said -match '(?m)^lost=no answer to the hide request in 0\.2 s$') $said
Add-Check 'drive channel: an answer after the limit is ignored, and nothing waits on' ($said -match '(?m)^late=no answer to the show request in 0\.2 s$' -and $said -match '(?m)^waiting=0$') $said

# 2.14.7: drive keeps the PC awake while it runs (a run once lost four minutes to
# Windows' idle sleep) and lets it sleep again after, even when a run throws.
$awake = & pwsh -NoProfile -Command ". '$cli' help *> `$null; `$on = Set-KeepAwake `$true; `$off = Set-KeepAwake `$false; `$after = Set-KeepAwake `$false; '{0:x8} {1:x8}' -f `$off, `$after" 2>&1
Add-Check 'drive: asks Windows to keep the PC awake, and clears it' ("$awake".Trim() -eq '80000001 80000000') "$awake"
$driveText = [regex]::Match([IO.File]::ReadAllText($cli), '(?s)function Invoke-Drive\(.*?\n\}\r?\n').Value
Add-Check 'drive: the runs hold it, and a finally clears it' ($driveText -match '(?s)Set-KeepAwake \$true \| Out-Null\s+try \{\s+for \(\$run = 1;.*\} finally \{\s+Set-KeepAwake \$false') 'not found in Invoke-Drive'
$sleepText = & pwsh -NoProfile -Command ". '$cli' help *> `$null; `$at = [datetime]'2026-12-01 11:31:24'; (Format-Sleeps @([pscustomobject]@{ Slept = `$at; Woke = `$at.AddSeconds(263) })) + '|' + (Format-Sleeps @())" 2>&1
Add-Check 'drive: an unfinished run says when the PC slept' ("$sleepText".Trim() -eq 'the PC slept from 11:31:24 to 11:35:47|') "$sleepText"

# ---- preview (2.2.0)
$run = Invoke-CliHere @('preview', '--list')
Add-Check 'preview --list: lists the scenes' ($run.code -eq 0 -and $run.text -match '(?m)^home$' -and $run.text -match '(?m)^games$') $run.text
# 2.14.1: scenes made in a loop, with a digit in their names, are scenes too; start-screen.ps1 asks for them.
Add-Check 'preview --list: lists the scenes made in a loop' ($run.text -match '(?m)^start-screen-arm-0$' -and $run.text -match '(?m)^start-screen-arm-40$') $run.text
$armShot = "$scratch\preview-arm\start-screen-arm-0-1600.png"
$armRun = (& pwsh -NoProfile -File "$checkout\tests\preview\preview.ps1" -OutDir "$scratch\preview-arm" -Scenes 'start-screen-arm-0' -Sizes '1600x800' 2>&1) -join "`n"
Add-Check 'preview: draws a start screen frame asked for by name' ((Test-Path $armShot) -and (Get-Item $armShot).Length -gt 5000) $armRun
$run = Invoke-CliHere @('preview')
Add-Check 'preview: needs a scene' ($run.code -ne 0 -and $run.text -match 'Name a scene') $run.text
$run = Invoke-CliHere @('preview', 'home', '--size', '2540')
Add-Check 'preview: refuses a size without a height' ($run.code -ne 0 -and $run.text -match "isn't a size") $run.text
$run = Invoke-CliHere @('preview', 'no-such-scene', '--to', "$scratch\preview-unknown")
Add-Check 'preview: refuses an unknown scene' ($run.code -ne 0 -and $run.text -match 'Unknown scene: no-such-scene') $run.text
$png = "$scratch\preview\home-2540.png"
$run = Invoke-CliHere @('preview', 'home', '--to', "$scratch\preview")
Add-Check 'preview: renders a scene' ($run.code -eq 0 -and (Test-Path $png) -and (Get-Item $png).Length -gt 20000) $run.text
Add-Check 'preview: lists what it wrote' ($run.text.Contains($png)) $run.text
# 2.14.0: two style dumps of the same scenes match, so a comparison can prove a
# change to the stylesheets changed nothing. These three differed every run before.
$stylesScenes = 'sounds-output,shift-system,conservatory-quiz-options'
# The first run is watched: its browsers run at idle priority (2.14.0). A browser lowered every
# two seconds can be seen at Edge's own priority before its first lowering, so only one past that counts.
$dump = Start-Process pwsh -ArgumentList '-NoProfile', '-File', "`"$checkout\tests\preview\preview.ps1`"", '-OutDir', "`"$scratch\styles-a`"", '-Styles', '-Scenes', $stylesScenes -PassThru -WindowStyle Hidden
$idleSeen = 0; $otherSeen = 0; $browsers = @{}
while (-not $dump.HasExited) {
    foreach ($edgeProcess in Get-CimInstance Win32_Process -Filter "Name='msedge.exe'" -Property ProcessId, CommandLine, CreationDate) {
        $line = "$($edgeProcess.CommandLine)"
        if (-not $line.Contains("ascs-preview-$($dump.Id)-edge")) { continue }
        # 2.14.4: what each browser was started with (its own processes have a --type).
        if (-not $line.Contains('--type=')) { $browsers[$edgeProcess.ProcessId] = $line }
        if (((Get-Date) - $edgeProcess.CreationDate).TotalSeconds -lt 2.5) { continue }
        $found = Get-Process -Id $edgeProcess.ProcessId -ErrorAction SilentlyContinue
        if ($found) { if ($found.PriorityClass -eq 'Idle') { $idleSeen++ } else { $otherSeen++ } }
    }
    Start-Sleep -Milliseconds 250
}
Add-Check 'preview: its browsers run at idle priority' ($idleSeen -gt 0 -and $idleSeen -ge 9 * $otherSeen) "idle $idleSeen, other $otherSeen"
# 2.14.4: a new profile signed in to Windows' Microsoft account and started Edge Sync.
$signing = @($browsers.Values | Where-Object { -not ($_.Contains('--disable-sync') -and $_.Contains('--disable-features=msImplicitSignin')) })
Add-Check 'preview: its browsers start without sync or signing in' ($browsers.Count -gt 0 -and -not $signing.Count) "browsers $($browsers.Count), signing in: $($signing -join "`n")"
& pwsh -NoProfile -File "$checkout\tests\preview\preview.ps1" -OutDir "$scratch\styles-b" -Styles -Scenes $stylesScenes | Out-Null
$compared = (& pwsh -NoProfile -File "$checkout\tests\preview\compare-styles.ps1" -Before "$scratch\styles-a" -After "$scratch\styles-b") -join "`n"
Add-Check 'preview -Styles: two runs of the same scenes match' ($compared -match '3 scenes compared, 0 differ') $compared
# 2.14.4: now and then Edge stalls before its screenshot. A launch past -Timeout is stopped with
# everything it started and tried once more; -Timeout 0 makes every launch stall.
$stall = Start-Process pwsh -ArgumentList '-NoProfile', '-File', "`"$checkout\tests\preview\preview.ps1`"", '-OutDir', "`"$scratch\preview-stall`"", '-Scenes', 'home', '-Timeout', '0' -PassThru -WindowStyle Hidden -RedirectStandardOutput "$scratch\preview-stall.txt"
$stall.WaitForExit()
$stallText = [IO.File]::ReadAllText("$scratch\preview-stall.txt")
Add-Check 'preview: a stalled scene is tried once more' ($stallText -match 'timed out: home, trying again' -and $stallText -match '(?m)^timed out: home\r?$') $stallText
$stallLeft = @(Get-CimInstance Win32_Process -Filter "Name='msedge.exe'" -Property CommandLine | Where-Object { "$($_.CommandLine)".Contains("ascs-preview-$($stall.Id)") }).Count
$stallLeft += @(Get-ChildItem -LiteralPath ([IO.Path]::GetTempPath()) -Filter "ascs-preview-$($stall.Id)*").Count
Add-Check 'preview: a stalled run leaves no browser or folder behind' ($stallLeft -eq 0) "$stallLeft left"

# ---- try and status, with stand-ins for ASCS.ahk
$standIn = @'
#Requires AutoHotkey v2.0 64-bit
#SingleInstance Force
#NoTrayIcon
Persistent()
OnError((*) => ExitApp(9))
OnMessage(DllCall("RegisterWindowMessage", "Str", "Aeolionware.ASCS.Exit", "UInt"), (*) => (SetTimer(() => ExitApp(), -1), 1))
'@
$stubborn = "#Requires AutoHotkey v2.0 64-bit`r`n#SingleInstance Force`r`n#NoTrayIcon`r`nPersistent()`r`n"

function Get-StandIns([string]$folder) {
    @(Get-CimInstance Win32_Process -Filter "Name='AutoHotkey64.exe'" | Where-Object { $_.CommandLine -like "*`"$folder\ASCS.ahk`"*" })
}
function Start-StandIn([string]$folder) {
    Start-Process $ahk -ArgumentList "`"$folder\ASCS.ahk`"" -WorkingDirectory $folder | Out-Null
    Wait-Until { (Get-StandIns $folder).Count -eq 1 } | Out-Null
}
function Wait-Until([scriptblock]$condition) {
    for ($i = 0; $i -lt 40; $i++) { if (& $condition) { return $true }; Start-Sleep -Milliseconds 250 }
    return $false
}

try {
    $r = New-TestRepo trying
    $main = $r.work
    $dev = "$($r.base)\dev"
    [IO.File]::WriteAllText("$main\ASCS.ahk", $standIn)
    [IO.File]::WriteAllText("$main\CHANGELOG.md", "# Log`r`n`r`n## Version 1`r`n")
    Invoke-QuietGit -C $main add -A; Invoke-QuietGit -C $main commit -m 'stand-in'
    $run = Invoke-Cli $r @('try')
    Add-Check 'try: no second checkout says how to make one' ($run.code -ne 0 -and $run.text -match 'git worktree add') $run.text

    Invoke-QuietGit -C $main worktree add $dev -b feat/two
    [IO.Directory]::CreateDirectory("$main\data\radicale\collections") | Out-Null
    [IO.Directory]::CreateDirectory("$main\data\WebView2\Default\Code Cache") | Out-Null
    $notes = '{"notes":["real"]}'
    [IO.File]::WriteAllText("$main\data\notes.json", $notes)
    [IO.File]::WriteAllText("$main\data\secrets.ini", 'secret')
    [IO.File]::WriteAllText("$main\data\WebView2\Default\Code Cache\junk", 'x')
    $config = "[auth]`r`nhtpasswd_filename = $main\data\radicale\users`r`n[storage]`r`nfilesystem_folder = $($main.ToLower())\data\radicale\collections`r`n"
    [IO.File]::WriteAllText("$main\data\radicale\config", $config)

    # Refusals, before anything closes.
    [IO.Directory]::CreateDirectory("$dev\data") | Out-Null
    [IO.File]::WriteAllText("$dev\data\mine.txt", 'not made by try')
    # A test build's copy left behind: restore says it works on the real data.
    $run = Invoke-Cli $r @('restore-data')
    Add-Check 'restore: with no test copy about, says nothing of one' ($run.code -eq 0 -and $run.text -notmatch 'test build') $run.text
    [IO.File]::WriteAllText("$dev\data\test-build.txt", 'x')
    $run = Invoke-Cli $r @('restore-data')
    Add-Check "restore: the list names a test build's copy, and says it isn't touched" ($run.code -eq 0 -and $run.text -match [regex]::Escape("$dev\data") -and $run.text -match 'your real data') $run.text
    $run = Invoke-Cli $r @('restore-data', '1') 'n'
    Add-Check 'restore: and says so again before asking' ($run.text -match "test build's copy" -and $run.text -match 'Nothing was changed' -and (Test-Path "$dev\data\mine.txt")) $run.text
    [IO.File]::Delete("$dev\data\test-build.txt")
    Start-StandIn $main
    $run = Invoke-Cli $r @('try')
    Add-Check "try: won't touch a data folder it didn't make" ($run.code -ne 0 -and $run.text -match 'left alone' -and (Test-Path "$dev\data\mine.txt")) $run.text
    Add-Check 'try: and the real ASCS keeps running' ((Get-StandIns $main).Count -eq 1)
    [IO.Directory]::Delete("$dev\data", $true)

    # The way in.
    $run = Invoke-Cli $r @('try')
    Add-Check 'try: runs' ($run.code -eq 0) $run.text
    Add-Check 'try: says what stays real, iPhone sync included' ($run.text -match 'Still real' -and $run.text -match 'iPhone sync server, its firewall rule') $run.text
    Add-Check 'try: the real ASCS closed' (Wait-Until { (Get-StandIns $main).Count -eq 0 })
    Add-Check 'try: the test build started' (Wait-Until { (Get-StandIns $dev).Count -eq 1 })
    Add-Check 'try: the data was copied' ((Test-Path "$dev\data\notes.json") -and [IO.File]::ReadAllText("$dev\data\notes.json") -eq $notes)
    Add-Check 'try: the copy is marked' (Test-Path "$dev\data\test-build.txt")
    Add-Check 'try: the real data is not marked' (-not (Test-Path "$main\data\test-build.txt"))
    Add-Check 'try: caches are skipped' (-not (Test-Path "$dev\data\WebView2\Default\Code Cache"))
    $copied = [IO.File]::ReadAllText("$dev\data\radicale\config")
    Add-Check "try: the copy's calendar points at the copy" ($copied.IndexOf("$main\data", [StringComparison]::OrdinalIgnoreCase) -lt 0 -and $copied -match [regex]::Escape("$dev\data\radicale\users") -and $copied -match [regex]::Escape("$dev\data\radicale\collections")) $copied
    Add-Check "try: the real calendar config is untouched" ([IO.File]::ReadAllText("$main\data\radicale\config") -ceq $config)
    $run = Invoke-Cli $r @('try')
    Add-Check 'try: refuses to start twice' ($run.code -ne 0 -and $run.text -match 'already trying') $run.text
    $run = Invoke-Cli $r @('status')
    Add-Check 'status: names the test build' ($run.code -eq 0 -and $run.text -match 'test build' -and $run.text -match [regex]::Escape($dev)) $run.text

    # The way back, with changes made in the copy.
    [IO.File]::WriteAllText("$dev\data\notes.json", '{"notes":["test"]}')
    $run = Invoke-Cli $r @('try', '--end')
    Add-Check 'end: runs' ($run.code -eq 0) $run.text
    Add-Check 'end: the test build closed' (Wait-Until { (Get-StandIns $dev).Count -eq 0 })
    Add-Check 'end: the real ASCS started' (Wait-Until { (Get-StandIns $main).Count -eq 1 })
    Add-Check 'end: the copy and its secrets are gone' (-not (Test-Path "$dev\data"))
    Add-Check "end: the real notes didn't change" ([IO.File]::ReadAllText("$main\data\notes.json") -eq $notes)
    Add-Check 'end: the real secrets are still there' (Test-Path "$main\data\secrets.ini")

    # Status on the real one.
    $run = Invoke-Cli $r @('status')
    Add-Check 'status: names the real Maestro' ($run.text -match 'your real Maestro') $run.text
    Add-Check 'status: up to date' ($run.text -match 'up to date') $run.text
    Add-Check 'status: the changelog' ($run.text -match 'Changelog: Version 1') $run.text
    $run = Invoke-Cli $r @('restore-data', '1', '--yes')
    Add-Check 'restore: refuses while Maestro is running' ($run.code -ne 0 -and $run.text -match 'is running' -and [IO.File]::ReadAllText("$main\data\notes.json") -eq $notes) $run.text
    Start-Sleep -Seconds 2
    [IO.File]::WriteAllText("$main\ASCS.ahk", $standIn + "`r`n")
    $run = Invoke-Cli $r @('status')
    Add-Check 'status: older code is flagged' ($run.text -match 'OLDER') $run.text
    [IO.File]::WriteAllText("$main\data\ASCS_Log.txt", "2020-01-01 10:00:00 | Page error: old`r`n2020-01-01 10:00:01 | ASCS 1 initialized.`r`n2020-01-01 10:00:02 | Page error: new one`r`n")
    $run = Invoke-Cli $r @('status')
    Add-Check 'status: counts only errors since the last start' ($run.text -match '1 problem' -and $run.text -match 'new one' -and $run.text -notmatch 'error: old') $run.text
    Invoke-QuietGit -C $main checkout -- ASCS.ahk
    [IO.Directory]::CreateDirectory("$main\frontend") | Out-Null
    [IO.File]::WriteAllText("$main\frontend\index.html", "Maestro <span>1.0.0</span>`r`n")
    [IO.File]::WriteAllText("$main\ASCS.ahk", $standIn + "`r`n; Version 1.0.1`r`n")
    $run = Invoke-Cli $r @('status')
    Add-Check 'status: a version that disagrees is flagged' ($run.text -match 'DISAGREES') $run.text
    Invoke-QuietGit -C $main checkout -- ASCS.ahk
    [IO.File]::Delete("$main\frontend\index.html")

    # An ASCS that won't close: nothing else happens.
    (Get-StandIns $main) | ForEach-Object { Stop-Process -Id $_.ProcessId -Force }
    Wait-Until { (Get-StandIns $main).Count -eq 0 } | Out-Null
    [IO.File]::WriteAllText("$main\ASCS.ahk", $stubborn)
    Start-StandIn $main
    $run = Invoke-Cli $r @('try')
    Add-Check "try: an ASCS that won't close stops it" ($run.code -ne 0 -and $run.text -match 'did not close') $run.text
    Add-Check 'try: and nothing was copied or started' (-not (Test-Path "$dev\data") -and (Get-StandIns $dev).Count -eq 0)

    # A version names its checkout (2.7.1): with two about, the list says how.
    $release = "$main\_9.1"
    Invoke-QuietGit -C $main worktree add $release -b feat/v9.1.0
    $run = Invoke-Cli $r @('try')
    Add-Check 'try: with two checkouts, names them, a version by its number' ($run.code -ne 0 -and $run.text -match 'maestro try 9\.1\b' -and $run.text -match [regex]::Escape("maestro try $dev")) $run.text
    $run = Invoke-Cli $r @('try', '9.9.9')
    Add-Check "try: a version with no checkout says so" ($run.code -ne 0 -and $run.text -match 'no checkout for 9\.9\.9') $run.text
    foreach ($version in '9.1.0', '9.1') {
        $run = Invoke-Cli $r @('try', $version)
        Add-Check "try: $version finds its checkout (and stops at the ASCS that won't close)" ($run.code -ne 0 -and $run.text -match 'did not close' -and $run.text -notmatch 'no checkout') $run.text
    }
    Add-Check "try: and nothing was copied to the version's checkout" (-not (Test-Path "$release\data"))

    # ---- try --end's removal of a copy (2.20.0), its functions on their own:
    # what runs from the copy is stopped, and the marker goes last, so a removal
    # cut short is finished by the next one. Never run against a real checkout.
    $parsed = [System.Management.Automation.Language.Parser]::ParseFile($cli, [ref]$null, [ref]$null)
    foreach ($name in 'Remove-TestData', 'Get-CopyProcesses', 'Stop-CopyProcesses', 'Test-SamePath') {
        $definition = $parsed.Find({ param($node) $node -is [System.Management.Automation.Language.FunctionDefinitionAst] -and $node.Name -eq $name }, $true)
        . ([scriptblock]::Create($definition.Extent.Text))
    }
    function Stop-WithError([string]$message) { throw $message }
    $Repo = Join-Path $scratch 'removal-real'
    $TestMarker = 'test-build.txt'
    $build = Join-Path $scratch 'removal-build'
    $copyData = Join-Path $build 'data'
    [IO.Directory]::CreateDirectory("$copyData\radicale\venv\Scripts") | Out-Null
    Set-Content "$copyData\$TestMarker" 'Made by maestro try.'
    Set-Content "$copyData\secrets.ini" 'stand-in'
    $held = [IO.File]::Open("$copyData\radicale\venv\Scripts\held.bin", 'Create', 'ReadWrite', 'None')
    try { $problem = Remove-TestData $build 0 1 } finally { $held.Dispose() }
    Add-Check 'try --end: a file in use stops the removal and is named' ($problem -match 'held\.bin') $problem
    Add-Check 'try --end: the rest goes, the marker last, so the copy is still known' ((Test-Path "$copyData\$TestMarker") -and -not (Test-Path "$copyData\secrets.ini"))
    $problem = Remove-TestData $build 0 1
    Add-Check 'try --end: run again, it finishes' ($problem -eq '' -and -not (Test-Path $copyData)) $problem

    [IO.Directory]::CreateDirectory("$copyData\bin") | Out-Null
    Set-Content "$copyData\$TestMarker" 'Made by maestro try.'
    Copy-Item "$env:SystemRoot\System32\PING.EXE" "$copyData\bin\ping.exe"
    $runner = Start-Process "$copyData\bin\ping.exe" -ArgumentList '-n', '60', '127.0.0.1' -WindowStyle Hidden -PassThru
    try { $problem = Remove-TestData $build 1 1 } finally { Stop-Process -Id $runner.Id -Force -ErrorAction SilentlyContinue }
    $runner.WaitForExit(5000) | Out-Null
    Add-Check 'try --end: what runs from the copy is stopped, and the copy removed' ($problem -eq '' -and $runner.HasExited -and -not (Test-Path $copyData)) $problem

    [IO.Directory]::CreateDirectory($copyData) | Out-Null
    Set-Content "$copyData\secrets.ini" 'stand-in'
    $refused = ''
    try { $null = Remove-TestData $build 0 1 } catch { $refused = "$_" }
    Add-Check "try --end: a data folder without the marker is left alone" ($refused -match "wasn't made by maestro try" -and (Test-Path "$copyData\secrets.ini")) $refused
} finally {
    Remove-Item Env:\ASCS_REPO -ErrorAction SilentlyContinue
    # Only stand-ins under this run's temp folder.
    Get-CimInstance Win32_Process -Filter "Name='AutoHotkey64.exe'" | Where-Object { $_.CommandLine -like "*$scratch*" } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
    Start-Sleep -Milliseconds 300
    try { [IO.Directory]::Delete($scratch, $true) } catch { }
    Remove-Item Env:\ASCS_BACKUPS -ErrorAction SilentlyContinue
    Remove-Item Env:\ASCS_ISOLATE_ROOT -ErrorAction SilentlyContinue
}

"PASS $passed FAIL $($failures.Count)"
$failures
