"use strict";

// Saved lists (2.16.0): the Open lists' dates, order and filter.
(function () {
    const S = globalThis.MaestroSavedLists;
    const { check, equal } = globalThis.TestHarness;

    equal("saved lists: a file's date kept", S.stampOf("20261202153512"), "20261202153512");
    check("saved lists: not a date", [null, undefined, 20261202153512, "", "2026120215351", "202612021535123", "2026-12-02 15:35", "20261302153512", "20260230120000", "20261202250000", "20261202156000"].every(raw => S.stampOf(raw) === null));
    equal("saved lists: now, written the same way", S.stampNow(new Date(2026, 0, 5, 7, 8, 9)), "20260105070809");
    const now = new Date(2026, 11, 2, 9, 30);
    equal("saved lists: today", S.dateLabel("20261202000001", now), "Today");
    equal("saved lists: yesterday, even late", S.dateLabel("20261201235959", now), "Yesterday");
    equal("saved lists: earlier this year", S.dateLabel("20261120090000", now), "Nov 20");
    equal("saved lists: another year", S.dateLabel("20251231120000", now), "Dec 31, 2025");
    equal("saved lists: across the new year, yesterday", S.dateLabel("20251231120000", new Date(2026, 0, 1, 8)), "Yesterday");
    equal("saved lists: no date, nothing shown", S.dateLabel(null, now), "");
    const items = [{ id: "a", modified: "20261120090000" }, { id: "b", modified: null }, { id: "c", modified: "20261202153512" }, { id: "d", modified: "20261202080000" }];
    equal("saved lists: newest first, those with no date last", [...items].sort(S.newestFirst).map(item => item.id).join(""), "cdab");

    const row = "Figured bass in F minor Four parts · Figured bass · F minor · Today";
    check("saved lists: every word begins a word, in any order, case aside", S.hasWords(row, "minor fig") && S.hasWords(row, "F MINOR") && S.hasWords(row, "  "));
    check("saved lists: a word not there, or only inside one", !S.hasWords(row, "figured major") && !S.hasWords(row, "inor"));
    check("saved lists: a flat typed as b, a sharp as #", S.hasWords("Blues in B♭", "bb") && S.hasWords("Blues in B♭", "blues b♭") && S.hasWords("A cantus in C♯ minor", "c# minor"));
    check("saved lists: accents set aside", S.hasWords("Étude in E", "etude"));
    check("saved lists: words in order, the last begun", S.hasPhrase(row, "f min") && S.hasPhrase(row, "bass in f") && !S.hasPhrase(row, "minor figured") && !S.hasPhrase("Figured bass in A minor", "f minor"));
    const rows = ["Figured bass in F minor", "Figured bass in A minor", "From numerals in B♭ major", "Blues in B♭"];
    const keep = query => S.filtered(rows, text => text, query).join(" | ");
    equal("saved lists: words in order first: F minor alone", keep("f minor"), "Figured bass in F minor");
    equal("saved lists: else every word, in any order", keep("minor figured"), "Figured bass in F minor | Figured bass in A minor");
    equal("saved lists: a flat", keep("bb blues"), "Blues in B♭");
    equal("saved lists: nothing typed keeps all", keep(" "), rows.join(" | "));
    equal("saved lists: nothing matches", keep("zzz"), "");
})();
