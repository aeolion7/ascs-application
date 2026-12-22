"use strict";

// Per-game notes (1.11.1). A game's notes are an ordinary Quick Note with a
// `game` link, so they're saved, backed up and searched with the others. The
// same box appears in Now playing, a library game's details and the
// achievement browser. Text goes into notesData on every keystroke, so neither
// the delayed save nor a redraw can lose it or send it to another game.

// "place:key" -> box. A redraw gets the same box back, which keeps its text,
// cursor and undo history.
const gameNoteBoxes = new Map();
let nowNotesTitle = "";
let nowNotesEmpty = "";     // which empty state Now playing's notes show, if one
let freshPlayingWaiters = [];

function gameNoteFor(key) {
    return ASCSNotes.findGameNote(notesData.notes, key);
}

function createGameNote(key, title) {
    const note = makeNote("", ASCSNotes.gameNoteTitle(Games.displayTitle(title)));
    note.group = ASCSNotes.GAME_NOTE_GROUP;
    note.game = key;
    notesData.notes.push(note);
    if (!notesData.activeId) notesData.activeId = note.id;
    return note;
}

// Dates this note itself: scheduleNoteSave would date whichever note is open
// in Quick Notes instead.
function saveGameNote(note) {
    note.updated = new Date().toISOString();
    if (note.id === notesData.activeId) renderActiveNote();
    scheduleNoteSave(false);
    sendNotesWindowState();
}

function moveCaretToEnd(area) {
    area.setSelectionRange(area.value.length, area.value.length);
    area.scrollTop = area.scrollHeight;
}

// ---- asking what's running, once

// Runs the callback when the next gamesLive reply arrives, or says it didn't.
function withFreshPlaying(callback) {
    let done = false;
    let timer = null;
    const finish = fresh => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        callback(fresh);
    };
    timer = setTimeout(() => finish(false), 1500);
    freshPlayingWaiters.push(() => finish(true));
    if (!send("GetGamesLive")) finish(false);
}

function gameNotesLiveArrived() {
    freshPlayingWaiters.splice(0).forEach(waiter => waiter());
    sendNotesWindowState();
}

// ---- timestamps

function addGameNoteStamp(key, title, after) {
    withFreshPlaying(fresh => {
        if (!notesLoaded) return;
        const since = fresh ? Games.sessionSince(gamesState.items, gamesState.playing, key) : 0;
        const note = gameNoteFor(key) ?? createGameNote(key, title);
        note.content = ASCSNotes.appendStamp(note.content, Games.sessionStamp(new Date(), since));
        saveGameNote(note);
        after(note);
    });
}

// ---- the box

function buildGameNotesBox(key, title) {
    const root = element("div", "game-notes");
    const head = element("div", "game-notes-head");
    head.append(element("h2", "", "Notes"), element("span", "game-notes-name", Games.displayTitle(title)));
    const actions = element("div", "game-notes-actions");
    const stamp = element("button", "secondary", "Add timestamp");
    stamp.type = "button";
    stamp.title = "Adds the date and time, and how far into the session you are if this game is running";
    const open = element("button", "secondary", "Open in Quick Notes");
    open.type = "button";
    actions.append(stamp, open);
    const text = element("textarea", "game-notes-text");
    text.rows = 4;
    text.setAttribute("aria-label", `Notes for ${Games.displayTitle(title)}`);
    // The notes formatted (2.21.0), over the text box, which keeps its size so
    // nothing moves when one gives way to the other.
    const view = element("div", "game-notes-view note-preview");
    view.tabIndex = 0;
    view.hidden = true;
    const field = element("div", "game-notes-field");
    field.append(text, view);
    root.append(head, field, actions);
    const box = { key, title, root, text, view, stamp, open, editing: false, shown: null };

    text.addEventListener("input", () => {
        if (!notesLoaded) return;
        const note = gameNoteFor(key) ?? createGameNote(key, title);
        note.content = text.value;
        open.hidden = false;
        saveGameNote(note);
    });
    // A game that changed while you were typing takes over once you've finished.
    text.addEventListener("blur", () => setTimeout(() => {
        if ($("gamesNowNotes").contains(text)) syncNowPlayingNotes(nowNotesTitle);
    }));
    // Formatted again once the focus has left the box. Switching to the game
    // leaves it here, so what you were writing stays as it was.
    root.addEventListener("focusout", () => setTimeout(() => {
        if (root.isConnected && !root.contains(document.activeElement)) syncGameNotesBox(box);
    }));
    stamp.addEventListener("click", () => addGameNoteStamp(key, title, () => editGameNotesBox(box)));
    // A click, Enter or Tab writes in the notes. Ticking a task, selecting text
    // to copy and Ctrl + click on a link don't, nor does focus a script puts
    // here. Tab's key-up comes to the element it moved the focus to.
    view.addEventListener("keyup", event => {
        if (event.key === "Tab" && event.target === view) editGameNotesBox(box);
    });
    view.addEventListener("keydown", event => {
        if (event.key !== "Enter" || event.target !== view) return;
        event.preventDefault();
        editGameNotesBox(box);
    });
    view.addEventListener("click", event => {
        if (followMarkdownLink(event) || event.target.closest("input")) return;
        if (event.target === view && event.offsetX >= view.clientWidth) return;     // the scroll bar
        if (String(getSelection()).trim()) return;
        editGameNotesBox(box);
    });
    view.addEventListener("change", event => {
        const tick = event.target.closest(".md-task > input[type='checkbox']");
        const note = gameNoteFor(key);
        if (!tick || !note) return;
        const next = ASCSNotes.toggleTask(note.content, Number(tick.dataset.line));
        if (next !== null) {
            note.content = next;
            saveGameNote(note);
        }
        refreshGameNotes();
        view.querySelector(`.md-task > input[data-line="${tick.dataset.line}"]`)?.focus();
    });
    open.addEventListener("click", () => {
        const note = gameNoteFor(key);
        if (!note) return;
        openNote(note.id, "edit");          // written during play, so it opens to write in
        moveCaretToEnd($("noteText"));
    });
    return box;
}

function syncGameNotesBox(box) {
    const note = notesLoaded ? gameNoteFor(box.key) : null;
    const value = note?.content ?? "";
    if (box.text.value !== value) box.text.value = value;
    box.text.disabled = !notesLoaded;
    box.stamp.disabled = !notesLoaded;
    box.text.placeholder = notesLoaded ? "Notes for this game. They're also in Quick Notes." : "Loading notes…";
    box.text.spellcheck = notesSpellcheck();
    box.open.hidden = !note;
    // Formatted unless you're writing in it, it's empty or it's code. Drawn
    // again only when the text changed, not with each reading of what's running.
    if (!box.root.contains(document.activeElement)) box.editing = false;
    const reading = !box.editing && document.activeElement !== box.text && ASCSNotes.openingMode(note) === "read";
    box.view.hidden = !reading;
    box.text.classList.toggle("is-covered", reading);
    if (reading && box.shown !== value) {
        box.shown = value;
        renderMarkdown(box.view, ASCSNotes.parseMarkdown(value));
    }
}

function editGameNotesBox(box) {
    if (!notesLoaded) return;
    syncGameNotesBox(box);
    box.editing = true;
    box.view.hidden = true;
    box.text.classList.remove("is-covered");
    box.text.focus({ preventScroll: true });
    moveCaretToEnd(box.text);
}

function gameNotesBox(place, title) {
    const key = Games.gameNoteKey(title);
    if (!key) return null;
    const id = `${place}:${key}`;
    let box = gameNoteBoxes.get(id);
    if (!box) {
        box = buildGameNotesBox(key, title);
        gameNoteBoxes.set(id, box);
    }
    syncGameNotesBox(box);
    return box.root;
}

// Every box on the page, after the notes changed from somewhere else.
function refreshGameNotes() {
    gameNoteBoxes.forEach((box, id) => {
        if (box.root.isConnected) syncGameNotesBox(box);
        else gameNoteBoxes.delete(id);
    });
    sendNotesWindowState();
}

// ---- The game notes window (2.9.0): Super + G shows it over a game. Maestro
// relays between it and this page, which stays the one that changes the
// notes. It's told the running game's note when it opens, when the game
// changes and when the note changes; its edits come back here.
let notesWindowOpen = false;
let notesWindowSent = "";

function notesWindowGame() {
    const title = (gamesState.playing || []).map(item => Games.playingTitle(gamesState.items, item)).find(Boolean) || "";
    return { title, key: title ? Games.gameNoteKey(title) : "" };
}

function sendNotesWindowState(force = false) {
    if (!notesWindowOpen) return;
    const { title, key } = notesWindowGame();
    const note = key && notesLoaded ? gameNoteFor(key) : null;
    const json = JSON.stringify({ key, title: title ? Games.displayTitle(title) : "", text: note?.content ?? "", ready: notesLoaded });
    if (json === notesWindowSent && !force) return;
    notesWindowSent = json;
    send("GameNotesWindowState", json);
}

function setNotesWindowOpen(open) {
    notesWindowOpen = open === true;
    notesWindowSent = "";
    sendNotesWindowState();
}

// Only for the game that's running: an edit for one that has just closed
// waits in the window rather than going to the wrong note.
function notesWindowEdit(key, text) {
    const game = notesWindowGame();
    if (!notesLoaded || typeof text !== "string" || key !== game.key || !game.key) return;
    const note = gameNoteFor(key) ?? createGameNote(key, game.title);
    if (note.content === text) return;
    note.content = text;
    saveGameNote(note);
    gameNoteBoxes.forEach(box => { if (box.key === key && box.root.isConnected && document.activeElement !== box.text) syncGameNotesBox(box); });
}

function notesWindowStamp(key) {
    const game = notesWindowGame();
    if (key !== game.key || !game.key) return;
    addGameNoteStamp(key, game.title, () => refreshGameNotes());
}

function notesWindowOpenNote(key) {
    const note = notesLoaded ? gameNoteFor(key) : null;
    if (!note) return;
    openNote(note.id, "edit");
    moveCaretToEnd($("noteText"));
}

// The page's redraws replace the box's parents, which drops the focus. Called
// first thing in a redraw; puts the focus back when the redraw has finished.
function keepGameNoteFocus() {
    const area = document.activeElement;
    if (!area?.classList?.contains("game-notes-text")) return;
    const { selectionStart, selectionEnd, scrollTop } = area;
    queueMicrotask(() => {
        if (!area.isConnected || document.activeElement === area) return;
        area.focus({ preventScroll: true });
        area.setSelectionRange(selectionStart, selectionEnd);
        area.scrollTop = scrollTop;
    });
}

// Now playing's box, kept outside the panel that redraws itself. The title is
// the running game's, or the last played game's when nothing is running; at
// an emulator's menu there's none, so the module says so. It's always there,
// so a game starting or stopping doesn't rearrange the page.
function syncNowPlayingNotes(title) {
    nowNotesTitle = title;
    const panel = $("gamesNowNotes");
    const key = title ? Games.gameNoteKey(title) : "";
    const area = panel.querySelector(".game-notes-text");
    if (area && document.activeElement === area && panel.dataset.key !== key) return;
    const root = key ? gameNotesBox("now", title) : null;
    panel.dataset.key = key;
    if (!root) {
        // Drawn once, not again with each reading of what's running (2.14.1).
        const empty = gamesState.loaded ? "none" : "loading";
        if (nowNotesEmpty === empty) return;
        nowNotesEmpty = empty;
        const head = element("div", "game-notes-head");
        head.append(element("h2", "", "Notes"));
        panel.replaceChildren(head, gamesState.loaded ? element("p", "module-empty", "No game to take notes on.") : placeholder("field"));
    } else if (panel.firstChild !== root) {
        nowNotesEmpty = "";
        panel.replaceChildren(root);
    }
}

// ---- the palette: Notes for current game

function openCurrentGameNotes() {
    withFreshPlaying(fresh => {
        if (!notesLoaded) {
            send("GetNotes");
            showNotice("Notes are still loading. Try again in a moment.");
            return;
        }
        if (!fresh) {
            showNotice("Maestro couldn't check what's running.");
            return;
        }
        const title = gamesState.playing.map(item => Games.playingTitle(gamesState.items, item)).find(Boolean);
        const key = title ? Games.gameNoteKey(title) : "";
        if (!key) {
            showNotice("No game is running.");
            return;
        }
        editGameNote(key, title);
    });
}

// A game's note in Quick Notes, made if it has none, open to write in.
function editGameNote(key, title) {
    const note = gameNoteFor(key) ?? createGameNote(key, title);
    openNote(note.id, "edit");
    moveCaretToEnd($("noteText"));
}

// Last Played's Notes button (2.19.0): the last game's note, which the game
// notes window can't show, as it follows the game that's running.
function openGameNote(title) {
    const key = Games.gameNoteKey(title);
    if (!key) return;
    if (!notesLoaded) {
        send("GetNotes");
        showNotice("Notes are still loading. Try again in a moment.");
        return;
    }
    editGameNote(key, title);
}

// ---- Quick Notes: what a linked note belongs to

function renderNoteGameLink(note) {
    const linked = ASCSNotes.isGameKey(note?.game);
    $("noteGameLink").hidden = !linked;
    if (!linked) return;
    const game = gamesState.items.find(item => Games.gameNoteKey(item.title) === note.game);
    $("noteGameName").textContent = game ? Games.displayTitle(game.title) : note.title || "this game";
}

$("noteGameStamp").addEventListener("click", () => {
    const note = activeNote();
    if (!ASCSNotes.isGameKey(note?.game)) return;
    addGameNoteStamp(note.game, note.title, () => {
        noteMode = "edit";                  // the stamp goes into the plain text
        renderActiveNote();
        $("noteText").focus();
        moveCaretToEnd($("noteText"));
    });
});

$("noteGameUnlink").addEventListener("click", () => {
    const note = activeNote();
    if (!note) return;
    delete note.game;
    renderActiveNote();
    scheduleNoteSave(false);
    refreshGameNotes();
    showNotice("This note is no longer linked to the game. Writing in the game's notes box starts a new note.");
});
