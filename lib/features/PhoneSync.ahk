; ==========================================
; IPHONE SYNC (2.18.0)
; ==========================================
; A second Radicale server for one iPhone on the home network: HTTPS on the
; PC's home address and port 5240, a password of its own, the same calendars
; as the Calendar page (PhoneServerConfig in Core has its rules). Pairing
; (PairPhone) has lib\phone_pairing.ps1 make the certificates and the
; password's hash in a folder only this account can read, and records the
; network it was made on; the server runs only while the PC is on that
; network, checked every 30 s, and only once Windows Firewall has the rule that
; lets the iPhone alone in (added with netsh, elevated, from Preferences), read
; back. Maestro starts it in a job that ends it when Maestro ends, however
; Maestro ends, so it never listens unwatched, and it inherits nothing but its
; log. Maestro never talks to it: its log says how it's doing. Nothing runs
; until a pairing is made and turned on. Preferences › iPhone Sync is the page
; for all of it. A test build (maestro try) pairs in its copy of the data, which
; goes with the copy; its firewall rule and the phone are real. maestro isolate
; stops each launch.

PhonePaths() {
    global ASCS_DataDir
    dir := ASCS_DataDir "\radicale\phone"
    calendar := CalendarPaths()
    return Map("dir", dir, "config", dir "\config", "users", dir "\users", "cert", dir "\cert.pem",
        "key", dir "\key.pem", "ca", dir "\ca.cer", "pairing", dir "\phone.ini", "result", dir "\pairing.ini",
        "log", dir "\server.log", "fetched", dir "\fetched.txt", "refused", dir "\refused.txt", "pairingLog", dir "\pairing.log", "pythonw", calendar["pythonw"],
        "python", calendar["dir"] "\venv\Scripts\python.exe", "collections", calendar["dir"] "\collections")
}

; The pairing record, checked, or 0 when there's none or it isn't usable.
ReadPhonePairing() {
    path := PhonePaths()["pairing"]
    if !FileExist(path)
        return 0
    raw := Map()
    for key in ["Phone", "Address", "Network", "NetworkName", "Gateway", "GatewayMac", "Fingerprint", "Expires", "Enabled"]
        raw[key] := IniRead(path, "Phone", key, "")
    try
        return ParsePhonePairing(raw)
    catch as err {
        PhoneNote("iPhone sync: the pairing record can't be used (" err.Message "), so sync stays off.")
        return 0
    }
}

; Logged once for each new thing to say, so a check every 30 s can't fill the log.
PhoneNote(message) {
    global ASCS_PhoneLastNote
    if (message = ASCS_PhoneLastNote)
        return
    ASCS_PhoneLastNote := message
    WriteLog(message)
}

SetPhoneState(state, message) {
    global ASCS_PhoneState
    ASCS_PhoneState := Map("state", state, "message", message)
}

; At start-up, and whenever the pairing changes: watches the network while a
; pairing is turned on, and stops everything when none is.
StartPhoneSync() {
    global ASCS_PhonePairing
    ASCS_PhonePairing := ReadPhonePairing()
    if !ASCS_PhonePairing || !ASCS_PhonePairing["Enabled"] {
        StopPhoneSync()
        return
    }
    SetTimer(CheckPhoneNetwork, 30000)
    CheckPhoneNetwork()
}

StopPhoneSync(*) {
    SetTimer(CheckPhoneNetwork, 0)
    SetTimer(CheckPhoneStarted, 0)
    StopPhoneServer()
    SetPhoneState("off", "")
}

; Every 30 s while sync is on (about 8 ms): starts the server on the home
; network, stops it anywhere else, and begins its log again past 1 MB. Before
; a start it reads the firewall (about 40 ms more). A server that ended by
; itself, or a firewall that isn't ready, is tried again after 5 minutes.
CheckPhoneNetwork() {
    global ASCS_PhonePairing, ASCS_PhoneRetryAt, ASCS_PhoneState
    pairing := ASCS_PhonePairing
    if !pairing
        return
    if !PhoneNetworkMatches(pairing, SysGetIPAddresses(), PhoneConnectedNetworks(pairing["Gateway"])) {
        if PhoneServerRunning() {
            StopPhoneServer()
            WriteLog("iPhone sync: the PC left the network it was paired on, so the server stopped.")
        }
        if (ASCS_PhoneState["state"] != "away") {
            SetPhoneState("away", "The PC isn't on the network the iPhone was paired on (" pairing["NetworkName"] ").")
            SendPhoneSync()
        }
        return
    }
    if PhoneServerRunning() {
        size := 0
        try size := FileGetSize(PhonePaths()["log"])
        if (size > PhoneLogLimit()) {
            StopPhoneServer()
            StartPhoneServer(pairing)
        }
        CheckPhoneRefused()
        return
    }
    if (A_TickCount < ASCS_PhoneRetryAt)
        return
    ; Never listening without the rule: Windows would ask, on its own, whether
    ; to let the calendar's Python in from everywhere.
    firewall := ReadPhoneFirewall(pairing)
    if (firewall["state"] != "ready") {
        ASCS_PhoneRetryAt := A_TickCount + 300000
        SetPhoneState("firewall", PhoneFirewallSays(firewall))
        PhoneNote("iPhone sync: the server waits for its firewall rule (" firewall["state"] ").")
        SendPhoneSync()
        return
    }
    StartPhoneServer(pairing)
    SendPhoneSync()
}

; Whether the server Maestro started is still running. One that ended by
; itself is noted, with what its log says, and let go.
PhoneServerRunning() {
    global ASCS_PhoneProcess, ASCS_PhoneRetryAt
    if !ASCS_PhoneProcess
        return false
    if (DllCall("WaitForSingleObject", "Ptr", ASCS_PhoneProcess, "UInt", 0, "UInt") = 258)   ; WAIT_TIMEOUT
        return true
    reason := PhoneLogStatus(PhoneLogText())["error"]
    StopPhoneServer()
    ASCS_PhoneRetryAt := A_TickCount + 300000
    SetPhoneState("failed", reason != "" ? "The iPhone's server stopped: " reason : "The iPhone's server stopped.")
    WriteLog("iPhone sync: the server stopped by itself" (reason != "" ? " (" reason ")" : "") "; trying again in 5 minutes.")
    SendPhoneSync()
    return false
}

PhoneLogText() {
    text := ""
    try text := FileRead(PhonePaths()["log"], "UTF-8")
    return text
}

; What the log says, read again only when it has grown or begun again, as the
; Calendar page asks every 5 s.
PhoneLogNow() {
    static size := -1, status := 0
    now := 0
    try now := FileGetSize(PhonePaths()["log"])
    if (!status || now != size) {
        status := PhoneLogStatus(PhoneLogText())
        size := now
    }
    return status
}

; ---- what the iPhone has still to collect
; Nothing tells Maestro what the iPhone holds, but the server's log says when
; it last collected each calendar, and the calendars' files when each event
; last changed. Its own changes don't count as waiting: it collects a calendar
; again straight after changing it.

; When the iPhone last collected each calendar: what was kept from earlier
; logs, and this one's.
PhoneFetched() {
    kept := ""
    try kept := FileRead(PhonePaths()["fetched"], "UTF-8")
    return MergePhoneFetched(ParsePhoneFetched(kept), PhoneLogNow()["fetched"])
}

; Before the log is begun again: the iPhone asks for a calendar only when it
; has something new, so a new log wouldn't say again what it already has.
KeepPhoneFetched() {
    fetched := PhoneFetched()
    if !fetched.Count
        return
    try {
        file := FileOpen(PhonePaths()["fetched"], "w", "UTF-8-RAW")
        file.Write(PhoneFetchedText(fetched))
        file.Close()
    } catch as err
        PhoneNote("iPhone sync: what the iPhone last collected couldn't be kept: " err.Message)
}

; How many changes the iPhone hasn't collected, or -1 with nothing to say: sync
; is off, or the iPhone hasn't collected anything yet.
PhoneWaiting() {
    global ASCS_PhonePairing
    if !ASCS_PhonePairing || !ASCS_PhonePairing["Enabled"]
        return -1
    fetched := PhoneFetched()
    credentials := CalendarCredentials()
    if !fetched.Count || !credentials
        return -1
    waiting := 0
    loop files PhoneCalendarsFolder() "\*", "D"
        if (RegExMatch(A_LoopFileName, "^[A-Za-z0-9][A-Za-z0-9-]{0,47}$") && PhoneFolderHoldsEvents(A_LoopFileFullPath))
            waiting += PhoneChangesSince(A_LoopFileFullPath, fetched.Get(A_LoopFileName, 0))
    return waiting
}

; A Reminders list the iPhone made isn't counted: Maestro shows no tasks.
PhoneFolderHoldsEvents(folder) {
    try props := FileRead(folder "\.Radicale.props", "UTF-8")
    catch
        return true
    return CollectionHoldsEvents(props)
}

; The events in a calendar's folder changed or removed after `since` (Unix
; seconds). A folder no newer than that isn't looked into, and one counted
; already isn't counted again until it or `since` changes, once it has settled.
PhoneChangesSince(folder, since) {
    static counted := Map()
    written := FileWrittenAt(folder)
    if (UnixFromFileTime(written) <= since)
        return 0
    key := written "|" since
    if (counted.Has(folder) && counted[folder]["key"] = key)
        return counted[folder]["changes"]
    changes := 0
    loop files folder "\*.ics", "F"
        changes += UnixFromFileTime(FileWrittenAt(A_LoopFileFullPath)) > since
    ; The server keeps the name of an event that was removed, for a month.
    loop files folder "\.Radicale.cache\history\*", "F"
        if !FileExist(folder "\" A_LoopFileName)
            changes += UnixFromFileTime(FileWrittenAt(A_LoopFileFullPath)) > since
    if (DateDiff(A_NowUTC, "19700101000000", "Seconds") - UnixFromFileTime(written) > 2)
        counted[folder] := Map("key", key, "changes", changes)
    return changes
}

; ---- what the iPhone's server refused
; When an event changes here and then on the iPhone, with no sync in between,
; the server refuses the iPhone's change, and the iPhone doesn't send it again.
; Only the server's log says so. Each stays listed until it's dismissed, even
; when the event changes again: that change may be another one.

PhoneRefusedKept() {
    kept := ""
    try kept := FileRead(PhonePaths()["refused"], "UTF-8")
    return ParsePhoneRefused(kept)
}

; The changes refused and not dismissed, newest first: each a Map of "item"
; (its place among the calendars), "at", "method" and "status". A Reminders
; list's aren't listed: Maestro shows no tasks.
PhoneRefused() {
    listed := [], folder := PhoneCalendarsFolder()
    if (folder = "")
        return listed
    kept := PhoneRefusedKept()
    changes := MergePhoneRefused(kept["changes"], PhoneLogNow()["refused"], kept["dismissed"])
    for item in NewestPhoneRefused(changes)
        if PhoneFolderHoldsEvents(folder "\" StrSplit(item, "/")[1])
            listed.Push(Map("item", item, "at", changes[item]["at"], "method", changes[item]["method"], "status", changes[item]["status"]))
    return listed
}

PhoneCalendarsFolder() {
    credentials := CalendarCredentials()
    return credentials ? PhonePaths()["collections"] "\collection-root\" credentials["user"] : ""
}

; The newest one's time and how many, "" for none: the page dismisses what it
; showed by this, and is told again when it changes.
PhoneRefusedKey(listed) => listed.Length ? listed[1]["at"] "|" listed.Length : ""

; For the page: how many, and the newest 20 with each event's title as it is
; here, "there" when the event still is.
PhoneRefusedJson() {
    listed := PhoneRefused(), items := ""
    for change in listed {
        if (A_Index > 20)
            break
        path := PhoneCalendarsFolder() "\" StrReplace(change["item"], "/", "\"), title := ""
        there := FileExist(path) != ""
        try title := there ? IcsEventTitle(FileRead(path, "m65536 UTF-8")) : ""
        items .= (items = "" ? "" : ",") '{"at":' change["at"] ',"method":' JsonQuote(change["method"]) ',"status":' change["status"]
            . ',"there":' (there ? "true" : "false") ',"title":' JsonQuote(title) '}'
    }
    return '{"count":' listed.Length ',"items":[' items ']}'
}

; Every 30 s while the server runs, and every 5 s while the Calendar page asks
; whether anything changed: tells the page when there's something new. The log is
; read again only when it has grown.
CheckPhoneRefused() {
    static told := ""
    key := PhoneRefusedKey(PhoneRefused())
    if (key == told)
        return
    told := key
    SendPhoneSync()
}

; Before the log is begun again, and when they're dismissed (`dismissed`, the
; newest one's time). Says whether it was saved.
KeepPhoneRefused(dismissed := 0) {
    kept := PhoneRefusedKept()
    dismissed := Max(dismissed, kept["dismissed"])
    changes := MergePhoneRefused(kept["changes"], PhoneLogNow()["refused"], dismissed)
    if !changes.Count && !dismissed
        return true
    try {
        file := FileOpen(PhonePaths()["refused"], "w", "UTF-8-RAW")
        file.Write(PhoneRefusedText(changes, dismissed))
        file.Close()
        return true
    } catch as err
        PhoneNote("iPhone sync: what the server refused couldn't be kept: " err.Message)
    return false
}

StartPhoneServer(pairing) {
    global ASCS_PhoneJob, ASCS_PhoneProcess, ASCS_PhonePid, ASCS_PhoneRetryAt
    paths := PhonePaths()
    for need in ["pythonw", "users", "cert", "key"] {
        if !FileExist(paths[need]) {
            ASCS_PhoneRetryAt := A_TickCount + 300000
            SetPhoneState("failed", "The iPhone's server is missing " paths[need] ". Pair the iPhone again.")
            PhoneNote("iPhone sync: " paths[need] " is missing, so the server can't start.")
            return false
        }
    }
    try {
        file := FileOpen(paths["config"], "w", "UTF-8-RAW")
        file.Write(PhoneServerConfig(pairing["Address"], paths["dir"], paths["collections"]))
        file.Close()
    } catch as err {
        ASCS_PhoneRetryAt := A_TickCount + 300000
        SetPhoneState("failed", "The iPhone's server couldn't be set up: " err.Message)
        return false
    }
    job := NewKillOnCloseJob()
    KeepPhoneFetched()
    KeepPhoneRefused()
    logFile := OpenInheritableLog(paths["log"])
    started := job && logFile ? StartRestricted(paths["pythonw"], '"' paths["pythonw"] '" -I -m radicale --config "' paths["config"] '"', paths["dir"], 0, logFile, job, &errorCode := 0) : 0
    if logFile
        DllCall("CloseHandle", "Ptr", logFile)
    if !started {
        if job
            DllCall("CloseHandle", "Ptr", job)
        ASCS_PhoneRetryAt := A_TickCount + 300000
        SetPhoneState("failed", "The iPhone's server couldn't start.")
        PhoneNote("iPhone sync: the server couldn't start" (IsSet(errorCode) ? " (error " errorCode ")" : "") ".")
        return false
    }
    ASCS_PhoneJob := job, ASCS_PhoneProcess := started["process"], ASCS_PhonePid := started["pid"]
    SetPhoneState("starting", "")
    WriteLog("iPhone sync: starting the server on " pairing["Address"] ":" PhoneSyncPort() " (pid " started["pid"] ").")
    SetTimer(CheckPhoneStarted, -1500)
    return true
}

; Whether the server got as far as listening, within 9 s of starting.
CheckPhoneStarted() {
    static tries := 0
    if !PhoneServerRunning() {
        tries := 0
        return
    }
    if (PhoneLogStatus(PhoneLogText())["listening"] != "") {
        tries := 0
        SetPhoneState("running", "")
        PhoneNote("iPhone sync: the server is listening.")
        SendPhoneSync()
        return
    }
    if (++tries < 8) {
        SetTimer(CheckPhoneStarted, -1000)
        return
    }
    tries := 0
    StopPhoneServer()
    SetPhoneState("failed", "The iPhone's server didn't start listening.")
    WriteLog("iPhone sync: the server didn't start listening within 9 s, so it was stopped.")
    SendPhoneSync()
}

; Ending the job ends the server and anything it started.
StopPhoneServer() {
    global ASCS_PhoneJob, ASCS_PhoneProcess, ASCS_PhonePid
    if ASCS_PhoneJob {
        DllCall("TerminateJobObject", "Ptr", ASCS_PhoneJob, "UInt", 0)
        DllCall("CloseHandle", "Ptr", ASCS_PhoneJob)
    }
    if ASCS_PhoneProcess
        DllCall("CloseHandle", "Ptr", ASCS_PhoneProcess)
    ASCS_PhoneJob := 0, ASCS_PhoneProcess := 0, ASCS_PhonePid := 0
}

; ---- starting a program that inherits only what it's given

; A job whose processes all end when its last handle closes: when Maestro
; closes it, or when Maestro ends and Windows closes it. Not inheritable, so a
; program in it can't hold it open. 0 when Windows refuses.
NewKillOnCloseJob() {
    job := DllCall("CreateJobObjectW", "Ptr", 0, "Ptr", 0, "Ptr")
    if !job
        return 0
    limits := Buffer(144, 0)                      ; JOBOBJECT_EXTENDED_LIMIT_INFORMATION
    NumPut("UInt", 0x2000, limits, 16)            ; LimitFlags: JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE
    if !DllCall("SetInformationJobObject", "Ptr", job, "Int", 9, "Ptr", limits, "UInt", limits.Size) {
        DllCall("CloseHandle", "Ptr", job)
        return 0
    }
    return job
}

; A new, empty log file, opened for writing by a program that inherits it;
; Maestro can read it meanwhile. 0 when it can't be made.
OpenInheritableLog(path) {
    security := Buffer(24, 0)                     ; SECURITY_ATTRIBUTES, inheritable
    NumPut("UInt", security.Size, security, 0)
    NumPut("Int", 1, security, 16)
    handle := DllCall("kernel32\CreateFileW", "Str", path, "UInt", 0x40000000, "UInt", 7, "Ptr", security,
        "UInt", 2, "UInt", 0x80, "Ptr", 0, "Ptr")   ; GENERIC_WRITE, share all, CREATE_ALWAYS, normal
    return handle = -1 ? 0 : handle
}

; Starts a program with no window, inheriting only the handles given: standard
; input and standard output, which takes errors too (0 for none). In `job`, the
; program and everything it starts are in that job from their first
; instruction: it starts suspended, is put in the job, and only then runs.
; (Starting it in the job outright, with a job list, is refused for a program
; from the Microsoft Store, as PowerShell 7 can be: error 5.) `app` "" finds the
; program from the command line. Returns a Map of "process" (a handle, the
; caller's to close) and "pid", or 0 with Windows' error in `errorCode`.
StartRestricted(app, commandLine, folder, stdin := 0, stdout := 0, job := 0, &errorCode := 0) {
    errorCode := 0
    handles := []
    for handle in [stdin, stdout]
        if (handle && !(handles.Length && handles[1] = handle))
            handles.Push(handle)
    attributes := 0
    if handles.Length {
        size := 0
        DllCall("InitializeProcThreadAttributeList", "Ptr", 0, "UInt", 1, "UInt", 0, "UPtr*", &size)
        attributes := Buffer(size, 0)
        if !DllCall("InitializeProcThreadAttributeList", "Ptr", attributes, "UInt", 1, "UInt", 0, "UPtr*", &size) {
            errorCode := A_LastError
            return 0
        }
    }
    handleList := Buffer(8 * Max(handles.Length, 1), 0)
    for handle in handles
        NumPut("Ptr", handle, handleList, (A_Index - 1) * 8)
    ready := true
    if handles.Length                             ; PROC_THREAD_ATTRIBUTE_HANDLE_LIST
        ready := DllCall("UpdateProcThreadAttribute", "Ptr", attributes, "UInt", 0, "UPtr", 0x20002,
            "Ptr", handleList, "UPtr", 8 * handles.Length, "Ptr", 0, "Ptr", 0)
    info := Buffer(112, 0)                        ; STARTUPINFOEXW
    NumPut("UInt", info.Size, info, 0)
    if handles.Length {
        NumPut("UInt", 0x100, info, 60)           ; STARTF_USESTDHANDLES
        NumPut("Ptr", stdin, info, 80)
        NumPut("Ptr", stdout, info, 88)
        NumPut("Ptr", stdout, info, 96)
    }
    NumPut("Ptr", attributes ? attributes.Ptr : 0, info, 104)
    command := Buffer(StrPut(commandLine, "UTF-16") * 2, 0)   ; CreateProcessW may write to it
    StrPut(commandLine, command, "UTF-16")
    process := Buffer(24, 0)                      ; PROCESS_INFORMATION
    started := ready && DllCall("kernel32\CreateProcessW", "Ptr", app = "" ? 0 : StrPtr(app), "Ptr", command,
        "Ptr", 0, "Ptr", 0, "Int", handles.Length ? 1 : 0, "UInt", 0x08080004,   ; CREATE_SUSPENDED, CREATE_NO_WINDOW, EXTENDED_STARTUPINFO_PRESENT
        "Ptr", 0, "Str", folder, "Ptr", info, "Ptr", process)
    if !started
        errorCode := A_LastError
    if attributes
        DllCall("DeleteProcThreadAttributeList", "Ptr", attributes)
    handle := started ? NumGet(process, 0, "Ptr") : 0
    if !handle                                    ; also when maestro isolate stood in for the start
        return 0
    thread := NumGet(process, 8, "Ptr")
    held := !job || DllCall("AssignProcessToJobObject", "Ptr", job, "Ptr", handle)
    if held
        DllCall("ResumeThread", "Ptr", thread)
    else {                                        ; never run outside the job
        errorCode := A_LastError
        DllCall("TerminateProcess", "Ptr", handle, "UInt", 1)
    }
    DllCall("CloseHandle", "Ptr", thread)
    if !held {
        DllCall("CloseHandle", "Ptr", handle)
        return 0
    }
    return Map("process", handle, "pid", NumGet(process, 16, "UInt"))
}

; ---- the network

; The networks Windows says are connected, each a Map of its "id", "name",
; "category" (0 public, 1 private, 2 domain) and the hardware address `gateway`
; has on it ("mac", "" where it has none), from Windows' Network List Manager
; and each network's adapters' neighbor tables. Read only: no packet is sent.
PhoneConnectedNetworks(gateway) {
    networks := []
    try {
        manager := ComObject("{DCB00C01-570F-4A9B-8D69-199FDBA5723B}")
        for network in manager.GetNetworks(1) {             ; NLM_ENUM_NETWORK_CONNECTED
            id := Buffer(16, 0)
            ComCall(11, ComObjValue(network), "Ptr", id)    ; INetwork::GetNetworkId
            mac := ""
            for connection in network.GetNetworkConnections() {
                adapter := Buffer(16, 0)
                ComCall(12, ComObjValue(connection), "Ptr", adapter)   ; INetworkConnection::GetAdapterId
                if ((mac := NeighborMac(adapter, gateway)) != "")
                    break
            }
            networks.Push(Map("id", GuidText(id), "name", network.GetName(), "category", network.GetCategory(), "mac", mac))
        }
    } catch as err {
        PhoneNote("iPhone sync: Windows' list of networks couldn't be read (" err.Message ").")
        return []
    }
    return networks
}

GuidText(guid) {
    text := Buffer(78, 0)
    DllCall("ole32\StringFromGUID2", "Ptr", guid, "Ptr", text, "Int", 39)
    return StrGet(text, "UTF-16")
}

; The hardware address the neighbor table gives `gateway` on an adapter (its
; GUID, as a Buffer), or "".
NeighborMac(adapter, gateway) {
    luid := Buffer(8, 0)
    if DllCall("iphlpapi\ConvertInterfaceGuidToLuid", "Ptr", adapter, "Ptr", luid, "UInt")
        return ""
    row := Buffer(88, 0)                          ; MIB_IPNET_ROW2
    NumPut("UShort", 2, row, 0)                   ; AF_INET
    for part in StrSplit(gateway, ".")
        NumPut("UChar", Integer(part), row, 3 + A_Index)
    NumPut("Int64", NumGet(luid, 0, "Int64"), row, 32)
    if DllCall("iphlpapi\GetIpNetEntry2", "Ptr", row, "UInt") || NumGet(row, 72, "UInt") != 6
        return ""
    mac := ""
    loop 6
        mac .= (A_Index > 1 ? "-" : "") Format("{:02X}", NumGet(row, 39 + A_Index, "UChar"))
    return mac = "00-00-00-00-00-00" ? "" : mac
}

; This PC's addresses that an iPhone could be paired with (RoutedHomeAddresses in
; Core), from Windows' list of adapters. Read only: no packet is sent.
PhoneHomeAddresses() {
    adapters := [], size := 16384
    loop 3 {
        list := Buffer(size, 0)                    ; AF_INET; no anycast, multicast or DNS servers, but the routers
        code := DllCall("iphlpapi\GetAdaptersAddresses", "UInt", 2, "UInt", 0x8E, "Ptr", 0, "Ptr", list, "UInt*", &size, "UInt")
        if (code != 111)                          ; ERROR_BUFFER_OVERFLOW: `size` is now what it needs
            break
    }
    if code {
        PhoneNote("iPhone sync: Windows' list of network adapters couldn't be read (error " code ").")
        return []
    }
    adapter := list.Ptr                           ; IP_ADAPTER_ADDRESSES
    while adapter {
        adapters.Push(Map("up", NumGet(adapter, 104, "UInt") = 1, "addresses", SocketAddresses(NumGet(adapter, 24, "Ptr")),
            "routers", SocketAddresses(NumGet(adapter, 208, "Ptr"))))
        adapter := NumGet(adapter, 8, "Ptr")
    }
    return RoutedHomeAddresses(adapters)
}

; The IPv4 addresses in one of an adapter's lists (its own, or its routers').
SocketAddresses(item) {
    addresses := []
    while item {
        socket := NumGet(item, 16, "Ptr")
        if (NumGet(socket, 0, "UShort") = 2)      ; AF_INET
            addresses.Push(NumGet(socket, 4, "UChar") "." NumGet(socket, 5, "UChar") "." NumGet(socket, 6, "UChar") "." NumGet(socket, 7, "UChar"))
        item := NumGet(item, 8, "Ptr")
    }
    return addresses
}

; ---- pairing

; PowerShell 7's pwsh.exe, or "" when it isn't installed: in Program Files, else
; the Microsoft Store's package of it, in the folder Windows names for it. Only
; Windows and administrators can write to either. Never the pwsh.exe in the
; user's own WindowsApps folder: anything running as the user could replace it.
FindPowerShell() {
    path := A_ProgramFiles "\PowerShell\7\pwsh.exe"
    if FileExist(path)
        return path
    for folder in PackageFolders("Microsoft.PowerShell_8wekyb3d8bbwe") {
        path := folder "\pwsh.exe"
        if (InStr(path, A_ProgramFiles "\WindowsApps\") = 1 && FileExist(path))
            return path
    }
    return ""
}

; The folders of the packages of one family that are installed for this user.
PackageFolders(family) {
    folders := [], count := 0, size := 0
    if (DllCall("kernel32\GetPackagesByPackageFamily", "Str", family, "UInt*", &count, "Ptr", 0, "UInt*", &size, "Ptr", 0, "Int") != 122 || !count)
        return folders                            ; ERROR_INSUFFICIENT_BUFFER, and how much, when there are any
    names := Buffer(count * 8, 0), text := Buffer(size * 2, 0)
    if DllCall("kernel32\GetPackagesByPackageFamily", "Str", family, "UInt*", &count, "Ptr", names, "UInt*", &size, "Ptr", text, "Int")
        return folders
    loop count {
        name := StrGet(NumGet(names, (A_Index - 1) * 8, "Ptr"), "UTF-16"), length := 0
        if (DllCall("kernel32\GetPackagePathByFullName", "Str", name, "UInt*", &length, "Ptr", 0, "Int") != 122)
            continue
        folder := Buffer(length * 2, 0)
        if !DllCall("kernel32\GetPackagePathByFullName", "Str", name, "UInt*", &length, "Ptr", folder, "Int")
            folders.Push(StrGet(folder, "UTF-16"))
    }
    return folders
}

; Pairs an iPhone at `phone` with the server on this PC's `address`, after
; forgetting any pairing: lib\phone_pairing.ps1 makes the certificates, the
; password's hash and the locked folder, given the password on standard input
; (never on a command line, never written down), and this records the network
; they were made on. The pairing starts off: it's turned on once the firewall
; lets the iPhone in. `done` gets a Map of "ok" and "message", and on success
; "password", for the caller to show once, and "fingerprint". Each failure is
; logged.
PairPhone(phone, address, done) {
    global ASCS_PhonePairingRun
    fail(message) {
        WriteLog("iPhone sync: pairing failed: " message)
        done(Map("ok", false, "message", message))
    }
    if ASCS_PhonePairingRun
        return fail("A pairing is already being made.")
    try {
        phone := ValidatePrivateAddress(phone)
        address := ValidatePrivateAddress(address)
    } catch as err
        return fail(err.Message)
    if (phone = address)
        return fail("The iPhone and the PC can't have the same address.")
    present := false
    for ip in SysGetIPAddresses()
        if (ip = address)
            present := true
    if !present
        return fail("This PC doesn't have the address " address ".")
    credentials := CalendarCredentials()
    paths := PhonePaths()
    if !credentials || !FileExist(paths["python"]) || !FileExist(paths["pythonw"])
        return fail("The calendar server isn't installed. Run tools\Install-Radicale.ps1, then reload Maestro.")
    pwsh := FindPowerShell()
    if (pwsh = "")
        return fail("PowerShell 7 isn't installed, and pairing needs it. Install it from the Microsoft Store, then try again.")
    try {
        ForgetPhone(true)
        DirCreate(paths["dir"])
        password := PhonePassword(RandomBytes(20))
    } catch as err
        return fail("The pairing couldn't be begun: " err.Message)
    security := Buffer(24, 0)
    NumPut("UInt", security.Size, security, 0)
    NumPut("Int", 1, security, 16)
    if !DllCall("CreatePipe", "Ptr*", &pipeIn := 0, "Ptr*", &pipeOut := 0, "Ptr", security, "UInt", 0)
        return fail("The pairing couldn't be begun (no pipe).")
    job := NewKillOnCloseJob()
    logFile := OpenInheritableLog(paths["pairingLog"])
    command := '"' pwsh '" -NoLogo -NoProfile -NonInteractive -File "' A_ScriptDir '\lib\phone_pairing.ps1" -Folder "'
        . paths["dir"] '" -Address ' address ' -User ' credentials["user"] ' -Python "' paths["python"] '"'
    started := job && logFile ? StartRestricted(pwsh, command, paths["dir"], pipeIn, logFile, job, &errorCode := 0) : 0
    DllCall("CloseHandle", "Ptr", pipeIn)
    if logFile
        DllCall("CloseHandle", "Ptr", logFile)
    if started {
        bytes := Buffer(StrPut(password "`n", "UTF-8") - 1)
        StrPut(password "`n", bytes, "UTF-8")
        DllCall("WriteFile", "Ptr", pipeOut, "Ptr", bytes, "UInt", bytes.Size, "UInt*", &written := 0, "Ptr", 0)
    }
    DllCall("CloseHandle", "Ptr", pipeOut)
    if !started {
        if job
            DllCall("CloseHandle", "Ptr", job)
        return fail("The pairing couldn't be begun (PowerShell didn't start" (IsSet(errorCode) ? ", error " errorCode : "") ").")
    }
    ASCS_PhonePairingRun := Map("process", started["process"], "job", job, "until", A_TickCount + 60000,
        "done", done, "password", password, "phone", phone, "address", address)
    SetTimer(CheckPhonePairing, 250)
}

; Every 250 ms while pairing: when the script is done, records the pairing,
; checked as it will be read; on any failure, or past 60 s, forgets it all.
CheckPhonePairing() {
    global ASCS_PhonePairingRun
    making := ASCS_PhonePairingRun
    if !making {
        SetTimer(CheckPhonePairing, 0)
        return
    }
    waited := DllCall("WaitForSingleObject", "Ptr", making["process"], "UInt", 0, "UInt")
    if (waited = 258 && A_TickCount < making["until"])
        return
    SetTimer(CheckPhonePairing, 0)
    code := 1
    if (waited = 0)
        DllCall("GetExitCodeProcess", "Ptr", making["process"], "UInt*", &code)
    DllCall("CloseHandle", "Ptr", making["job"])         ; ends the script if it's still running
    DllCall("CloseHandle", "Ptr", making["process"])
    ASCS_PhonePairingRun := 0
    paths := PhonePaths()
    failed(message) {
        try ForgetPhone()
        catch as err
            WriteLog("iPhone sync: what the failed pairing made couldn't all be deleted: " err.Message)
        WriteLog("iPhone sync: pairing failed: " message)
        making["done"](Map("ok", false, "message", message))
    }
    if (waited != 0)
        return failed("Pairing took over a minute, so it was stopped.")
    if (code != 0) {
        reason := ""
        try reason := Trim(FileRead(paths["pairingLog"], "UTF-8"), " `t`r`n")
        return failed(reason != "" ? SubStr(reason, 1, 300) : "The pairing script failed (exit code " code ").")
    }
    result := Map()
    for key in ["Fingerprint", "Expires", "Gateway", "GatewayMac"]
        result[key] := IniRead(paths["result"], "Result", key, "")
    if (result["Gateway"] = "" || result["GatewayMac"] = "")
        return failed("The router for " making["address"] " wasn't found.")
    network := 0
    for candidate in PhoneConnectedNetworks(result["Gateway"])
        if (candidate["mac"] = result["GatewayMac"])
            network := candidate
    if !network
        return failed("Windows doesn't list a connected network with the router at " result["Gateway"] ".")
    ini := IniTextNew()
    for key, value in Map("Phone", making["phone"], "Address", making["address"], "Network", network["id"],
        "NetworkName", network["name"], "Gateway", result["Gateway"], "GatewayMac", result["GatewayMac"],
        "Fingerprint", result["Fingerprint"], "Expires", result["Expires"], "Enabled", 0)
        IniTextSet(ini, "Phone", key, value)
    try {
        file := FileOpen(paths["pairing"], "w", "UTF-16")
        file.Write(IniText(ini))
        file.Close()
    } catch as err
        return failed("The pairing couldn't be saved: " err.Message)
    if !ReadPhonePairing()
        return failed("The pairing that was saved can't be read back.")
    try FileDelete(paths["result"])
    WriteLog("iPhone sync: paired the iPhone at " making["phone"] " with " making["address"] " on " network["name"] ".")
    making["done"](Map("ok", true, "message", "", "password", making["password"], "fingerprint", result["Fingerprint"]))
}

; Turns a pairing on or off; on, the server starts once the network matches.
SetPhoneSyncEnabled(on) {
    path := PhonePaths()["pairing"]
    if !ReadPhonePairing()
        return false
    IniWrite(on ? 1 : 0, path, "Phone", "Enabled")
    StartPhoneSync()
    return true
}

; Stops the server and deletes everything pairing made, password hash, key and
; certificates included, and closes the window showing a password that opens
; nothing now. The folder itself stays, locked to this account. Pairing again
; keeps when the iPhone last collected each calendar and what was refused
; (`again`): its account stays, with what it holds.
ForgetPhone(again := false) {
    global ASCS_PhonePairing
    StopPhoneSync()
    ClosePhonePassword()
    if again {
        KeepPhoneFetched()
        KeepPhoneRefused()
    }
    ASCS_PhonePairing := 0
    paths := PhonePaths()
    if !again
        for key in ["fetched", "refused"]
            if FileExist(paths[key])
                FileDelete(paths[key])
    for key in ["pairing", "users", "cert", "key", "ca", "config", "result", "log", "pairingLog"]
        if FileExist(paths[key])
            FileDelete(paths[key])
}

; Bytes from Windows' own random number generator; throws when it fails.
RandomBytes(count) {
    bytes := Buffer(count, 0)
    if DllCall("bcrypt\BCryptGenRandom", "Ptr", 0, "Ptr", bytes, "UInt", count, "UInt", 2, "UInt")   ; BCRYPT_USE_SYSTEM_PREFERRED_RNG
        throw Error("Windows' random number generator failed.")
    return bytes
}

; ---- the firewall

; The program that listens: the venv's pythonw starts its base Python's
; pythonw (pyvenv.cfg's home), and that's the one the rule names. "" when it
; isn't found.
PhoneListenerProgram() {
    home := ""
    try {
        loop read CalendarPaths()["dir"] "\venv\pyvenv.cfg"
            if RegExMatch(A_LoopReadLine, "^\s*home\s*=\s*(.+?)\s*$", &m)
                home := m[1]
        program := CheckFirewallProgram(home "\pythonw.exe")
        if FileExist(program)
            return program
    }
    return ""
}

; What the rule should be for `pairing`, for PhoneFirewallCommand and
; PhoneFirewallState: the program, both addresses, and the profile of the
; paired network's kind as Windows has it now. Throws when that can't be known.
PhoneFirewallExpected(pairing) {
    program := PhoneListenerProgram()
    if (program = "")
        throw Error("The calendar's Python wasn't found. Run tools\Install-Radicale.ps1, then reload Maestro.")
    for network in PhoneConnectedNetworks(pairing["Gateway"]) {
        if (network["id"] != pairing["Network"] || network["mac"] != pairing["GatewayMac"])
            continue
        if !(profile := PhoneFirewallProfile(network["category"]))
            break
        return Map("program", program, "address", pairing["Address"], "phone", pairing["Phone"], "profile", profile)
    }
    throw Error("The firewall is checked while the PC is on " pairing["NetworkName"] ".")
}

; A rule's ApplicationName with its environment variables filled in, as
; Windows Defender Firewall's own settings may write them.
ExpandFirewallPath(path) {
    position := 1
    while (position := RegExMatch(path, "%(\w+)%", &m, position)) {
        value := EnvGet(m[1])
        path := SubStr(path, 1, position - 1) value SubStr(path, position + m.Len)
        position += StrLen(value)
    }
    return path
}

; The rules that let every program on this PC take connections on the iPhone's
; port, on one kind of network, as PhoneFirewallState reads others. Read from the
; registry, where Windows keeps its rules: its COM interface doesn't say that a
; rule naming no program is for one app's package, as Microsoft's own are.
; Throws when they can't be read.
OpenFirewallRules(profile) {
    rules := [], read := 0
    loop reg "HKLM\SYSTEM\CurrentControlSet\Services\SharedAccess\Parameters\FirewallPolicy\FirewallRules", "V" {
        read++
        if ((name := FirewallOpenRule(RegRead(), PhoneSyncPort(), profile)) != "")
            rules.Push(Map("direction", 1, "action", 1, "enabled", true, "profiles", profile, "name", name))
    }
    if !read
        throw Error("none were found in the registry")
    return rules
}

; What Windows Firewall says about the iPhone's rule, read through its own COM
; interface and the registry (reading needs no elevation; about 40 ms):
; PhoneFirewallState's Map, with "rule" saying whether the rule itself is "right", "differs" or is
; "missing". With no pairing, only whether a rule of its name is still there.
; "unknown" when the rules can't be read or the PC is away from home.
ReadPhoneFirewall(pairing) {
    unknown := detail => Map("state", "unknown", "rule", "", "detail", detail)
    try policy := ComObject("HNetCfg.FwPolicy2")
    catch as err
        return unknown("Windows Firewall couldn't be read (" err.Message ").")
    if !pairing {
        found := false
        try found := IsObject(policy.Rules.Item(PhoneFirewallRuleName()))
        return Map("state", "", "rule", found ? "leftover" : "missing", "detail", "")
    }
    try expected := PhoneFirewallExpected(pairing)
    catch as err
        return unknown(err.Message)
    own := [], others := []
    try {
        for rule in policy.Rules {
            program := ""
            try program := rule.ApplicationName
            if InStr(program, "%")
                program := ExpandFirewallPath(program)
            if (rule.Name = PhoneFirewallRuleName())
                own.Push(Map("direction", rule.Direction, "action", rule.Action, "enabled", rule.Enabled,
                    "protocol", rule.Protocol, "localPorts", rule.LocalPorts, "remotePorts", rule.RemotePorts,
                    "localAddresses", rule.LocalAddresses, "remoteAddresses", rule.RemoteAddresses,
                    "profiles", rule.Profiles, "interfaceTypes", rule.InterfaceTypes, "edge", rule.EdgeTraversal,
                    "program", program))
            else if (program = expected["program"])
                others.Push(Map("direction", rule.Direction, "action", rule.Action, "enabled", rule.Enabled, "profiles", rule.Profiles))
        }
        bits := expected["profile"]
        others.Push(OpenFirewallRules(bits)*)
        profile := Map("enabled", policy.FirewallEnabled[bits], "allowsIn", policy.DefaultInboundAction[bits] = 1,
            "blocksAll", policy.BlockAllInboundTraffic[bits])
    } catch as err
        return unknown("Windows Firewall's rules couldn't be read (" err.Message ").")
    result := PhoneFirewallState(own, others, profile, expected)
    result["rule"] := "right"
    if !own.Length
        result["rule"] := "missing"
    for rule in own
        if (PhoneFirewallRuleDiff(rule, expected) != "")
            result["rule"] := "differs"
    return result
}

; One sentence for the page and the log about a firewall that isn't ready.
PhoneFirewallSays(firewall) {
    switch firewall["state"] {
        case "missing":
            return "Windows Firewall doesn't let the iPhone in yet."
        case "differs":
            return "The firewall rule for the iPhone isn't right: " firewall["detail"] "."
        default:
            return firewall["detail"]
    }
}

; Runs netsh elevated: Windows asks first, and shows the whole command under
; "Show more details". Maestro waits for that answer (Windows asks on its own
; desktop, where nothing else can be used meanwhile), then up to 20 s for
; netsh, and reads the rule back to say how it went.
RunPhoneFirewall(command, action) {
    global ASCS_PhoneFirewallRun
    if ASCS_PhoneFirewallRun
        return
    pid := 0
    try Run('*RunAs "' A_WinDir '\System32\netsh.exe" ' command, , "Hide", &pid)
    catch as err {
        WriteLog("iPhone sync: netsh wasn't run (" err.Message ").")
        PhoneSyncAnswer(false, "Windows Firewall wasn't changed: Windows' prompt was declined.")
        SendPhoneSync(true)
        return
    }
    WriteLog("iPhone sync: ran netsh, elevated, to " action " the firewall rule.")
    ASCS_PhoneFirewallRun := Map("pid", pid, "action", action, "started", A_TickCount)
    SendPhoneSync()
    SetTimer(CheckPhoneFirewallRun, 250)
}

CheckPhoneFirewallRun() {
    global ASCS_PhoneFirewallRun, ASCS_PhoneRetryAt
    making := ASCS_PhoneFirewallRun
    if !making {
        SetTimer(CheckPhoneFirewallRun, 0)
        return
    }
    waited := A_TickCount - making["started"]
    if (waited < 20000 && (making["pid"] ? ProcessExist(making["pid"]) : waited < 2000))
        return
    SetTimer(CheckPhoneFirewallRun, 0)
    ASCS_PhoneFirewallRun := 0
    pairing := ReadPhonePairing()
    firewall := ReadPhoneFirewall(pairing)
    if (making["action"] = "delete") {
        ok := firewall["rule"] = "missing"
        PhoneSyncAnswer(ok, ok ? "The firewall rule for iPhone sync is removed." : "The firewall rule is still there.")
    } else {
        ok := firewall["rule"] = "right"
        PhoneSyncAnswer(ok, ok ? "Windows Firewall lets the iPhone in." : "The firewall rule wasn't made as it should be.")
        if (ok && pairing && pairing["Enabled"]) {
            ASCS_PhoneRetryAt := 0
            StartPhoneSync()
        }
    }
    WriteLog("iPhone sync: after netsh, the firewall rule is " firewall["rule"] (firewall["state"] != "" ? " (" firewall["state"] ")" : "") ".")
    SendPhoneSync(true)
}

; ---- Preferences › iPhone Sync

PhoneSyncAnswer(ok, message) {
    SendToFrontend('{"type":"phoneSyncAnswer","ok":' (ok ? "true" : "false") ',"message":' JsonQuote(message) '}')
}

; How sync stands. Briefly (a pairing file, the secrets file and what was
; refused read) when it changes, which keeps the attention list current; `full` when Preferences
; asks, with this PC's addresses, the firewall and the log (about 60 ms in all,
; the log under 16 ms at its 1 MB limit).
SendPhoneSync(full := false) {
    global ASCS_PhoneState, ASCS_PhonePairingRun, ASCS_PhoneFirewallRun
    paths := PhonePaths()
    credentials := CalendarCredentials()
    installed := credentials && FileExist(paths["python"]) && FileExist(paths["pythonw"])
    bool := value => value ? "true" : "false"
    json := '{"type":"phoneSync","full":' bool(full) ',"installed":' bool(installed)
        . ',"pairing":' bool(ASCS_PhonePairingRun) ',"changingFirewall":' bool(ASCS_PhoneFirewallRun)
        . ',"state":' JsonQuote(ASCS_PhoneState["state"]) ',"message":' JsonQuote(ASCS_PhoneState["message"])
        . ',"port":' PhoneSyncPort() ',"user":' JsonQuote(credentials ? credentials["user"] : "")
    pairing := ReadPhonePairing()
    if pairing
        json .= ',"paired":true,"phone":' JsonQuote(pairing["Phone"]) ',"address":' JsonQuote(pairing["Address"])
            . ',"networkName":' JsonQuote(pairing["NetworkName"]) ',"fingerprint":' JsonQuote(pairing["Fingerprint"])
            . ',"daysLeft":' PhoneCertificateDaysLeft(pairing["Expires"], A_NowUTC) ',"enabled":' bool(pairing["Enabled"])
            . ',"refused":' PhoneRefusedJson()
    else
        json .= ',"paired":false'
    if full {
        addresses := ""
        for ip in PhoneHomeAddresses()
            addresses .= (addresses = "" ? "" : ",") JsonQuote(ip)
        firewall := ReadPhoneFirewall(pairing)
        json .= ',"addresses":[' addresses '],"firewall":{"state":' JsonQuote(firewall["state"]) ',"rule":' JsonQuote(firewall["rule"])
            . ',"detail":' JsonQuote(firewall["detail"]) '}'
        if pairing {
            seen := PhoneLogNow()
            waiting := PhoneWaiting()
            json .= ',"waiting":' (waiting < 0 ? "null" : waiting) ',"log":{"seen":' JsonQuote(seen["seen"]) ',"seenFrom":' JsonQuote(seen["seenFrom"])
                . ',"failures":' seen["failures"] ',"lastFailure":' JsonQuote(seen["lastFailure"])
                . ',"failedFrom":' JsonQuote(seen["failedFrom"]) ',"handshakes":' seen["handshakes"] '}'
        }
    }
    SendToFrontend(json '}')
}

GetPhoneSync() => SendPhoneSync(true)

; "phone|address", each checked by PairPhone.
PairPhoneMessage(content) {
    parts := StrSplit(content, "|")
    if (parts.Length != 2) {
        WriteLog("Rejected PairPhone payload.")
        return
    }
    PairPhone(parts[1], parts[2], PhonePaired)
    SendPhoneSync(true)
}

PhonePaired(result) {
    pairing := result["ok"] ? ReadPhonePairing() : 0
    if pairing {
        credentials := CalendarCredentials()
        user := credentials ? credentials["user"] : ""
        ShowPhonePassword(result["password"], "https://" pairing["Address"] ":" PhoneSyncPort() "/" user "/", user, pairing["Fingerprint"])
        PhoneSyncAnswer(true, "Paired. The password is in its own window.")
    } else
        PhoneSyncAnswer(false, result["ok"] ? "The pairing that was saved can't be read back." : result["message"])
    SendPhoneSync(true)
}

; "1" turns sync on, once the firewall is ready; "0" turns it off.
SetPhoneSyncMessage(content) {
    global ASCS_PhoneRetryAt
    on := content = "1"
    pairing := ReadPhonePairing()
    if !pairing {
        PhoneSyncAnswer(false, "Pair the iPhone first.")
        return SendPhoneSync(true)
    }
    if on {
        firewall := ReadPhoneFirewall(pairing)
        if (firewall["state"] != "ready") {
            PhoneSyncAnswer(false, PhoneFirewallSays(firewall))
            return SendPhoneSync(true)
        }
        ASCS_PhoneRetryAt := 0
    }
    SetPhoneSyncEnabled(on)
    WriteLog("iPhone sync turned " (on ? "on." : "off."))
    SendPhoneSync(true)
}

; Dismisses the changes refused, as the page showed them ("time|how many",
; PhoneRefusedKey). With another refused since, none is dismissed, and the
; page is told of it.
DismissPhoneRefused(content) {
    if (ReadPhonePairing() && content == PhoneRefusedKey(PhoneRefused()) && !KeepPhoneRefused(Integer(StrSplit(content, "|")[1])))
        PhoneSyncAnswer(false, "That couldn't be saved, so it's still listed.")
    SendPhoneSync(true)
}

; Adds the rule, or puts right a rule of its name that isn't.
AllowPhoneFirewall() {
    global ASCS_PhoneFirewallRun
    if ASCS_PhoneFirewallRun
        return
    pairing := ReadPhonePairing()
    if !pairing
        return PhoneSyncAnswer(false, "Pair the iPhone first.")
    try expected := PhoneFirewallExpected(pairing)
    catch as err
        return PhoneSyncAnswer(false, err.Message)
    firewall := ReadPhoneFirewall(pairing)
    if (firewall["rule"] = "right" || firewall["rule"] = "") {
        PhoneSyncAnswer(firewall["state"] = "ready", firewall["state"] = "ready" ? "Windows Firewall already lets the iPhone in." : PhoneFirewallSays(firewall))
        return SendPhoneSync(true)
    }
    action := firewall["rule"] = "missing" ? "add" : "set"
    SetTimer(RunPhoneFirewall.Bind(PhoneFirewallCommand(action, expected), action), -1)
}

; Removes a rule left after the iPhone was forgotten.
RemovePhoneFirewall() {
    global ASCS_PhoneFirewallRun
    if ASCS_PhoneFirewallRun
        return
    if ReadPhonePairing()
        return PhoneSyncAnswer(false, "Forget the iPhone before removing its firewall rule.")
    SetTimer(RunPhoneFirewall.Bind(PhoneFirewallCommand("delete"), "delete"), -1)
}

ForgetPhoneMessage() {
    global ASCS_PhonePairingRun
    if ASCS_PhonePairingRun
        return PhoneSyncAnswer(false, "A pairing is being made.")
    try ForgetPhone()
    catch as err {
        WriteLog("iPhone sync: forgetting the iPhone failed: " err.Message)
        PhoneSyncAnswer(false, "Not everything could be deleted: " err.Message)
        return SendPhoneSync(true)
    }
    WriteLog("iPhone sync: forgot the iPhone; its certificates, key and password hash were deleted.")
    PhoneSyncAnswer(true, "Forgotten. Remove the calendar account and the certificate on the iPhone too.")
    SendPhoneSync(true)
}

; The certificate authority's file, selected in File Explorer, to send to the
; iPhone. It holds no key.
ShowPhoneCertificate() {
    path := PhonePaths()["ca"]
    if !ReadPhonePairing() || !FileExist(path)
        return PhoneSyncAnswer(false, "Pair the iPhone first.")
    try Run('explorer.exe /select,"' path '"')
    catch as err {
        WriteLog("iPhone sync: Explorer didn't open the certificate's folder: " err.Message)
        PhoneSyncAnswer(false, "Explorer didn't open.")
    }
}

; ---- the password, once

; The iPhone's password, shown once in a window of Maestro's own rather than
; on the page: its words can't be selected or copied, and Windows leaves the
; window out of screenshots, recordings and screen sharing. With it, what the
; iPhone's calendar account asks for, and the fingerprint its certificate
; should have when it's installed.
ShowPhonePassword(password, server, user, fingerprint) {
    global ASCS_App, ASCS_PhonePasswordWindow
    ClosePhonePassword()
    owner := ""
    try owner := " +Owner" ASCS_App.Hwnd
    win := Gui("+AlwaysOnTop -MinimizeBox" owner, "iPhone Sync")
    win.BackColor := "181B27"
    win.MarginX := 28, win.MarginY := 24
    ; SS_NOPREFIX (0x80) on each line: an & is an &.
    win.SetFont("s11 cF5F6FB", "Segoe UI")
    win.Add("Text", "+0x80 w460", "The password for the iPhone's calendar account. Maestro keeps only its hash, so this is the only time it's shown; pairing again makes a new one.")
    win.SetFont("s24 cFFFFFF", "Consolas")
    win.SetFont("s24 cFFFFFF", "Cascadia Mono")      ; where it's installed
    win.Add("Text", "+0x80 w460 Center y+22", password)
    win.SetFont("s10 cB9BCCB", "Segoe UI")
    win.Add("Text", "+0x80 w460 y+22", "Server`t" server "`nUser`t" user "`n`nThe certificate's SHA-256 fingerprint, to compare before installing it:")
    win.SetFont("s10 cB9BCCB", "Consolas")
    win.SetFont("s10 cB9BCCB", "Cascadia Mono")
    win.Add("Text", "+0x80 w460 y+6", PhoneFingerprintLines(fingerprint))
    win.SetFont("s10", "Segoe UI")
    done := win.Add("Button", "Default w100 x388 y+22", "Done")
    done.OnEvent("Click", ClosePhonePassword)
    win.OnEvent("Close", ClosePhonePassword)
    win.OnEvent("Escape", ClosePhonePassword)
    win.Show("Hide AutoSize")
    ; WDA_EXCLUDEFROMCAPTURE, else WDA_MONITOR (captured as black), before it's ever shown.
    if !DllCall("SetWindowDisplayAffinity", "Ptr", win.Hwnd, "UInt", 0x11, "Int")
        && !DllCall("SetWindowDisplayAffinity", "Ptr", win.Hwnd, "UInt", 0x01, "Int")
        WriteLog("iPhone sync: Windows wouldn't keep the password's window out of screen captures.")
    DllCall("Dwmapi\DwmSetWindowAttribute", "Ptr", win.Hwnd, "UInt", 20, "Int*", 1, "UInt", 4, "Int")   ; a dark title bar
    ASCS_PhonePasswordWindow := win
    win.Show()
}

ClosePhonePassword(*) {
    global ASCS_PhonePasswordWindow
    if ASCS_PhonePasswordWindow
        try ASCS_PhonePasswordWindow.Destroy()
    ASCS_PhonePasswordWindow := 0
}
