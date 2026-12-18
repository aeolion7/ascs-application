<#
.SYNOPSIS
    Installs the calendar server behind Maestro's Calendar page (1.8.0): Radicale,
    a small open-source CalDAV server, in a private Python environment.

.DESCRIPTION
    - Creates data\radicale\venv (data\ is never committed) with the first python
      on PATH that is 64-bit 3.14, passing over others, such as the Microsoft
      Store's shortcut.
    - Installs exactly the files in tools\radicale-requirements.txt: every one
      pinned by version and SHA-256 (checked against PyPI's published digests),
      wheels only (nothing is built or run during install), and nothing that
      isn't listed (--no-deps).
    - Writes data\radicale\config: the server listens on this PC only
      (127.0.0.1:5232), signs in with a password, lets each account see only its
      own calendars, and has no web interface.
    - Creates the "maestro" account with a random 32-character password, kept in
      data\secrets.ini [Calendar] for Maestro; Radicale's user file stores only a
      SHA-512 crypt hash of it. An existing password is kept unless -NewPassword.
    - 2.18.0: an account from before, named "ascs", is renamed "maestro" with its
      calendars, after a copy of what changes is put in a backup folder in
      data\radicale. Close Maestro first: the rename waits for the server to stop.
      It comes last, once Python and Radicale are in place, so a failed install
      leaves the account as it was.

    Maestro starts and stops the server itself; nothing is installed system-wide,
    and nothing runs at sign-in on its own.

.PARAMETER Reinstall
    Deletes and recreates the private Python environment (calendars are kept).
    The calendar server runs from it, so close Maestro first: it waits for the
    server to stop.

.PARAMETER NewPassword
    Replaces the calendar password (calendars are kept).
#>
[CmdletBinding()]
param([switch]$Reinstall, [switch]$NewPassword)

$ErrorActionPreference = 'Stop'

function Read-IniValue([string]$path, [string]$section, [string]$key) {
    if (-not (Test-Path -LiteralPath $path)) { return '' }
    $in = $false
    foreach ($line in Get-Content -LiteralPath $path) {
        if ($line -match '^\s*\[(.+)\]\s*$') { $in = $Matches[1] -eq $section; continue }
        if ($in -and $line -match "^\s*$([regex]::Escape($key))\s*=\s*(.*)$") { return $Matches[1].Trim() }
    }
    return ''
}

function Write-IniSection([string]$path, [string]$section, [System.Collections.Specialized.OrderedDictionary]$values) {
    $lines = if (Test-Path -LiteralPath $path) { @(Get-Content -LiteralPath $path) } else { @() }
    $out = New-Object System.Collections.Generic.List[string]
    $skip = $false
    foreach ($line in $lines) {
        if ($line -match '^\s*\[(.+)\]\s*$') { $skip = $Matches[1] -eq $section }
        if (-not $skip) { $out.Add($line) }
    }
    while ($out.Count -and $out[$out.Count - 1].Trim() -eq '') { $out.RemoveAt($out.Count - 1) }
    if ($out.Count) { $out.Add('') }
    $out.Add("[$section]")
    foreach ($k in $values.Keys) { $out.Add("$k=$($values[$k])") }
    Set-Content -LiteralPath $path $out -Encoding utf8
}

# The port the calendar server of this data folder listens on, from its config
# (5232 before there is one): a copy of the data folder may use another.
function Get-ServerPort([string]$Data) {
    $config = Join-Path $Data 'config'
    if ((Test-Path -LiteralPath $config) -and (Get-Content -LiteralPath $config -Raw) -match '(?m)^\s*hosts\s*=\s*[^\s,]*:(\d+)') { return [int]$Matches[1] }
    return 5232
}

# Whether a calendar server runs on this data folder: Maestro's, on its config's
# port, or anything from its Python environment, such as the iPhone's (2.18.0).
function Test-ServerRunning([string]$Data) {
    if (Get-NetTCPConnection -LocalPort (Get-ServerPort $Data) -State Listen -ErrorAction SilentlyContinue) { return $true }
    $venv = (Join-Path $Data 'venv') + '\'
    return [bool](Get-CimInstance Win32_Process -Filter "Name like 'python%'" -ErrorAction SilentlyContinue |
        Where-Object { $_.ExecutablePath -and $_.ExecutablePath.StartsWith($venv, [StringComparison]::OrdinalIgnoreCase) })
}

# Whether the account still has its name from before 2.18.0, "ascs".
function Test-RenamePending([string]$Data, [string]$Secrets, [string]$From = 'ascs') {
    return (Read-IniValue $Secrets 'Calendar' 'User') -eq $From -or (Test-Path -LiteralPath (Join-Path $Data "collections\collection-root\$From"))
}

# Refuses, before anything changes, a run that would take files from under the
# running calendar server: -Reinstall deletes the environment it runs from, and
# the rename moves its calendars. Any other run may go ahead while it runs.
function Assert-ServerStopped {
    [CmdletBinding()]
    param(
        [switch]$Reinstall,
        [Parameter(Mandatory)][string]$Data,
        [Parameter(Mandatory)][string]$Secrets,
        [scriptblock]$ServerRunning = { Test-ServerRunning $Data }
    )
    $rename = Test-RenamePending $Data $Secrets
    if (-not ($Reinstall -or $rename) -or -not (& $ServerRunning)) { return }
    $what = if ($Reinstall) { 'reinstall the calendar server' } else { 'rename the account "ascs" to "maestro"' }
    throw "The calendar server is running. Close Maestro, then run this again to $what."
}

# The first python on PATH that is 64-bit 3.14. Others are passed over, such as
# the Microsoft Store's shortcut, which answers with a message instead of a
# version; when none fits, each is named.
function Find-Python {
    [CmdletBinding()]
    param(
        [string[]]$Candidates = @(Get-Command python -All -CommandType Application -ErrorAction SilentlyContinue | ForEach-Object Source),
        [scriptblock]$GetVersion = { param($path) & $path -I -c "import sys, struct; print('%d.%d %d' % (sys.version_info[0], sys.version_info[1], struct.calcsize('P') * 8))" 2>$null }
    )
    $found = [System.Collections.Generic.List[string]]::new()
    foreach ($path in $Candidates) {
        $answer = "$(& $GetVersion $path)".Trim()
        if ($answer -eq '3.14 64') { return $path }
        $found.Add("$path ($(if ($answer -match '^\d+\.\d+ \d+$') { "Python $answer" } else { 'no version' }))")
    }
    if (-not $found.Count) { throw 'Python was not found. Install Python 3.14 (64-bit) from python.org, then run this again.' }
    throw "No 64-bit Python 3.14 on PATH; found $($found -join '; '). Install it from python.org, or turn off the Store's shortcut in Settings > Apps > Advanced app settings > App execution aliases. (Re-pin tools\radicale-requirements.txt for another version.)"
}

# 2.18.0: the account was "ascs" before, and its name is the calendars' address
# (/ascs/). Renames it, calendars included, after copying secrets.ini, the user
# file and the calendars into a backup folder. Returns that folder, or $null when
# there's nothing to rename. Refuses, changing nothing, while the server runs or
# when both names have calendars.
function Rename-CalendarAccount {
    [CmdletBinding()]
    param(
        [Parameter(Mandatory)][string]$Data,
        [Parameter(Mandatory)][string]$Secrets,
        [string]$From = 'ascs',
        [string]$To = 'maestro',
        [scriptblock]$ServerRunning = { Test-ServerRunning $Data }
    )
    $collections = Join-Path $Data 'collections\collection-root'
    $old = Join-Path $collections $From
    $new = Join-Path $collections $To
    $user = Read-IniValue $Secrets 'Calendar' 'User'
    if (-not (Test-RenamePending $Data $Secrets $From)) { return $null }
    if (Test-Path -LiteralPath $new) { throw "Calendars exist under both ""$From"" and ""$To"" in $collections. Move one aside, then run this again." }
    if (& $ServerRunning) { throw "The calendar server is running. Close Maestro, then run this again to rename the account ""$From"" to ""$To""." }
    $backup = Join-Path $Data "backup-before-$To-account-$(Get-Date -Format yyyyMMdd-HHmmss)"
    New-Item -ItemType Directory -Force $backup | Out-Null
    foreach ($file in $Secrets, (Join-Path $Data 'users')) {
        if (Test-Path -LiteralPath $file) { Copy-Item -LiteralPath $file -Destination $backup }
    }
    if (Test-Path -LiteralPath $old) {
        Copy-Item -LiteralPath $old -Destination (Join-Path $backup $From) -Recurse
        Move-Item -LiteralPath $old -Destination $new
    }
    if ($user -eq $From) {
        Write-IniSection $Secrets 'Calendar' ([ordered]@{ User = $To; Password = (Read-IniValue $Secrets 'Calendar' 'Password') })
    }
    return $backup
}

# Dot-sourced (by tests\radicale.tests.ps1), only the functions above are wanted.
if ($MyInvocation.InvocationName -eq '.') { return }

$Root = Split-Path $PSScriptRoot -Parent
$Data = Join-Path $Root 'data\radicale'
$Venv = Join-Path $Data 'venv'
$Requirements = Join-Path $PSScriptRoot 'radicale-requirements.txt'
$Secrets = Join-Path $Root 'data\secrets.ini'
$Account = 'maestro'

function Step($text) { Write-Host "  $text" }

# 0. Nothing changes while the server would lose files from under it.
Assert-ServerStopped -Reinstall:$Reinstall -Data $Data -Secrets $Secrets

# 1. Python: the pinned files include one built for 64-bit Python 3.14.
$python = Find-Python
Step "Python 3.14 (64-bit) at $python"

# 2. The private environment.
New-Item -ItemType Directory -Force $Data | Out-Null
if ($Reinstall -and (Test-Path $Venv)) { Remove-Item -LiteralPath $Venv -Recurse -Force }
if (-not (Test-Path (Join-Path $Venv 'Scripts\python.exe'))) {
    Step 'Creating the private Python environment'
    & $python -I -m venv $Venv
    if ($LASTEXITCODE) { throw 'Creating the environment failed.' }
}
$vpython = Join-Path $Venv 'Scripts\python.exe'

# 3. The pinned files, and nothing else.
Step 'Installing Radicale 3.8.3 (pinned, checksums enforced)'
& $vpython -I -m pip install --require-hashes --only-binary=:all: --no-deps --no-cache-dir `
    --disable-pip-version-check --no-input -r $Requirements | Out-Null
if ($LASTEXITCODE) { throw 'Installing failed; nothing was started. See the messages above.' }
$installed = & $vpython -I -c "import radicale; print(radicale.VERSION)"
if ($installed -ne '3.8.3') { throw "Expected Radicale 3.8.3, found '$installed'." }
Step "Radicale $installed installed"

# 4. Configuration (rewritten each run, so it always matches this script).
$collections = Join-Path $Data 'collections'
New-Item -ItemType Directory -Force $collections | Out-Null
$config = @"
# Written by tools\Install-Radicale.ps1; changes here are replaced on reinstall.
[server]
# This PC only. The iPhone's server (2.18.0) has its own, in data\radicale\phone.
hosts = 127.0.0.1:5232
max_connections = 8
max_content_length = 10000000
timeout = 30

[encoding]
request = utf-8
stock = utf-8

[auth]
type = htpasswd
htpasswd_filename = $(Join-Path $Data 'users')
htpasswd_encryption = sha512
delay = 1

[rights]
# Each account sees only its own calendars.
type = owner_only

[storage]
filesystem_folder = $collections

[web]
# No web interface: Maestro manages calendars.
type = none

[logging]
level = warning
"@
Set-Content -LiteralPath (Join-Path $Data 'config') $config -Encoding utf8
Step 'Configuration written (127.0.0.1:5232, password required, owner-only, no web interface)'

# 5. The account. The password is passed on standard input, never on a command
# line, and hashed before anything about the account changes.
$password = Read-IniValue $Secrets 'Calendar' 'Password'
$fresh = $NewPassword -or $password.Length -lt 24
if ($fresh) {
    $bytes = [byte[]]::new(24)
    [System.Security.Cryptography.RandomNumberGenerator]::Fill($bytes)
    $password = [Convert]::ToBase64String($bytes).Replace('+', 'A').Replace('/', 'B').Replace('=', '')
}
$hash = $password | & $vpython -I -c "import sys; from passlib.hash import sha512_crypt; print(sha512_crypt.hash(sys.stdin.read().strip()))"
if ($LASTEXITCODE -or $hash -notmatch '^\$6\$') { throw 'Hashing the password failed.' }
# The account's old name, renamed only now that Python and Radicale are in
# place: a failed install leaves the account as it was.
$renamed = Rename-CalendarAccount -Data $Data -Secrets $Secrets -To $Account
if ($renamed) { Step "Account ""ascs"" renamed ""$Account"", calendars included (backup in $renamed)" }
if ($fresh -or (Read-IniValue $Secrets 'Calendar' 'User') -ne $Account) {
    Write-IniSection $Secrets 'Calendar' ([ordered]@{ User = $Account; Password = $password })
}
Step $(if ($fresh) { 'New calendar password saved in data\secrets.ini [Calendar]' } else { 'Keeping the existing calendar password' })
Set-Content -LiteralPath (Join-Path $Data 'users') "${Account}:$hash" -Encoding ascii
Step "Account ""$Account"" written (only a SHA-512 crypt hash is stored)"

Write-Host ''
Write-Host 'Done. Reload Maestro (Ctrl+Alt+Shift+A); it starts the calendar server itself.'
