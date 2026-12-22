"use strict";
// Quick Notes (2.14.3, from app.js): the list and its groups, the editor,
// Read and Edit, tags, finding text, placeholders, the trash and quick
// capture. notes.js has the rules.

let notesData = { version: 2, activeId: null, notes: [], trash: [] };
let notesLoaded = false;

let pendingCaptures = [];

function serializeNotes() {
    return JSON.stringify(notesData);
}

function activeNote() {
    return notesData.notes.find(note => note.id === notesData.activeId) ?? null;
}

function noteLabel(note) {
    const title = note.title.trim();
    if (title) return title;
    const firstLine = note.content.split(/\r?\n/, 1)[0].trim();
    return firstLine || "Untitled note";
}

function renderNotesList() {
    renderNotesTrash();
    const list = $("notesList");
    const query = $("notesFilter").value;
    const notes = [...notesData.notes]
        .filter(note => ASCSNotes.matchesNoteQuery(note, query))
        .sort((left, right) => Number(right.pinned) - Number(left.pinned)
            || right.updated.localeCompare(left.updated));

    $("notesEmpty").hidden = notes.length > 0;
    $("notesEmpty").textContent = notesData.notes.length
        ? "No notes match this filter."
        : "Nothing captured yet. Start a note, or press Super + Shift + C in any app.";
    renderNoteTags();

    // Pinned notes first, then groups (pinned groups first), then Ungrouped.
    // While filtering, every group with a match shows open; what was left open
    // or closed is kept for later.
    const filtering = Boolean(query.trim());
    const sections = ASCSNotes.groupNotes(notes, noteGroupPrefs.pinned);
    const fragment = document.createDocumentFragment();
    if (sections.pinned.length) fragment.append(noteItems(sections.pinned, "Pinned notes"));
    sections.groups.forEach(group => fragment.append(noteGroupSection(group, filtering)));
    if (sections.ungrouped.length) {
        fragment.append(sections.groups.length
            ? noteGroupSection({ key: "", name: "Ungrouped", notes: sections.ungrouped, ungrouped: true }, filtering)
            : noteItems(sections.ungrouped, "Notes"));
    }
    list.replaceChildren(fragment);
}

function noteItems(notes, label) {
    const items = element("div", "note-items");
    items.setAttribute("role", "list");
    items.setAttribute("aria-label", label);
    items.append(...notes.map(noteListItem));
    return items;
}

function noteListItem(note) {
    const item = document.createElement("button");
    item.type = "button";
    item.className = "note-list-item";
    item.setAttribute("role", "listitem");
    item.setAttribute("aria-current", String(note.id === notesData.activeId));

    const title = document.createElement("strong");
    title.textContent = noteLabel(note);
    if (note.pinned) {
        const mark = document.createElement("span");
        mark.className = "pin-mark";
        mark.setAttribute("aria-label", "Pinned");
        mark.append(MaestroIcons.create("pin"));
        title.prepend(mark);
    }
    item.classList.toggle("is-pinned", Boolean(note.pinned));
    // 2.21.0: the name with when it last changed, short (in full on hover),
    // and a line of what the note says below.
    const updated = element("time", "note-list-when", ASCSNotes.noteStamp(note.updated));
    updated.dateTime = note.updated;
    updated.title = `Updated ${new Date(note.updated).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })}`;
    const head = element("span", "note-list-head");
    head.append(title, updated);
    item.append(head, element("small", "note-list-preview", ASCSNotes.noteListPreview(note) || "No text yet"));
    item.addEventListener("click", () => {
        if (notesData.activeId === note.id) return;
        notesData.activeId = note.id;
        renderActiveNote();
        scheduleNoteSave(false);
    });
    return item;
}

// ---- Quick Notes groups (1.8.0)
// One level, from each note's optional `group`. Which groups are left closed,
// and which are pinned, is kept on this PC (not in notes.json).
const NOTE_GROUP_PREFS = "ascs.notes.groups";
const noteGroupPrefs = (() => {
    try {
        const saved = JSON.parse(localStorage.getItem(NOTE_GROUP_PREFS) || "{}") || {};
        const keys = value => new Set(Array.isArray(value) ? value.filter(key => typeof key === "string").map(ASCSNotes.groupKey) : []);
        return { collapsed: keys(saved.collapsed), pinned: keys(saved.pinned) };
    } catch {
        return { collapsed: new Set(), pinned: new Set() };
    }
})();

function saveNoteGroupPrefs() {
    try {
        localStorage.setItem(NOTE_GROUP_PREFS, JSON.stringify({ collapsed: [...noteGroupPrefs.collapsed], pinned: [...noteGroupPrefs.pinned] }));
    } catch { /* not kept */ }
}

// A group's header (open or close it, and a menu) and, when open, its notes.
// Ungrouped has no menu.
function noteGroupSection(group, filtering) {
    const key = group.ungrouped ? ":ungrouped" : group.key;
    const open = filtering || !noteGroupPrefs.collapsed.has(key);
    const section = element("section", `note-group${group.pinned ? " is-pinned" : ""}${open ? " is-open" : ""}`);
    const head = element("div", "note-group-head");
    const toggle = element("button", "note-group-toggle");
    toggle.type = "button";
    toggle.dataset.groupKey = key;
    toggle.setAttribute("aria-expanded", String(open));
    toggle.title = open ? `Close ${group.name}` : `Open ${group.name}`;
    const chevron = MaestroIcons.create("chevron-right");
    const name = element("span", "note-group-name", group.name);
    if (group.pinned) {
        const mark = element("span", "pin-mark");
        mark.setAttribute("aria-label", "Pinned");
        mark.append(MaestroIcons.create("pin"));
        name.prepend(mark);
    }
    toggle.append(chevron, name, element("small", "note-group-count", String(group.notes.length)));
    toggle.addEventListener("click", () => {
        if (filtering) return;                   // a filter shows every match
        if (noteGroupPrefs.collapsed.has(key)) noteGroupPrefs.collapsed.delete(key); else noteGroupPrefs.collapsed.add(key);
        saveNoteGroupPrefs();
        renderNotesList();
        $("notesList").querySelector(`.note-group-toggle[data-group-key="${CSS.escape(key)}"]`)?.focus();
    });
    head.append(toggle);
    if (!group.ungrouped) {
        const more = element("button", "note-group-more");
        more.append(MaestroIcons.create("more"));
        more.type = "button";
        more.title = `${group.name}: pin, rename or delete`;
        more.setAttribute("aria-label", more.title);
        more.setAttribute("aria-haspopup", "menu");
        more.addEventListener("click", event => {
            event.stopPropagation();
            openNoteGroupMenu(group, more);
        });
        head.append(more);
    }
    section.append(head);
    if (open) section.append(noteItems(group.notes, group.name));
    return section;
}

function openNoteGroupMenu(group, anchor) {
    const menu = $("noteGroupMenu");
    const item = (label, action, danger = false) => {
        const button = element("button", `note-group-menu-item${danger ? " is-danger" : ""}`, label);
        button.type = "button";
        button.setAttribute("role", "menuitem");
        button.addEventListener("click", () => {
            closeNoteGroupMenu();
            action();
        });
        return button;
    };
    const pinned = noteGroupPrefs.pinned.has(group.key);
    menu.replaceChildren(
        item(pinned ? "Unpin group" : "Pin group", () => {
            if (pinned) noteGroupPrefs.pinned.delete(group.key); else noteGroupPrefs.pinned.add(group.key);
            saveNoteGroupPrefs();
            renderNotesList();
        }),
        item("Rename…", () => startGroupRename(group)),
        item("Delete group…", () => deleteNoteGroup(group), true)
    );
    menu.hidden = false;                        // shown first: a hidden element has no offsetParent
    const card = menu.offsetParent || document.body;
    const box = anchor.getBoundingClientRect();
    const frame = card.getBoundingClientRect();
    menu.style.top = `${box.bottom - frame.top + 4}px`;
    menu.style.right = `${frame.right - box.right}px`;
    menu.querySelector("button")?.focus();
}

function closeNoteGroupMenu() {
    $("noteGroupMenu").hidden = true;
}

closeOnOutside({ on: "click", open: () => !$("noteGroupMenu").hidden, inside: target => $("noteGroupMenu").contains(target), close: closeNoteGroupMenu });
menuKeys($("noteGroupMenu"), "button", closeNoteGroupMenu);

// Rename in place: the header's name becomes a text box. Enter keeps it, Esc
// cancels; a name another group has merges the two, after asking.
function startGroupRename(group) {
    const toggle = $("notesList").querySelector(`.note-group-toggle[data-group-key="${CSS.escape(group.key)}"]`);
    if (!toggle) return;
    const input = element("input", "note-group-rename");
    input.type = "text";
    input.maxLength = 60;
    input.value = group.name;
    input.setAttribute("aria-label", `Rename ${group.name}`);
    toggle.replaceWith(input);
    input.focus();
    input.select();
    let done = false;
    const finish = async commit => {
        if (done) return;
        done = true;
        const name = ASCSNotes.normalizeGroup(input.value);
        if (!commit || !name || name === group.name) {
            renderNotesList();
            return;
        }
        const key = ASCSNotes.groupKey(name);
        const existing = ASCSNotes.groupNames(notesData.notes).find(other => ASCSNotes.groupKey(other) === key && key !== group.key);
        if (existing && !(await confirmDialog({
            title: `Merge Into ${existing}?`,
            message: `${existing} already exists. The notes in ${group.name} join it.`,
            confirmLabel: "Merge"
        }))) {
            renderNotesList();
            return;
        }
        ASCSNotes.renameGroup(notesData.notes, group.name, existing || name);
        for (const set of [noteGroupPrefs.collapsed, noteGroupPrefs.pinned]) {
            if (set.delete(group.key)) set.add(key);
        }
        saveNoteGroupPrefs();
        renderActiveNote();
        scheduleNoteSave(false);
    };
    input.addEventListener("keydown", event => {
        if (event.key === "Enter") { event.preventDefault(); finish(true); }
        if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); finish(false); }
    });
    input.addEventListener("blur", () => finish(true));
}

async function deleteNoteGroup(group) {
    const count = notesData.notes.filter(note => ASCSNotes.groupKey(note.group) === group.key).length;
    const confirmed = await confirmDialog({
        title: `Delete the ${group.name} Group?`,
        message: `Its ${count} note${count === 1 ? "" : "s"} move${count === 1 ? "s" : ""} to Ungrouped. No notes are deleted.`,
        confirmLabel: "Delete group", danger: true
    });
    if (!confirmed) return;
    ASCSNotes.deleteGroup(notesData.notes, group.name);
    noteGroupPrefs.collapsed.delete(group.key);
    noteGroupPrefs.pinned.delete(group.key);
    saveNoteGroupPrefs();
    renderActiveNote();
    scheduleNoteSave(false);
}

// The editor's Group field: suggestions from the groups in use; the change
// applies when it's committed (Enter or leaving the field), not per letter.
function commitNoteGroup() {
    const note = activeNote();
    if (!note) return;
    const name = ASCSNotes.normalizeGroup($("noteGroup").value);
    if (name === ASCSNotes.normalizeGroup(note.group)) {
        $("noteGroup").value = name;
        return;
    }
    if (name) note.group = name; else delete note.group;
    noteGroupPrefs.collapsed.delete(ASCSNotes.groupKey(name));   // show where it went
    saveNoteGroupPrefs();
    renderActiveNote();
    scheduleNoteSave(false);
}
$("noteGroup").addEventListener("change", commitNoteGroup);
$("noteGroup").addEventListener("keydown", event => {
    if (event.key === "Enter") {
        event.preventDefault();
        commitNoteGroup();
        $("noteText").focus();
    }
});

function renderActiveNote() {
    const note = activeNote();
    $("noteTitle").value = note?.title ?? "";
    $("noteType").value = note?.type === "code" ? "code" : "note";
    if (document.activeElement !== $("noteGroup")) $("noteGroup").value = ASCSNotes.normalizeGroup(note?.group);
    $("noteGroup").disabled = !note;
    $("noteGroupNames").replaceChildren(...ASCSNotes.groupNames(notesData.notes).map(name => {
        const option = document.createElement("option");
        option.value = name;
        return option;
    }));
    $("noteText").value = note?.content ?? "";
    const isCode = note?.type === "code";
    $("noteText").classList.toggle("code-editor", isCode);
    $("noteText").spellcheck = notesSpellcheck() && !isCode;
    document.querySelector(".editor-card").dataset.kind = isCode ? "code" : "note";
    const fills = ASCSNotes.fillsPlaceholders(note);
    $("noteFillButton").classList.toggle("is-on", Boolean(note) && fills);
    $("noteFillButton").disabled = !note;
    $("noteFillButton").title = fills
        ? "Insert a placeholder. They're filled in when this note is pasted or copied from the palette."
        : "Insert a placeholder. This note is pasted exactly as written until filling is turned on.";
    $("noteFillToggle").checked = Boolean(note) && fills;
    $("noteFillHint").textContent = isCode
        ? "Off by default for code notes, so braces paste exactly"
        : "From the palette: Alt + Enter, or Super + Shift + P";
    if (!note) closePlaceholderMenu();
    if ((note?.id ?? null) !== noteModeFor) {
        noteModeFor = note?.id ?? null;
        noteMode = ASCSNotes.openingMode(note);
    }
    updateNotePreview();
    updateWordCount();
    $("pinNoteButton").setAttribute("aria-pressed", String(Boolean(note?.pinned)));
    $("pinNoteButton").textContent = note?.pinned ? "Unpin" : "Pin";
    $("copySnippetButton").hidden = !note;
    $("deleteNoteButton").disabled = !note;
    $("noteTitle").disabled = !note;
    $("noteType").disabled = !note;
    $("noteText").disabled = !note;
    $("pinNoteButton").disabled = !note;
    $("noteUpdated").textContent = note
        ? `Updated ${new Date(note.updated).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })}`
        : "Changes save automatically";
    renderNoteGameLink(note);
    renderNotesList();
}

function scheduleNoteSave(touchNote = true) {
    const note = activeNote();
    if (note && touchNote) note.updated = new Date().toISOString();
    renderNotesList();
    $("noteUpdated").textContent = "Changes save automatically";
    setSaveStatus("Saving…", "saving");
    clearTimeout(saveTimer);
    saveTimer = setTimeout(saveNotesNow, 400);
}

function saveNotesNow() {
    clearTimeout(saveTimer);
    saveTimer = null;
    const data = serializeNotes();

    if (send("SaveNotes", data)) {
        pendingSaveData.push(data);
    } else {
        setSaveStatus("Save failed", "error");
    }
}

function flushPendingNotes() {
    if (saveTimer !== null) saveNotesNow();
}

function makeNote(content = "", title = "", type = "note") {
    return {
        id: `n_${globalThis.crypto?.randomUUID?.() ?? `${Date.now()}_${Math.random().toString(16).slice(2)}`}`,
        title,
        type,
        content,
        pinned: false,
        created: new Date().toISOString(),
        updated: new Date().toISOString()
    };
}

function loadNotes(raw, recovered) {
    let parsed;
    try {
        parsed = JSON.parse(raw);
    } catch {
        showNotice("Saved notes could not be parsed.");
        return;
    }

    if (parsed && typeof parsed.content === "string" && !Array.isArray(parsed.notes)) {
        const migrated = makeNote(parsed.content, "Scratch");
        notesData = { version: 2, activeId: migrated.id, notes: [migrated], trash: [] };
        notesLoaded = true;
        renderActiveNote();
        scheduleNoteSave();
        if ($("notes").classList.contains("active")) {
            requestAnimationFrame(() => focusPrimaryInput("notes"));
        }
        showNotice("Your notes were upgraded from the pre-1.4 format into a note named \"Scratch\".");
        return;
    }

    if (parsed?.version !== 2 || !Array.isArray(parsed.notes)) {
        showNotice("Saved notes use an unsupported format.");
        return;
    }

    const validNotes = parsed.notes.every(ASCSNotes.isNote);
    if (!validNotes) {
        showNotice("Saved notes contain an invalid note entry.");
        return;
    }

    // 1.8.0: snippets became notes in the Code style.
    let migrated = false;
    parsed.notes.forEach(note => {
        if (note.type === "snippet") {
            note.type = "code";
            migrated = true;
        }
    });
    if (ASCSNotes.cleanGameLinks(parsed.notes)) migrated = true;
    // 2.1.0: the trash, without what's had its 30 days or isn't a whole note.
    const trash = ASCSNotes.cleanTrash(parsed.trash);
    if (trash.changed) migrated = true;
    notesData = {
        version: 2,
        activeId: typeof parsed.activeId === "string" ? parsed.activeId : null,
        notes: parsed.notes,
        trash: trash.trash
    };
    if (migrated) scheduleNoteSave(false);
    if (!notesData.notes.some(note => note.id === notesData.activeId)) {
        notesData.activeId = notesData.notes[0]?.id ?? null;
    }
    if (recovered) showNotice("notes.json could not be read, so your notes were restored from notes.json.bak.");
    notesLoaded = true;
    renderActiveNote();
    applyPendingCaptures();
    if (newNoteWhenLoaded) {
        newNoteWhenLoaded = false;
        $("newNoteButton").click();
    } else if ($("notes").classList.contains("active")) {
        requestAnimationFrame(() => focusPrimaryInput("notes"));
    }
}

function handleNoteInput() {
    const note = activeNote();
    if (!note) return;
    note.title = $("noteTitle").value;
    note.content = $("noteText").value;
    updateWordCount();
    scheduleNoteSave();
}

// Set by Ctrl + N before the notes have loaded: the note is made once they arrive.
let newNoteWhenLoaded = false;

$("newNoteButton").addEventListener("click", () => {
    if (!notesLoaded) {
        send("GetNotes");
        return;
    }

    const note = makeNote();
    notesData.notes.push(note);
    notesData.activeId = note.id;
    notesLoaded = true;
    renderActiveNote();
    scheduleNoteSave();
    focusPrimaryInput("notes");
});

// 2.1.0: Delete moves the note to the trash at once, with Undo on the toast, in
// place of a dialog asking first. Only deleting from the trash is for good.
function restoreTrashedNote(id) {
    const note = ASCSNotes.restoreNote(notesData, id);
    if (!note) return null;
    notesData.activeId = note.id;
    renderActiveNote();
    scheduleNoteSave(false);
    return note;
}

$("deleteNoteButton").addEventListener("click", () => {
    const note = activeNote();
    if (!note) return;
    const label = noteLabel(note);
    const entry = ASCSNotes.trashNote(notesData, note.id);
    notesData.activeId = notesData.notes[0]?.id ?? null;
    renderActiveNote();
    scheduleNoteSave(false);
    if (entry) showToast(`Deleted "${label}". It's in the trash for ${ASCSNotes.TRASH_DAYS} days.`, { label: "Undo", run: () => restoreTrashedNote(entry.id) });
});

function trashedWhen(entry) {
    const days = ASCSNotes.trashDaysLeft(entry);
    const date = new Date(entry.deletedAt).toLocaleDateString("en-US", { month: "short", day: "numeric" });
    return `Deleted ${date} · ${days === 1 ? "1 day left" : `${days} days left`}`;
}

// The Trash button at the foot of the list shows only while there's something
// in it; the open dialog follows the list, and closes when the last note leaves.
function renderNotesTrash() {
    const count = notesData.trash.length;
    $("notesTrashButton").hidden = !count;
    $("notesTrashButton").textContent = `Trash · ${count}`;
    if ($("notesTrashDialog").hidden) return;
    if (!count) {
        closeNotesTrash();
        return;
    }
    $("notesTrashList").replaceChildren(...notesData.trash.map(entry => {
        const row = element("div", "settings-row notes-trash-row");
        const text = element("span");
        const title = element("strong", "", noteLabel(entry));
        title.title = noteLabel(entry);      // a long one is cut short in the row
        text.append(title, element("small", "", trashedWhen(entry)));
        const restore = element("button", "secondary", "Restore");
        restore.type = "button";
        restore.addEventListener("click", () => {
            const note = restoreTrashedNote(entry.id);
            if (note) showToast(`Restored "${noteLabel(note)}".`);
            if (!$("notesTrashDialog").hidden) $("notesTrashDone").focus();
        });
        const remove = element("button", "secondary danger", "Delete forever");
        remove.type = "button";
        remove.addEventListener("click", async () => {
            const confirmed = await confirmDialog({
                title: `Delete "${noteLabel(entry)}" forever?`,
                message: "It can't be brought back.",
                confirmLabel: "Delete forever",
                danger: true
            });
            if (!confirmed || !ASCSNotes.removeTrashed(notesData, entry.id)) return;
            scheduleNoteSave(false);
            if (!$("notesTrashDialog").hidden) $("notesTrashDone").focus();
        });
        row.append(text, restore, remove);
        return row;
    }));
}

function openNotesTrash() {
    if (!notesData.trash.length) return;
    $("notesTrashDialog").hidden = false;
    renderNotesTrash();
    $("notesTrashDone").focus();
}

function closeNotesTrash() {
    $("notesTrashDialog").hidden = true;
    if ($("notes").classList.contains("active")) ($("notesTrashButton").hidden ? $("newNoteButton") : $("notesTrashButton")).focus();
}

$("notesTrashButton").addEventListener("click", openNotesTrash);
$("notesTrashClose").addEventListener("click", closeNotesTrash);
$("notesTrashDone").addEventListener("click", closeNotesTrash);
$("notesTrashEmpty").addEventListener("click", async () => {
    const count = notesData.trash.length;
    const confirmed = await confirmDialog({
        title: "Empty the trash?",
        message: count === 1 ? "1 note will be deleted for good." : `${count} notes will be deleted for good.`,
        confirmLabel: "Empty trash",
        danger: true
    });
    if (!confirmed) return;
    notesData.trash = [];
    scheduleNoteSave(false);
});
let trashPressedBackdrop = false;
$("notesTrashDialog").addEventListener("pointerdown", event => { trashPressedBackdrop = event.target === $("notesTrashDialog"); });
$("notesTrashDialog").addEventListener("click", event => {
    if (event.target === $("notesTrashDialog") && trashPressedBackdrop) closeNotesTrash();
    trashPressedBackdrop = false;
});
$("notesTrashDialog").addEventListener("keydown", event => {
    if (event.key === "Escape") {
        event.preventDefault();
        closeNotesTrash();
    } else if (event.key === "Tab") {
        const focusable = [...$("notesTrashDialog").querySelectorAll("button:not(:disabled)")];
        const step = event.shiftKey ? -1 : 1;
        const index = Math.max(focusable.indexOf(document.activeElement), event.shiftKey ? 0 : -1);
        event.preventDefault();
        focusable[(index + step + focusable.length) % focusable.length].focus();
    }
});

$("notesFilter").addEventListener("input", renderNotesList);
$("notesFilter").addEventListener("input", () => renderNoteFind());
$("notesFilter").addEventListener("keydown", event => {
    if (event.ctrlKey || event.altKey || event.metaKey) return;
    if (event.key === "Enter") {
        event.preventDefault();
        stepNoteFind(event.shiftKey ? -1 : 1);
    } else if (event.key === "Escape" && $("notesFilter").value) {
        event.preventDefault();
        event.stopPropagation();
        $("notesFilter").value = "";
        $("notesFilter").dispatchEvent(new Event("input"));
    }
});
$("noteTitle").addEventListener("input", handleNoteInput);
$("noteText").addEventListener("input", handleNoteInput);
$("noteType").addEventListener("change", () => {
    const note = activeNote();
    if (!note) return;
    note.type = $("noteType").value;
    renderActiveNote();
    scheduleNoteSave();
});
$("pinNoteButton").addEventListener("click", () => {
    const note = activeNote();
    if (!note) return;
    note.pinned = !note.pinned;
    renderActiveNote();
    scheduleNoteSave();
});
$("copySnippetButton").addEventListener("click", async () => {
    try {
        await navigator.clipboard.writeText($("noteText").value);
        showToast("Copied, as written.");
    } catch (error) {
        showToast(`Unable to copy: ${error.message}`);
    }
});
// ---- the placeholder menu: insert at the cursor instead of memorizing
// them, with a live example of each; filling is switched at the bottom.
function renderPlaceholderItems() {
    const container = $("placeholderItems");
    container.replaceChildren();
    let group = "";
    ASCSNotes.PLACEHOLDER_MENU.forEach(item => {
        if (item.group !== group) {
            group = item.group;
            container.append(element("p", "placeholder-group", group));
        }
        const button = element("button", "placeholder-item");
        button.type = "button";
        button.setAttribute("role", "menuitem");
        const example = /^\{(ask|clipboard|cursor)/.test(item.text) ? (item.note || "") : ASCSNotes.fillPlaceholders(item.text);
        button.append(element("span", "", item.label), element("code", "", item.text), element("small", "", example));
        if (item.note) button.title = item.note;
        button.addEventListener("click", () => insertPlaceholder(item));
        container.append(button);
    });
}

function openPlaceholderMenu() {
    if (!activeNote()) return;
    renderPlaceholderItems();
    $("placeholderMenu").hidden = false;
    $("noteFillButton").setAttribute("aria-expanded", "true");
    $("placeholderItems").querySelector(".placeholder-item")?.focus();
}

function closePlaceholderMenu(focusButton = false) {
    if ($("placeholderMenu").hidden) return;
    $("placeholderMenu").hidden = true;
    $("noteFillButton").setAttribute("aria-expanded", "false");
    if (focusButton) $("noteFillButton").focus();
}

function insertPlaceholder(item) {
    const note = activeNote();
    if (!note) return;
    closePlaceholderMenu();
    if (noteMode !== "edit") {
        noteMode = "edit";
        updateNotePreview();
    }
    const editor = $("noteText");
    const start = editor.selectionStart ?? editor.value.length;
    editor.setRangeText(item.text, start, editor.selectionEnd ?? start, "end");
    editor.focus();
    if (item.select) editor.setSelectionRange(start + item.select[0], start + item.select[1]);
    if (!ASCSNotes.fillsPlaceholders(note)) {
        note.fill = true;
        showToast("Filling placeholders is now on for this note.");
    }
    handleNoteInput();
    renderActiveNote();
    if (item.select) editor.setSelectionRange(start + item.select[0], start + item.select[1]);
    else editor.setSelectionRange(start + item.text.length, start + item.text.length);
}

$("noteFillButton").addEventListener("click", () => {
    if ($("placeholderMenu").hidden) openPlaceholderMenu();
    else closePlaceholderMenu();
});
$("noteFillToggle").addEventListener("change", () => {
    const note = activeNote();
    if (!note) return;
    note.fill = $("noteFillToggle").checked;
    renderActiveNote();
    scheduleNoteSave();
});
menuKeys($("placeholderMenu"), ".placeholder-item, #noteFillToggle", () => closePlaceholderMenu(true));
closeOnOutside({ open: () => !$("placeholderMenu").hidden, inside: target => target.closest(".note-fill-wrap"), close: closePlaceholderMenu });

// Spell-check in Quick Notes (at the foot of a note, 2.0.0): on by default, and
// never in code notes. Kept on this PC.
const NOTES_SPELLCHECK = "ascs.notes.spellcheck";

function notesSpellcheck() {
    try { return localStorage.getItem(NOTES_SPELLCHECK) !== "0"; } catch { return true; }
}
$("notesSpellcheck").checked = notesSpellcheck();
$("notesSpellcheck").addEventListener("change", () => {
    try { localStorage.setItem(NOTES_SPELLCHECK, $("notesSpellcheck").checked ? "1" : "0"); } catch { /* not kept */ }
    renderActiveNote();
});

document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") flushPendingNotes();
    pageSeenChanged();
});
window.addEventListener("blur", flushPendingNotes);

// ------------------------------------------------------------ quick capture
// Super+Shift+<notes key> sends the captured text here; it becomes a new
// note immediately, even while ASCS is hidden.

function captureNote(text, source) {
    if (!notesLoaded) {
        pendingCaptures.push({ text, source });
        send("GetNotes");
        return;
    }
    const stamp = new Date().toLocaleString([], { dateStyle: "medium", timeStyle: "short" });
    const title = source ? `Captured · ${source.slice(0, 60)}` : `Captured · ${stamp}`;
    const note = makeNote(text, title, "note");
    notesData.notes.push(note);
    notesData.activeId = note.id;
    renderActiveNote();
    scheduleNoteSave(false);
    saveNotesNow();
}

function applyPendingCaptures() {
    const queued = pendingCaptures;
    pendingCaptures = [];
    queued.forEach(capture => captureNote(capture.text, capture.source));
}

// ------------------------------------------------------------ quick notes: tags, Read and Edit (1.7.0; 2.0.0)

// The Markdown viewer ("read") shows the note formatted; the text editor
// ("edit") shows its plain text, and Ctrl + M switches. Each note opens in the
// mode ASCSNotes.openingMode gives it, and the viewer is drawn again every time
// it's chosen, so it always shows the text as it is now.
let noteMode = "read";
let noteModeFor = null;     // the note the mode was chosen for
const noteFind = { index: 0, count: 0, key: "" };     // the filter's matches in the open note (see "finding text")

function renderNoteTags() {
    const container = $("notesTags");
    if (!container || !globalThis.ASCSNotes) return;
    const counts = ASCSNotes.tagCounts(notesData.notes).slice(0, 14);
    const active = new Set($("notesFilter").value.toLocaleLowerCase().split(/\s+/)
        .filter(term => term.startsWith("#")).map(term => term.slice(1)));
    container.replaceChildren();
    container.hidden = counts.length === 0;
    counts.forEach(({ tag, count }) => {
        const chip = document.createElement("button");
        chip.type = "button";
        chip.className = "note-tag";
        chip.setAttribute("aria-pressed", String(active.has(tag)));
        chip.textContent = `#${tag}`;
        const badge = document.createElement("small");
        badge.textContent = String(count);
        chip.append(badge);
        chip.addEventListener("click", () => toggleTagFilter(tag));
        container.append(chip);
    });
}

function toggleTagFilter(tag) {
    const terms = $("notesFilter").value.split(/\s+/).filter(Boolean);
    const term = `#${tag}`;
    const index = terms.findIndex(existing => existing.toLocaleLowerCase() === term);
    if (index >= 0) terms.splice(index, 1);
    else terms.push(term);
    $("notesFilter").value = terms.join(" ");
    renderNotesList();
    renderNoteFind();
}

function updateWordCount() {
    const note = activeNote();
    const words = note ? ASCSNotes.wordCount(note.content) : 0;
    $("noteWords").textContent = note ? `${words} ${words === 1 ? "word" : "words"}` : "";
}

// Builds the viewer with elements and textContent only; note text is never
// parsed as HTML. Links show their address on hover; Ctrl + click opens a web
// address in the browser, through AHK, which checks it again. Images show their
// alt text and are never loaded.
const isWebAddress = url => /^https?:\/\/[^\s"<>`]+$/i.test(url) && url.length <= 2048;
const INLINE_TAGS = { strong: "strong", em: "em", del: "del", mark: "mark" };

function appendInline(parent, nodes) {
    nodes.forEach(node => {
        if (node.type === "text") {
            parent.append(document.createTextNode(node.text));
        } else if (node.type === "br") {
            parent.append(document.createElement("br"));
        } else if (node.type === "code") {
            parent.append(element("code", "", node.text));
        } else if (node.type === "tag") {
            const tag = element("button", "md-tag", `#${node.text}`);
            tag.type = "button";
            tag.addEventListener("click", () => toggleTagFilter(node.text));
            parent.append(tag);
        } else if (node.type === "image") {
            const image = element("span", "md-image", node.alt || "Image");
            image.title = `Image: ${node.url} (not loaded)`;
            parent.append(image);
        } else if (node.type === "link") {
            const link = element("span", "md-link");
            const web = isWebAddress(node.url);
            link.title = web ? `${node.url}\nCtrl + click to open in your browser` : node.url;
            if (web) {
                link.classList.add("is-web");
                link.dataset.url = node.url;
            } else if (ASCSNotes.musicLink(node.url)) {
                // A song, exercise, rhythm or chord kept in the Conservatory (2.6.0).
                link.classList.add("is-music");
                link.dataset.url = node.url;
                link.title = "Ctrl + click to open it in the Conservatory";
            }
            appendInline(link, node.children || []);
            parent.append(link);
        } else if (INLINE_TAGS[node.type]) {
            const mark = document.createElement(INLINE_TAGS[node.type]);
            appendInline(mark, node.children || []);
            parent.append(mark);
        }
    });
}

function renderBlocks(container, blocks) {
    blocks.forEach(block => {
        let node;
        if (block.type === "pre") {
            node = element("div", "md-code");
            if (block.lang) node.append(element("span", "md-code-lang", block.lang));
            node.append(element("pre", "", block.text));
        } else if (block.type === "hr") {
            node = document.createElement("hr");
        } else if (block.type === "blockquote") {
            node = document.createElement("blockquote");
            renderBlocks(node, block.blocks);
        } else if (block.type === "ul" || block.type === "ol") {
            node = document.createElement(block.type);
            if (block.type === "ol" && block.start !== 1) node.start = block.start;
            block.items.forEach(item => {
                const li = document.createElement("li");
                if (item.task !== null) {
                    li.className = "md-task";
                    const box = document.createElement("input");
                    box.type = "checkbox";
                    box.checked = item.task;
                    box.dataset.line = String(item.line);
                    box.setAttribute("aria-label", item.task ? "Done: clear it" : "To do: tick it");
                    li.append(box);
                    if (block.type === "ul") node.classList.add("has-tasks");
                }
                const text = element("span", "md-item-text");
                appendInline(text, item.children);
                li.append(text);
                renderBlocks(li, item.blocks);
                node.append(li);
            });
        } else if (block.type === "table") {
            node = element("div", "md-table");
            const table = document.createElement("table");
            const head = document.createElement("thead");
            const headRow = document.createElement("tr");
            block.head.forEach((cell, column) => {
                const th = document.createElement("th");
                if (block.align[column]) th.style.textAlign = block.align[column];
                appendInline(th, cell);
                headRow.append(th);
            });
            head.append(headRow);
            const body = document.createElement("tbody");
            block.rows.forEach(row => {
                const tr = document.createElement("tr");
                row.forEach((cell, column) => {
                    const td = document.createElement("td");
                    if (block.align[column]) td.style.textAlign = block.align[column];
                    appendInline(td, cell);
                    tr.append(td);
                });
                body.append(tr);
            });
            table.append(head, body);
            node.append(table);
        } else if (/^h[1-6]$/.test(block.type) || block.type === "p") {
            node = document.createElement(block.type);
            appendInline(node, block.children);
        } else {
            return;
        }
        container.append(node);
    });
}

function renderMarkdown(container, blocks) {
    container.replaceChildren();
    renderBlocks(container, blocks);
    if (!blocks.length) container.append(element("p", "note-preview-empty", "Nothing to show yet."));
}

// A task box in the viewer ticks the line it came from, and saves.
$("notePreview").addEventListener("change", event => {
    const box = event.target.closest(".md-task > input[type='checkbox']");
    const note = activeNote();
    if (!box || !note) return;
    const next = ASCSNotes.toggleTask(note.content, Number(box.dataset.line));
    if (next === null) {
        updateNotePreview();
        return;
    }
    $("noteText").value = next;
    handleNoteInput();
    updateNotePreview();
    $("notePreview").querySelector(`.md-task > input[data-line="${box.dataset.line}"]`)?.focus();
});

// Ctrl + click on a web address opens it; a plain click does nothing. Says
// whether it opened one; a game's notes (2.21.0) use it too.
function followMarkdownLink(event) {
    if (!event.ctrlKey) return false;
    const music = event.target.closest(".md-link.is-music");
    if (music) {
        event.preventDefault();
        globalThis.openMusicLink?.(music.dataset.url);
        return true;
    }
    const link = event.target.closest(".md-link.is-web");
    if (!link) return false;
    event.preventDefault();
    if (send("OpenNoteLink", link.dataset.url)) showToast("Opening the link in your browser.");
    return true;
}

$("notePreview").addEventListener("click", followMarkdownLink);

// ---- The Markdown reference (2.0.0): each row drawn by the viewer itself.

function openMarkdownReference() {
    const rows = $("markdownRows");
    if (!rows.childElementCount) {
        rows.replaceChildren(...ASCSNotes.MARKDOWN_REFERENCE.map(([label, source]) => {
            const row = element("tr");
            const name = element("th", "", label);
            name.scope = "row";
            const typed = element("td");
            typed.append(element("pre", "md-ref-source", source));
            const shown = element("td");
            const result = element("div", "note-preview md-ref-result");
            renderMarkdown(result, ASCSNotes.parseMarkdown(source));
            result.querySelectorAll("input, button").forEach(control => { control.disabled = true; control.tabIndex = -1; });
            shown.append(result);
            row.append(name, typed, shown);
            return row;
        }));
    }
    markdownReturnFocus = document.activeElement;
    $("markdownDialog").hidden = false;
    requestAnimationFrame(() => $("markdownClose").focus());
}

function closeMarkdownReference() {
    if ($("markdownDialog").hidden) return;
    $("markdownDialog").hidden = true;
    if (markdownReturnFocus instanceof HTMLElement && markdownReturnFocus.isConnected) markdownReturnFocus.focus();
}

let markdownReturnFocus = null;
$("noteMarkdownButton").addEventListener("click", openMarkdownReference);
$("markdownClose").addEventListener("click", closeMarkdownReference);
$("markdownDialog").addEventListener("click", event => { if (event.target === $("markdownDialog")) closeMarkdownReference(); });
$("markdownDialog").addEventListener("keydown", event => {
    if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        closeMarkdownReference();
    } else if (event.key === "Tab") {
        // The dialog has one control; focus stays on it.
        event.preventDefault();
        $("markdownClose").focus();
    }
});

function updateNotePreview() {
    const note = activeNote();
    const canRead = Boolean(note) && note.type !== "code";
    const reading = canRead && noteMode === "read";
    $("noteModes").hidden = !canRead;
    $("noteReadButton").setAttribute("aria-pressed", String(reading));
    $("noteEditButton").setAttribute("aria-pressed", String(!reading));
    $("notePreview").hidden = !reading;
    $("noteText").hidden = reading;
    if (reading) renderMarkdown($("notePreview"), ASCSNotes.parseMarkdown(note.content));
    renderNoteFind();
}

// ------------------------------------------------------------ quick notes: finding text (2.0.0)
// The filter (Ctrl + F) already narrows the list to notes holding its words;
// it also marks them in the open note, with a count beside it, and Enter and
// Shift + Enter step through them while the focus stays in the filter. The
// viewer marks text with the CSS Custom Highlight API, which leaves the page
// as it is (task boxes and links keep working). A text box can't color its own
// text, so the editor gets a copy of its text behind it, transparent but for
// the marks, laid out and scrolled to match.
const NOTE_FIND_MIRRORED = ["box-sizing", "padding-top", "padding-left", "padding-bottom",
    "border-top-width", "border-right-width", "border-bottom-width", "border-left-width", "border-radius",
    "font-family", "font-size", "font-weight", "font-style", "font-stretch", "font-variant-ligatures", "font-feature-settings",
    "line-height", "letter-spacing", "word-spacing", "tab-size", "text-indent", "text-transform",
    "white-space", "overflow-wrap", "word-break", "direction"];

function viewerFindRanges(query) {
    const ranges = [];
    const walker = document.createTreeWalker($("notePreview"), NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node && ranges.length < 1000; node = walker.nextNode()) {
        ASCSNotes.findMatches(node.data, query, 1000 - ranges.length).forEach(({ start, end }) => {
            const range = new Range();
            range.setStart(node, start);
            range.setEnd(node, end);
            ranges.push(range);
        });
    }
    return ranges;
}

function drawViewerFind(ranges) {
    if (!globalThis.CSS?.highlights || typeof Highlight !== "function") return;
    CSS.highlights.delete("note-find");
    CSS.highlights.delete("note-find-current");
    if (!ranges.length) return;
    CSS.highlights.set("note-find", new Highlight(...ranges));
    CSS.highlights.set("note-find-current", new Highlight(ranges[noteFind.index]));
}

// Returns the current match's mark, or null with nothing to mark.
function drawEditorFind(matches) {
    const text = $("noteText");
    let mirror = $("noteFindMirror");
    if (!matches.length || text.hidden) {
        mirror?.remove();
        text.classList.remove("is-finding");
        return null;
    }
    if (!mirror) {
        mirror = element("div", "note-find-mirror");
        mirror.id = "noteFindMirror";
        mirror.setAttribute("aria-hidden", "true");
        text.before(mirror);
    }
    text.classList.remove("is-finding");
    const style = getComputedStyle(text);
    NOTE_FIND_MIRRORED.forEach(name => mirror.style.setProperty(name, style.getPropertyValue(name)));
    // The text box's scrollbar narrows its lines; the copy has none, so it pads by as much.
    const scrollbar = text.offsetWidth - text.clientWidth - parseFloat(style.borderLeftWidth) - parseFloat(style.borderRightWidth);
    Object.assign(mirror.style, {
        top: `${text.offsetTop}px`, left: `${text.offsetLeft}px`,
        width: `${text.offsetWidth}px`, height: `${text.offsetHeight}px`,
        paddingRight: `${parseFloat(style.paddingRight) + scrollbar}px`,
        backgroundColor: style.backgroundColor
    });
    const value = text.value;
    const parts = [];
    let at = 0;
    matches.forEach(({ start, end }, index) => {
        parts.push(value.slice(at, start), element("mark", index === noteFind.index ? "is-current" : "", value.slice(start, end)));
        at = end;
    });
    // A text box shows the empty line after a final line break; a div needs something on it.
    const tail = value.slice(at);
    parts.push(tail.endsWith("\n") ? `${tail} ` : tail);
    mirror.replaceChildren(...parts);
    text.classList.add("is-finding");
    mirror.scrollTop = text.scrollTop;
    return mirror.querySelector("mark.is-current");
}

// `scroll` brings the current match into view. A new note, mode or query
// starts again at the first match, and scrolls to it.
function renderNoteFind(scroll = false) {
    const note = activeNote();
    const query = $("notesFilter").value.trim();
    const reading = Boolean(note) && !$("notePreview").hidden;
    const key = `${note?.id ?? ""}|${reading}|${query}`;
    if (key !== noteFind.key) {
        noteFind.key = key;
        noteFind.index = 0;
        scroll = true;
    }
    if (reading) {
        drawEditorFind([]);
        const ranges = query ? viewerFindRanges(query) : [];
        noteFind.count = ranges.length;
        noteFind.index = Math.min(noteFind.index, Math.max(0, ranges.length - 1));
        drawViewerFind(ranges);
        const current = ranges[noteFind.index];
        if (scroll && current) {
            const preview = $("notePreview");
            const box = current.getBoundingClientRect();
            const frame = preview.getBoundingClientRect();
            if (box.top < frame.top || box.bottom > frame.bottom) preview.scrollTop += box.top - frame.top - preview.clientHeight / 3;
        }
    } else {
        drawViewerFind([]);
        const matches = note && query ? ASCSNotes.findMatches($("noteText").value, query) : [];
        noteFind.count = matches.length;
        noteFind.index = Math.min(noteFind.index, Math.max(0, matches.length - 1));
        const current = drawEditorFind(matches);
        if (scroll && current) {
            const text = $("noteText");
            if (current.offsetTop < text.scrollTop || current.offsetTop + current.offsetHeight > text.scrollTop + text.clientHeight) {
                text.scrollTop = Math.max(0, current.offsetTop - text.clientHeight / 3);
                $("noteFindMirror").scrollTop = text.scrollTop;
            }
        }
    }
    const label = $("notesFindCount");
    label.hidden = !note || !query;
    label.textContent = noteFind.count ? `${noteFind.index + 1} of ${noteFind.count}` : "Not in this note";
}

function stepNoteFind(step) {
    if (!noteFind.count) return;
    noteFind.index = (noteFind.index + step + noteFind.count) % noteFind.count;
    renderNoteFind(true);
}

// The editor's copy follows its scrolling, its typing (once a frame) and its size.
let noteFindFrame = 0;
$("noteText").addEventListener("scroll", () => {
    const mirror = $("noteFindMirror");
    if (mirror) mirror.scrollTop = $("noteText").scrollTop;
});
$("noteText").addEventListener("input", () => {
    if (!$("notesFilter").value.trim() || noteFindFrame) return;
    noteFindFrame = requestAnimationFrame(() => {
        noteFindFrame = 0;
        renderNoteFind();
    });
});
new ResizeObserver(() => { if ($("notesFilter").value.trim()) renderNoteFind(); }).observe($("noteText"));

function setNoteMode(mode) {
    if (!activeNote()) return;
    noteMode = mode;
    updateNotePreview();
    focusPrimaryInput("notes");
}

$("noteReadButton").addEventListener("click", () => setNoteMode("read"));
$("noteEditButton").addEventListener("click", () => setNoteMode("edit"));
// A tag in the note filters the list, and a task box ticks; anywhere else, a
// double-click edits.
$("notePreview").addEventListener("dblclick", event => {
    if (!event.target.closest(".md-tag, .md-task > input")) setNoteMode("edit");
});
