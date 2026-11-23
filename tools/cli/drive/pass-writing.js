"use strict";
// maestro drive plan "pass-writing" (2.12.1): the large pass's Counterpoint,
// melody and Rhythm items that need the real backend or a restart (20, 23,
// 24, 32, 33, 35, and the choices kept on this PC: 21, 36, 69, 78, 94, 104),
// numbered as in tests\manual\large-pass.md. Run it with --runs 4: phase 1
// saves and exports; phase 2 opens a link before the Conservatory was opened,
// checks what was kept, and leaves it on Counterpoint; phases 3 and 4 open the
// Conservatory left on Counterpoint, then on Rhythm, and check its first frame.

const PASS_EXERCISE = "Drive exercise";
const PASS_RHYTHM = "Drive rhythm";
const PASS_MELODY = "Drive melody";

async function drivePlan(d) {
    const phase = Number(d.phase) || 1;
    // 35: the tab left open is drawn as the page starts, before anything is clicked.
    const drawnAtStart = {
        counterpoint: Boolean($("cpTitleText").textContent.trim() && $("cpStaff").querySelector("svg")),
        rhythm: Boolean(document.querySelector("#consRhythmPanel svg, #rhRows [data-step], #rhRows button"))
    };
    // And drawn by the time the window has shown it (two frames later).
    await d.paint();
    const drawnShown = {
        counterpoint: Boolean($("cpTitleText").textContent.trim() && $("cpStaff").querySelector("svg")),
        rhythm: Boolean(document.querySelector("#consRhythmPanel svg, #rhRows [data-step], #rhRows button"))
    };
    // How long after the window was shown the staff (or the rows) appeared.
    const shownAt = performance.now();
    const drawnAfter = { counterpoint: null, rhythm: null };
    while (performance.now() - shownAt < 3000 && (drawnAfter.counterpoint === null || drawnAfter.rhythm === null)) {
        if (drawnAfter.counterpoint === null && $("cpStaff").querySelector("svg")) drawnAfter.counterpoint = Math.round(performance.now() - shownAt);
        if (drawnAfter.rhythm === null && document.querySelector("#consRhythmPanel svg, #rhRows [data-step], #rhRows button")) drawnAfter.rhythm = Math.round(performance.now() - shownAt);
        await d.wait(16);
    }
    await d.capture(`start-phase-${phase}`);
    await d.wait(2500);
    await d.resize(2540, 1224);
    if (phase === 1) {
        await d.section("writing, phase 1", () => passWritingSave(d));
    } else if (phase === 2) {
        await d.section("links before the Conservatory", () => passLinksAfterRestart(d));
        await d.section("writing, phase 2", () => passWritingKept(d));
        // Left on Counterpoint, for phase 3.
        await d.open("conservatory", "counterpoint");
        await d.open("home");
    } else if (phase === 3) {
        // Maestro starts on the Podium; the Conservatory opened then shows its last tab drawn in the first frame.
        const opened = await passFirstFrame(d);
        d.check(35, "started with the Conservatory last on Counterpoint: opened, its title, staff and checker are in the first frame", opened.counterpoint, `title "${$("cpTitleText").textContent}"; behind the Podium the staff was drawn ${drawnAfter.counterpoint} ms after the window was shown`);
        await d.open("conservatory", "rhythm");
        await d.open("home");
    } else {
        const opened = await passFirstFrame(d);
        d.check(35, "started with the Conservatory last on Rhythm: opened, its rows and staves are in the first frame", opened.rhythm, `behind the Podium the rows were drawn ${drawnAfter.rhythm} ms after the window was shown`);
    }
    return {};
}

// The Conservatory opened from the sidebar: what its first painted frame holds.
async function passFirstFrame(d) {
    navigate("conservatory");
    await d.paint();
    return {
        counterpoint: Boolean(consSections.current() === "counterpoint" && $("cpTitleText").textContent.trim() && $("cpStaff").querySelector("svg") && $("cpFacts").textContent.trim()),
        rhythm: Boolean(consSections.current() === "rhythm" && document.querySelector("#consRhythmPanel svg"))
    };
}

const passCpId = title => cp.saved?.find(item => item.exercise.title === title)?.id ?? null;
const passRhId = title => rh.saved?.find(item => item.rhythm.title === title)?.id ?? null;

async function passRenameCp(d, title) {
    startCpRename();
    await d.paint();
    $("cpTitleInput").value = title;
    d.key("Enter", {}, $("cpTitleInput"));
    await d.paint();
    if (cp.renaming) endCpRename(true);
}

async function passWritingSave(d) {
    // 20: a species exercise with a note written, renamed, saved.
    await d.open("conservatory", "counterpoint");
    await d.until(() => cp.saved !== null, 8000, "the exercises");
    setCpExercise(cpFirstExercise());
    await d.paint();
    await passRenameCp(d, PASS_EXERCISE);
    d.check(20, "Rename titles the exercise", cp.exercise.title === PASS_EXERCISE, `title "${cp.exercise.title}"`);
    saveCpExercise();
    await d.until(() => passCpId(PASS_EXERCISE), 5000, "the exercise saved").catch(() => false);
    const id = passCpId(PASS_EXERCISE);
    const file = id ? await d.readUntil(`counterpoint\\${id}.exercise`, text => text.includes(PASS_EXERCISE)) : "";
    d.check(20, "Save writes data\\counterpoint\\<id>.exercise", file.includes(PASS_EXERCISE), `id ${id}, file ${file.slice(0, 80)}`);
    // Save as new, delete it, Undo.
    saveCpExercise(true);
    await d.until(() => cp.saved.filter(item => item.exercise.title === PASS_EXERCISE).length === 2, 5000, "the copy").catch(() => false);
    const copy = cp.id;
    d.check(20, "Save as a new exercise writes a second file", copy !== id && String(await d.readUntil(`counterpoint\\${copy}.exercise`, text => text.includes(PASS_EXERCISE))).includes(PASS_EXERCISE), `copy ${copy}`);
    send("DeleteExercise", copy);
    const gone = await d.readUntil(`counterpoint\\${copy}.exercise`, text => text === "<missing>");
    d.check(20, "Delete takes its file away, with Undo", gone === "<missing>" && /Deleted/.test(d.toastText()), `file ${gone.slice(0, 20)}, toast "${d.toastText()}"`);
    await d.toastAction();
    d.check(20, "Undo writes it back", String(await d.readUntil(`counterpoint\\${copy}.exercise`, text => text.includes(PASS_EXERCISE))).includes(PASS_EXERCISE), "not back");
    openCpExercise(id);
    await d.paint();
    // Export MusicXML twice: the second gets " (2)".
    const before = String(await d.host("list", "exports"));
    exportCpExercise();
    await d.wait(800);
    exportCpExercise();
    await d.wait(800);
    const after = String(await d.host("list", "exports"));
    const added = after.split("/").filter(name => name && !before.split("/").includes(name));
    d.check(20, "Export MusicXML writes into data\\exports, a second as \" (2)\"", added.some(name => name === `${PASS_EXERCISE}.musicxml`) && added.some(name => name === `${PASS_EXERCISE} (2).musicxml`), `new files: ${added.join(", ") || "none"}`);
    const xml = String(await d.read(`exports\\${PASS_EXERCISE}.musicxml`));
    const parsed = new DOMParser().parseFromString(xml, "application/xml");
    d.check(20, "the MusicXML reads back: parts, key and notes", !parsed.querySelector("parsererror") && parsed.querySelectorAll("part").length === cpVoices().length && parsed.querySelector("key fifths") !== null && parsed.querySelectorAll("note").length > 0,
        `${parsed.querySelectorAll("part").length} parts for ${cpVoices().length} voices, ${parsed.querySelectorAll("note").length} notes`);
    const shown = drive_sentCount("ShowExport");
    await d.toastAction().catch(() => false);
    await d.wait(200);
    d.check(20, "Show in folder asks Maestro to open Explorer on it (opened only in the real app)", drive_sentCount("ShowExport") === shown + 1, "not asked");
    d.needsYou(20, "the export opened in MuseScore; Print… and a PDF", "the file is checked as XML here");

    // 23: a cantus, saved, offered under Yours for a species exercise.
    const cantus = MaestroCounterpoint.cantusExercise({ mode: "dorian", final: "D", clef: "bass", length: 8, title: "Drive cantus" });
    setCpExercise(cantus);
    await d.paint();
    saveCpExercise(true);
    await d.until(() => passCpId("Drive cantus"), 5000, "the cantus saved").catch(() => false);
    d.check(23, "a cantus is saved to its own file", Boolean(passCpId("Drive cantus")), "not saved");

    // 32: a melody for an alto sax, saved and exported.
    const melody = MaestroCounterpoint.melodyExercise({ tonic: "G", mode: "major", instrument: "altosax", bars: 4, title: PASS_MELODY });
    if (melody) {
        setCpExercise(melody);
        await d.paint();
        saveCpExercise(true);
        await d.until(() => passCpId(PASS_MELODY), 5000, "the melody saved").catch(() => false);
        d.check(32, "a melody is saved to its own file", Boolean(passCpId(PASS_MELODY)), "not saved");
    } else d.check(32, "a melody for an alto sax can be made", "melodyExercise gave nothing for altosax");

    // Choices kept on this PC, set to something not the default.
    cp.nctLabels = false;
    const other = Object.keys(MaestroCounterpoint.STYLES).find(style => style !== cp.styles.species && /fux|renaissance|strict/.test(style));
    if (other) cp.styles = { ...cp.styles, species: other };
    const ruleRow = MaestroCounterpoint.RULES.find(each => !each[4]?.locked && !cp.rulesOff.includes(each[1]));
    const rule = ruleRow ? { id: ruleRow[1] } : null;
    if (rule) cp.rulesOff = [...new Set([...cp.rulesOff, rule.id])];
    openCpExercise(id);
    await d.paint();
    saveCounterpoint();
    localStorage.setItem("maestro.drivePass", JSON.stringify({ styles: cp.styles, rule: rule?.id ?? null, neckShown: !cons.settings.neckShown }));
    cons.settings.neckShown = !cons.settings.neckShown;
    saveConsSettings();
    prog.settings.elsewhere = true;
    saveProgression();

    // 24: a rhythm saved, deleted and undone.
    await d.open("conservatory", "rhythm");
    await d.until(() => rh.saved !== null, 8000, "the rhythms");
    setRhythm(MaestroRhythm.cleanRhythm({ ...MaestroRhythm.newRhythm({ title: PASS_RHYTHM, meter: "7/8" }) }), {});
    await d.paint();
    saveRhythmFile(true);
    await d.until(() => passRhId(PASS_RHYTHM), 5000, "the rhythm saved").catch(() => false);
    const rhythmId = passRhId(PASS_RHYTHM);
    const rhythmFile = rhythmId ? String(await d.readUntil(`rhythms\\${rhythmId}.rhythm`, text => text.includes(PASS_RHYTHM))) : "";
    d.check(24, "a rhythm is saved to data\\rhythms\\<id>.rhythm", rhythmFile.includes(PASS_RHYTHM), `id ${rhythmId}`);

    // Leave the Conservatory on Counterpoint for phase 2.
    await d.open("conservatory", "counterpoint");
    await d.open("home");
}

function drive_sentCount(type) {
    return window.__maestroDrive.sent[type] ?? 0;
}

async function passLinksAfterRestart(d) {
    // 33: right after a restart, before the Conservatory was opened, a link opens its item.
    const id = cp.saved ? passCpId(PASS_EXERCISE) : null;
    d.check(33, "the Conservatory hasn't been opened yet (its exercises not asked for)", cp.saved === null || !document.getElementById("conservatory").classList.contains("active"), "already open");
    navigate("notes");
    await d.wait(300);
    const exerciseLink = "maestro:exercise/";
    // The note's own Ctrl + click handler reads the link; the id is found once the list arrives.
    const opened = openMusicLink(`${exerciseLink}${id ?? "x"}`);
    if (!id) {
        await d.until(() => cp.saved !== null, 6000, "the exercises").catch(() => false);
        const real = passCpId(PASS_EXERCISE);
        musicLinks.pending = null;
        if (real) openMusicLink(`${exerciseLink}${real}`);
    }
    await d.wait(800);
    d.check(33, "a link to an exercise opens it after a restart, before the Conservatory was opened", consSections.current() === "counterpoint" && cp.exercise?.title === PASS_EXERCISE, `link read: ${opened}, tab ${consSections.current()}, exercise "${cp.exercise?.title}"`);
    musicLinks.pending = null;
    openMusicLink(`${exerciseLink}zzzzzzzzzzzz`);
    await d.wait(300);
    d.check(33, "a deleted one is said to be gone", /isn't saved any more/.test(d.toastText()), `toast "${d.toastText()}"`);
}

async function passWritingKept(d) {
    await d.open("conservatory", "counterpoint");
    await d.until(() => cp.saved !== null, 8000, "the exercises");
    d.check(20, "after a restart the exercise is in the menu", Boolean(passCpId(PASS_EXERCISE)), "missing");
    d.check(23, "the cantus too", Boolean(passCpId("Drive cantus")), "missing");
    d.check(32, "and the melody", Boolean(passCpId(PASS_MELODY)), "missing");
    const kept = JSON.parse(localStorage.getItem("maestro.drivePass") || "{}");
    d.check(94, "Label non-chord tones off is kept after a restart", cp.nctLabels === false, `nctLabels ${cp.nctLabels}`);
    d.check(104, "a style chosen is kept after a restart", cp.styles.species === kept.styles?.species, `${cp.styles.species} for ${kept.styles?.species}`);
    if (kept.rule) d.check(78, "a rule switched off is kept after a restart", cp.rulesOff.includes(kept.rule), `off: ${cp.rulesOff.join(", ")}`);
    d.check(69, "the neck's switch is kept after a restart", cons.settings.neckShown === kept.neckShown, `neckShown ${cons.settings.neckShown}`);
    d.check(36, "Keep playing on other tabs is kept after a restart", prog.settings.elsewhere === true, `elsewhere ${prog.settings.elsewhere}`);
    // 23: the saved cantus offered under Yours for a species exercise.
    // An unfinished cantus is listed under Yours, but can't be chosen.
    const option = cpCantusChoices().flatMap(group => [...group.children]).find(each => each.value === `own:${passCpId("Drive cantus")}`);
    d.check(23, "a saved cantus is listed under Yours for a species exercise; an unfinished one can't be chosen", Boolean(option) && option.disabled && /unfinished/.test(option.textContent), option ? option.textContent : "not listed");
    await d.open("conservatory", "rhythm");
    await d.until(() => rh.saved !== null, 8000, "the rhythms");
    d.check(24, "after a restart the rhythm is in the menu", Boolean(passRhId(PASS_RHYTHM)), "missing");
    prog.settings.elsewhere = false;
    saveProgression();
    cons.settings.neckShown = !kept.neckShown;
    saveConsSettings();
}
