"use strict";
// maestro drive plan "pass-exit" (2.14.7): a note typed just before Exit is
// kept (the large manual pass's C7). Phase 1 types into a note, holds back the
// page's own save, so only the save Exit asks for can keep it, and ends the run
// through Maestro's own Exit, as the tray menu's does (Reload saves notes the
// same way, FlushNotesThen). Phase 2 finds the text in data\notes.json and the
// note. Run it with --runs 2.

const PASS_MARK = "Drive: typed just before Exit";

async function drivePlan(d) {
    const phase = Number(d.phase) || 1;
    await d.wait(2500);
    navigate("notes");
    await d.until(() => notesLoaded, 8000, "the notes").catch(() => false);
    if (!notesData.notes.length) {
        d.needsYou("C7", "a note kept through Exit", "no notes in this copy");
        return {};
    }
    if (phase === 1) {
        if (!activeNote()) {
            notesData.activeId = notesData.notes[0].id;
            renderActiveNote();
        }
        const editor = $("noteText");
        editor.value = `${editor.value}\n${PASS_MARK}`;
        editor.dispatchEvent(new Event("input"));
        // The page saves 400 ms after typing; stopped here, only Exit's save keeps it.
        clearTimeout(saveTimer);
        d.check("C7", "the typing is waiting to be saved", saveTimer !== null, "nothing pending");
        d.check("C7", "the run ends through Maestro's Exit", String(await d.host("exitastray")) === "ok", "the hook couldn't");
    } else {
        const saved = String(await d.host("read", "notes.json"));
        d.check("C7", "a note typed just before Exit is kept: in notes.json and in the note", saved.includes(PASS_MARK) && notesData.notes.some(note => String(note.content).includes(PASS_MARK)),
            `notes.json ${saved.includes(PASS_MARK) ? "has it" : "doesn't have it"}`);
    }
    return {};
}
