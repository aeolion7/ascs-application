; ==========================================
; SAVED ITEMS (2.14.2)
; ==========================================
; What the Conservatory keeps one file each: songs (Charts.ahk), exercises
; (Counterpoint.ahk) and rhythms (Rhythm.ahk), which each wrote this code out
; until 2.14.2. Every item is a file in its kind's folder, named by the page's
; id for it, checked by the kind's validators as it's read and saved, and
; written to a temporary file that's moved into place. At most 100 of a kind.
; A kind is a Map:
;   dir        its folder               ext       its extension, and its name in messages
;   maxBytes   the largest file read    a         its name with "A" or "An", for errors
;   shown      what the limit calls them ("songs")
;   scope      where the page shows an error        id, text   its two validators

SavedItemsMax() => 100

; Every valid item, in one message to the page, with when its file last
; changed (2.16.0: local time, YYYYMMDDHHMMSS, for the Open lists' dates and
; order); one that isn't valid is logged and skipped.
SendSavedItems(collection) {
    json := ""
    count := 0
    if DirExist(collection["dir"]) {
        Loop Files collection["dir"] "\*." collection["ext"] {
            if (count >= SavedItemsMax())
                break
            try {
                id := collection["id"](SubStr(A_LoopFileName, 1, -(StrLen(collection["ext"]) + 1)))
                if (A_LoopFileSize > collection["maxBytes"])
                    throw Error("It's too large.")
                text := collection["text"](FileRead(A_LoopFileFullPath, "UTF-8"))
                json .= (count ? "," : "") '{"id":' JsonQuote(id) ',"text":' JsonQuote(text) ',"modified":"' A_LoopFileTimeModified '"}'
                count++
            } catch as err {
                WriteLog("Skipped " collection["ext"] " " A_LoopFileName ": " err.Message)
            }
        }
    }
    SendToFrontend('{"type":"' collection["ext"] 's","items":[' json ']}')
}

; Every file of the kind, valid or not: what the limit counts.
CountSavedItems(collection) {
    count := 0
    if DirExist(collection["dir"]) {
        Loop Files collection["dir"] "\*." collection["ext"]
            count++
    }
    return count
}

; The page sends the item's id on the first line, then the item.
SaveSavedItem(collection, content) {
    try {
        at := InStr(content, "`n")
        if !at
            throw Error(collection["a"] " is malformed.")
        id := collection["id"](RTrim(SubStr(content, 1, at - 1), "`r"))
        text := collection["text"](SubStr(content, at + 1))
        path := collection["dir"] "\" id "." collection["ext"]
        if (!FileExist(path) && CountSavedItems(collection) >= SavedItemsMax())
            throw Error("Maestro keeps up to " SavedItemsMax() " " collection["shown"] ". Delete one to save another.")
        DirCreate(collection["dir"])
        tempPath := path ".tmp"
        if FileExist(tempPath)
            FileDelete(tempPath)
        FileAppend(text, tempPath, "UTF-8-RAW")
        FileMove(tempPath, path, 1)
        SendToFrontend('{"type":"' collection["ext"] 'Saved","id":' JsonQuote(id) '}')
    } catch as err {
        WriteLog(StrTitle(collection["ext"]) " save failed: " err.Message)
        SendToFrontend('{"type":"error","scope":"' collection["scope"] '","message":' JsonQuote(err.Message) '}')
    }
}

; Deleted for good: it doesn't go to the Recycle Bin.
DeleteSavedItem(collection, content) {
    try {
        id := collection["id"](content)
        path := collection["dir"] "\" id "." collection["ext"]
        if FileExist(path)
            FileDelete(path)
        SendToFrontend('{"type":"' collection["ext"] 'Deleted","id":' JsonQuote(id) '}')
    } catch as err {
        WriteLog(StrTitle(collection["ext"]) " delete failed: " err.Message)
        SendToFrontend('{"type":"error","scope":"' collection["scope"] '","message":' JsonQuote(err.Message) '}')
    }
}
