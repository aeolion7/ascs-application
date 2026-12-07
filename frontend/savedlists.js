"use strict";

// Saved lists (2.16.0): what Counterpoint's exercises and Progressions' songs
// share in their menus' Open lists: each item's date, the newest first, and a
// filter. No DOM access, so tests/savedlists.tests.js can exercise it directly.
globalThis.MaestroSavedLists = (() => {
    const STAMP = /^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})$/;
    const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

    // A file's last change as AHK sends it (local time, YYYYMMDDHHMMSS), or null.
    function stampOf(raw) {
        const match = typeof raw === "string" ? STAMP.exec(raw) : null;
        if (!match) return null;
        const [year, month, day, hour, minute, second] = match.slice(1).map(Number);
        const date = new Date(year, month - 1, day, hour, minute, second);
        return date.getMonth() === month - 1 && date.getDate() === day && hour < 24 && minute < 60 && second < 60 ? raw : null;
    }
    // A moment written the same way: an item saved now.
    const stampNow = (date = new Date()) => [date.getFullYear(), date.getMonth() + 1, date.getDate(), date.getHours(), date.getMinutes(), date.getSeconds()]
        .map((part, at) => String(part).padStart(at ? 2 : 4, "0")).join("");
    const dayOf = stamp => new Date(Number(stamp.slice(0, 4)), Number(stamp.slice(4, 6)) - 1, Number(stamp.slice(6, 8)));

    // How a date is shown: Today, Yesterday, Dec 2, or Dec 2, 2025 when it
    // isn't this year's. Nothing for an item with none.
    function dateLabel(stamp, now = new Date()) {
        if (!stampOf(stamp)) return "";
        const day = dayOf(stamp);
        const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
        const days = Math.round((today - day) / 86400000);
        if (days === 0) return "Today";
        if (days === 1) return "Yesterday";
        const label = `${MONTHS[day.getMonth()]} ${day.getDate()}`;
        return day.getFullYear() === now.getFullYear() ? label : `${label}, ${day.getFullYear()}`;
    }

    // The newest first, by { modified }; those with no date after the rest.
    // The caller breaks ties, by title.
    const newestFirst = (a, b) => (b.modified ?? "").localeCompare(a.modified ?? "");

    // Text as a filter reads it: words, case and accents set aside, a flat or
    // sharp read as b or # (B♭ major as "bb major").
    const wordsOf = text => String(text ?? "").normalize("NFD").replace(/\p{M}/gu, "").replace(/♭/g, "b").replace(/♯/g, "#").toLowerCase()
        .split(/[^\p{L}\p{N}#]+/u).filter(Boolean);
    // Whether each word typed begins a word of the text, in any order.
    function hasWords(text, query) {
        const words = wordsOf(text);
        return wordsOf(query).every(typed => words.some(word => word.startsWith(typed)));
    }
    // Whether the words typed follow one another in the text, from a word's
    // start: "f minor" in "Figured bass in F minor", not in "Figured bass in A minor".
    const hasPhrase = (text, query) => ` ${wordsOf(text).join(" ")}`.includes(` ${wordsOf(query).join(" ")}`);
    // What a filter keeps: the items with its words in that order, when any
    // has them; else those with every word, in any order. All, when it's empty.
    function filtered(items, textOf, query) {
        if (!wordsOf(query).length) return items;
        const inOrder = items.filter(item => hasPhrase(textOf(item), query));
        return inOrder.length ? inOrder : items.filter(item => hasWords(textOf(item), query));
    }

    return Object.freeze({ stampOf, stampNow, dateLabel, newestFirst, hasWords, hasPhrase, filtered });
})();
