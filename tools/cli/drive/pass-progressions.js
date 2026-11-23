"use strict";
// maestro drive plan "pass-progressions" (2.12.1): the large pass's
// Progressions items that need the real backend or a restart (7, 9, 15, 49,
// 52), numbered as in tests\manual\large-pass.md. The smoke test covers the
// page's own half with a stand-in; this checks the files in data\charts and
// what a restart brings back. Run it with --runs 2.

const PASS_SONG = "Drive song";

async function drivePlan(d) {
    const phase = Number(d.phase) || 1;
    await d.wait(2500);
    await d.resize(2540, 1224);
    await d.open("conservatory", "progressions");
    await d.until(() => prog.songs !== null, 8000, "the songs");
    if (phase === 1) await d.section("progressions, phase 1", () => passSongsSave(d));
    else await d.section("progressions, phase 2", () => passSongsKept(d));
    return {};
}

const passSongFile = id => `charts\\${id}.chart`;
const passSongId = title => prog.songs.find(song => song.chart.title === title)?.id ?? null;

async function passSongsSave(d) {
    // 9: New song, and Undo bringing the sketch back.
    const before = structuredClone(progSketch());
    d.click("#progNewSong");
    await d.paint();
    await d.test(9, "New song starts a one-bar song, with Undo", () => (progSketch().title === "New song" && /Started a new song/.test(d.toastText())) || `title "${progSketch().title}", toast "${d.toastText()}"`);
    await d.toastAction();
    await d.test(9, "Undo after New song brings the sketch back", () => JSON.stringify(progSketch()) === JSON.stringify(before) || `title "${progSketch().title}"`);

    // A song of four bars: C, E7#9, V7/V (D7), G7, its title by Rename.
    d.click("#progNewSong");
    await d.paint();
    d.click("#progRename");
    await d.paint();
    d.type("#progTitle", PASS_SONG);
    d.key("Enter", {}, $("progTitle"));
    await d.paint();
    await d.test(15, "Rename with Enter titles the song", () => progSketch().title === PASS_SONG || `title "${progSketch().title}"`);
    for (const [bar, typed] of [[0, "C"], [1, "E7#9"], [2, "V7/V"], [3, "G7"]]) {
        if (bar > 0) addProgBar(0);
        pickProgChord(0, bar, 0);
        setProgChord(readProgChord(typed));
        await d.paint();
    }
    await d.test(7, "typed chords read right: E7#9, and V7/V as D7 in C", () => {
        const names = progSketch().sections[0].bars.map(bar => MaestroHarmony.slotChord(bar[0])).join(" ").replace(/♯/g, "#");
        return names === "C E7#9 D7 G7" || `bars ${names}`;
    });
    // 49: a voicing written into bar 1 with ›.
    // Every voicing offered for common chords, on every instrument, can be written.
    {
        const keep = cons.settings.instrument;
        const refused = [];
        let offeredAll = 0;
        for (const instrument of Object.keys(MaestroMusic.INSTRUMENTS)) {
            const keyboard = instrument === "keyboard";
            const tuning = keyboard ? null : MaestroMusic.tuningsFor(instrument, cons.settings.own)[0];
            for (const name of ["C", "Am", "F", "G7", "D", "Em7", "Bb", "Cmaj7", "E7#9", "Fm6"]) {
                const list = keyboard ? MaestroHarmony.keyVoicings(name) : MaestroHarmony.chordShapes(name, tuning.pitches, MaestroMusic.INSTRUMENTS[instrument].frets);
                offeredAll += list.length;
                list.forEach((voicing, at) => {
                    if (!MaestroHarmony.isVoicing(progWrittenMidis(voicing.midis))) refused.push(`${instrument} ${name} ${at + 1}/${list.length}: ${voicing.midis.join(".")}`);
                });
            }
        }
        if (cons.settings.instrument !== keep) chooseConsInstrument(keep);
        d.check(49, `every voicing offered (${offeredAll}, ten chords on each instrument) can be written into the song`, !refused.length, `${refused.length} can't: ${refused.slice(0, 6).join("; ")}`);
    }
    d.click('#progNeckShow [data-neck="shapes"]');
    pickProgChord(0, 0, 0);
    await d.paint();
    const offered = progVoicingNow({ picked: true });
    d.click("#progVoicingNext");
    await d.paint();
    await d.test(49, "› writes the voicing into the song", () => Boolean(MaestroHarmony.slotVoicing(progSketch().sections[0].bars[0][0])) || `bar 1 is "${progSketch().sections[0].bars[0][0]}"; ${cons.settings.instrument}, neck ${prog.settings.neck}, offered ${offered ? `${offered.chosen + 1} of ${offered.count}` : "none"}`);
    // So the rest can be checked, a voicing that can be written is written directly.
    if (!MaestroHarmony.slotVoicing(progSketch().sections[0].bars[0][0])) {
        const now = progVoicingNow({ picked: true });
        const writable = progVoicings().choices[now.index].find((voicing, at) => at !== now.chosen && MaestroHarmony.isVoicing(voicing.midis));
        if (writable) setProgVoicing(now.entry, [...writable.midis]);
    }
    const voiced = progSketch().sections[0].bars[0][0];
    d.click("#progSave");
    const id = await d.until(() => passSongId(PASS_SONG), 5000, "the song saved").then(() => passSongId(PASS_SONG));
    const file = await d.readUntil(passSongFile(id), text => text.includes(PASS_SONG));
    await d.test(9, "Save writes the song to data\\charts\\<id>.chart", () => (file.includes(PASS_SONG) && /E7[#♯]9/.test(file)) || `file: ${file.slice(0, 160)}`);
    await d.test(49, "and its written voicing with it", () => file.includes(voiced.split("=")[1]) || "voicing not in the file");
    await d.test(15, "Saved turns back into a button on a change", () => {
        const saved = $("progSave").disabled || /Saved/.test($("progSave").textContent);
        return saved || `button "${$("progSave").textContent}"`;
    });

    // Save changes keeps the same file.
    const count = prog.songs.length;
    pickProgChord(0, 3, 0);
    setProgChord("G7sus4");
    await d.paint();
    const changed = !$("progSave").disabled && !/^Saved/.test($("progSave").textContent.trim());
    d.click("#progSave");
    const again = await d.readUntil(passSongFile(id), text => text.includes("G7sus4"));
    await d.test(9, "Save changes rewrites the same file, no new song", () => (again.includes("G7sus4") && prog.songs.length === count && prog.settings.song === id) || `songs ${count} -> ${prog.songs.length}, file has G7sus4: ${again.includes("G7sus4")}`);
    d.check(15, "Saved became a button after the change", changed, `button "${$("progSave").textContent}"`);

    // Save as a new song: another file; the first stays as it was.
    d.click("#progSaveCopy");
    await d.until(() => prog.songs.length === count + 1, 5000, "the copy saved").catch(() => false);
    const copy = prog.settings.song;
    // Renamed, so the two songs can be told apart after the restart.
    setProgTitle(`${PASS_SONG} copy`);
    d.click("#progSave");
    const copyFile = await d.readUntil(passSongFile(copy), text => text.includes(`${PASS_SONG} copy`));
    await d.test(15, "Save as a new song writes a second file, the sketch now that song", () => (copy !== id && copyFile.includes(PASS_SONG) && prog.songs.length === count + 1) || `copy ${copy}, songs ${prog.songs.length}`);

    // 52: Key with Move the chords: the written voicing moves with its chord.
    $("progMove").checked = true;
    $("progMove").dispatchEvent(new Event("change", { bubbles: true }));
    prog.settings.move = true;
    setProgRoot("D");
    await d.paint();
    const moved = progSketch().sections[0].bars[0][0];
    await d.test(52, "Move the chords carries a written voicing up a whole step", () => {
        const was = MaestroHarmony.slotVoicing(voiced), now = MaestroHarmony.slotVoicing(moved);
        if (!was || !now || MaestroHarmony.slotChord(moved) !== "D") return `bar 1 "${moved}"`;
        const pcs = list => list.map(midi => (midi + 120) % 12).sort((a, b) => a - b).join(",");
        return pcs(now) === pcs(was.map(midi => midi + 2)) || `${was} -> ${now}`;
    });
    d.click("#progSave");
    const movedFile = await d.readUntil(passSongFile(copy), text => text.includes(moved));
    await d.test(52, "a moved, voiced song saved reads back the same", () => {
        const read = MaestroHarmony.readChartText(movedFile);
        return (read && read.sections[0].bars[0][0] === moved) || `read ${read?.sections[0].bars[0][0]}`;
    });

    // Delete the copy: the file goes; Undo writes it again.
    const remove = document.querySelector(`#progSongs [data-song-delete="${copy}"]`);
    if (remove) d.click(remove);
    else deleteProgSong(copy);
    await d.until(() => !prog.songs.some(song => song.id === copy), 5000, "the copy deleted").catch(() => false);
    const gone = await d.readUntil(passSongFile(copy), text => text === "<missing>");
    await d.test(9, "Delete takes the song's file away", () => gone === "<missing>" || "still there");
    await d.test(9, "with Undo offered", () => /Deleted/.test(d.toastText()) || `toast "${d.toastText()}"`);
    await d.toastAction();
    const back = await d.readUntil(passSongFile(copy), text => text.includes(PASS_SONG));
    await d.test(9, "Undo brings the file back", () => back.includes(PASS_SONG) || "not back");

    // Leave the first song open, for phase 2.
    openProgSong(id);
    await d.paint();
    prog.settings.move = false;
    saveProgression();
}

async function passSongsKept(d) {
    const id = passSongId(PASS_SONG);
    await d.test(9, "after a restart the song is in Songs", () => Boolean(id) || "not listed");
    await d.test(7, "and the sketch is the song left open", () => (progSketch().title === PASS_SONG && prog.settings.song === id) || `sketch "${progSketch().title}"`);
    const song = prog.songs.find(each => each.id === id);
    const voiced = song?.chart.sections[0].bars[0][0] ?? "";
    await d.test(49, "the written voicing came back with it", () => Boolean(MaestroHarmony.slotVoicing(voiced)) || `bar 1 "${voiced}"`);
    prog.settings.neck = "shapes";
    pickProgChord(0, 0, 0);
    await d.paint();
    const now = progVoicingNow({ picked: true });
    await d.test(49, "and is the voicing shown and heard", () => (now && progWrittenMidis(now.voicing.midis).join(".") === MaestroHarmony.slotVoicing(voiced).join(".")) || `shown ${now?.voicing.midis}`);
    const heard = d.spy("startConsVoice", ([, midi]) => ({ midi }));
    const from = heard.length;
    strumProgChord(progChosen());
    await d.wait(300);
    const notes = heard.slice(from).map(each => each.midi).sort((a, b) => a - b).join(".");
    await d.test(50, "clicking the chord sounds its written voicing", () => notes === [...MaestroHarmony.slotVoicing(voiced)].sort((a, b) => a - b).join(".") || `heard ${notes}`);
    // The neck: shorter at 2540 wide, all of it in a narrow window.
    const frets = () => document.querySelectorAll("#consNeck [data-midi], #consKeyboard [data-midi]").length;
    const wide = frets();
    await d.resize(1600, 1000);
    await d.wait(500);
    const narrow = frets();
    await d.resize(2540, 1224);
    d.check(7, "the neck is redrawn on resize (frets drawn at 2540 and 1600)", wide > 0 && narrow > 0, `${wide} at 2540, ${narrow} at 1600`);
    // 15: the metronome's bar on one line at 2540.
    await d.capture("progressions-2540");
    const bar = document.querySelector("#conservatory .metro-bar, #metroBar");
    if (bar) {
        // One line: every part overlaps every other vertically.
        const boxes = [...bar.children].filter(child => d.visible(child)).map(child => child.getBoundingClientRect());
        const lowestTop = Math.max(...boxes.map(box => box.top)), highestBottom = Math.min(...boxes.map(box => box.bottom));
        d.check(15, "the metronome's bar is on one line at 2540", lowestTop < highestBottom, `parts from ${Math.round(Math.min(...boxes.map(box => box.top)))} to ${Math.round(Math.max(...boxes.map(box => box.bottom)))}`);
    } else d.check(15, "the metronome's bar is on one line at 2540", "no metronome bar found");
}
