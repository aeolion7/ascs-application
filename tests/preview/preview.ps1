<#
    Headless previews of the real page with fake data (2.0.0). Nothing here talks
    to the running ASCS or reads the data folder.
      pwsh -File tests\preview\preview.ps1 -OutDir <folder> [-Scenes home,games] [-Sizes 2540x1224,3440x1395] [-TextSize 120] [-Audit | -Styles] [-Timeout 90]
      pwsh -File tests\preview\preview.ps1 -List
    Writes <scene>-<width>.png, and with -Audit <scene>-<width>.json. -Styles writes
    only <scene>-<width>.styles.txt, every element's computed style, for
    compare-styles.ps1 (2.2.0). -List prints the scenes, one a line (2.2.0). Without
    -Scenes it runs every scene but start-screen-arm-0 to -40, the start screen's
    frames, which start-screen.ps1 asks for by name (2.14.1).
    Its Edge browsers run at idle priority (2.14.0), so a run gives way to
    whatever else the computer is doing. A scene whose Edge stalls (takes longer
    than -Timeout, 90 s) is tried once more (2.14.4). `maestro preview` runs this.
#>
[CmdletBinding()]
param(
    [string]$OutDir,
    [string[]]$Scenes = @(),
    [string[]]$Sizes = @('2540x1224'),
    [switch]$Audit,
    [switch]$Styles,
    [switch]$List,
    [int]$TextSize = 100,
    [int]$Parallel = 6,
    # Seconds a launch may take before it counts as stalled (2.14.4).
    [int]$Timeout = 90
)
$ErrorActionPreference = 'Stop'
# pwsh -File passes a list as one comma-separated string.
$Scenes = @($Scenes -split ',' | Where-Object { $_ })
$Sizes = @($Sizes -split ',' | Where-Object { $_ })
# Edge where it installs for everyone, or for 64-bit programs (2.14.4), as run-tests.ps1 looks.
$edge = @("${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe", "$env:ProgramFiles\Microsoft\Edge\Application\msedge.exe") |
    Where-Object { Test-Path -LiteralPath $_ } | Select-Object -First 1
if (-not $edge) { throw 'Microsoft Edge was not found.' }
# 2.18.0: with __COMPAT_LAYER set (RunAsInvoker, as some shells set it), Edge starts itself
# again and the page it dumps comes back empty, so it's left out of Edge's environment.
$edgeEnvironment = @{ __COMPAT_LAYER = $null }
# 2.14.4: a new profile signed in to Windows' Microsoft account, started Edge Sync and looked for
# updates. These keep the browser to the page; run-tests.ps1 starts Edge with the same.
$quiet = @('--headless=new', '--disable-gpu', '--allow-file-access-from-files', '--no-first-run', '--disable-sync',
    '--disable-features=msImplicitSignin', '--disable-background-networking', '--disable-component-update')
# What Edge started can hold its output or its profile for a moment after it exits (2.14.4: two
# seconds were seen), so a read or a removal tries for up to five, where it waited half a second once.
function Read-Output([string]$path) {
    for ($try = 0; $try -lt 50; $try++) {
        try { return [IO.File]::ReadAllText($path) } catch [IO.IOException] { Start-Sleep -Milliseconds 100 }
    }
    ''
}
function Remove-Leftover([string]$path) {
    for ($try = 0; $try -lt 50 -and (Test-Path -LiteralPath $path); $try++) {
        try { Remove-Item -LiteralPath $path -Recurse -Force } catch { Start-Sleep -Milliseconds 100 }
    }
    if (Test-Path -LiteralPath $path) { Write-Warning "Left behind: $path" }
}
# The scenes are the names scenes.js defines (2.14.1): a blank page loads it in Edge and lists
# them, so a scene made in a loop or named with a digit is found too, as reading the text didn't.
function Get-SceneName {
    $folder = Join-Path ([IO.Path]::GetTempPath()) "ascs-preview-$PID-list"
    [IO.Directory]::CreateDirectory($folder) | Out-Null
    Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'scenes.js') -Destination $folder
    $page = Join-Path $folder 'list.html'
    [IO.File]::WriteAllText($page, '<!DOCTYPE html><html><body><pre id="names"></pre><script src="scenes.js"></script><script>document.getElementById("names").textContent = "SCENES " + Object.keys(PreviewScenes).join(",");</script></body></html>')
    $out = Join-Path $folder 'list.txt'
    $arguments = $quiet + @("--user-data-dir=`"$folder\edge`"", '--dump-dom', "`"file:///$($page -replace '\\', '/')`"")
    $process = Start-Process $edge -ArgumentList $arguments -PassThru -WindowStyle Hidden -RedirectStandardOutput $out -RedirectStandardError (Join-Path $folder 'list.err') -Environment $edgeEnvironment
    # 2.14.4: a browser that stalls is stopped, where waiting for it could hang the run.
    $stalled = -not $process.WaitForExit(60000)
    if ($stalled) { $process.Kill($true) }
    $names = [regex]::Match((Read-Output $out), 'SCENES ([^<]+)').Groups[1].Value -split ','
    Remove-Leftover $folder
    if ($stalled) { throw 'Edge stalled listing the scenes.' }
    if (-not ($names | Where-Object { $_ })) { throw 'scenes.js defined no scenes: does it load on its own?' }
    $names
}
if ($List) { Get-SceneName; return }
if (-not $OutDir) { throw 'Name a folder for the screenshots: -OutDir <folder>' }
$known = @(Get-SceneName)
$unknown = @($Scenes | Where-Object { $_ -notin $known })
if ($unknown.Count) { throw "Unknown scene: $($unknown -join ', '). See them with -List." }
# Without -Scenes, every scene but the start screen's frames, which start-screen.ps1 asks for by name.
if (-not $Scenes.Count) { $Scenes = @($known | Where-Object { $_ -notlike 'start-screen-arm-*' }) }
$root = Split-Path (Split-Path $PSScriptRoot -Parent) -Parent
[IO.Directory]::CreateDirectory($OutDir) | Out-Null
$utf8 = [Text.UTF8Encoding]::new($false)

$copy = Join-Path ([IO.Path]::GetTempPath()) "ascs-preview-$PID"
Copy-Item -LiteralPath (Join-Path $root 'frontend') -Destination $copy -Recurse
Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'scenes.js') -Destination $copy
Copy-Item -LiteralPath (Join-Path $PSScriptRoot ($Styles ? 'styledump.js' : 'audit.js')) -Destination (Join-Path $copy 'audit.js')
$page = Join-Path $copy 'index.html'
$text = [IO.File]::ReadAllText($page)
$text = $text -replace '(?is)<meta[^>]*Content-Security-Policy[^>]*>', ''
$text = $text.Replace('<head>', '<head><script>window.chrome={webview:{postMessage(){return true},addEventListener(){},removeEventListener(){}}};</script>')
$text = $text.Replace('</body>', '<script src="scenes.js"></script><script src="audit.js"></script></body>')
# -Styles (2.14.0): a fixed clock and frames that always come, before the page's own scripts.
if ($Styles) {
    Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'steady.js') -Destination $copy
    $text = $text.Replace('<head>', '<head><script src="steady.js"></script>')
}
[IO.File]::WriteAllText($page, $text, $utf8)

# One launch for each scene and size (2.14.4): with -Audit, the Edge that takes the screenshot writes the audit too.
$jobs = [Collections.Generic.Queue[object]]::new()
foreach ($size in $Sizes) {
    foreach ($scene in $Scenes) {
        $width = $size.Split('x')[0]
        $job = @{ scene = $scene; size = $size; tries = 0 }
        if ($Styles) { $job.result = Join-Path $OutDir "$scene-$width.styles.txt" }
        else {
            $job.shot = Join-Path $OutDir "$scene-$width.png"
            if ($Audit) { $job.result = Join-Path $OutDir "$scene-$width.json" }
        }
        $jobs.Enqueue($job)
    }
}
$outputs = $jobs.Count * ($Audit -and -not $Styles ? 2 : 1)

$running = [Collections.Generic.List[object]]::new()
# 2.14.0: Edge runs at idle priority, so a run gives way to whatever else the computer is doing.
# Edge sets the priority of each process it starts, so the run's are lowered every two seconds.
$nextLowering = [datetime]::MinValue
function Set-IdlePriority {
    if ((Get-Date) -lt $script:nextLowering) { return }
    $script:nextLowering = (Get-Date).AddSeconds(2)
    foreach ($edgeProcess in Get-CimInstance Win32_Process -Filter "Name='msedge.exe'" -Property ProcessId, CommandLine) {
        if (-not "$($edgeProcess.CommandLine)".Contains("$copy-edge")) { continue }
        $found = Get-Process -Id $edgeProcess.ProcessId -ErrorAction SilentlyContinue
        # It may have ended since it was listed.
        if ($found -and $found.PriorityClass -ne 'Idle') { try { $found.PriorityClass = 'Idle' } catch { } }
    }
}
$launches = 0
function Start-Edge($job) {
    # A new profile for each launch: one still in use would take the new Edge's page and drop it,
    # and a reused one would carry over what the last scene saved (the Conservatory's tab, for example).
    $edgeProfile = "$copy-edge$script:launches"
    # What Edge prints goes in the copy (2.14.4), so the folder for the outputs gets only those.
    $printed = Join-Path $copy "edge$script:launches"
    $script:launches++
    $url = 'file:///' + ($page -replace '\\', '/') + "?scene=$($job.scene)&textsize=$TextSize"
    $arguments = $quiet + @("--user-data-dir=`"$edgeProfile`"", "--window-size=$($job.size.Replace('x', ','))", '--force-device-scale-factor=1', '--virtual-time-budget=3500')
    $redirect = @{ RedirectStandardError = "$printed.err" }
    if ($job.shot) { $arguments += "--screenshot=`"$($job.shot)`"" }
    # The audit's or the styles' result is in the page's HTML.
    if ($job.result) { $arguments += '--dump-dom'; $redirect.RedirectStandardOutput = "$printed.dom" }
    $process = Start-Process $edge -ArgumentList ($arguments + "`"$url`"") -PassThru -WindowStyle Hidden @redirect -Environment $edgeEnvironment
    @{ process = $process; job = $job; started = Get-Date; dom = "$printed.dom" }
}
function Complete-Job($item) {
    if (-not $item.job.result) { return }
    $match = [regex]::Match((Read-Output $item.dom), '<pre id="auditResult"[^>]*>([\s\S]*?)</pre>')
    $value = if ($match.Success) { [Net.WebUtility]::HtmlDecode($match.Groups[1].Value) } else { '{"scene":"' + $item.job.scene + '","failed":true}' }
    [IO.File]::WriteAllText($item.job.result, $value, $utf8)
}
while ($jobs.Count -or $running.Count) {
    foreach ($item in @($running)) {
        if ($item.process.HasExited) {
            Complete-Job $item
            [void]$running.Remove($item)
        } elseif (((Get-Date) - $item.started).TotalSeconds -gt $Timeout) {
            # The whole tree (2.14.4): what Edge started goes with it.
            $item.process.Kill($true)
            [void]$running.Remove($item)
            # 2.14.4: now and then Edge stalls and never writes what it was asked for (about one launch in a
            # hundred with a screenshot), so a scene that timed out is tried once more.
            if (++$item.job.tries -lt 2) { $jobs.Enqueue($item.job); "timed out: $($item.job.scene), trying again" }
            else { "timed out: $($item.job.scene)" }
        }
    }
    while ($jobs.Count -and $running.Count -lt $Parallel) { $running.Add((Start-Edge $jobs.Dequeue())) }
    Set-IdlePriority
    Start-Sleep -Milliseconds 100
}
Remove-Leftover $copy
Get-ChildItem -LiteralPath (Split-Path $copy) -Directory -Filter "$(Split-Path $copy -Leaf)-edge*" | ForEach-Object { Remove-Leftover $_.FullName }
"$outputs outputs in $OutDir"
