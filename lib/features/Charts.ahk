; ==========================================
; CHORD CHARTS (2.4.0)
; ==========================================
; Songs from the Conservatory's Progressions tab, one file each in
; data\charts, named by the page's id for it. The page asks for them when
; Progressions first opens, and saves or deletes one at a time. Each is checked
; by ValidateChartText as it's read and saved; SavedItems.ahk does the rest.
; At most 100 songs, each file at most 64 KB.
ChartsKind() {
    global ASCS_ChartsDir
    return Map("dir", ASCS_ChartsDir, "ext", "chart", "maxBytes", 65536, "a", "A chart", "shown", "songs",
        "scope", "charts", "id", ValidateChartId, "text", ValidateChartText)
}

SendCharts() => SendSavedItems(ChartsKind())

; The page sends the song's id on the first line, then its chart.
SaveChart(content) => SaveSavedItem(ChartsKind(), content)

DeleteChart(content) => DeleteSavedItem(ChartsKind(), content)
