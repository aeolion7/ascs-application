<#
    Headless previews of the real page with fake data (2.0.0). Nothing here talks
    to the running ASCS or reads the data folder.
      pwsh -File tests\preview\preview.ps1 -OutDir <folder> [-Scenes home,games] [-Sizes 2540x1224,3440x1395] [-TextSize 120] [-Audit | -Styles]
      pwsh -File tests\preview\preview.ps1 -List
    Writes <scene>-<width>.png, and with -Audit <scene>-<width>.json. -Styles writes
    only <scene>-<width>.styles.txt, every element's computed style, for
    compare-styles.ps1 (2.2.0). -List prints the scenes, one a line (2.2.0).
    Its Edge browsers run at idle priority (2.14.0), so a run gives way to
    whatever else the computer is doing. `maestro preview` runs this.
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
    [int]$Parallel = 6
)
$ErrorActionPreference = 'Stop'
# pwsh -File passes a list as one comma-separated string.
$Scenes = @($Scenes -split ',' | Where-Object { $_ })
$Sizes = @($Sizes -split ',' | Where-Object { $_ })
$source = [IO.File]::ReadAllText((Join-Path $PSScriptRoot 'scenes.js'))
$block = $source.Substring($source.IndexOf('return {'))
$known = @([regex]::Matches($block, '(?m)^\s{8}"?([a-z][a-z-]*)"?:') | ForEach-Object { $_.Groups[1].Value })
if ($List) { $known; return }
if (-not $OutDir) { throw 'Name a folder for the screenshots: -OutDir <folder>' }
$unknown = @($Scenes | Where-Object { $_ -notin $known })
if ($unknown.Count) { throw "Unknown scene: $($unknown -join ', '). See them with -List." }
if (-not $Scenes.Count) { $Scenes = $known }
$root = Split-Path (Split-Path $PSScriptRoot -Parent) -Parent
$edge = "${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe"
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

$jobs = [Collections.Generic.List[object]]::new()
foreach ($size in $Sizes) {
    foreach ($scene in $Scenes) {
        $width = $size.Split('x')[0]
        if ($Styles) { $jobs.Add(@{ scene = $scene; size = $size; kind = 'dump'; out = Join-Path $OutDir "$scene-$width.styles.txt" }); continue }
        $jobs.Add(@{ scene = $scene; size = $size; kind = 'shot'; out = Join-Path $OutDir "$scene-$width.png" })
        if ($Audit) { $jobs.Add(@{ scene = $scene; size = $size; kind = 'dump'; out = Join-Path $OutDir "$scene-$width.json" }) }
    }
}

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
function Complete-Job($job) {
    if ($job.kind -eq 'dump') {
        # Edge can still hold the file for a moment after it exits.
        $html = ''
        for ($try = 0; $try -lt 40; $try++) {
            try { $html = [IO.File]::ReadAllText($job.temp); if ($html.Contains('auditResult')) { break } } catch { }
            Start-Sleep -Milliseconds 250
        }
        $match = [regex]::Match($html, '<pre id="auditResult"[^>]*>([\s\S]*?)</pre>')
        $value = if ($match.Success) { [Net.WebUtility]::HtmlDecode($match.Groups[1].Value) } else { '{"scene":"' + $job.scene + '","failed":true}' }
        [IO.File]::WriteAllText($job.out, $value, $utf8)
        try { [IO.File]::Delete($job.temp) } catch { }
    }
}
foreach ($job in $jobs) {
    while ($running.Count -ge $Parallel) {
        foreach ($item in @($running)) {
            if ($item.process.HasExited) { Complete-Job $item.job; [void]$running.Remove($item) }
            elseif (((Get-Date) - $item.started).TotalSeconds -gt 90) { $item.process.Kill(); [void]$running.Remove($item); "timed out: $($item.job.scene)" }
        }
        Set-IdlePriority
        Start-Sleep -Milliseconds 100
    }
    # A new profile for each scene: one still in use would take the new Edge's page and drop it,
    # and a reused one would carry over what the last scene saved (the Conservatory's tab, for example).
    $edgeProfile = "$copy-edge$($jobs.IndexOf($job))"
    $url = 'file:///' + ($page -replace '\\', '/') + "?scene=$($job.scene)&textsize=$TextSize"
    $arguments = @('--headless=new', '--disable-gpu', '--allow-file-access-from-files', "--user-data-dir=`"$edgeProfile`"", "--window-size=$($job.size.Replace('x', ','))", '--force-device-scale-factor=1', '--virtual-time-budget=3500')
    if ($job.kind -eq 'shot') {
        $arguments += @("--screenshot=`"$($job.out)`"", "`"$url`"")
        $process = Start-Process $edge -ArgumentList $arguments -PassThru -WindowStyle Hidden
    } else {
        $job.temp = "$($job.out).dom"
        $arguments += @('--dump-dom', "`"$url`"")
        $process = Start-Process $edge -ArgumentList $arguments -PassThru -WindowStyle Hidden -RedirectStandardOutput $job.temp -RedirectStandardError "$($job.out).err"
    }
    $running.Add(@{ process = $process; job = $job; started = Get-Date })
}
foreach ($item in @($running)) {
    while (-not $item.process.HasExited -and ((Get-Date) - $item.started).TotalSeconds -le 90) { Set-IdlePriority; Start-Sleep -Milliseconds 100 }
    if ($item.process.HasExited) { Complete-Job $item.job } else { $item.process.Kill(); "timed out: $($item.job.scene)" }
}
Start-Sleep -Milliseconds 500
Get-ChildItem -LiteralPath $OutDir -Filter '*.err' | ForEach-Object { [IO.File]::Delete($_.FullName) }
[IO.Directory]::Delete($copy, $true)
Get-ChildItem -LiteralPath (Split-Path $copy) -Directory -Filter "$(Split-Path $copy -Leaf)-edge*" | ForEach-Object { try { [IO.Directory]::Delete($_.FullName, $true) } catch { } }
"$($jobs.Count) outputs in $OutDir"
