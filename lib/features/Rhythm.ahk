; ==========================================
; RHYTHM (2.6.0)
; ==========================================
; Rhythms from the Conservatory's Rhythm tab, one file each in data\rhythms,
; named by the page's id for it, each checked by ValidateRhythmText as it's
; read and saved; SavedItems.ahk does the rest.
; At most 100 rhythms, each file at most 16 KB.
RhythmsKind() {
    global ASCS_RhythmsDir
    return Map("dir", ASCS_RhythmsDir, "ext", "rhythm", "maxBytes", 16384, "a", "A rhythm", "shown", "rhythms",
        "scope", "rhythm", "id", ValidateRhythmId, "text", ValidateRhythmText)
}

SendRhythms() => SendSavedItems(RhythmsKind())

; The page sends the rhythm's id on the first line, then the rhythm.
SaveRhythm(content) => SaveSavedItem(RhythmsKind(), content)

DeleteRhythm(content) => DeleteSavedItem(RhythmsKind(), content)
