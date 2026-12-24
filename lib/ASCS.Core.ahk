; ==========================================
; ASCS CORE HELPERS
; ==========================================
; Pure helpers: no globals, no GUI, no hotkeys. Side effects are limited to
; reading the filesystem for validation. Included by ASCS.ahk and by
; tests\core.tests.ahk, so everything here must stay safe to load on its own.

; Letters bound to fixed Super commands; never assignable.
ReservedSuperKeys() {
    return "bsrlmvjyg"          ; 2.9.0: G, the game notes window
}

; Validates one Super-key letter. `used` maps already-claimed letters to the
; label that owns them and receives this key on success. Empty keys are only
; accepted when `optional` is true. Returns the normalized (lowercase) key.
CheckShortcutKey(key, label, used, optional := false) {
    key := StrLower(Trim(key))
    if (key = "") {
        if optional
            return ""
        throw Error(label " needs a single letter (A–Z).")
    }
    if !RegExMatch(key, "^[a-z]$")
        throw Error(label " needs a single letter (A–Z).")
    if InStr(ReservedSuperKeys(), key)
        throw Error(label ": Super+" StrUpper(key)
            " is reserved for a built-in command (B, S, R, L, M, V, J, Y, G).")
    if used.Has(key)
        throw Error(label ": Super+" StrUpper(key)
            " is already assigned to " used[key] ".")
    used[key] := label
    return key
}

; ------------------------------------------
; Workspaces
; ------------------------------------------

IsDefaultWorkspaceName(name) {
    name := Trim(name)
    return (name = "" || StrLower(name) = "default")
}

; Workspace names become file names, so they are restricted to a safe set.
ValidateWorkspaceName(name) {
    name := Trim(name)
    if (name = "")
        throw Error("Enter an arrangement name.")
    if !RegExMatch(name, "^[A-Za-z0-9][A-Za-z0-9 _-]{0,39}\z")
        throw Error("Arrangement names use letters, numbers, spaces, - and _ (up to 40 characters).")
    if RegExMatch(name, "i)^(CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])$")
        throw Error("That name is reserved by Windows.")
    if RegExMatch(name, " $")
        throw Error("Arrangement names cannot end with a space.")
    return name
}

; Matches saved workspace records to open windows.
;   records    Array of Maps with "process", "title", "folder"
;   candidates Map of lowercase process name -> Array of window handles
;   claimed    Map of handles already used (updated in place)
;   titleOf    Function(hwnd) returning the window title (may throw)
;   folderOf   Map of Explorer handle -> folder path
; Pass 1 requires an exact folder (Explorer) or title match; pass 2 accepts
; any unclaimed window of the same process. Returns Map of index -> handle.
MatchWorkspaceRecords(records, candidates, claimed, titleOf, folderOf) {
    matches := Map()
    for pass in [1, 2] {
        for index, record in records {
            if matches.Has(index)
                continue
            key := StrLower(record["process"])
            if !candidates.Has(key)
                continue
            for hwnd in candidates[key] {
                if claimed.Has(hwnd)
                    continue
                if (pass = 1) {
                    if (record["folder"] != "") {
                        if !(folderOf.Has(hwnd) && folderOf[hwnd] = record["folder"])
                            continue
                    } else {
                        try title := titleOf(hwnd)
                        catch
                            continue
                        if (title != record["title"])
                            continue
                    }
                }
                claimed[hwnd] := true
                matches[index] := hwnd
                break
            }
        }
    }
    return matches
}

; ------------------------------------------
; Custom palette commands
; ------------------------------------------

CustomCommandKinds() {
    return Map("app", "Application", "folder", "Folder", "url", "Web link")
}

; Validates one user-defined command. Applications must be existing .exe or
; .lnk files (launched without arguments), folders must exist, and links must
; be http(s) URLs. Returns a normalized Map; the key is checked by the caller.
ValidateCustomCommand(name, kind, target, key := "") {
    name := Trim(name)
    target := Trim(target)
    kind := StrLower(Trim(kind))

    if (name = "" || StrLen(name) > 48)
        throw Error("Command names must be 1–48 characters.")
    if RegExMatch(name, "[\x00-\x1F|]")
        throw Error("Command names cannot contain control characters or |.")
    if !CustomCommandKinds().Has(kind)
        throw Error(name ": choose Application, Folder, or Web link.")
    if (target = "" || StrLen(target) > 2048 || RegExMatch(target, "[\x00-\x1F]"))
        throw Error(name ": enter a target.")

    switch kind {
        case "app":
            if (InStr(target, '"') || !RegExMatch(target, "i)^[A-Z]:\\.+\.(exe|lnk)$"))
                throw Error(name ": applications need a full path to an .exe or .lnk file.")
            attributes := FileExist(target)
            if (attributes = "" || InStr(attributes, "D"))
                throw Error(name ": " target " was not found.")
        case "folder":
            if (InStr(target, '"') || !RegExMatch(target, "i)^(?:[A-Z]:\\|\\\\[^\\]+\\[^\\]+)"))
                throw Error(name ": folders need a full path, such as C:\Projects.")
            if !DirExist(target)
                throw Error(name ": the folder " target " was not found.")
        case "url":
            if !IsWebUrl(target)
                throw Error(name ": links must start with http:// or https://.")
    }

    return Map("name", name, "kind", kind, "target", target, "key", StrLower(Trim(key)))
}

; Parses the frontend payload: one command per line, fields separated by tabs
; (name, kind, target, key). Returns an Array of field arrays.
ParseCustomCommandsPayload(content, maxCommands := 30) {
    rows := []
    if (Trim(content, " `t`r`n") = "")
        return rows
    for line in StrSplit(content, "`n", "`r") {
        if (Trim(line) = "")
            continue
        fields := StrSplit(line, "`t")
        if (fields.Length != 4)
            throw Error("A custom command entry is malformed.")
        rows.Push(fields)
        if (rows.Length > maxCommands)
            throw Error("At most " maxCommands " custom commands are supported.")
    }
    return rows
}

IsWebUrl(url) {
    return (StrLen(url) <= 2048 && RegExMatch(url, "i)^https?://[^\s`"<>]+$"))
}

; A link Ctrl + clicked in a note's Markdown viewer (2.0.0). Only http and https
; open, and not with a user name or password in them, which can disguise where
; a link really goes. Returns the address unchanged.
ValidateNoteLink(url) {
    if RegExMatch(url, "[\x00-\x1F\x7F]") || !IsWebUrl(url)
        throw Error("Only web links (http or https) open from a note.")
    if RegExMatch(url, "i)^https?://[^/?#]*@")
        throw Error("A link with a user name or password in it doesn't open.")
    return url
}

; Maestro's own page: https://ascs.localhost, where its windows map frontend\,
; and nothing else: no other scheme, host or port, nor that address inside
; another. ASCS.ahk trusts navigation and messages only from here.
IsTrustedWebViewUrl(url) {
    return RegExMatch(url, "i)^https://ascs\.localhost(?::443)?(?:[/?#]|$)") > 0
}

; An address a web request may go to (2.20.0): https, a host with no user name
; or password, and no spaces or control characters. Maestro builds every one
; itself; this stops a later mistake reaching the network in plain text.
IsHttpsUrl(url) {
    return RegExMatch(url, "i)^https://[^\x00-\x20\x7F/?#@]+(?:[/?#][^\x00-\x20\x7F]*)?\z") > 0
}

; ------------------------------------------
; Quick actions (1.7.0)
; ------------------------------------------

; A quick action is a palette item id such as "view:notes", "calendar:new", "launch:terminal",
; "metronome:toggle" (2.3.0), "cmd:My tool", "ws:coding", "snippet:n_123", or "note:n_123". ASCS stores
; these strings only; the frontend resolves them to items, and running one
; goes through the same validated messages the palette uses.
ValidateQuickActionId(id) {
    id := Trim(id)
    if !RegExMatch(id, "^(view|calendar|metronome|launch|mode|cmd|ws|snippet|note):[^\x00-\x1F|]{1,80}$")
        throw Error("A quick action is not valid.")
    return id
}

; One id per line; at most `maxActions`, no duplicates. Returns an Array.
ParseQuickActionsPayload(content, maxActions := 6) {
    ids := []
    seen := Map()
    for line in StrSplit(content, "`n", "`r") {
        if (Trim(line) = "")
            continue
        id := ValidateQuickActionId(line)
        if seen.Has(id)
            continue
        seen[id] := true
        ids.Push(id)
        if (ids.Length > maxActions)
            throw Error("At most " maxActions " quick actions are supported.")
    }
    return ids
}

; ------------------------------------------
; Chord library (2.3.0)
; ------------------------------------------

; A saved chord: a name, a label, an instrument, and its notes. The name
; (2.4.0) is a chord symbol: up to 32 characters, a letter A to G first, with
; no spaces, control characters or double quotes (the page checks it's one it
; reads). The label is any words, up to 40 characters, without control
; characters or double quotes. A chord has a name, a label or both. A stringed
; instrument's chord has its tuning, 4 to 7 open strings as MIDI numbers from
; 16 to 96, and for each string a fret from 0 to 24 or "x" (not played), at
; least one played. A keyboard chord has no tuning, and 1 to 10 keys from 21 to
; 108, low to high. Returns a Map of the fields, numbers written plainly.
ValidateChord(name, instrument, tuning, shape, label := "") {
    name := Trim(name)
    label := Trim(label)
    if !IsChordSymbolName(name)
        throw Error("A chord's name must be a chord symbol of up to 32 characters, such as E7♯9.")
    if (StrLen(label) > 40 || RegExMatch(label, '[\x00-\x1F\x7F"]'))
        throw Error("A chord's label must be up to 40 characters.")
    if (name = "" && label = "")
        throw Error("A chord needs a name or a label.")
    if !RegExMatch(instrument, "^(guitar|bass|mandolin|ukulele|keyboard)$")
        throw Error("A chord's instrument isn't one Maestro knows.")
    tuning := Trim(tuning)
    shape := Trim(shape)
    if (instrument = "keyboard") {
        if (tuning != "")
            throw Error("A keyboard chord has no tuning.")
        if !RegExMatch(shape, "^\d{1,3}( \d{1,3}){0,9}$")
            throw Error("A keyboard chord needs 1 to 10 keys.")
        keys := []
        for key in StrSplit(shape, " ") {
            key := Integer(key)
            if (key < 21 || key > 108 || (keys.Length && key <= keys[keys.Length]))
                throw Error("A keyboard chord's keys must rise, from 21 to 108.")
            keys.Push(key)
        }
        return Map("name", name, "label", label, "instrument", instrument, "tuning", "", "shape", JoinArray(keys, " "))
    }
    if !RegExMatch(tuning, "^\d{1,3}( \d{1,3}){3,6}$")
        throw Error("A chord's tuning needs 4 to 7 strings.")
    pitches := []
    for pitch in StrSplit(tuning, " ") {
        pitch := Integer(pitch)
        if (pitch < 16 || pitch > 96)
            throw Error("A chord's tuning is out of range.")
        pitches.Push(pitch)
    }
    if !RegExMatch(shape, "^(x|\d{1,2})( (x|\d{1,2})){3,6}$") || StrSplit(shape, " ").Length != pitches.Length
        throw Error("A chord needs a fret, or x, for each string.")
    frets := []
    played := 0
    for fret in StrSplit(shape, " ") {
        if (fret == "x") {
            frets.Push("x")
            continue
        }
        fret := Integer(fret)
        if (fret > 24)
            throw Error("A chord's frets go up to 24.")
        frets.Push(fret)
        played++
    }
    if !played
        throw Error("A chord needs at least one string played.")
    return Map("name", name, "label", label, "instrument", instrument, "tuning", JoinArray(pitches, " "), "shape", JoinArray(frets, " "))
}

; A chord symbol as a saved chord's name (2.4.0), or no name.
IsChordSymbolName(name) {
    return name = "" || (StrLen(name) <= 32 && RegExMatch(name, '^[A-G][^\s\x00-\x1F\x7F"]*$'))
}

; A chord saved before 2.4.0 could have any name; one that isn't a chord
; symbol becomes its label, and the page names the chord from its notes.
; Returns [name, label].
MigrateChordName(name, label) {
    name := Trim(name)
    label := Trim(label)
    if IsChordSymbolName(name)
        return [name, label]
    return ["", label = "" ? SubStr(name, 1, 40) : label]
}

; ------------------------------------------
; Chord charts (2.4.0)
; ------------------------------------------

; A song's id, as the page makes it: 8 to 24 lowercase letters and digits.
; It names the song's file, so nothing else is accepted.
ValidateChartId(id) {
    if !RegExMatch(id, "^[a-z0-9]{8,24}$")
        throw Error("A song's id is malformed.")
    return id
}

; A chord chart as the page writes it: "Maestro chart 1"; then its title, key,
; scale and time signature, separated by tabs; then one line a section: its
; name, how many times it's played, and its bars, each one to four chords
; (chord symbols, by IsChordSymbolName) separated by spaces, or "%" alone, the
; bar before again. A title of 1 to 60 characters and section names of up to 24,
; with no control characters or double quotes; 1 to 12 sections, each played 1
; to 8 times, of up to 64 bars, and 256 bars in all; a section can't begin with
; "%". Returns the text with plain line breaks.
; Format 2 (2.7.0) is the same, but a chord may have its voicing written after
; it, "Cmaj7=48.55.59.64": 1 to 10 MIDI numbers from 16 to 108, rising, with no
; leading zeros. A chord symbol never has "=". At most 64 KB as UTF-8.
ValidateChartText(text) {
    lines := StrSplit(Trim(StrReplace(text, "`r`n", "`n"), "`n"), "`n")
    if (lines.Length < 3 || (lines[1] !== "Maestro chart 1" && lines[1] !== "Maestro chart 2"))
        throw Error("A chart is malformed.")
    voiced := lines[1] == "Maestro chart 2"
    head := StrSplit(lines[2], "`t")
    if (head.Length != 4)
        throw Error("A chart's heading is malformed.")
    title := head[1]
    if (title = "" || Trim(title) !== title || StrLen(title) > 60 || RegExMatch(title, '[\x00-\x1F\x7F"]'))
        throw Error("A chart's title must be 1 to 60 characters.")
    if !RegExMatch(head[2], "^[A-G][♭♯]?$")
        throw Error("A chart's key isn't one Maestro knows.")
    if !RegExMatch(head[3], "^[a-z][A-Za-z0-9]{0,39}$")
        throw Error("A chart's scale isn't one Maestro knows.")
    if !RegExMatch(head[4], "^\d{1,2}/\d{1,2}(:\d(\+\d){1,3})?$")
        throw Error("A chart's time signature isn't one Maestro knows.")
    if (lines.Length - 2 > 12)
        throw Error("A chart has at most 12 sections.")
    total := 0
    Loop lines.Length - 2 {
        fields := StrSplit(lines[A_Index + 2], "`t")
        if (fields.Length < 3)
            throw Error("A chart's section is malformed.")
        name := fields[1]
        if (StrLen(name) > 24 || Trim(name) !== name || RegExMatch(name, '[\x00-\x1F\x7F"]'))
            throw Error("A section's name must be up to 24 characters.")
        if !RegExMatch(fields[2], "^[1-8]$")
            throw Error("A section is played 1 to 8 times.")
        bars := fields.Length - 2
        if (bars > 64)
            throw Error("A section has at most 64 bars.")
        total += bars
        Loop bars {
            bar := A_Index
            chords := StrSplit(fields[bar + 2], " ")
            if (chords.Length > 4)
                throw Error("A bar has 1 to 4 chords.")
            for chord in chords {
                if (chord == "%") {
                    if (chords.Length > 1 || bar = 1)
                        throw Error("A repeated bar stands alone, after another.")
                } else {
                    at := InStr(chord, "=")
                    if (at && !voiced)
                        throw Error("A chart's chords must be chord symbols.")
                    symbol := at ? SubStr(chord, 1, at - 1) : chord
                    if (symbol = "" || InStr(symbol, "=") || !IsChordSymbolName(symbol))
                        throw Error("A chart's chords must be chord symbols.")
                    if at
                        ValidateChartVoicing(SubStr(chord, at + 1))
                }
            }
        }
    }
    if (total > 256)
        throw Error("A chart has at most 256 bars.")
    result := JoinArray(lines, "`n")
    if (StrPut(result, "UTF-8") - 1 > 65536)
        throw Error("A chart is at most 64 KB.")
    return result
}

; A chord's voicing in a chart (2.7.0): MIDI numbers separated by dots.
ValidateChartVoicing(text) {
    if !RegExMatch(text, "^[1-9]\d{1,2}(\.[1-9]\d{1,2}){0,9}$")
        throw Error("A chord's voicing is malformed.")
    before := 0
    for midi in StrSplit(text, ".") {
        midi := Integer(midi)
        if (midi < 16 || midi > 108 || midi <= before)
            throw Error("A chord's voicing is malformed.")
        before := midi
    }
}

; ------------------------------------------
; Counterpoint (2.5.0)
; ------------------------------------------

; An exercise's id, as the page makes it: 8 to 24 lowercase letters and
; digits. It names the exercise's file, so nothing else is accepted.
ValidateExerciseId(id) {
    if !RegExMatch(id, "^[a-z0-9]{8,24}$")
        throw Error("An exercise's id is malformed.")
    return id
}

; A counterpoint exercise as the page writes it: "Maestro exercise 1"; its
; title (1 to 60 characters, no control characters or double quotes); its
; kind (species 1 to 5 with the cantus below or above, four parts from
; numerals, a figured bass or a soprano, or a cantus firmus to write); its
; key (fifths and mode); for four parts, perhaps (2.17.0) a meter other
; than 4/4 (3/4 or 2/4), then its numerals (2 to 32, each a
; numeral with its quality, figure and target) and (2.16.0) perhaps each
; chord's length (w, h., h or q, one a numeral); then a line a voice (two for
; species, four for four parts, one for a cantus firmus): its
; staff, clef (treble or bass; since 2.7.0 also alto or tenor), whether it's given, a name of up to 24 characters, and up to
; 512 notes, each a step, an alteration, a duration, a dot and a tie. Fields
; are separated by tabs. Returns the text with plain line breaks.
ValidateExerciseText(text) {
    lines := StrSplit(Trim(StrReplace(text, "`r`n", "`n"), "`n"), "`n")
    if (lines.Length < 5 || lines.Length > 15 || lines[1] !== "Maestro exercise 1")
        throw Error("An exercise is malformed.")
    title := lines[2]
    if (title = "" || Trim(title) !== title || StrLen(title) > 60 || RegExMatch(title, '[\x00-\x1F\x7F"]'))
        throw Error("An exercise's title must be 1 to 60 characters.")
    kind := StrSplit(lines[3], "`t")
    if (kind.Length != 4 || kind[1] !== "kind")
        throw Error("An exercise's kind is malformed.")
    if (kind[2] == "species" && RegExMatch(kind[3], "^[1-5]$") && RegExMatch(kind[4], "^(below|above)$")) {
        voices := 2
        first := 5
    } else if (kind[2] == "fourpart" && RegExMatch(kind[3], "^(numerals|figured|soprano)$") && kind[4] == "-") {
        voices := 4
        first := 6
    } else if (kind[2] == "cantus" && kind[3] == "-" && kind[4] == "-") {
        voices := 1
        first := 5
    } else if (kind[2] == "melody" && RegExMatch(kind[3], "^[a-z]{2,16}$") && kind[4] == "-") {
        ; A melody (2.6.0): one line, for an instrument the page names.
        voices := 1
        first := 5
    } else {
        throw Error("An exercise's kind isn't one Maestro knows.")
    }
    if !RegExMatch(lines[4], "^key\t-?[0-7]\t(major|minor|ionian|dorian|phrygian|lydian|mixolydian|aeolian)$")
        throw Error("An exercise's key isn't one Maestro knows.")
    ; A style other than the kind's first (2.11.0): the Renaissance style for
    ; species, Bach's chorales for four parts. The lines after it move down one.
    styleLine := ""
    rhythmLine := ""
    phrasesLine := ""
    modulationLine := ""
    goalsLine := ""
    if (lines.Length >= 5 && SubStr(lines[5], 1, 6) == "style`t") {
        if !((kind[2] == "species" && lines[5] == "style`trenaissance") || (kind[2] == "fourpart" && lines[5] == "style`tbach"))
            throw Error("An exercise's style isn't one Maestro knows.")
        styleLine := lines.RemoveAt(5)
    }
    ; A meter other than 4/4 (2.17.0), for four parts, before the numerals.
    ; The lines after it move down one.
    meterLine := ""
    if (voices = 4 && lines.Length >= 5 && SubStr(lines[5], 1, 6) == "meter`t") {
        if !RegExMatch(lines[5], "^meter\t[23]/4$")
            throw Error("An exercise's meter isn't one Maestro knows.")
        meterLine := lines.RemoveAt(5)
    }
    if (voices = 4) {
        fields := StrSplit(lines[5], "`t")
        if (fields.Length != 2 || fields[1] !== "numerals")
            throw Error("An exercise's numerals are malformed.")
        numerals := StrSplit(fields[2], " ")
        if (numerals.Length < 2 || numerals.Length > 32)
            throw Error("An exercise has 2 to 32 chords.")
        roman := "(VII|VI|V|IV|III|II|I|vii|vi|v|iv|iii|ii|i)"
        for numeral in numerals {
            ; A flat or sharp before a numeral or its target (2.16.0): bVI, V7/bVI;
            ; the augmented sixths, Italian, French and German, and the
            ; common-tone diminished seventh (2.16.0).
            if !RegExMatch(numeral, "^[b#]?" roman "(o|h|\+)?(7|65|43|42|64|6)?(/[b#]?" roman ")?$") && !RegExMatch(numeral, "^((It|Fr|Ger)6|cto7)$")
                throw Error("An exercise's numerals must be Roman numerals.")
        }
        ; The chords' lengths (2.16.0), on the line after the numerals when
        ; they aren't a half note each. The voices' lines move down one.
        if (lines.Length >= 6 && SubStr(lines[6], 1, 7) == "rhythm`t") {
            lengths := StrSplit(SubStr(lines[6], 8), " ")
            if (lengths.Length != numerals.Length)
                throw Error("An exercise's rhythm needs a length a chord.")
            for chordLength in lengths {
                if !RegExMatch(chordLength, "^(w|h\.?|q)$")
                    throw Error("An exercise's rhythm is malformed.")
            }
            rhythmLine := lines.RemoveAt(6)
        }
        ; Its phrases (2.16.0), after those: one phrase or a period's two, each
        ; by its last chord's number and its cadence, the last on the last chord.
        if (lines.Length >= 6 && SubStr(lines[6], 1, 8) == "phrases`t") {
            fields := StrSplit(lines[6], "`t")
            if (fields.Length != 3 || !RegExMatch(fields[2], "^(phrase|parallel|contrasting)$"))
                throw Error("An exercise's phrases are malformed.")
            ends := StrSplit(fields[3], " ")
            if (ends.Length != (fields[2] == "phrase" ? 1 : 2))
                throw Error("An exercise's phrases are malformed.")
            last := 0
            for phraseEnd in ends {
                if !RegExMatch(phraseEnd, "^(\d{1,2}):(PAC|IAC|HC|DC|PC)$", &found) || Integer(found[1]) <= last || Integer(found[1]) > numerals.Length
                    throw Error("An exercise's phrases are malformed.")
                last := Integer(found[1])
            }
            if (last != numerals.Length)
                throw Error("An exercise's last phrase ends on its last chord.")
            phrasesLine := lines.RemoveAt(6)
        }
        ; A modulation (2.16.0), after those: the pivot chord's number, after
        ; the first chord and before the last, and the new key, major or minor;
        ; without a pivot, how the new key is reached: directly, by a common tone
        ; or through an enharmonic pivot.
        if (lines.Length >= 6 && SubStr(lines[6], 1, 11) == "modulation`t") {
            if !RegExMatch(lines[6], "^modulation\t(\d{1,2})\t(-?[0-7])\t(major|minor)(\t(direct|common|enharmonic))?$", &found) || Integer(found[1]) < 2 || Integer(found[1]) > numerals.Length - 1
                throw Error("An exercise's modulation is malformed.")
            if (lines[4] == "key`t" found[2] "`t" found[3])
                throw Error("An exercise modulates to another key.")
            modulationLine := lines.RemoveAt(6)
        }
        ; Its goals (2.16.0), after those: one to three kinds of non-chord
        ; tones, each once, with how many: passing:3 suspension:1.
        if (lines.Length >= 6 && SubStr(lines[6], 1, 6) == "goals`t") {
            goals := StrSplit(SubStr(lines[6], 7), " ")
            if (goals.Length < 1 || goals.Length > 3)
                throw Error("An exercise's goals are malformed.")
            seen := Map()
            for goal in goals {
                if !RegExMatch(goal, "^(passing|accented|neighbor|appoggiatura|escape|neighborgroup|suspension|sus43|sus76|sus98|sus23|retardation|pedal|basspedal|anticipation|twopassing|twosuspension|twoappoggiatura):[1-9]$", &found) || seen.Has(found[1])
                    throw Error("An exercise's goals are malformed.")
                seen[found[1]] := true
            }
            goalsLine := lines.RemoveAt(6)
        }
    }
    if (lines.Length != first - 1 + voices)
        throw Error("An exercise has the wrong number of voices.")
    Loop voices {
        fields := StrSplit(lines[first - 1 + A_Index], "`t")
        if (fields.Length != 6 || fields[1] !== "voice" || !RegExMatch(fields[2], "^[12]$") || !RegExMatch(fields[3], "^(treble|alto|tenor|bass)$") || !RegExMatch(fields[4], "^(given|written)$"))
            throw Error("An exercise's voice is malformed.")
        name := fields[5]
        if (name = "" || StrLen(name) > 24 || Trim(name) !== name || RegExMatch(name, '[\x00-\x1F\x7F"]'))
            throw Error("A voice's name must be 1 to 24 characters.")
        notes := fields[6] = "" ? [] : StrSplit(fields[6], " ")
        if (notes.Length > 512)
            throw Error("A voice has at most 512 notes.")
        for note in notes {
            ; s, t and f: a sixteenth, thirty-second and sixty-fourth (2.6.0).
            if !RegExMatch(note, "^(r|\d{1,2}([+-][12])?)[whqestf]\.?~?$")
                throw Error("An exercise's note is malformed.")
        }
    }
    if (goalsLine != "")
        lines.InsertAt(6, goalsLine)
    if (modulationLine != "")
        lines.InsertAt(6, modulationLine)
    if (phrasesLine != "")
        lines.InsertAt(6, phrasesLine)
    if (rhythmLine != "")
        lines.InsertAt(6, rhythmLine)
    if (meterLine != "")
        lines.InsertAt(5, meterLine)
    if (styleLine != "")
        lines.InsertAt(5, styleLine)
    return JoinArray(lines, "`n")
}

; ------------------------------------------
; Rhythm (2.6.0)
; ------------------------------------------

; A rhythm's id, as the page makes it: 8 to 24 lowercase letters and digits.
; It names the rhythm's file, so nothing else is accepted.
ValidateRhythmId(id) {
    if !RegExMatch(id, "^[a-z0-9]{8,24}$")
        throw Error("A rhythm's id is malformed.")
    return id
}

; The metronome's time signatures, and how many steps a beat each takes.
RhythmMeterBeats(meter) {
    static beats := Map("2/2", 2, "2/4", 2, "3/4", 3, "4/4", 4, "5/4", 5, "6/4", 6, "7/4", 7, "3/8", 3, "6/8", 6, "9/8", 9, "12/8", 12, "5/8", 5, "5/8:2+3", 5, "7/8", 7, "7/8:3+2+2", 7, "7/8:2+3+2", 7)
    return beats.Has(meter) ? beats[meter] : 0
}

; A rhythm as the page writes it: "Maestro rhythm 1"; its title (1 to 60
; characters, no control characters or double quotes); its time signature
; (one of the metronome's); its steps a beat (1 to 4, or 1 or 2 in a meter
; counted in eighths), bars (1 to 4) and swing (50 to 75); then 1 to 8 rows,
; each a sound from the kit, on or off, and its cells (0, 1 or 2), at most
; four bars of steps. Fields are separated by tabs. Returns the text with
; plain line breaks.
ValidateRhythmText(text) {
    static sounds := "kick|snare|rim|clap|hatClosed|hatOpen|tomHigh|tomLow|cowbell|clave|woodblock|shaker"
    lines := StrSplit(Trim(StrReplace(text, "`r`n", "`n"), "`n"), "`n")
    if (lines.Length < 5 || lines.Length > 12 || lines[1] !== "Maestro rhythm 1")
        throw Error("A rhythm is malformed.")
    title := lines[2]
    if (title = "" || Trim(title) !== title || StrLen(title) > 60 || RegExMatch(title, '[\x00-\x1F\x7F"]'))
        throw Error("A rhythm's title must be 1 to 60 characters.")
    if !RegExMatch(lines[3], "^meter\t(\S+)$", &meter) || !(beats := RhythmMeterBeats(meter[1]))
        throw Error("A rhythm's time signature isn't one Maestro knows.")
    if !RegExMatch(lines[4], "^steps\t([1-4])\tbars\t([1-4])\tswing\t(\d\d)$", &counts)
        throw Error("A rhythm's steps are malformed.")
    steps := Integer(counts[1])
    swing := Integer(counts[3])
    if (InStr(meter[1], "/8") && steps > 2)
        throw Error("A rhythm in eighths takes 1 or 2 steps a beat.")
    if (swing < 50 || swing > 75)
        throw Error("A rhythm's swing is 50 to 75.")
    longest := beats * steps * 4
    Loop lines.Length - 4 {
        if !RegExMatch(lines[4 + A_Index], "^row\t(" sounds ")\t(on|off)\t([012]+)$", &row)
            throw Error("A rhythm's row is malformed.")
        if (StrLen(row[3]) > longest)
            throw Error("A rhythm's row is at most four bars long.")
    }
    return JoinArray(lines, "`n")
}

; The file name an exported exercise takes from its title: no characters
; Windows forbids in a name, no control characters, no leading or trailing
; dots or spaces, at most 60 characters, and never a device's name (CON,
; NUL, COM1 and so on). "Exercise" when nothing is left.
ExportFileName(title) {
    name := RegExReplace(title, '[\x00-\x1F\x7F<>:"/\\|?*]', " ")
    name := Trim(RegExReplace(name, "\s+", " "), " .")
    if (StrLen(name) > 60)
        name := Trim(SubStr(name, 1, 60), " .")
    if (name = "")
        return "Exercise"
    if RegExMatch(name, "i)^(CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])(\..*)?$")
        return "Exercise " name
    return name
}

; MusicXML as the page writes it: its own first three lines exactly (the
; declaration, MusicXML 4.0's partwise DOCTYPE and the score's opening tag),
; ending with the score's closing tag; no entity or element declarations and
; no control characters; at most 512 KB.
MusicXmlHead() {
    return '<?xml version="1.0" encoding="UTF-8" standalone="no"?>' "`n"
        . '<!DOCTYPE score-partwise PUBLIC "-//Recordare//DTD MusicXML 4.0 Partwise//EN" "http://www.musicxml.org/dtds/partwise.dtd">' "`n"
        . '<score-partwise version="4.0">'
}

ValidateMusicXml(xml) {
    xml := StrReplace(xml, "`r`n", "`n")
    if (StrLen(xml) > 524288)
        throw Error("An export is too large.")
    head := MusicXmlHead()
    if (SubStr(xml, 1, StrLen(head)) !== head || !RegExMatch(xml, "</score-partwise>\n?$"))
        throw Error("An export isn't MusicXML from Maestro.")
    if (InStr(xml, "<!ENTITY") || InStr(xml, "<!ELEMENT") || InStr(xml, "<!ATTLIST") || RegExMatch(xml, "[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]"))
        throw Error("An export isn't MusicXML from Maestro.")
    return xml
}

; One chord a line: name, instrument, tuning, shape and label (2.4.0),
; separated by tabs. At most `maxChords`; an empty payload clears the library.
; Returns an Array.
ParseChordsPayload(content, maxChords := 200) {
    chords := []
    for line in StrSplit(content, "`n", "`r") {
        if (Trim(line) = "")
            continue
        fields := StrSplit(line, "`t")
        if (fields.Length != 5)
            throw Error("A saved chord is malformed.")
        chords.Push(ValidateChord(fields[1], fields[2], fields[3], fields[4], fields[5]))
        if (chords.Length > maxChords)
            throw Error("At most " maxChords " chords can be saved.")
    }
    return chords
}

; The chords as JSON for the page: tuning and shape as arrays of numbers, an
; unplayed string as null.
ChordsJson(chords) {
    json := "["
    for index, chord in chords {
        shape := ""
        if (chord["shape"] != "") {
            for at, fret in StrSplit(chord["shape"], " ")
                shape .= (at > 1 ? "," : "") (fret == "x" ? "null" : fret)
        }
        json .= (index > 1 ? "," : "")
            . '{"name":' JsonQuote(chord["name"])
            . ',"label":' JsonQuote(chord["label"])
            . ',"instrument":' JsonQuote(chord["instrument"])
            . ',"tuning":[' StrReplace(chord["tuning"], " ", ",") ']'
            . ',"shape":[' shape ']}'
    }
    return json "]"
}

; ------------------------------------------
; Search helpers
; ------------------------------------------

; A search template is an https URL containing %s for the encoded query.
ValidateSearchTemplate(template) {
    template := Trim(template)
    if (!RegExMatch(template, "i)^https://[^\s`"<>]+$") || !InStr(template, "%s")
        || StrLen(template) > 512)
        throw Error("The web search address must start with https:// and contain %s.")
    return template
}

; Parses a key combination typed in Preferences, such as "Ctrl+Alt+Space",
; into a Map with "display" (canonical text) and "send" (an AutoHotkey Send
; string). Only a fixed grammar is accepted: Ctrl, Alt, Shift and Win, at
; least one of Ctrl, Alt or Win, and exactly one key from Space, A-Z, 0-9 or
; F1-F12, so the setting can never inject arbitrary keystrokes or text.
; An empty value means "no shortcut".
ParseKeyCombo(text) {
    text := Trim(text)
    if (text = "")
        return Map("display", "", "send", "")
    if (StrLen(text) > 40)
        throw Error("The key combination is too long.")
    static order := ["Ctrl", "Alt", "Shift", "Win"]
    static symbols := Map("Ctrl", "^", "Alt", "!", "Shift", "+", "Win", "#")
    static aliases := Map("ctrl", "Ctrl", "control", "Ctrl", "alt", "Alt",
        "shift", "Shift", "win", "Win", "windows", "Win")
    modifiers := Map()
    key := ""
    for part in StrSplit(text, "+") {
        part := Trim(part)
        if aliases.Has(StrLower(part)) {
            name := aliases[StrLower(part)]
            if modifiers.Has(name)
                throw Error("The key combination repeats " name ".")
            modifiers[name] := true
        } else if (key != "") {
            throw Error("Use exactly one key besides Ctrl, Alt, Shift and Win.")
        } else if (part = "Space") {
            key := "Space"
        } else if RegExMatch(part, "^[A-Za-z0-9]$") {
            key := StrUpper(part)
        } else if RegExMatch(part, "i)^F([1-9]|1[0-2])$") {
            key := StrUpper(part)
        } else {
            throw Error("Use Space, a letter, a digit, or F1 to F12 as the key.")
        }
    }
    if (key = "")
        throw Error("The key combination needs a key, such as Space.")
    if !(modifiers.Has("Ctrl") || modifiers.Has("Alt") || modifiers.Has("Win"))
        throw Error("The key combination needs Ctrl, Alt or Win.")
    display := ""
    send := ""
    for name in order {
        if modifiers.Has(name) {
            display .= name "+"
            send .= symbols[name]
        }
    }
    return Map("display", display key, "send", send "{" key "}")
}

; ------------------------------------------------------------ almanac (1.7.0)

; A countdown date is "MM-DD" (every year) or "YYYY-MM-DD" (once). Impossible
; dates are rejected; 02-29 is allowed as a yearly date.
ValidateCountdownDate(date) {
    date := Trim(date)
    if RegExMatch(date, "^(\d{4})-(\d{2})-(\d{2})$", &m) {
        year := Integer(m[1]), month := Integer(m[2]), day := Integer(m[3])
        if (year < 2000 || year > 2200)
            throw Error("Countdown years must be between 2000 and 2200.")
    } else if RegExMatch(date, "^(\d{2})-(\d{2})$", &m) {
        year := 2024, month := Integer(m[1]), day := Integer(m[2])
    } else {
        throw Error("Countdown dates use MM-DD (every year) or YYYY-MM-DD (once).")
    }
    static lengths := [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]
    leap := Mod(year, 4) = 0 && (Mod(year, 100) != 0 || Mod(year, 400) = 0)
    if (month < 1 || month > 12 || day < 1
        || day > (month = 2 && !leap ? 28 : lengths[month]))
        throw Error("“" date "” is not a real date.")
    return date
}

ValidateCountdownName(name) {
    name := Trim(name)
    if (name = "")
        throw Error("Each countdown needs a name.")
    if (StrLen(name) > 60)
        throw Error("Countdown names are limited to 60 characters.")
    if RegExMatch(name, "[\x00-\x1F\x7F|]")
        throw Error("Countdown names cannot contain control characters or |.")
    return name
}

; SaveAlmanac payload: the first line is "1" or "0" (Wikipedia on or off);
; each further line is "date|name". Up to 12 countdowns.
ParseAlmanacPayload(content) {
    lines := StrSplit(StrReplace(content, "`r"), "`n")
    if !(lines.Length && (lines[1] = "0" || lines[1] = "1"))
        throw Error("Almanac payload has an invalid shape.")
    countdowns := []
    Loop lines.Length - 1 {
        line := lines[A_Index + 1]
        if (Trim(line) = "")
            continue
        parts := StrSplit(line, "|")
        if (parts.Length != 2)
            throw Error("Each countdown needs a date and a name.")
        if (countdowns.Length >= 12)
            throw Error("Up to 12 countdowns are supported.")
        countdowns.Push(Map(
            "date", ValidateCountdownDate(parts[1]),
            "name", ValidateCountdownName(parts[2])
        ))
    }
    return Map("wikipedia", lines[1] = "1", "countdowns", SortCountdowns(countdowns))
}

; Annual dates (MM-DD) in calendar order first, then one-off dates in date
; order; the same date sorts by name.
SortCountdowns(countdowns) {
    key := item => (StrLen(item["date"]) = 5 ? "0 " : "1 ") item["date"] " " StrLower(item["name"])
    sorted := []
    for item in countdowns {
        index := sorted.Length + 1
        while (index > 1 && StrCompare(key(sorted[index - 1]), key(item)) > 0)
            index--
        sorted.InsertAt(index, item)
    }
    return sorted
}

; Article titles arrive from the page (originally from the Wikipedia feed),
; so they are validated before ASCS builds a link from them. The address is
; always built here, on en.wikipedia.org; the page never supplies a URL.
ValidateWikipediaTitle(title) {
    if (title = "" || StrLen(title) > 200
        || RegExMatch(title, "[\x00-\x1F\x7F#<>\[\]{}|]")
        || RegExMatch(title, "^[\s._/:]") || InStr(title, ".."))
        throw Error("Invalid Wikipedia article title.")
    return title
}

BuildWikipediaUrl(title) {
    return "https://en.wikipedia.org/wiki/" UriEncode(StrReplace(ValidateWikipediaTitle(title), " ", "_"))
}

; The two daily feeds. Only these fixed addresses are ever requested.
AlmanacFeedUrl(kind, year, month, day) {
    if !(RegExMatch(year, "^\d{4}$") && RegExMatch(month, "^\d{2}$") && RegExMatch(day, "^\d{2}$"))
        throw Error("Invalid almanac date.")
    switch kind {
        case "featured":
            return "https://en.wikipedia.org/api/rest_v1/feed/featured/" year "/" month "/" day
        case "holidays":
            return "https://en.wikipedia.org/api/rest_v1/feed/onthisday/holidays/" month "/" day
    }
    throw Error("Unknown almanac feed.")
}

; A feed's reply, before it's kept (2.14.2: HttpGetAsync's check for it). A
; cheap shape check; the page parses it strictly (JSON.parse) and a full parse
; here would stall hotkeys on a 200 KB feed.
AlmanacFeedChecked(text) {
    if (StrLen(text) > 1500000)
        throw Error("response too large")
    if !RegExMatch(text, "^\s*\{[\s\S]*\}\s*$")
        throw Error("response is not a JSON object")
}

BuildSearchUrl(template, query) {
    return StrReplace(template, "%s", UriEncode(query))
}

; Percent-encodes UTF-8 text, leaving RFC 3986 unreserved characters as-is.
UriEncode(text) {
    ; Note: AHK names are case-insensitive, so a local named "buffer" would
    ; shadow the Buffer class.
    bytes := Buffer(StrPut(text, "UTF-8"))
    StrPut(text, bytes, "UTF-8")
    output := ""
    Loop bytes.Size - 1 {
        byte := NumGet(bytes, A_Index - 1, "UChar")
        if ((byte >= 0x30 && byte <= 0x39) || (byte >= 0x41 && byte <= 0x5A)
            || (byte >= 0x61 && byte <= 0x7A) || byte = 0x2D || byte = 0x2E
            || byte = 0x5F || byte = 0x7E)
            output .= Chr(byte)
        else
            output .= Format("%{:02X}", byte)
    }
    return output
}

; Everything receives the query as one quoted argument; quotes and control
; characters are removed so the argument cannot be broken out of.
SanitizeSearchQuery(query, maxLength := 200) {
    query := RegExReplace(query, "[\x00-\x1F`"]", " ")
    query := Trim(RegExReplace(query, "\s{2,}", " "))
    return SubStr(query, 1, maxLength)
}

; ------------------------------------------
; Activity feed
; ------------------------------------------

ActivityKinds() {
    return "launch,workspace,note,snippet,file,command,search,error,system"
}

; One activity entry per line: ISO time, kind, and single-line text.
FormatActivityLine(timestamp, kind, text) {
    text := RegExReplace(String(text), "[\x00-\x1F]+", " ")
    return timestamp "`t" kind "`t" SubStr(Trim(text), 1, 200)
}

ParseActivityLine(line) {
    fields := StrSplit(line, "`t")
    if (fields.Length != 3
        || !RegExMatch(fields[1], "^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d$")
        || !InStr("," ActivityKinds() ",", "," fields[2] ","))
        return ""
    return Map("time", fields[1], "kind", fields[2], "text", fields[3])
}

; ------------------------------------------
; Moved from ASCS.ahk in 1.6.0 (unchanged)
; ------------------------------------------

JsonQuote(value) {
    output := '"'

    for char in StrSplit(value) {
        code := Ord(char)

        switch code {
            case 34:
                output .= '\"'

            case 92:
                output .= "\\"

            case 8:
                output .= "\b"

            case 9:
                output .= "\t"

            case 10:
                output .= "\n"

            case 12:
                output .= "\f"

            case 13:
                output .= "\r"

            default:
                if (code < 32)
                    output .= Format("\u{:04X}", code)
                else
                    output .= char
        }
    }

    return output '"'
}

JsonUnescape(value) {
    output := ""
    index := 1
    length := StrLen(value)

    while (index <= length) {
        char := SubStr(value, index, 1)

        if (char != "\") {
            output .= char
            index++
            continue
        }

        index++

        escaped := SubStr(value, index, 1)

        switch escaped {
            case '"':
                output .= '"'

            case "\":
                output .= "\"

            case "/":
                output .= "/"

            case "b":
                output .= Chr(8)

            case "f":
                output .= Chr(12)

            case "n":
                output .= "`n"

            case "r":
                output .= "`r"

            case "t":
                output .= "`t"

            case "u":
                hex := SubStr(value, index + 1, 4)

                if RegExMatch(hex, "^[0-9A-Fa-f]{4}$") {
                    code := Integer("0x" hex)
                    index += 4

                    ; Handle UTF-16 surrogate pairs.
                    if (
                        code >= 0xD800
                        && code <= 0xDBFF
                        && SubStr(value, index + 1, 2) = "\u"
                    ) {
                        lowHex := SubStr(value, index + 3, 4)

                        if RegExMatch(lowHex, "^[0-9A-Fa-f]{4}$") {
                            lowCode := Integer("0x" lowHex)

                            if (lowCode >= 0xDC00 && lowCode <= 0xDFFF) {
                                code := 0x10000
                                    + ((code - 0xD800) << 10)
                                    + (lowCode - 0xDC00)

                                index += 6
                            }
                        }
                    }

                    output .= Chr(code)
                }

            default:
                output .= escaped
        }

        index++
    }

    return output
}

IsValidJsonObject(text) {
    position := 1
    SkipJsonWhitespace(text, &position)
    if (SubStr(text, position, 1) != "{")
        return false

    try {
        ParseJsonValue(text, &position)
        SkipJsonWhitespace(text, &position)
        return (position > StrLen(text))
    } catch {
        return false
    }
}

ParseJsonValue(text, &position, depth := 0) {
    if (depth > 128)
        throw Error("JSON nesting exceeds the safety limit.")

    SkipJsonWhitespace(text, &position)
    char := SubStr(text, position, 1)

    if (char = Chr(34)) {
        ParseJsonString(text, &position)
        return
    }

    if (char = "{") {
        position++
        SkipJsonWhitespace(text, &position)
        if (SubStr(text, position, 1) = "}") {
            position++
            return
        }

        loop {
            if (SubStr(text, position, 1) != Chr(34))
                throw Error("Expected a JSON object key.")
            ParseJsonString(text, &position)
            SkipJsonWhitespace(text, &position)
            if (SubStr(text, position, 1) != ":")
                throw Error("Expected a JSON object colon.")
            position++
            ParseJsonValue(text, &position, depth + 1)
            SkipJsonWhitespace(text, &position)
            char := SubStr(text, position, 1)
            if (char = "}") {
                position++
                return
            }
            if (char != ",")
                throw Error("Expected a JSON object separator.")
            position++
            SkipJsonWhitespace(text, &position)
        }
    }

    if (char = "[") {
        position++
        SkipJsonWhitespace(text, &position)
        if (SubStr(text, position, 1) = "]") {
            position++
            return
        }

        loop {
            ParseJsonValue(text, &position, depth + 1)
            SkipJsonWhitespace(text, &position)
            char := SubStr(text, position, 1)
            if (char = "]") {
                position++
                return
            }
            if (char != ",")
                throw Error("Expected a JSON array separator.")
            position++
        }
    }

    for literal in ["true", "false", "null"] {
        if (SubStr(text, position, StrLen(literal)) = literal) {
            position += StrLen(literal)
            return
        }
    }

    if RegExMatch(
        SubStr(text, position),
        "^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?",
        &number
    ) {
        position += StrLen(number[0])
        return
    }

    throw Error("Invalid JSON value.")
}

ParseJsonString(text, &position) {
    position++
    length := StrLen(text)

    while (position <= length) {
        char := SubStr(text, position, 1)
        if (char = Chr(34)) {
            position++
            return
        }

        if (char = "\") {
            position++
            escaped := SubStr(text, position, 1)
            switch escaped {
                case '"', "\", "/", "b", "f", "n", "r", "t":
                    position++
                case "u":
                    hex := SubStr(text, position + 1, 4)
                    if !RegExMatch(hex, "^[0-9A-Fa-f]{4}$")
                        throw Error("Invalid JSON unicode escape.")
                    position += 5
                default:
                    throw Error("Invalid JSON string escape.")
            }
            continue
        }

        if (Ord(char) < 32)
            throw Error("Invalid control character in JSON string.")
        position++
    }

    throw Error("Unterminated JSON string.")
}

SkipJsonWhitespace(text, &position) {
    while (position <= StrLen(text)
        && InStr(" `t`r`n", SubStr(text, position, 1)))
        position++
}

ParseDriveList(value) {
    drives := []
    seen := Map()

    for candidate in StrSplit(value, ",") {
        drive := StrUpper(Trim(candidate))
        if !RegExMatch(drive, "^[A-Z]:$")
            throw Error("Drive entries must be letters followed by a colon.")
        if seen.Has(drive)
            throw Error("Drive entries must be unique.")
        seen[drive] := true
        drives.Push(drive)
        if (drives.Length > 12)
            throw Error("At most 12 drives can be monitored.")
    }

    if !drives.Length
        throw Error("At least one drive is required.")
    return drives
}

ValidateExplorerItemName(name, kind) {
    if (name = "" || Trim(name) = "")
        throw Error("A name is required.")
    if (StrLen(name) > 255)
        throw Error("The name must be 255 characters or fewer.")
    if RegExMatch(name, "[\x00-\x1F<>:`"/\\|?*]")
        throw Error("The name contains a character that Windows does not allow.")
    if RegExMatch(name, "[ .]$")
        throw Error("Names cannot end with a space or period.")
    if (name = "." || name = "..")
        throw Error("That name is not allowed.")
    if RegExMatch(name, "i)^(CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])(?:\.|$)")
        throw Error("That name is reserved by Windows.")
    if (kind = "file" && !RegExMatch(name, "^.+\.[^.]+$"))
        throw Error("Enter a filename with an extension, such as notes.txt.")
}

IsValidWorkspaceExecutable(path, process) {
    if (path = "" || process = "" || InStr(path, '"')
        || RegExMatch(path, "[\x00-\x1F]")
        || !RegExMatch(path, "i)^[A-Z]:\\"))
        return false

    SplitPath(path, &fileName)
    if (StrLower(fileName) != StrLower(process)
        || !RegExMatch(fileName, "i)^[A-Z0-9_. -]+\.exe$"))
        return false

    ; Windows Terminal lives under WindowsApps, which is not always readable;
    ; it is relaunched through its wt.exe alias instead of this path.
    if (StrLower(process) = "windowsterminal.exe")
        return true

    attributes := FileExist(path)
    return (attributes != "" && !InStr(attributes, "D"))
}

; Command used to open one additional window for a saved record.
GetWorkspaceLaunchCommand(record) {
    switch StrLower(record["process"]) {
        case "explorer.exe":
            if (record["folder"] != "" && DirExist(record["folder"]))
                return 'explorer.exe "' record["folder"] '"'
            return "explorer.exe"
        case "windowsterminal.exe":
            return "wt.exe -w new"
    }
    return '"' record["path"] '"'
}

; 1.9.1: Windows keeps suspended windows (Settings, the input panel) that look
; cloaked by the shell, as a window on another desktop does, but belong to no
; desktop. A real window on another desktop always reports its desktop.
IsGhostDesktopWindow(cloakedByShell, desktop, pinned) {
    return cloakedByShell && desktop < 0 && !pinned
}

; One of those saved before 1.9.1: desktop -1 without the pin. (-1 with the pin
; is pinned to all desktops; -2 means "the current desktop".)
IsGhostWorkspaceRecord(desktop, pinned) {
    return desktop = -1 && !pinned
}

; "1 window", "5 windows", "3 windows across 2 desktops".
WorkspaceCountText(windows, desktops := 0) {
    return windows (windows = 1 ? " window" : " windows")
        . (desktops > 1 ? " across " desktops " desktops" : "")
}

; ---- the sign-in task (1.9.1)
; C:\Scripts\Configure-Startup.ps1 registers the first and removes the others;
; keep these in step with $LegacyTasks there and $RetiredTasks in
; Show-StartupStatus.ps1. While a retired task is left, SignIn.ahk doesn't run,
; so the chances and levels in Sounds > Startup have no effect.
StartupSignInTask() {
    return "Startup - Sign-in"
}

RetiredStartupTasks() {
    return ["Play the Windows XP Startup Sound", "Keychron Assistant - Start Minimized",
        "Startup - Startup Folder", "Startup - Play XP Startup Sound", "Startup - RetroBar",
        "Startup - Open-Shell", "Startup - Keychron Assistant", "Startup - Startup Items"]
}

; The warning for the tasks found registered, or "" when all is as it should be.
StartupTaskWarning(present) {
    hasSignIn := false
    hasRetired := false
    retired := RetiredStartupTasks()
    for name in present {
        if (name = StartupSignInTask())
            hasSignIn := true
        for old in retired
            if (name = old)
                hasRetired := true
    }
    if (hasSignIn && !hasRetired)
        return ""
    return "Startup sounds aren't in effect: "
        . (hasRetired ? "an older startup task still plays its own sound." : "the sign-in task is missing.")
        . " Run C:\Scripts\Configure-Startup.ps1 once, approve the prompt, then restart."
}

JoinArray(items, separator) {
    output := ""
    for index, item in items
        output .= (index > 1 ? separator : "") item
    return output
}

Range(start, end) {
    result := []
    Loop end - start + 1
        result.Push(start + A_Index - 1)
    return result
}

; ------------------------------------------------------------ games (1.7.0)
; Parsers for the emulators' own records. These files belong to other
; programs, so every parser reads only what it expects, skips anything else,
; and caps sizes. None of them executes or follows anything it reads.

; PCSX2 inis\playtime.dat: one fixed-width line per game:
; serial, seconds played, last played (Unix time).
ParsePcsx2Playtime(text) {
    games := []
    for line in StrSplit(StrReplace(text, "`r"), "`n") {
        if !RegExMatch(line, "^\s*(\S{1,32})\s+(\d{1,12})\s+(\d{1,12})\s*$", &m)
            continue
        games.Push(Map("serial", m[1], "seconds", Integer(m[2]), "last", Integer(m[3])))
        if (games.Length >= 2000)
            break
    }
    return games
}

; Dolphin Config\TimePlayed.ini: "GAMEID = 0x<milliseconds>". Only six-
; character disc IDs are kept (system titles such as the Wii Menu are not games).
ParseDolphinTimePlayed(text) {
    games := Map()
    for line in StrSplit(StrReplace(text, "`r"), "`n") {
        if RegExMatch(line, "^\s*([A-Z0-9]{6})\s*=\s*0x([0-9a-fA-F]{1,16})\s*$", &m)
            games[m[1]] := Integer("0x" m[2]) // 1000
    }
    return games
}

; A RetroArch runtime log (.lrtl): runtime "H:MM:SS", last_played
; "YYYY-MM-DD HH:MM:SS", play_count. Returns "" if it isn't one.
ParseRetroArchRuntime(text) {
    if (StrLen(text) > 4096
        || !RegExMatch(text, '"runtime"\s*:\s*"(\d{1,6}):(\d{2}):(\d{2})"', &run))
        return ""
    last := RegExMatch(text, '"last_played"\s*:\s*"(\d{4}-\d{2}-\d{2}) (\d{2}:\d{2}:\d{2})"', &played)
        ? played[1] "T" played[2] : ""
    count := RegExMatch(text, '"play_count"\s*:\s*"(\d{1,9})"', &plays) ? Integer(plays[1]) : 0
    return Map("seconds", Integer(run[1]) * 3600 + Integer(run[2]) * 60 + Integer(run[3]),
        "last", last, "count", count)
}

; RetroArch playlists\builtin\content_history.lpl (JSON written by
; RetroArch with a fixed key order). Items without a usable path or core
; are skipped.
ParseRetroArchHistory(text) {
    items := []
    if (StrLen(text) > 2000000)
        return items
    str := '"((?:[^"\\]|\\.)*+)"'
    pattern := '"path"\s*:\s*' str '\s*,\s*"label"\s*:\s*' str '\s*,\s*"core_path"\s*:\s*' str
        . '\s*,\s*"core_name"\s*:\s*' str '(?:\s*,\s*"crc32"\s*:\s*"(?:[^"\\]|\\.)*+")?\s*,\s*"db_name"\s*:\s*' str
    position := 1
    while (position := RegExMatch(text, pattern, &m, position)) {
        position += m.Len
        if (m.Len[1] > 2048 || m.Len[2] > 512 || m.Len[3] > 2048 || m.Len[4] > 256 || m.Len[5] > 256)
            continue
        path := JsonUnescape(m[1])
        core := JsonUnescape(m[3])
        if (path = "" || core = "" || core = "DETECT")
            continue
        items.Push(Map("path", path, "label", JsonUnescape(m[2]), "core", core,
            "coreName", JsonUnescape(m[4]), "db", RegExReplace(JsonUnescape(m[5]), "i)\.lpl$")))
        if (items.Length >= 500)
            break
    }
    return items
}

; The content file's name without folders, archive members or extension:
; "J:\x\Mario Paint (Japan, USA).zip#Mario Paint.sfc" -> "Mario Paint (Japan, USA)".
; RetroArch names runtime logs this way.
ContentBaseName(path) {
    path := StrSplit(path, "#")[1]
    SplitPath(path, , , , &name)
    return name
}

; ---- which game RetroArch is running (1.9.1)
; RetroArch 1.22 doesn't name the game in its window title. The game it was
; started with is the last argument that isn't an option or an option's value.
RetroArchContentFromCommandLine(commandLine) {
    static withValue := ",-L,--libretro,-c,--config,--appendconfig,--subsystem,-s,--save,-S,--savestate,-e,--entryslot,-r,--record,--size,--max-frames,--eof-exit,--set-shader,-P,--bsvplay,-R,--bsvrecord,"
    content := ""
    position := 1
    index := 0
    skipNext := false
    while (position := RegExMatch(commandLine, '"([^"]*)"|(\S+)', &m, position)) {
        position += m.Len
        index++
        if (index = 1)              ; the program itself
            continue
        if skipNext {
            skipNext := false
            continue
        }
        if (m[2] != "" && SubStr(m[2], 1, 1) = "-") {
            skipNext := InStr(withValue, "," m[2] ",", true) > 0
            continue
        }
        content := m[1] != "" ? m[1] : m[2]
    }
    return content = "" ? "" : ContentBaseName(content)
}

; Started from RetroArch's own menu: the newest history entry for the core the
; title names ("RetroArch Genesis Plus GX 1.7.4"). A title with no core is the menu.
RetroArchGameFromHistory(items, title) {
    if !RetroArchShowsCore(title)
        return ""
    head := Trim(StrSplit(title, "||")[1])
    for item in items
        if (RegExMatch(item["coreName"], "\(([^()]+)\)\s*$", &core) && InStr(head, core[1]))
            return ContentBaseName(item["path"])
    return ""
}

; A loaded game's title names its core; the menu's is just "RetroArch".
RetroArchShowsCore(title) {
    return RegExMatch(Trim(StrSplit(title, "||")[1]), "i)^RetroArch\s+\S") > 0
}

; The game from the command line, until it has loaded and then closed (Close
; Content): RetroArch keeps running, and the next game may be a different one.
RetroArchKeptGame(name, coreSeen, title) {
    return (coreSeen && !RetroArchShowsCore(title)) ? "" : name
}

; The title Now playing reads, naming the game if the window's title doesn't.
; At the menu no game is running, whatever RetroArch was started with.
RetroArchTitleWithGame(title, name) {
    return (name = "" || !RetroArchShowsCore(title) || EmulatorGameName("retroarch", title) != "") ? title : "RetroArch || " name
}

; ---- sign-in timings (1.9.1), from the log SignIn.ahk writes
; One "Sign-in: Timeline" line, or "" for other lines and test runs: those start
; no taskbar (no RetroBar time) or find Windows' taskbar already up, which it
; never is that early in a real sign-in.
ParseSignInTimeline(line) {
    if !RegExMatch(line, "^(\d{4}-\d\d-\d\d \d\d:\d\d:\d\d)\s+Sign-in: Timeline \(ms\): (.*)$", &m)
        return ""
    times := Map("time", StrReplace(m[1], " ", "T"))
    for key, label in Map("retrobar", "RetroBar bar shown", "taskbar", "taskbar shown", "apps", "apps started", "keychron", "Keychron started", "finished", "finished")
        times[key] := RegExMatch(m[2], label " (-?\d{1,6})\b", &value) ? Integer(value[1]) : -1
    if (times["retrobar"] < 0 || times["taskbar"] < 100)
        return ""
    ; Lines from before 2.0.0 have no "finished": the last thing they recorded is
    ; the nearest there is, which leaves out sending Keychron to the tray.
    if (times["finished"] < 0)
        times["finished"] := Max(times["retrobar"], times["apps"], times["keychron"])
    times["sound"] := RegExMatch(m[2], "; startup sound (.+?)\s*$", &sound) ? sound[1] : ""
    return times
}

; The Windows version a startup sound came from, by its library folder ("(1998)
; Windows 98\The Microsoft Sound.wav" -> "Windows 98"). "" for anything else: your
; own folders, leveled copies (give their original), and a Windows version's
; other sounds, including start.wav, which is the Start click and not a startup.
SoundOsFromPath(path, library) {
    if (InStr(path, library "\") != 1)
        return ""
    parts := StrSplit(SubStr(path, StrLen(library) + 2), "\")
    if (parts.Length < 2)
        return ""
    era := ParseSoundEra(parts[1])
    if (!era["year"] || !RegExMatch(era["label"], "^Windows\b"))
        return ""
    return RegExMatch(parts[parts.Length], "i)^(The Microsoft Sound\b|(.*\b)?Startup\b|.*\bLogon Sound\b)") ? era["label"] : ""
}

; What the sign-in graph calls a logged sound: its Windows version if it's a
; Windows startup sound, else its file name. originOf gives the original's path.
SignInSoundLabel(logged, library, originOf) {
    os := SoundOsFromPath(originOf(logged), library)
    if (os != "")
        return os
    name := RegExReplace(RegExReplace(logged, "^.*\\"), "i)\.wav$")
    ; Windows' own copy, which SignIn.ahk falls back to, is outside the library.
    return RegExMatch(name, "i)^Windows XP Startup") ? "Windows XP" : name
}

; The newest real sign-ins in the log's text as a JSON array, newest first.
SignInHistoryJson(text, limit := 20, soundLabel := "") {
    if !IsObject(soundLabel)
        soundLabel := logged => RegExReplace(RegExReplace(logged, "^.*\\"), "i)\.wav$")
    json := ""
    count := 0
    lines := StrSplit(text, "`n", "`r")
    index := lines.Length
    while (index >= 1 && count < limit) {
        times := ParseSignInTimeline(lines[index--])
        if !IsObject(times)
            continue
        json .= (count ? "," : "") '{"time":' JsonQuote(times["time"]) ',"retrobar":' times["retrobar"]
            . ',"taskbar":' times["taskbar"] ',"apps":' times["apps"] ',"keychron":' times["keychron"] ',"finished":' times["finished"]
            . ',"sound":' JsonQuote(SubStr(times["sound"] = "" ? "" : soundLabel(times["sound"]), 1, 120)) '}'
        count++
    }
    return "[" json "]"
}

; The archive or file RetroArch should open (the part before any "#").
ContentFilePath(path) {
    return StrSplit(path, "#")[1]
}

; RetroArch thumbnail file names replace &*/:`<>?\| with "_".
RetroArchThumbnailName(label) {
    return RegExReplace(label, "[&*/:``<>?\\|]", "_")
}

; Reads length-prefixed strings (u32 little-endian length, then UTF-8).
ReadPrefixedString(buffer, size, &offset, maxLength := 1024) {
    if (offset + 4 > size)
        return ""
    length := NumGet(buffer, offset, "UInt")
    if (length > maxLength || offset + 4 + length > size)
        return ""
    text := length ? StrGet(buffer.Ptr + offset + 4, length, "UTF-8") : ""
    offset += 4 + length
    return text
}

; True when a length-prefixed string at offset looks like a Windows path:
; a sensible length, then a drive letter, a colon and a slash.
IsPrefixedPathAt(buffer, size, offset) {
    if (offset + 8 > size)
        return false
    length := NumGet(buffer, offset, "UInt")
    if (length < 6 || length > 1024 || offset + 4 + length > size)
        return false
    letter := NumGet(buffer, offset + 4, "UChar")
    return ((letter >= 0x41 && letter <= 0x5A) || (letter >= 0x61 && letter <= 0x7A))
        && NumGet(buffer, offset + 5, "UChar") = 0x3A
        && (NumGet(buffer, offset + 6, "UChar") = 0x5C || NumGet(buffer, offset + 6, "UChar") = 0x2F)
}

; The offset of a byte at or after from and before size, or -1. Only reads.
FindByte(buffer, size, value, from) {
    if (from < 0 || from >= size || size > buffer.Size)
        return -1
    found := DllCall("msvcrt\memchr", "Ptr", buffer.Ptr + from, "Int", value, "UPtr", size - from, "Ptr")
    return found ? found - buffer.Ptr : -1
}

; PCSX2 cache\gamelist.cache: "GLCE", a version, then entries that start
; with path, serial and title strings. Returns serial -> Map(path, title).
ParsePcsx2GameList(buffer, size) {
    games := Map()
    if (size < 8 || size > 20000000 || StrGet(buffer.Ptr, 4, "CP0") != "GLCE")
        return games
    offset := 8
    while (offset + 8 <= size) {
        if !IsPrefixedPathAt(buffer, size, offset) {
            offset++
            continue
        }
        start := offset
        path := ReadPrefixedString(buffer, size, &offset)
        serial := ReadPrefixedString(buffer, size, &offset, 32)
        title := ReadPrefixedString(buffer, size, &offset, 512)
        if (path != "" && RegExMatch(serial, "^[A-Z]{4}-\d{5}$") && !games.Has(serial))
            games[serial] := Map("path", path, "title", title)
        if (offset <= start)
            offset := start + 1
        if (games.Count >= 5000)
            break
    }
    return games
}

; Dolphin Cache\gamelist.cache: entries start with the path and file name;
; the six-character game ID follows later in the entry as a length-prefixed
; string. Returns ID -> Map(path, file).
ParseDolphinGameList(buffer, size) {
    games := Map()
    if (size > 50000000)
        return games
    ; The file is mostly banner images, and this runs on the thread hotkeys use,
    ; so the byte searches are native: about 3 s becomes a few ms on 6 MB (1.9.2).
    starts := []
    position := 5
    while ((colon := FindByte(buffer, size, 0x3A, position)) >= 0) {
        offset := colon - 5         ; the length, then the drive letter, before the colon
        if (offset >= 0 && IsPrefixedPathAt(buffer, size, offset)) {
            starts.Push(offset)
            position := offset + 4 + NumGet(buffer, offset, "UInt")
        } else {
            position := colon + 1
        }
        if (starts.Length >= 5000)
            break
    }
    for index, start in starts {
        stop := index < starts.Length ? starts[index + 1] : size
        offset := start
        path := StrReplace(ReadPrefixedString(buffer, size, &offset), "/", "\")
        file := ReadPrefixedString(buffer, size, &offset, 512)
        id := ""
        scan := offset
        while ((scan := FindByte(buffer, stop, 6, scan)) >= 0 && scan + 10 <= stop) {
            if (NumGet(buffer, scan, "UInt") = 6) {
                candidate := StrGet(buffer.Ptr + scan + 4, 6, "CP0")
                if RegExMatch(candidate, "^[A-Z0-9]{6}$") {
                    id := candidate
                    break
                }
            }
            scan++
        }        if (id != "" && path != "" && !games.Has(id))
            games[id] := Map("path", path, "file", file)
    }
    return games
}

; A readable title from a disc image's file name:
; "Animal Crossing (USA).nkit.iso" -> "Animal Crossing (USA)".
GameTitleFromFile(file) {
    return Trim(RegExReplace(file, "i)(\.nkit)?\.(iso|gcm|gcz|rvz|wbfs|wia|ciso|tgc|dol|elf|wad)$"))
}

; Executables configured in Preferences: an existing .exe with a plain path.
ValidateExecutablePath(path, label) {
    path := Trim(path)
    if (path = "")
        return ""
    if (StrLen(path) > 260 || RegExMatch(path, '["<>|*?\x00-\x1F]')
        || !RegExMatch(path, "i)^[A-Z]:\\.+\.exe$"))
        throw Error(label " must be the full path of a program (.exe).")
    if !FileExist(path) || InStr(FileExist(path), "D")
        throw Error(label " was not found: " path)
    return path
}

; Audio device names as Windows reports them ("Headphones (2- SteelSeries
; Arctis Nova 5)") match a configured name loosely: case, spacing and
; punctuation are ignored, as is the "2-" instance number Windows adds.
NormalizeDeviceName(name) {
    name := RegExReplace(name, "\(\d+-\s*", "(")
    return RegExReplace(StrLower(name), "[^a-z0-9]")
}

DeviceNameMatches(actual, wanted) {
    wanted := NormalizeDeviceName(wanted)
    return wanted != "" && NormalizeDeviceName(actual) = wanted
}

; One step of switching the default playback device through SoundSwitch,
; which moves to the next device on each press of its hotkey. Asked before the
; first press (presses 0) and after each one, with the device Windows reports
; now and the one it reported first: "done" once the wanted device is the
; default, "fail" when nothing is wanted, after 8 presses, or when a press
; brings the first device back (a full cycle, or nothing changing), else
; "press" for another press.
AudioSwitchStep(presses, first, current, wanted) {
    if (wanted = "")
        return "fail"
    if DeviceNameMatches(current, wanted)
        return "done"
    if (presses >= 8 || presses >= 2 && current = first)
        return "fail"
    return "press"
}

; A playback device as Maestro names it: what it is, then which one. Windows
; calls them "<endpoint> (<adapter>)", so the useful name is on a different side
; for each kind: "Headphones (2- SteelSeries Arctis Nova 5)" and "LG ULTRAGEAR
; (NVIDIA High Definition Audio)". The form factor Windows reports says which
; kind it is: 9 a display over HDMI or DisplayPort, 3 headphones, 5 a headset,
; 1 speakers. Anything else keeps Windows' own name.
AudioDeviceLabel(name, formFactor) {
    if !RegExMatch(name, "^(.+?)\s*\((?:\d+-\s*)?(.+)\)$", &parts)
        return name
    switch formFactor {
        case 9: return "Monitor Speaker (" RegExReplace(parts[1], "^\d+-\s*") ")"
        case 3, 5: return "Headphones (" parts[2] ")"
        case 1: return "Speakers (" parts[2] ")"
    }
    return name
}

; What the Headphones field shows for a saved device, and what's saved for what
; the field shows. The saved name stays Windows' own, since that's what a switch
; is checked against. Each passes through a name that isn't a current device.
AudioLabelFromName(devices, saved) {
    for device in devices
        if DeviceNameMatches(device.name, saved) || DeviceNameMatches(device.label, saved)
            return device.label
    return saved
}

AudioNameFromLabel(devices, text) {
    for device in devices
        if (device.label = text)
            return device.name
    return text
}

ValidateDeviceName(name) {
    name := Trim(name)
    if (StrLen(name) > 120 || RegExMatch(name, "[\x00-\x1F|]"))
        throw Error("The headphones device name is too long or contains invalid characters.")
    return name
}

; RetroAchievements credentials from the local secrets file.
ValidateRetroAchievementsUser(user) {
    if !RegExMatch(user, "^[A-Za-z0-9_]{2,32}$")
        throw Error("The RetroAchievements user name in data\secrets.ini is not valid.")
    return user
}

ValidateRetroAchievementsKey(key) {
    if !RegExMatch(key, "^[A-Za-z0-9]{16,64}$")
        throw Error("The RetroAchievements Web API key in data\secrets.ini is not valid.")
    return key
}

; Game ids exchanged with the page: an emulator prefix and an index or ID.
ValidateGameId(id) {
    if !RegExMatch(id, "^(ra:\d{1,5}|ps2:[A-Za-z0-9-]{1,32}|gc:[A-Z0-9]{6}|st:\d{1,10})$")
        throw Error("Invalid game id.")
    return id
}

; ------------------------------------------------------------ The saved game list (2.17.0)
; Start-up shows the list the last build saved in data\games-library.json and
; builds the library later; these keep what's written and what's read in step.

; One game as the page gets it, in the library's list.
GameLibraryItemJson(id, title, emulator, system, seconds, last, count, launchable, installed, cover, coverAngled) {
    return '{"id":' JsonQuote(id) ',"title":' JsonQuote(SubStr(title, 1, 160))
        . ',"emulator":' JsonQuote(emulator) ',"system":' JsonQuote(SubStr(system, 1, 80))
        . ',"seconds":' seconds ',"last":' JsonQuote(last) ',"plays":' count
        . ',"launchable":' (launchable ? "true" : "false")
        . ',"installed":' (installed ? "true" : "false")
        . ',"cover":' (cover ? "true" : "false")
        . ',"coverAngled":' (coverAngled ? "true" : "false") '}'
}

; A saved list's ids and titles, a Map of one to the other, when it's a list
; of GameLibraryItemJson's items and nothing else; "" otherwise, so a file
; changed by hand is never sent to the page.
SavedGameTitles(text) {
    static str := '"(?:[^"\\\x00-\x1F]|\\.)*"'
    static bool := "(?:true|false)"
    static item := 'A)\{"id":"(ra:\d{1,5}|ps2:[A-Za-z0-9-]{1,32}|gc:[A-Z0-9]{6}|st:\d{1,10})","title":(' str
        . '),"emulator":"(?:retroarch|pcsx2|dolphin|steam)","system":' str ',"seconds":\d{1,12},"last":' str
        . ',"plays":\d{1,9},"launchable":' bool ',"installed":' bool ',"cover":' bool ',"coverAngled":' bool '\}'
    size := StrLen(text)
    if (size < 2 || size > 4000000 || SubStr(text, 1, 1) != "[" || SubStr(text, -1) != "]")
        return ""
    titles := Map()
    at := 2
    if (size = 2)
        return titles
    loop {
        if !RegExMatch(text, item, &m, at) || titles.Has(m[1])
            return ""
        titles[m[1]] := JsonUnescape(SubStr(m[2], 2, -1))
        at += m.Len
        next := SubStr(text, at, 1)
        if (next = "]")
            return at = size ? titles : ""
        if (next != ",")
            return ""
        at++
    }
}

; ---- Saved cover references (2.20.0)
; Start-up's covers come from data\games-covers.txt, written with the saved
; list, so none waits for the library's build, which held Maestro for seconds
; at every start. A line a game with a cover: its id, a tab and where the build
; found the cover.

; A cover reference as the build makes it: a PNG or JPEG's full path, or
; "steam:<Steam's folder>|<app id>", found in Steam's cache as it's sent. Only
; a local drive's path, with no "." or ".." in it.
IsSavedCoverRef(ref) {
    static file := '[A-Za-z]:\\(?:[^\\/:*?"<>|\x00-\x1F]+\\)*[^\\/:*?"<>|\x00-\x1F]+'
    if (StrLen(ref) > 600 || RegExMatch(ref, "\\\.{1,2}(?:\\|\||$)"))
        return false
    ; \z, as $ would also end before a carriage return
    return RegExMatch(ref, "i)^" file "\.(?:png|jpe?g)\z") || RegExMatch(ref, "^steam:" file "\|\d{1,10}\z")
}

SavedCoversText(covers) {
    text := ""
    for id, ref in covers
        text .= id "`t" ref "`n"
    return text
}

; The saved references, a Map of id to reference, when every line is one the
; build writes, for a game of the saved list; "" otherwise, so a file changed
; by hand is never read.
ParseSavedCovers(text, titles) {
    if (StrLen(text) > 4000000)
        return ""
    covers := Map()
    for line in StrSplit(text, "`n") {
        if (line = "")
            continue
        parts := StrSplit(line, "`t")
        if (parts.Length != 2 || !titles.Has(parts[1]) || covers.Has(parts[1]) || !IsSavedCoverRef(parts[2]))
            return ""
        covers[parts[1]] := parts[2]
    }
    return covers
}

; The covers the page was sent that no longer fit their game: the game is
; gone, its cover changed, or another game now has its id (RetroArch's are
; numbered in order, so one played for the first time shifts those after it).
StaleCoverIds(sent, current) {
    stale := []
    for id, ref in sent
        if (!current.Has(id) || current[id] != ref)
            stale.Push(id)
    return stale
}

; ---- Game records read before (2.17.0)
; What the last build read from each RetroArch runtime log and Steam app
; manifest, kept in data\games-files.txt, so a build reads only the files whose
; stamp changed: the modified time and size Loop Files gives without opening
; them. Tab-separated, a line a file:
;   Maestro game files 1
;   rt <path> <stamp> <seconds> <last> <count>
;   mf <path> <stamp> <appid> <name> <LastPlayed> <installdir> <SizeOnDisk>
; Read back as a Map of path to a Map of "kind", "stamp" and the fields; a line
; out of place is passed over, and its file read again.
ParseGameFilesCache(text) {
    entries := Map()
    lines := StrSplit(text, "`n", "`r")
    if (lines[1] != "Maestro game files 1")
        return entries
    for line in lines {
        if (A_Index = 1)
            continue
        if (A_Index > 10001)
            break
        f := StrSplit(line, "`t")
        if (f.Length < 3 || f[2] = "" || !RegExMatch(f[3], "^\d{14}/\d{1,15}$"))
            continue
        if (f[1] = "rt" && f.Length = 6 && RegExMatch(f[4], "^\d{1,12}$") && RegExMatch(f[6], "^\d{1,9}$")
            && RegExMatch(f[5], "^(\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d)?$"))
            entries[f[2]] := Map("kind", "rt", "stamp", f[3], "seconds", Integer(f[4]), "last", f[5], "count", Integer(f[6]))
        else if (f[1] = "mf" && f.Length = 8)
            entries[f[2]] := Map("kind", "mf", "stamp", f[3], "appid", f[4], "name", f[5], "LastPlayed", f[6], "installdir", f[7], "SizeOnDisk", f[8])
    }
    return entries
}

; The file ParseGameFilesCache reads; tabs and line breaks in a value become spaces.
GameFilesCacheText(entries) {
    clean := value => RegExReplace(value, "[\t\r\n]", " ")
    text := "Maestro game files 1`n"
    for path, e in entries {
        if (e["kind"] = "rt")
            text .= "rt`t" clean(path) "`t" e["stamp"] "`t" e["seconds"] "`t" clean(e["last"]) "`t" e["count"] "`n"
        else if (e["kind"] = "mf")
            text .= "mf`t" clean(path) "`t" e["stamp"] "`t" clean(e["appid"]) "`t" clean(e["name"]) "`t" clean(e["LastPlayed"])
                . "`t" clean(e["installdir"]) "`t" clean(e["SizeOnDisk"]) "`n"
    }
    return text
}

; A file's record from before, when it's of that kind and its stamp hasn't
; changed; "" when the file must be read.
KnownGameFile(entries, path, kind, stamp) {
    if !entries.Has(path)
        return ""
    entry := entries[path]
    return entry["kind"] = kind && entry["stamp"] = stamp ? entry : ""
}

; A runtime log's record, from ParseRetroArchRuntime's result.
RuntimeGameFile(log, stamp) => Map("kind", "rt", "stamp", stamp, "seconds", log["seconds"], "last", log["last"], "count", log["count"])

; An app manifest's record, from ParseSteamManifest's fields, and those fields
; back from it (only the ones the library uses, and only those it had).
ManifestGameFile(manifest, stamp) {
    entry := Map("kind", "mf", "stamp", stamp)
    for key in ["appid", "name", "LastPlayed", "installdir", "SizeOnDisk"]
        entry[key] := manifest.Has(key) ? manifest[key] : ""
    return entry
}
GameFileManifest(entry) {
    manifest := Map()
    for key in ["appid", "name", "LastPlayed", "installdir", "SizeOnDisk"]
        if (entry[key] != "")
            manifest[key] := entry[key]
    return manifest
}

; ------------------------------------------------------------ Steam (1.7.0)
; Steam's own text files (Valve's KeyValues format), read-only.

; An app manifest (appmanifest_<id>.acf): its top-level "key" "value" pairs.
ParseSteamManifest(text) {
    fields := Map()
    if (StrLen(text) > 200000)
        return fields
    position := 1
    while (position := RegExMatch(text, '"([A-Za-z0-9_]{1,40})"[ \t]+"((?:[^"\\\r\n]|\\.)*+)"', &m, position)) {
        position += m.Len
        if !fields.Has(m[1])
            fields[m[1]] := StrReplace(m[2], "\\", "\")
    }
    return fields
}

; steamapps\libraryfolders.vdf: the library folders ("path" entries).
ParseSteamLibraryFolders(text) {
    folders := []
    position := 1
    while (position := RegExMatch(text, '"path"[ \t]+"((?:[^"\\\r\n]|\\.)*+)"', &m, position)) {
        position += m.Len
        path := StrReplace(m[1], "\\", "\")
        if RegExMatch(path, "i)^[A-Z]:\\") && folders.Length < 32
            folders.Push(path)
    }
    return folders
}

; userdata\<account>\config\localconfig.vdf: play time (minutes) and last
; played (Unix time) per app, from UserLocalConfigStore > Software > Valve >
; Steam > apps > <appid>. A small tokenizer tracks the key path, so nested
; blocks inside an app don't confuse it.
ParseSteamPlaytime(text) {
    apps := Map()
    if (StrLen(text) > 20000000)
        return apps
    stack := []
    pending := ""
    hasPending := false
    position := 1
    length := StrLen(text)
    while (position <= length) {
        if !RegExMatch(text, '\G\s*+(?:"((?:[^"\\]|\\.)*+)"|(\{)|(\}))', &m, position)
            break
        position += m.Len
        if (m[2] != "") {                       ; {
            stack.Push(hasPending ? pending : "")
            hasPending := false
            if (stack.Length > 64)
                break
        } else if (m[3] != "") {                ; }
            if stack.Length
                stack.Pop()
            hasPending := false
        } else if !hasPending {                 ; a key
            pending := m[1]
            hasPending := true
        } else {                                ; its value
            hasPending := false
            depth := stack.Length
            if (depth >= 3 && stack[depth - 1] = "apps" && stack[depth - 2] = "Steam"
                && RegExMatch(stack[depth], "^\d{1,10}$")
                && (pending = "Playtime" || pending = "LastPlayed") && RegExMatch(m[1], "^\d{1,12}$")) {
                id := stack[depth]
                if !apps.Has(id)
                    apps[id] := Map("minutes", 0, "last", 0)
                apps[id][pending = "Playtime" ? "minutes" : "last"] := Integer(m[1])
            }
        }
    }
    return apps
}

; Steam's support packages are not games.
IsSteamTool(name) {
    return RegExMatch(name, "i)^(Steamworks Common Redistributables|Steam Linux Runtime|Proton|SteamVR)")
}

; ------------------------------------------------------------ controllers (1.7.0)

; "VVVV:PPPP" (uppercase hex) identifies a controller model.
ControllerKey(vid, pid) {
    return Format("{:04X}:{:04X}", vid & 0xFFFF, pid & 0xFFFF)
}

ValidateControllerKey(key) {
    if !RegExMatch(key, "^[0-9A-F]{4}:[0-9A-F]{4}$")
        throw Error("Invalid controller.")
    return key
}

; The mode a controller presents itself in, from its vendor and product IDs.
ControllerMode(vid, pid) {
    vid &= 0xFFFF, pid &= 0xFFFF
    if (vid = 0x045E)
        return "X-input"
    if (vid = 0x057E)
        return "Switch"
    if (vid = 0x054C)
        return "PlayStation"
    if (vid = 0x2DC8)
        return "D-input"
    return "DirectInput"
}

; Wireless receivers name themselves ("8BitDo Pro 3 Receiver", "... Adapter").
IsReceiverName(name) {
    return RegExMatch(name, "i)\b(receiver|adapter|dongle)\b") > 0
}

; A readable default name when Windows has none worth showing.
ControllerMaker(vid) {
    static makers := Map(0x045E, "Xbox-compatible controller", 0x057E, "Switch-compatible controller",
        0x054C, "PlayStation-compatible controller", 0x2DC8, "8BitDo controller")
    return makers.Has(vid & 0xFFFF) ? makers[vid & 0xFFFF] : "Game controller"
}

; Names given in ASCS also go to Windows' per-user game controller name, so
; they are kept short and plain.
ValidateControllerName(name) {
    name := Trim(name)
    if (StrLen(name) > 48 || RegExMatch(name, "[\x00-\x1F\x7F|\\<>]"))
        throw Error("Controller names are limited to 48 characters, without | \ < or >.")
    return name
}

; How a device with these Windows instance IDs (under Enum\HID) is connected:
; Bluetooth HID devices carry the HID service UUID or a BLE prefix.
HidConnection(instanceKey) {
    if RegExMatch(instanceKey, "i)^\{00001124-0000-1000-8000-00805f9b34fb\}|^\{00001812-0000-1000-8000-00805f9b34fb\}")
        return "Bluetooth"
    return "USB"
}

; The vendor and product IDs in a key under Enum\HID or Enum\USB, as Map(vid, pid).
HidKeyIds(instanceKey) {
    if RegExMatch(instanceKey, "i)VID&[0-9A-F]{2,4}([0-9A-F]{4})_PID&([0-9A-F]{4})", &m)
        || RegExMatch(instanceKey, "i)VID_([0-9A-F]{4})&PID_([0-9A-F]{4})", &m)
        return Map("vid", Integer("0x" m[1]), "pid", Integer("0x" m[2]))
    return 0
}

; Steam's appcache\appinfo.vdf (binary, formats v28 and v29), or since Steam's
; November 2026 client one of its shards, appcache\appinfo\appinfo_XX.vdf
; (format 0x2A): the names of the apps in "wanted" (a Map of app id strings),
; read from each app's appinfo > common > name. Other apps are skipped by their
; recorded size, so only the wanted entries are walked. Everything is
; bounds-checked; a damaged file just yields fewer names.
ParseSteamAppNames(buffer, size, wanted) {
    names := Map()
    if (size < 16 || size > 400000000)
        return names
    magic := NumGet(buffer, 0, "UInt")
    if (magic = 0x0756442A)
        return ParseSteamAppShardNames(buffer, size, wanted)
    if (magic != 0x07564429 && magic != 0x07564428)
        return names
    v29 := magic = 0x07564429
    nameKey := -1, commonKey := -1, entriesEnd := size, position := 8
    if v29 {
        tableOffset := NumGet(buffer, 8, "Int64")
        if (tableOffset < 16 || tableOffset + 4 > size)
            return names
        entriesEnd := tableOffset
        count := NumGet(buffer, tableOffset, "UInt")
        cursor := tableOffset + 4
        Loop Min(count, 1000000) {
            text := ReadCString(buffer, size, &cursor)
            if (text = "")
                break
            if (text == "name")
                nameKey := A_Index - 1
            else if (text == "common")
                commonKey := A_Index - 1
            if (nameKey >= 0 && commonKey >= 0)
                break
        }
        if (nameKey < 0 || commonKey < 0)
            return names
        position := 16
    }
    while (position + 8 <= entriesEnd) {
        appid := NumGet(buffer, position, "UInt")
        length := NumGet(buffer, position + 4, "UInt")
        if (appid = 0 || position + 8 + length > entriesEnd)
            break
        if wanted.Has(String(appid)) && length > 60 {
            name := SteamCommonName(buffer, position + 8 + 60, position + 8 + length, v29, nameKey, commonKey)
            if (name != "")
                names[String(appid)] := SubStr(name, 1, 160)
        }
        position += 8 + length
    }
    return names
}

; One shard of the 0x2A format: a 44-byte header (magic, universe, shard,
; shard count, app count, index size, string count, string table size, data
; size, two CRCs), then the index (per app: id, data offset, data size, summary
; size, and the summary), the string table, and the data (per app: a 20-byte
; hash, then binary KeyValues whose keys index the string table, as in v29).
ParseSteamAppShardNames(buffer, size, wanted) {
    names := Map()
    if (size < 44)
        return names
    appCount := NumGet(buffer, 16, "UInt"), indexSize := NumGet(buffer, 20, "UInt")
    stringCount := NumGet(buffer, 24, "UInt"), tableSize := NumGet(buffer, 28, "UInt")
    dataSize := NumGet(buffer, 32, "UInt")
    tableStart := 44 + indexSize, dataStart := tableStart + tableSize, dataEnd := dataStart + dataSize
    if (dataEnd > size)
        return names
    nameKey := -1, commonKey := -1, cursor := tableStart
    Loop Min(stringCount, 1000000) {
        text := ReadCString(buffer, dataStart, &cursor)
        if (text = "")
            break
        if (text == "name")
            nameKey := A_Index - 1
        else if (text == "common")
            commonKey := A_Index - 1
        if (nameKey >= 0 && commonKey >= 0)
            break
    }
    if (nameKey < 0 || commonKey < 0)
        return names
    position := 44
    Loop Min(appCount, 1000000) {
        if (position + 16 > tableStart)
            break
        appid := NumGet(buffer, position, "UInt")
        start := dataStart + NumGet(buffer, position + 4, "UInt")
        length := NumGet(buffer, position + 8, "UInt")
        position += 16 + NumGet(buffer, position + 12, "UInt")
        if (!wanted.Has(String(appid)) || length <= 20 || start + length > dataEnd)
            continue
        name := SteamCommonName(buffer, start + 20, start + length, true, nameKey, commonKey)
        if (name != "")
            names[String(appid)] := SubStr(name, 1, 160)
    }
    return names
}

; The shard an app's record is kept in, as its file's two hex digits: the low
; byte of MurmurHash3's 32-bit finalizer of the app id.
SteamAppInfoShard(appid) {
    h := Integer(appid) & 0xFFFFFFFF
    h ^= h >> 16
    h := (h * 0x85EBCA6B) & 0xFFFFFFFF
    h ^= h >> 13
    h := (h * 0xC2B2AE35) & 0xFFFFFFFF
    h ^= h >> 16
    return Format("{:02x}", h & 0xFF)
}

; A null-terminated UTF-8 string at cursor (moved past it); "" if none.
ReadCString(buffer, limit, &cursor) {
    start := cursor
    while (cursor < limit && NumGet(buffer, cursor, "UChar") != 0)
        cursor++
    if (cursor >= limit)
        return ""
    text := cursor > start ? StrGet(buffer.Ptr + start, cursor - start, "UTF-8") : ""
    cursor++
    return text
}

; Walks one app's binary KeyValues for common > name.
SteamCommonName(buffer, position, limit, v29, nameKey, commonKey) {
    path := []
    Loop 100000 {
        if (position >= limit)
            return ""
        kind := NumGet(buffer, position, "UChar"), position++
        if (kind = 0x08) {
            if !path.Length
                return ""
            path.Pop()
            continue
        }
        if v29 {
            if (position + 4 > limit)
                return ""
            key := NumGet(buffer, position, "Int"), position += 4
            isName := key = nameKey, isCommon := key = commonKey
        } else {
            keyText := ReadCString(buffer, limit, &position)
            isName := keyText == "name", isCommon := keyText == "common"
        }
        switch kind {
            case 0x00:
                path.Push(isCommon)
                if (path.Length > 64)
                    return ""
            case 0x01:
                value := ReadCString(buffer, limit, &position)
                if (isName && path.Length && path[path.Length])
                    return value
            case 0x02, 0x03, 0x04, 0x06:
                position += 4
            case 0x07, 0x0A:
                position += 8
            default:
                return ""
        }
    }
    return ""
}

; ------------------------------------------------------------ Steam achievements (2.22.0)
; Steam keeps each game's achievements in appcache\stats, in binary KeyValues:
; UserGameStatsSchema_<app>.bin lists them (a name and description in each
; language, which are hidden, their icons' file names, and for some the stat
; that counts toward one), and UserGameStats_<account>_<app>.bin says which
; are unlocked (a bit each in a stat's "data") and when (its AchievementTimes,
; Unix seconds). Each entry is a type byte and a null-terminated key, then its
; value; 0x00 opens a table, and 0x08 (0x0B in some files) closes one.

; ReadCString's string, read natively: StrGet stops at the NUL, and the bytes
; it took must end on that NUL with nothing replaced, else (bytes that aren't
; UTF-8) ReadCString reads it a byte at a time. On Steam's largest schema here
; (1.3 MB) a walk took 78 ms this way and 250 ms with ReadCString.
ReadCStringFast(data, limit, &cursor) {
    if (cursor >= limit)
        return ""
    text := StrGet(data.Ptr + cursor, limit - cursor, "UTF-8")
    ending := cursor + StrPut(text, "UTF-8") - 1
    if (ending < limit && NumGet(data, ending, "UChar") = 0 && !InStr(text, Chr(0xFFFD))) {
        cursor := ending + 1
        return text
    }
    return ReadCString(data, limit, &cursor)
}

; Reads binary KeyValues a slice at a time, so a large file never holds the
; thread: Read(entries) takes up to that many entries and returns true once the
; file is read, or found damaged (.damaged, and the tree left empty: a type it
; doesn't know, a string or number running past the end, tables 64 deep, more
; than maxEntries entries, or a table still open at the end). Tables are Maps,
; whose keys are case-sensitive as Steam's are; numbers are integers, or
; floats for type 0x03.
class SteamKvReader {
    __New(data, size, maxEntries := 1000000) {
        this.data := data, this.size := Min(size, data.Size), this.position := 0
        this.root := Map(), this.tables := [this.root]
        this.entries := 0, this.maxEntries := maxEntries
        this.done := false, this.damaged := false
    }

    Read(budget) {
        if this.done
            return true
        data := this.data, size := this.size, position := this.position, tables := this.tables
        Loop budget {
            if (position >= size)
                return this.Finish(tables.Length > 1)
            kind := NumGet(data, position, "UChar"), position++
            if (kind = 0x08 || kind = 0x0B) {
                if (tables.Length = 1)
                    return this.Finish(false)
                tables.Pop()
                continue
            }
            start := position
            key := ReadCStringFast(data, size, &position)
            if (position <= start || NumGet(data, position - 1, "UChar") != 0)
                return this.Finish(true)
            this.entries += 1
            if (this.entries > this.maxEntries)
                return this.Finish(true)
            table := tables[tables.Length]
            switch kind {
                case 0x00:
                    if (tables.Length >= 64)
                        return this.Finish(true)
                    inner := Map()
                    table[key] := inner
                    tables.Push(inner)
                case 0x01:
                    start := position
                    value := ReadCStringFast(data, size, &position)
                    if (position <= start || NumGet(data, position - 1, "UChar") != 0)
                        return this.Finish(true)
                    table[key] := value
                case 0x02, 0x04, 0x06:
                    if (position + 4 > size)
                        return this.Finish(true)
                    table[key] := NumGet(data, position, "Int"), position += 4
                case 0x03:
                    if (position + 4 > size)
                        return this.Finish(true)
                    table[key] := NumGet(data, position, "Float"), position += 4
                case 0x07, 0x0A:
                    if (position + 8 > size)
                        return this.Finish(true)
                    table[key] := NumGet(data, position, "Int64"), position += 8
                default:
                    return this.Finish(true)
            }
        }
        this.position := position
        return false
    }

    Finish(damaged) {
        this.done := true, this.damaged := damaged, this.data := 0
        if damaged
            this.root := Map()
        return true
    }
}

; A table's keys that are numbers (stat ids, bits), in numeric order.
SteamKvNumbered(table) {
    keys := ""
    for key in table
        if RegExMatch(key, "^\d{1,9}$")
            keys .= (keys = "" ? "" : "`n") key
    return keys = "" ? [] : StrSplit(Sort(keys, "N"), "`n")
}

; A schema's text as one line: the English, else the first language it has.
SteamKvText(value, cap) {
    if (value is Map) {
        found := ""
        if (value.Has("english") && !IsObject(value["english"]))
            found := value["english"]
        else
            for language, text in value
                if (!IsObject(text) && text != "") {
                    found := text
                    break
                }
        value := found
    }
    if IsObject(value)
        return ""
    return SubStr(Trim(RegExReplace(String(value), "[\x00-\x1F\x7F]+", " ")), 1, cap)
}

; An icon is kept only as a plain file name (40 hex digits, or a name of
; letters, digits, _ and -, as Valve's older games have), never a path.
SteamIconName(display, field) {
    name := display.Has(field) && !IsObject(display[field]) ? String(display[field]) : ""
    return RegExMatch(name, "i)^[0-9a-z_-]{1,96}\.jpg$") ? name : ""
}

; The stat an achievement counts toward and the count it needs (min_val to
; max_val), or 0; the stat is one of the game's own, by its name.
SteamAchievementProgress(entry, counters) {
    if !(entry.Has("progress") && entry["progress"] is Map)
        return 0
    progress := entry["progress"]
    value := progress.Has("value") && progress["value"] is Map ? progress["value"] : Map()
    operation := value.Has("operation") && !IsObject(value["operation"]) ? String(value["operation"]) : ""
    stat := value.Has("operand1") && !IsObject(value["operand1"]) ? String(value["operand1"]) : ""
    low := progress.Has("min_val") && IsInteger(progress["min_val"]) ? Integer(progress["min_val"]) : 0
    high := progress.Has("max_val") && IsInteger(progress["max_val"]) ? Integer(progress["max_val"]) : 0
    if (operation != "statvalue" || !counters.Has(stat) || high <= low || high - low > 1000000000)
        return 0
    return Map("stat", Integer(counters[stat]), "min", low, "max", high)
}

; A game's achievements from its schema's tree, in Steam's order (by stat, then
; bit): Map(title, achievements), each a Map of stat, bit, key (its API name),
; name, desc, hidden, icon, gray (its locked icon) and progress (0, or what
; SteamAchievementProgress gives).
SteamSchemaAchievements(root, appid) {
    result := Map("title", "", "achievements", [])
    appid := String(appid)
    game := root.Has(appid) ? root[appid] : 0
    if !(game is Map)
        return result
    if game.Has("gamename")
        result["title"] := SteamKvText(game["gamename"], 160)
    stats := game.Has("stats") && game["stats"] is Map ? game["stats"] : Map()
    counters := Map()
    for id, stat in stats
        if (stat is Map && !stat.Has("bits") && stat.Has("name") && !IsObject(stat["name"]) && RegExMatch(id, "^\d{1,9}$"))
            counters[String(stat["name"])] := id
    seen := Map(), list := result["achievements"]
    for id in SteamKvNumbered(stats) {
        stat := stats[id]
        if !(stat is Map && stat.Has("bits") && stat["bits"] is Map)
            continue
        bits := stat["bits"]
        for key in SteamKvNumbered(bits) {
            entry := bits[key]
            if !(entry is Map)
                continue
            bit := entry.Has("bit") && IsInteger(entry["bit"]) ? Integer(entry["bit"]) : Integer(key)
            if (bit < 0 || bit > 31 || seen.Has(id ":" bit))
                continue
            seen[id ":" bit] := true
            display := entry.Has("display") && entry["display"] is Map ? entry["display"] : Map()
            hidden := display.Has("hidden") && !IsObject(display["hidden"]) ? display["hidden"] : 0
            item := Map("stat", Integer(id), "bit", bit,
                "key", entry.Has("name") ? SteamKvText(entry["name"], 128) : "",
                "name", display.Has("name") ? SteamKvText(display["name"], 160) : "",
                "desc", display.Has("desc") ? SteamKvText(display["desc"], 400) : "",
                "hidden", IsInteger(hidden) && Integer(hidden) = 1,
                "icon", SteamIconName(display, "icon"), "gray", SteamIconName(display, "icon_gray"),
                "progress", SteamAchievementProgress(entry, counters))
            if (item["name"] = "")
                item["name"] := item["key"] != "" ? item["key"] : "Achievement " (list.Length + 1)
            list.Push(item)
            if (list.Length >= 5000)
                return result
        }
    }
    return result
}

; A game's stats from its unlocks file's tree: Map(stat id -> Map(data, times)),
; where data is the stat's value (for achievements, a bit each) and times maps
; a bit to when it was unlocked.
SteamUserStats(root) {
    stats := Map()
    cache := root.Has("cache") && root["cache"] is Map ? root["cache"] : Map()
    for id, block in cache {
        if !(block is Map && RegExMatch(id, "^\d{1,9}$") && block.Has("data") && IsInteger(block["data"]))
            continue
        times := Map()
        if (block.Has("AchievementTimes") && block["AchievementTimes"] is Map)
            for bit, at in block["AchievementTimes"]
                if (RegExMatch(bit, "^\d{1,2}$") && IsInteger(at) && at > 0)
                    times[Integer(bit)] := Integer(at)
        stats[id] := Map("data", Integer(block["data"]), "times", times)
    }
    return stats
}

; The schema's achievements with what's unlocked: each gains unlocked, time
; (0 when Steam kept none) and now (for one counted toward, its count so far,
; from 0 to max - min). Returns Map(title, possible, unlocked, newest,
; achievements).
SteamAchievementsWithUnlocks(schema, stats) {
    unlocked := 0, newest := 0
    for item in schema["achievements"] {
        block := stats.Has(String(item["stat"])) ? stats[String(item["stat"])] : 0
        on := IsObject(block) && (((block["data"] & 0xFFFFFFFF) >> item["bit"]) & 1)
        item["unlocked"] := on ? true : false
        item["time"] := on && block["times"].Has(item["bit"]) ? block["times"][item["bit"]] : 0
        item["now"] := 0
        if IsObject(item["progress"]) {
            counter := stats.Has(String(item["progress"]["stat"])) ? stats[String(item["progress"]["stat"])]["data"] : 0
            item["now"] := Max(0, Min(counter, item["progress"]["max"]) - item["progress"]["min"])
        }
        if on {
            unlocked++
            newest := Max(newest, item["time"])
        }
    }
    return Map("title", schema["title"], "possible", schema["achievements"].Length, "unlocked", unlocked,
        "newest", newest, "achievements", schema["achievements"])
}

; The newest of the unlocked achievements, newest first: at most `count`.
SteamNewestUnlocks(achievements, count) {
    lines := ""
    for index, item in achievements
        if (item["unlocked"] && item["time"] > 0)
            lines .= (lines = "" ? "" : "`n") Format("{:012d}|{:05d}", item["time"], index)
    newest := []
    if (lines = "")
        return newest
    for line in StrSplit(Sort(lines, "R"), "`n") {
        newest.Push(achievements[Integer(SubStr(line, 14))])
        if (newest.Length >= count)
            break
    }
    return newest
}

; data\steam-achievements.txt: what Maestro last read of each Steam game's
; achievements, so only a game whose files changed is read again. A header
; with the account, then for each game, by its app id:
;   game, app, schema's stamp, unlocks' stamp, possible, unlocked, newest
;   unlock, app, time, icon (or -), name: its newest unlocks, at most 12
; tab-separated. Read back line by line; a line that doesn't fit is left out.
SteamAchievementsText(account, games) {
    text := "maestro steam achievements 1`t" account "`n"
    for app, game in games {
        text .= "game`t" app "`t" game["schemaStamp"] "`t" game["userStamp"] "`t" game["possible"] "`t" game["unlocked"] "`t" game["newest"] "`n"
        for unlock in game["recent"]
            text .= "unlock`t" app "`t" unlock["time"] "`t" (unlock["icon"] = "" ? "-" : unlock["icon"]) "`t" unlock["name"] "`n"
    }
    return text
}

ParseSteamAchievementsText(text, account) {
    games := Map()
    lines := StrSplit(text, "`n", "`r")
    if (!lines.Length || lines[1] !== "maestro steam achievements 1`t" account)
        return games
    for line in lines {
        if (A_Index = 1 || line = "")
            continue
        field := StrSplit(line, "`t")
        if (field[1] == "game" && field.Length = 7 && RegExMatch(field[2], "^\d{1,10}$")
            && SteamStampValid(field[3]) && SteamStampValid(field[4]) && RegExMatch(field[5], "^\d{1,4}$")
            && RegExMatch(field[6], "^\d{1,4}$") && RegExMatch(field[7], "^\d{1,10}$")
            && Integer(field[6]) <= Integer(field[5]) && games.Count < 5000)
            games[field[2]] := Map("schemaStamp", field[3], "userStamp", field[4], "possible", Integer(field[5]),
                "unlocked", Integer(field[6]), "newest", Integer(field[7]), "recent", [])
        else if (field[1] == "unlock" && field.Length = 5 && games.Has(field[2]) && RegExMatch(field[3], "^\d{1,10}$")
            && (field[4] == "-" || RegExMatch(field[4], "i)^[0-9a-z_-]{1,96}\.jpg$"))
            && field[5] != "" && StrLen(field[5]) <= 160 && games[field[2]]["recent"].Length < 12)
            games[field[2]]["recent"].Push(Map("time", Integer(field[3]), "icon", field[4] == "-" ? "" : field[4], "name", field[5]))
    }
    return games
}

; A file's stamp as FileStamp makes it (modified time / size), or "missing".
SteamStampValid(stamp) => stamp == "missing" || RegExMatch(stamp, "^\d{14}/\d{1,12}$")

; The page's summary: each game with achievements, by its library id, as
; [possible, unlocked, newest unlock], and the newest unlocks of all, newest
; first (at most 12), as [id, time, name, icon].
SteamAchievementsJson(games, checkedAt) {
    list := "", events := ""
    for app, game in games {
        if !game["possible"]
            continue
        list .= (list = "" ? "" : ",") JsonQuote("st:" app) ":[" game["possible"] "," game["unlocked"] "," game["newest"] "]"
        for index, unlock in game["recent"]
            events .= (events = "" ? "" : "`n") Format("{:012d}|{}|{}", unlock["time"], app, index)
    }
    recent := ""
    if (events != "")
        for line in StrSplit(Sort(events, "R"), "`n") {
            part := StrSplit(line, "|")
            unlock := games[part[2]]["recent"][Integer(part[3])]
            recent .= (recent = "" ? "" : ",") "[" JsonQuote("st:" part[2]) "," unlock["time"] "," JsonQuote(unlock["name"]) "," JsonQuote(unlock["icon"]) "]"
            if (A_Index >= 12)
                break
        }
    return '{"type":"steamAchievements","state":"ok","games":{' list '},"recent":[' recent '],"at":' checkedAt '}'
}

; One game's list for the page: each achievement in Steam's order, and for one
; counted toward, [its count so far, the count it needs].
SteamGameJson(app, game, updated) {
    items := ""
    for item in game["achievements"]
        items .= (items = "" ? "" : ",") '{"key":' JsonQuote(item["key"]) ',"name":' JsonQuote(item["name"])
            . ',"desc":' JsonQuote(item["desc"]) ',"hidden":' (item["hidden"] ? "true" : "false")
            . ',"icon":' JsonQuote(item["icon"]) ',"gray":' JsonQuote(item["gray"])
            . ',"unlocked":' (item["unlocked"] ? "true" : "false") ',"time":' item["time"]
            . (IsObject(item["progress"]) ? ',"progress":[' item["now"] "," (item["progress"]["max"] - item["progress"]["min"]) "]" : "") "}"
    return '{"type":"steamGame","id":' JsonQuote("st:" app) ',"title":' JsonQuote(game["title"]) ',"updated":' updated
        . ',"achievements":[' items ']}'
}

; Steam achievement icons by token: "s:<app id>/<file>", the file as the game's
; schema names it (SteamIconName's rule). Returns Map(url, file); the address is
; always built here, on Steam's image server, and the cache file name from the
; app id and the file. Steam's older address (cdn.akamai.steamstatic.com/
; steamcommunity/public/images/apps/) lacks newer games' icons; this one has
; every icon tried, old names and new (2026-12-22).
SteamAchievementImage(token) {
    if RegExMatch(token, "i)^s:([1-9]\d{0,9})/([0-9a-z_-]{1,96}\.jpg)$", &m)
        return Map("url", "https://shared.akamai.steamstatic.com/community_assets/images/apps/" m[1] "/" m[2], "file", m[1] "-" m[2])
    throw Error("Invalid Steam achievement icon.")
}

; Only files named as Maestro names Steam's icons are counted, trimmed or cleared.
IsSteamImageCacheFile(name) {
    return RegExMatch(name, "i)^[1-9]\d{0,9}-[0-9a-z_-]{1,96}\.jpg(\.tmp)?$") > 0
}

; RetroAchievements images by token: "b:<digits>" is a badge, "i:<digits>" a
; game icon, "u:<name>" a user's picture. Returns Map(url, file); the address is
; always built here, on media.retroachievements.org, and the cache file name
; from the digits or the checked name.
RetroAchievementsImage(token) {
    if RegExMatch(token, "^b:(\d{1,8})$", &m)
        return Map("url", "https://media.retroachievements.org/Badge/" m[1] ".png", "file", "b-" m[1] ".png")
    if RegExMatch(token, "^i:(\d{1,8})$", &m)
        return Map("url", "https://media.retroachievements.org/Images/" m[1] ".png", "file", "i-" m[1] ".png")
    if RegExMatch(token, "^u:([A-Za-z0-9_]{1,32})$", &m)
        return Map("url", "https://media.retroachievements.org/UserPic/" m[1] ".png", "file", "u-" m[1] ".png")
    throw Error("Invalid RetroAchievements image.")
}

; ---- Sounds (1.8.0)

; How a library file is played: "web" (decoded in the page), "windows"
; (Windows plays it: MIDI and WMA), or "" (not listed: raw data, text...).
SoundKind(ext) {
    ext := StrLower(ext)
    if (ext = "wav" || ext = "m4a" || ext = "mp3" || ext = "ogg" || ext = "flac")
        return "web"
    if (ext = "mid" || ext = "midi" || ext = "wma")
        return "windows"
    return ""
}

; A library version folder, "(1998) Windows 98", as year and label. Folders
; without a year (your own) get year 0 and their name.
ParseSoundEra(folder) {
    if RegExMatch(folder, "^\((\d{4})\)\s*(.+)$", &m)
        return Map("year", Integer(m[1]), "label", Trim(m[2]))
    return Map("year", 0, "label", folder)
}

; A WAV header's length in seconds (from the data size and byte rate, so it
; works for ADPCM too); 0 if it isn't a WAV or the header can't be read.
WavSeconds(buf, size) {
    if (size < 44 || StrGet(buf, 4, "CP0") != "RIFF" || StrGet(buf.Ptr + 8, 4, "CP0") != "WAVE")
        return 0
    offset := 12, byteRate := 0
    while (offset + 8 <= size) {
        id := StrGet(buf.Ptr + offset, 4, "CP0")
        chunk := NumGet(buf, offset + 4, "UInt")
        if (id = "fmt " && offset + 16 <= size)
            byteRate := NumGet(buf, offset + 16, "UInt")
        else if (id == "data")
            return byteRate ? Round(chunk / byteRate, 2) : 0
        offset += 8 + chunk + Mod(chunk, 2)
    }
    return 0
}

; The sound library folder: an existing folder, not a drive root, the
; Windows folder or a user's profile folder itself (ASCS sends the page only
; files it has indexed as sounds, but the library should still be a folder
; of sounds).
ValidateSoundLibrary(path) {
    path := RTrim(Trim(path), "\")
    if (path = "" || !RegExMatch(path, "i)^[A-Z]:\\.+") || InStr(path, ".."))
        throw Error("Choose a folder such as C:\Sounds\all-windows-sounds-main.")
    if RegExMatch(path, "i)^[A-Z]:\\(Windows|Users(\\[^\\]+)?|Program Files( \(x86\))?|ProgramData)$")
        throw Error("Choose a folder of sounds, not a system or profile folder.")
    return path
}

; ---- Custom Sounds (2.2.0)
; A second folder of sounds beside the library (C:\Sounds\!windows by default), for
; sounds that aren't Windows'. Its sounds' ids are "*\" and their path inside it:
; "*" can't be in a Windows path, so they never meet the library's, which are
; their path inside the library.
SoundIdForPath(path, library, custom) {
    if (path = "")
        return ""
    if (library != "" && InStr(path, library "\") = 1)
        return SubStr(path, StrLen(library) + 2)
    if (custom != "" && InStr(path, custom "\") = 1)
        return "*\" SubStr(path, StrLen(custom) + 2)
    return ""
}

; True when one folder is the other or inside it: their sounds would be listed
; twice, so the custom folder is then left out.
SoundFoldersOverlap(a, b) {
    a := RTrim(a, "\") "\", b := RTrim(b, "\") "\"
    return InStr(a, b) = 1 || InStr(b, a) = 1
}

; The name of a leveled copy: "CHIMES (-7.6 dB).wav". Characters a file
; name or an INI key can't hold are dropped (1.8.1: also = [ ] ;).
LeveledSoundName(stem, gainDb) {
    stem := Trim(RegExReplace(stem, '[<>:"/\\|?*=\[\];\x00-\x1F]', ""))
    return SubStr(stem = "" ? "Sound" : stem, 1, 120) " (" Format("{:+.1f}", gainDb) " dB).wav"
}

; Windows sound events ASCS may set (HKCU\AppEvents\Schemes\Apps\<app>\
; <event>\.Current). Only these, and only to WAV files in the sound library.
WindowsSoundEvents() {
    ; Logon, logoff and exit are left out: Windows 11 doesn't play them (the
    ; sign-in and shutdown scripts in C:\Scripts do that job).
    static events := [
        [".Default", "WindowsUnlock", "Windows Unlock"],
        [".Default", ".Default", "Default Beep"],
        [".Default", "SystemAsterisk", "Asterisk"],
        [".Default", "SystemExclamation", "Exclamation"],
        [".Default", "SystemHand", "Critical Stop"],
        [".Default", "SystemQuestion", "Question"],
        [".Default", "SystemNotification", "System Notification"],
        [".Default", "Notification.Default", "Notification"],
        [".Default", "Notification.Reminder", "Calendar Reminder"],
        [".Default", "MailBeep", "Desktop Mail Notification"],
        [".Default", "DeviceConnect", "Device Connect"],
        [".Default", "DeviceDisconnect", "Device Disconnect"],
        [".Default", "DeviceFail", "Device Failed to Connect"],
        [".Default", "WindowsUAC", "User Account Control"],
        [".Default", "LowBatteryAlarm", "Low Battery Alarm"],
        [".Default", "CriticalBatteryAlarm", "Critical Battery Alarm"],
        ["Explorer", "EmptyRecycleBin", "Empty Recycle Bin"],
        ["Explorer", "Navigating", "Start Navigation"],
        ["Explorer", "BlockedPopup", "Blocked Pop-up Window"]
    ]
    return events
}

; Looks up an allowlisted event by "app/event"; throws for anything else.
WindowsSoundEvent(key) {
    for event in WindowsSoundEvents()
        if (event[1] "/" event[2] == key)
            return event
    throw Error("That Windows sound can't be changed from ASCS.")
}

; A sound in use, as the notification level board names it (1.8.0):
; "windows:<app/event>" (one of WindowsSoundEvents) or "ascs:show|hide|
; reminder". Returns [kind, name]; anything else is refused, so the page can
; only ever ask for the file a known event or ASCS sound already plays.
; Maestro's own sounds, by kind, with what the page and notices call them
; (the timer's since 2.0.0).
AscsSoundLabels() => Map("start", "Maestro start", "show", "Maestro show", "hide", "Maestro hide", "reminder", "Calendar reminder", "timer", "Timer")

ParseInUseKey(key) {
    if RegExMatch(key, "^windows:(.{1,80})$", &match) {
        WindowsSoundEvent(match[1])
        return ["windows", match[1]]
    }
    if RegExMatch(key, "^ascs:(show|hide|reminder|timer)$", &match)
        return ["ascs", match[1]]
    if RegExMatch(key, "^startup:([1-8]|shutdown|add)$", &match)      ; 1.8.1
        return ["startup", match[1]]
    throw Error("That isn't a sound in use.")
}

; A Windows sound value as a full path: event values are sometimes a bare
; file name, which Windows looks for in its Media folder.
ResolveSoundPath(value, windowsDir) {
    value := Trim(value)
    if (value = "")
        return ""
    if RegExMatch(value, "^[A-Za-z]:\\|^\\\\")
        return value
    if !InStr(value, "\")
        return windowsDir "\Media\" value
    return ""
}

; The gain sent with a leveled copy: up to two digits of dB, either sign, with at
; most two decimals.
ValidateLeveledGain(text) {
    if !RegExMatch(text, "^-?\d{1,2}(\.\d{1,2})?$")
        throw Error("The leveled copy was malformed.")
    return Float(text)
}

; ---- Calendar (1.8.0)
; The page asks for calendar operations; Maestro turns each into exactly one
; CalDAV request to the local Radicale server, from validated ids only, so the
; page can't reach any other path or method (and never sees the password).

; 2.14.1: the password goes only to Maestro's own server. A process is that
; server when its command line names Maestro's config as StartCalendarServer
; passes it, quoted: a longer path that begins the same way doesn't count, nor
; does a process Windows won't describe (another account's reads as "").
IsOwnCalendarServer(commandLine, config) {
    return config != "" && InStr(commandLine, '--config "' config '"') > 0
}

; Whether the calendar's port is held by Maestro's own server alone. `listeners`
; are the processes listening on it, `known` the one already found to be
; Maestro's (0 for none), and `commandLine` gives a process's command line; it's
; asked only about a listener not already known, since that lookup is slow.
CalendarListenerIsOwn(listeners, known, commandLine, config) {
    if (listeners.Length != 1)
        return false
    return (known && listeners[1] = known) || IsOwnCalendarServer(commandLine(listeners[1]), config)
}

; Letters, digits and dashes, so an id names only a folder of its own; capitals
; since 2.18.0, as an iPhone names the calendars it makes (Radicale refuses a
; name that differs from a folder's only in case). Not a device name (NUL, CON),
; which Windows doesn't keep as a folder.
ValidateCalendarId(id) {
    if !RegExMatch(id, "^[A-Za-z0-9][A-Za-z0-9-]{0,47}$") || RegExMatch(id, "i)^(con|prn|aux|nul|com[1-9]|lpt[1-9])$")
        throw Error("That calendar id isn't valid.")
    return id
}

ValidateEventUid(uid) {
    if !RegExMatch(uid, "^[A-Za-z0-9][A-Za-z0-9._@-]{0,127}$") || InStr(uid, "..")
        throw Error("That event id isn't valid.")
    return uid
}

; ETags from the server (quoted); "" means none.
ValidateEtag(etag) {
    if (etag = "")
        return ""
    if !RegExMatch(etag, '^(W/)?"[A-Za-z0-9:/+=._-]{1,128}"$')
        throw Error("That event version isn't valid.")
    return etag
}

ValidateCalendarColor(color) {
    if !RegExMatch(color, "^#[0-9A-Fa-f]{6}$")
        throw Error("Choose a color like #8B6FF5.")
    return StrUpper(color)
}

ValidateCalendarName(name) {
    name := Trim(RegExReplace(name, "[\x00-\x1F\x7F]", " "))
    if (name = "" || StrLen(name) > 60)
        throw Error("Calendar names are 1 to 60 characters.")
    return name
}

; An iCalendar object from the page: one VCALENDAR, text only, at most 512 KB.
ValidateIcs(body) {
    if (StrLen(body) > 524288)
        throw Error("That event is too large.")
    if RegExMatch(body, "[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]")
        throw Error("That event contains control characters.")
    if !RegExMatch(body, "s)^BEGIN:VCALENDAR\r?\n.*\r?\nEND:VCALENDAR\r?\n?$")
        throw Error("That isn't an iCalendar event.")
    if RegExMatch(body, "s)END:VCALENDAR.*BEGIN:VCALENDAR")
        throw Error("Send one calendar object at a time.")
    return body
}

; A whole calendar file (import or export): iCalendar text, at most 5 MB, no
; control characters other than tab and line breaks; a leading BOM is dropped.
ValidateCalendarFile(text) {
    text := RegExReplace(text, "^\x{FEFF}")
    if (StrLen(text) > 5 * 1024 * 1024)
        throw Error("The file is larger than 5 MB.")
    if RegExMatch(text, "[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]")
        throw Error("The file contains control characters.")
    if !RegExMatch(text, "s)^\s*BEGIN:VCALENDAR\r?\n.*END:VCALENDAR\s*$")
        throw Error("It isn't an iCalendar (.ics) file.")
    return text
}

XmlEscape(text) => StrReplace(StrReplace(StrReplace(StrReplace(StrReplace(text, "&", "&amp;"), "<", "&lt;"), ">", "&gt;"), '"', "&quot;"), "'", "&apos;")

; One operation -> Map(method, path, headers, body). Paths are under the
; account's own collection, /<user>/.
CalDavRequest(user, op, calendar := "", uid := "", etag := "", body := "") {
    static ns := 'xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav" xmlns:cs="http://calendarserver.org/ns/" xmlns:ic="http://apple.com/ns/ical/"'
    if !RegExMatch(user, "^[a-z][a-z0-9]{0,31}$")
        throw Error("Invalid calendar account.")
    base := "/" user "/"
    headers := Map()
    switch op {
        case "calendars":
            headers["Depth"] := "1"
            headers["Content-Type"] := "application/xml; charset=utf-8"
            return Map("method", "PROPFIND", "path", base, "headers", headers, "body",
                '<?xml version="1.0" encoding="utf-8"?><d:propfind ' ns '><d:prop><d:resourcetype/><d:displayname/>'
                . '<ic:calendar-color/><cs:getctag/><c:supported-calendar-component-set/></d:prop></d:propfind>')
        case "createCalendar", "updateCalendar":
            calendar := ValidateCalendarId(calendar)
            parts := StrSplit(body, "`n", , 2)
            if (parts.Length != 2)
                throw Error("A calendar needs a name and a color.")
            name := XmlEscape(ValidateCalendarName(parts[1]))
            color := ValidateCalendarColor(parts[2])
            props := '<d:displayname>' name '</d:displayname><ic:calendar-color>' color 'FF</ic:calendar-color>'
            headers["Content-Type"] := "application/xml; charset=utf-8"
            if (op = "updateCalendar")
                return Map("method", "PROPPATCH", "path", base calendar "/", "headers", headers, "body",
                    '<?xml version="1.0" encoding="utf-8"?><d:propertyupdate ' ns '><d:set><d:prop>' props '</d:prop></d:set></d:propertyupdate>')
            return Map("method", "MKCOL", "path", base calendar "/", "headers", headers, "body",
                '<?xml version="1.0" encoding="utf-8"?><d:mkcol ' ns '><d:set><d:prop><d:resourcetype><d:collection/><c:calendar/></d:resourcetype>'
                . props '<c:supported-calendar-component-set><c:comp name="VEVENT"/></c:supported-calendar-component-set></d:prop></d:set></d:mkcol>')
        case "deleteCalendar":
            return Map("method", "DELETE", "path", base ValidateCalendarId(calendar) "/", "headers", headers, "body", "")
        case "events":
            headers["Depth"] := "1"
            headers["Content-Type"] := "application/xml; charset=utf-8"
            return Map("method", "REPORT", "path", base ValidateCalendarId(calendar) "/", "headers", headers, "body",
                '<?xml version="1.0" encoding="utf-8"?><c:calendar-query ' ns '><d:prop><d:getetag/><c:calendar-data/></d:prop>'
                . '<c:filter><c:comp-filter name="VCALENDAR"><c:comp-filter name="VEVENT"/></c:comp-filter></c:filter></c:calendar-query>')
        case "putEvent":
            path := base ValidateCalendarId(calendar) "/" ValidateEventUid(uid) ".ics"
            etag := ValidateEtag(etag)
            headers["Content-Type"] := "text/calendar; charset=utf-8"
            if (etag = "")
                headers["If-None-Match"] := "*"          ; a new event never replaces another
            else
                headers["If-Match"] := etag              ; an edit only applies to the version shown
            return Map("method", "PUT", "path", path, "headers", headers, "body", ValidateIcs(body))
        case "deleteEvent":
            path := base ValidateCalendarId(calendar) "/" ValidateEventUid(uid) ".ics"
            if ((etag := ValidateEtag(etag)) != "")
                headers["If-Match"] := etag
            return Map("method", "DELETE", "path", path, "headers", headers, "body", "")
    }
    throw Error("Unknown calendar operation.")
}

; Reminders from the page: one per line, "unix seconds<TAB>title<TAB>when".
; Only the next three days, at most 200, titles cleaned and capped.
ParseReminderList(text, now) {
    reminders := []
    for line in StrSplit(text, "`n", "`r") {
        if (line = "" || reminders.Length >= 200)
            continue
        ; at, title, when; since 1.8.0 also the start (empty for all-day)
        ; and the location, for the pop-up's "Starts in" line.
        fields := StrSplit(line, "`t")
        if (fields.Length < 3 || fields.Length > 5 || !RegExMatch(fields[1], "^\d{9,11}$"))
            continue
        at := Integer(fields[1])
        if (at < now - 3600 || at > now + 3 * 86400)
            continue
        clean := s => SubStr(Trim(RegExReplace(s, "[\x00-\x1F\x7F]", " ")), 1, 120)
        start := fields.Length >= 4 && RegExMatch(fields[4], "^\d{9,11}$") ? Integer(fields[4]) : 0
        reminders.Push(Map("at", at, "title", clean(fields[2]) = "" ? "(No title)" : clean(fields[2]), "when", clean(fields[3]),
            "start", start, "location", fields.Length >= 5 ? clean(fields[5]) : ""))
    }
    return reminders
}

; When to look at the reminders next, in ms (2.14.1): when the soonest is due,
; but at least every 5 minutes, so a change to the PC's clock can't make one
; late, and at least a second away. 0 when none are pending.
NextReminderDelay(reminders, now) {
    if !reminders.Length
        return 0
    soonest := reminders[1]["at"]
    for reminder in reminders
        soonest := Min(soonest, reminder["at"])
    return Max(1000, Min(300000, (soonest - now) * 1000))
}

; Note text from the palette, ready to paste (1.8.0). The page fills the
; placeholders it can and marks {clipboard} with U+E000 and {cursor} with
; U+E001; here the first becomes the clipboard's text and the second is
; removed, returning how many Left presses put the cursor back there
; (counting a line break as one; 0 when there is no cursor mark, or when it
; is more than 2000 characters from the end, too far to walk back).
PrepareNoteText(text, clipboardText) {
    clipboardMark := Chr(0xE000), cursorMark := Chr(0xE001)
    text := StrReplace(String(text), clipboardMark, StrReplace(StrReplace(String(clipboardText), clipboardMark), cursorMark))
    left := 0
    if (position := InStr(text, cursorMark)) {
        after := StrReplace(SubStr(text, position + 1), cursorMark)
        left := StrLen(StrReplace(after, "`r`n", "`n"))
        if (left > 2000)
            left := 0
    }
    return Map("text", StrReplace(text, cursorMark), "left", left)
}

; Power actions' delay (1.8.0): none, 5 or 30 seconds, counted down by ASCS.
ValidatePowerDelay(value) {
    value := Trim(String(value))
    if (value = "0" || value = "5" || value = "30")
        return Integer(value)
    throw Error("The power action delay must be none, 5 or 30 seconds.")
}

; ASCS's own sounds (1.8.0): off, when ASCS starts and exits, or when its
; window shows and hides.
ValidateAscsSoundMode(value) {
    value := StrLower(Trim(value))
    if (value = "off" || value = "start" || value = "show")
        return value
    throw Error("Maestro sounds must be off, on start, or on show.")
}

; The PSO session's Discord voice channel. Accepts a channel link as Discord's
; Copy Link gives it (https://discord.com/channels/<server>/<channel>, also
; ptb./canary. and discordapp.com) or the app's own discord://-/channels/...
; form, and returns the app link ASCS opens, rebuilt from the two numeric ids
; only. "" clears it. Anything else (DMs, messages, other sites) is rejected.
DiscordChannelUri(link) {
    link := Trim(link)
    if (link = "")
        return ""
    if RegExMatch(link, "i)^(?:https://(?:(?:ptb|canary)\.)?discord(?:app)?\.com/channels/|discord://-/channels/)(\d{15,21})/(\d{15,21})/?$", &m)
        return "discord://-/channels/" m[1] "/" m[2]
    throw Error("Use a Discord channel link, as Copy Link gives it: https://discord.com/channels/<server>/<channel>.")
}

; The game named by an emulator window's title, or "" for its menu or any
; other window (the same rules as gameFromWindowTitle in frontend\games.js):
;   Dolphin   "Dolphin 2512 | JIT64 DC | D3D12 | HLE | Super Paper Mario (R8PP01)"
;   RetroArch "RetroArch Beetle PSX HW 0.9.44 || Brave Fencer Musashi (USA) || FPS: 60"
;   PCSX2     "Okami [SLUS-21115]" (its main window is "PCSX2 v2.4.0")
EmulatorGameName(emulator, title) {
    title := Trim(RegExReplace(RegExReplace(title, "[\x00-\x1F\x7F]", " "), "\s{2,}", " "))
    if (title = "")
        return ""
    switch emulator {
        case "dolphin":
            parts := StrSplit(title, " | ")
            if (parts.Length < 2)
                return ""
            return Trim(RegExReplace(parts[parts.Length], "\s*\([A-Z0-9]{6}\)\s*$"))
        case "retroarch":
            parts := []
            for part in StrSplit(title, "||")
                if ((part := Trim(part)) != "")
                    parts.Push(part)
            return (parts.Length >= 2 && !RegExMatch(parts[2], "i)^(retroarch|fps\b|frames\b)")) ? parts[2] : ""
        case "pcsx2":
            return RegExMatch(title, "i)^pcsx2\b") ? "" : RegExReplace(title, "\s+\[[^\]]*\]$")
    }
    return title
}

; Picks the title Now playing reads from an emulator's visible windows (Maps
; with title and area): the largest window showing a game, so a focused game
; list, settings dialog or second window never hides a running game; with no
; game showing, the first window's title (the menu); "" with no windows.
PickEmulatorWindow(emulator, windows) {
    best := "", bestArea := -1
    for window in windows {
        if (EmulatorGameName(emulator, window["title"]) != "" && window["area"] > bestArea)
            best := window["title"], bestArea := window["area"]
    }
    if (bestArea >= 0)
        return best
    return windows.Length ? windows[1]["title"] : ""
}

; Now playing's session timer: when the current session began, in Unix
; seconds. `previous` is the last observation for this source (a Map with
; owner, title and since) or 0; `owner` identifies the running instance (a
; process id, or a Steam app id). A new instance started at its process start
; time when that is known; a different game in the same instance (the window
; title changed) started now; otherwise the session carries on.
PlaySessionSince(previous, owner, title, now, started := 0) {
    if IsObject(previous) && previous["owner"] = owner {
        if (previous["title"] == title)
            return previous["since"]
        return now
    }
    return (started > 0 && started <= now) ? started : now
}

; ---- Maestro's own play log (2.20.0)
; data\play-log.txt holds one finished session a line: its start and end (Unix
; seconds), the program, the game's library id when it's known (gc: Dolphin's
; game ID, st: Steam's app id) and the game's name, split by tabs. A session
; under a minute, or with no game, isn't kept.
PlayLogLine(start, finish, emulator, id, title) {
    title := SubStr(Trim(RegExReplace(title, "[\x00-\x1F\x7F]+", " ")), 1, 200)
    if (title = "" || finish - start < 60 || !RegExMatch(emulator, "^(retroarch|dolphin|pcsx2|pso|steam)$")
        || !RegExMatch(id, "^(gc:[A-Z0-9]{6}|st:\d{1,10})?$"))
        return ""
    return Integer(start) "`t" Integer(finish) "`t" emulator "`t" id "`t" title
}

; The log's sessions that ended at `since` or later, oldest first as written.
; A line that isn't one is passed over.
ParsePlayLog(text, since := 0) {
    sessions := []
    for line in StrSplit(text, "`n", "`r") {
        if !RegExMatch(line, "^(\d{9,11})\t(\d{9,11})\t(retroarch|dolphin|pcsx2|pso|steam)\t((?:gc:[A-Z0-9]{6}|st:\d{1,10})?)\t([^\t]{1,200})$", &m)
            continue
        start := Integer(m[1]), finish := Integer(m[2])
        if (finish >= start && finish >= since)
            sessions.Push(Map("start", start, "end", finish, "emulator", m[3], "id", m[4], "title", m[5]))
    }
    return sessions
}

; Dolphin's game ID, from the end of its window's title ("… | Name (R8PE01)").
DolphinTitleId(title) {
    return RegExMatch(title, "\(([A-Z0-9]{6})\)\s*$", &m) ? "gc:" m[1] : ""
}

; When each game with a library id last ended a session, Unix seconds.
PlayLogLastById(sessions) {
    last := Map()
    for session in sessions
        if (session["id"] != "" && (!last.Has(session["id"]) || session["end"] > last[session["id"]]))
            last[session["id"]] := session["end"]
    return last
}

; The sessions running at Maestro's last look (data\play-log-open.txt): by
; source, its owner (a process id, or Steam's app id), start, when it was last
; seen, program, id and name.
PlayLogOpenText(sessions, seen) {
    text := ""
    for source, session in sessions {
        line := PlayLogLine(session["since"], Max(seen, session["since"] + 60), session["emulator"], session["logId"], session["title"])
        if (line != "")
            text .= source "`t" session["owner"] "`t" session["since"] "`t" seen "`t" StrSplit(line, "`t", , 3)[3] "`n"
    }
    return text
}

ParsePlayLogOpen(text) {
    open := Map()
    for line in StrSplit(text, "`n", "`r")
        if RegExMatch(line, "^(retroarch|dolphin|pcsx2|pso|steam)\t(\d{1,10})\t(\d{9,11})\t(\d{9,11})\t(retroarch|dolphin|pcsx2|pso|steam)\t((?:gc:[A-Z0-9]{6}|st:\d{1,10})?)\t([^\t]{1,200})$", &m)
            open[m[1]] := Map("owner", m[2], "since", Integer(m[3]), "seen", Integer(m[4]), "emulator", m[5], "logId", m[6], "title", m[7])
    return open
}

; Whether a session open at Maestro's last look is the one running now: the
; same owner and game, and, for a process, one that started no later than the
; session did (not a new one given the same id). Steam's game has no process
; here, so only a look within two minutes (a reload) carries it on.
PlayLogContinues(open, owner, title, now, processStart := 0) {
    if (String(open["owner"]) != String(owner) || open["title"] != title)
        return false
    if (processStart > 0)
        return processStart <= open["since"]
    return now - open["seen"] <= 120
}

; Whether a file name in data\ra-images is one ASCS wrote (an image or a
; leftover partial write). Only these are ever deleted by the cache cap.
IsRaImageCacheFile(name) {
    return RegExMatch(name, "i)^([bi]-\d{1,8}|u-[A-Za-z0-9_]{1,32})\.png(\.tmp)?$") > 0
}

; The cache cap: given the folder's files (Maps with name, size, time as
; YYYYMMDDHH24MISS of last use), returns the names to delete. Leftover .tmp
; files always go. If the images total more than `limit` bytes, the least
; recently used are removed until the total is at most `target`.
RaImagesToPrune(files, limit, target) => ImagesToPrune(files, limit, target, IsRaImageCacheFile)

; The same for any image cache (2.22.0: Steam's icons too); isOwn tells the
; cache's own files from anything else in its folder, which is never touched.
ImagesToPrune(files, limit, target, isOwn) {
    remove := [], keep := [], total := 0
    for file in files {
        if !isOwn(file["name"])
            continue
        if (SubStr(file["name"], -4) = ".tmp") {
            remove.Push(file["name"])
            continue
        }
        keep.Push(file["time"] "|" file["name"] "|" file["size"])
        total += file["size"]
    }
    if (total <= limit)
        return remove
    ; Oldest first: the times are fixed-width digits, so a text sort orders them.
    list := ""
    for line in keep
        list .= line "`n"
    for line in StrSplit(Sort(RTrim(list, "`n")), "`n") {
        if (total <= target)
            break
        parts := StrSplit(line, "|")
        remove.Push(parts[2])
        total -= parts[3]
    }
    return remove
}

; ---- The console hub (2.9.0) ----

; A payload Maestro may hand to TegraRcmSmash: a full local path to a .bin,
; with none of the characters cmd.exe would read as its own (the push runs
; through cmd to learn the sender's exit code).
IsSafePayloadPath(path) {
    return StrLen(path) <= 260
        && RegExMatch(path, "i)^[a-z]:\\[^\x00-\x1f`"!%^&|<>*?:]+\.bin$") > 0
        && !InStr(path, "\..\") && !InStr(path, "\.\")
}

; A path written relative to `base` (as TegraRcmGUI's favorites.conf does,
; from its own folder), made whole. "" when it climbs above the drive.
ResolvePayloadPath(base, path) {
    path := Trim(path, " `t`r")
    if RegExMatch(path, "i)^[a-z]:\\")
        full := path
    else
        full := RTrim(base, "\") "\" path
    parts := []
    for part in StrSplit(full, "\") {
        if (part = "." || (part = "" && parts.Length))
            continue
        if (part = "..") {
            if (parts.Length < 2)
                return ""
            parts.Pop()
            continue
        }
        parts.Push(part)
    }
    out := ""
    for part in parts
        out .= (A_Index = 1 ? "" : "\") part
    return out
}

; TegraRcmGUI's favorites.conf: one path a line, relative to `base` or whole.
ParseTegraFavorites(text, base) {
    paths := []
    for line in StrSplit(text, "`n") {
        path := ResolvePayloadPath(base, line)
        if (path != "" && IsSafePayloadPath(path))
            paths.Push(path)
    }
    return paths
}

; TegraRcmGUI's presets.conf: its payload, or "".
ParseTegraPreset(text) {
    return RegExMatch(text, "im)^PAYLOAD_FILE=(.+?)\s*$", &m) && IsSafePayloadPath(m[1]) ? m[1] : ""
}

; Where bytes `pattern` (a string of ASCII) first occur in a Buffer, or 0.
FindBytes(bytes, pattern, start := 0) {
    first := Ord(pattern), length := StrLen(pattern)
    limit := Min(bytes.Size, 4194304) - length        ; the first 4 MB
    offset := start
    while (offset <= limit) {
        if (NumGet(bytes, offset, "UChar") = first) {
            matched := true
            loop length - 1 {
                if (NumGet(bytes, offset + A_Index, "UChar") != Ord(SubStr(pattern, A_Index + 1, 1))) {
                    matched := false
                    break
                }
            }
            if matched
                return offset + 1
        }
        offset++
    }
    return 0
}

; ASCII digits and dots from `offset` (0-based), up to `most` of them.
ReadVersionBytes(bytes, offset, most := 12) {
    text := ""
    loop most {
        if (offset + A_Index - 1 >= bytes.Size)
            break
        code := NumGet(bytes, offset + A_Index - 1, "UChar")
        if !((code >= 48 && code <= 57) || code = 46)
            break
        text .= Chr(code)
    }
    return RTrim(text, ".")
}

; hekate marks its payload "ICTC" and three digits: ICTC651 is 6.5.1.
HekateVersion(bytes) {
    at := FindBytes(bytes, "ICTC")
    while at {
        digits := ReadVersionBytes(bytes, at + 3, 3)
        if RegExMatch(digits, "^\d{3}$")
            return SubStr(digits, 1, 1) "." SubStr(digits, 2, 1) "." SubStr(digits, 3, 1)
        at := FindBytes(bytes, "ICTC", at)
    }
    return ""
}

; Luma3DS names itself in its boot.firm: "Luma3DS v13.1.2".
LumaVersion(bytes) {
    at := FindBytes(bytes, "Luma3DS v")
    return at ? ReadVersionBytes(bytes, at + 8) : ""
}

; Which console an SD card is for, from the folders at its root: `has` is a
; function that says whether a folder exists there. "" for none.
ConsoleOfCard(has) {
    if has("atmosphere") || has("bootloader") || has("Nintendo\Contents")
        return "switch"
    if has("luma") || has("Nintendo 3DS")
        return "3ds"
    if has("wiiu\environments") || has("wiiu")
        return "wiiu"
    return ""
}

; A Switch album file's place in the import folder: Nintendo\Album\YYYY\MM\DD\name
; goes to YYYY\MM\name. "" for anything else.
AlbumTarget(relative) {
    return RegExMatch(relative, "i)^Nintendo\\Album\\(\d{4})\\(\d{2})\\\d{2}\\([^\\]+\.(?:jpg|mp4))$", &m) ? m[1] "\" m[2] "\" m[3] : ""
}

; Backups of one file, named name-YYYYMMDD-HHMMSS.ext: the names to delete so
; `keep` remain, oldest first.
BackupsToPrune(names, keep) {
    list := ""
    for name in names
        if RegExMatch(name, "-\d{8}-\d{6}\.[^.]+$")
            list .= name "`n"
    sorted := StrSplit(Sort(RTrim(list, "`n")), "`n")
    remove := []
    if (list = "")
        return remove
    loop sorted.Length - keep
        remove.Push(sorted[A_Index])
    return remove
}

; What TegraRcmSmash's exit code and words mean.
RcmPushResult(code, output) {
    if (code = 0 || InStr(output, "Smashed the stack"))
        return Map("ok", true, "message", "Payload sent.")
    if (code = -3 || InStr(output, "find") && InStr(output, "device"))
        return Map("ok", false, "message", "No Switch in RCM mode was found. Hold Volume Up and press Power with the jig in, then try again.")
    return Map("ok", false, "message", "The payload wasn't sent (TegraRcmSmash said " code ").")
}

; A game note's key (2.9.0, for the game notes window), as the page's
; ASCSNotes.isGameKey: letters and digits only, 1 to 160 of them.
IsGameNoteKey(key) {
    return RegExMatch(key, "^[\p{L}\p{N}]{1,160}$") > 0
}

; Preferences › Storage (2.9.0): the image cache's limit is one of these, in MB.
RaImageCacheLimits() {
    return [100, 250, 500, 1000]
}

IsRaImageCacheLimit(mb) {
    if !RegExMatch(mb, "^[1-9]\d{2,3}$")
        return false
    for value in RaImageCacheLimits() {
        if (Integer(mb) = value)
            return true
    }
    return false
}

; Trimming goes down to four-fifths of the limit, so it doesn't run again on
; the next few downloads.
RaImageCacheTarget(limitBytes) {
    return limitBytes * 4 // 5
}

; The caches Storage lists and can clear.
IsStorageCacheId(id) {
    return id == "images" || id == "steamImages" || id == "almanac" || id == "forecast"
}

; A Wikipedia almanac feed Maestro wrote, as data\almanac\yyyy-MM-dd-kind.json.
IsAlmanacCacheFile(name) {
    return RegExMatch(name, "^\d{4}-\d\d-\d\d-(featured|holidays)\.json$") > 0
}

; Power actions (1.8.0): Windows closes apps one at a time, so an app that
; asks about unsaved work only gets to ask after others have already gone,
; and some (Windows 11 Notepad, VS Code) never ask at all. ASCS checks first,
; from window titles alone. Returns the app's name when the title marks
; unsaved work (a leading *, ● or •, as Notepad, Notepad++, VS Code and most
; editors do), otherwise "". The name is the title's last " - " part (the
; Windows convention "document - App"), or the process name without .exe.
UnsavedWorkApp(title, processName) {
    if !RegExMatch(title, "^\s*[*" Chr(0x25CF) Chr(0x2022) "]")
        return ""
    parts := StrSplit(title, [" - ", " " Chr(0x2013) " ", " " Chr(0x2014) " "])
    if (parts.Length > 1) {
        app := Trim(parts[parts.Length])
        if (app != "")
            return app
    }
    return RegExReplace(processName, "i)\.exe$")
}

; "A", "A and B", "A, B and C", or "A, B, C and 2 more".
UnsavedWorkSummary(apps) {
    count := apps.Length
    if !count
        return ""
    shown := Min(count, count > 4 ? 3 : count)
    text := ""
    Loop shown {
        if (A_Index > 1)
            text .= (A_Index = shown && shown = count) ? " and " : ", "
        text .= apps[A_Index]
    }
    return shown < count ? text " and " (count - shown) " more" : text
}

; Countdowns still to come: a one-off ("YYYY-MM-DD") is dropped once its day
; has passed; yearly ones ("MM-DD") always stay. `today` is "YYYY-MM-DD".
ActiveCountdowns(countdowns, today) {
    kept := []
    for item in countdowns
        if (StrLen(item["date"]) != 10 || StrCompare(item["date"], today) >= 0)
            kept.Push(item)
    return kept
}

; A leveled copy ASCS made: a WAV directly inside the library's ASCS Leveled
; folder (an index id, relative to the library). Only these can be deleted
; from ASCS (1.8.0).
; Workspaces across desktops (1.9.0): which current desktop each saved one
; goes to. A desktop named in Task View goes to the desktop with that name;
; otherwise to the same number. saved: Map(number -> name), numbers 0-based;
; current: Array of the current desktops' names (desktop n at n + 1).
; Returns Map(number -> target); -1 means there's no such desktop now.
WorkspaceDesktopTargets(saved, current) {
    targets := Map()
    taken := Map()
    for number, name in saved {
        if (name = "")
            continue
        for index, existing in current {
            if (existing = name && !taken.Has(index - 1)) {
                targets[number] := index - 1
                taken[index - 1] := true
                break
            }
        }
    }
    for number, name in saved
        if !targets.Has(number)
            targets[number] := number < current.Length ? number : -1
    return targets
}

; ---- toasts at the top of the screen (1.11.0)
; notices is an Array of Map("text", "count", "expires"), oldest first: at most
; three, each for three seconds. The same message again moves to the end with
; its time restarted and a count, rather than adding a line.

NoticeAdd(notices, message, now, lifetime := 3000, limit := 3) {
    text := Trim(RegExReplace(SubStr(message, 1, 240), "[\x00-\x09\x0B-\x1F\x7F]", " "), " `n")
    if (text = "")
        return
    times := 1
    for index, notice in notices {
        if (notice["text"] == text) {
            times := notice["count"] + 1
            notices.RemoveAt(index)
            break
        }
    }
    notices.Push(Map("text", text, "count", times, "expires", now + lifetime))
    while (notices.Length > limit)
        notices.RemoveAt(1)
}

NoticeExpire(notices, now) {
    index := notices.Length
    while (index >= 1) {
        if (notices[index]["expires"] <= now)
            notices.RemoveAt(index)
        index--
    }
}

; Milliseconds until the next one goes (at least 1); 0 when there are none.
NoticeNextExpiry(notices, now) {
    soonest := 0
    for notice in notices
        if (!soonest || notice["expires"] < soonest)
            soonest := notice["expires"]
    return soonest ? Max(1, soonest - now) : 0
}

NoticeLine(notice) {
    return notice["text"] (notice["count"] > 1 ? " ×" notice["count"] : "")
}

; A line long enough to need a fixed width, so it wraps instead of running on.
NoticeNeedsWrap(text) {
    for line in StrSplit(text, "`n")
        if (StrLen(line) > 70)
            return true
    return false
}

; Whether a window fills its monitor's work area, to within a few pixels
; (1.10.0): treated as maximized even if Windows doesn't call it that. One that
; also covers the taskbar, such as a borderless game, isn't this. Keep in step
; with fillsMonitor in frontend\workspaces.js.
WorkspaceFillsMonitor(x, y, width, height) {
    return Abs(x) <= 0.005 && Abs(y) <= 0.005 && Abs(width - 1) <= 0.005 && Abs(height - 1) <= 0.005
}

; A window's visible frame, without Windows' invisible borders, as fractions of
; its monitor's work area: what a restore places (1.9.0; before, restores landed
; a border's width off and a little larger). Takes the placement context that
; GetWindowPlacementContext reads; saved arrangements and launch rules share it
; (2.14.2). "fills" is WorkspaceFillsMonitor's answer for it.
VisibleFrameFractions(context) {
    x := context["x"] + context["leftInset"], y := context["y"] + context["topInset"]
    width := context["width"] - context["leftInset"] - context["rightInset"]
    height := context["height"] - context["topInset"] - context["bottomInset"]
    workWidth := Max(1, context["workRight"] - context["workLeft"])
    workHeight := Max(1, context["workBottom"] - context["workTop"])
    place := Map(
        "monitor", context["monitor"],
        "x", (x - context["workLeft"]) / workWidth,
        "y", (y - context["workTop"]) / workHeight,
        "width", width / workWidth,
        "height", height / workHeight
    )
    place["fills"] := WorkspaceFillsMonitor(place["x"], place["y"], place["width"], place["height"])
    return place
}

; A launch rule's app (1.10.0): a full path to an .exe on a drive, without
; characters Windows forbids in paths, up to 260 characters. Returned trimmed.
ValidateRulePath(path) {
    path := Trim(path)
    if (StrLen(path) > 260 || !RegExMatch(path, 'i)^[A-Z]:\\(?:[^<>:"/\\|?*\x00-\x1F]+\\)*[^<>:"/\\|?*\x00-\x1F]+\.exe\z'))
        throw Error("That isn't an app's full path.")
    if InStr(path, "\..\")
        throw Error("That isn't an app's full path.")
    return path
}

; ---- editing a saved workspace (1.10.0)
; The page sends places and switches, never an app's path or command: Restore
; launches what the file holds, and only AHK writes that, from a real window.

WorkspaceEditInteger(text, low, high) {
    if !RegExMatch(text, "^-?\d{1,3}\z")
        throw Error("Malformed request.")
    value := Integer(text)
    if (value < low || value > high)
        throw Error("Malformed request.")
    return value
}

; A fraction of a monitor's work area: 0 to 1, up to four decimals.
WorkspaceEditFraction(text) {
    if !RegExMatch(text, "^(?:0(?:\.\d{1,4})?|1(?:\.0{1,4})?)\z")
        throw Error("Malformed request.")
    return Float(text)
}

WorkspaceEditFlag(text) {
    if !(text == "0" || text == "1")
        throw Error("Malformed request.")
    return text == "1"
}

WorkspaceEditName(name) {
    return IsDefaultWorkspaceName(name) ? "Default" : ValidateWorkspaceName(name)
}

; "name|index|desktop|monitor|x|y|width|height|maximized|pinned|enabled"
ParseWorkspaceWindowEdit(content) {
    parts := StrSplit(content, "|")
    if (parts.Length != 11)
        throw Error("Malformed request.")
    parsed := Map(
        "name", WorkspaceEditName(parts[1]),
        "index", WorkspaceEditInteger(parts[2], 1, 48),
        "desktop", WorkspaceEditInteger(parts[3], -2, 19),
        "monitor", WorkspaceEditInteger(parts[4], 1, 16),
        "x", WorkspaceEditFraction(parts[5]),
        "y", WorkspaceEditFraction(parts[6]),
        "width", WorkspaceEditFraction(parts[7]),
        "height", WorkspaceEditFraction(parts[8]),
        "maximized", WorkspaceEditFlag(parts[9]),
        "pinned", WorkspaceEditFlag(parts[10]),
        "enabled", WorkspaceEditFlag(parts[11])
    )
    if (parsed["width"] < 0.04 || parsed["height"] < 0.04
        || parsed["x"] + parsed["width"] > 1.0001 || parsed["y"] + parsed["height"] > 1.0001)
        throw Error("That place doesn't fit on the monitor.")
    if parsed["pinned"]
        parsed["desktop"] := -1
    else if (parsed["desktop"] = -1)
        throw Error("Malformed request.")
    return parsed
}

; "name|index"
ParseWorkspaceWindowRef(content) {
    parts := StrSplit(content, "|")
    if (parts.Length != 2)
        throw Error("Malformed request.")
    return Map("name", WorkspaceEditName(parts[1]), "index", WorkspaceEditInteger(parts[2], 1, 48))
}

; Which saved desktop a window added later belongs on. saved: Array of the
; file's desktop names (saved desktop n at n + 1). A desktop named in Task View
; goes to the saved one with that name; a name the file has given to another
; desktop gets a new number, so a restore doesn't mix them up. Otherwise the
; same number, which may be past the end: the caller extends the file.
WorkspaceAddDesktopIndex(saved, current, name) {
    if (name != "") {
        for index, existing in saved
            if (existing = name)
                return index - 1
        if (current < saved.Length && saved[current + 1] != "")
            return saved.Length
    }
    return current
}

; How many desktops must be added so every saved desktop without a target
; gets its own number (0 when none are missing).
WorkspaceDesktopsMissing(targets, current) {
    highest := -1
    for number, target in targets
        if (target = -1 && number > highest)
            highest := number
    return highest < 0 ? 0 : highest + 1 - current.Length
}

; A RetroAchievements game ID (1.9.0, the achievement browser): 1 to 9
; digits, no leading zero. Returned as text, for the request.
ValidateRaGameId(text) {
    if !RegExMatch(text, "^[1-9]\d{0,8}$")
        throw Error("That isn't a RetroAchievements game.")
    return text
}

IsLeveledCopyId(id) {
    return RegExMatch(id, "i)^ASCS Leveled\\[^\\/:*?`"<>|]+\.wav$")
}

; The reminder pop-up's text (1.8.0): how soon, then when, then where.
; "Starts in 5 minutes · Today 3:00 PM`nMain St". All-day events (no start)
; show only when.
ReminderBalloonText(reminder, now) {
    lead := ""
    if reminder["start"] {
        minutes := Round((reminder["start"] - now) / 60)
        lead := minutes <= 0 ? "Starting now"
            : minutes < 60 ? "Starts in " minutes " minute" (minutes = 1 ? "" : "s")
            : minutes < 1440 ? "Starts in " Round(minutes / 60) " hour" (Round(minutes / 60) = 1 ? "" : "s")
            : "Starts in " Round(minutes / 1440) " day" (Round(minutes / 1440) = 1 ? "" : "s")
    }
    text := lead != "" && reminder["when"] != "" ? lead " · " reminder["when"] : lead reminder["when"]
    return reminder["location"] != "" ? text "`n" reminder["location"] : text
}

; Select › Delete (1.8.0): the ids in one request, one per line. Blank lines
; and repeats are dropped; anything that isn't a leveled copy refuses the
; whole request, as does an empty list or more than `limit` ids.
ParseDeleteList(content, limit) {
    ids := [], seen := Map()
    seen.CaseSense := false
    for line in StrSplit(String(content), "`n", "`r") {
        id := Trim(line)
        if (id = "" || seen.Has(id))
            continue
        if !IsLeveledCopyId(id)
            throw Error("Only leveled copies in Maestro Leveled can be deleted here.")
        seen[id] := true
        ids.Push(id)
        if (ids.Length > limit)
            throw Error("Too many sounds in one request.")
    }
    if !ids.Length
        throw Error("Nothing to delete.")
    return ids
}

; VS Code puts its unsaved mark (●) in the title only for the active tab, so
; ASCS also looks at VS Code's own backups of unsaved buffers (1.8.0): VS Code
; writes one under Backups\<window>\file or \untitled while a buffer has
; unsaved changes and deletes it on save. `dir` is a backup file's folder.
IsVSCodeBackupFolder(dir) {
    return RegExMatch(dir, "i)\\Code\\Backups\\[^\\]+\\(file|untitled)$") > 0
}

; A FILETIME (100 ns since 1601, UTC) as YYYYMMDDHH24MISS in local time, given
; the local offset from UTC in seconds.
FileTimeToLocalStamp(fileTime, offsetSeconds) {
    return DateAdd(DateAdd("16010101000000", fileTime // 10000000, "Seconds"), offsetSeconds, "Seconds")
}

; Quick Notes groups (1.8.0): every "group" in a notes payload must be text of
; up to 60 characters, without control characters. Only keys can match: a
; "group" inside a note's text is escaped there (\"group\"). Throws on the first
; one that isn't.
CheckNoteGroups(content) {
    CheckNoteTextField(content, "group", "A group name", 60)
}

; 1.11.2: one copy of notes.json a day, because notes.json.bak is overwritten by
; nearly every save and so can't undo a bad one. stamp starts yyyyMMdd.
NotesHistoryName(stamp) {
    return "notes-" SubStr(stamp, 1, 4) "-" SubStr(stamp, 5, 2) "-" SubStr(stamp, 7, 2) ".json"
}

; Which copies to delete, oldest first. Anything not named like a copy is left
; alone. The dates are fixed-width digits, so a text sort orders them.
NotesHistoryToPrune(names, keep := 14) {
    list := ""
    for name in names
        if RegExMatch(name, "^notes-\d{4}-\d{2}-\d{2}\.json$")
            list .= name "`n"
    remove := []
    if (list = "")
        return remove
    sorted := StrSplit(Sort(RTrim(list, "`n")), "`n")
    Loop sorted.Length - keep
        remove.Push(sorted[A_Index])
    return remove
}

; 1.11.1: the link from a note to a game (up to 160 letters or digits, which
; can take two UTF-16 units each).
CheckNoteGames(content) {
    CheckNoteTextField(content, "game", "A game link", 320)
}

; 2.1.0: when a trashed note was deleted. Only a plain UTC time is saved, so a
; hand edit can't keep a note in the trash forever or put text there.
CheckNoteTrash(content) {
    position := 1
    while (found := RegExMatch(content, '"deletedAt"\s*:\s*', &key, position)) {
        position := found + key.Len
        if !RegExMatch(content, '\G"\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d{1,3})?Z"', &value, position)
            throw Error("A trashed note's time isn't a time.")
        position += value.Len
    }
}

CheckNoteTextField(content, field, label, limit) {
    position := 1
    while (found := RegExMatch(content, '"' field '"\s*:\s*', &key, position)) {
        position := found + key.Len
        if !RegExMatch(content, '\G"((?:[^"\\]|\\.)*)"', &value, position)
            throw Error("A note's " field " must be text.")
        name := JsonUnescape(value[1])
        if (StrLen(name) > limit)
            throw Error(label " can be up to " limit " characters.")
        if RegExMatch(name, "[\x00-\x1F\x7F]")
            throw Error(label " can't contain control characters.")
        position += value.Len
    }
}

; ---- startup sounds (1.8.1)
; ASCS keeps the sign-in roll and the shutdown sound in data\startup-sounds.ini,
; which C:\Scripts\SignIn.ahk and Shutdown Sound.ahk read. A sign-in entry is
; "weight|path": a whole-number weight from 0 to 100 and a WAV path. Returns
; Map(weight, path), or "" for anything else.
ParseStartupEntry(value) {
    if !RegExMatch(value, "i)^\s*(\d{1,3})\s*\|(.+\.wav)\s*$", &match)
        return ""
    weight := Integer(match[1])
    return weight <= 100 ? Map("weight", weight, "path", Trim(match[2])) : ""
}

; The odds from the Startup tab: one whole number per sign-in sound, comma
; separated, 0 to 100 each, adding up to 100. Returns them as an Array.
ValidateStartupOdds(content, count) {
    parts := StrSplit(Trim(content), ",")
    if (parts.Length != count || count < 1 || count > 8)
        throw Error("The odds don't match the sign-in sounds.")
    odds := [], total := 0
    for part in parts {
        part := Trim(part)
        if !RegExMatch(part, "^\d{1,3}$") || Integer(part) > 100
            throw Error("Each chance is a whole number from 0 to 100.")
        odds.Push(Integer(part))
        total += Integer(part)
    }
    if (total != 100)
        throw Error("The chances must add up to 100% (they add up to " total "%).")
    return odds
}

; The stem a leveled copy was made from: "Windows XP Notify (+12.6 dB) 2
; (-6.0 dB).wav" -> "Windows XP Notify". Copies made before 1.8.1 were
; leveled from earlier copies, so their names carry several gains.
LeveledStem(name) {
    stem := RegExReplace(name, "i)\.wav$")
    while RegExMatch(stem, "^(.*?)\s*\([+-]\d+(?:\.\d+)? dB\)(?:\s+\d+)?$", &match)
        stem := match[1]
    return Trim(stem)
}

; ---- Hardware details (2.0.0): turning what Windows reports into plain names.

; Boards and small builders ship these in place of real values.
CleanHardwareText(value) {
    text := Trim(String(value))
    static placeholders := "|default string|to be filled by o.e.m.|to be filled by oem|not specified"
        . "|not available|not applicable|n/a|none|unknown|system manufacturer|system product name"
        . "|system version|o.e.m.|oem|"
    return InStr(placeholders, "|" StrLower(text) "|") ? "" : text
}

HardwareName(names, value, fallback := "") {
    return names.Has(String(value)) ? names[String(value)] : fallback
}

; MSFT_PhysicalDisk.BusType. Win32_DiskDrive calls NVMe "SCSI" and SATA "IDE".
DiskBusName(value) {
    static names := Map("1", "SCSI", "2", "ATAPI", "3", "ATA", "4", "FireWire", "5", "SSA", "6", "Fibre Channel"
        , "7", "USB", "8", "RAID", "9", "iSCSI", "10", "SAS", "11", "SATA", "12", "SD card", "13", "MMC"
        , "14", "Virtual", "15", "Virtual", "16", "Storage Spaces", "17", "NVMe")
    return HardwareName(names, value)
}

; MSFT_PhysicalDisk.MediaType
DiskMediaName(value) {
    static names := Map("3", "Hard disk", "4", "Solid state", "5", "Storage-class memory")
    return HardwareName(names, value)
}

; MSFT_PhysicalDisk.HealthStatus
DiskHealthName(value) {
    static names := Map("0", "Healthy", "1", "Warning", "2", "Unhealthy")
    return HardwareName(names, value)
}

; SMBIOS memory type, from Win32_PhysicalMemory.SMBIOSMemoryType
MemoryTypeName(value) {
    static names := Map("20", "DDR", "21", "DDR2", "22", "DDR2", "24", "DDR3", "26", "DDR4", "27", "LPDDR"
        , "28", "LPDDR2", "29", "LPDDR3", "30", "LPDDR4", "34", "DDR5", "35", "LPDDR5")
    return HardwareName(names, value)
}

; Win32_PhysicalMemory.FormFactor
MemoryFormName(value) {
    static names := Map("8", "DIMM", "12", "SODIMM")
    return HardwareName(names, value)
}

; Win32_Processor.Manufacturer is the chip's own ID string.
ProcessorMakerName(value) {
    static names := Map("AuthenticAMD", "AMD", "GenuineIntel", "Intel")
    text := CleanHardwareText(value)
    return HardwareName(names, text, text)
}

; Win32_Processor.Architecture
ProcessorArchitectureName(value) {
    static names := Map("0", "x86", "5", "ARM", "6", "Itanium", "9", "x64", "12", "ARM64")
    return HardwareName(names, value)
}

; Win32_ComputerSystem.PCSystemType
ComputerKindName(value) {
    static names := Map("1", "Desktop", "2", "Laptop", "3", "Workstation", "4", "Server", "5", "Server"
        , "6", "Appliance", "7", "Server", "8", "Tablet")
    return HardwareName(names, value)
}

; A partition's purpose. MSFT_Partition.GptType is empty on an MBR disk.
PartitionKindName(gptType, isSystem := false) {
    static names := Map("{c12a7328-f81f-11d2-ba4b-00a0c93ec93b}", "EFI system"
        , "{e3c9e316-0b5c-4db8-817d-f92df00215ae}", "Microsoft reserved"
        , "{ebd0a0a2-b9e5-4433-87c0-68b6b72699c7}", "Basic data"
        , "{de94bba4-06d1-4d40-a16a-bfd50179d6ac}", "Recovery")
    if isSystem
        return "EFI system"
    text := StrLower(Trim(String(gptType)))
    return text = "" ? "Data" : HardwareName(names, text, "Other")
}

; Windows' dates as local date and time text. Most are CIM dates
; ("20250612000000.000000+000"); MSFT_NetAdapter's are plain ("2023-11-27").
CimDateIso(value) {
    if RegExMatch(String(value), "^(\d{4}-\d\d-\d\d)$", &plain)
        return plain[1] "T00:00:00"
    if !RegExMatch(String(value), "^(\d{4})(\d\d)(\d\d)(\d\d)(\d\d)(\d\d)", &part)
        return ""
    return part[1] "-" part[2] "-" part[3] "T" part[4] ":" part[5] ":" part[6]
}

; A monitor's three-letter maker ID, from its own EDID; an unlisted one stays as it is.
MonitorMakerName(value) {
    static names := Map("GSM", "LG", "SAM", "Samsung", "SEC", "Samsung", "DEL", "Dell", "AUS", "ASUS", "ACI", "ASUS"
        , "ACR", "Acer", "BNQ", "BenQ", "GBT", "Gigabyte", "MSI", "MSI", "AOC", "AOC", "HWP", "HP", "HPN", "HP"
        , "LEN", "Lenovo", "VSC", "ViewSonic", "PHL", "Philips", "SNY", "Sony", "APP", "Apple")
    text := CleanHardwareText(value)
    return HardwareName(names, StrUpper(text), text)
}

; WmiMonitorConnectionParams.VideoOutputTechnology
DisplayConnectionName(value) {
    static names := Map("0", "VGA", "4", "DVI", "5", "HDMI", "10", "DisplayPort", "11", "DisplayPort"
        , "2147483648", "Built in", "-2147483648", "Built in")
    return HardwareName(names, value)
}

; A device Windows made up rather than found on a bus.
IsSoftwareDeviceId(value) {
    return RegExMatch(String(value), "i)^(ROOT|SWD)\\") != 0
}

SoundBusName(deviceId) {
    if RegExMatch(String(deviceId), "i)^USB\\")
        return "USB"
    return RegExMatch(String(deviceId), "i)^HDAUDIO\\") ? "HD Audio" : ""
}

; MSFT_NetAdapter.NdisPhysicalMedium
NetworkKindName(value) {
    static names := Map("1", "Wi-Fi", "9", "Wi-Fi", "10", "Bluetooth", "14", "Ethernet")
    return HardwareName(names, value)
}

; '{"a":1,"b":"x"}' from a name and an already encoded value, in turn.
JsonObjectOf(pairs*) {
    json := "{"
    Loop pairs.Length // 2 {
        index := A_Index * 2 - 1
        json .= (A_Index > 1 ? "," : "") JsonQuote(pairs[index]) ":" pairs[index + 1]
    }
    return json "}"
}

; ---- Processor and memory history (2.0.0) ----
; Kept in memory only: each second for 5 minutes, each 10 seconds for an hour,
; and each minute for a day. A 10-second or minute point is
; [average cpu, average ram, peak cpu, peak ram]; a second's is [cpu, ram].
; "seq" counts the points each scale has had, so a push can tell what's new.
; "times" holds each point's time (Unix seconds, UTC) beside it: a 10-second or
; minute point takes the time of its last second. Times, not places, date a
; point, so they stay right after sleep or a late timer (2.0.0 manual pass).
NewMetricHistory() {
    return Map("seconds", [], "tens", [], "minutes", [], "tick", 0
        , "seq", Map("seconds", 0, "tens", 0, "minutes", 0)
        , "times", Map("seconds", [], "tens", [], "minutes", []))
}

UnixNow() {
    return DateDiff(A_NowUTC, "19700101000000", "Seconds")
}

; RetroAchievements' summary or recent games kept on disk (2.2.0), so Games
; shows the last ones at once after a start: the user it's for and when it was
; fetched (Unix seconds) on the first line, then the reply as it came.
RaDiskCacheText(user, unix, text) {
    return user "`t" unix "`n" text
}

; The reply and when it was fetched, if the file is the given user's and holds
; JSON; "" otherwise. User names compare without case, as the site's do.
ParseRaDiskCache(content, user) {
    newline := InStr(content, "`n")
    if (!newline || user = "")
        return ""
    if !RegExMatch(SubStr(content, 1, newline - 1), "^([^\t\r\n]+)\t(\d{1,11})\r?$", &head) || head[1] != user
        return ""
    text := SubStr(content, newline + 1)
    if !RegExMatch(text, "^\s*[\{\[]")
        return ""
    return Map("at", Integer(head[2]), "text", text)
}

; ---- each game's time on all devices (2.20.0)
; A game's record (API_GetGameInfoAndUserProgress) has the user's time in it
; on every device, in seconds; 0 when it says none (null), -1 when it doesn't
; say.
RaPlaytimeFromReply(text) {
    if RegExMatch(text, '"UserTotalPlaytime"\s*:\s*(\d{1,10})\b', &m)
        return Integer(m[1])
    return RegExMatch(text, '"UserTotalPlaytime"\s*:\s*null\b') ? 0 : -1
}

; data\retroachievements-playtime.txt: the user's name; when the last whole
; Sync now ended, if one has ("synced", Unix seconds); then a game a line: its
; id, seconds and when they were fetched (Unix seconds), split by tabs.
RaPlaytimesText(user, times, synced := 0) {
    text := user "`n" (synced ? "synced`t" synced "`n" : "")
    for id, entry in times
        text .= id "`t" entry["seconds"] "`t" entry["at"] "`n"
    return text
}

; When the file's last whole sync ended; 0 for none, or another user's file.
RaPlaytimesSyncedAt(content, user) {
    lines := StrSplit(content, "`n", "`r")
    if (user = "" || !lines.Length || lines[1] != user)
        return 0
    for line in lines
        if (A_Index > 1 && RegExMatch(line, "^synced\t(\d{9,11})$", &m))
            return Integer(m[1])
    return 0
}

; ---- Sync now (2.20.0)
; Each game id in the list of games played (FetchRaCompletion's pages), once,
; in the list's order, at most 2,000.
RaCompletionIds(pages) {
    ids := [], seen := Map(), pos := 1
    while (pos := RegExMatch(pages, '"GameID"\s*:\s*"?([1-9]\d{0,8})\b', &m, pos)) {
        pos += m.Len
        if seen.Has(m[1])
            continue
        seen[m[1]] := true
        ids.Push(m[1])
        if (ids.Length >= 2000)
            break
    }
    return ids
}

; A page of the recently played list (API_GetUserRecentlyPlayedGames, a list
; of flat records): each game's id and when it was last played, in Unix
; seconds from the site's UTC; how many records the page held; its oldest time.
ParseRaRecentPlayed(text) {
    played := Map(), count := 0, oldest := 0, pos := 1
    while (pos := RegExMatch(text, "\{[^{}]*\}", &item, pos)) {
        pos += item.Len
        count++
        if !RegExMatch(item[0], '"GameID"\s*:\s*"?([1-9]\d{0,8})\b', &id)
            || !RegExMatch(item[0], '"LastPlayed"\s*:\s*"(\d{4})-(\d\d)-(\d\d) (\d\d):(\d\d):(\d\d)"', &at)
            continue
        stamp := at[1] at[2] at[3] at[4] at[5] at[6]
        if !IsTime(stamp)
            continue
        unix := DateDiff(stamp, "19700101000000", "Seconds")
        played[id[1]] := played.Has(id[1]) ? Max(played[id[1]], unix) : unix
        oldest := oldest ? Min(oldest, unix) : unix
    }
    return Map("played", played, "count", count, "oldest", oldest)
}

; Whether Sync now reads the list's next page: only after a full one (50), at
; most 2,000 games back, and while the page's oldest game was played after the
; last whole sync; every game played before it was asked for then.
RaRecentGoesOn(page, offset, syncedAt) {
    return page["count"] >= 50 && offset + 50 < 2000 && page["oldest"] > syncedAt
}

; What Sync now asks for, in the list's order: each game with no time kept, or
; played there since its time was. A game the recently played list has and
; the list of games played doesn't yet is asked too.
RaSyncQueue(ids, played, times) {
    all := ids.Clone(), listed := Map()
    for id in ids
        listed[id] := true
    for id in played
        if !listed.Has(id)
            all.Push(id)
    queue := []
    for id in all
        if (!times.Has(id) || (played.Has(id) && played[id] > times[id]["at"]))
            queue.Push(id)
    return queue
}

; The file's times if it's the given user's (names compare without case, as
; the site's do); a line that isn't one is passed over.
ParseRaPlaytimes(content, user) {
    times := Map()
    lines := StrSplit(content, "`n", "`r")
    if (user = "" || !lines.Length || lines[1] != user)
        return times
    for line in lines
        if (A_Index > 1 && RegExMatch(line, "^([1-9]\d{0,8})\t(\d{1,10})\t(\d{9,11})$", &m))
            times[m[1]] := Map("seconds", Integer(m[2]), "at", Integer(m[3]))
    return times
}

MetricHistoryLimits() {
    return Map("seconds", 300, "tens", 360, "minutes", 1440)
}

IsMetricHistoryScale(scale) {
    return scale == "seconds" || scale == "tens" || scale == "minutes"
}

AddMetricSample(history, cpu, ram, time := "") {
    if (time = "")
        time := UnixNow()
    limits := MetricHistoryLimits()
    PushMetricPoint(history, "seconds", [Round(cpu), Round(ram)], limits, time)
    history["tick"] += 1
    if (Mod(history["tick"], 10) = 0)
        PushMetricPoint(history, "tens", SummarizeMetricPoints(history["seconds"], 10), limits, time)
    if (Mod(history["tick"], 60) = 0)
        PushMetricPoint(history, "minutes", SummarizeMetricPoints(history["tens"], 6), limits, time)
}

PushMetricPoint(history, scale, point, limits, time) {
    list := history[scale]
    times := history["times"][scale]
    list.Push(point)
    times.Push(time)
    if (list.Length > limits[scale]) {
        list.RemoveAt(1, list.Length - limits[scale])
        times.RemoveAt(1, times.Length - limits[scale])
    }
    history["seq"][scale] += 1
}

; The newest `count` points as one: their average and their highest peak.
SummarizeMetricPoints(list, count) {
    first := Max(1, list.Length - count + 1)
    cpuSum := ramSum := cpuPeak := ramPeak := 0
    taken := 0
    loop list.Length - first + 1 {
        point := list[first + A_Index - 1]
        cpuSum += point[1]
        ramSum += point[2]
        cpuPeak := Max(cpuPeak, point.Length >= 4 ? point[3] : point[1])
        ramPeak := Max(ramPeak, point.Length >= 4 ? point[4] : point[2])
        taken += 1
    }
    if !taken
        return [0, 0, 0, 0]
    return [Round(cpuSum / taken), Round(ramSum / taken), cpuPeak, ramPeak]
}

MetricHistoryJson(history, scale) {
    json := "["
    for index, point in history[scale] {
        json .= (index > 1 ? "," : "") "["
        for part, value in point
            json .= (part > 1 ? "," : "") value
        json .= "]"
    }
    return json "]"
}

MetricHistoryTimesJson(history, scale) {
    return "[" JoinArray(history["times"][scale], ",") "]"
}

; PCSX2's covers show the case at an angle, with a banner across the top (2.0.0).
; The page centers one on its art.
IsAngledCover(emulator, cover) {
    return emulator = "pcsx2" && cover != ""
}

; ---- Podium extras (2.0.0) ----

; Open-Meteo's forecast for a place: one fixed address, the place rounded to two
; decimals (about a kilometer), US units, today and the next two days.
WeatherUrl(latitude, longitude) {
    if !(IsNumber(latitude) && IsNumber(longitude) && Abs(latitude) <= 90 && Abs(longitude) <= 180)
        throw Error("The location isn't valid.")
    return "https://api.open-meteo.com/v1/forecast?latitude=" Format("{:.2f}", latitude) "&longitude=" Format("{:.2f}", longitude)
        . "&current=temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,wind_speed_10m"
        . "&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max"
        . "&temperature_unit=fahrenheit&wind_speed_unit=mph&timezone=auto&forecast_days=3"
}

; The forecast's reply, before it's kept (2.14.2: HttpGetAsync's check for it).
; A shape check only; the page parses it strictly.
WeatherChecked(text) {
    if !RegExMatch(text, '^\s*\{[\s\S]*"current"[\s\S]*\}\s*$')
        throw Error("response is not a forecast")
}

; The adapters that carry traffic: hardware interfaces that are up, not their
; filter layers, the loopback, or a VPN riding on one of them. Bytes in and out
; since Windows started, and the name of the busiest.
; MIB_IF_TABLE2 (iphlpapi): a count, then 1352-byte MIB_IF_ROW2 rows from offset 8.
ReadNetworkTotals() {
    table := 0
    if (DllCall("iphlpapi\GetIfTable2", "Ptr*", &table, "UInt") != 0)
        throw Error("GetIfTable2 failed.")
    totals := Map("in", 0, "out", 0, "name", "")
    busiest := -1
    try {
        count := NumGet(table, 0, "UInt")
        Loop Min(count, 512) {
            row := table + 8 + (A_Index - 1) * 1352
            flags := NumGet(row, 1152, "UChar")      ; bit 1: hardware; bit 2: a filter
            if (!(flags & 1) || (flags & 2) || NumGet(row, 1156, "UInt") != 1 || NumGet(row, 1128, "UInt") = 24)
                continue
            received := NumGet(row, 1208, "UInt64")
            totals["in"] += received
            totals["out"] += NumGet(row, 1280, "UInt64")
            if (received > busiest) {
                busiest := received
                totals["name"] := StrGet(row + 28, 256, "UTF-16")
            }
        }
    } finally {
        DllCall("iphlpapi\FreeMibTable", "Ptr", table)
    }
    return totals
}

; Every process this user can read: its processor time (100 ns units, kernel and
; user) and working set (bytes), keyed by id and start time so a reused id isn't
; mistaken for the old process. Names are looked up once per process.
; Whether two readings, ms apart on A_TickCount, make a fair rate (2.2.0): at
; least half a second, and no more than 10 s, so the first reading after
; Maestro was hidden starts afresh rather than averaging the hidden hours.
RateSpanUsable(earlier, later) {
    return later - earlier >= 500 && later - earlier <= 10000
}

ReadProcessUsage() {
    static names := Map()
    ids := Buffer(4096 * 4, 0)
    if !DllCall("kernel32\K32EnumProcesses", "Ptr", ids, "UInt", ids.Size, "UInt*", &bytes := 0)
        throw Error("EnumProcesses failed.")
    processes := Map()
    seen := Map()
    counters := Buffer(72, 0)
    path := Buffer(1040, 0)
    Loop bytes // 4 {
        id := NumGet(ids, (A_Index - 1) * 4, "UInt")
        if !id
            continue
        handle := DllCall("OpenProcess", "UInt", 0x1000, "Int", 0, "UInt", id, "Ptr")      ; PROCESS_QUERY_LIMITED_INFORMATION
        if !handle
            continue
        try {
            if !DllCall("GetProcessTimes", "Ptr", handle, "Int64*", &created := 0, "Int64*", &exited := 0, "Int64*", &kernel := 0, "Int64*", &user := 0)
                continue
            key := id "|" created
            seen[key] := true
            if !names.Has(key) {
                size := 520
                names[key] := DllCall("QueryFullProcessImageNameW", "Ptr", handle, "UInt", 0, "Ptr", path, "UInt*", &size)
                    ? ProcessFileName(StrGet(path, size, "UTF-16")) : ""
            }
            NumPut("UInt", 72, counters, 0)
            memory := DllCall("kernel32\K32GetProcessMemoryInfo", "Ptr", handle, "Ptr", counters, "UInt", 72) ? NumGet(counters, 16, "UPtr") : 0
            processes[key] := Map("name", names[key], "cpu", kernel + user, "memory", memory)
        } finally {
            DllCall("CloseHandle", "Ptr", handle)
        }
    }
    for key in [names*]
        if !seen.Has(key)
            names.Delete(key)
    return Map("time", A_TickCount, "processes", processes)
}

; "C:\Program Files\Vivaldi\vivaldi.exe" -> "vivaldi".
ProcessFileName(path) {
    SplitPath(path, , , , &base)
    return RegExReplace(base, "[\x00-\x1F]")
}

; The n largest of [name, value] pairs, largest first.
TopEntries(list, n) {
    sorted := []
    for entry in list {
        at := sorted.Length + 1
        for index, other in sorted
            if (entry[2] > other[2]) {
                at := index
                break
            }
        sorted.InsertAt(at, entry)
        if (sorted.Length > n)
            sorted.Pop()
    }
    return sorted
}

; ---- Bringing an app's window forward (2.7.1) ----

; Which of an app's windows to bring forward: the first on this desktop,
; else the first whose desktop is known, else the first. Each is a Map of
; "hwnd", "here" (shown on this desktop) and "desktop" (0-based, or -1 when
; unknown or pinned to every desktop). Returns that Map, or "" for none.
PickFocusWindow(windows) {
    for window in windows
        if window["here"]
            return window
    for window in windows
        if (window["desktop"] >= 0)
            return window
    return windows.Length ? windows[1] : ""
}

; An app's main window, by its shape (2.10.0): not owned by another window, not
; a tool or never-activated window, with a caption, and big enough to be one.
; Browsers keep other visible windows (popups, helpers) that mustn't win.
IsMainAppWindow(style, exStyle, owned, width, height) {
    return !owned && !(exStyle & 0x80) && !(exStyle & 0x08000000)
        && (style & 0xC00000) = 0xC00000 && width >= 160 && height >= 100
}

; Where a desktop gesture goes (2.10.0): the desktop beside `current` (from 0)
; to the left (direction < 0) or right, or -1 past either end or when unknown.
AdjacentDesktop(current, direction, count) {
    if (current < 0 || count < 1 || current >= count)
        return -1
    target := current + (direction < 0 ? -1 : 1)
    return (target >= 0 && target < count) ? target : -1
}

; A Super + arrow that came from a mouse's desktop gesture (2.10.0): Logi
; Options+ sends Ctrl + Win + arrow, so Ctrl and Win are down with it, which
; Super + arrow on the keyboard never has.
IsDesktopGesture(ctrlDown, winDown) => ctrlDown && winDown

; ---- The power tray's volume (2.11.0) ----

; A volume the page asked for, as a whole number from 0 to 100, or "" for
; anything else: one to three digits only, no sign, space or decimal point.
VolumeLevel(content) {
    if !RegExMatch(content, "^\d{1,3}$")
        return ""
    level := Integer(content)
    return level <= 100 ? level : ""
}

; ==========================================
; BACKUPS (2.1.0)
; ==========================================

; The time of day the daily backup runs, as HHmm.
ValidateBackupTime(value) {
    value := Trim(String(value))
    if RegExMatch(value, "^([01]\d|2[0-3])[0-5]\d$")
        return value
    throw Error("The backup time must be a time of day.")
}

; Where backups go: a folder (not a whole drive) by its full path on a lettered
; drive, outside Maestro's own folder, which git watches. Whether the drive is
; inside this PC is asked of Windows by the caller.
ValidateBackupsFolder(value, ownFolder) {
    value := RTrim(Trim(String(value)), "\")
    if (value = "")
        throw Error("Choose a folder for backups.")
    if RegExMatch(value, "^[A-Za-z]:$")
        throw Error("Choose or make a folder on that drive, such as " value "\Maestro-Backups.")
    if (StrLen(value) > 200 || !RegExMatch(value, '^[A-Za-z]:(\\[^\\/:*?"<>|\x00-\x1F]+)+$'))
        throw Error("The backups folder must be a full path on a drive of this PC.")
    for part in StrSplit(SubStr(value, 4), "\") {
        if (part = "." || part = ".." || RegExMatch(part, "[ .]$") || RegExMatch(part, "^ "))
            throw Error("The backups folder must be a full path on a drive of this PC.")
    }
    ownFolder := RTrim(ownFolder, "\")
    if (ownFolder != "" && InStr(value "\", ownFolder "\") = 1)
        throw Error("Backups can't go inside Maestro's own folder.")
    return value
}

; Whether the daily backup is due. now and lastAttempt are yyyyMMddHHmmss and
; time is HHmm. It's due when nothing has been tried since that time of day last
; came round, which also catches up after the PC was off; after a failure, it's
; tried again once an hour.
BackupDue(now, time, lastAttempt, lastResult) {
    scheduled := SubStr(now, 1, 8) time "00"
    if (now < scheduled)
        scheduled := DateAdd(scheduled, -1, "Days")
    if (!RegExMatch(lastAttempt, "^\d{14}$") || lastAttempt < scheduled)
        return true
    if (lastResult = "failed")
        return DateDiff(now, lastAttempt, "Minutes") >= 60
    return false
}

; Whether the daily backup still waits for Maestro's start (2.3.0). The first
; 5 minutes after a start are start-up's: a catch-up backup a minute in
; collided with it and failed.
BackupWaitsForStart(msSinceStart) {
    return msSinceStart < 300000
}

; The logo's swing as the page draws it (mark-swing, 2.2.0), for the start
; screen: degrees left of its rest, ms into the swing. 850 ms strokes, out to
; 40 degrees and back, each eased by cubic-bezier(.37, 0, .63, 1); the page's
; has four (3.4 s), the start screen's two (one movement, 1.7 s). At rest
; before and after.
MarkSwingAngle(ms, strokes := 4) {
    if (ms <= 0 || ms >= strokes * 850)
        return 0
    stroke := Floor(ms / 850)
    eased := CubicBezierEase((ms - stroke * 850) / 850, .37, 0, .63, 1)
    return 40 * (Mod(stroke, 2) ? 1 - eased : eased)
}

; CSS's cubic-bezier(x1, y1, x2, y2) at x (0 to 1): the curve's t for x by
; halving, then its y there.
CubicBezierEase(x, x1, y1, x2, y2) {
    low := 0.0, high := 1.0
    loop 40 {
        t := (low + high) / 2
        if (3 * (1 - t) ** 2 * t * x1 + 3 * (1 - t) * t ** 2 * x2 + t ** 3 < x)
            low := t
        else
            high := t
    }
    t := (low + high) / 2
    return 3 * (1 - t) ** 2 * t * y1 + 3 * (1 - t) * t ** 2 * y2 + t ** 3
}

; A backup's result as one line of plain text for the page and the log.
TidyBackupDetail(text) {
    text := Trim(RegExReplace(String(text), "[\x00-\x1F\x7F]+", " "))
    return StrLen(text) > 200 ? SubStr(text, 1, 199) "…" : text
}

; ==========================================
; ROUTINES (2.12.0)
; ==========================================

; A routine is a named list of steps, run one after another when the user
; starts it. A step only uses what Maestro already knows: a saved
; arrangement, a desktop, the volume (the output's or an app's), one of the palette's apps, a custom
; command or a game by its name or id, a page of Maestro, a media key, or a
; wait. Never a program path, a power action or an audio device.
; Routines are kept as text, one line each:
;   routine<Tab>Name
;   step<Tab>kind<Tab>argument
; data\routines.txt holds them, and the page sends the whole set in the
; same form when they change.

RoutineLimits() => Map("routines", 30, "steps", 40, "wait", 600, "desktops", 20)

; The apps a routine may open: the palette's own, without Lock, Toggle mute
; and Reload, which aren't things to do partway through a sequence.
RoutineLaunchIds() => "everything,claude,explorer,vivaldi,terminal,calculator,taskmanager,settings,downloads,projects,snipping"

RoutinePages() => "home,notes,calendar,workspaces,games,dashboard,sounds,commands,conservatory,settings"

RoutineMediaKeys() => "playpause,next,previous,stop"

; What can start a routine besides the user (2.13.0): any game starting, one
; of Now playing's sources starting, or a particular Steam game. Emulator
; games are known only by their window titles, so they can't be named.
RoutineSources() => "steam,retroarch,dolphin,pcsx2,pso"

; A source's name as people write it.
PlaySourceName(source) {
    static names := Map("steam", "Steam", "retroarch", "RetroArch", "dolphin", "Dolphin", "pcsx2", "PCSX2", "pso", "PSO")
    return names.Has(source) ? names[source] : "a game"
}

; A routine's trigger, checked and made plain: "" (by hand only), "any", a
; source, or a Steam game's id; else throws.
ValidateRoutineTrigger(text) {
    text := StrLower(Trim(text))
    if (text = "" || text = "any" || InStr("," RoutineSources() ",", "," text ","))
        return text
    if RegExMatch(text, "^st:\d{1,10}$")
        return text
    throw Error("A routine starts by hand, when a game starts, when Steam, RetroArch, Dolphin, PCSX2 or PSO starts, or when a Steam game starts.")
}

; The routine to start as a game starts, or "". `started` lists what began
; this time, as Maps of "source" (Now playing's name for it) and "id" (a
; Steam game's, else ""). The most particular trigger wins: the game, then
; its source, then any game.
GameStartRoutine(routines, started) {
    for want in ["id", "source", "any"] {
        for game in started {
            key := want = "any" ? "any" : game[want]
            if (key = "")
                continue
            for routine in routines
                if (routine.Has("when") && routine["when"] = key)
                    return routine
        }
    }
    return ""
}

; Which play sessions are new since the last look: Maps of "source" and
; "id", from the sessions before (source to Map("owner")) and the ones seen
; now (source to Map("owner", "id")). A session is new when its source wasn't
; playing or now has another owner (a new process, another Steam game).
StartedPlaySessions(before, now) {
    started := []
    for source, session in now {
        previous := before.Has(source) ? before[source] : 0
        if !IsObject(previous) || previous["owner"] != session["owner"]
            started.Push(Map("source", source, "id", session.Has("id") ? session["id"] : ""))
    }
    return started
}

ValidateRoutineName(name) {
    name := Trim(name)
    if (name = "" || StrLen(name) > 48)
        throw Error("Routine names must be 1–48 characters.")
    if RegExMatch(name, "[\x00-\x1F\x7F|]")
        throw Error("Routine names cannot contain control characters or |.")
    return name
}

; One step, checked and made plain: returns Map("kind", "arg"), or throws
; with a message that names what's wrong.
ValidateRoutineStep(kind, arg) {
    kind := StrLower(Trim(kind))
    arg := Trim(arg)
    limits := RoutineLimits()
    switch kind {
        case "workspace":
            arg := IsDefaultWorkspaceName(arg) ? "Default" : ValidateWorkspaceName(arg)
        case "desktop":
            if !RegExMatch(arg, "^\d{1,2}$") || Integer(arg) < 1 || Integer(arg) > limits["desktops"]
                throw Error("A desktop step needs a desktop number from 1 to " limits["desktops"] ".")
            arg := String(Integer(arg))
        case "volume":
            level := VolumeLevel(arg)
            if (level = "")
                throw Error("A volume step needs a level from 0 to 100.")
            arg := String(level)
        case "appvolume":
            parsed := ParseAppVolume(arg)
            if !IsObject(parsed)
                throw Error("An app volume step needs an app and a level from 0 to 100.")
            arg := parsed["app"] "|" parsed["level"]
        case "launch":
            arg := StrLower(arg)
            if (arg = "" || !InStr("," RoutineLaunchIds() ",", "," arg ","))
                throw Error("That app can't be opened by a routine.")
        case "command":
            if (arg = "" || StrLen(arg) > 48 || RegExMatch(arg, "[\x00-\x1F\x7F|]"))
                throw Error("A command step needs the name of a custom command.")
        case "game":
            arg := ValidateGameId(arg)
        case "page":
            arg := StrLower(arg)
            if (arg = "" || !InStr("," RoutinePages() ",", "," arg ","))
                throw Error("That isn't a page of Maestro.")
        case "media":
            arg := StrLower(arg)
            if (arg = "" || !InStr("," RoutineMediaKeys() ",", "," arg ","))
                throw Error("A media step plays or pauses, or goes to the next or previous track, or stops.")
        case "wait":
            if !RegExMatch(arg, "^\d{1,3}$") || Integer(arg) < 1 || Integer(arg) > limits["wait"]
                throw Error("A wait is 1 to " limits["wait"] " seconds.")
            arg := String(Integer(arg))
        default:
            throw Error("A routine can't do that step.")
    }
    return Map("kind", kind, "arg", arg)
}

; Reads routines from their text. Strict (saving): the first problem throws,
; so nothing half-checked is stored. Lenient (loading a file that may be
; older or edited by hand): a bad step or routine is left out and its
; problem listed, and the rest load. Returns Map("routines", Array of
; Map("name", "steps"), "problems", Array of text).
ParseRoutines(text, lenient := false) {
    limits := RoutineLimits()
    routines := [], problems := [], names := Map(), triggers := Map(), current := ""
    names.CaseSense := false
    Fail(message) {
        if !lenient
            throw Error(message)
        problems.Push(message)
    }
    for index, line in StrSplit(text, "`n", "`r") {
        if (Trim(line, " `t") = "")
            continue
        fields := StrSplit(line, "`t")
        try {
            if (fields[1] = "routine" && fields.Length = 2) {
                current := 0   ; until this routine is checked: its steps go with it
                name := ValidateRoutineName(fields[2])
                if names.Has(name)
                    throw Error("Two routines are named “" name "”.")
                if (routines.Length >= limits["routines"])
                    throw Error("At most " limits["routines"] " routines are kept.")
                names[name] := true
                current := Map("name", name, "steps", [], "when", "")
                routines.Push(current)
            } else if (fields[1] = "when" && fields.Length = 2) {
                ; 2.13.0. A routine a game starts can't start a game itself,
                ; so one game can't set off a chain of them.
                if (current == 0)
                    continue
                if !IsObject(current)
                    throw Error("Line " index ": a trigger comes before any routine.")
                if (current["when"] != "")
                    throw Error("“" current["name"] "” has two triggers.")
                trigger := ValidateRoutineTrigger(fields[2])
                if (trigger = "")
                    continue
                for step in current["steps"]
                    if (step["kind"] = "game")
                        throw Error("“" current["name"] "” starts a game, so a game starting can't start it.")
                if triggers.Has(trigger)
                    throw Error("“" triggers[trigger] "” and “" current["name"] "” would start at the same time.")
                triggers[trigger] := current["name"]
                current["when"] := trigger
            } else if (fields[1] = "step" && fields.Length = 3) {
                if (current == 0)
                    continue
                if !IsObject(current)
                    throw Error("Line " index ": a step comes before any routine.")
                if (current["steps"].Length >= limits["steps"])
                    throw Error("“" current["name"] "” has more than " limits["steps"] " steps.")
                step := ValidateRoutineStep(fields[2], fields[3])
                if (step["kind"] = "game" && current["when"] != "")
                    throw Error("“" current["name"] "” starts when a game does, so it can't start a game.")
                current["steps"].Push(step)
            } else {
                throw Error("Line " index " of the routines isn't a routine, a trigger or a step.")
            }
        } catch as err {
            Fail(err.Message)
        }
    }
    return Map("routines", routines, "problems", problems)
}

FormatRoutines(routines) {
    text := ""
    for routine in routines {
        text .= "routine`t" routine["name"] "`n"
        if (routine.Has("when") && routine["when"] != "")
            text .= "when`t" routine["when"] "`n"
        for step in routine["steps"]
            text .= "step`t" step["kind"] "`t" step["arg"] "`n"
    }
    return text
}

; The routine with this name (any case), or "".
FindRoutine(routines, name) {
    for routine in routines
        if (StrLower(routine["name"]) = StrLower(Trim(name)))
            return routine
    return ""
}

; ---- The per-app mixer (2.12.0) ----

; Which app's sound a request names: "system" (Windows' own sounds),
; "maestro" (Maestro's own process), or a program's file name, such as
; vivaldi.exe. Returns it in lowercase, or "" when it isn't one of those.
AppVolumeId(text) {
    text := StrLower(Trim(text))
    if (text = "system" || text = "maestro")
        return text
    return RegExMatch(text, "^[a-z0-9][a-z0-9 ._()+-]{0,59}\.exe$") ? text : ""
}

; "app|level" (the tray's slider and a routine's step): Map("app", "level"),
; or "" for anything else.
ParseAppVolume(content) {
    parts := StrSplit(content, "|")
    if (parts.Length != 2)
        return ""
    app := AppVolumeId(parts[1])
    level := VolumeLevel(parts[2])
    return (app = "" || level = "") ? "" : Map("app", app, "level", level)
}

; What the tray calls an app: Windows' own name for a session when it has a
; plain one, else the program's file name (as Windows has it) without .exe.
AppVolumeLabel(name, displayName := "") {
    if (name = "system")
        return "System sounds"
    if (name = "maestro")
        return "Maestro"
    if (displayName != "" && SubStr(displayName, 1, 1) != "@" && StrLen(displayName) <= 60)
        return displayName
    name := RegExReplace(name, "i)\.exe$")
    if (name = "msedgewebview2")
        return "Edge WebView2"
    if RegExMatch(name, "i)^autohotkey(32|64|u32|u64|a32)?$")
        return "AutoHotkey"
    return StrUpper(SubStr(name, 1, 1)) SubStr(name, 2)
}

; How long to wait after a step before the next: a wait step's own time,
; otherwise a moment, so a window that just opened or moved can settle.
RoutineStepDelay(step) => step["kind"] = "wait" ? Integer(step["arg"]) * 1000 : 250

; ---- Base64 (2.14.2): one encoder for the calendar's sign-in, covers, console
; pictures and sounds. Standard base64 on one line; "" for no bytes (which
; Windows refuses) or when Windows can't encode them.
BytesToBase64(bytes, size) {
    if (size <= 0)
        return ""
    flags := 0x40000001                              ; CRYPT_STRING_BASE64 | CRYPT_STRING_NOCRLF
    if !DllCall("Crypt32\CryptBinaryToStringW", "Ptr", bytes, "UInt", size, "UInt", flags, "Ptr", 0, "UInt*", &chars := 0)
        return ""
    text := Buffer(chars * 2)
    if !DllCall("Crypt32\CryptBinaryToStringW", "Ptr", bytes, "UInt", size, "UInt", flags, "Ptr", text, "UInt*", &chars)
        return ""
    return StrGet(text, chars, "UTF-16")
}

; Text as UTF-8, in base64: the calendar's Basic sign-in.
Base64Text(text) {
    size := StrPut(text, "UTF-8") - 1
    bytes := Buffer(size + 1)
    StrPut(text, bytes, "UTF-8")
    return BytesToBase64(bytes, size)
}

; ---- Super chords (2.14.3) ----
; AutoHotkey fires a chord whenever its keyboard hook believes Super is held,
; and the hook can believe that long after Super came up: when a release never
; reached it (Super let go while the sign-in or lock screen had the keyboard, or
; a key-down from the keyboard with no release), every letter acted as a chord.
; Why a chord mustn't fire, or "" when it may. pressStart is when Maestro saw
; this press of Super begin (0 when it hasn't yet, or the press is over);
; windowsDown is whether Windows has Super down.
SuperChordRefusal(pressStart, now, windowsDown) {
    if !windowsDown
        return "Windows has Super up"
    if (pressStart && now - pressStart > 30000)
        return "Super has been down for over 30 s"
    return ""
}

; ---- An INI file built in memory (2.14.5) ----
; IniWrite rewrites the whole file for each key, so saving an arrangement, some
; 250 keys into a new file, took 0.1 to 2 s; built here and written once, the
; same file takes under a millisecond. Keys go as IniWrite places them:
; sections in the order first written, each key where it was first written
; (written again, it keeps its place), names matched without regard to case.
IniTextNew() {
    sections := Map()
    sections.CaseSense := "Off"
    return { order: [], sections: sections }
}

IniTextSet(ini, section, key, value) {
    section := String(section), key := String(key)      ; a Map tells 1 from "1"
    if !ini.sections.Has(section) {
        values := Map()
        values.CaseSense := "Off"
        ini.order.Push(section)
        ini.sections[section] := { keys: [], values: values }
    }
    entry := ini.sections[section]
    if !entry.values.Has(key)
        entry.keys.Push(key)
    entry.values[key] := String(value)
}

; The text IniWrite leaves: each line ended by CR LF, no blank lines between
; sections. Write it as UTF-16, as IniWrite makes a new file.
IniText(ini) {
    text := ""
    for section in ini.order {
        entry := ini.sections[section]
        text .= "[" section "]`r`n"
        for key in entry.keys
            text .= key "=" entry.values[key] "`r`n"
    }
    return text
}

; ---- Super + arrows (2.14.5) ----
; Each arrow acts at once. A quarter is Left or Right, then Up or Down within
; 150 ms: the half shows, then the quarter. Up or Down first, then Left or
; Right, is refused with a notice saying how: Down has minimized the window, so
; the side arrow would move whichever came forward, and Up has maximized it.
; `last` is the arrow acted on within the last 150 ms, or "". The plan's kind is
; "move" (target: the arrow), "quarter" (target: top-left and so on) or
; "refuse" (target: the notice).
WindowArrowPlan(last, direction) {
    side := (direction = "left" || direction = "right")
    lastSide := (last = "left" || last = "right")
    if (lastSide && !side)
        return { kind: "quarter", target: (direction = "up" ? "top-" : "bottom-") last }
    if (last != "" && !lastSide && side)
        return { kind: "refuse", target: WindowQuarterHint(last, direction) }
    return { kind: "move", target: direction }
}

; The notice for Up or Down first, naming the quarter that was meant.
WindowQuarterHint(vertical, side) {
    named := (direction) => StrUpper(SubStr(direction, 1, 1)) SubStr(direction, 2)
    return "Quarters start with Left or Right: Super + " named(side) ", then " named(vertical) "."
}

; ---- Bringing back minimized windows (2.14.5) ----
; Every minimize is noted, newest last, as a group: one window, or the windows
; Super + Shift + Down minimized together (the one in front first). A window
; noted again leaves its old group for the new one. At most `cap` are kept.
MinimizedNote(groups, windows, cap := 20) {
    for hwnd in windows
        MinimizedForget(groups, hwnd)
    if windows.Length
        groups.Push(windows.Clone())
    while (groups.Length > cap)
        groups.RemoveAt(1)
    return groups
}

MinimizedForget(groups, hwnd) {
    index := groups.Length
    while (index >= 1) {
        windows := groups[index]
        position := windows.Length
        while (position >= 1) {
            if (windows[position] = hwnd)
                windows.RemoveAt(position)
            position--
        }
        if !windows.Length
            groups.RemoveAt(index)
        index--
    }
}

; The windows to bring back: those of the newest group with any still minimized
; on this desktop, in the group's order. stateOf(hwnd) says "here" (minimized,
; on this desktop), "elsewhere" (minimized on another desktop: kept for when
; you're there) or anything else (closed or restored: forgotten). The groups
; are updated as they're looked at; with none here, the array is empty.
MinimizedPick(groups, stateOf) {
    index := groups.Length
    while (index >= 1) {
        here := [], kept := []
        for hwnd in groups[index] {
            state := stateOf(hwnd)
            if (state = "here")
                here.Push(hwnd)
            else if (state = "elsewhere")
                kept.Push(hwnd)
        }
        if kept.Length
            groups[index] := kept
        else
            groups.RemoveAt(index)
        if here.Length
            return here
        index--
    }
    return []
}


; ---- Printer (2.15.0)

; What's wrong with the Printer module's settings under [Printer] in
; secrets.ini, or "" when nothing is. The same rules as check_settings in
; lib\printer_status.py: the printer's address on the home network (10/8,
; 172.16/12 or 192.168/16, written plainly), so its access code never leaves
; it; its serial; its LAN access code; and its certificate's SHA-256
; fingerprint, which the helper checks before the code is sent. No message
; repeats what was given.
PrinterSettingsProblem(host, serial, code, fingerprint) {
    octet := "(0|[1-9]\d{0,2})"
    if !RegExMatch(host, "^" octet "\." octet "\." octet "\." octet "$", &ip)
        || Integer(ip[1]) > 255 || Integer(ip[2]) > 255 || Integer(ip[3]) > 255 || Integer(ip[4]) > 255
        return "Host under [Printer] must be the printer's IP address, such as 192.168.1.20."
    a := Integer(ip[1]), b := Integer(ip[2])
    if !(a = 10 || (a = 172 && b >= 16 && b <= 31) || (a = 192 && b = 168))
        return "Host under [Printer] must be an address on your home network."
    if !RegExMatch(serial, "^[A-Z0-9]{8,20}$")
        return "Serial under [Printer] must be the printer's serial number."
    if !RegExMatch(code, "^[A-Za-z0-9]{6,16}$")
        return "AccessCode under [Printer] must be the printer's LAN access code."
    if !RegExMatch(RegExReplace(fingerprint, "[\s:]"), "^[0-9A-Fa-f]{64}$")
        return "Fingerprint under [Printer] must be the printer's certificate fingerprint (SHA-256)."
    return ""
}

; The folder of the Python a venv was made from: its pyvenv.cfg's home line.
PythonHomeFromVenvConfig(text) {
    return RegExMatch(text, "m)^\s*home\s*=\s*(.+?)\s*$", &found) ? found[1] : ""
}

; ---- The printer's maintenance log (2.15.0)
; data\printer-care.txt keeps it, and the page sends the whole log in the same
; form: a line for each task (its name, and every how many days it's due, 0
; for no interval), each followed by the days it was done:
;   task<TAB>Lubricate the lead screws<TAB>90
;   done<TAB>2026-11-12
PrinterCareLimits() => Map("tasks", 12, "dates", 20, "name", 48, "every", 730)

; The log checked and made plain: an array of Map("name", "every", "done"),
; each task's dates newest first, each once, the newest 20 kept. A date must be
; a real day from 2000 to today. Strict (what the page sends), the first
; problem throws, saying what's wrong; lenient (the file, perhaps edited by
; hand), a bad line is passed over, and a bad task's dates with it.
ParsePrinterCare(text, lenient := false, today := "") {
    limits := PrinterCareLimits()
    today := today != "" ? today : FormatTime(, "yyyy-MM-dd")
    tasks := [], names := Map(), current := ""
    names.CaseSense := false
    for index, line in StrSplit(text, "`n", "`r") {
        if (Trim(line, " `t") = "")
            continue
        fields := StrSplit(line, "`t")
        try {
            if (fields[1] = "task" && fields.Length = 3) {
                current := 0   ; until this task is checked: its dates go with it
                name := Trim(fields[2])
                if (name = "" || StrLen(name) > limits["name"])
                    throw Error("A task's name must be 1–" limits["name"] " characters.")
                if RegExMatch(name, "[\x00-\x1F\x7F]")
                    throw Error("A task's name can't hold control characters.")
                if names.Has(name)
                    throw Error("Two tasks are named “" name "”.")
                if !RegExMatch(fields[3], "^\d{1,3}$") || Integer(fields[3]) > limits["every"]
                    throw Error("“" name "” must come due every 0 to " limits["every"] " days.")
                if (tasks.Length >= limits["tasks"])
                    throw Error("At most " limits["tasks"] " tasks are kept.")
                names[name] := true
                current := Map("name", name, "every", Integer(fields[3]), "done", Map())
                tasks.Push(current)
            } else if (fields[1] = "done" && fields.Length = 2) {
                if (current == 0)
                    continue
                if !IsObject(current)
                    throw Error("Line " index ": a date comes before any task.")
                if !IsPrinterCareDate(fields[2], today)
                    throw Error("“" current["name"] "” has a date that isn't a day from 2000 to today.")
                current["done"][fields[2]] := true
            } else {
                throw Error("Line " index " of the maintenance log isn't a task or a date.")
            }
        } catch as err {
            if !lenient
                throw err
        }
    }
    ; Each task's days, newest first (the dates sort as text), the newest kept.
    for task in tasks {
        dates := ""
        for date in task["done"]
            dates .= date "`n"
        task["done"] := []
        for date in StrSplit(Sort(RTrim(dates, "`n"), "R"), "`n")
            if (date != "" && task["done"].Length < limits["dates"])
                task["done"].Push(date)
    }
    return tasks
}

IsPrinterCareDate(date, today) {
    return RegExMatch(date, "^(\d{4})-\d\d-\d\d$", &found) && Integer(found[1]) >= 2000
        && IsTime(StrReplace(date, "-")) && StrCompare(date, today) <= 0
}

FormatPrinterCare(tasks) {
    text := ""
    for task in tasks {
        text .= "task`t" task["name"] "`t" task["every"] "`n"
        for date in task["done"]
            text .= "done`t" date "`n"
    }
    return text
}

PrinterCareJson(tasks) {
    json := ""
    for index, task in tasks {
        dates := ""
        for position, date in task["done"]
            dates .= (position > 1 ? "," : "") JsonQuote(date)
        json .= (index > 1 ? "," : "") '{"name":' JsonQuote(task["name"]) ',"every":' task["every"] ',"done":[' dates ']}'
    }
    return "[" json "]"
}

; ---- A slow request (2.16.0)
; The log's line for a request from the page that held Maestro: its name when
; it's a plain word, how long, and whether in the first two minutes of a start.
SlowMessageLine(messageType, ms, sinceStart) {
    name := RegExMatch(messageType, "^[A-Za-z]{1,32}$") ? messageType : "A request"
    return "Slow: " name " took " ms " ms" (sinceStart < 120000 ? ", " Round(sinceStart / 1000) " s after the start." : ".")
}

; ---- A launch waiting for its window (2.16.0)
; Whether a launch of `target` is still waiting: `pending` maps each to when
; its wait ends.
LaunchPending(pending, target, now) => pending.Has(target) && now < pending[target]
; Whether to try again to bring a launched window forward, after try number
; `tries` failed: three tries in all, each with a second to spare before the wait ends.
LaunchRetry(tries, now, deadline) => tries < 3 && now + 1000 < deadline
; Which of a launch's windows to bring forward (2.17.0), or 0: a main window
; on this desktop, else a main window on another (cloaked by the shell, 2),
; else any window shown on this desktop, as before 2.17.0. A window hidden, or
; cloaked otherwise (a suspended app's), never counts; nor does anything but a
; main window on another desktop, so a helper there can't switch desktops.
; Each is a Map of "hwnd", "visible", "cloak" and "main".
PickLaunchedWindow(windows) {
    for rank in [[true, 0], [true, 2], [false, 0]]
        for window in windows
            if (window["visible"] && window["cloak"] = rank[2] && (window["main"] || !rank[1]))
                return window["hwnd"]
    return 0
}

; ---- iPhone sync (2.18.0)
; A second Radicale server for one iPhone, on the PC's home-network address
; alone, with HTTPS (TLS 1.3) and a password of its own, over the same
; calendars as the Calendar page. It runs only while the PC is on the network
; it was paired on, and nothing on the phone can delete or replace a whole
; calendar. lib\features\PhoneSync.ahk runs it; these are its rules.

PhoneSyncPort() => 5240
; The server's log is begun again past this size, by starting the server again.
PhoneLogLimit() => 1048576

; An IPv4 address on a home network (10/8, 172.16/12, 192.168/16), written
; plainly: four numbers up to 255, without leading zeros. Returns it, or throws.
ValidatePrivateAddress(text) {
    if !RegExMatch(text, "D)^(0|[1-9]\d{0,2})\.(0|[1-9]\d{0,2})\.(0|[1-9]\d{0,2})\.(0|[1-9]\d{0,2})$", &m)   ; D: no newline after
        throw Error("That isn't an address on a home network.")
    loop 4
        if (Integer(m[A_Index]) > 255)
            throw Error("That isn't an address on a home network.")
    a := Integer(m[1]), b := Integer(m[2])
    if !(a = 10 || (a = 172 && b >= 16 && b <= 31) || (a = 192 && b = 168))
        throw Error("That isn't an address on a home network.")
    return text
}

; Whether `text` is such an address.
IsPrivateAddress(text) {
    try {
        ValidatePrivateAddress(text)
        return true
    }
    return false
}

; Of this PC's adapters (Maps of "up", "addresses" and "routers"), the addresses
; an iPhone could reach: on a home network, on an adapter that's up and has a
; router there. A virtual machine's adapter has none, so the iPhone never could.
RoutedHomeAddresses(adapters) {
    home := []
    for adapter in adapters {
        routed := false
        for router in adapter["routers"]
            routed := routed || IsPrivateAddress(router)
        if (!adapter["up"] || !routed)
            continue
        for ip in adapter["addresses"]
            if IsPrivateAddress(ip)
                home.Push(ip)
    }
    return home
}

; A hardware (MAC) address as Windows writes it, 78-20-51-2F-95-8C, from that or
; colons, in either case. An address of zeros (a neighbor not yet found) throws.
NormalizeMac(text) {
    if !RegExMatch(text, "i)^[0-9a-f]{2}([-:])[0-9a-f]{2}(\1[0-9a-f]{2}){4}$")
        throw Error("That isn't a hardware address.")
    mac := StrUpper(StrReplace(text, ":", "-"))
    if (mac = "00-00-00-00-00-00")
        throw Error("That isn't a hardware address.")
    return mac
}

; The server's configuration: `address` on the phone's port only, TLS 1.3 with
; the certificate and key in `folder`, its own users file, the calendars'
; store, and no deleting or replacing a whole calendar. Logs every request at
; info, which is how Maestro knows when the phone last synced.
PhoneServerConfig(address, folder, collections) {
    address := ValidatePrivateAddress(address)
    return "# Written by Maestro each time the iPhone's server starts (2.18.0).`r`n"
        . "[server]`r`nhosts = " address ":" PhoneSyncPort() "`r`n"
        . "max_connections = 8`r`nmax_content_length = 10000000`r`ntimeout = 30`r`n"
        . "ssl = True`r`nprotocol = TLSv1.3`r`n"
        . "certificate = " folder "\cert.pem`r`nkey = " folder "\key.pem`r`n`r`n"
        . "[encoding]`r`nrequest = utf-8`r`nstock = utf-8`r`n`r`n"
        . "[auth]`r`ntype = htpasswd`r`nhtpasswd_filename = " folder "\users`r`n"
        . "htpasswd_encryption = sha512`r`ndelay = 1`r`n`r`n"
        . "[rights]`r`ntype = owner_only`r`npermit_delete_collection = False`r`npermit_overwrite_collection = False`r`n`r`n"
        . "[storage]`r`nfilesystem_folder = " collections "`r`n`r`n"
        . "[web]`r`ntype = none`r`n`r`n"
        . "[logging]`r`nlevel = info`r`n"
}

; The pairing record, data\radicale\phone\phone.ini [Phone], as read: a Map of
; its values as text. Returns them checked (Enabled as true or false), or
; throws naming the first that isn't right; such a record counts as no pairing.
ParsePhonePairing(raw) {
    value := key => raw.Has(key) ? Trim(raw[key]) : ""
    pairing := Map()
    for key in ["Phone", "Address", "Gateway"] {
        try pairing[key] := ValidatePrivateAddress(value(key))
        catch
            throw Error("The pairing's " key " isn't an address on a home network.")
    }
    if (pairing["Phone"] = pairing["Address"])
        throw Error("The pairing gives the iPhone the PC's own address.")
    if !RegExMatch(value("Network"), "i)^\{[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}\}$")
        throw Error("The pairing's Network isn't a network id.")
    pairing["Network"] := StrUpper(value("Network"))
    name := value("NetworkName")
    if (name = "" || StrLen(name) > 64 || RegExMatch(name, "[\x00-\x1F\x7F]"))
        throw Error("The pairing's NetworkName isn't a network's name.")
    pairing["NetworkName"] := name
    try pairing["GatewayMac"] := NormalizeMac(value("GatewayMac"))
    catch
        throw Error("The pairing's GatewayMac isn't a hardware address.")
    if !RegExMatch(value("Fingerprint"), "i)^[0-9a-f]{64}$")
        throw Error("The pairing's Fingerprint isn't a SHA-256 fingerprint.")
    pairing["Fingerprint"] := StrUpper(value("Fingerprint"))
    expires := value("Expires")
    if !RegExMatch(expires, "^\d{14}$") || !IsTime(expires)
        throw Error("The pairing's Expires isn't a time.")
    pairing["Expires"] := expires
    if !(value("Enabled") ~= "^[01]$")
        throw Error("The pairing's Enabled isn't 0 or 1.")
    pairing["Enabled"] := value("Enabled") = "1"
    return pairing
}

; Whether the PC is on the network it was paired on: it still has its address
; (`ips`, the PC's addresses), and among the connected networks Windows knows
; (`networks`, each a Map of "id" and the router's hardware address on it as
; "mac", "" when unknown) is the same network with the same router. Anything
; unread doesn't match.
PhoneNetworkMatches(pairing, ips, networks) {
    present := false
    for ip in ips
        if (ip = pairing["Address"])
            present := true
    if !present
        return false
    for network in networks
        if (network["id"] = pairing["Network"] && network["mac"] != "" && network["mac"] = pairing["GatewayMac"])
            return true
    return false
}

; What the server's log says (its text, oldest first): "listening", when it
; last began listening; "seen" and "seenFrom", the last sign-in and the address
; it came from; "failures", "lastFailure" and "failedFrom", sign-ins refused;
; "handshakes", connections that didn't speak TLS 1.3 with the certificate;
; "error", the last other error. Times are as logged (local, to the second);
; anything not found is "" (counts 0). "fetched" is when the iPhone last asked
; for each calendar's events or what changed in it, and was told: a Map of
; calendar ids to Unix seconds. It asks for a calendar only when there's
; something new in it, so looking without asking isn't in it. "refused" is each
; change of the iPhone's the server refused, the last for each event: a Map of
; "<calendar>/<file>" to a Map of "at" (Unix seconds), "method" and "status".
; The usual one is 412: the event changed here after the iPhone last collected
; it. Left out, as nothing is lost: a wrong password, a request that timed out
; (the iPhone sends it again), one for an event that's gone, and adding an event
; that's already there (the iPhone asks again when an answer didn't reach it).
; Any but a 412 is forgotten once the server takes a change to that event.
PhoneLogStatus(text) {
    status := Map("listening", "", "seen", "", "seenFrom", "", "failures", 0, "lastFailure", "",
        "failedFrom", "", "handshakes", 0, "error", "", "fetched", Map(), "refused", Map())
    fromThread := Map(), adding := Map()
    changed := "^(PUT|DELETE|MOVE) response status for '/[^/']+/(" PhoneItemPattern() ")' .*: (\d{3}) "
    loop parse text, "`n", "`r" {
        if !RegExMatch(A_LoopField, "^\[(\d{4}-\d\d-\d\d \d\d:\d\d:\d\d) ([+-]\d{4})\] \[([^\]]+)\] \[([A-Z]+)\] (.*)$", &m)
            continue
        time := m[1], thread := m[3], level := m[4], message := m[5]
        if RegExMatch(message, "^Listening on '")
            status["listening"] := time
        else if RegExMatch(message, " received from (\d{1,3}(?:\.\d{1,3}){3})\b", &from)
            fromThread[thread] := from[1]
        else if RegExMatch(message, "^Successful login: ") {
            status["seen"] := time
            status["seenFrom"] := fromThread.Has(thread) ? fromThread[thread] : ""
        } else if RegExMatch(message, "^Failed login attempt from (\d{1,3}(?:\.\d{1,3}){3}):", &from) {
            status["failures"] += 1
            status["lastFailure"] := time
            status["failedFrom"] := from[1]
        } else if RegExMatch(message, "^(?:REPORT|PROPFIND) response status for '/[^/']+/([A-Za-z0-9][A-Za-z0-9-]{0,47})/' with depth '1' .*\([^()]*\bgetetag\b[^()]*\): 207 ", &calendar)
            status["fetched"][calendar[1]] := UnixFromLogTime(time, m[2])
        else if RegExMatch(message, "^Precondition failed on PUT request for .* \(HTTP_IF_NONE_MATCH: ")
            adding[thread] := true
        else if RegExMatch(message, changed, &change) {
            answer := Integer(change[3]), again := adding.Has(thread)
            if again
                adding.Delete(thread)
            if (answer >= 400 && answer != 401 && answer != 404 && answer != 408 && !again)
                status["refused"][change[2]] := Map("at", UnixFromLogTime(time, m[2]), "method", change[1], "status", answer)
            else if (answer < 300 && status["refused"].Has(change[2]) && status["refused"][change[2]]["status"] != 412)
                status["refused"].Delete(change[2])
        }
        else if InStr(message, "SSL handshake failed")
            status["handshakes"] += 1
        else if (level = "ERROR" || level = "CRITICAL")
            status["error"] := SubStr(message, 1, 300)
    }
    return status
}

; A log time and its offset from UTC ("2026-12-14 01:09:25", "-0500") as Unix
; seconds, so it compares with a file's time whatever the clocks did since.
UnixFromLogTime(time, offset) {
    ahead := (SubStr(offset, 2, 2) * 60 + SubStr(offset, 4, 2)) * 60 * (SubStr(offset, 1, 1) = "-" ? -1 : 1)
    return DateDiff(RegExReplace(time, "\D"), "19700101000000", "Seconds") - ahead
}

; What the iPhone last collected, kept past the log it was read from: one
; calendar a line, its id, a tab and Unix seconds. Anything else is left out.
PhoneFetchedText(fetched) {
    text := ""
    for id, at in fetched
        text .= id "`t" at "`n"
    return text
}

ParsePhoneFetched(text) {
    fetched := Map()
    loop parse text, "`n", "`r"
        if (fetched.Count < 500 && RegExMatch(A_LoopField, "^([A-Za-z0-9][A-Za-z0-9-]{0,47})\t(\d{9,11})$", &m))
            fetched[m[1]] := Integer(m[2])
    return fetched
}

; Whether a calendar's folder holds events, from its .Radicale.props: one that
; names the kinds it holds without VEVENT (an iPhone's Reminders list) doesn't.
CollectionHoldsEvents(props) {
    if !RegExMatch(props, '"C:supported-calendar-component-set":\s*"([^"]*)"', &kinds)
        return true
    return !Trim(kinds[1]) || InStr(kinds[1], "VEVENT", true)
}

; Two such Maps as one, the later time for each calendar.
MergePhoneFetched(older, newer) {
    merged := older.Clone()
    for id, at in newer
        merged[id] := Max(at, merged.Get(id, 0))
    return merged
}

; An event's place among the calendars, "<calendar>/<file>", as a pattern: a
; plain file name in a calendar's own folder, so it can't lead anywhere else.
PhoneItemPattern() => "[A-Za-z0-9][A-Za-z0-9-]{0,47}/(?!\.)[^/\\:*?`"<>|'\x00-\x1F]{1,200}\.ics"

; The changes refused, kept past the log they were read from: when they were
; last dismissed, if ever, then one change a line. Anything else is left out.
PhoneRefusedText(changes, dismissed) {
    text := dismissed ? "dismissed`t" dismissed "`n" : ""
    for item, change in changes
        text .= change["at"] "`t" change["method"] "`t" change["status"] "`t" item "`n"
    return text
}

ParsePhoneRefused(text) {
    changes := Map(), dismissed := 0
    loop parse text, "`n", "`r" {
        if RegExMatch(A_LoopField, "^dismissed\t(\d{9,11})$", &m)
            dismissed := Integer(m[1])
        else if (changes.Count < 200 && RegExMatch(A_LoopField, "^(\d{9,11})\t(PUT|DELETE|MOVE)\t([45]\d\d)\t(" PhoneItemPattern() ")$", &m))
            changes[m[4]] := Map("at", Integer(m[1]), "method", m[2], "status", Integer(m[3]))
    }
    return Map("changes", changes, "dismissed", dismissed)
}

; Those kept and the log's as one, the later refusal of each event, without any
; dismissed already.
MergePhoneRefused(kept, logged, dismissed) {
    merged := Map()
    for source in [kept, logged]
        for item, change in source
            if (change["at"] > dismissed && (!merged.Has(item) || change["at"] >= merged[item]["at"]))
                merged[item] := change
    return merged
}

; Which events they were, the newest refusal first.
NewestPhoneRefused(changes) {
    newest := []
    for item, change in changes {
        place := 1
        while (place <= newest.Length && changes[newest[place]]["at"] >= change["at"])
            place++
        newest.InsertAt(place, item)
    }
    return newest
}

; The title of the event in an .ics file, a series' own rather than one changed
; date's: one line of at most 120 characters, "" when it has none.
IcsEventTitle(text) {
    title := "", inEvent := false, inPart := false, oneDate := false, said := ""
    loop parse RegExReplace(StrReplace(text, "`r"), "\n[ \t]"), "`n" {       ; folded lines joined
        if (A_LoopField = "BEGIN:VEVENT")
            inEvent := true, inPart := false, oneDate := false, said := ""
        else if !inEvent
            continue
        else if (A_LoopField = "END:VEVENT") {
            inEvent := false
            if (title = "" || !oneDate)
                title := said
            if !oneDate
                break
        } else if (InStr(A_LoopField, "BEGIN:") = 1)
            inPart := true                                                   ; an alert, with a title of its own
        else if (InStr(A_LoopField, "END:") = 1)
            inPart := false
        else if inPart
            continue
        else if (InStr(A_LoopField, "RECURRENCE-ID") = 1)
            oneDate := true
        else if RegExMatch(A_LoopField, 'i)^SUMMARY(?:;(?:[^":]|"[^"]*")*)?:(.*)$', &m)
            said := m[1]
    }
    title := StrReplace(title, "\\", Chr(1))                                 ; an escaped backslash, kept apart
    title := RegExReplace(RegExReplace(title, "i)\\n", " "), "\\([,;])", "$1")
    title := RegExReplace(StrReplace(title, Chr(1), "\"), "[\x00-\x1F]+", " ")
    return SubStr(Trim(title), 1, 120)
}

; When a file or folder was last written, in Windows' 100 ns units since 1601,
; UTC; 0 when it can't be read. A folder is written when anything in it is
; added, replaced or removed. The folder itself is asked: what its parent
; lists can be behind.
FileWrittenAt(path) {
    data := Buffer(36, 0)                         ; WIN32_FILE_ATTRIBUTE_DATA
    return DllCall("GetFileAttributesExW", "Str", path, "Int", 0, "Ptr", data) ? NumGet(data, 20, "Int64") : 0
}

UnixFromFileTime(time) => time // 10000000 - 11644473600

; Whole days until the certificate expires; both times UTC, as yyyyMMddHHmmss.
; Pairing again is due at 30 or fewer.
PhoneCertificateDaysLeft(expires, now) => DateDiff(expires, now, "Days")

; The phone's password from 20 random bytes: four groups of five from 32
; letters and digits easy to read and type (no l, o, 0 or 1), joined by hyphens,
; about 100 bits. Each byte picks one evenly, as 256 is a multiple of 32.
PhonePassword(bytes) {
    if (bytes.Size != 20)
        throw Error("The password needs 20 random bytes.")
    letters := "abcdefghijkmnpqrstuvwxyz23456789"
    password := ""
    loop 20
        password .= (A_Index > 1 && Mod(A_Index - 1, 5) = 0 ? "-" : "") SubStr(letters, Mod(NumGet(bytes, A_Index - 1, "UChar"), 32) + 1, 1)
    return password
}

; A SHA-256 fingerprint (64 hex digits) as iOS shows it, pairs apart, in two
; lines of 16 pairs; "" for anything else.
PhoneFingerprintLines(fingerprint) {
    if !RegExMatch(fingerprint, "iD)^[0-9a-f]{64}$")
        return ""
    text := ""
    loop 32
        text .= (A_Index = 1 ? "" : A_Index = 17 ? "`n" : " ") StrUpper(SubStr(fingerprint, A_Index * 2 - 1, 2))
    return text
}

; ---- iPhone sync's firewall rule (2.18.0)
; One Windows Firewall rule lets the iPhone in: incoming TCP on the phone's
; port, from the iPhone's address to the PC's, on Wi-Fi, for the calendar's
; Python alone, on the kind of network the PC's home network is. Maestro adds
; it with netsh, elevated, and reads it back before the server may start.

PhoneFirewallRuleName() => "Maestro iPhone sync"

; The firewall profile (1 domain, 2 private, 4 public) for Windows' category of
; a network (0 public, 1 private, 2 domain), or 0 when it's none of those.
PhoneFirewallProfile(category) {
    for value, bits in Map(0, 4, 1, 2, 2, 1)
        if (category = value)
            return bits
    return 0
}

; An address as the firewall writes it (192.168.68.53/255.255.255.255, or /32)
; as the address alone; anything else (a range, a list, *) as written.
FirewallAddress(text) {
    return RegExMatch(text, "^(\d{1,3}(?:\.\d{1,3}){3})(?:/255\.255\.255\.255|/32)?$", &m) ? m[1] : text
}

; The rule's program: a full path to pythonw.exe that netsh can be given in
; quotes. Returns it, or throws.
CheckFirewallProgram(path) {
    if !RegExMatch(path, "iD)^[a-z]:\\[^`"%<>|*?\r\n]*\\pythonw\.exe$")
        throw Error("The calendar's Python isn't where it can be named in a firewall rule.")
    return path
}

; netsh's words (after netsh.exe) to "add" the rule, "set" every rule of its
; name to it, or "delete" them. `expected` is a Map of "program", "address"
; (the PC's), "phone" and "profile" (1, 2 or 4).
PhoneFirewallCommand(action, expected := 0) {
    name := 'name="' PhoneFirewallRuleName() '"'
    if (action = "delete")
        return "advfirewall firewall delete rule " name
    if (action != "add" && action != "set")
        throw Error("That isn't a firewall action.")
    profiles := Map(1, "domain", 2, "private", 4, "public")
    if !profiles.Has(expected["profile"])
        throw Error("That isn't a kind of network the firewall knows.")
    rule := "dir=in action=allow enable=yes program=`"" CheckFirewallProgram(expected["program"]) "`" protocol=TCP"
        . " localport=" PhoneSyncPort() " remoteport=any localip=" ValidatePrivateAddress(expected["address"])
        . " remoteip=" ValidatePrivateAddress(expected["phone"]) " profile=" profiles[expected["profile"]]
        . " interfacetype=wireless edge=no"
    return "advfirewall firewall " (action = "add" ? "add rule " name " " : "set rule " name " new ") rule
}

; How one rule of that name differs from what it should be, or "" when it
; doesn't. `rule` is a Map of what Windows says: "direction" (1 in), "action"
; (1 allow), "enabled", "protocol" (6 TCP), "localPorts", "remotePorts",
; "localAddresses", "remoteAddresses", "profiles", "interfaceTypes", "edge"
; and "program" (environment variables already filled in).
PhoneFirewallRuleDiff(rule, expected) {
    if (rule["direction"] != 1)
        return "it isn't for incoming connections"
    if (rule["action"] != 1)
        return "it blocks the iPhone"
    if !rule["enabled"]
        return "it's turned off"
    if (rule["program"] != expected["program"])
        return "it's for another program"
    if (rule["protocol"] != 6 || rule["localPorts"] != String(PhoneSyncPort()) || rule["remotePorts"] != "*")
        return "it's for other ports"
    if (FirewallAddress(rule["localAddresses"]) != expected["address"])
        return "it's for another address of this PC's"
    if (FirewallAddress(rule["remoteAddresses"]) != expected["phone"])
        return "it lets in another address than the iPhone's"
    if (rule["profiles"] != expected["profile"])
        return "it's for another kind of network"
    if (rule["interfaceTypes"] != "Wireless")
        return "it isn't for Wi-Fi alone"
    if rule["edge"]
        return "it lets in connections from beyond the router"
    return ""
}

; The name of a firewall rule that lets every program on this PC take incoming
; TCP connections on `port`, on one kind of network (1 domain, 2 private, 4
; public), or "" for any other rule. `text` is the rule as Windows keeps it in the
; registry, name=value between bars (the format of MS-GPFAS), where what isn't
; said isn't limited. One that names a program, a service or an app's package is
; for that alone. Whom it lets in doesn't matter: only the iPhone's own rule
; should open the port.
FirewallOpenRule(text, port, profile) {
    name := "", on := false, incoming := false, allows := false
    ports := [], profiles := 0
    for field in StrSplit(text, "|") {
        if !(at := InStr(field, "="))
            continue
        value := SubStr(field, at + 1)
        switch SubStr(field, 1, at - 1), false {
            case "Active": on := value = "TRUE"
            case "Dir": incoming := value = "In"
            case "Action": allows := value = "Allow"
            case "Name": name := value
            case "App", "Svc", "PFN", "AppPkgId":
                if (value != "")
                    return ""
            case "Protocol":
                if (value != "6" && value != "256")   ; TCP, or any
                    return ""
            case "Profile": profiles |= value = "Domain" ? 1 : value = "Private" ? 2 : value = "Public" ? 4 : 0
            case "LPort", "LPort2_10": ports.Push(value)
        }
    }
    if (!on || !incoming || !allows || (profiles && !(profiles & profile)))
        return ""
    covers := !ports.Length
    for value in ports
        if RegExMatch(value, "^(\d{1,5})(?:-(\d{1,5}))?$", &m)
            covers := covers || (port >= m[1] && port <= (m[2] != "" ? m[2] : m[1]))
    return !covers ? "" : name != "" ? name : "a rule with no name"
}

; Whether the server may start, as a Map of "state" and "detail":
;   ready     the rule is right, and nothing else lets in more or blocks it;
;   missing   there's no rule;
;   differs   a rule of that name isn't right (detail says how);
;   wider     another rule lets other devices reach the calendar's Python, or
;             every program on its port;
;   blocked   a rule, or the profile, blocks it;
;   off       the firewall is off for this kind of network, or lets in by
;             default: the server would be open to every device on it.
; `own` are the rules of the rule's name; `others`, the other rules for the
; same program, and those that let every program in (Maps of "direction",
; "action", "enabled" and "profiles", the latter with their "name");
; `profile`, the network's profile: "enabled", "allowsIn" (its default for
; incoming) and "blocksAll".
PhoneFirewallState(own, others, profile, expected) {
    state := (name, detail) => Map("state", name, "detail", detail)
    if (!profile["enabled"] || profile["allowsIn"])
        return state("off", "Windows Firewall doesn't guard this kind of network, so the server would be open to every device on it.")
    if profile["blocksAll"]
        return state("blocked", "Windows Firewall blocks every incoming connection on this kind of network.")
    for rule in others {
        if (!rule["enabled"] || rule["direction"] != 1 || !(rule["profiles"] & expected["profile"]))
            continue
        if (rule["action"] = 0)
            return state("blocked", "Another firewall rule blocks the calendar's Python, and a block wins over the rule for the iPhone.")
        if rule.Has("name")
            return state("wider", "The firewall rule “" SubStr(rule["name"], 1, 60) "” lets other devices reach port " PhoneSyncPort() " in every program, the iPhone's server included. Turn it off in Windows Defender Firewall's advanced settings.")
        return state("wider", "Another firewall rule lets other devices reach the calendar's Python. Remove it in Windows Defender Firewall's advanced settings.")
    }
    if !own.Length
        return state("missing", "")
    for rule in own {
        if ((why := PhoneFirewallRuleDiff(rule, expected)) != "")
            return state("differs", why)
    }
    return state("ready", "")
}
