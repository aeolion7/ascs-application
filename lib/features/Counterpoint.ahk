; ==========================================
; COUNTERPOINT (2.5.0)
; ==========================================
; Exercises from the Conservatory's Counterpoint tab, one file each in
; data\counterpoint, named by the page's id for it, each checked by
; ValidateExerciseText as it's read and saved; SavedItems.ahk does the rest.
; At most 100 exercises, each file at most 64 KB. An export is MusicXML the
; page made, checked by ValidateMusicXml and written into data\exports under a
; name made from the exercise's title by ExportFileName; the page never names a
; path. Show in folder opens Explorer on the last one written.

global ASCS_LastExport := ""

ExercisesKind() {
    global ASCS_ExercisesDir
    return Map("dir", ASCS_ExercisesDir, "ext", "exercise", "maxBytes", 65536, "a", "An exercise", "shown", "exercises",
        "scope", "counterpoint", "id", ValidateExerciseId, "text", ValidateExerciseText)
}

SendExercises() => SendSavedItems(ExercisesKind())

; The page sends the exercise's id on the first line, then the exercise.
SaveExercise(content) => SaveSavedItem(ExercisesKind(), content)

DeleteExercise(content) => DeleteSavedItem(ExercisesKind(), content)

; The page sends the exercise's title on the first line, then its MusicXML.
; A name already taken gets " (2)" and so on; nothing is written over.
ExportMusicXml(content) {
    global ASCS_ExportsDir, ASCS_LastExport

    try {
        at := InStr(content, "`n")
        if !at
            throw Error("An export is malformed.")
        name := ExportFileName(RTrim(SubStr(content, 1, at - 1), "`r"))
        xml := ValidateMusicXml(SubStr(content, at + 1))
        DirCreate(ASCS_ExportsDir)
        file := name ".musicxml"
        copy := 1
        while FileExist(ASCS_ExportsDir "\" file) {
            copy++
            if (copy > 99)
                throw Error("Too many exports share that name.")
            file := name " (" copy ").musicxml"
        }
        path := ASCS_ExportsDir "\" file
        tempPath := path ".tmp"
        if FileExist(tempPath)
            FileDelete(tempPath)
        FileAppend(xml, tempPath, "UTF-8-RAW")
        FileMove(tempPath, path)
        ASCS_LastExport := path
        SendToFrontend('{"type":"exported","file":' JsonQuote(file) '}')
    } catch as err {
        WriteLog("Export failed: " err.Message)
        SendToFrontend('{"type":"error","scope":"export","message":' JsonQuote(err.Message) '}')
    }
}

; Explorer on the last export, selected, or on the exports folder.
ShowExport() {
    global ASCS_ExportsDir, ASCS_LastExport

    if (ASCS_LastExport != "" && FileExist(ASCS_LastExport))
        Run('explorer.exe /select,"' ASCS_LastExport '"')
    else if DirExist(ASCS_ExportsDir)
        Run('explorer.exe "' ASCS_ExportsDir '"')
}
