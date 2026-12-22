<#
    Locking a folder to the current account and SYSTEM, shared by
    lib\phone_pairing.ps1 (the iPhone's pairing, 2.18.0) and the command line's
    backups (tools\cli\Maestro-Cli.ps1, 2.20.0), which dot-source it.
    Keep this file ASCII.
#>

# Only the current account and SYSTEM, inherited by everything inside: Windows
# passes the change down to what the folder already holds. An account may lock
# a folder it owns, but setting the owner, even to the same one, needs a right
# that Modify leaves out, and Modify may be all it has in Maestro's folder. So
# the owner is set only when it's another account.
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

# Whether a folder is locked as Lock-Folder locks it: this account owns it, and
# it has those two rules alone, none of them inherited. Passing a lock down to
# a folder of thousands of files takes seconds, so one already locked can be
# left as it is.
function Test-FolderLocked([string]$path) {
    $rules = [IO.FileSystemAclExtensions]::GetAccessControl([IO.DirectoryInfo]::new($path))
    $me = [Security.Principal.WindowsIdentity]::GetCurrent().User
    if (-not $rules.AreAccessRulesProtected -or $rules.GetOwner([Security.Principal.SecurityIdentifier]) -ne $me) { return $false }
    $all = @($rules.GetAccessRules($true, $true, [Security.Principal.SecurityIdentifier]))
    $whole = @($all | Where-Object {
        $_.AccessControlType -eq 'Allow' -and $_.FileSystemRights -eq 'FullControl' -and -not $_.IsInherited -and
        $_.InheritanceFlags -eq 'ContainerInherit, ObjectInherit' -and $_.PropagationFlags -eq 'None' })
    $who = @($whole | ForEach-Object { $_.IdentityReference.Value } | Sort-Object -Unique)
    return $all.Count -eq 2 -and $whole.Count -eq 2 -and $who.Count -eq 2 -and $who -contains $me.Value -and $who -contains 'S-1-5-18'
}
