"use strict";
// maestro drive plan "pass-conservatory" (2.12.1): the large pass's
// Conservatory items, numbered as in tests\manual\large-pass.md, checked in
// the real page and backend of the copy. Run it with --runs 3: phase 1 saves
// things and leaves the Conservatory on Counterpoint, phase 2 checks they were
// kept and leaves it on Rhythm, phase 3 checks that.

async function drivePlan(d) {
    const p = consPassHelpers(d);
    const phase = Number(d.phase) || 1;
    await d.wait(2500);
    await d.resize(2540, 1224);
    await d.textSize(100);

    if (phase === 1) {
        await p.section("1/13 chords, phase 1", () => passChordsSave(d, p));
    } else if (phase === 2) {
        await p.section("1/13 chords, phase 2", () => passChordsKept(d, p));
    }
    await d.textSize(100);
    return { phaseDone: phase };
}

// The helpers this plan adds to the runner's.
function consPassHelpers(d) {
    return {
        section: d.section,
        cons: tab => d.open("conservatory", tab),
        toastText: d.toastText,
        toastAction: d.toastAction,
        type: d.type,
        read: d.read,
        readUntil: d.readUntil
    };
}

// ---- 1 and 13: the Chords tab and saved chords

const PASS_CHORD = "Drive chord";
const PASS_CHORD_TWO = "Drive chord two";

async function passChordsSetup(d, p) {
    await p.cons("chords");
    await d.until(() => chords.library !== null, 6000, "the chord library");
    if (cons.settings.instrument !== "guitar") chooseConsInstrument("guitar");
    await d.paint();
    return MaestroMusic.tuningsFor("guitar", cons.settings.own);
}

// Clicks the frets of a shape (a fret or null per string, low string first).
async function passChordShape(d, frets) {
    d.click("#consChordClear");
    await d.paint();
    const pitches = chordTuning().pitches;
    const lowFirst = pitches[0] < pitches[pitches.length - 1];
    for (const [low, fret] of frets.entries()) {
        if (fret === null) continue;
        const string = lowFirst ? low : pitches.length - 1 - low;
        const dot = document.querySelector(`#consNeck [data-string="${string}"][data-fret="${fret}"]`);
        if (!dot) throw new Error(`No fret ${fret} on string ${string} to click.`);
        d.click(dot);
        await d.paint();
    }
}

async function passChordsSave(d, p) {
    const tunings = await passChordsSetup(d, p);
    const dropped = tunings.find(tuning => /drop d/i.test(tuning.label)) ?? tunings[1];
    const before = chords.library.length;
    // Saved in Drop D, so phase 2 can open it from standard tuning.
    chooseConsTuning(dropped.id);
    await d.paint();
    await passChordShape(d, [0, 0, 0, 2, 3, 2]);
    p.type("#consChordLabel", PASS_CHORD);
    await d.paint();
    await d.test(1, "a built chord is named from its notes", () => /^D/.test(chordName()) || `named "${chordName()}"`);
    d.click("#consChordSave");
    await d.paint();
    await d.test(1, "Save adds the chord and says so", () => (chords.library.length === before + 1 && /Saved/.test(p.toastText())) || `library ${before} -> ${chords.library.length}, toast "${p.toastText()}"`);
    const file = await p.readUntil("chords.ini", text => text.includes(PASS_CHORD));
    await d.test(1, "the chord is written to data\\chords.ini", () => file.includes(PASS_CHORD) || `chords.ini: ${file.slice(0, 200)}`);

    p.type("#consChordLabel", PASS_CHORD_TWO);
    d.click("#consChordSaveNew");
    await d.paint();
    await d.test(1, "Save as new adds a second chord", () => chords.library.length === before + 2 || `library ${chords.library.length}`);
    const two = chords.library.findIndex(chord => chord.label === PASS_CHORD_TWO);
    // Saved over: the same place, a new shape.
    await passChordShape(d, [null, 0, 0, 2, 3, 2]);
    chords.editing = two;
    p.type("#consChordLabel", PASS_CHORD_TWO);
    d.click("#consChordSave");
    await d.paint();
    await d.test(1, "Save over keeps its place and takes the new shape", () => (chords.library.length === before + 2 && chords.library[two].shape[0] === null) || `library ${chords.library.length}, shape ${JSON.stringify(chords.library[two]?.shape)}`);

    // Deleted, then Undo.
    // AHK sends the library back after each save; let those replies arrive first.
    await d.wait(600);
    // Found again: the library may have come back from AHK since.
    const at = chords.library.findIndex(chord => chord.label === PASS_CHORD_TWO);
    const remove = document.querySelector(`#consSaved [data-saved-delete="${at}"]`);
    d.click(remove);
    await d.wait(600);
    await d.test(1, "Delete removes it with an Undo", () => (!chords.library.some(chord => chord.label === PASS_CHORD_TWO) && /Deleted/.test(p.toastText())) || `toast "${p.toastText()}"`);
    await p.toastAction();
    await d.wait(600);
    await d.test(1, "Undo puts it back in its place", () => chords.library[at]?.label === PASS_CHORD_TWO || `at ${at}: ${chords.library[at]?.label}`);
    const after = await p.readUntil("chords.ini", text => text.includes(PASS_CHORD_TWO));
    await d.test(1, "and back in chords.ini", () => after.includes(PASS_CHORD_TWO) || "not in the file");

    // 13: a label that isn't a chord symbol, typed as the name, is refused.
    p.type("#consChordName", "Dreamy");
    await d.paint();
    await d.test(13, "a name that isn't a chord symbol is refused, with a note", () => ($("consChordSave").disabled && chordTypedWrong()) || `save ${$("consChordSave").disabled ? "off" : "on"}`);
    p.type("#consChordName", "");
    // 13: a chord saved by its label alone (no symbol for its notes).
    await passChordShape(d, [0, 1, null, null, null, null]);
    p.type("#consChordLabel", "Drive cluster");
    await d.paint();
    const named = chordName();
    d.click("#consChordSave");
    await d.paint();
    await d.test(13, "a chord is saved by its label alone", () => chords.library.some(chord => chord.label === "Drive cluster") || `not saved (name "${named}")`);
    p.type("#consSavedSearch", "cluster");
    await d.paint();
    await d.test(13, "search finds a chord by its label", () => ($("consSaved").children.length === 1 && $("consSaved").textContent.includes("Drive cluster")) || `${$("consSaved").children.length} shown`);
    p.type("#consSavedSearch", "");
    chooseConsTuning(tunings[0].id);
    await d.paint();
}

async function passChordsKept(d, p) {
    const tunings = await passChordsSetup(d, p);
    await d.test(1, "after a restart the saved chords are still there", () => (chords.library.some(chord => chord.label === PASS_CHORD) && chords.library.some(chord => chord.label === PASS_CHORD_TWO)) || "missing");
    chooseConsTuning(tunings[0].id);
    await d.paint();
    const index = chords.library.findIndex(chord => chord.label === PASS_CHORD);
    const open = document.querySelector(`#consSaved [data-saved-open="${index}"]`);
    await d.test(1, "a chord from another tuning says which", () => /In /.test(open?.textContent ?? "") || `card "${open?.textContent}"`);
    d.click(open);
    await d.paint();
    await d.test(1, "opened, it brings its own tuning back", () => (chordTuning().pitches.join(" ") === chords.library[index].tuning.join(" ")) || `tuning ${chordTuning().label}`);

    // 13: an old library line whose name is words reads with them as its label.
    await d.test(13, "an old chord named in words reads as its label, named from its notes", () => {
        const old = MaestroMusic.cleanSavedChord({ name: "", label: "Dreamy", instrument: "guitar", tuning: tunings[0].pitches, shape: [null, 0, 2, 2, 1, 0] });
        receiveChords([...chords.library, old]);
        const read = chords.library[chords.library.length - 1];
        return (read.label === "Dreamy" && read.name === "Am") || `read as ${JSON.stringify(read)}`;
    });
    p.type("#consSavedRoot", "9");
    await d.paint();
    await d.test(13, "the root filter files a chord by its lowest note", () => $("consSaved").textContent.includes("Dreamy") || "not under A");
    p.type("#consSavedRoot", "-1");

    // 1: the five frets move with a sideways wheel, one fret per notch.
    await passChordShape(d, [null, null, null, null, null, null]);
    chords.start = 1;
    renderConsNeck();
    d.wheel("#consNeck .cons-neck-svg, #consNeck svg", { deltaX: CHORD_WHEEL_STEP });
    await d.paint();
    await d.test(1, "a sideways notch moves the five frets by one", () => chords.start === (cons.settings.lefty ? 1 : 2) || `start ${chords.start}`);
    d.wheel("#consNeck svg", { deltaY: CHORD_WHEEL_STEP, shiftKey: true });
    await d.paint();
    await d.test(1, "Shift with the wheel moves them too", () => chords.start === (cons.settings.lefty ? 1 : 3) || `start ${chords.start}`);
    d.needsYou(1, "a real mouse's sideways scroll at a comfortable rate", "synthetic notches only");

    // 1: the symbols and staff at each text size, nothing spilling.
    for (const size of [110, 120]) {
        await d.textSize(size);
        await d.wait(200);
        const spill = d.overflow(document.getElementById("consChordsPanel"));
        await d.test(1, `the Chords tab at text size ${size}: nothing spills`, () => !spill.length || JSON.stringify(spill.slice(0, 4)));
    }
    await d.textSize(100);
}
