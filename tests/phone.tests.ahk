#Requires AutoHotkey v2.0 64-bit
#SingleInstance Off
#NoTrayIcon
#Warn All, StdOut
#Warn LocalSameAsGlobal, Off   ; test-level variables are globals here

; Run by tests\radicale.tests.ps1 (2.18.0): starts a real Radicale through
; lib\features\PhoneSync.ahk's launcher, on 127.0.0.1 and a port of the
; runner's, with a pairing the runner made in a folder of its own. Writes
; "PASS n FAIL m", any failures and "pid=<process>" to the results file, then
; waits to be ended from outside, which is how the runner shows the server
; ends with it. Exits by itself after 90 s.
;   AutoHotkey64.exe tests\phone.tests.ahk <results> <folder> <pythonw> <port>

#Include %A_ScriptDir%\..\lib\ASCS.Core.ahk
#Include %A_ScriptDir%\..\lib\features\PhoneSync.ahk

global Passed := 0
global Failures := []
global ResultsPath := A_Args[1], Folder := A_Args[2], Pythonw := A_Args[3], Port := A_Args[4]
global ASCS_DataDir := Folder, ASCS_PhoneState := Map("state", "off", "message", ""), ASCS_PhonePairing := 0
global ASCS_PhoneJob := 0, ASCS_PhoneProcess := 0, ASCS_PhonePid := 0, ASCS_PhoneRetryAt := 0
global ASCS_PhoneLastNote := "", ASCS_PhonePairingRun := 0
global ASCS_PhoneFirewallRun := 0, ASCS_PhonePasswordWindow := 0, ASCS_App := 0

OnError(ReportCrash)
ReportCrash(err, mode) {
    try FileDelete(ResultsPath)
    FileAppend("PASS 0 FAIL 1`nFAIL: crashed: " err.Message " (" err.What ", line " err.Line ")`n", ResultsPath, "UTF-8")
    ExitApp(2)
}

Check(name, condition) {
    global Passed, Failures
    if condition
        Passed++
    else
        Failures.Push(name)
}

; Stand-ins for the calendar module and the log.
CalendarPaths() => Map("dir", Folder, "pythonw", Pythonw, "config", Folder "\config", "users", Folder "\users")
CalendarCredentials() => Map("user", "maestro", "password", "")
WriteLog(message := "") => 0
global Sent := []
SendToFrontend(json) => Sent.Push(json)

SetTimer(() => ExitApp(3), -90000)

; The server's own configuration, but on loopback and the runner's port.
config := StrReplace(PhoneServerConfig("192.168.68.53", Folder, Folder "\collections"), "hosts = 192.168.68.53:5240", "hosts = 127.0.0.1:" Port)
out := FileOpen(Folder "\config", "w", "UTF-8-RAW"), out.Write(config), out.Close()

; An inheritable handle that isn't listed: the server mustn't get it.
security := Buffer(24, 0)
NumPut("UInt", security.Size, security, 0), NumPut("Int", 1, security, 16)
decoy := DllCall("kernel32\CreateFileW", "Str", Folder "\decoy.txt", "UInt", 0x40000000, "UInt", 0, "Ptr", security, "UInt", 2, "UInt", 0x80, "Ptr", 0, "Ptr")
Check("a decoy handle was made", decoy != -1 && decoy != 0)

job := NewKillOnCloseJob()
Check("a job that ends its processes on close", job != 0)
logFile := OpenInheritableLog(Folder "\server.log")
Check("a log the server inherits", logFile != 0)
started := StartRestricted(Pythonw, '"' Pythonw '" -I -m radicale --config "' Folder '\config"', Folder, 0, logFile, job)
DllCall("CloseHandle", "Ptr", logFile)
DllCall("CloseHandle", "Ptr", decoy)
Check("the server started", IsObject(started) && started["process"] && started["pid"])
deleted := false
try {
    FileDelete(Folder "\decoy.txt")
    deleted := true
}
Check("it inherited only its log: the decoy file was let go", deleted)
inJob := 0
if IsObject(started)
    DllCall("IsProcessInJob", "Ptr", started["process"], "Ptr", job, "Int*", &inJob)
Check("it's in the job from the start", inJob = 1)
Check("a program that isn't there doesn't start, with Windows' reason", StartRestricted(Folder "\missing.exe", '"' Folder '\missing.exe"', Folder, , , , &errorCode := 0) = 0 && errorCode = 2)
shell := A_WinDir "\System32\cmd.exe"
Check("one that can't be put in its job never runs", StartRestricted(shell, '"' shell '" /c echo x>"' Folder '\ran.txt"', Folder, , , 0x7FFFFFF0, &errorCode := 0) = 0 && errorCode = 6)
Sleep(300)
Check("not even for a moment", !FileExist(Folder "\ran.txt"))

networks := PhoneConnectedNetworks("192.168.68.1")
shaped := true
for network in networks
    shaped := shaped && RegExMatch(network["id"], "^\{[0-9A-F]{8}(-[0-9A-F]{4}){3}-[0-9A-F]{12}\}$") && network["name"] != ""
        && (network["mac"] = "" || RegExMatch(network["mac"], "^([0-9A-F]{2}-){5}[0-9A-F]{2}$"))
Check("Windows' networks are read as ids, names and hardware addresses", shaped)

present := true
for ip in PhoneHomeAddresses() {
    here := false
    for own in SysGetIPAddresses()
        here := here || own = ip
    present := present && here && IsPrivateAddress(ip)
}
Check("the addresses offered are this PC's own, on a home network", present)
openRules := 0
try openRules := OpenFirewallRules(4)
Check("the firewall's rules are read from the registry", openRules is Array)

; A test build (maestro try's marker in its data folder) answers as the real one
; does: here, unpaired, each button asks for a pairing first (Allow stops there,
; before netsh).
FileAppend("", Folder "\test-build.txt")
Sent := []
SetPhoneSyncMessage("1")
AllowPhoneFirewall()
answers := ""
for json in Sent
    if InStr(json, '"type":"phoneSyncAnswer"')
        answers .= json "`n"
Check("in a test build, turning sync on and Allow answer as in the real one", StrSplit(Trim(answers, "`n"), "`n").Length = 2
    && !InStr(answers, "test build") && !InStr(StrReplace(answers, '"message":"Pair the iPhone first."'), '"message"'))

report := "PASS " Passed " FAIL " Failures.Length "`n"
for failure in Failures
    report .= "FAIL: " failure "`n"
report .= "pid=" (IsObject(started) ? started["pid"] : 0) "`n"
try FileDelete(ResultsPath)
FileAppend(report, ResultsPath, "UTF-8")

; The job stays open until this script is ended from outside.
loop
    Sleep(1000)
