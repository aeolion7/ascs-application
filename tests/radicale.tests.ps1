<#
    The calendar server's own scripts (2.18.0), on folders of their own in %TEMP%, where this account
    has the rights it has in an installed Maestro's folder, Modify, rather than %TEMP%'s full control:
      * tools\Install-Radicale.ps1's renaming of the old "ascs" account and its checks before it
        changes anything (its functions, dot-sourced), and its order: a copy of it, run on a made-up
        data folder with no Python on PATH, stops before the account changes
      * lib\phone_pairing.ps1: the iPhone's certificates, the password's hash and the locked folder
      * lib\features\PhoneSync.ahk's launcher (through tests\phone.tests.ahk): a real Radicale on
        127.0.0.1:5241 with that pairing, HTTPS (TLS 1.3 only), a log it inherits, and an end when
        the script that started it is killed
      * every button of Preferences > iPhone Sync (tests\phone-buttons.tests.ahk), in a copy of lib\:
        pairing with PowerShell 7 as Maestro finds it, on this PC's network, then what iOS asks of a
        calendar account (tests\phone-client.py) on 127.0.0.1:5241; netsh, File Explorer and the
        firewall's verdict are stood in, and the password's window opens off the screen. It needs a
        home network with a router, and fails without one rather than passing unrun
    Uses the calendar server's installed Python read-only (a copy of its launcher runs from a made-up
    environment), and never the data folder or port 5232/5240.
    Writes "PASS n FAIL m" and one line per failure. Run through tests\run-tests.ps1, or:
      pwsh -File tests\radicale.tests.ps1
#>
[CmdletBinding()]
param()
$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot -Parent
$work = Join-Path ([IO.Path]::GetTempPath()) "ascs-tests\radicale-$PID"
$port = 5241
$results = [Collections.Generic.List[string]]::new()
$passed = 0

function Add-Check([string]$name, [bool]$ok, [string]$detail = '') {
    if ($ok) { $script:passed++ } else { $results.Add("FAIL: $name$(if ($detail) { " ($($detail -replace '\s+', ' '))" })") }
}

# The calendar server's Python: in this checkout's data folder, else the main checkout's.
$venv = @((Join-Path $root 'data\radicale\venv'), (Join-Path (Split-Path $root -Parent) 'data\radicale\venv')) |
    Where-Object { Test-Path (Join-Path $_ 'Scripts\pythonw.exe') } | Select-Object -First 1
$ahk = @("$env:ProgramFiles\AutoHotkey\v2\AutoHotkey64.exe", "$env:ProgramFiles\AutoHotkey\AutoHotkey64.exe") |
    Where-Object { Test-Path $_ } | Select-Object -First 1
if (-not $venv) { Write-Output "PASS 0 FAIL 1`nFAIL: the calendar server isn't installed (tools\Install-Radicale.ps1), so it can't be tested"; exit 1 }
$python = Join-Path $venv 'Scripts\python.exe'
$pythonw = Join-Path $venv 'Scripts\pythonw.exe'

# Anything this run started, found by its folder, whatever happened.
function Stop-Leftovers {
    Get-CimInstance Win32_Process -Filter "Name like 'python%' or Name like 'AutoHotkey%'" -ErrorAction SilentlyContinue |
        Where-Object { $_.CommandLine -and $_.CommandLine.Contains($work) } |
        ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
}

try {
    New-Item -ItemType Directory -Force $work | Out-Null
    # Modify, as C:\Maestro gives the account: %TEMP%'s full control hides a step that needs more.
    $rules = [Security.AccessControl.DirectorySecurity]::new()
    $rules.SetAccessRuleProtection($true, $false)
    foreach ($entry in @(
            , @([Security.Principal.WindowsIdentity]::GetCurrent().User.Value, 'Modify')
            , @('S-1-5-18', 'FullControl')
            , @('S-1-5-32-544', 'FullControl'))) {
        $rules.AddAccessRule([Security.AccessControl.FileSystemAccessRule]::new([Security.Principal.SecurityIdentifier]::new($entry[0]),
            $entry[1], 'ContainerInherit, ObjectInherit', 'None', 'Allow'))
    }
    [IO.FileSystemAclExtensions]::SetAccessControl([IO.DirectoryInfo]::new($work), $rules)

    # ---- the account's old name
    . (Join-Path $root 'tools\Install-Radicale.ps1')
    $data = Join-Path $work 'rename'
    $secrets = Join-Path $work 'rename-secrets.ini'
    New-Item -ItemType Directory -Force (Join-Path $data 'collections\collection-root\ascs\personal') | Out-Null
    Set-Content (Join-Path $data 'collections\collection-root\ascs\personal\event.ics') 'BEGIN:VCALENDAR'
    Set-Content (Join-Path $data 'users') 'ascs:$6$hash'
    Set-Content $secrets "[RetroAchievements]`r`nKey=k`r`n[Calendar]`r`nUser=ascs`r`nPassword=pw0123456789012345678901`r`n[Printer]`r`nHost=192.168.68.61"
    $before = Get-Content $secrets -Raw
    $refused = $null
    try { Rename-CalendarAccount -Data $data -Secrets $secrets -ServerRunning { $true } | Out-Null } catch { $refused = $_.Exception.Message }
    Add-Check 'rename: refused while the server runs, nothing changed' ($refused -match 'Close Maestro' -and (Test-Path (Join-Path $data 'collections\collection-root\ascs')) -and (Get-Content $secrets -Raw) -eq $before -and -not (Get-ChildItem $data -Directory -Filter 'backup-*')) $refused
    $backup = Rename-CalendarAccount -Data $data -Secrets $secrets -ServerRunning { $false }
    Add-Check 'rename: the calendars move to the new name' ((Test-Path (Join-Path $data 'collections\collection-root\maestro\personal\event.ics')) -and -not (Test-Path (Join-Path $data 'collections\collection-root\ascs')))
    Add-Check 'rename: secrets.ini names the account, the password and the rest kept' ((Read-IniValue $secrets 'Calendar' 'User') -eq 'maestro' -and (Read-IniValue $secrets 'Calendar' 'Password') -eq 'pw0123456789012345678901' -and (Read-IniValue $secrets 'Printer' 'Host') -eq '192.168.68.61' -and (Read-IniValue $secrets 'RetroAchievements' 'Key') -eq 'k') (Get-Content $secrets -Raw)
    Add-Check 'rename: a backup of all three first' ($backup -and (Get-Content (Join-Path $backup 'rename-secrets.ini') -Raw) -eq $before -and (Test-Path (Join-Path $backup 'users')) -and (Test-Path (Join-Path $backup 'ascs\personal\event.ics'))) "$backup"
    Add-Check 'rename: once done, nothing more to do' ($null -eq (Rename-CalendarAccount -Data $data -Secrets $secrets -ServerRunning { $true }))
    New-Item -ItemType Directory -Force (Join-Path $data 'collections\collection-root\ascs') | Out-Null
    $refused = $null
    try { Rename-CalendarAccount -Data $data -Secrets $secrets -ServerRunning { $false } | Out-Null } catch { $refused = $_.Exception.Message }
    Add-Check 'rename: refused when both names have calendars' ($refused -match 'both' -and (Test-Path (Join-Path $data 'collections\collection-root\maestro\personal\event.ics'))) $refused
    Add-Check 'rename: a new install has nothing to rename' ($null -eq (Rename-CalendarAccount -Data (Join-Path $work 'fresh') -Secrets (Join-Path $work 'none.ini') -ServerRunning { $true }))

    # ---- the installer's checks before it changes anything
    $versions = @{ 'stub' = 'Python was not found; run without arguments to install from the Microsoft Store'; 'old' = '3.12 64'; 'good' = '3.14 64' }
    $ask = { param($path) $versions[$path] }
    Add-Check 'python: a Store shortcut and another version are passed over' ((Find-Python -Candidates 'stub', 'old', 'good' -GetVersion $ask) -eq 'good')
    $refused = $null
    try { Find-Python -Candidates 'stub', 'old' -GetVersion $ask | Out-Null } catch { $refused = $_.Exception.Message }
    Add-Check 'python: none fits, and each is named' ($refused -match 'stub \(no version\)' -and $refused -match 'old \(Python 3\.12 64\)') $refused
    $refused = $null
    try { Find-Python -Candidates @() -GetVersion $ask | Out-Null } catch { $refused = $_.Exception.Message }
    Add-Check 'python: none on PATH' ($refused -match 'Python was not found') $refused
    $fresh = Join-Path $work 'fresh'
    $none = Join-Path $work 'none.ini'
    $pending = Join-Path $work 'pending.ini'
    Set-Content $pending "[Calendar]`r`nUser=ascs"
    $refused = $null
    try { Assert-ServerStopped -Reinstall -Data $fresh -Secrets $none -ServerRunning { $true } } catch { $refused = $_.Exception.Message }
    Add-Check 'install: -Reinstall refused while the server runs' ($refused -match 'Close Maestro.*reinstall') $refused
    $refused = $null
    try { Assert-ServerStopped -Data $fresh -Secrets $pending -ServerRunning { $true } } catch { $refused = $_.Exception.Message }
    Add-Check 'install: a rename refused while the server runs' ($refused -match 'Close Maestro.*rename') $refused
    $refused = $null
    try {
        Assert-ServerStopped -Reinstall -Data $fresh -Secrets $pending -ServerRunning { $false }
        Assert-ServerStopped -Data $fresh -Secrets $none -ServerRunning { $true }
    } catch { $refused = $_.Exception.Message }
    Add-Check 'install: either goes ahead once the server has stopped, and any other run while it runs' ($null -eq $refused) $refused
    $portData = Join-Path $work 'port'
    New-Item -ItemType Directory -Force $portData | Out-Null
    Set-Content (Join-Path $portData 'config') "[server]`r`nhosts = 127.0.0.1:5299`r`nmax_connections = 8"
    Add-Check 'install: the server port is the config''s, else 5232' ((Get-ServerPort $portData) -eq 5299 -and (Get-ServerPort $fresh) -eq 5232)
    $fake = Join-Path $work 'fake'
    New-Item -ItemType Directory -Force (Join-Path $fake 'venv\Scripts') | Out-Null
    Copy-Item (Join-Path $venv 'pyvenv.cfg') (Join-Path $fake 'venv')
    Copy-Item $pythonw (Join-Path $fake 'venv\Scripts')
    Set-Content (Join-Path $fake 'config') "[server]`r`nhosts = 127.0.0.1:5299"
    $sleeper = Start-Process (Join-Path $fake 'venv\Scripts\pythonw.exe') -ArgumentList '-c', '"import time; time.sleep(30)"' -PassThru
    try { $inUse = Test-ServerRunning $fake } finally { Stop-Process -Id $sleeper.Id -Force -ErrorAction SilentlyContinue }
    Add-Check 'install: a server counts as running while anything runs from the environment, and not without' ($inUse -and -not (Test-ServerRunning $portData))

    # ---- the installer's order: on a made-up data folder, a copy of it run with no Python on
    # PATH stops before the account changes (the rename comes after Python and Radicale)
    $order = Join-Path $work 'order'
    $orderData = Join-Path $order 'data\radicale'
    $orderEvent = Join-Path $orderData 'collections\collection-root\ascs\personal\event.ics'
    New-Item -ItemType Directory -Force (Join-Path $order 'tools'), (Split-Path $orderEvent) | Out-Null
    Copy-Item (Join-Path $root 'tools\Install-Radicale.ps1') (Join-Path $order 'tools')
    Set-Content $orderEvent 'BEGIN:VCALENDAR'
    Set-Content (Join-Path $orderData 'users') 'ascs:$6$hash'
    Set-Content (Join-Path $orderData 'config') "[server]`r`nhosts = 127.0.0.1:$port"
    Set-Content (Join-Path $order 'data\secrets.ini') "[Calendar]`r`nUser=ascs`r`nPassword=pw0123456789012345678901"
    $orderBefore = Get-Content (Join-Path $order 'data\secrets.ini') -Raw
    $pwsh = (Get-Process -Id $PID).Path
    $savedPath = $env:PATH
    try {
        $env:PATH = Split-Path $pwsh
        $orderOutput = & $pwsh -NoLogo -NoProfile -NonInteractive -File (Join-Path $order 'tools\Install-Radicale.ps1') 2>&1 | Out-String
        $orderCode = $LASTEXITCODE
    } finally { $env:PATH = $savedPath }
    Add-Check 'install: stopped by Python before anything changed' ($orderCode -ne 0 -and $orderOutput -match 'Python was not found' -and (Test-Path $orderEvent) -and
        -not (Test-Path (Join-Path $orderData 'collections\collection-root\maestro')) -and -not (Get-ChildItem $orderData -Filter 'backup-before-*') -and
        (Get-Content (Join-Path $order 'data\secrets.ini') -Raw) -eq $orderBefore -and (Get-Content (Join-Path $orderData 'users')) -eq 'ascs:$6$hash') $orderOutput

    # ---- pairing
    $phone = Join-Path $work 'phone'
    $password = 'abcde-fghij-kmnpq-rstuv'
    $out = $password | & pwsh -NoLogo -NoProfile -NonInteractive -File (Join-Path $root 'lib\phone_pairing.ps1') -Folder $phone -Address 127.0.0.1 -User maestro -Python $python 2>&1
    Add-Check 'pairing: the script succeeds' ($LASTEXITCODE -eq 0) "$out"
    $out = '' | & pwsh -NoLogo -NoProfile -NonInteractive -File (Join-Path $root 'lib\phone_pairing.ps1') -Folder (Join-Path $work 'nopassword') -Address 127.0.0.1 -User maestro -Python $python 2>&1
    Add-Check 'pairing: refused without a password on standard input' ($LASTEXITCODE -eq 1 -and "$out" -match 'password') "$out"
    $users = Get-Content (Join-Path $phone 'users') -Raw
    Add-Check 'pairing: the users file has the account and a SHA-512 crypt hash' ($users -match '^maestro:\$6\$') $users
    $verified = $password | & $python -I -c "import sys; from passlib.hash import sha512_crypt; print(sha512_crypt.verify(sys.stdin.read().strip(), sys.argv[1]))" ($users -replace '^maestro:', '')
    Add-Check 'pairing: and the hash is the password''s' ($verified -eq 'True') "$verified"
    $leaked = @(Get-ChildItem $phone -File | Where-Object { (Get-Content $_.FullName -Raw) -match [regex]::Escape($password) })
    Add-Check 'pairing: the password is written nowhere' ($leaked.Count -eq 0) ($leaked.Name -join ', ')
    $acl = Get-Acl $phone
    $who = @($acl.Access | ForEach-Object { $_.IdentityReference.Translate([Security.Principal.SecurityIdentifier]).Value } | Sort-Object -Unique)
    $me = [Security.Principal.WindowsIdentity]::GetCurrent().User.Value
    Add-Check 'pairing: the folder is this account''s and SYSTEM''s alone' ($acl.AreAccessRulesProtected -and $who.Count -eq 2 -and $who -contains $me -and $who -contains 'S-1-5-18') ($who -join ', ')
    Add-Check 'pairing: and this account owns it' ($acl.GetOwner([Security.Principal.SecurityIdentifier]).Value -eq $me) $acl.Owner
    $result = Get-Content (Join-Path $phone 'pairing.ini')
    $ca = [Security.Cryptography.X509Certificates.X509Certificate2]::new((Join-Path $phone 'ca.cer'))
    $server = [Security.Cryptography.X509Certificates.X509Certificate2]::CreateFromPemFile((Join-Path $phone 'cert.pem'), (Join-Path $phone 'key.pem'))
    Add-Check 'pairing: the fingerprint is the authority''s' ($result -contains "Fingerprint=$([Convert]::ToHexString([Security.Cryptography.SHA256]::HashData($ca.RawData)))") ($result -join ' ')
    Add-Check 'pairing: no router for 127.0.0.1' ($result -contains 'Gateway=' -and $result -contains 'GatewayMac=') ($result -join ' ')
    $days = ($server.NotAfter - $server.NotBefore).TotalDays
    Add-Check 'pairing: the certificate lasts 820 days, within Apple''s 825' ([math]::Round($days) -eq 820 -and ($result -contains "Expires=$($server.NotAfter.ToUniversalTime().ToString('yyyyMMddHHmmss'))")) "$days"
    Add-Check 'pairing: the authority''s key went nowhere' (-not $ca.HasPrivateKey -and @(Get-ChildItem $phone -File -Filter '*.pem').Name -join ',' -eq 'cert.pem,key.pem')
    $constraints = $ca.Extensions | Where-Object { $_.Oid.Value -eq '2.5.29.30' }
    Add-Check 'pairing: the authority may vouch only for the address' ($constraints.Critical -and [Convert]::ToHexString($constraints.RawData) -match '87087F000001FFFFFFFF' -and [Text.Encoding]::ASCII.GetString($constraints.RawData) -match 'maestro\.invalid')
    Add-Check 'pairing: the server certificate names the address and no CN' ($server.Subject -eq 'O=Maestro' -and ($server.Extensions | Where-Object { $_.Oid.Value -eq '2.5.29.17' }).Format($false) -match '127\.0\.0\.1')
    $chain = [Security.Cryptography.X509Certificates.X509Chain]::new()
    $chain.ChainPolicy.TrustMode = 'CustomRootTrust'
    [void]$chain.ChainPolicy.CustomTrustStore.Add($ca)
    $chain.ChainPolicy.RevocationMode = 'NoCheck'
    Add-Check 'pairing: Windows trusts the server certificate through the authority' ($chain.Build($server)) (($chain.ChainStatus | ForEach-Object Status) -join ',')
    [IO.File]::WriteAllText((Join-Path $work 'ca.pem'), $ca.ExportCertificatePem())

    # ---- every button of Preferences > iPhone Sync, in a copy of lib\ whose
    # server listens on loopback, whose window opens off the screen, and where
    # what would reach outside is stood in. Each change must find its one place.
    if (Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue) { throw "Port $port is in use, which these tests need." }
    $buttons = Join-Path $work 'buttons'
    New-Item -ItemType Directory -Force (Join-Path $buttons 'lib\features'), (Join-Path $buttons 'data\radicale\venv') | Out-Null
    Copy-Item (Join-Path $venv 'pyvenv.cfg') (Join-Path $buttons 'data\radicale\venv\pyvenv.cfg')
    Copy-Item (Join-Path $root 'lib\phone_pairing.ps1'), (Join-Path $root 'lib\lock_folder.ps1') (Join-Path $buttons 'lib')
    Copy-Item (Join-Path $PSScriptRoot 'phone-buttons.tests.ahk'), (Join-Path $PSScriptRoot 'phone-client.py') $buttons
    $changes = @{
        'lib\ASCS.Core.ahk' = @(
            , @('hosts = " address ":" PhoneSyncPort() "', "hosts = 127.0.0.1:$port"))
        'lib\features\Calendar.ahk' = @(
            @('CalendarPaths() {', 'CalendarPaths_Real() {'),
            @("`nCalendarCredentials() {", "`nCalendarCredentials_Real() {"),
            @('ReplyCalendar(id, status, etag, body) {', 'ReplyCalendar_Real(id, status, etag, body) {'))
        'lib\features\PhoneSync.ahk' = @(
            @('calendar["dir"] "\venv\Scripts\python.exe"', 'calendar["python"]'),
            @('RunPhoneFirewall(command, action) {', 'RunPhoneFirewall_Real(command, action) {'),
            @('ReadPhoneFirewall(pairing) {', 'ReadPhoneFirewall_Real(pairing) {'),
            @('OpenFirewallRules(profile) {', 'OpenFirewallRules_Real(profile) {'),
            @('Run(''explorer.exe /select,"'' path ''"'')', 'Opened.Push(path)'),
            @('win.Show()', 'win.Show("NA x-6000 y-6000")'))
    }
    foreach ($file in $changes.Keys) {
        $code = [IO.File]::ReadAllText((Join-Path $root $file))
        foreach ($change in $changes[$file]) {
            if (($code.Length - $code.Replace($change[0], '').Length) / $change[0].Length -ne 1) { throw "The buttons' copy needs this once in ${file}: $($change[0])" }
            $code = $code.Replace($change[0], $change[1])
        }
        [IO.File]::WriteAllText((Join-Path $buttons $file), $code, [Text.UTF8Encoding]::new($true))
    }
    $buttonResults = Join-Path $work 'buttons.results.txt'
    $buttonOutput = Join-Path $work 'buttons.output.txt'
    $buttonRun = Start-Process $ahk -ArgumentList '/ErrorStdOut=UTF-8', "`"$buttons\phone-buttons.tests.ahk`"", "`"$buttonResults`"", "`"$python`"", "`"$pythonw`"", $port -RedirectStandardOutput $buttonOutput -PassThru
    if (-not $buttonRun.WaitForExit(180000)) { $buttonRun.Kill() }
    $text = if (Test-Path $buttonResults) { Get-Content $buttonResults -Raw -Encoding utf8 } else { '' }
    if ($text -match '^PASS (\d+) FAIL (\d+)') {
        $script:passed += [int]$Matches[1]
        ($text -split "`n" | Where-Object { $_ -like 'FAIL: *' }) | ForEach-Object { $results.Add($_.Trim()) }
    } else {
        $said = (Get-Content $buttonOutput -Raw -ErrorAction SilentlyContinue) -replace '\s+', ' '
        $results.Add("FAIL: the buttons' test didn't report ($text$said)")
    }
    $deadline = (Get-Date).AddSeconds(10)
    while ((Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue) -and (Get-Date) -lt $deadline) { Start-Sleep -Milliseconds 200 }

    # ---- a real server, started as Maestro starts it
    if (Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue) { throw "Port $port is in use, which these tests need." }
    New-Item -ItemType Directory -Force (Join-Path $phone 'collections') | Out-Null
    $ahkResults = Join-Path $work 'phone.results.txt'
    $ahkOutput = Join-Path $work 'phone.output.txt'
    $ahkProcess = Start-Process $ahk -ArgumentList '/ErrorStdOut=UTF-8', "`"$root\tests\phone.tests.ahk`"", "`"$ahkResults`"", "`"$phone`"", "`"$pythonw`"", $port -RedirectStandardOutput $ahkOutput -PassThru
    $deadline = (Get-Date).AddSeconds(20)
    while (-not (Test-Path $ahkResults) -and (Get-Date) -lt $deadline -and -not $ahkProcess.HasExited) { Start-Sleep -Milliseconds 200 }
    $text = if (Test-Path $ahkResults) { Get-Content $ahkResults -Raw -Encoding utf8 } else { '' }
    if ($text -match '^PASS (\d+) FAIL (\d+)') {
        $script:passed += [int]$Matches[1]
        ($text -split "`n" | Where-Object { $_ -like 'FAIL: *' }) | ForEach-Object { $results.Add($_.Trim()) }
    } else {
        $said = (Get-Content $ahkOutput -Raw -ErrorAction SilentlyContinue) -replace '\s+', ' '
        $results.Add("FAIL: the launcher test didn't report ($text$said)")
    }
    $serverPid = [int]([regex]::Match($text, '(?m)^pid=(\d+)').Groups[1].Value)
    $deadline = (Get-Date).AddSeconds(15)
    while (-not (Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue) -and (Get-Date) -lt $deadline) { Start-Sleep -Milliseconds 250 }
    $listener = Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1
    Add-Check 'server: listens on loopback alone' ($listener -and $listener.LocalAddress -eq '127.0.0.1') "$($listener.LocalAddress)"

    $client = Join-Path $work 'client.py'
    Set-Content $client @'
import base64, http.client, socket, ssl, sys
ca, password, port = sys.argv[1], sys.stdin.readline().strip(), int(sys.argv[2])
def ask(context, pw):
    conn = http.client.HTTPSConnection("127.0.0.1", port, context=context, timeout=10)
    token = base64.b64encode(f"maestro:{pw}".encode()).decode()
    conn.request("PROPFIND", "/maestro/", body="<propfind xmlns='DAV:'><prop><current-user-principal/></prop></propfind>",
                 headers={"Authorization": "Basic " + token, "Depth": "0", "Content-Type": "application/xml"})
    version = conn.sock.version()
    status = conn.getresponse().status
    conn.close()
    return f"{status} {version}"
context = ssl.create_default_context(cafile=ca)
print("right", ask(context, password))
print("wrong", ask(context, password + "x"))
old = ssl.create_default_context(cafile=ca)
old.maximum_version = ssl.TLSVersion.TLSv1_2
try:
    print("tls12", ask(old, password))
except ssl.SSLError as e:
    print("tls12 refused", e.reason)
'@
    $answers = @($password | & $python -I -B $client (Join-Path $work 'ca.pem') $port 2>&1 | ForEach-Object { "$_" })
    Add-Check 'server: the password signs in, over TLS 1.3 with the pairing''s certificate' ($answers -contains 'right 207 TLSv1.3') ($answers -join ' | ')
    Add-Check 'server: a wrong one is refused' ($answers -contains 'wrong 401 TLSv1.3') ($answers -join ' | ')
    Add-Check 'server: TLS 1.2 is refused' (@($answers | Where-Object { $_ -like 'tls12 refused*' }).Count -eq 1) ($answers -join ' | ')
    $log = Get-Content (Join-Path $phone 'server.log') -Raw -ErrorAction SilentlyContinue
    Add-Check 'server: its log came through the handle it inherited' ("$log" -match "Listening on '127\.0\.0\.1:$port' with SSL" -and "$log" -match "Successful login: 'maestro'" -and "$log" -match 'Failed login attempt from 127\.0\.0\.1') "$("$log".Length) characters"
    Add-Check 'server: it can''t delete a calendar' ("$log" -match 'permit delete of collection: False' -and "$log" -match 'permit overwrite of collection: False')

    $server = Get-CimInstance Win32_Process -Filter "ParentProcessId=$serverPid" -ErrorAction SilentlyContinue | Select-Object -First 1
    Add-Check 'server: what started it was still running until killed' (-not $ahkProcess.HasExited) "exit code $(if ($ahkProcess.HasExited) { $ahkProcess.ExitCode })"
    Stop-Process -Id $ahkProcess.Id -Force -ErrorAction SilentlyContinue
    $deadline = (Get-Date).AddSeconds(10)
    while ((Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue) -and (Get-Date) -lt $deadline) { Start-Sleep -Milliseconds 200 }
    $alive = @($serverPid, $server.ProcessId | Where-Object { $_ -and (Get-Process -Id $_ -ErrorAction SilentlyContinue) })
    Add-Check 'server: it ends when what started it is killed' ($serverPid -and $server -and $alive.Count -eq 0 -and -not (Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue)) "still running: $($alive -join ', ')"
} catch {
    $results.Add("FAIL: crashed: $($_.Exception.Message) (line $($_.InvocationInfo.ScriptLineNumber))")
} finally {
    Stop-Leftovers
    Remove-Item -LiteralPath $work -Recurse -Force -ErrorAction SilentlyContinue
}
Write-Output "PASS $passed FAIL $($results.Count)"
$results | ForEach-Object { Write-Output $_ }
if ($results.Count) { exit 1 }
