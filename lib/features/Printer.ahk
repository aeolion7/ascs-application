; ==========================================
; PRINTER (2.15.0)
; ==========================================
; The Podium's Printer module: a Bambu Lab printer's status, read only. The
; page asks (GetPrinter) every 3 s while the module shows. The first ask starts
; lib\printer_status.py on Python (the one the calendar server's venv was made
; from, else the newest in %LOCALAPPDATA%\Python), which reads [Printer] from
; secrets.ini itself, connects to the printer on the home network, checks its
; certificate before the access code goes, and writes what the module shows to
; data\printer-status.json. It never sends the printer a command. Each ask
; rewrites data\printer-status.lease; the helper stops itself once that's 20 s
; old, or once Maestro has exited, so Maestro never ends a process by its
; number (one the helper left could be another program's by then). The page
; gets the file's text and reads only what it shows; it never sees the code.

PrinterStatusFile() => ASCS_DataDir "\printer-status.json"
PrinterLeaseFile() => ASCS_DataDir "\printer-status.lease"

; What's wrong with [Printer] in secrets.ini, or "" (PrinterSettingsProblem in
; Core). Read only when the helper is to start, so a fix there counts at once.
PrinterSetupProblem() {
    global ASCS_SecretsFile
    read := key => Trim(IniRead(ASCS_SecretsFile, "Printer", key, ""))
    if !FileExist(ASCS_SecretsFile) || read("Host") = ""
        return "Add your printer under [Printer] in secrets.ini: Host, Serial, AccessCode and Fingerprint."
    return PrinterSettingsProblem(read("Host"), read("Serial"), read("AccessCode"), read("Fingerprint"))
}

PrinterPython() {
    global ASCS_DataDir
    config := ASCS_DataDir "\radicale\venv\pyvenv.cfg"
    if FileExist(config) {
        home := PythonHomeFromVenvConfig(FileRead(config, "UTF-8"))
        if (home != "" && FileExist(home "\pythonw.exe"))
            return home "\pythonw.exe"
    }
    newest := "", newestVersion := ""
    Loop Files EnvGet("LOCALAPPDATA") "\Python\pythoncore-3.*-64", "D" {
        if !RegExMatch(A_LoopFileName, "^pythoncore-(3\.\d+)-64$", &version) || !FileExist(A_LoopFileFullPath "\pythonw.exe")
            continue
        if (newest = "" || VerCompare(version[1], newestVersion) > 0)
            newest := A_LoopFileFullPath "\pythonw.exe", newestVersion := version[1]
    }
    return newest
}

; In a maestro drive copy this is renamed, and the drive hook's plays a recording.
PrinterHelperCommand(python) {
    global ASCS_SecretsFile
    return '"' python '" -I "' A_ScriptDir '\lib\printer_status.py" --secrets "' ASCS_SecretsFile
        . '" --out "' PrinterStatusFile() '" --parent ' ProcessExist() ' --lease "' PrinterLeaseFile() '"'
}

HandleGetPrinter() {
    global ASCS_SecretsFile, ASCS_PrinterPid, ASCS_PrinterPython, ASCS_PrinterStarted, ASCS_PrinterSecretsTime
    if PrinterHelperRunning() {
        PrinterKeepLease()
        SendPrinterStatus(PrinterStatusText())
        return
    }
    ASCS_PrinterPid := 0
    if ((problem := PrinterSetupProblem()) != "") {
        SendPrinterState("notSetUp", problem)
        return
    }
    ; A refusal (the access code, the certificate) waits for secrets.ini to
    ; change; anything else is tried again, at most every 30 s.
    status := PrinterStatusText()
    secretsTime := ""
    try secretsTime := FileGetTime(ASCS_SecretsFile, "M")
    if (RegExMatch(status, '"state":"(refused|certificate|notSetUp)"') && secretsTime = ASCS_PrinterSecretsTime)
        || (ASCS_PrinterStarted && A_TickCount - ASCS_PrinterStarted < 30000) {
        SendPrinterStatus(status)
        return
    }
    if ((python := PrinterPython()) = "") {
        SendPrinterState("noPython", "Printer status needs Python, which the calendar server's installer sets up (tools\Install-Radicale.ps1).")
        return
    }
    try {
        PrinterKeepLease()
        try FileDelete(PrinterStatusFile())   ; what the last one left isn't today's
        Run(PrinterHelperCommand(python), A_ScriptDir, "Hide", &pid)
        ASCS_PrinterPid := pid, ASCS_PrinterPython := python
        ASCS_PrinterStarted := A_TickCount, ASCS_PrinterSecretsTime := secretsTime
        WriteLog("Printer: started the status helper (pid " pid ").")
        SendPrinterState("starting", "")
    } catch as err {
        SendPrinterState("failed", "The printer status helper couldn't start: " err.Message)
    }
}

; The helper this Maestro started, still running as that Python.
PrinterHelperRunning() {
    global ASCS_PrinterPid, ASCS_PrinterPython
    try return ASCS_PrinterPid && ProcessExist(ASCS_PrinterPid) && ProcessGetPath(ASCS_PrinterPid) = ASCS_PrinterPython
    return false
}

; Unwritten (the file held open a moment), the helper keeps its lease until the next ask.
PrinterKeepLease() {
    try {
        file := FileOpen(PrinterLeaseFile(), "w")
        file.Write(A_TickCount)
        file.Close()
    }
}

PrinterStatusText() {
    file := PrinterStatusFile()
    try {
        if (FileExist(file) && FileGetSize(file) <= 65536)
            return FileRead(file, "UTF-8")
    }
    return ""
}

SendPrinterStatus(status) {
    if (status = "") {
        SendPrinterState("starting", "")
        return
    }
    if RegExMatch(status, '"state":"(\w{1,20})","message":"((?:[^"\\]|\\.){0,400})"', &found)
        LogPrinterState(found[1], StrReplace(StrReplace(found[2], '\"', '"'), "\\", "\"))
    SendToFrontend('{"type":"printer","state":"helper","message":"","status":' JsonQuote(status) '}')
}

SendPrinterState(state, message) {
    LogPrinterState(state, message)
    SendToFrontend('{"type":"printer","state":' JsonQuote(state) ',"message":' JsonQuote(message) ',"status":""}')
}

; Each change of the printer's state, once, in Maestro's log (2.15.0): connected,
; not answering, refused, a changed certificate, or the helper stopped by a fault,
; with what it said. Messages never hold the access code.
LogPrinterState(state, message) {
    global ASCS_PrinterLogged
    if (state = ASCS_PrinterLogged || state = "starting" || state = "connecting")
        return
    ASCS_PrinterLogged := state
    WriteLog("Printer: " state (message != "" ? ": " message : "."))
}

; ---- The maintenance log (2.15.0): the tasks you keep the printer in, every
; how many days each comes due, and the days you did them. Kept in
; data\printer-care.txt (ParsePrinterCare in Core says its form); the page asks
; for it once its module shows, and sends the whole log back with each change.

PrinterCareFile() => ASCS_DataDir "\printer-care.txt"

SendPrinterCare() {
    tasks := []
    file := PrinterCareFile()
    try {
        if (FileExist(file) && FileGetSize(file) <= 65536)
            tasks := ParsePrinterCare(FileRead(file, "UTF-8"), true)
    } catch as err {
        WriteLog("Printer maintenance log unreadable: " err.Message)
    }
    SendToFrontend('{"type":"printerCare","tasks":' PrinterCareJson(tasks) '}')
}

SavePrinterCare(content) {
    try {
        tasks := ParsePrinterCare(content)
        file := PrinterCareFile(), temp := file ".tmp"
        if FileExist(temp)
            FileDelete(temp)
        FileAppend(FormatPrinterCare(tasks), temp, "UTF-8-RAW")
        FileMove(temp, file, 1)
    } catch as err {
        WriteLog("Printer maintenance log save failed: " err.Message)
        SendToFrontend('{"type":"error","scope":"printerCare","message":' JsonQuote(err.Message) '}')
    }
    SendPrinterCare()
}
