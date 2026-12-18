#Requires AutoHotkey v2.0 64-bit
#SingleInstance Off
#NoTrayIcon
#Warn All, StdOut
#Warn LocalSameAsGlobal, Off   ; test-level variables are globals here

; Run by tests\radicale.tests.ps1 (2.18.0): every button of Preferences > iPhone
; Sync, through the functions the page's messages run, from pairing to an event
; synced and the iPhone forgotten, with what the Calendar page asks every 5 s
; while it shows. It runs in a copy of lib\ whose data is its own,
; whose server listens on 127.0.0.1 and the runner's port, and whose password
; window opens off the screen. Stood in: netsh's run as administrator, File
; Explorer, and what the firewall says (its real reading is checked once). Real: PowerShell 7 as Maestro finds it, this
; PC's network and router, the certificates, the server and its client.
;   AutoHotkey64.exe phone-buttons.tests.ahk <results> <python> <pythonw> <port>

#Include %A_ScriptDir%\lib\ASCS.Core.ahk
#Include %A_ScriptDir%\lib\features\PhoneSync.ahk
#Include %A_ScriptDir%\lib\features\Calendar.ahk

global Passed := 0, Failures := []
global ResultsPath := A_Args[1], Python := A_Args[2], Pythonw := A_Args[3], Port := A_Args[4]
global ASCS_DataDir := A_ScriptDir "\data"
global ASCS_PhoneState := Map("state", "off", "message", ""), ASCS_PhonePairing := 0
global ASCS_PhoneJob := 0, ASCS_PhoneProcess := 0, ASCS_PhonePid := 0, ASCS_PhoneRetryAt := 0
global ASCS_PhoneLastNote := "", ASCS_PhonePairingRun := 0
global ASCS_PhoneFirewallRun := 0, ASCS_PhonePasswordWindow := 0, ASCS_App := Gui(, "Stands in for Maestro's window")
global Firewall := "missing", Elevated := [], Opened := [], Logged := [], Answers := [], Password := ""
global Page := "", Brief := [], OpenToAll := [], Watched := ""

OnError(ReportCrash)
ReportCrash(err, mode) {
    try FileDelete(ResultsPath)
    FileAppend("PASS 0 FAIL 1`nFAIL: buttons: crashed: " err.Message " (" err.What ", line " err.Line ")`n", ResultsPath, "UTF-8")
    ExitApp(2)
}

Check(name, condition, saw := "") {
    global Passed, Failures
    if condition
        Passed++
    else
        Failures.Push("buttons: " name (saw != "" ? " (" saw ")" : ""))
}

; Stand-ins.
CalendarPaths() => Map("dir", ASCS_DataDir "\radicale", "python", Python, "pythonw", Pythonw, "config", "", "users", "")
CalendarCredentials() => Map("user", "maestro", "password", "")
ReplyCalendar(id, status, etag, body) {
    global Watched
    Watched := id "|" status "|" body
}
WriteLog(message := "") => Logged.Push(message)
SendToFrontend(json) {
    global Page
    if InStr(json, '"type":"phoneSyncAnswer"')
        Answers.Push(json)
    else if InStr(json, '"full":true')
        Page := json
    else
        Brief.Push(json)
}
RunPhoneFirewall(command, action) => Elevated.Push(action ": " command)
ReadPhoneFirewall(pairing) => Map("state", pairing ? Firewall : "", "rule", Firewall = "ready" ? "right" : "missing", "detail", "")
OpenFirewallRules(profile) => OpenToAll

; What the Calendar page is told when it asks whether anything changed: the
; calendars' stamp, with the number waiting in `waiting`.
Watch(&waiting := "") {
    CalendarRequest("7|watch|||")
    if !RegExMatch(Watched, "^7\|200\|([^\n]*)\n(-?\d+)$", &said)
        throw Error("The watch's answer: " Watched)
    waiting := said[2]
    return said[1]
}

Answered() => Answers.Length ? Answers[Answers.Length] : ""
Told(ok, text) => InStr(Answered(), '"ok":' (ok ? "true" : "false")) && InStr(Answered(), text)
LastLog() => Logged.Length ? Logged[Logged.Length] : ""
State() => ASCS_PhoneState["state"]

WaitFor(ready, ms) {
    start := A_TickCount
    while (A_TickCount - start < ms) {
        if ready()
            return true
        Sleep(50)
    }
    return false
}
Listens() => WaitFor(() => State() = "running" || State() = "failed", 15000) && State() = "running"

; Pairs as the page asks; the window's password, or "" when none opened.
Pair(address) {
    global Password
    PairPhoneMessage(Phone "|" address)
    WaitFor(() => !ASCS_PhonePairingRun, 65000)
    Password := ""
    if ASCS_PhonePasswordWindow
        for hwnd, control in ASCS_PhonePasswordWindow
            if (A_Index = 2)
                Password := control.Text
    return Password
}

; Runs phone-client.py and takes its checks as these.
Client(address, old := "") {
    out := A_ScriptDir "\client.txt"
    try FileDelete(out)
    RunWait(A_ComSpec ' /c ""' Python '" -I -B "' A_ScriptDir '\phone-client.py" "' PhonePaths()["ca"] '" ' address ' ' Port ' ' Password ' ' old ' > "' out '" 2>&1"', A_ScriptDir, "Hide")
    said := 0
    loop parse FileRead(out, "UTF-8"), "`n", "`r" {
        if (A_LoopField = "")
            continue
        said++
        Check("the iPhone: " RegExReplace(A_LoopField, "^(ok|FAIL) "), InStr(A_LoopField, "ok ") = 1)
    }
    Check("the iPhone's requests were made", said > 0)
}

FilesLeft() {
    left := ""
    loop files PhonePaths()["dir"] "\*", "FR"
        left .= A_LoopFileName " "
    return left
}

SetTimer(() => ReportCrash(Error("timed out"), ""), -170000)

; ---- before pairing
SetPhoneSyncMessage("1")
Check("the switch asks for a pairing first", Told(false, "Pair the iPhone first."), Answered())
AllowPhoneFirewall()
Check("so does Allow", Told(false, "Pair the iPhone first.") && !Elevated.Length, Answered())
ShowPhoneCertificate()
Check("and the certificate", Told(false, "Pair the iPhone first.") && !Opened.Length, Answered())

; ---- PowerShell and this PC's address
shell := FindPowerShell()
Check("PowerShell 7 is found, where only Windows and administrators can write", InStr(shell, A_ProgramFiles "\") = 1 && FileExist(shell), shell)
addresses := PhoneHomeAddresses()
Check("this PC has an address on a home network with a router, which pairing needs", addresses.Length > 0)
GetPhoneSync()
listed := ""
for ip in addresses
    listed .= (listed = "" ? "" : ",") '"' ip '"'
Check("the page is offered those alone", InStr(Page, '"addresses":[' listed ']'), Page)
PcAddress := addresses.Length ? addresses[1] : "192.168.255.1"
Phone := RegExReplace(PcAddress, "\d+$", SubStr(PcAddress, -3) = ".52" ? "51" : "52")

; ---- Pair
first := Pair(PcAddress)
Check("Pair opens the window with a password", RegExMatch(first, "^[a-km-np-z2-9]{5}(-[a-km-np-z2-9]{5}){3}$"), Answered())
Check("and says so", Told(true, "Paired."), Answered())
pairing := ReadPhonePairing()
Check("the pairing is for the two addresses, and off", pairing && pairing["Phone"] = Phone && pairing["Address"] = PcAddress && !pairing["Enabled"])
if !pairing {                                    ; nothing after it can be tried
    Finish()
    return
}
window := ASCS_PhonePasswordWindow
Check("Maestro's window owns it, so it stays in front", DllCall("GetWindow", "Ptr", window.Hwnd, "UInt", 4, "Ptr") = ASCS_App.Hwnd)
affinity := 0
DllCall("GetWindowDisplayAffinity", "Ptr", window.Hwnd, "UInt*", &affinity)
Check("Windows keeps the window out of captures", affinity = 0x11 || affinity = 0x01, affinity)
window.GetClientPos(, , &width, &height)
shown := "", cut := ""
for hwnd, control in window {
    control.GetPos(&x, &y, &w, &h)
    shown .= control.Text "`n"
    if (x + w > width || y + h > height)
        cut .= control.Type " "
}
Check("it shows the server, the account and the fingerprint, whole", cut = "" && InStr(shown, "https://" PcAddress ":5240/maestro/")
    && InStr(shown, "`tmaestro") && InStr(shown, PhoneFingerprintLines(pairing["Fingerprint"])), cut)
ClosePhonePassword()
Check("Done closes it", !ASCS_PhonePasswordWindow)
ShowPhoneCertificate()
Check("the certificate's button opens it in Explorer", Opened.Length = 1 && Opened[1] = PhonePaths()["ca"] && FileExist(Opened[1]))

; ---- the firewall, then on
SetPhoneSyncMessage("1")
Check("no rule, so it stays off and says why", State() = "off" && !ReadPhonePairing()["Enabled"] && Told(false, "doesn't let the iPhone in yet"), Answered())
AllowPhoneFirewall()
WaitFor(() => Elevated.Length, 2000)
Check("Allow asks Windows for the one rule", Elevated.Length = 1 && InStr(Elevated[1], "add: advfirewall firewall add rule name=`"Maestro iPhone sync`" ") = 1
    && InStr(Elevated[1], " localip=" PcAddress " remoteip=" Phone " "), Elevated.Length ? Elevated[1] : "nothing asked")
reading := ReadPhoneFirewall_Real(pairing)
Check("Windows Firewall's own answer can be read", reading["state"] != "unknown" && reading["rule"] != "", reading["state"] " " reading["detail"])
OpenToAll := [Map("direction", 1, "action", 1, "enabled", true, "profiles", 7, "name", "Everything in")]
reading := ReadPhoneFirewall_Real(pairing)
Check("a rule letting every program in is named, and sync won't start", reading["state"] = "wider" && InStr(reading["detail"], "Everything in"), reading["state"] " " reading["detail"])
Firewall := "ready"
SetPhoneSyncMessage("1")
Check("with the rule, the switch starts the server", Listens(), State() " " ASCS_PhoneState["message"])
Check("before the iPhone collects anything, nothing is said to wait", PhoneWaiting() = -1, PhoneWaiting())
Client(PcAddress)
Check("the module knows it synced", PhoneLogStatus(PhoneLogText())["seen"] != "")

; ---- what the iPhone hasn't collected
trial := ASCS_DataDir "\radicale\collections\collection-root\maestro\trial"
Check("its own changes don't wait for it", PhoneWaiting() = 0, PhoneWaiting())
before := Watch(&waiting)
Check("the Calendar page is told each calendar's time, and that nothing waits", RegExMatch(before, "(^| )trial:\d+( |$)") && waiting = 0, Watched)
Check("asked again with nothing changed, it's told the same", Watch() == before, Watched)
Sleep(1100)                                      ; the log's times are whole seconds
FileAppend("BEGIN:VCALENDAR`r`nVERSION:2.0`r`nPRODID:-//Test//EN`r`nBEGIN:VEVENT`r`nUID:trial-2`r`nDTSTAMP:20261213T150000Z`r`nDTSTART:20261215T150000Z`r`nSUMMARY:Two`r`nEND:VEVENT`r`nEND:VCALENDAR`r`n", trial "\trial-2.ics", "UTF-8-RAW")
Check("an event added here waits for it", PhoneWaiting() = 1, PhoneWaiting())
added := Watch(&waiting)
Check("and the Calendar page is told both", added != before && waiting = 1, Watched)
GetPhoneSync()
Check("and the module says so", InStr(Page, '"waiting":1,'), Page)
Client(PcAddress, "sync")
Check("until it collects the calendar", PhoneWaiting() = 0, PhoneWaiting())
Check("which changes nothing the page would load again for", Watch() == added, Watched)
Sleep(1100)
Client(PcAddress, "delete")
Check("an event removed waits too", PhoneWaiting() = 1, PhoneWaiting())
Check("and the page has something to load", Watch() != added, Watched)
Client(PcAddress, "sync")
Check("until it collects that", PhoneWaiting() = 0, PhoneWaiting())
; What the iPhone makes is named in capitals: a calendar it collects at once,
; and a Reminders list, which Maestro doesn't show and doesn't count.
Sleep(1100)
Client(PcAddress, "make")
Check("a calendar the iPhone makes doesn't wait for it, nor its Reminders list", PhoneWaiting() = 0, PhoneWaiting())
Sleep(1100)
family := ASCS_DataDir "\radicale\collections\collection-root\maestro\F090856E-B371-4B6E-A450-CFEA396920EB"
FileAppend("BEGIN:VCALENDAR`r`nVERSION:2.0`r`nPRODID:-//Test//EN`r`nBEGIN:VEVENT`r`nUID:family-2`r`nDTSTAMP:20261214T150000Z`r`nDTSTART:20261217T150000Z`r`nSUMMARY:Two`r`nEND:VEVENT`r`nEND:VCALENDAR`r`n", family "\family-2.ics", "UTF-8-RAW")
Check("an event added here to that calendar waits for it", PhoneWaiting() = 1, PhoneWaiting())
Client(PcAddress, "sync:F090856E-B371-4B6E-A450-CFEA396920EB")
Check("until it collects it", PhoneWaiting() = 0, PhoneWaiting())

; ---- what its server refuses
Brief := []
Watch()
Check("with nothing refused, the page isn't told so every 5 s", !PhoneRefused().Length && !Brief.Length, Brief.Length)
Client(PcAddress, "refuse")
Check("the refused changes are known, adding an event twice not among them", PhoneRefused().Length = 2, PhoneRefused().Length)
Watch(), Watch(), CheckPhoneNetwork()
Check("the page is told once, whatever page it's on", Brief.Length = 1 && InStr(Brief[1], '"refused":{"count":2,"items":['), Brief.Length)
GetPhoneSync()
Check("and the module which events they were, as they are here", InStr(Page, '"method":"PUT","status":412,"there":true,"title":"Lesson, as Maestro has it"}')
    && InStr(Page, '"method":"PUT","status":412,"there":false,"title":""}'), Page)
refusedKey := PhoneRefusedKey(PhoneRefused())

; ---- off, on, stopped, restarted
again := 0
loop 3 {
    SetPhoneSyncMessage("0")
    stopped := State() = "off" && !ASCS_PhoneProcess
    SetPhoneSyncMessage("1")
    again += stopped && Listens()
}
Check("off and on again at once, three times", again = 3, again " of 3")
Check("what it collected is still known, with the log begun again", !PhoneLogStatus(PhoneLogText())["fetched"].Count && PhoneWaiting() = 0, PhoneWaiting())
Check("and what was refused", !PhoneLogStatus(PhoneLogText())["refused"].Count && PhoneRefusedKey(PhoneRefused()) == refusedKey, PhoneRefusedKey(PhoneRefused()))
DismissPhoneRefused(RegExReplace(refusedKey, "\d$", "1"))
Check("Dismiss takes only what was shown", PhoneRefused().Length = 2 && InStr(Page, '"refused":{"count":2,'), PhoneRefused().Length)
DismissPhoneRefused(refusedKey)
Check("and then they're gone from the module", !PhoneRefused().Length && InStr(Page, '"refused":{"count":0,"items":[]}'), Page)
ProcessClose(ASCS_PhonePid)
Sleep(300)
CheckPhoneNetwork()
Check("a server that ends by itself is said", State() = "failed" && InStr(ASCS_PhoneState["message"], "stopped"), State())
SetPhoneSyncMessage("1")
Check("and the switch starts it again", Listens(), State())
StopPhoneSync()
ASCS_PhonePairing := 0
StartPhoneSync()
Check("it starts with Maestro", Listens(), State())

; ---- Pair again, while it's running
second := Pair(PcAddress)
renewed := ReadPhonePairing()
Check("Pair again makes a new password and certificate, and sync waits to be turned on", second != "" && second != first
    && renewed && renewed["Fingerprint"] != pairing["Fingerprint"] && State() = "off" && !ASCS_PhoneProcess, Answered())
SetPhoneSyncMessage("1")
Check("it runs with them", Listens(), State())
Check("the iPhone's account still holds what it collected", PhoneWaiting() = 0, PhoneWaiting())
Check("and what was dismissed stays dismissed", !PhoneRefused().Length, PhoneRefused().Length)
Client(PcAddress, "refuse")
Check("a change refused after that is listed", PhoneRefused().Length = 2, PhoneRefused().Length)
Client(PcAddress, first)

; ---- a pairing that fails: an address with no router, with the last password still showing
Logged := []
Pair("127.0.0.1")
Check("an address that isn't on a home network changes nothing", Told(false, "isn't an address on a home network") && ReadPhonePairing() && ASCS_PhonePasswordWindow, Answered())
Check("and is logged", InStr(LastLog(), "iPhone sync: pairing failed: ") = 1, LastLog())
alone := ""
for ip in SysGetIPAddresses()
    if (IsPrivateAddress(ip) && ip != Phone && !HasAddress(addresses, ip))
        alone := ip
if (alone != "") {                               ; a virtual machine's adapter, where there's one
    Check("an address with no router isn't offered, and can't pair", Pair(alone) = "" && Told(false, "The router for " alone " wasn't found."), Answered())
    Check("the old password's window goes with its pairing, and no file is left", !ASCS_PhonePasswordWindow && !ReadPhonePairing() && FilesLeft() = "", FilesLeft())
    Check("that's logged too", InStr(LastLog(), "iPhone sync: pairing failed: The router") = 1, LastLog())
    Pair(PcAddress)
}

; ---- Forget, and the rule left behind
Elevated := []
RemovePhoneFirewall()
Check("the rule can't be removed while paired", Told(false, "Forget the iPhone before") && !Elevated.Length, Answered())
ForgetPhoneMessage()
Check("forgotten, nothing waits for it", PhoneWaiting() = -1, PhoneWaiting())
GetPhoneSync()
Check("nor is a refused change listed", !InStr(Page, '"refused"') && !FileExist(PhonePaths()["refused"]), Page)
Check("Forget closes the password's window and leaves no file", Told(true, "Forgotten.") && !ASCS_PhonePasswordWindow && !ReadPhonePairing() && FilesLeft() = "", FilesLeft())
RemovePhoneFirewall()
WaitFor(() => Elevated.Length, 2000)
Check("then Remove asks Windows to delete the one rule", Elevated.Length = 1 && Elevated[1] = 'delete: advfirewall firewall delete rule name="Maestro iPhone sync"')
Finish()

HasAddress(list, ip) {
    for item in list
        if (item = ip)
            return true
    return false
}

Finish() {
    StopPhoneSync()
    report := "PASS " Passed " FAIL " Failures.Length "`n"
    for failure in Failures
        report .= "FAIL: " failure "`n"
    try FileDelete(ResultsPath)
    FileAppend(report, ResultsPath, "UTF-8")
    ExitApp(Failures.Length ? 1 : 0)
}
