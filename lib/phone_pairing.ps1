<#
.SYNOPSIS
    Makes what an iPhone needs to sync with Maestro's calendars (2.18.0). Maestro
    runs it when pairing (lib\features\PhoneSync.ahk); it isn't run by hand.

.DESCRIPTION
    Locks -Folder to the current account and SYSTEM, then writes into it:
    - ca.cer: a certificate authority made for this pairing alone, allowed to
      vouch only for -Address and for names under maestro.invalid, which can't
      exist. Its key is only ever in memory: once the server's certificate is
      signed it's gone, so no other certificate can be made with it.
    - cert.pem and key.pem: the server's certificate for -Address (820 days,
      within the 825 Apple allows) and its key.
    - users: -User with the password read from standard input, stored only as
      a SHA-512 crypt hash made by the calendar's Python (-Python), which is
      given the password on standard input too.
    - pairing.ini: the authority's SHA-256 fingerprint, when the certificate
      expires (UTC, yyyyMMddHHmmss), and the router on -Address's network with
      its hardware address (both empty when there's none, as for 127.0.0.1).
    Exits 0 when all of it is written; otherwise 1, with the reason on standard error.
#>
using namespace System.Security.Cryptography
using namespace System.Security.Cryptography.X509Certificates
[CmdletBinding()]
param(
    [Parameter(Mandatory)][string]$Folder,
    [Parameter(Mandatory)][string]$Address,
    [Parameter(Mandatory)][ValidatePattern('^[a-z][a-z0-9]{0,31}$')][string]$User,
    [Parameter(Mandatory)][string]$Python
)
$ErrorActionPreference = 'Stop'

# Only the current account and SYSTEM, inherited by everything inside. An
# account may lock a folder it owns, but setting the owner, even to the same
# one, needs a right that Modify leaves out, and Modify may be all it has in
# Maestro's folder. So the owner is set only when it's another account.
function Lock-Folder([string]$path) {
    New-Item -ItemType Directory -Force $path | Out-Null
    $directory = [IO.DirectoryInfo]::new($path)
    $me = [Security.Principal.WindowsIdentity]::GetCurrent().User
    $rules = [Security.AccessControl.DirectorySecurity]::new()
    $owner = [IO.FileSystemAclExtensions]::GetAccessControl($directory).GetOwner([Security.Principal.SecurityIdentifier])
    if ($owner -ne $me) { $rules.SetOwner($me) }
    $rules.SetAccessRuleProtection($true, $false)
    foreach ($sid in $me, [Security.Principal.SecurityIdentifier]::new('S-1-5-18')) {
        $rules.AddAccessRule([Security.AccessControl.FileSystemAccessRule]::new($sid, 'FullControl',
            'ContainerInherit, ObjectInherit', 'None', 'Allow'))
    }
    [IO.FileSystemAclExtensions]::SetAccessControl($directory, $rules)
}

# Name constraints, written out: permitted the address alone (/32) and DNS
# names under maestro.invalid, so no real name either. A server certificate
# names no CN, which Windows would read as a DNS name and refuse.
function New-NameConstraints([Net.IPAddress]$ip) {
    $tlv = { param([int]$tag, [byte[]]$content) [byte[]](@($tag, $content.Length) + $content) }
    [byte[]]$permitted = (& $tlv 0x30 (& $tlv 0x87 ([byte[]]($ip.GetAddressBytes() + @(255, 255, 255, 255))))) +
        (& $tlv 0x30 (& $tlv 0x82 ([Text.Encoding]::ASCII.GetBytes('maestro.invalid'))))
    [X509Extension]::new('2.5.29.30', (& $tlv 0x30 (& $tlv 0xA0 $permitted)), $true)
}

function New-Serial {
    $bytes = [byte[]]::new(16)
    [RandomNumberGenerator]::Fill($bytes)
    $bytes[0] = $bytes[0] -band 0x7F
    $bytes
}

try {
    $ip = [Net.IPAddress]::Parse($Address)
    if ($ip.AddressFamily -ne 'InterNetwork' -or $ip.ToString() -ne $Address) { throw "$Address isn't an IPv4 address." }
    $password = [Console]::In.ReadLine()
    if ($null -eq $password -or $password.Length -lt 20) { throw 'No password came on standard input.' }

    Lock-Folder $Folder

    # The password's hash, from the calendar's own Python, as Install-Radicale.ps1 makes it.
    $hash = $password | & $Python -I -c "import sys; from passlib.hash import sha512_crypt; print(sha512_crypt.hash(sys.stdin.read().strip()))"
    if ($LASTEXITCODE -or $hash -notmatch '^\$6\$') { throw 'Hashing the password failed.' }
    Set-Content -LiteralPath (Join-Path $Folder 'users') "${User}:$hash" -Encoding ascii -NoNewline

    $serverAuth = [OidCollection]::new()
    [void]$serverAuth.Add([Oid]::new('1.3.6.1.5.5.7.3.1'))
    $start = [DateTimeOffset]::UtcNow.AddMinutes(-5)
    $expires = $start.AddDays(820)

    $authorityKey = [ECDsa]::Create([ECCurve+NamedCurves]::nistP256)
    try {
        $request = [CertificateRequest]::new('CN=Maestro iPhone sync', $authorityKey, [HashAlgorithmName]::SHA256)
        $request.CertificateExtensions.Add([X509BasicConstraintsExtension]::new($true, $true, 0, $true))
        $request.CertificateExtensions.Add([X509KeyUsageExtension]::new([X509KeyUsageFlags]::KeyCertSign -bor [X509KeyUsageFlags]::CrlSign, $true))
        $request.CertificateExtensions.Add([X509SubjectKeyIdentifierExtension]::new($request.PublicKey, $false))
        $request.CertificateExtensions.Add([X509EnhancedKeyUsageExtension]::new($serverAuth, $false))
        $request.CertificateExtensions.Add((New-NameConstraints $ip))
        $authority = $request.CreateSelfSigned($start, $expires.AddDays(1))

        $serverKey = [ECDsa]::Create([ECCurve+NamedCurves]::nistP256)
        $request = [CertificateRequest]::new([X500DistinguishedName]::new('O=Maestro'), $serverKey, [HashAlgorithmName]::SHA256)
        $request.CertificateExtensions.Add([X509BasicConstraintsExtension]::new($false, $false, 0, $true))
        $request.CertificateExtensions.Add([X509KeyUsageExtension]::new([X509KeyUsageFlags]::DigitalSignature, $true))
        $request.CertificateExtensions.Add([X509EnhancedKeyUsageExtension]::new($serverAuth, $false))
        $names = [SubjectAlternativeNameBuilder]::new()
        $names.AddIpAddress($ip)
        $request.CertificateExtensions.Add($names.Build($true))
        $request.CertificateExtensions.Add([X509SubjectKeyIdentifierExtension]::new($request.PublicKey, $false))
        $request.CertificateExtensions.Add([X509AuthorityKeyIdentifierExtension]::CreateFromCertificate($authority, $true, $false))
        $server = $request.Create($authority, $start, $expires, (New-Serial))

        $public = [X509Certificate2]::new($authority.RawData)
        [IO.File]::WriteAllBytes((Join-Path $Folder 'ca.cer'), $public.RawData)
        Set-Content -LiteralPath (Join-Path $Folder 'cert.pem') $server.ExportCertificatePem() -Encoding ascii -NoNewline
        Set-Content -LiteralPath (Join-Path $Folder 'key.pem') $serverKey.ExportPkcs8PrivateKeyPem() -Encoding ascii -NoNewline
        $fingerprint = [Convert]::ToHexString([SHA256]::HashData($public.RawData))
    } finally {
        $authorityKey.Dispose()
        if ($authority) { $authority.Dispose() }
        if ($serverKey) { $serverKey.Dispose() }
    }

    # The router on the address's network: the default route out of that
    # adapter, and the hardware address its neighbor table has for it.
    $gateway = ''
    $mac = ''
    $local = Get-NetIPAddress -IPAddress $Address -AddressFamily IPv4 -ErrorAction SilentlyContinue | Select-Object -First 1
    if ($local) {
        $route = Get-NetRoute -InterfaceIndex $local.InterfaceIndex -DestinationPrefix '0.0.0.0/0' -ErrorAction SilentlyContinue |
            Sort-Object RouteMetric | Select-Object -First 1
        if ($route -and $route.NextHop -ne '0.0.0.0') {
            $neighbor = Get-NetNeighbor -InterfaceIndex $local.InterfaceIndex -IPAddress $route.NextHop -ErrorAction SilentlyContinue |
                Where-Object { $_.LinkLayerAddress -match '^([0-9A-F]{2}-){5}[0-9A-F]{2}$' -and $_.LinkLayerAddress -ne '00-00-00-00-00-00' } |
                Select-Object -First 1
            if ($neighbor) { $gateway = $route.NextHop; $mac = $neighbor.LinkLayerAddress }
        }
    }
    $lines = '[Result]', "Fingerprint=$fingerprint", "Expires=$($expires.ToString('yyyyMMddHHmmss'))", "Gateway=$gateway", "GatewayMac=$mac"
    Set-Content -LiteralPath (Join-Path $Folder 'pairing.ini') $lines -Encoding ascii
    exit 0
} catch {
    [Console]::Error.WriteLine($_.Exception.Message)
    exit 1
}
