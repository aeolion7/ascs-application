// Counterpoint (2.5.0): cantus firmi, the species checker, four-part chords,
// figures, analysis and checker, and exercises as kept.
(() => {
    // 2.11.0: the checkers wrapped, so the last test can tell that every rule
    // in the catalogue was reported by some test here, and by no other name.
    const reported = new Set();
    const seen = list => {
        list.forEach(each => reported.add(each.rule));
        return list;
    };
    const M = globalThis.MaestroCounterpoint;
    const C = { ...M, check: e => seen(M.check(e)), checkSpecies: e => seen(M.checkSpecies(e)), checkCantus: e => seen(M.checkCantus(e)), checkFourPart: e => seen(M.checkFourPart(e)) };
    const N = globalThis.MaestroNotation;
    const { check, equal } = globalThis.TestHarness;
    const sharp = String.fromCodePoint(0x266F), flat = String.fromCodePoint(0x266D);
    const dim = String.fromCodePoint(0x00B0), halfDim = String.fromCodePoint(0x00F8);
    const P = text => N.parsePitch(text);
    // A seeded random, so generated exercises are the same on every run.
    const seeded = seed => () => {
        seed = (seed + 0x6D2B79F5) | 0;
        let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    const rules = (list, level = null) => list.filter(each => !level || each.level === level).map(each => each.rule);
    const has = (list, rule, bar = null) => list.some(each => each.rule === rule && (bar === null || each.bar === bar));

    // ---- Cantus firmi
    equal("cantus: Fux's six, one a mode", C.FUX.map(cantus => cantus.mode).join(), "dorian,phrygian,lydian,mixolydian,aeolian,ionian");
    for (const cantus of C.FUX) {
        const notes = C.fuxNotes(cantus);
        const key = { fifths: N.keyFifths(cantus.final, cantus.mode), mode: cantus.mode };
        check(`cantus: ${cantus.label} is read`, notes.every(Boolean));
        const problems = C.cantusProblems(notes, key);
        check(`cantus: ${cantus.label} begins and ends on its final, the second degree before`, !["opening", "close", "approach", "penult", "leading"].some(rule => problems.includes(rule)));
        check(`cantus: ${cantus.label} has no forbidden leap or repeat`, !["leap", "sixth", "augmented", "repeat"].some(rule => problems.includes(rule)));
        const own = C.cantusExercise({ mode: cantus.mode, final: cantus.final, pitches: notes });
        equal(`cantus: ${cantus.label}, written as one's own, has no errors`, rules(C.checkCantus(own), "error").join(), "");
    }
    equal("chant: four phrases, each with its page", C.CHANT.map(each => each.source.replace(/\D/g, "")).join(), "256,224,224,575");
    for (const chant of C.CHANT) {
        const notes = C.fuxNotes(chant);
        check(`chant: ${chant.label} is read`, notes.every(Boolean) && notes.length >= 10);
        const own = C.cantusExercise({ mode: chant.mode, final: chant.final, pitches: notes });
        equal(`chant: ${chant.label} keeps every rule of a cantus`, C.checkCantus(own).filter(each => each.level !== "info").map(each => each.text).join(" | "), "");
    }
    const dorian = { fifths: 0, mode: "dorian" };
    for (const seed of [1, 2, 3, 4, 5]) {
        const made = C.makeCantus({ fifths: -1, mode: "major" }, 10, seeded(seed));
        equal(`cantus: a made one keeps every rule (seed ${seed})`, C.cantusProblems(made, { fifths: -1, mode: "major" }).join(), "");
    }
    check("cantus: a repeated note is a problem", C.cantusProblems(["D4", "E4", "E4", "F4", "E4", "D4"].map(P), dorian).includes("repeat"));
    check("cantus: a leap of a seventh is a problem", C.cantusProblems(["D4", "C5", "B4", "A4", "E4", "D4"].map(P), dorian).includes("leap"));

    // ---- Cantus firmi of one's own
    const blankCantus = C.cantusExercise({ mode: "dorian", final: "D", clef: "treble", length: 8 });
    equal("own cantus: eight whole notes to write on one staff", N.voicesOf(blankCantus.score).map(voice => `${voice.clef}:${voice.notes.map(note => `${note.p ? "x" : "_"}${note.d}`).join("")}`).join(), `treble:${"_w".repeat(8)}`);
    check("own cantus: nothing given", blankCantus.given === -1 && blankCantus.kind === "cantus");
    equal("own cantus: a blank one only says what's left", rules(C.checkCantus(blankCantus)).join(), "unfinished");
    equal("own cantus: an unknown mode", C.cantusExercise({ mode: "locrian", final: "B" }), null);
    equal("own cantus: too short", C.cantusExercise({ mode: "dorian", final: "D", length: 3 }), null);
    equal("own cantus: an alto clef", C.cantusExercise({ mode: "dorian", final: "D", clef: "alto" }), null);
    check("own cantus: a mode's finals have five accidentals at most", C.cantusFinals("lydian").every(final => Math.abs(N.keyFifths(final, "lydian")) <= 5) && C.cantusFinals("dorian").includes("D") && C.cantusFinals("phrygian").includes(`C${sharp}`) && !C.cantusFinals("lydian").includes(`F${sharp}`));
    const writeCantus = (names, mode = "dorian", final = "D") => C.cantusExercise({ mode, final, pitches: names.map(P) });
    const cantusRules = (names, mode, final) => rules(C.checkCantus(writeCantus(names, mode, final)));
    const sound = ["D4", "F4", "E4", "G4", "A4", "C5", "B4", "A4", "F4", "E4", "D4"];
    equal("own cantus: a sound one breaks no rule", C.checkCantus(writeCantus(sound)).filter(each => each.level !== "info").map(each => each.text).join(" | "), "");
    check("own cantus: beginning off the final", has(C.checkCantus(writeCantus(["E4", ...sound.slice(1)])), "opening", 1));
    check("own cantus: ending off the final", cantusRules([...sound.slice(0, -1), "F4"]).includes("close"));
    check("own cantus: a leap into the final", cantusRules([...sound.slice(0, -2), "A4", "D4"]).includes("approach"));
    check("own cantus: the leading tone left low in dorian", cantusRules([...sound.slice(0, -2), "C4", "D4"]).includes("leading"));
    equal("own cantus: the leading tone raised in dorian", cantusRules([...sound.slice(0, -2), "C#4", "D4"]).filter(rule => ["leading", "approach", "penult", "mode", "inflection"].includes(rule)).join(), "");
    check("own cantus: phrygian reached from below", cantusRules(["E4", "G4", "F4", "A4", "G4", "C5", "B4", "A4", "G4", "D4", "E4"], "phrygian", "E").includes("penult"));
    check("own cantus: a repeated note", cantusRules(["D4", "F4", "F4", "G4", "A4", "G4", "F4", "E4", "D4"]).includes("repeat"));
    check("own cantus: a tritone outlined, F up to B", has(C.checkCantus(writeCantus(["D4", "A4", "G4", "F4", "G4", "A4", "B4", "A4", "G4", "F4", "E4", "D4"])), "tritone", 7));
    check("own cantus: a run from D to B outlines a sixth, not a tritone", !cantusRules(["D4", "F4", "G4", "A4", "B4", "A4", "G4", "F4", "E4", "D4"]).includes("tritone"));
    check("own cantus: the same figure twice", cantusRules(["D4", "F4", "E4", "G4", "F4", "A4", "G4", "F4", "E4", "D4"]).includes("sequence"));
    check("own cantus: a scale isn't a figure repeated", !cantusRules(["D4", "E4", "F4", "G4", "A4", "G4", "F4", "E4", "D4"]).includes("sequence"));
    check("own cantus: a high point twice", cantusRules(["D4", "A4", "G4", "A4", "F4", "E4", "D4"]).includes("climax"));
    check("own cantus: the high point first", cantusRules(["D5", "C5", "A4", "B4", "G4", "F4", "E4", "D4"], "dorian", "D").includes("climax"));
    check("own cantus: wider than a tenth", cantusRules(["D4", "E4", "F4", "A4", "C5", "E5", "G5", "F5", "E5", "D5", "C5", "A4", "F4", "E4", "D4"]).includes("range"));
    check("own cantus: an F sharp in the middle is a raised note out of place", cantusRules(["D4", "E4", "F#4", "G4", "A4", "G4", "F4", "E4", "D4"]).includes("inflection") || cantusRules(["D4", "E4", "F#4", "G4", "A4", "G4", "F4", "E4", "D4"]).includes("mode"));
    check("own cantus: every move a step is suggested a leap", cantusRules(["D4", "E4", "F4", "G4", "A4", "G4", "F4", "E4", "D4"]).includes("stepwise"));
    equal("own cantus: the degrees under the staff, the leading tone raised", C.analysisLine(writeCantus([...sound.slice(0, -2), "C#4", "D4"])).map(each => each.text).join(" "), `1 3 2 4 5 7 6 5 3 ${sharp}7 1`);
    // Suggestions as it's written.
    const partly = names => C.checkCantus(names.reduce((done, name, index) => C.setNote(done, 0, index, name ? P(name) : null), C.cantusExercise({ mode: "dorian", final: "D", length: 10 })));
    const suggestions = list => list.filter(each => each.rule === "suggest");
    check("own cantus: after a leap up, a step down is suggested at the next note", suggestions(partly(["D4", "A4"])).some(each => each.text === "After the leap up, step down." && each.at[0].index === 2));
    check("own cantus: with two notes left, the close is suggested", suggestions(partly(["D4", "F4", "E4", "G4", "A4", "C5", "B4", "A4"])).some(each => each.text === `To close: E4 then D4, or C${sharp}4 then D4.`.replace(/4/g, "") && each.at[0].index === 8));
    check("own cantus: past the middle and no higher than the start, a high point is suggested", suggestions(partly(["D4", "C4", "B3", "C4", "A3", null])).some(each => each.text === "Rise to a high point before the close."));
    // Kept, read back, and taken by a species exercise once whole.
    const keptCantus = C.readExercise(C.exerciseText(writeCantus(sound)));
    check("own cantus: kept and read back", keptCantus && keptCantus.kind === "cantus" && C.exerciseText(keptCantus) === C.exerciseText(writeCantus(sound)));
    check("own cantus: its kind line", C.exerciseText(blankCantus).split("\n")[2] === "kind\tcantus\t-\t-");
    equal("own cantus: a second voice isn't read", C.readExercise(`${C.exerciseText(blankCantus)}voice\t2\tbass\twritten\tMore\t22w`), null);
    equal("own cantus: half notes aren't read", C.readExercise(C.exerciseText(blankCantus).replace("rw rw", "rh rh")), null);
    equal("own cantus: a blank one isn't a cantus to use yet", C.cantusOf(blankCantus), null);
    const taken = C.cantusOf(writeCantus(sound));
    const againstIt = C.speciesExercise({ species: 2, cantus: taken.pitches, cantusBelow: false, mode: taken.mode, final: taken.final });
    equal("own cantus: a species exercise takes it whole", N.voicesOf(againstIt.score)[0].notes.map(note => N.pitchLetterName(note.p)).join(" "), sound.map(name => N.pitchLetterName(P(name))).join(" "));
    equal("own cantus: cleared, it's blank again", rules(C.checkCantus(C.clearWritten(writeCantus(sound)))).join(), "unfinished");

    // ---- Species exercises
    const fux = C.fuxNotes(C.FUX[0]);
    const first = C.speciesExercise({ species: 1, cantus: fux, cantusBelow: true, mode: "dorian", final: "D" });
    // Clefs (2.7.0): chosen a staff at a time, the notes as they were.
    const altoFirst = C.withClef(first, 0, "alto");
    equal("clef: the upper staff's changed, the lower's not", altoFirst.score.staves.map(staff => staff.clef).join(), "alto,bass");
    check("clef: the notes stay", JSON.stringify(altoFirst.score.staves.map(staff => staff.voices)) === JSON.stringify(first.score.staves.map(staff => staff.voices)));
    check("clef: kept and read back", C.exerciseText(C.readExercise(C.exerciseText(C.withClef(altoFirst, 1, "tenor")))) === C.exerciseText(C.withClef(altoFirst, 1, "tenor")));
    check("clef: one with an 8 under it, or a staff that isn't there, changes nothing", C.withClef(first, 0, "treble8") === first && C.withClef(first, 2, "alto") === first);
    equal("clef: one with an 8 under it isn't read", C.readExercise(C.exerciseText(first).replace("\ttreble\t", "\ttreble8\t")), null);
    equal("species: the cantus below sits around D3", N.pitchName(N.voicesOf(first.score)[1].notes[0].p), "D3");
    equal("species: the counterpoint is above, a whole note to write in each bar", N.voicesOf(first.score)[0].notes.map(note => `${note.p ? "x" : "_"}${note.d}`).join(""), "_w".repeat(11));
    equal("species: given is the cantus", first.given, 1);
    const blankProblems = C.checkSpecies(first);
    equal("species: a blank exercise only says what's left", rules(blankProblems).join(), "unfinished");
    check("species: eleven notes to write", blankProblems[0].text.startsWith("11 notes"));
    const fill = (exercise, names) => names.reduce((done, text, index) => C.setNote(done, 1 - done.given, index, text ? P(text) : null), exercise);
    const good = ["A3", "D4", "C4", "D4", "B3", "A3", "C4", "E4", "D4", "C#4", "D4"];
    const firstGood = fill(first, good);
    equal("species: a good first species has no problems", C.checkSpecies(firstGood).map(each => each.text).join(" | "), "");
    const variant = changes => fill(first, good.map((text, index) => changes[index] ?? text));
    check("species: parallel fifths", has(C.checkSpecies(variant({ 1: "C4" })), "parallel", 2));
    check("species: a seventh against the cantus", has(C.checkSpecies(variant({ 2: "D4" })), "consonant", 3));
    check("species: beginning on a tenth", has(C.checkSpecies(variant({ 0: "F4" })), "opening", 1));
    check("species: the leading tone left unraised", has(C.checkSpecies(variant({ 9: "C4" })), "leading", 10));
    check("species: hidden fifths, the upper voice leaping", has(C.checkSpecies(variant({ 3: "B3", 4: "D4" })), "hidden", 5));
    check("species: a leap of a major sixth", has(C.checkSpecies(variant({ 2: "B4" })), "sixth", 3));
    check("species: G sharp is outside D dorian here", has(C.checkSpecies(variant({ 4: "G#3" })), "mode", 5));
    check("species: ending on a third", has(C.checkSpecies(variant({ 10: "F4" })), "close", 11));
    const below = fill(C.speciesExercise({ species: 1, cantus: fux, cantusBelow: false, mode: "dorian", final: "D" }), ["G3"]);
    check("species: a fifth below the cantus is no opening", has(C.checkSpecies(below), "opening", 1));

    // Second species: a dissonance on the weak beat passes by step.
    const short = ["D4", "F4", "E4", "D4"].map(P);
    const second = C.speciesExercise({ species: 2, cantus: short, cantusBelow: true, mode: "dorian", final: "D" });
    equal("second species: a rest, then halves, then a whole note", N.voicesOf(second.score)[0].notes.map(note => note.d).join(""), "hhhhhhw");
    const passing = fill(second, [null, "D4", "A3", "B3", "C4", "C#4", "D4"]);
    check("second species: B against F passes from A to C", !has(C.checkSpecies(passing), "weakBeat", 2));
    const turning = fill(second, [null, "D4", "A3", "B3", "A3", "C#4", "D4"]);
    check("second species: but turning back to A is a fault", has(C.checkSpecies(turning), "weakBeat", 2));
    check("second species: a dissonance on the downbeat", has(C.checkSpecies(fill(second, [null, "D4", "B3", "A3", "C4", "C#4", "D4"])), "strongBeat", 2));

    // Fourth species: a 7-6 suspension, then one that rises.
    const fourth = C.speciesExercise({ species: 4, cantus: short, cantusBelow: true, mode: "dorian", final: "D" });
    const suspended = fill(fourth, [null, "A3", "A3", "D4", "D4", "C#4", "D4"]);
    equal("fourth species: notes carried over the bar line are tied", N.voicesOf(suspended.score)[0].notes.map(note => (note.tie ? "~" : "-")).join(""), "-~-~---");
    equal("fourth species: a resolved 7-6 has no errors", C.checkSpecies(suspended).filter(each => each.level === "error").map(each => each.text).join(" | "), "");
    check("fourth species: a suspension that rises", has(C.checkSpecies(fill(fourth, [null, "A3", "A3", "D4", "D4", "E4", "D4"])), "suspension", 3));
    // 2.11.0: a note not tied on breaks the syncopation; its bar is second species.
    const unsyncopated = C.checkSpecies(fill(fourth, [null, "A3", "A3", "B3", "C4", "C#4", "D4"]));
    check("fourth species: untied, a dissonance passing by step is no fault", !has(unsyncopated, "weakBeat", 2));
    const brokenLeap = C.checkSpecies(fill(fourth, [null, "A3", "A3", "B3", "G3", "C#4", "D4"])).filter(each => each.rule === "weakBeat" && each.bar === 2);
    check("fourth species: untied, one that leaps away is a fault, and no tie is named", brokenLeap.length === 1 && !brokenLeap[0].text.includes("tie") && brokenLeap[0].text.includes("pass by step"));

    // Fifth species: bar rhythms, and eighths in pairs by step.
    let fifth = C.speciesExercise({ species: 5, cantus: short, cantusBelow: true, mode: "dorian", final: "D" });
    fifth = C.setBarRhythm(fifth, 1, C.FIFTH_BARS[6]);
    equal("fifth species: a bar's rhythm changes", N.voicesOf(fifth.score)[0].notes.slice(3, 7).map(note => note.d).join(""), "qeeh");
    equal("fifth species: the last bar stays a whole note", C.setBarRhythm(fifth, 3, C.FIFTH_BARS[1]), fifth);
    check("fifth species: whole to eighth only, no dotted eighth (2.6.0)", ["s", "t", "f", "e."].every(code => C.setNoteLength(fifth, 0, code) === null) && !C.codesFor(fifth).includes("s") && C.codesFor(C.melodyExercise({ tonic: "C" })).includes("f"));
    check("fifth species: a file with a dotted eighth and a sixteenth isn't read", C.exerciseText(fifth).includes("re re") && C.readExercise(C.exerciseText(fifth)) !== null && C.readExercise(C.exerciseText(fifth).replace("re re", "re. rs")) === null);
    check("fifth species: a note's length changes in its bar, but not in the last", C.setNoteLength(fifth, 0, "w") !== null && C.setNoteLength(fifth, N.voicesOf(fifth.score)[0].notes.length - 1, "h") === null);
    check("other species: their rhythm is given", C.rhythmBars(C.speciesExercise({ species: 2, cantus: short, cantusBelow: true, mode: "dorian", final: "D" })) === 0 && C.setNoteLength(C.speciesExercise({ species: 2, cantus: short, cantusBelow: true, mode: "dorian", final: "D" }), 0, "w") === null);
    const notes5 = N.voicesOf(fifth.score)[0].notes.length;
    equal("fifth species: notes to write after the change", notes5, 11);
    const leaping = fill(fifth, [null, "D4", "C4", "D4", "A3", "C4", "D4", "C4", "B3", "C#4", "D4"]);
    check("fifth species: eighths that leap are a fault", has(C.checkSpecies(leaping), "eighths", 2));
    const stepping = fill(fifth, [null, "D4", "C4", "D4", "C4", "B3", "A3", "C4", "B3", "C#4", "D4"]);
    check("fifth species: eighths moving by step pass", !has(C.checkSpecies(stepping), "eighths"));

    // Clearing an exercise: the written voices emptied, the given one kept.
    const fresh5 = C.speciesExercise({ species: 5, cantus: short, cantusBelow: true, mode: "dorian", final: "D" });
    equal("clear: the fifth species' rhythm and notes begin again", C.exerciseText(C.clearWritten(stepping)), C.exerciseText(fresh5));
    equal("clear: the cantus is kept", N.voicesOf(C.clearWritten(stepping).score)[1].notes.map(note => N.pitchName(note.p)).join(" "), N.voicesOf(stepping.score)[1].notes.map(note => N.pitchName(note.p)).join(" "));
    equal("clear: nothing to clear is the same exercise", C.clearWritten(fresh5), fresh5);
    equal("clear: a rhythm alone changed is cleared", C.exerciseText(C.clearWritten(fifth)), C.exerciseText(fresh5));

    // ---- Four-part chords
    const cMajor = { fifths: 0, mode: "major" }, aMinor = { fifths: 0, mode: "minor" };
    const tones = (text, key) => C.chordFromNumeral(text, key).tones.map(tone => N.pitchLetterName(N.pitch(tone.letter, tone.alter))).join(" ");
    equal("chord: V65 in C", tones("V65", cMajor), "G B D F");
    equal("chord: its bass is B", N.pitchLetterName(N.pitch(C.chordFromNumeral("V65", cMajor).bass.letter, C.chordFromNumeral("V65", cMajor).bass.alter)), "B");
    equal("chord: V in A minor raises its third", tones("V", aMinor), `E G${sharp} B`);
    equal("chord: viio7 in A minor", tones("viio7", aMinor), `G${sharp} B D F`);
    equal("chord: III in A minor keeps G natural", tones("III", aMinor), "C E G");
    equal("chord: V/V in C", tones("V/V", cMajor), `D F${sharp} A`);
    equal("chord: V7/V in B flat", tones("V7/V", { fifths: -2, mode: "major" }), `C E G B${flat}`);
    equal("chord: not a numeral", C.chordFromNumeral("X7", cMajor), null);
    equal("figures: V in minor shows the raised third alone", C.figuresFor(C.chordFromNumeral("V", aMinor), aMinor).join(" "), sharp);
    equal("figures: V7 in minor", C.figuresFor(C.chordFromNumeral("V7", aMinor), aMinor).join(" "), `7 ${sharp}`);
    equal("figures: V65 in C", C.figuresFor(C.chordFromNumeral("V65", cMajor), cMajor).join(" "), "6 5");
    equal("figures: V6 in minor, its raised note in the bass", C.figuresFor(C.chordFromNumeral("V6", aMinor), aMinor).join(" "), "6");
    equal("figures: V42 in C", C.figuresFor(C.chordFromNumeral("V42", cMajor), cMajor).join(" "), "4 2");
    equal("numeral: shown with its signs", C.numeralText("viio65"), `vii${dim}65`);
    equal("numeral: half-diminished", C.numeralText("iih7"), `ii${halfDim}7`);
    equal("numeral: its parts", JSON.stringify(C.numeralParts("V43/V")), JSON.stringify({ numeral: "V", figures: ["4", "3"], target: "/V" }));
    const read = (names, key) => C.analyze(names.map(P), key)?.numeral ?? null;
    equal("analysis: C E G C is I", read(["C5", "G4", "E4", "C3"], cMajor), "I");
    equal("analysis: G over B is V6", read(["G4", "D4", "G3", "B2"], cMajor), "V6");
    equal("analysis: G7 over F is V42", read(["D5", "B4", "G4", "F3"], cMajor), "V42");
    equal("analysis: G7 without its fifth is V7", read(["F5", "B4", "G3", "G2"], cMajor), "V7");
    equal("analysis: E G sharp B in A minor is V", read(["B4", "G#4", "E4", "E3"], aMinor), "V");
    equal("analysis: D F sharp A in C is V/V", read(["A4", "F#4", "D4", "D3"], cMajor), "V/V");
    equal("analysis: not a chord", read(["C5", "D4", "E4", "F3"], cMajor), null);

    // ---- Four-part checking
    const satb = C.fourPartExercise({ form: "numerals", tonic: "C", mode: "major", progression: ["I", "IV", "V", "I"] });
    equal("four parts: a half note a chord, the last a whole note when it begins a bar", N.voicesOf(satb.score)[0].notes.map(note => note.d).join(""), "hhhh");
    equal("four parts: numerals give no voice", satb.given, -1);
    const write = (exercise, parts) => parts.reduce((done, line, voice) => line.reduce((each, text, index) => C.setNote(each, voice, index, text ? P(text) : null), done), exercise);
    const goodParts = [["C5", "C5", "G4", "G4"], ["E4", "F4", "D4", "E4"], ["G3", "A3", "B3", "C4"], ["C3", "F3", "G3", "C3"]];
    const written = write(satb, goodParts);
    equal("four parts: a good I IV V I has no problems", C.checkFourPart(written).map(each => each.text).join(" | "), "");
    equal("four parts: its analysis", C.analysisLine(written).map(each => each.text).join(" "), "I IV V I");
    const changed = changes => write(satb, goodParts.map((line, voice) => line.map((text, index) => changes[`${voice}:${index}`] ?? text)));
    check("four parts: parallel fifths, tenor and bass", C.checkFourPart(changed({ "2:1": "C4" })).some(each => each.rule === "parallel" && each.text.includes("tenor and bass")));
    check("four parts: a doubled leading tone", has(C.checkFourPart(changed({ "0:2": "B4" })), "doubled", 2));
    check("four parts: the leading tone in the soprano falls", has(C.checkFourPart(changed({ "0:2": "B4" })), "leadingTone", 2));
    check("four parts: not the chord asked for", has(C.checkFourPart(changed({ "1:1": "D4" })), "chord", 1));
    check("four parts: the alto above the soprano", has(C.checkFourPart(changed({ "1:0": "D5" })), "crossing", 1));
    check("four parts: the tenor out of its range", has(C.checkFourPart(changed({ "2:3": "C5" })), "voiceRange", 2));
    check("four parts: soprano and alto more than an octave apart", has(C.checkFourPart(changed({ "1:0": "B3" })), "spacing", 1));
    check("four parts: the wrong inversion", has(C.checkFourPart(changed({ "3:2": "B2" })), "inversion", 2));
    const sevenths = write(C.fourPartExercise({ form: "numerals", tonic: "C", mode: "major", progression: ["V7", "I"] }), [["F4", "E4"], ["D4", "C4"], ["B3", "C4"], ["G2", "C3"]]);
    equal("four parts: a seventh falling by step", rules(C.checkFourPart(sevenths), "error").join(), "");
    const unresolved = write(C.fourPartExercise({ form: "numerals", tonic: "C", mode: "major", progression: ["V7", "I"] }), [["F4", "G4"], ["D4", "E4"], ["B3", "C4"], ["G2", "C3"]]);
    check("four parts: a seventh rising", has(C.checkFourPart(unresolved), "seventh"));

    // The three forms.
    const figured = C.fourPartExercise({ form: "figured", tonic: "A", mode: "minor", progression: ["i", "iv", "V7", "i"], random: seeded(7) });
    const bass = N.voicesOf(figured.score)[3].notes;
    check("figured bass: the bass is given, the rest to write", figured.given === 3 && bass.every(note => note.p) && N.voicesOf(figured.score).slice(0, 3).every(voice => voice.notes.every(note => !note.p)));
    equal("figured bass: its notes", bass.map(note => N.pitchLetterName(note.p)).join(" "), "A D E A");
    check("figured bass: in its range", bass.every(note => N.midiOf(note.p) >= 40 && N.midiOf(note.p) <= 60));
    equal("figured bass: the figures", C.figuredBass(figured).map(list => list.join(".")).join(" | "), ` |  | 7.${sharp} | `);
    const soprano = C.fourPartExercise({ form: "soprano", tonic: "G", mode: "major", progression: ["I", "IV", "V7", "I"], random: seeded(3) });
    const line = N.voicesOf(soprano.score)[0].notes;
    check("soprano: given, each note in its chord", soprano.given === 0 && line.every((note, index) => C.chordFromNumeral(soprano.numerals[index], soprano.score.key).pcs.includes(N.midiOf(note.p) % 12)));
    equal("soprano: it ends on the tonic", N.pitchLetterName(line.at(-1).p), "G");
    check("soprano: it moves no more than a fourth at a time", line.every((note, index) => index === 0 || Math.abs(N.midiOf(note.p) - N.midiOf(line[index - 1].p)) <= 5));
    check("soprano: its chords are the student's, so none is asked for", !has(C.checkFourPart(soprano), "chord") || C.checkFourPart(soprano).every(each => each.rule !== "inversion"));
    equal("four parts: an unknown form", C.fourPartExercise({ form: "chorale" }), null);
    const given = C.setNote(figured, 3, 0, P("C3"));
    equal("four parts: the given voice can't be changed", given, figured);
    const upper = C.setNote(C.setNote(figured, 0, 0, P("E5")), 2, 1, P("A3"));
    equal("clear: four parts' written voices empty, the figured bass kept", C.exerciseText(C.clearWritten(upper)), C.exerciseText(figured));

    // ---- Exercises as kept
    const roundTrip = exercise => C.readExercise(C.exerciseText(exercise));
    for (const [label, exercise] of [["species", suspended], ["figured bass", figured], ["soprano", soprano], ["numerals", written], ["blank", first]]) {
        const back = roundTrip(exercise);
        check(`kept: ${label} reads back`, back !== null);
        equal(`kept: ${label} reads back the same`, back && C.exerciseText(back), C.exerciseText(exercise));
    }
    const text = C.exerciseText(suspended);
    equal("kept: begins with its header", text.split("\n")[0], C.HEADER);
    check("kept: a note's form", text.includes("31~") || /\b\d+h~/.test(text));
    const broken = (from, to) => C.readExercise(text.replace(from, to));
    equal("kept: another header is refused", broken(C.HEADER, "Maestro exercise 2"), null);
    equal("kept: a note that isn't one is refused", broken(/\t(r[whqe]) /, "\tzz "), null);
    equal("kept: a sixth species is refused", broken("kind\tspecies\t4", "kind\tspecies\t6"), null);
    equal("kept: two given voices are refused", broken("written", "given"), null);
    equal("kept: a numeral that isn't one is refused", C.readExercise(C.exerciseText(written).replace("numerals\tI IV V I", "numerals\tI IV X I")), null);
    // Two chords last a bar, the voices two: since 2.11.0 three chords would fit (the last a whole note split in two).
    equal("kept: numerals and chords must agree", C.readExercise(C.exerciseText(written).replace("numerals\tI IV V I", "numerals\tI IV")), null);
    equal("kept: nothing at all", C.readExercise(""), null);
    const titled = C.readExercise(text.replace(/^(.*)\n(.*)\n/, `$1\nA ${String.fromCharCode(1)}title\n`));
    equal("kept: a title's control characters become spaces", titled?.title, "A title");

    // ---- Model answers (2.6.0): every voice to write, written so the checker finds no error.
    const errorsIn = exercise => C.check(exercise).filter(each => each.level === "error").map(each => each.rule);
    const unwrittenIn = exercise => C.check(exercise).some(each => each.rule === "unfinished");
    let speciesModels = 0, speciesTried = 0;
    for (const cantus of [...C.FUX, ...C.CHANT]) for (let species = 1; species <= 5; species++) for (const below of [true, false]) {
        const exercise = C.speciesExercise({ species, cantus: C.fuxNotes(cantus), cantusBelow: below, mode: cantus.mode, final: cantus.final });
        const model = C.modelAnswer(exercise, { random: seeded(species * 7 + (below ? 1 : 2)) });
        speciesTried += 1;
        if (model && !errorsIn(model).length && !unwrittenIn(model)) speciesModels += 1;
        else check(`model: ${cantus.label}, species ${species}, cantus ${below ? "below" : "above"}`, false);
    }
    equal("model: every Fux and chant cantus, all five species, above and below, answered without an error", speciesModels, speciesTried);
    const modelLine = C.modelAnswer(suspended, { random: seeded(4) });
    check("model: the given cantus is kept", modelLine && JSON.stringify(N.voicesOf(modelLine.score)[suspended.given]) === JSON.stringify(N.voicesOf(suspended.score)[suspended.given]));
    let partsModels = 0, partsTried = 0;
    for (const mode of ["major", "minor"]) for (const progression of C.PROGRESSIONS[mode]) for (const form of C.FORMS) {
        const exercise = C.fourPartExercise({ form, tonic: C.FOURPART_KEYS[mode][partsTried % C.FOURPART_KEYS[mode].length], mode, progression, random: seeded(partsTried + 1) });
        const model = C.modelAnswer(exercise, { random: seeded(partsTried + 3) });
        partsTried += 1;
        if (model && !errorsIn(model).length && !unwrittenIn(model)) partsModels += 1;
        else check(`model: ${mode} ${progression.join(" ")} (${form})`, false);
    }
    equal("model: every progression in four parts, in each form, answered without an error", partsModels, partsTried);
    // ---- 2.16.0: every key, for four parts and a cantus made to the rules.
    const sh = String.fromCodePoint(0x266F), fl = String.fromCodePoint(0x266D), dsh = String.fromCodePoint(0x1D12A);
    for (const mode of ["major", "minor"]) {
        const signatures = C.FOURPART_KEYS[mode].map(tonic => N.keyFifths(tonic, mode));
        check(`keys: 15 ${mode} keys, each signature once`, signatures.length === 15 && new Set(signatures).size === 15 && signatures.every(each => each !== null));
    }
    const toneNames = (numeral, tonic, mode) => C.chordFromNumeral(numeral, { fifths: N.keyFifths(tonic, mode), mode })?.tones.map(tone => N.pitchLetterName(N.pitch(tone.letter, tone.alter))).join(" ") ?? null;
    equal("keys: A-sharp minor's dominant, its leading tone a double sharp", toneNames("V", `A${sh}`, "minor"), `E${sh} G${dsh} B${sh}`);
    equal("keys: A-flat minor's dominant seventh, its leading tone a natural", toneNames("V7", `A${fl}`, "minor"), `E${fl} G B${fl} D${fl}`);
    equal("keys: V/V in C-sharp major, spelled in G-sharp major: D-sharp, F double sharp, A-sharp", toneNames("V/V", `C${sh}`, "major"), `D${sh} F${dsh} A${sh}`);
    equal("keys: viio7/V in C-sharp major, a double-sharp leading tone", toneNames("viio7/V", `C${sh}`, "major")?.split(" ")[0], `F${dsh}`);
    equal("keys: V7/V in C-flat major, spelled in G-flat major", toneNames("V7/V", `C${fl}`, "major"), `D${fl} F A${fl} C${fl}`);
    equal("keys: a chord past a double sharp isn't written", toneNames("V/vii", `A${sh}`, "minor"), null);
    let keysAnswered = 0, keysTried = 0;
    for (const mode of ["major", "minor"]) for (const tonic of C.FOURPART_KEYS[mode]) for (const form of ["numerals", "soprano"]) {
        const progression = mode === "major" ? ["I", "ii6", "V/V", "V", "I"] : ["i", "iio6", "V7", "VI", "iv", "V", "i"];
        const exercise = C.fourPartExercise({ form, tonic, mode, progression, random: seeded(keysTried + 41) });
        const model = exercise && C.modelAnswer(exercise, { random: seeded(keysTried + 43) });
        keysTried += 1;
        if (model && !errorsIn(model).length && !unwrittenIn(model) && model.score.key.fifths === N.keyFifths(tonic, mode)) keysAnswered += 1;
        else check(`keys: ${tonic} ${mode} (${form}) answered`, false);
    }
    equal("keys: in every key, a progression in four parts answered without an error", keysAnswered, keysTried);
    let cantusMade = 0;
    for (const mode of ["major", "minor"]) for (const tonic of C.FOURPART_KEYS[mode]) {
        const key = { fifths: N.keyFifths(tonic, mode), mode };
        const line = C.makeCantus(key, 10, seeded(cantusMade + 5));
        if (line.length === 10 && !C.cantusProblems(line, key).length && line.every(p => C.allowedAlter(key, p))) cantusMade += 1;
        else check(`keys: a cantus made in ${tonic} ${mode}`, false);
    }
    equal("keys: a cantus made to the rules in every key", cantusMade, 30);
    const givenBass = C.modelAnswer(figured, { random: seeded(2) });
    check("model: a figured bass is kept", givenBass && JSON.stringify(N.voicesOf(givenBass.score)[3]) === JSON.stringify(N.voicesOf(figured.score)[3]));
    equal("model: a cantus firmus of one's own has none", C.modelAnswer(C.cantusExercise({ mode: "dorian", final: "D" })), null);
    const deceptive = C.fourPartExercise({ form: "numerals", tonic: "C", mode: "major", progression: ["I", "V6", "vi", "IV", "V7", "I"], random: seeded(1) });
    const fromV6 = C.setNote(C.setNote(C.setNote(C.setNote(deceptive, 3, 1, P("B2")), 3, 2, P("A2")), 0, 1, P("D5")), 0, 2, P("C5"));
    check("four parts: the leading tone in the bass may fall from V6 to vi (2.6.0)", !has(C.checkFourPart(fromV6), "leadingTone", 2));
    const intoTonic = C.fourPartExercise({ form: "numerals", tonic: "C", mode: "major", progression: ["I", "V6", "I"], random: seeded(1) });
    check("four parts: but rises from V6 into I", has(C.checkFourPart(C.setNote(C.setNote(intoTonic, 3, 1, P("B2")), 3, 2, P("A2"))), "leadingTone", 2) || has(C.checkFourPart(C.setNote(C.setNote(intoTonic, 3, 1, P("B2")), 3, 2, P("G2"))), "leadingTone", 2));

    // 2.8.0: the rules as switches; since 2.11.0 one rule at a time, the fundamentals locked.
    {
        const all = C.RULES.map(rule => rule.id);
        check("rules: each rule has one id", all.filter((rule, at) => all.indexOf(rule) !== at));
        check("rules: each rule is in a group, each group has a rule", C.RULES.filter(rule => !C.RULE_GROUPS.some(group => group.id === rule.group)).map(rule => rule.id)
            .concat(C.RULE_GROUPS.filter(group => !C.RULES.some(rule => rule.group === group.id)).map(group => group.id)));
        check("rules: each judges some kind, each section is known", C.RULES.filter(rule => !rule.kinds.length || rule.kinds.some(kind => !kind)).map(rule => rule.id)
            .concat(C.RULE_GROUPS.filter(group => !C.RULE_SECTIONS[group.section]).map(group => group.id)));
        equal("rules: what's off is cleaned, in order", C.cleanRulesOff(["range", "nope", "overlap", "range"]).join(), "overlap,range");
        equal("rules: off isn't a list", C.cleanRulesOff("overlap").length, 0);
        equal("rules: a locked rule can't be switched off", C.cleanRulesOff(["parallel", "hidden", "crossing", "weakBeat", "doubled", "leadingTone", "seventh", "nonchord", "suspend", "leap"]).join(), "leap");
        equal("rules: the locked ones", C.RULES.filter(rule => rule.locked).map(rule => rule.id).join(),
            "parallel,downbeats,hidden,crossing,consonant,strongBeat,weakBeat,preparation,suspension,doubled,leadingTone,seventh,nonchord,suspend");
        const sample = [{ rule: "parallel" }, { rule: "overlap" }, { rule: "unfinished" }, { rule: "range" }];
        equal("rules: one rule off silences it alone", C.withRules(sample, ["overlap"]).map(each => each.rule).join(), "parallel,unfinished,range");
        equal("rules: a locked rule still reports, even when the list names it", C.withRules(sample, ["parallel", "range"]).map(each => each.rule).join(), "parallel,overlap,unfinished");
        equal("rules: Essentials keeps parallels and crossing voices, drops range, keeps what's still to write", C.withRules(sample, C.RULE_PRESETS.essentials).map(each => each.rule).join(), "parallel,overlap,unfinished");
        check("rules: Essentials names no locked rule", C.RULE_PRESETS.essentials.filter(id => C.ruleById(id).locked));
        check("rules: Strict is every rule on", C.RULE_PRESETS.strict.length === 0 ? [] : ["not empty"]);
        check("rules: what always shows is no rule of the catalogue", C.RULES_ALWAYS.filter(rule => all.includes(rule)));
        equal("rules: groups switched off before 2.11.0 become their rules", C.rulesOfGroups(["leap", "parallel", "nope"]).join(), "leap,sixth,augmented");
        equal("rules: stored groups that aren't a list", C.rulesOfGroups("leap").length, 0);
    }

    // ---- 2.11.0: non-chord tones in four parts.
    {
        const dash = String.fromCodePoint(0x2013);
        equal("chords: four, a half note each", C.chordSpans(C.chordRhythm(4)).map(span => `${span.onset}+${span.length}`).join(), "0+4,4+4,8+4,12+4");
        equal("chords: three, the last a whole note", C.chordSpans(C.chordRhythm(3)).map(span => `${span.onset}+${span.length}`).join(), "0+4,4+4,8+8");
        const lengthOfCode = code => N.DURATIONS[code[0]] * (code.endsWith(".") ? 1.5 : 1);
        equal("chords: each rhythm on offer fills its chord (2.16.0: a quarter's and a dotted half's too)", Object.entries(C.CHORD_RHYTHMS).filter(([code, lists]) => !lists.every(list => list.reduce((sum, each) => sum + lengthOfCode(each), 0) === lengthOfCode(code))).map(([code]) => code).join(), "");
        // Voices written as text, read back as a kept exercise: "C5q", "C5h~" (tied), "D5q.".
        const token = text => {
            const [, pitch, length, dot, tie] = /^([A-G]#?\d)([whqe])(\.?)(~?)$/.exec(text);
            const p = P(pitch);
            return `${p.step}${p.alter ? `+${p.alter}` : ""}${length}${dot}${tie}`;
        };
        const voiced = (exercise, lines, { form = null } = {}) => {
            let text = C.exerciseText(exercise).split("\n").map(row => {
                const fields = row.split("\t");
                const voice = ["Soprano", "Alto", "Tenor", "Bass"].indexOf(fields[4]);
                if (fields[0] !== "voice" || !lines[voice]) return row;
                return [...fields.slice(0, 3), form === "soprano" && voice === 0 ? "given" : fields[3], fields[4], lines[voice].split(" ").map(token).join(" ")].join("\t");
            }).join("\n");
            if (form) text = text.replace("kind\tfourpart\tnumerals", `kind\tfourpart\t${form}`);
            return C.readExercise(text);
        };
        const block = ["C5h C5h G4h G4h", "E4h F4h D4h E4h", "G3h A3h B3h C4h", "C3h F3h G3h C3h"];
        const parts = changes => voiced(satb, block.map((line, voice) => changes[voice] ?? line));
        const tones = exercise => C.nonChordTones(exercise).map(each => `${each.voice}:${each.index}:${each.kind}:${each.label}`).join(" ");
        const errors = exercise => C.checkFourPart(exercise).filter(each => each.level === "error").map(each => each.text).join(" | ");

        const passing = parts({ 0: "C5h C5q B4e A4e G4h G4h" });
        check("non-chord: a voice in quarters and eighths is read", passing !== null);
        equal("non-chord: a passing tone, no problem", errors(passing), "");
        equal("non-chord: the passing tone named", tones(passing), "0:2:passing:P");
        const neighbor = parts({ 0: "C5h C5h G4q A4q G4h" });
        equal("non-chord: a neighbor tone", `${errors(neighbor)}${tones(neighbor)}`, "0:3:neighbor:N");
        const suspensionParts = { 0: "C5h C5h~ C5q B4q C5h", 2: "G3h A3h D4h C4h" };
        const suspension = parts(suspensionParts);
        equal("non-chord: a 4-3 suspension, prepared and resolved", `${errors(suspension)}${tones(suspension)}`, `0:2:suspension:4${dash}3`);
        equal("non-chord: the analysis reads a suspension at its resolution", C.analysisLine(suspension).map(each => each.text).join(" "), "I IV V I");
        const struckAgain = parts({ ...suspensionParts, 0: "C5h C5h C5q B4q C5h" });
        equal("non-chord: a suspension struck again", tones(struckAgain), `0:2:suspension:4${dash}3`);
        const sopranoForm = voiced(satb, block.map((line, voice) => suspensionParts[voice] ?? line), { form: "soprano" });
        check("non-chord: in the soprano form the chords are analyzed through the suspension", sopranoForm && C.analysisLine(sopranoForm).map(each => each.text).join(" ") === "I IV V I" && !has(C.checkFourPart(sopranoForm), "chord"));
        check("non-chord: a suspension that doesn't resolve (held on into the tonic it would be a pedal point)", has(C.checkFourPart(parts({ ...suspensionParts, 0: "C5h C5h~ C5h G4h" })), "suspend", 2));
        check("non-chord: a suspension not prepared", has(C.checkFourPart(parts({ 0: "C5q D5q~ D5q C5q G4h G4h" })), "suspend", 1));
        check("non-chord: the note it resolves to doubled meanwhile", has(C.checkFourPart(parts({ 0: "C5h C5h~ C5q B4q C5h" })), "doubledres", 2));
        const appoggiatura = parts({ ...suspensionParts, 0: "C5h C5q A4q C5q B4q C5h" });
        equal("non-chord: an appoggiatura, leapt to and left by step", `${errors(appoggiatura)}${tones(appoggiatura)}`, "0:3:appoggiatura:App");
        const escape = parts({ 0: "C5h C5h G4q A4q E4h" });
        equal("non-chord: an escape tone, stepped to and left by leap (Kostka and Payne's names and labels)", `${errors(escape)}${tones(escape)}`, "0:3:escape:ET");
        const anticipation = parts({ 2: "G3h A3h B3q C4q C4h" });
        equal("non-chord: an anticipation", `${errors(anticipation)}${tones(anticipation)}`, "2:3:anticipation:A");
        const group = parts({ 0: "C5h C5h G4q A4e F4e G4h" });
        equal("non-chord: a neighbor group, both neighbors and back", `${errors(group)}${tones(group)}`, "0:3:neighborGroup:NG 0:4:neighborGroup:NG");
        const pedal = parts({ 0: "C5h A4h G4h E4h", 1: "E4h F4h B3h C4h", 2: "G3h~ G3h~ G3h G3h" });
        equal("non-chord: a pedal point, the IV over it complete without it", `${errors(pedal)}${tones(pedal)}`, "2:1:pedal:Ped");
        const struckPedal = parts({ 0: "C5h A4h G4h E4h", 1: "E4h F4h B3h C4h", 2: "G3h G3q G3q G3h G3h" });
        equal("non-chord: a pedal struck again, each stroke the pedal", `${errors(struckPedal)}${tones(struckPedal)}`, "2:1:pedal:Ped 2:2:pedal:Ped");
        // In the bass (2.16.0): the tonic held under V6/5, which keeps its
        // root, third and seventh above it, and is named in root position
        // over it, as no note of it is the bass.
        const tonicPedal = C.fourPartExercise({ form: "numerals", tonic: "C", mode: "major", progression: ["I", "V65", "I", "V"] });
        const bassPedal = voiced(tonicPedal, ["E5h F5h E5h D5h", "G4h G4h G4h G4h", "C4h B3h C4h B3h", "C3h~ C3h~ C3h G2h"]);
        equal("non-chord: a bass pedal under V6/5, complete above it", `${errors(bassPedal)}${tones(bassPedal)}`, "3:1:pedal:Ped");
        equal("non-chord: the chord over a bass pedal named in root position", C.analysisLine(bassPedal).map(each => each.text).join(" "), "I V7 I V");
        check("non-chord: a held note that never becomes a chord tone again isn't a pedal", has(C.checkFourPart(parts({ 0: "C5h A4h G4h E4h", 1: "E4h F4h B3h C4h", 2: "G3h~ G3h A3h G3h" })), "suspend", 1));
        const ornamented = parts({ ...suspensionParts, 0: "C5h C5h~ C5q A4e B4e C5h" });
        equal("non-chord: a suspension's decorated resolution", `${errors(ornamented)}${tones(ornamented)}`, `0:2:suspension:4${dash}3 0:3:appoggiatura:App`);
        check("non-chord: a note that's none of them", has(C.checkFourPart(parts({ 1: "E4q A4q F4h D4h E4h" })), "nonchord", 1));
        const bassRun = parts({ 3: "C3q D3e E3e F3h G3h C3h" });
        equal("non-chord: a passing tone in the bass, then a note of the chord", tones(bassRun), "3:1:passing:P");
        check("non-chord: parallels a passing tone makes are found", C.checkFourPart(bassRun).some(each => each.rule === "parallel" && each.text.includes("alto and bass")));
        equal("non-chord: a note across a chord's start isn't read", parts({ 0: "C5h C5q C5h C5q G4h" }), null);
        check("non-chord: a sixteenth isn't read", C.exerciseText(passing).includes(" 34e 33e ") && C.readExercise(C.exerciseText(passing).replace(" 34e 33e ", " 34s 34s 33e ")) === null);
        equal("non-chord: kept and read back the same", C.exerciseText(C.readExercise(C.exerciseText(suspension))), C.exerciseText(suspension));
        equal("non-chord: none in a species exercise", C.nonChordTones(suspended).length, 0);
        equal("non-chord: the rules group, its fundamentals locked", C.withRules([{ rule: "nonchord" }, { rule: "suspend" }, { rule: "doubledres" }], ["nonchord", "suspend", "doubledres"]).map(each => each.rule).join(), "nonchord,suspend");
        check("non-chord: on in Essentials", !C.RULE_PRESETS.essentials.includes("doubledres"));

        // Writing the rhythm, voice by voice.
        const whole = voiced(satb, block);
        check("rhythm: four parts' is written", C.rhythmEditable(whole) && C.rhythmVoice(whole, 2) === 2 && C.rhythmVoice(figured, 3) === 0);
        const shorter = C.setNoteLength(whole, 1, "q", 0);
        equal("rhythm: a note made shorter leaves the rest of its chord to write", N.voicesOf(shorter.score)[0].notes.map(note => `${note.d}${note.p ? "" : "?"}`).join(" "), "h q q? h h");
        // A note held through the next chord: tied notes, a chord each, drawn as one within a bar.
        const lengths = (exercise, voice) => N.voicesOf(exercise.score)[voice].notes.map(note => `${N.pitchName(note.p)}${note.d}${note.dot ? "." : ""}${note.tie ? "~" : ""}`).join(" ");
        const drawnLengths = (exercise, voice) => { const shown = C.drawnFourPart(exercise); return `${lengths(shown, voice)} ${JSON.stringify(shown.indices[voice])}`; };
        const held = C.setNoteLength(whole, 0, "w", 0);
        equal("rhythm: a whole note at a bar's start, held through the next chord as tied halves", lengths(held, 0), "C5h~ C5h G4h G4h");
        equal("rhythm: and drawn as one whole note, standing for both", drawnLengths(held, 0), "C5w G4h G4h [[0,1],[2],[3]]");
        equal("rhythm: chosen again, nothing changes", C.setNoteLength(held, 0, "w", 0), held);
        const dottedHeld = C.setNoteLength(whole, 0, "h.", 0);
        equal("rhythm: a dotted half held into a quarter, the rest of the chord keeping its pitch", lengths(dottedHeld, 0), "C5h~ C5q C5q G4h G4h");
        equal("rhythm: drawn as a dotted half", drawnLengths(dottedHeld, 0), "C5h. C5q G4h G4h [[0,1],[2],[3],[4]]");
        equal("rhythm: from the third beat, held over the bar line as tied halves, drawn tied", lengths(C.setNoteLength(whole, 1, "w", 0), 0), "C5h C5h~ C5h G4h");
        equal("rhythm: not past the last chord", C.setNoteLength(whole, 3, "w", 0), null);
        check("rhythm: a tied note in the next chord that's a non-chord tone keeps its own head", ((retarded) => retarded !== null && tones(retarded).includes("2:1:retardation") && JSON.stringify(C.drawnFourPart(retarded).indices[2][0]) === "[0]")(parts({ 2: "G3h~ G3q A3q B3h C4h" })));
        equal("rhythm: drawn as written but for four parts", C.drawnFourPart(C.melodyExercise({ tonic: "C" })), null);
        const split = C.setChordRhythm(whole, 2, 1, ["q", "e", "e"]);
        equal("rhythm: a chord's rhythm chosen, the first note's pitch kept", C.chordRhythmOf(split, 2, 1).join(" ") + " " + N.pitchName(N.voicesOf(split.score)[2].notes[1].p), `q e e ${N.pitchName(P("A3"))}`);
        equal("rhythm: not for the given voice", C.setChordRhythm(figured, 3, 0, ["q", "q"]), figured);
        const tied = C.toggleTie(whole, 1, 0);
        check("rhythm: a tie across a chord's start, the next note taking its pitch", N.voicesOf(tied.score)[0].notes[1].tie && N.midiOf(N.voicesOf(tied.score)[0].notes[2].p) === N.midiOf(P("C5")));
        equal("clear: four parts back to a half note a chord", C.exerciseText(C.clearWritten(suspension)), C.exerciseText(satb));

        // Generated: embellished answers, and given lines with non-chord tones.
        let embellished = 0, decorated = 0, tried = 0, givenTones = 0, givenTried = 0, givenAnswered = 0;
        for (const mode of ["major", "minor"]) for (const progression of C.PROGRESSIONS[mode]) for (const form of C.FORMS) {
            const tonic = C.FOURPART_KEYS[mode][tried % C.FOURPART_KEYS[mode].length];
            const exercise = C.fourPartExercise({ form, tonic, mode, progression, random: seeded(tried + 11) });
            const model = C.modelAnswer(exercise, { random: seeded(tried + 5), embellish: true });
            tried += 1;
            if (model && !errorsIn(model).length && !unwrittenIn(model)) embellished += 1;
            else check(`embellished model: ${mode} ${progression.join(" ")} (${form})`, false);
            if (model && C.nonChordTones(model).length) decorated += 1;
            if (form === "numerals") continue;
            const given = C.fourPartExercise({ form, tonic, mode, progression, random: seeded(tried + 23), embellished: true });
            givenTried += 1;
            // Its chords may be the student's (the soprano form), so count the notes: more than the chords.
            if (given && N.voicesOf(given.score)[given.given].notes.length > given.numerals.length) givenTones += 1;
            const answer = given && C.modelAnswer(given, { random: seeded(tried + 7) });
            if (answer && !errorsIn(answer).length && !unwrittenIn(answer)) givenAnswered += 1;
            else check(`given line with non-chord tones answered: ${mode} ${progression.join(" ")} (${form})`, false);
        }
        equal("embellished model: every progression in each form, answered without an error", embellished, tried);
        check(`embellished model: nearly all have non-chord tones (${decorated} of ${tried})`, decorated >= tried * 0.9);
        check(`given line: nearly all have non-chord tones (${givenTones} of ${givenTried})`, givenTones >= givenTried * 0.9);
        equal("given line with non-chord tones: every one answered without an error", givenAnswered, givenTried);
    }

    // ---- 2.16.0: harmonic rhythm, each chord's length.
    {
        const lengthOfCode = code => N.DURATIONS[code[0]] * (code.endsWith(".") ? 1.5 : 1);
        const onsetsOf = codes => {
            let at = 0;
            return codes.map(code => (at += lengthOfCode(code)) - lengthOfCode(code));
        };
        const strength = onset => [3, 0, 1, 0, 2, 0, 1, 0][onset % 8];
        const chordsOf = (numerals, mode = "major") => numerals.map(text => C.chordFromNumeral(text, { fifths: 0, mode }));
        equal("harmonic rhythm: three to choose from, half notes first", C.HARMONIC_RHYTHMS.join(), "half,mixed,quarter");
        equal("harmonic rhythm: half notes as before 2.16.0", C.harmonicRhythm(chordsOf(["I", "IV", "V", "I"]), "half").join(" "), "h h h h");
        // Mixed and Quarter notes, every progression, drawn many times.
        const faults = [];
        const seen = new Set(), quarters = { mixed: 0, quarter: 0 }, total = { mixed: 0, quarter: 0 };
        for (const kind of ["mixed", "quarter"]) for (const mode of ["major", "minor"]) for (const progression of C.PROGRESSIONS[mode]) for (let draw = 0; draw < 12; draw++) {
            const codes = C.harmonicRhythm(chordsOf(progression, mode), kind, seeded(draw * 977 + progression.length));
            const onsets = onsetsOf(codes);
            const label = `${kind} ${progression.join(" ")}: ${codes.join(" ")}`;
            if (!C.rhythmFits(codes, progression.length)) faults.push(`${label} doesn't fit its bars`);
            if (codes.at(-1) !== "w" || onsets.at(-1) % 8 !== 0) faults.push(`${label} doesn't end on a downbeat`);
            progression.forEach((text, k) => {
                if (/^[Ii]64$/.test(text) && /^V7?$/.test(progression[k + 1] ?? "") && strength(onsets[k]) <= strength(onsets[k + 1])) faults.push(`${label}: the six-four on a weaker beat than its V`);
            });
            codes.slice(0, -1).forEach(code => {
                if (kind === "mixed") seen.add(code);
                total[kind] += 1;
                if (code === "q") quarters[kind] += 1;
            });
        }
        equal("harmonic rhythm: each draw fits its bars, ends with a whole-note chord on a downbeat, a six-four stronger than its V", faults.join(" | "), "");
        equal("harmonic rhythm: mixed uses every length", [...seen].sort().join(), "h,h.,q,w");
        check(`harmonic rhythm: quarter notes mostly quarters (${quarters.quarter} of ${total.quarter})`, quarters.quarter >= total.quarter * 0.6);
        check(`harmonic rhythm: mixed has fewer (${quarters.mixed} of ${total.mixed})`, quarters.mixed < quarters.quarter && quarters.mixed >= total.mixed * 0.2);
        const repeated = chordsOf(["I", "V", "V7", "I"]);
        const struckAgain = Array.from({ length: 30 }, (_, draw) => onsetsOf(C.harmonicRhythm(repeated, "quarter", seeded(draw * 31 + 101)))).filter(onsets => strength(onsets[2]) > strength(onsets[1]));
        equal("harmonic rhythm: V7 after V never on a stronger beat (one harmony struck again)", struckAgain.length, 0);
        equal("harmonic rhythm: when no draw fits, half notes (I64 V can't be a bar each)", C.harmonicRhythm(chordsOf(["I64", "V"]), "mixed", seeded(5)).join(" "), "h h");

        // Other meters (2.17.0): 3/4 and 2/4, each beat a quarter note.
        equal("meters: 4/4, 3/4 and 2/4", C.EXERCISE_METERS.join(), "4/4,3/4,2/4");
        const THREE = { beats: 3, unit: 4 }, TWO = { beats: 2, unit: 4 };
        equal("meters: in 3/4, a half and a quarter a bar, the last chord a bar", C.chordRhythm(5, THREE).join(" "), "h q h q h.");
        equal("meters: a chord left over fills the first bar", C.chordRhythm(4, THREE).join(" "), "h. h q h.");
        equal("meters: in 2/4, a half note each", C.chordRhythm(3, TWO).join(" "), "h h h");
        equal("meters: 4/4 as before", C.chordRhythm(5).join(" "), "h h h h w");
        check("meters: a whole note doesn't fit 3/4", !C.rhythmFits(["h", "q", "w"], 3, THREE));
        check("meters: nor a half note across 2/4's bar line", !C.rhythmFits(["q", "h", "q"], 3, TWO));
        check("meters: a dotted half fills 3/4's bar", C.rhythmFits(["h.", "h", "q", "h."], 4, THREE));
        for (const [meter, bar, last, strengthIn] of [[THREE, 6, "h.", onset => [3, 0, 1, 0, 1, 0][onset % 6]], [TWO, 4, "h", onset => [3, 0, 1, 0][onset % 4]]]) {
            const name = `${meter.beats}/4`;
            const meterFaults = [];
            const used = new Set();
            for (const kind of ["mixed", "quarter"]) for (const mode of ["major", "minor"]) for (const progression of C.PROGRESSIONS[mode]) for (let draw = 0; draw < 12; draw++) {
                const codes = C.harmonicRhythm(chordsOf(progression, mode), kind, seeded(draw * 977 + progression.length), meter);
                const onsets = onsetsOf(codes);
                const label = `${name} ${kind} ${progression.join(" ")}: ${codes.join(" ")}`;
                if (!C.rhythmFits(codes, progression.length, meter)) meterFaults.push(`${label} doesn't fit its bars`);
                if (codes.at(-1) !== last || onsets.at(-1) % bar !== 0) meterFaults.push(`${label} doesn't end a bar long on a downbeat`);
                progression.forEach((text, k) => {
                    if (/^[Ii]64$/.test(text) && /^V7?$/.test(progression[k + 1] ?? "") && strengthIn(onsets[k]) <= strengthIn(onsets[k + 1])) meterFaults.push(`${label}: the six-four on a weaker beat than its V`);
                });
                if (kind === "mixed") codes.slice(0, -1).forEach(code => used.add(code));
            }
            equal(`meters: in ${name}, each draw fits its bars, ends a bar long on a downbeat, a six-four stronger than its V`, meterFaults.join(" | "), "");
            equal(`meters: in ${name}, mixed uses every length that fits`, [...used].sort().join(), meter.beats === 3 ? "h,h.,q" : "h,q");
        }
        // An exercise in each, in every form: its score in the meter, its voices
        // the chords' lengths, answered without errors, and kept with its meter.
        const meterExercises = [];
        for (const meter of ["3/4", "2/4"]) for (const form of C.FORMS) for (const harmonic of C.HARMONIC_RHYTHMS) {
            const made = C.fourPartExercise({ form, tonic: "E", mode: harmonic === "mixed" ? "minor" : "major", meter, harmonic, random: seeded(meter.length * 31 + form.length * 7 + harmonic.length) });
            const label = `${meter} ${form} ${harmonic}`;
            if (!made) { meterExercises.push(`${label}: none`); continue; }
            const answer = C.modelAnswer(made, { random: seeded(5) });
            const text = C.exerciseText(made);
            if (`${made.score.meter.beats}/${made.score.meter.unit}` !== meter) meterExercises.push(`${label}: in ${made.score.meter.beats}/${made.score.meter.unit}`);
            if (!C.rhythmFits(made.harmonicRhythm, made.numerals.length, made.score.meter)) meterExercises.push(`${label}: chords don't fit`);
            if (!answer || errorsIn(answer).length || unwrittenIn(answer)) meterExercises.push(`${label}: not answered (${answer ? errorsIn(answer).join() : "none"})`);
            if (text.split("\n")[4] !== `meter\t${meter}` || C.exerciseText(C.readExercise(text) ?? made) !== text || !C.readExercise(text)) meterExercises.push(`${label}: not kept`);
        }
        equal("meters: exercises in 3/4 and 2/4, every form and harmonic rhythm, made, answered and kept", meterExercises.join(" | "), "");
        equal("meters: one four parts don't offer", C.fourPartExercise({ form: "numerals", meter: "6/8" }), null);
        const inThree = C.fourPartExercise({ form: "numerals", tonic: "F", mode: "major", progression: ["I", "IV", "V", "I"], meter: "3/4", random: seeded(9) });
        const threeText = C.exerciseText(inThree);
        equal("meters: kept on the line before the numerals", threeText.split("\n").slice(4, 6).join(" | "), "meter\t3/4 | numerals\tI IV V I");
        check("meters: its chords' default lengths aren't written", !threeText.includes("rhythm\t"));
        check("meters: 4/4 isn't written, so 2.16.0 still opens the exercise", !C.exerciseText(satb).includes("meter"));
        equal("meters: 4/4 written out isn't read", C.readExercise(threeText.replace("meter\t3/4", "meter\t4/4")), null);
        equal("meters: nor one four parts don't offer", C.readExercise(threeText.replace("meter\t3/4", "meter\t6/8")), null);
        equal("meters: without its meter, the bars don't fit 4/4", C.readExercise(threeText.replace("meter\t3/4\n", "")), null);
        equal("meters: a species exercise has none", C.readExercise(C.exerciseText(first).replace("\nvoice", "\nmeter\t3/4\nvoice")), null);

        // Phrases and periods in 3/4 and 2/4 (2.17.0): four bars, eight in 2/4,
        // each from the tonic on a downbeat to its cadence's chord, a bar long
        // on the last bar's; twelve chords at most before it; a cadential
        // six-four on a stronger beat than its V; a parallel period's second
        // phrase opening with the first's opening half.
        const planFaults = [];
        let planned = 0;
        for (const [meter, bar, size, last, strengthIn] of [[THREE, 6, 4, "h.", onset => [3, 0, 1, 0, 1, 0][onset % 6]], [TWO, 4, 8, "h", onset => [3, 0, 1, 0][onset % 4]]]) {
            for (const mode of ["major", "minor"]) for (const harmonic of C.HARMONIC_RHYTHMS) for (const [form, cadence] of [["phrase", "PAC"], ["phrase", "HC"], ["phrase", "PC"], ["parallel", "any"], ["contrasting", "any"]]) for (let draw = 0; draw < 3; draw++) {
                const key = { fifths: 0, mode };
                const plan = C.phrasePlan({ key, mode, form, cadence, harmonic, meter, random: seeded(planned++ * 151 + 11) });
                const label = `${meter.beats}/4 ${mode} ${harmonic} ${form} ${cadence} #${draw}`;
                if (!plan) { planFaults.push(`${label}: none`); continue; }
                const { numerals, rhythm, shape } = plan;
                const onsets = onsetsOf(rhythm), phrase = size * bar;
                if (!C.rhythmFits(rhythm, numerals.length, meter) || !C.phrasesFit(shape, numerals.length)) planFaults.push(`${label}: rhythm or shape`);
                let from = 0;
                shape.ends.forEach((end, at) => {
                    if (onsets[from] !== at * phrase || !/^[Ii]$/.test(numerals[from])) planFaults.push(`${label}: phrase ${at + 1} doesn't open on the tonic's downbeat`);
                    if (rhythm[end.at] !== last || onsets[end.at] !== at * phrase + phrase - bar) planFaults.push(`${label}: phrase ${at + 1} doesn't end a bar long on its last bar`);
                    if (end.at - from > 12) planFaults.push(`${label}: phrase ${at + 1} has ${end.at - from} chords before its cadence`);
                    from = end.at + 1;
                });
                numerals.forEach((text, k) => {
                    if (/^[Ii]64$/.test(text) && /^V7?$/.test(numerals[k + 1] ?? "") && strengthIn(onsets[k]) <= strengthIn(onsets[k + 1])) planFaults.push(`${label}: a six-four on a weak beat`);
                });
                if (form === "parallel") {
                    const second = shape.ends[0].at + 1, opening = onsets.filter(onset => onset < phrase / 2).length;
                    if (numerals.slice(0, opening).join(" ") !== numerals.slice(second, second + opening).join(" ") || rhythm.slice(0, opening).join(" ") !== rhythm.slice(second, second + opening).join(" ")) planFaults.push(`${label}: not parallel`);
                }
            }
        }
        equal("meters: phrases and periods in 3/4 and 2/4 open on the tonic, end a bar long on their last bar, and keep the meter", planFaults.join(" | "), "");
        // Quarter notes in 2/4 would be fourteen chords before the cadence.
        const longest = Math.max(...Array.from({ length: 12 }, (_, draw) => C.phrasePlan({ key: { fifths: 0, mode: "major" }, mode: "major", form: "phrase", cadence: "HC", harmonic: "quarter", meter: TWO, random: seeded(draw * 37 + 2) })?.numerals.length ?? 99));
        check(`meters: a 2/4 phrase in quarter notes has thirteen chords at most (${longest})`, longest <= 13);

        // Modulations in 3/4 and 2/4: each kind made, the pivot (or the new
        // key's first chord) a bar and a half before the last chord or earlier,
        // in whole beats: in 3/4, a bar and a beat.
        const modulationFaults = [];
        for (const [meter, lead] of [["3/4", 8], ["2/4", 12]]) for (const modulation of C.MODULATIONS) for (const phrases of ["phrase", "parallel"]) {
            if (phrases === "phrase" && C.MODULATION_KINDS.find(kind => kind.id === modulation).period) continue;
            // A common tone in one phrase needs a strong beat 3/4's half notes don't give it.
            const harmonic = meter === "3/4" && modulation === "common" && phrases === "phrase" ? "mixed" : "half";
            const made = C.fourPartExercise({ form: "numerals", tonic: "G", mode: "major", meter, phrases, cadence: phrases === "phrase" ? "PAC" : "any", harmonic, modulation, random: seeded(modulation.length * 13 + phrases.length) });
            const label = `${meter} ${modulation} ${phrases}`;
            if (!made?.modulation) { modulationFaults.push(`${label}: none`); continue; }
            const onsets = onsetsOf(made.harmonicRhythm);
            const end = made.phrases.ends.find(each => each.at >= made.modulation.at).at;
            if (made.modulation.how !== "direct" && onsets[end] - onsets[made.modulation.at] < lead) modulationFaults.push(`${label}: the pivot too late`);
            const answer = C.modelAnswer(made, { random: seeded(3) });
            if (!answer || errorsIn(answer).length) modulationFaults.push(`${label}: not answered`);
        }
        equal("meters: every kind of modulation in 3/4 and 2/4, prepared and answered", modulationFaults.join(" | "), "");

        // Embellished in 3/4, a chord a bar long gives a tone its last beat
        // or its first; 4/4's dotted half keeps its length.
        const triple = C.fourPartExercise({ form: "numerals", tonic: "C", mode: "major", progression: ["I", "IV", "V", "I"], rhythm: ["h.", "h.", "h.", "h."], meter: "3/4", random: seeded(4) });
        const plainTriple = triple && C.modelAnswer(triple, { random: seeded(4) });
        const splitTriple = plainTriple && C.embellishFourPart(plainTriple, { random: seeded(8), share: 1 });
        const splits = splitTriple ? N.voicesOf(splitTriple.score).flatMap(voice => voice.notes.map(note => note.d + (note.dot ? "." : ""))) : [];
        check(`meters: in 3/4, a dotted-half chord takes a non-chord tone (${splits.join(" ")})`, splitTriple !== null && C.nonChordTones(splitTriple).length > 0 && splits.includes("q"));
        check("meters: and the answer still has no error", splitTriple !== null && !errorsIn(splitTriple).length);

        // Goals in 3/4 and 2/4: a bass pedal (a phrase drawn for it), and the
        // common kinds, each met in an exercise of two tries.
        const goalFaults = [];
        for (const meter of ["3/4", "2/4"]) for (const kind of ["passing", "neighbor", "appoggiatura", "suspension", "sus43", "retardation", "pedal", "basspedal", "anticipation"]) {
            const met = [0, 1].some(draw => C.fourPartExercise({ form: "numerals", tonic: "D", mode: "major", meter, harmonic: "half", goals: [kind], random: seeded(kind.length * 17 + draw * 5 + meter.length) })?.goals?.length === 1);
            if (!met) goalFaults.push(`${meter} ${kind}`);
        }
        equal("meters: goals met in 3/4 and 2/4, a bass pedal too", goalFaults.join(" | "), "");

        // The checker in 3/4 and 2/4: a problem's bar by the meter's bars,
        // and the meter's beats for a chord struck again.
        const bars34 = C.fourPartExercise({ form: "numerals", tonic: "C", mode: "major", progression: ["I", "IV", "V", "I"], rhythm: ["h.", "h.", "h.", "h."], meter: "3/4", random: seeded(6) });
        const answered34 = bars34 && C.modelAnswer(bars34, { random: seeded(6) });
        const wrong34 = answered34 && C.setNote(answered34, 0, 2, P("A4"));
        check("meters: in 3/4, a wrong note in the third bar is reported there", Boolean(wrong34) && has(C.check(wrong34), "nonchord", 3) && !has(C.check(wrong34), "nonchord", 2));
        const again34 = C.fourPartExercise({ form: "soprano", tonic: "C", mode: "major", progression: ["I", "IV", "IV", "V", "I"], rhythm: ["h", "q", "h.", "h.", "h."], meter: "3/4", random: seeded(7) });
        const againAnswer = again34 && C.modelAnswer(again34, { random: seeded(7) });
        check("meters: in 3/4, IV on the third beat struck again on the downbeat is weak to strong", Boolean(againAnswer) && has(C.check(againAnswer), "weakStrong", 2));
        // Drawn, a chord note held over is one note only where the bar has
        // room: in 2/4, two half notes tied, not a whole note across the bar.
        const codesOf = notes => notes.map(note => note.d + (note.dot ? "." : "")).join(" ");
        const two = C.fourPartExercise({ form: "numerals", tonic: "C", mode: "major", progression: ["I", "vi", "IV", "V", "I"], meter: "2/4", random: seeded(9) });
        const heldTwo = two && C.setNoteLength(C.setNote(two, 0, 0, P("C5")), 0, "w", 0);
        equal("meters: drawn in 2/4, a note held over the bar line stays two half notes", heldTwo ? codesOf(N.voicesOf(C.drawnFourPart(heldTwo).score)[0].notes) : null, "h h h h h");
        // A note held into the next bar fills by the meter's: in 3/4, a half on the downbeat.
        const three = C.fourPartExercise({ form: "numerals", tonic: "C", mode: "major", progression: ["I", "vi", "IV", "V", "I"], rhythm: ["h", "q", "h", "q", "h."], meter: "3/4", random: seeded(8) });
        const heldThree = three && C.setNoteLength(C.setNote(three, 0, 1, P("C5")), 1, "h.", 0);
        equal("meters: in 3/4, a quarter held over the bar line into a half is a quarter and a half", heldThree ? codesOf(N.voicesOf(heldThree.score)[0].notes) : null, "h q h q h.");
        // An exercise keeps its chords' lengths, and every voice is written to them.
        const drawn = C.fourPartExercise({ form: "numerals", tonic: "D", mode: "major", progression: ["I", "IV", "I64", "V", "I"], harmonic: "mixed", random: seeded(31) });
        check("harmonic rhythm: an exercise's voices are its chords' lengths", drawn !== null && N.voicesOf(drawn.score).every(voice => voice.notes.map(note => note.d + (note.dot ? "." : "")).join(" ") === drawn.harmonicRhythm.join(" ")));
        equal("harmonic rhythm: an unknown one", C.fourPartExercise({ form: "numerals", harmonic: "dotted" }), null);
        equal("harmonic rhythm: lengths that cross a bar line", C.fourPartExercise({ form: "numerals", progression: ["I", "V", "I"], rhythm: ["q", "h", "h"] }), null);
        const given = C.fourPartExercise({ form: "figured", tonic: "D", mode: "major", progression: ["I", "IV", "I64", "V", "I"], rhythm: ["w", "h", "q", "q", "w"], random: seeded(3) });
        equal("harmonic rhythm: the figured bass to the chords' lengths", N.voicesOf(given.score)[3].notes.map(note => note.d).join(" "), "w h q q w");
        const kept = C.exerciseText(given);
        equal("kept: the chords' lengths on the line after the numerals", kept.split("\n")[5], "rhythm\tw h q q w");
        equal("kept: and read back", C.readExercise(kept)?.harmonicRhythm.join(" "), "w h q q w");
        equal("kept: read back the same", C.exerciseText(C.readExercise(kept)), kept);
        check("kept: half notes aren't written, so 2.15.0 still opens the exercise", !C.exerciseText(satb).includes("rhythm"));
        equal("kept: half notes written out aren't read", C.readExercise(C.exerciseText(satb).replace("numerals\tI IV V I\n", "numerals\tI IV V I\nrhythm\th h h h\n")), null);
        equal("kept: a length a chord", C.readExercise(kept.replace("rhythm\tw h q q w", "rhythm\tw h q q")), null);
        equal("kept: an eighth-note chord isn't read", C.readExercise(kept.replace("rhythm\tw h q q w", "rhythm\tw h q e w")), null);
        equal("kept: nor a chord across a bar line", C.readExercise(kept.replace("rhythm\tw h q q w", "rhythm\tq h h h w")), null);
        const answered = C.modelAnswer(given, { random: seeded(4) });
        check("harmonic rhythm: the figured bass answered", answered !== null && !errorsIn(answered).length && !unwrittenIn(answered));
        equal("clear: each chord its own length again", answered && C.exerciseText(C.clearWritten(answered)), kept);
        const split = C.setChordRhythm(given, 0, 2, ["e", "e"]);
        equal("rhythm: a quarter-note chord in eighths", C.chordRhythmOf(split, 0, 2).join(" "), "e e");
        equal("rhythm: a quarter-note chord can't take a half note", C.setChordRhythm(given, 0, 2, ["h"]), given);
        equal("rhythm: a whole-note chord in the middle as half notes", C.chordRhythmOf(C.setChordRhythm(given, 1, 0, ["h", "h"]), 1, 0).join(" "), "h h");

        // Model answers, with their own non-chord tones, and given lines with them.
        let modelled = 0, tried = 0, decorated = 0;
        for (const harmonic of ["mixed", "quarter"]) for (const mode of ["major", "minor"]) for (const progression of C.PROGRESSIONS[mode]) for (const form of C.FORMS) {
            const tonic = C.FOURPART_KEYS[mode][tried % C.FOURPART_KEYS[mode].length];
            const exercise = C.fourPartExercise({ form, tonic, mode, progression, harmonic, embellished: form !== "numerals", random: seeded(tried + 61) });
            const model = exercise && C.modelAnswer(exercise, { random: seeded(tried + 67), embellish: true });
            tried += 1;
            if (model && !errorsIn(model).length && !unwrittenIn(model)) modelled += 1;
            else check(`harmonic rhythm, model: ${harmonic} ${mode} ${progression.join(" ")} (${form})`, false);
            if (model && C.nonChordTones(model).length) decorated += 1;
        }
        equal("harmonic rhythm: every progression in each form, mixed and in quarters, answered without an error", modelled, tried);
        check(`harmonic rhythm: most answers have non-chord tones (${decorated} of ${tried})`, decorated >= tried * 0.8);
    }

    // ---- 2.16.0: phrases and periods, their cadences, and the chords against the meter.
    {
        const lengthOfCode = code => N.DURATIONS[code[0]] * (code.endsWith(".") ? 1.5 : 1);
        const onsetsOf = codes => {
            let at = 0;
            return codes.map(code => (at += lengthOfCode(code)) - lengthOfCode(code));
        };
        const strength = onset => [3, 0, 1, 0, 2, 0, 1, 0][onset % 8];
        equal("phrases: one phrase or a period, parallel or contrasting", C.PHRASE_FORMS.join(), "phrase,parallel,contrasting");
        equal("phrases: the cadences", C.CADENCES.join(), "PAC,IAC,HC,DC,PC");
        // Minor's v and VII keep the key's seventh degree; V and vii raise it.
        const aMinor = { fifths: 0, mode: "minor" };
        const notesOf = (text, key) => C.chordFromNumeral(text, key).tones.map(tone => N.pitchLetterName(N.pitch(tone.letter, tone.alter))).join(" ");
        equal("minor: V and viio raise the leading tone, v and VII don't", ["V", "viio", "v", "VII"].map(text => notesOf(text, aMinor)).join(" | "), `E G${sharp} B | G${sharp} B D | E G B | G B D`);
        equal("minor: the subtonic analyzed", C.analyze([P("D5"), P("B4"), P("G4"), P("G3")], aMinor)?.numeral, "VII");

        // Many phrases and periods drawn, in both modes and every harmonic rhythm.
        const faults = [], devices = new Set();
        let drawn = 0;
        for (const mode of ["major", "minor"]) for (const harmonic of C.HARMONIC_RHYTHMS) for (const [form, cadence] of [["phrase", "PAC"], ["phrase", "IAC"], ["phrase", "HC"], ["phrase", "DC"], ["phrase", "PC"], ["parallel", "any"], ["contrasting", "any"]]) for (let draw = 0; draw < 8; draw++) {
            const key = { fifths: 0, mode };
            const plan = C.phrasePlan({ key, mode, form, cadence, harmonic, random: seeded(drawn * 131 + 7) });
            drawn += 1;
            const label = `${mode} ${harmonic} ${form} ${cadence} #${draw}`;
            if (!plan) {
                faults.push(`${label}: none`);
                continue;
            }
            const { numerals, rhythm, shape } = plan;
            const chords = numerals.map(text => C.chordFromNumeral(text, key));
            const onsets = onsetsOf(rhythm);
            const tonic = mode === "minor" ? "i" : "I", sixth = mode === "minor" ? "VI" : "vi", sub = mode === "minor" ? "iv" : "IV";
            if (!C.rhythmFits(rhythm, numerals.length) || chords.some(chord => !chord)) faults.push(`${label}: chords or rhythm`);
            if (!C.phrasesFit(shape, numerals.length) || shape.form !== form) faults.push(`${label}: its shape`);
            // Each phrase four bars from a downbeat, from the tonic, to a whole-note chord on the fourth bar's downbeat.
            let from = 0;
            shape.ends.forEach((end, at) => {
                const before = numerals[end.at - 1], last = numerals[end.at];
                if (numerals[from] !== tonic || onsets[from] !== at * 32) faults.push(`${label}: phrase ${at + 1} doesn't open on the tonic's downbeat`);
                if (rhythm[end.at] !== "w" || onsets[end.at] !== at * 32 + 24) faults.push(`${label}: phrase ${at + 1} doesn't end on its fourth bar`);
                const made = { PAC: /^V7?$/.test(before) && last === tonic, IAC: /^V7?$/.test(before) && last === tonic, HC: last === "V", DC: /^V7?$/.test(before) && last === sixth, PC: before === sub && last === tonic }[end.cadence];
                if (!made) faults.push(`${label}: phrase ${at + 1} isn't a ${end.cadence}`);
                from = end.at + 1;
            });
            if (form === "phrase" && shape.ends[0].cadence !== cadence) faults.push(`${label}: not the cadence asked for`);
            if (form !== "phrase" && !(["HC", "IAC"].includes(shape.ends[0].cadence) && shape.ends[1].cadence === "PAC")) faults.push(`${label}: a period's cadences`);
            // Against the meter: no chord struck again on a stronger beat, a cadential six-four on a stronger beat than its V.
            for (let k = 1; k < numerals.length; k++) {
                const a = chords[k - 1], b = chords[k];
                if (a.pcs.slice(0, 3).join() === b.pcs.slice(0, 3).join() && strength(onsets[k]) > strength(onsets[k - 1]) && !shape.ends.some(end => end.at === k - 1)) faults.push(`${label}: ${numerals[k - 1]} struck again at ${k}`);
                if (/^[Ii]64$/.test(numerals[k - 1]) && strength(onsets[k - 1]) <= strength(onsets[k])) faults.push(`${label}: a six-four on a weak beat`);
                if (/64$/.test(numerals[k])) devices.add({ I64: "cadential", i64: "cadential", V64: "passing", IV64: "pedal", iv64: "pedal" }[numerals[k]]);
                if (numerals.slice(k, k + 3).join(" ") === (mode === "minor" ? "VII III VI" : "viio iii vi")) devices.add("sequence");
            }
            // A parallel period's second phrase opens with the first's first two bars.
            const second = shape.ends[0].at + 1;
            const repeats = C.repeatedChords({ numerals, harmonicRhythm: rhythm, phrases: shape });
            if (form === "parallel") {
                const opening = onsetsOf(rhythm).filter(onset => onset < 16).length;
                if (numerals.slice(0, opening).join(" ") !== numerals.slice(second, second + opening).join(" ") || rhythm.slice(0, opening).join(" ") !== rhythm.slice(second, second + opening).join(" ")) faults.push(`${label}: not parallel`);
                if (repeats.filter(j => j >= 0).length < opening) faults.push(`${label}: the repeat not found`);
            } else if (repeats.some(j => j >= 0)) faults.push(`${label}: repeats outside a parallel period`);
        }
        equal("phrases: every draw opens on the tonic, ends on its cadence in four bars, and keeps the meter", faults.join(" | "), "");
        equal("phrases: each device comes up", [...devices].sort().join(), "cadential,passing,pedal,sequence");
        equal("phrases: no shape for chords it doesn't fit", [C.phrasesFit({ form: "phrase", ends: [{ at: 3, cadence: "PAC" }] }, 5), C.phrasesFit({ form: "parallel", ends: [{ at: 4, cadence: "PAC" }] }, 5), C.phrasesFit({ form: "phrase", ends: [{ at: 4, cadence: "XC" }] }, 5), C.phrasesFit(null, 5)].join(), "false,false,false,true");
        equal("phrases: an unknown form or cadence", [C.fourPartExercise({ form: "numerals", phrases: "double" }), C.fourPartExercise({ form: "numerals", cadence: "XC" })].join(), ",");
        equal("phrases: one phrase, any cadence, is one of the fixed progressions", C.PROGRESSIONS.major.some(list => list.join(" ") === C.fourPartExercise({ form: "numerals", random: seeded(5) }).numerals.join(" ")) && C.fourPartExercise({ form: "numerals", random: seeded(5) }).phrases, null);

        // Exercises in every form: their given lines repeated in a parallel
        // period, kept and read back, and answered without an error.
        let answered = 0, tried = 0, repeated = 0, parallels = 0;
        for (const form of C.FORMS) for (const [phrases, cadence] of [["phrase", "PAC"], ["phrase", "IAC"], ["phrase", "HC"], ["phrase", "DC"], ["phrase", "PC"], ["parallel", "any"], ["contrasting", "any"]]) for (const harmonic of ["half", "quarter"]) {
            const mode = tried % 2 ? "minor" : "major";
            const tonic = C.FOURPART_KEYS[mode][(tried * 5) % 15];
            const exercise = C.fourPartExercise({ form, tonic, mode, phrases, cadence, harmonic, embellished: form !== "numerals" && tried % 3 === 0, random: seeded(tried * 17 + 3) });
            tried += 1;
            const label = `${form} ${phrases} ${cadence} ${harmonic} in ${tonic} ${mode}`;
            if (!exercise) {
                check(`phrases, made: ${label}`, false);
                continue;
            }
            const kept = C.exerciseText(exercise);
            if (C.exerciseText(C.readExercise(kept) ?? exercise) !== kept || !C.readExercise(kept)) check(`phrases, kept: ${label}`, false);
            const model = C.modelAnswer(exercise, { random: seeded(tried) });
            if (model && !errorsIn(model).length && !unwrittenIn(model)) answered += 1;
            else check(`phrases, answered: ${label}`, false);
            if (phrases === "parallel" && exercise.given >= 0) {
                parallels += 1;
                const spans = C.chordSpans(exercise.harmonicRhythm), second = exercise.phrases.ends[0].at + 1;
                const line = N.timed(N.voicesOf(exercise.score)[exercise.given].notes);
                const opening = (from, to) => line.filter(entry => entry.onset >= from && entry.onset < to).map(entry => N.midiOf(entry.note.p) + entry.note.d).join(" ");
                if (opening(0, spans[1].onset) === opening(spans[second].onset, spans[second + 1].onset)) repeated += 1;
            }
        }
        equal("phrases: every form, each cadence and period, made, kept and answered without an error", answered, tried);
        equal("phrases: a parallel period's given line opens its second phrase as its first", repeated, parallels);

        // Kept: the phrases on the line after the chords' lengths, read back.
        const period = C.fourPartExercise({ form: "figured", tonic: "G", mode: "major", phrases: "parallel", harmonic: "half", random: seeded(41) });
        const keptPeriod = C.exerciseText(period);
        const phraseLine = keptPeriod.split("\n").find(line => line.startsWith("phrases\t"));
        equal("kept: the phrases after the chords' lengths", keptPeriod.split("\n").indexOf(phraseLine), keptPeriod.split("\n").findIndex(line => line.startsWith("rhythm\t")) + 1);
        equal("kept: each phrase's last chord by number, and its cadence", phraseLine, `phrases\tparallel\t${period.phrases.ends[0].at + 1}:${period.phrases.ends[0].cadence} ${period.numerals.length}:PAC`);
        equal("kept: read back", C.readExercise(keptPeriod)?.phrases.ends.map(end => `${end.at}:${end.cadence}`).join(" "), period.phrases.ends.map(end => `${end.at}:${end.cadence}`).join(" "));
        equal("kept: a phrase past the last chord isn't read", C.readExercise(keptPeriod.replace(`${period.numerals.length}:PAC`, `${period.numerals.length + 1}:PAC`)), null);
        equal("kept: nor a cadence Maestro doesn't know", C.readExercise(keptPeriod.replace(":PAC", ":XC")), null);
        equal("kept: nor a period of one phrase", C.readExercise(keptPeriod.replace(/\t[0-9]+:(HC|IAC) /, "\t")), null);
        check("kept: an exercise not made as a phrase says nothing of phrases", !C.exerciseText(satb).includes("phrases"));
        equal("cadences: each phrase's under its last chord", C.cadenceMarks(period).map(mark => `${mark.onset}:${mark.cadence}`).join(" "), period.phrases.ends.map(end => `${C.chordSpans(period.harmonicRhythm)[end.at].onset}:${end.cadence}`).join(" "));
        equal("cadences: none without phrases", C.cadenceMarks(satb).length, 0);

        // The cadence asked for: the soprano's last note in a numerals exercise.
        const asked = cadence => C.fourPartExercise({ form: "numerals", tonic: "C", mode: "major", progression: ["I", "IV", "V", "I"], shape: { form: "phrase", ends: [{ at: 3, cadence }] }, random: seeded(9) });
        const pac = C.modelAnswer(asked("PAC"), { random: seeded(2) });
        const iac = C.modelAnswer(asked("IAC"), { random: seeded(2) });
        const topOf = exercise => N.pitchLetterName(N.voicesOf(exercise.score)[0].notes.at(-1).p);
        check("cadence asked: a perfect authentic cadence's answer ends on the tonic", pac && topOf(pac) === "C" && !errorsIn(pac).length);
        check("cadence asked: an imperfect one's on the third or fifth", iac && ["E", "G"].includes(topOf(iac)) && !errorsIn(iac).length);
        const lastTop = N.voicesOf(pac.score)[0].notes.length - 1;
        check("cadence asked: a perfect one with the third in the soprano", has(C.checkFourPart(C.setNote(pac, 0, lastTop, P("E5"))), "cadenceAsked"));
        check("cadence asked: an imperfect one with the tonic", has(C.checkFourPart(C.setNote(iac, 0, lastTop, P("C5"))), "cadenceAsked"));
        check("cadence asked: nothing while the soprano is still to write", !has(C.checkFourPart(asked("PAC")), "cadenceAsked"));

        // Harmonizing a soprano: the chords written make the cadence, and the meter.
        const written = (numerals, rhythm, phrases, lines) => C.readExercise(["Maestro exercise 1", "Test", "kind\tfourpart\tsoprano\t-", "key\t0\tmajor", `numerals\t${numerals}`, ...(rhythm ? [`rhythm\t${rhythm}`] : []), ...(phrases ? [`phrases\t${phrases}`] : []),
            `voice\t1\ttreble\tgiven\tSoprano\t${lines[0]}`, `voice\t1\ttreble\twritten\tAlto\t${lines[1]}`, `voice\t2\tbass\twritten\tTenor\t${lines[2]}`, `voice\t2\tbass\twritten\tBass\t${lines[3]}`].join("\n"));
        const half = phrases => written("I IV V", null, phrases, ["32h 33h 32w", "30h 31h 29w", "28h 28h 27w", "21h 24h 25w"]);
        check("cadence asked: I IV V written for a half cadence", half("phrase\t3:HC") !== null && !errorsIn(half("phrase\t3:HC")).length);
        for (const cadence of ["PAC", "IAC", "DC", "PC"]) check(`cadence asked: I IV V written for a ${cadence}`, has(C.checkFourPart(half(`phrase\t3:${cadence}`)), "cadenceAsked"));
        const again = written("I V V7 I", null, null, ["30h 29h 29h 30h", "28h 27h 27h 28h", "25h 25h 24h 23h", "21h 18h 18h 21h"]);
        check("meter: V on the third beat struck again as V7 on the downbeat", again !== null && has(C.checkFourPart(again), "weakStrong", 2) && !errorsIn(again).length);
        const sixFour = rhythm => written("I IV I64 V I", rhythm, null, ["35h 35q 35q 34h 35h", "30h 31q 30q 29h 30h", "25h 26q 28q 25h 25h", "21h 24q 25q 18h 21h"].map(line => (rhythm ? line : line.replace(/q/g, "h").replace(/h$/, "w"))));
        check("meter: a cadential six-four on the fourth beat, its V on the downbeat", sixFour("h q q h h") !== null && has(C.checkFourPart(sixFour("h q q h h")), "sixFour") && !errorsIn(sixFour("h q q h h")).length);
        check("meter: on the downbeat, its V on the third beat, nothing", sixFour(null) !== null && !has(C.checkFourPart(sixFour(null)), "sixFour") && !has(C.checkFourPart(sixFour(null)), "weakStrong"));
        const numeralsAgain = C.fourPartExercise({ form: "numerals", progression: ["I", "V", "V7", "I"], random: seeded(3) });
        check("meter: judged only where the chords are chosen", !has(C.checkFourPart(C.modelAnswer(numeralsAgain, { random: seeded(3) })), "weakStrong"));

        // 2.16.0: an imperfect authentic cadence may have the tonic on top when V or I is inverted.
        const inverted = cadence => written("I V6 I", null, `phrase\t3:${cadence}`, ["35h 36h 35w", "32h 32h 32w", "30h 29h 30w", "21h 20h 21w"]);
        check("cadence asked: V6 to I, the tonic on top, is an imperfect authentic cadence", inverted("IAC") !== null && !has(C.checkFourPart(inverted("IAC")), "cadenceAsked") && !errorsIn(inverted("IAC")).length);
        check("cadence asked: and not a perfect one", has(C.checkFourPart(inverted("PAC")), "cadenceAsked"));
    }

    // ---- 2.16.0: chord to chord, each voice from the note it leaves.
    {
        // Over V the alto rises G4 A4 B4, then to C5 as the bass falls G3 to
        // C3: a tenth to an octave, not octaves by contrary motion from G4.
        const rising = C.readExercise(["Maestro exercise 1", "Test", "kind\tfourpart\tnumerals\t-", "key\t0\tmajor", "numerals\tI V I", "rhythm\tw w w",
            "voice\t1\ttreble\twritten\tSoprano\t37w 36w 37w", "voice\t1\ttreble\twritten\tAlto\t32w 32q 33q 34h 35w", "voice\t2\tbass\twritten\tTenor\t28w 27w 30w", "voice\t2\tbass\twritten\tBass\t21w 25w 21w"].join("\n"));
        equal("four parts: a decorated voice moves on from its last chord note, no octaves by contrary motion", rising ? C.checkFourPart(rising).map(each => each.text).join(" | ") : "unread", "");
    }

    // ---- 2.16.0: suspensions as they're labeled and figured.
    {
        const fourParts = lines => C.readExercise(["Maestro exercise 1", "Test", "kind\tfourpart\tnumerals\t-", "key\t0\tmajor", `numerals\t${lines[0]}`,
            ...["Soprano", "Alto", "Tenor", "Bass"].map((voice, v) => `voice\t${v < 2 ? 1 : 2}\t${v < 2 ? "treble" : "bass"}\twritten\t${voice}\t${lines[v + 1]}`)].join("\n"));
        const labelOf = (exercise, voice) => C.nonChordTones(exercise).find(tone => tone.voice === voice && tone.kind === "suspension")?.label.replace(/[^0-9]+/g, "-");
        // The bass anticipates the next chord as the soprano's 4-3 resolves: still 4-3, not 4-9 against the passing note.
        const passingBass = fourParts(["I V vi", "35h~ 35q 34q 35w", "32h 32h 30w", "30h 29h 28w", "21h 18q 19q 19w"]);
        check("suspension: 4-3 against the chord's bass while the bass anticipates the next chord", passingBass !== null && !errorsIn(passingBass).length && labelOf(passingBass, 0) === "4-3");
        // A tenor a second over the bass, falling to the unison: 9-8, not 2-1.
        const ninth = fourParts(["I V vi", "35h 36h 35w", "32h 32h 30w", "30h 27h~ 27h 26h", "28h 25h 26w"]);
        check("suspension: a second over the bass to a unison is 9-8", ninth !== null && !errorsIn(ninth).length && labelOf(ninth, 2) === "9-8");
        // Fourth species: the interval at each tie the cantus moves under, the suspension's dissonance among them.
        const fourth = C.modelAnswer(C.speciesExercise({ species: 4, cantus: C.fuxNotes(C.FUX[0]), cantusBelow: true, mode: "dorian", final: "D" }), { random: seeded(3) });
        const timedCp = N.timed(N.voicesOf(fourth.score)[0].notes);
        const line = C.analysisLine(fourth);
        const tiedOver = timedCp.filter(entry => entry.held && entry.onset % 8 === 0);
        check("fourth species: an interval under each note tied over the bar line", tiedOver.length > 0 && tiedOver.every(entry => line.find(each => each.onset === entry.onset)?.text));
        check("fourth species: a suspension's dissonance among them", tiedOver.some(entry => ["2", "4", "7", "9"].includes(line.find(each => each.onset === entry.onset)?.text)));
        // A given bass suspension: figured over by the chord's other notes, the chord's figures under its resolution.
        let marked = null;
        for (let draw = 0; draw < 200 && !marked; draw++) {
            const exercise = C.fourPartExercise({ form: "figured", tonic: "C", mode: "major", progression: ["I", "V6", "vi", "IV", "V7", "I"], embellished: true, random: seeded(draw) });
            const tone = C.nonChordTones(exercise).find(each => each.voice === 3 && each.kind === "suspension" && exercise.numerals[each.chord] === "V6");
            if (tone) marked = { exercise, tone };
        }
        const marks = marked ? C.figuredBassMarks(marked.exercise) : [];
        const resolutionAt = marked ? C.chordSpans(marked.exercise.harmonicRhythm)[marked.tone.chord].onset : 0;
        check("figured bass: a suspension before V6 figured 5 2, the 6 under its resolution", marked !== null
            && marks.find(mark => mark.onset === resolutionAt)?.figures.join() === "5,2" && marks.some(mark => mark.onset > resolutionAt && mark.figures.join() === "6"));
        equal("figured bass: without suspensions, each chord's figures at its start", C.figuredBassMarks(C.fourPartExercise({ form: "figured", tonic: "C", mode: "major", progression: ["I", "V6", "vi", "IV", "V7", "I"], random: seeded(1) })).map(mark => `${mark.onset}:${mark.figures.join("/")}`).join(" "), "0: 4:6 8: 12: 16:7 20:");
    }

    // ---- 2.16.0: chords beyond the key, spelled as their numerals say; secondary dominants.
    {
        const cMajor = { fifths: 0, mode: "major" }, aMinor = { fifths: 0, mode: "minor" };
        const spelled = (text, key) => C.chordFromNumeral(text, key)?.tones.map(tone => N.pitchLetterName(N.pitch(tone.letter, tone.alter))).join(" ");
        equal("spelling: vii°7/V and vii°7/ii fully diminished, viiø7/V half", ["viio7/V", "viio7/ii", "viih7/V"].map(text => spelled(text, cMajor)).join(" | "), `F${sharp} A C E${flat} | C${sharp} E G B${flat} | F${sharp} A C E`);
        equal("spelling: A minor's vii°7/V, and V of its subtonic", ["viio7/V", "V/VII"].map(text => spelled(text, aMinor)).join(" | "), `D${sharp} F${sharp} A C | D F${sharp} A`);
        equal("spelling: a small numeral is minor and a flat moves the root, in major", ["iv", "bVI", "viio7", "iio"].map(text => spelled(text, cMajor)).join(" | "), `F A${flat} C | A${flat} C E${flat} | B D F A${flat} | D F A${flat}`);
        equal("spelling: the key's own as before", [["I7", cMajor], ["IV7", cMajor], ["V7", aMinor], ["iih7", aMinor], ["III7", aMinor], ["viio7", aMinor]].map(([text, key]) => spelled(text, key)).join(" | "), `C E G B | F A C E | E G${sharp} B D | B D F A | C E G B | G${sharp} B D F`);
        equal("spelling: A minor's I is major", spelled("I", aMinor), `A C${sharp} E`);
        const leading = C.chordFromNumeral("viio7/V", cMajor);
        equal("secondary: its target and the leading tone that rises to it", `${leading.target} ${leading.leadingPc} ${leading.goalPc} ${C.chordFromNumeral("V7", cMajor).leadingPc}`, "V 6 7 null");
        equal("figures: stacked by number, the third's accidental last (V7/V in E minor)", C.figuresFor(C.chordFromNumeral("V7/V", { fifths: 1, mode: "minor" }), { fifths: 1, mode: "minor" }).join(" "), `7 ${sharp}5 ${sharp}`);
        equal("numerals shown: a flat before the numeral and its target", ["bVI", "V7/bVI"].map(text => { const parts = C.numeralParts(text); return parts.numeral + parts.figures.join("") + parts.target; }).join(" "), `${flat}VI V7/${flat}VI`);
        check("analysis: the key's chords include every secondary dominant", ["V7/ii", "viio7/V", "V/vi", "viih7/IV"].every(text => C.keyChords(cMajor).some(chord => chord.numeral === text)) && C.keyChords(aMinor).some(chord => chord.numeral === "V7/iv"));
        const read = names => C.analyze(names.map(P), cMajor);
        equal("analysis: chords alike told apart by spelling", [read(["Eb5", "C5", "A4", "F#3"]).numeral, read(["C5", "A4", "F#4", "D#3"]).numeral].join(" "), "viio7/V viio7/iii");
        equal("analysis: the key's own before a secondary that sounds the same", read(["G4", "E4", "C4", "C3"]).numeral, "I");
        check("analysis: a chord spelled otherwise is found, and said to be", read(["A4", "Gb4", "D4", "D3"])?.numeral === "V/V" && read(["A4", "Gb4", "D4", "D3"]).spelled === false && read(["A4", "F#4", "D4", "D3"]).spelled === true);
        // The kinds of chords beyond the key an exercise drills, chosen or drawn.
        equal("chord kinds: each one's id", C.CHORD_FAMILIES.map(family => family.id).join(), "secondary,leading,mixture,picardy,neapolitan,augmented,mediant,commonTone,altered");
        equal("chord kinds: a major key's and a minor key's", `${C.familiesOf("major").join()} | ${C.familiesOf("minor").join()}`, "secondary,leading,mixture,neapolitan,augmented,mediant,commonTone,altered | secondary,leading,picardy,neapolitan,augmented");
        equal("chord kinds: the kind of each numeral", [["V7/V", "major"], ["viio7/V", "major"], ["viio43/ii", "major"], ["iv", "major"], ["iv", "minor"], ["bVI", "major"], ["viio7", "major"], ["viio6", "major"], ["iih65", "major"], ["ii65", "major"], ["I", "minor"], ["I", "major"], ["bII6", "major"], ["bII6", "minor"], ["It6", "minor"], ["Ger6", "major"], ["III", "major"], ["III", "minor"], ["bvi", "major"], ["cto7", "major"], ["V+7", "major"], ["bIII", "major"]].map(([text, mode]) => C.familyOf(text, mode) ?? "-").join(), "secondary,leading,leading,mixture,-,mixture,mixture,-,mixture,-,picardy,-,neapolitan,neapolitan,augmented,augmented,mediant,-,mediant,commonTone,altered,mixture");
        const draws = Array.from({ length: 200 }, (_, at) => ({ mode: at % 2 ? "minor" : "major", drawn: C.drawFamilies(at % 2 ? "minor" : "major", seeded(at * 7 + 1)) }));
        check("chord kinds drawn: one or two of the mode's, both counts drawn", draws.every(({ mode, drawn }) => drawn.length >= 1 && drawn.length <= 2 && drawn.every(id => C.familiesOf(mode).includes(id)))
            && draws.some(each => each.drawn.length === 1) && draws.some(each => each.drawn.length === 2));
        const readAs = names => C.analyze(names.map(P), cMajor)?.numeral;
        equal("analysis: chords borrowed from the minor, in C major", [readAs(["C5", "Ab4", "F4", "F3"]), readAs(["Eb5", "C5", "Ab4", "Ab2"]), readAs(["Ab4", "F4", "D4", "B2"]), readAs(["F4", "D4", "B3", "G#2"]), readAs(["C5", "Ab4", "D4", "F3"])].join(" "), "iv bVI viio7 viio7/vi iih65");

        // The Neapolitan and the augmented sixths: spelled, figured, named and read.
        equal("Neapolitan and augmented sixths: spelled", [["bII6", cMajor], ["bII6", aMinor], ["It6", cMajor], ["Fr6", cMajor], ["Ger6", cMajor], ["Ger6", aMinor]].map(([text, key]) => spelled(text, key)).join(" | "),
            `D${flat} F A${flat} | B${flat} D F | A${flat} F${sharp} C | A${flat} F${sharp} C D | A${flat} F${sharp} C D${sharp} | F D${sharp} A C`);
        equal("Neapolitan and augmented sixths: figured", [["bII6", cMajor], ["It6", cMajor], ["Fr6", cMajor], ["Ger6", cMajor], ["Ger6", aMinor]].map(([text, key]) => C.figuresFor(C.chordFromNumeral(text, key), key).join(" ")).join(" | "),
            `${flat}6 ${flat} | ${sharp}6 3 | ${sharp}6 4 3 | ${sharp}6 ${sharp}4 3 | ${sharp}6 5 3`);
        equal("Neapolitan and augmented sixths: named as Kostka and Payne name them", ["bII6", "bII", "It6", "Fr6", "Ger6", "bVI"].map(C.numeralText).join(" "), `N6 N It+6 Fr+6 Ger+6 ${flat}VI`);
        equal("Neapolitan and augmented sixths: read", [["F3", "Ab4", "Db5", "F5"], ["Ab2", "C4", "F#4", "C5"], ["Ab2", "C4", "D4", "F#4"], ["Ab2", "Eb4", "F#4", "C5"], ["Ab2", "D#4", "F#4", "C5"]].map(names => { const found = C.analyze(names.map(P), cMajor); return found ? `${found.numeral}${found.spelled ? "" : "?"}` : "-"; }).join(" "), "bII6 It6 Fr6 Ger6 Ger6");

        // Chromatic mediants, the common-tone diminished seventh and altered dominants (2.16.0).
        equal("chromatic mediants, ct°7 and V+: spelled", ["III", "VI", "biii", "bvi", "cto7", "V+", "V+7"].map(text => spelled(text, cMajor)).join(" | "),
            `E G${sharp} B | A C${sharp} E | E${flat} G${flat} B${flat} | A${flat} C${flat} E${flat} | C D${sharp} F${sharp} A | G B D${sharp} | G B D${sharp} F`);
        equal("ct°7 and V+: figured and named", [["cto7"], ["V+"], ["V+7"]].map(([text]) => `${C.numeralText(text)} ${C.figuresFor(C.chordFromNumeral(text, cMajor), cMajor).join(" ")}`).join(" | "), `ct${dim}7 6 ${sharp}4 ${sharp}2 | V+ ${sharp}5 | V+7 7 ${sharp}5`);
        equal("chromatic mediants, ct°7 and V+: read (E G# B is still V/vi)", [["C3", "D#4", "F#4", "A4"], ["E3", "G#3", "B3", "E4"], ["Eb3", "Gb3", "Bb3", "Eb4"], ["Ab2", "Cb4", "Eb4", "Ab4"], ["G2", "B3", "D#4", "G4"]].map(names => C.analyze(names.map(P), cMajor)?.numeral ?? "-").join(" "), "cto7 V/vi biii bvi V+");

        // Many plans of each kind and two together: each kind chosen in the
        // exercise (one kind in each phrase), no more than one in four chords
        // a phrase (or one a kind; borrowed chords in a row once), each secondary before its target, sevenths
        // with somewhere to go, no cross relation the bass makes certain, a
        // Picardy third on a closing tonic.
        const KIND_SETS = [["secondary"], ["leading"], ["mixture"], ["picardy"], ["secondary", "mixture"], ["leading", "picardy"], ["secondary", "leading"], ["leading", "mixture"],
            ["neapolitan"], ["augmented"], ["neapolitan", "augmented"], ["augmented", "mixture"], ["neapolitan", "picardy"], ["augmented", "leading"],
            ["mediant"], ["commonTone"], ["altered"], ["mediant", "altered"], ["commonTone", "secondary"]];
        const faults = [];
        let drawn = 0;
        for (const kinds of KIND_SETS) for (const mode of ["major", "minor"]) for (const harmonic of C.HARMONIC_RHYTHMS) for (const [form, cadence] of [["phrase", "PAC"], ["phrase", "HC"], ["phrase", "DC"], ["phrase", "PC"], ["parallel", "any"], ["contrasting", "any"]]) {
            const families = kinds.filter(kind => C.familiesOf(mode).includes(kind));
            if (!families.length) continue;
            const key = { fifths: 0, mode };
            const plan = C.phrasePlan({ key, mode, form, cadence, harmonic, families, random: seeded(drawn * 211 + 5) });
            drawn += 1;
            const label = `${kinds.join("+")} ${mode} ${harmonic} ${form} ${cadence}`;
            if (!plan) {
                faults.push(`${label}: none`);
                continue;
            }
            const walked = families.filter(kind => kind !== "picardy");
            const kindAt = plan.numerals.map(text => C.familyOf(text, mode));
            // Every kind, or in one phrase with two kinds at least one; none
            // needed when there's no room: a Neapolitan or an augmented sixth
            // before a plagal cadence, a Neapolitan before a half cadence (or in a
            // period's second phrase, after a parallel period's opening, and there
            // a chromatic mediant or ct°7, which prolong the tonic, too).
            const noRoom = (cadence === "PC" && walked.every(kind => ["neapolitan", "augmented", "altered"].includes(kind))) || (cadence === "HC" && walked.every(kind => ["neapolitan", "altered"].includes(kind)));
            const missing = walked.filter(kind => !kindAt.includes(kind));
            // The Neapolitan and an augmented sixth can't share a phrase, and in a
            // parallel period the second may have no room for either.
            const oneOrMore = (form === "phrase" && walked.length > 1) || (form === "parallel" && walked.includes("neapolitan") && walked.includes("augmented"));
            if (!noRoom && walked.length && (oneOrMore ? missing.length === walked.length : missing.length)) faults.push(`${label}: no ${missing.join("+")}`);
            kindAt.filter(kind => kind && !families.includes(kind)).forEach(kind => faults.push(`${label}: ${kind} not asked for`));
            let from = 0;
            plan.shape.ends.forEach((end, at) => {
                const inPhrase = C.chromaticRun(plan.numerals.slice(from, end.at + 1), mode).filter(kind => kind !== "picardy");
                if (inPhrase.length > Math.max(1, walked.length, Math.floor((end.at + 1 - from) / 4))) faults.push(`${label}: phrase ${at + 1} has ${inPhrase.length}`);
                if (walked.length === 1 && !inPhrase.length && !noRoom && !(at === 1 && (walked[0] === "neapolitan" || (form === "parallel" && ["mediant", "commonTone"].includes(walked[0]))))) faults.push(`${label}: phrase ${at + 1} has none`);
                from = end.at + 1;
            });
            const closesOnTonic = ["PAC", "IAC", "PC"].includes(plan.shape.ends.at(-1).cadence);
            const picardy = plan.numerals.at(-1) === "I" && mode === "minor";
            if (picardy !== (families.includes("picardy") && closesOnTonic)) faults.push(`${label}: last ${plan.numerals.at(-1)}`);
            const chords = plan.numerals.map(text => C.chordFromNumeral(text, key));
            plan.numerals.forEach((text, k) => {
                const next = chords[k + 1];
                if (text.includes("/") && !(next && (next.pcs[0] === chords[k].goalPc || (text.endsWith("/V") && /^[Ii]64$/.test(plan.numerals[k + 1]))))) faults.push(`${label}: ${text} before ${plan.numerals[k + 1]}`);
                if (chords[k].seventh && next && !next.pcs.some(pc => [0, 1, 2].includes(((chords[k].pcs[3] - pc) % 12 + 12) % 12))) faults.push(`${label}: ${text}'s seventh before ${plan.numerals[k + 1]}`);
                // An augmented sixth just before V or a cadential six-four, the German only there; the Neapolitan's ♭2 with somewhere to fall.
                if (/^(It|Fr|Ger)6$/.test(text) && !(/^[Ii]64$/.test(plan.numerals[k + 1] ?? "") || (text !== "Ger6" && plan.numerals[k + 1] === "V"))) faults.push(`${label}: ${text} before ${plan.numerals[k + 1]}`);
                if (C.familyOf(text, mode) === "neapolitan" && !(next && [0, 11, 1].some(step => next.pcs.includes((chords[k].pcs[0] - 1 - (step === 11 ? 1 : 0) + 12) % 12) || next.pcs.includes(chords[k].pcs[0])))) faults.push(`${label}: ${text} before ${plan.numerals[k + 1]}`);
                // ct°7 between two I's; an altered dominant before I (or vi); a chromatic mediant before I, I6 or IV.
                if (text === "cto7" && !(plan.numerals[k - 1] === "I" && plan.numerals[k + 1] === "I")) faults.push(`${label}: ${plan.numerals[k - 1]} ${text} ${plan.numerals[k + 1]}`);
                if (C.familyOf(text, mode) === "altered" && !["I", "vi"].includes(plan.numerals[k + 1])) faults.push(`${label}: ${text} before ${plan.numerals[k + 1]}`);
                if (C.familyOf(text, mode) === "mediant" && !["I", "I6", "IV"].includes(plan.numerals[k + 1])) faults.push(`${label}: ${text} before ${plan.numerals[k + 1]}`);
                // A lowered sixth (A♭ in C) kept or falling a half step.
                if (mode === "major" && next && chords[k].tones.some(tone => tone.letter === 5 && tone.alter === -1) && !next.pcs.includes(8) && !next.pcs.includes(7)) faults.push(`${label}: ${text} to ${plan.numerals[k + 1]}, the lowered sixth astray`);
                // No cross relation the bass makes certain: a letter altered in one chord's bass alone.
                if (next && chords[k].tones.some(x => next.tones.some(y => x.letter === y.letter && x.alter !== y.alter && (chords[k].bass.letter === x.letter) !== (next.bass.letter === y.letter)))) faults.push(`${label}: ${text} to ${plan.numerals[k + 1]}, a cross relation`);
            });
        }
        equal("chord kinds: each kind asked for comes, one in four chords at most, secondaries before their targets, a Picardy third on a closing tonic", faults.join(" | "), "");
        check("chord kinds: any cadence makes a phrase, not a fixed progression", C.fourPartExercise({ form: "numerals", chords: ["secondary"], random: seeded(8) })?.phrases?.form === "phrase");
        equal("chord kinds: one Maestro doesn't know", C.fourPartExercise({ form: "numerals", chords: ["atonal"] }), null);
        const mixtureInMinor = C.fourPartExercise({ form: "numerals", mode: "minor", tonic: "A", chords: ["mixture"], random: seeded(4) });
        check("chord kinds: another mode's are left out (mixture in A minor is one of the fixed progressions)", mixtureInMinor !== null && mixtureInMinor.phrases === null && mixtureInMinor.numerals.every(text => !C.familyOf(text, "minor")));
        let picardyAsked = 0;
        for (let at = 0; at < 12; at++) if (C.fourPartExercise({ form: "numerals", mode: "minor", tonic: "D", chords: ["picardy"], random: seeded(at + 40) })?.numerals.at(-1) === "I") picardyAsked += 1;
        equal("Picardy third: any cadence is a tonic one, so it always comes", picardyAsked, 12);

        // Exercises in every form answered without an error or a misspelling.
        let answered = 0, tried = 0;
        for (const form of C.FORMS) for (const [phrases, cadence] of [["phrase", "any"], ["phrase", "HC"], ["parallel", "any"], ["contrasting", "any"]]) for (const harmonic of ["half", "quarter"]) {
            const mode = tried % 2 ? "minor" : "major";
            const tonic = C.FOURPART_KEYS[mode][(tried * 7) % 15];
            const kinds = KIND_SETS[tried % KIND_SETS.length];
            const exercise = C.fourPartExercise({ form, tonic, mode, phrases, cadence, harmonic, chords: kinds, embellished: form !== "numerals" && tried % 3 === 0, random: seeded(tried * 19 + 11) });
            tried += 1;
            const model = exercise && C.modelAnswer(exercise, { random: seeded(tried + 3) });
            const said = model ? rules(C.checkFourPart(model)) : [];
            if (model && !errorsIn(model).length && !unwrittenIn(model) && !["spelling", "crossRelation", "borrowedSixth"].some(rule => said.includes(rule)) && C.readExercise(C.exerciseText(exercise))) answered += 1;
            else check(`chord kinds, answered: ${kinds.join("+")} ${form} ${phrases} ${cadence} ${harmonic} in ${tonic} ${mode}`, false);
        }
        equal("chord kinds: every form, kept, and answered without an error, a misspelling, a cross relation or a lowered sixth astray", answered, tried);

        // The rules, on exercises written out.
        const fourParts = (numerals, lines, form = "numerals") => C.readExercise(["Maestro exercise 1", "Test", `kind\tfourpart\t${form}\t-`, "key\t0\tmajor", `numerals\t${numerals}`,
            ...["Soprano", "Alto", "Tenor", "Bass"].map((voice, v) => `voice\t${v < 2 ? 1 : 2}\t${v < 2 ? "treble" : "bass"}\t${form === "soprano" && v === 0 ? "given" : "written"}\t${voice}\t${lines[v]}`)].join("\n"));
        const upper = ["32h 33h 32h 32h", "30h 29h 29h 30h", "28h 28h 27h 28h"];
        const rising = fourParts("I V65/V V I", [...upper, "21h 17+1h 18h 21h"]);
        check("secondary leading tone: F#, in the bass, rising to G, nothing wrong", rising !== null && !errorsIn(rising).length && !rules(C.checkFourPart(rising)).includes("spelling"));
        const leaping = fourParts("I V65/V V64 I", [...upper, "21h 17+1h 22h 21h"]);
        check("secondary leading tone: F# in the bass leaping to D", leaping !== null && has(C.checkFourPart(leaping), "secondaryTone"));
        const doubled = fourParts("I V65/V V I", ["32h 33h 32h 32h", "30h 31+1h 29h 30h", "28h 28h 27h 28h", "21h 17+1h 18h 21h"]);
        check("secondary leading tone: doubled", doubled !== null && C.checkFourPart(doubled).some(each => each.rule === "doubled" && each.text.includes("V65/V")));
        const misspelled = fourParts("I V65/V V I", [...upper, "21h 18-1h 18h 21h"]);
        check("spelling: Gb for V65/V's F#", misspelled !== null && C.checkFourPart(misspelled).some(each => each.rule === "spelling" && each.text.startsWith(`G${flat} here is F${sharp}`)));
        const sopranoMisspelled = fourParts("I V65/V V I", [...upper, "21h 18-1h 18h 21h"], "soprano");
        check("spelling: harmonizing a soprano, a chord spelled as another", sopranoMisspelled !== null && has(C.checkFourPart(sopranoMisspelled), "spelling"));
        const chromatic = fourParts("I ii6 V/V V", ["35h 36h 36h 36h", "32h 33h 33h 34h", "30h 31h 31+1h 32h", "21h 24h 22h 18h"]);
        check("a chromatic half step, F to F#, in the tenor: no augmented leap", chromatic !== null && !errorsIn(chromatic).length);
        // Cross relations and the lowered sixth (2.16.0).
        const crossed = fourParts("iv V7/V", ["35h 35h", "33-1h 31+1h", "31h 26h", "24h 22h"]);
        check("cross relation: Ab in the alto, then A in the tenor", crossed !== null && C.checkFourPart(crossed).some(each => each.rule === "crossRelation" && each.level === "warning" && each.text.includes(`A${flat} in the alto`)));
        const oneVoice = fourParts("iv V7/V", ["35h 35h", "33-1h 33h", "31h 31+1h", "24h 22h"]);
        check("cross relation: none when the alto itself moves Ab to A; the lowered sixth rising is a warning", oneVoice !== null && !has(C.checkFourPart(oneVoice), "crossRelation") && C.checkFourPart(oneVoice).some(each => each.rule === "borrowedSixth" && each.level === "warning"));
        const falling = fourParts("iv V", ["35h 34h", "33-1h 32h", "31h 29h", "24h 18h"]);
        check("lowered sixth: Ab falling to G, nothing to say", falling !== null && !has(C.checkFourPart(falling), "borrowedSixth") && !has(C.checkFourPart(falling), "crossRelation"));
        const bassDown = fourParts("bVI iv", ["35h 35h", "30-1h 31h", "26-1h 26-1h", "19-1h 17h"]);
        check("lowered sixth: kept in the tenor, and the bass leaping down from it", bassDown !== null && !has(C.checkFourPart(bassDown), "borrowedSixth"));
        // V7/V to V7: the leading tone may fall chromatically to the seventh,
        // keeping the change in one voice (2.16.0); rising, the seventh's F is
        // left to another voice.
        const fallsToSeventh = fourParts("I V7/V V7 I", ["32h 31+1h 31h 30h", "30h 28h 27h 28h", "28h 26h 25h 25h", "21h 22h 18h 21h"]);
        check("secondary leading tone: F# in the soprano falling to V7's F, nothing wrong", fallsToSeventh !== null && !errorsIn(fallsToSeventh).length && !has(C.checkFourPart(fallsToSeventh), "crossRelation"));
        const risesPastSeventh = fourParts("I V7/V V7 I", ["32h 31+1h 32h 32h", "30h 28h 27h 28h", "28h 26h 24h 23h", "21h 22h 18h 21h"]);
        check("secondary leading tone: F# rising to G, V7's F in the tenor a cross relation", risesPastSeventh !== null && !has(C.checkFourPart(risesPastSeventh), "secondaryTone") && has(C.checkFourPart(risesPastSeventh), "crossRelation"));
        // A note entered is spelled as the chord there has it, else as the key
        // there does (2.16.0; before, always by the signature); harmonizing a
        // soprano, as the given line last spelled the letter, so the chord isn't told.
        const onsetOf = (exercise, k) => C.chordSpans(exercise.harmonicRhythm)[k].onset;
        const F4 = P("F4").step, C4 = P("C4").step;
        const toG = C.fourPartExercise({ form: "numerals", tonic: "C", mode: "major", progression: ["I", "IV", "V", "I", "ii", "V", "I"], keyChange: { at: 4, key: { fifths: 1, mode: "major" } }, random: seeded(5) });
        check("entering a note: F in IV, F in C major's I, F# in G major's V and I after the pivot", toG !== null
            && C.entryAlter(toG, F4, onsetOf(toG, 1)) === 0 && C.entryAlter(toG, F4, onsetOf(toG, 0)) === 0
            && C.entryAlter(toG, F4, onsetOf(toG, 5)) === 1 && C.entryAlter(toG, F4, onsetOf(toG, 6)) === 1);
        const tonicized = fourParts("I V/V V I", ["32h 33h 32h 32h", "28h 29h 29h 28h", "25h 24+1h 25h 25h", "21h 22h 18h 21h"]);
        check("entering a note: V/V's F#, and C, not in it, by the key", tonicized !== null && C.entryAlter(tonicized, F4, onsetOf(tonicized, 1)) === 1 && C.entryAlter(tonicized, C4, onsetOf(tonicized, 1)) === 0);
        const harmonizing = fourParts("I V/V V I", ["32h 33h 32h 32h", "28h 29h 29h 28h", "25h 24+1h 25h 25h", "21h 22h 18h 21h"], "soprano");
        check("entering a note, harmonizing a soprano: F by the signature under V/V, the chord not told", harmonizing !== null && C.entryAlter(harmonizing, F4, onsetOf(harmonizing, 1)) === 0);
        const borrowed = fourParts("I IV iv I", ["35h 36h 36h 35h", "32h 33h 33-1h 32h", "28h 28h 28h 28h", "21h 17h 17h 21h"]);
        const sounded = borrowed && C.entryPitch(borrowed, 68, onsetOf(borrowed, 2));
        check("entering a pitch: 68 in iv is Ab4, as the chord spells it, not G#4", Boolean(sounded) && N.pitchName(sounded) === N.pitchName(P("Ab4")) && C.entryPitch(borrowed, 66, onsetOf(borrowed, 0)).step === P("F#4").step);
        // Exercises whose answers left a chromatic change to another voice
        // (2.16.0): a given soprano's or bass's V7/V before V7, a parallel
        // period's soprano copied into ii°6, a bass note into an enharmonic
        // pivot spelled as the key left hears it.
        const crossedBefore = [
            [3350, { form: "soprano", tonic: "C", mode: "minor", phrases: "parallel", chords: ["secondary"] }],
            [3350, { form: "figured", tonic: "C", mode: "minor", phrases: "parallel", chords: ["secondary"] }],
            [1334, { form: "soprano", tonic: "C", mode: "major", phrases: "parallel", chords: ["mixture"] }],
            [9248, { form: "numerals", tonic: "A", mode: "minor", phrases: "parallel", harmonic: "mixed", chords: ["neapolitan"], modulation: ["altered", "enharmonic"] }]
        ].filter(([seed, options]) => {
            const random = seeded(seed);
            const exercise = C.fourPartExercise({ harmonic: "half", ...options, random });
            const model = exercise && C.modelAnswer(exercise, { random });
            return !model || has(C.checkFourPart(model), "crossRelation");
        });
        equal("cross relations: none left in answers that had one (V7/V before V7, a copied soprano, into an enharmonic pivot)", crossedBefore.length, 0);
        // The augmented sixth opens out to the fifth; its ♭6 and ♯4 aren't doubled; the Neapolitan's ♭2 falls.
        const opening = fourParts("It6 V", ["35h 34h", "31+1h 32h", "28h 29h", "19-1h 18h"]);
        check("augmented sixth: Ab down and F# up to G, nothing wrong", opening !== null && !has(C.checkFourPart(opening), "augmentedSixth") && !has(C.checkFourPart(opening), "doubled") && !has(C.checkFourPart(opening), "chord"));
        const closing = fourParts("It6 V", ["35h 34h", "31+1h 29h", "28h 32h", "19-1h 18h"]);
        check("augmented sixth: F# falling to D, an error", closing !== null && C.checkFourPart(closing).some(each => each.rule === "augmentedSixth" && each.level === "error" && each.text.startsWith(`F${sharp} in the alto`)));
        const doubledSharp = fourParts("It6 V", ["38+1h 39h", "35h 34h", "31+1h 32h", "19-1h 18h"]);
        check("augmented sixth: F# doubled", doubledSharp !== null && C.checkFourPart(doubledSharp).some(each => each.rule === "doubled" && each.text.startsWith(`F${sharp} in It+6`)));
        const neapolitanDown = fourParts("bII6 V", ["36-1h 34h", "33-1h 32h", "31h 29h", "17h 18h"]);
        check("Neapolitan: Db falling a diminished third to B, nothing to say", neapolitanDown !== null && !has(C.checkFourPart(neapolitanDown), "neapolitan") && !errorsIn(neapolitanDown).length);
        const neapolitanUp = fourParts("bII6 V", ["36-1h 36h", "33-1h 32h", "31h 29h", "17h 18h"]);
        check("Neapolitan: Db rising to D, a warning", neapolitanUp !== null && C.checkFourPart(neapolitanUp).some(each => each.rule === "neapolitan" && each.level === "warning"));
        // ct°7's neighbors move by step; V+'s raised fifth rises.
        const neighbors = fourParts("I cto7 I", ["32h 33h 32w", "30h 29+1h 30w", "25h 24+1h 25w", "21h 21h 21w"]);
        check("ct°7: C held, D# and F# by step, nothing to say", neighbors !== null && !has(C.checkFourPart(neighbors), "commonTone") && !errorsIn(neighbors).length && !has(C.checkFourPart(neighbors), "chord"));
        const ctLeaping = fourParts("I cto7 I", ["32h 33h 32w", "30h 29+1h 30w", "25h 24+1h 28w", "21h 21h 21w"]);
        check("ct°7: F# leaping up to C, a warning", ctLeaping !== null && C.checkFourPart(ctLeaping).some(each => each.rule === "commonTone" && each.level === "warning"));
        const fifthRising = fourParts("V+ I", ["36+1h 37h", "32h 32h", "27h 28h", "18h 21h"]);
        check("V+: D# rising to E, nothing to say", fifthRising !== null && !has(C.checkFourPart(fifthRising), "raisedFifth"));
        const fifthFalling = fourParts("V+ I", ["36+1h 35h", "32h 32h", "27h 28h", "18h 21h"]);
        check("V+: D# falling to C, a warning", fifthFalling !== null && C.checkFourPart(fifthFalling).some(each => each.rule === "raisedFifth" && each.level === "warning"));
        // The Picardy third: A C# E at the end of A minor is I; before the end, V/iv.
        const inMinor = (numerals, lines, form = "numerals") => C.readExercise(C.exerciseText(fourParts(numerals, lines, form)).replace("key\t0\tmajor", "key\t0\tminor"));
        const picardyLines = ["33h 33h 32+1h 33h", "30h 31h 30h 30h", "28h 29h 27h 28+1h", "19h 22h 23h 19h"];
        const picardyWritten = inMinor("i iv V I", picardyLines);
        check("Picardy third: asked for, written, no error", picardyWritten !== null && !errorsIn(picardyWritten).length);
        const picardyHarmonized = inMinor("i iv V I", picardyLines, "soprano");
        equal("Picardy third: harmonizing a soprano, the last chord read as I", picardyHarmonized && C.analysisLine(picardyHarmonized).map(each => each.text).join(" "), "i iv V I");
        equal("Picardy third: the same notes before the end read as V/iv", C.analyze(["A4", "E4", "C#4", "A2"].map(P), aMinor)?.numeral, "V/iv");
    }

    // ---- 2.11.0: each rule named, the styles, and the rules they differ in.
    {
        const R = exercise => C.withStyle(exercise, "renaissance");
        const levelOf = (list, rule, bar) => list.find(each => each.rule === rule && each.bar === bar)?.level ?? null;
        // Styles: each kind's own first, kept with the exercise.
        equal("styles: species, Fux strict first", C.STYLES.species.map(style => style.id).join(), "fux,renaissance");
        equal("styles: four parts, common practice first", C.STYLES.fourpart.map(style => style.id).join(), "common,bach");
        equal("styles: an exercise without one is in its kind's first", `${C.styleOf(first)} ${C.styleOf(satb)} ${C.styleOf(C.cantusExercise({ mode: "dorian", final: "D" }))}`, "fux common null");
        check("styles: another kind's style, or none known, changes nothing", C.withStyle(first, "bach") === first && C.withStyle(first, "fux") === first && C.withStyle(C.cantusExercise({ mode: "dorian", final: "D" }), "fux").style === undefined);
        equal("styles: a new exercise takes the style asked for", C.styleOf(C.speciesExercise({ species: 2, cantus: short, cantusBelow: true, mode: "dorian", final: "D", style: "renaissance" })), "renaissance");
        const keptStyle = C.exerciseText(R(first));
        equal("styles: kept on the line after the key", keptStyle.split("\n")[4], "style\trenaissance");
        equal("styles: and read back", C.styleOf(C.readExercise(keptStyle)), "renaissance");
        check("styles: the first style isn't written, so 2.10.0 still opens it", !C.exerciseText(first).includes("style") && !C.exerciseText(C.withStyle(R(first), "fux")).includes("style"));
        equal("styles: four parts keep Bach's", C.styleOf(C.readExercise(C.exerciseText(C.withStyle(written, "bach")))), "bach");
        equal("styles: another kind's style isn't read", C.readExercise(keptStyle.replace("style\trenaissance", "style\tbach")), null);
        equal("styles: the first style written out isn't read", C.readExercise(keptStyle.replace("style\trenaissance", "style\tfux")), null);
        equal("styles: an unknown one isn't read", C.readExercise(keptStyle.replace("style\trenaissance", "style\tbaroque")), null);
        check("styles: which rules each judges", C.rulesFor(first).some(rule => rule.id === "ninthEighth") && !C.rulesFor(first).some(rule => rule.id === "run")
            && C.rulesFor(R(first)).some(rule => rule.id === "run") && !C.rulesFor(R(first)).some(rule => rule.id === "ninthEighth")
            && !C.rulesFor(written).some(rule => rule.id === "bassSpacing") && C.rulesFor(C.withStyle(written, "bach")).some(rule => rule.id === "bassSpacing")
            && C.rulesFor(C.cantusExercise({ mode: "dorian", final: "D" })).some(rule => rule.id === "climax"));

        // Hidden fifths and octaves in two voices: Fux minds any similar motion into them.
        const byStep = variant({ 3: "F4", 4: "G4" });
        check("hidden, Fux: similar motion into an octave, the upper voice by step", has(C.checkSpecies(byStep), "hidden", 5));
        check("hidden, Renaissance: by step, no fault", !has(C.checkSpecies(R(byStep)), "hidden", 5));
        check("hidden, Renaissance: the upper voice leaping still is", has(C.checkSpecies(R(variant({ 3: "B3", 4: "D4" }))), "hidden", 5));
        // Fifths on successive downbeats in third species.
        const third = C.speciesExercise({ species: 3, cantus: short, cantusBelow: true, mode: "dorian", final: "D" });
        const downbeatFifths = fill(third, ["A3", "B3", "C4", "D4", "C4", "D4", "E4", "C4", "B3", "C4", "D4", "C#4", "D4"]);
        equal("downbeats, Fux: fifths on successive downbeats in third species are an error", levelOf(C.checkSpecies(downbeatFifths), "downbeats", 2), "error");
        equal("downbeats, Renaissance: a warning", levelOf(C.checkSpecies(R(downbeatFifths)), "downbeats", 2), "warning");
        // 9-8 above the cantus.
        const ninth = fill(fourth, [null, "A3", "A3", "F4", "F4", "E4", "D4"]);
        equal("9-8, Fux: a weaker suspension, a warning", levelOf(C.checkSpecies(ninth), "ninthEighth", 3), "warning");
        check("9-8, Renaissance: no fault", !has(C.checkSpecies(R(ninth)), "ninthEighth"));
        check("9-8: a 7-6 isn't one", !has(C.checkSpecies(suspended), "ninthEighth"));
        // The line's guidelines: Renaissance only.
        const thirds = variant({ 5: "A3", 6: "C4", 7: "B3", 8: "A3" });
        check("runs: four thirds in a row, Renaissance", has(C.checkSpecies(R(thirds)), "run"));
        check("runs: not in Fux strict", !has(C.checkSpecies(thirds), "run"));
        const twice = variant({ 2: "E4" });
        check("high point: twice, Renaissance", has(C.checkSpecies(R(twice)), "climax"));
        check("high point: not in Fux strict", !has(C.checkSpecies(twice), "climax"));
        // The double neighbor, in either style.
        const doubleNeighbor = fill(third, ["D4", "E4", "C4", "D4", "F4", "E4", "D4", "C4"]);
        check("double neighbor: D E C D, then on up", !has(C.checkSpecies(doubleNeighbor), "weakBeat", 1) && !has(C.checkSpecies(R(doubleNeighbor)), "weakBeat", 1));
        check("double neighbor: before the next downbeat is written", !has(C.checkSpecies(fill(third, ["D4", "E4", "C4", "D4"])), "weakBeat", 1));
        check("double neighbor: D C E D", !has(C.checkSpecies(fill(third, ["D4", "C4", "E4", "D4", "C4"])), "weakBeat", 1));
        check("double neighbor: turning back into the downbeat is a fault", has(C.checkSpecies(fill(third, ["D4", "E4", "C4", "D4", "C4"])), "weakBeat", 1));
        check("double neighbor: the last note not the first is a fault", has(C.checkSpecies(fill(third, ["D4", "E4", "C4", "B3"])), "weakBeat", 1));
        // Leaps by the rule they break.
        check("leaps: an augmented one", has(C.checkSpecies(variant({ 1: "G#4" })), "augmented", 2) || has(C.checkSpecies(variant({ 1: "G#4" })), "mode", 2));
        check("leaps: a seventh", has(C.checkSpecies(variant({ 1: "G4", 2: "F4" })), "leap", 2) || has(C.checkSpecies(variant({ 1: "G4" })), "leap", 2));

        // Four parts: the styles, and the rules new in 2.11.0.
        const wide = changed({ "2:0": "C4", "3:0": "C2" });
        check("tenor and bass apart, common practice: no limit", !has(C.checkFourPart(wide), "bassSpacing"));
        check("tenor and bass apart, Bach's chorales: within a twelfth", has(C.checkFourPart(C.withStyle(wide, "bach")), "bassSpacing", 1));
        const progression = (numerals, lines) => write(C.fourPartExercise({ form: "numerals", tonic: "C", mode: "major", progression: numerals }), lines);
        const close = progression(["V", "I"], [["G4", "C5"], ["D4", "E4"], ["B3", "C4"], ["G3", "C3"]]);
        check("contrary octaves at the close, common practice: a warning", has(C.checkFourPart(close), "contrary", 1));
        check("contrary octaves at the close, Bach's chorales: none", !has(C.checkFourPart(C.withStyle(close, "bach")), "contrary"));
        const unequal = progression(["viio", "I"], [["D5", "C5"], ["F4", "G4"], ["D4", "E4"], ["B2", "C3"]]);
        equal("unequal fifths: a diminished fifth to a perfect one, with the bass", levelOf(C.checkFourPart(unequal), "unequal", 1), "warning");
        check("unequal fifths: a perfect fifth to a diminished one is fine", !has(C.checkFourPart(progression(["I", "viio6"], [["G4", "F4"], ["E4", "D4"], ["C4", "B3"], ["C3", "D3"]])), "unequal"));
        const hiddenAgainst = progression(["IV", "I"], [["A4", "C5"], ["F4", "E4"], ["C4", "G3"], ["F2", "C3"]]);
        equal("hidden, four parts: an inner voice moving against them makes it a warning", levelOf(C.checkFourPart(hiddenAgainst), "hidden", 1), "warning");
        const hiddenAlone = progression(["IV", "I"], [["A4", "C5"], ["F4", "G4"], ["C4", "E4"], ["F2", "C3"]]);
        equal("hidden, four parts: with none, an error", levelOf(C.checkFourPart(hiddenAlone), "hidden", 1), "error");
        const rising = progression(["V43", "I6"], [["F4", "G4"], ["B3", "C4"], ["G3", "G3"], ["D3", "E3"]]);
        check("V4/3 to I6: the seventh may rise in tenths with the bass", !has(C.checkFourPart(rising), "seventh") && !has(C.checkFourPart(C.withStyle(rising, "bach")), "seventh"));
        check("V4/3: rising into I in root position is still a fault", has(C.checkFourPart(progression(["V43", "I"], [["F4", "G4"], ["B3", "C4"], ["G3", "E3"], ["D3", "C3"]])), "seventh"));
        // Rules no other test reports.
        check("fourth species: a dissonance tied over is no preparation", has(C.checkSpecies(fill(fourth, [null, "A3", "A3", "E4", "E4", "C#4", "D4"])), "preparation", 2));
        check("own cantus: a raised note in the middle", cantusRules(["D4", "E4", "C#4", "D4", "F4", "E4", "D4"]).includes("inflection"));
        check("own cantus: a range of a third", cantusRules(["D4", "E4", "F4", "E4", "D4", "E4", "F4", "E4", "D4"]).includes("narrow"));
        const sopranoGiven = C.readExercise(C.exerciseText(written).replace("kind\tfourpart\tnumerals", "kind\tfourpart\tsoprano").replace(/(voice\t1\ttreble\t)written(\tSoprano)/, "$1given$2"));
        check("four parts: a chord of one's own with no third", sopranoGiven !== null && has(C.checkFourPart(C.setNote(sopranoGiven, 1, 0, P("G4"))), "third", 1));
    }

    // ---- Goals (2.16.0): non-chord tones asked for, in the voices written.
    {
        const dash = String.fromCodePoint(0x2013);
        equal("goals: each kind's id", C.GOAL_KINDS.map(kind => kind.id).join(), "passing,accented,neighbor,appoggiatura,escape,neighborgroup,suspension,sus43,sus76,sus98,sus23,retardation,pedal,basspedal,anticipation,twopassing,twosuspension,twoappoggiatura");
        equal("goals: each kind's group", C.GOAL_GROUPS.map(group => `${group.label}: ${C.GOAL_KINDS.filter(kind => kind.group === group.id).map(kind => kind.label).join(", ")}`).join("; "), `Single: Passing tones, Accented passing, Neighbors, Appoggiaturas, Escape tones, Neighbor groups, Anticipations; Held: Suspensions, 4${dash}3, 7${dash}6, 9${dash}8, 2${dash}3 in the bass, Retardations, Pedal points, Bass pedals; Two voices: Passing tones, Suspensions, Appoggiaturas`);
        equal("goals: later kinds in words", [{ kind: "accented", count: 1 }, { kind: "escape", count: 1 }, { kind: "sus43", count: 2 }, { kind: "sus23", count: 1 }, { kind: "twopassing", count: 1 }, { kind: "twosuspension", count: 2 }].map(C.goalWords).join("; "), `an accented passing tone; an escape tone; 2 suspensions (4${dash}3); a bass suspension (2${dash}3); a pair of passing tones; 2 double suspensions`);
        equal("goals: a neighbor group and a pedal point in words", [{ kind: "neighborgroup", count: 1 }, { kind: "pedal", count: 2 }, { kind: "basspedal", count: 1 }].map(C.goalWords).join("; "), "a neighbor group; 2 pedal points; a bass pedal");
        equal("goals: figured bass leaves the bass's kinds out", C.GOAL_KINDS.filter(kind => !C.goalSuits(kind.id, "figured")).map(kind => kind.id).join(), "sus23,basspedal");
        check("goals: soprano and numerals suit every kind", C.GOAL_KINDS.every(kind => C.goalSuits(kind.id, "soprano") && C.goalSuits(kind.id, "numerals")));
        equal("goals: the rare left out of Random draws", C.GOAL_KINDS.filter(kind => kind.rare).map(kind => kind.id).join(), "sus23,twopassing");
        check("goals: Random never draws the rare", Array.from({ length: 200 }, (_, at) => C.drawGoalKinds(seeded(at))).flat().every(id => !C.GOAL_KINDS.find(kind => kind.id === id).rare));
        equal("goals: in words", [{ kind: "passing", count: 3 }, { kind: "suspension", count: 1 }, { kind: "anticipation", count: 1 }, { kind: "neighbor", count: 2 }].map(C.goalWords).join("; "), "3 passing tones; a suspension; an anticipation; 2 neighboring tones");
        const plain = C.fourPartExercise({ form: "numerals", tonic: "C", mode: "major", progression: ["I", "vi", "IV", "ii6", "V", "I"], rhythm: ["h", "h", "h", "h", "h", "h"] });
        const asked = text => C.readExercise(C.exerciseText(plain).replace(/(\nnumerals\t[^\n]*\n)/, `$1goals\t${text}\n`));
        const goaled = asked("passing:2 suspension:1");
        equal("goals: read from the file", JSON.stringify(goaled?.goals), '[{"kind":"passing","count":2},{"kind":"suspension","count":1}]');
        equal("goals: written back as read", goaled && C.exerciseText(goaled), goaled && C.exerciseText(C.readExercise(C.exerciseText(goaled))));
        equal("goals: later kinds read from the file", JSON.stringify(asked("accented:1 sus43:1 twoappoggiatura:1")?.goals), '[{"kind":"accented","count":1},{"kind":"sus43","count":1},{"kind":"twoappoggiatura","count":1}]');
        check("goals: none, no line", !C.exerciseText(plain).includes("goals"));
        equal("goals: a neighbor group and a pedal point read from the file", JSON.stringify(asked("neighborgroup:1 pedal:1")?.goals), '[{"kind":"neighborgroup","count":1},{"kind":"pedal","count":1}]');
        for (const [text, why] of [["cambiata:1", "a kind not known"], ["passing:0", "none of a kind"], ["passing:1 passing:2", "a kind twice"], ["suspension:1 passing:1", "out of order"], ["passing:1 neighbor:1 suspension:1 anticipation:1", "four"], ["", "an empty line"], ["passing:1,neighbor:1", "a list run together"], ["sus65:1", "a figure not asked for"], ["sus43:1 suspension:1", "a figure before the plain kind"]]) {
            check(`goals: ${why} rejected`, asked(text) === null);
        }
        // Checked once every note is written, in the voices written.
        equal("goals: none reported while notes are still to write", C.check(goaled).filter(each => each.rule === "goals").length, 0);
        const answer = C.modelAnswer(plain, { random: seeded(3) });
        const bare = C.readExercise(C.exerciseText(answer).replace(/(\nnumerals\t[^\n]*\n)/, `$1goals\tpassing:2\n`));
        equal("goals: an answer without them, one problem", C.check(bare).filter(each => each.rule === "goals").map(each => `${each.level}: ${each.text}`).join(), "error: Asked for 2 passing tones; the answer has none.");
        equal("goals: its progress", JSON.stringify(C.goalProgress(bare)), '[{"kind":"passing","count":2,"found":0,"met":false}]');
        const met = C.meetGoals(bare, bare.goals, seeded(4));
        check("goals: given their tones, met with no problem", C.goalProgress(met)[0]?.met === true && !C.check(met).some(each => each.level === "error"));
        // The given line's own tones don't count.
        const decorated = C.fourPartExercise({ form: "figured", tonic: "D", mode: "major", phrases: "parallel", embellished: true, random: seeded(21) });
        const inBass = C.nonChordTones(C.modelAnswer(decorated, { random: seeded(5) })).filter(tone => tone.voice === 3);
        const kinds = [...new Set(inBass.map(tone => tone.kind))].filter(kind => C.GOAL_KINDS.some(each => each.id === kind));
        check("goals: the given bass has tones of a kind asked for", kinds.length > 0);
        const ofBass = C.readExercise(C.exerciseText(decorated).replace(/(\nphrases\t[^\n]*\n)/, `$1goals\t${kinds[0]}:1\n`));
        equal("goals: the given line's tones not counted", C.goalProgress(ofBass)[0]?.found, 0);
        // Exercises asking for them: each has an answer meeting them, the same each time.
        let made = 0, all = 0, fitted = 0;
        for (const goals of [["passing"], ["neighbor"], ["suspension"], ["anticipation"], ["passing", "suspension"], ["neighbor", "anticipation"], ["passing", "neighbor", "suspension"]]) {
            for (const [form, phrases, mode, seed] of [["figured", "parallel", "major", 1], ["soprano", "contrasting", "minor", 2], ["numerals", "phrase", "major", 3]]) {
                const exercise = C.fourPartExercise({ form, tonic: mode === "major" ? "E" : "G", mode, phrases, goals, random: seeded(seed * 31 + goals.length) });
                made += 1;
                if (!exercise?.goals) continue;
                fitted += 1;
                if (exercise.goals.length === goals.length) all += 1;
                const first = C.modelAnswer(exercise, { random: seeded(seed) }), again = C.modelAnswer(exercise, { random: seeded(seed + 9) });
                const where = `${goals} ${form} ${phrases}`;
                check(`goals: ${where}: only kinds asked for, counts drawn`, exercise.goals.every(goal => goals.includes(goal.kind) && goal.count <= Math.max(...C.GOAL_KINDS.find(kind => kind.id === goal.kind).counts)));
                check(`goals: ${where}: its answer meets them with no error`, Boolean(first) && C.goalProgress(first).every(goal => goal.met) && !C.check(first).some(each => each.level === "error"));
                check(`goals: ${where}: the same answer each time`, Boolean(first && again) && C.exerciseText(first) === C.exerciseText(again));
            }
        }
        equal("goals: every exercise took some", fitted, made);
        check(`goals: most took every kind asked (${all} of ${made})`, all >= made - 3);
        check("goals: more than three kinds refused", C.fourPartExercise({ form: "figured", tonic: "C", mode: "major", goals: ["passing", "neighbor", "suspension", "anticipation"] }) === null);

        // The later kinds (2.16.0), each added to a plain answer as goals ask:
        // read as the kind, labeled as it is, with no error.
        // Plain answers to try, every voice written, made as needed (the rare kinds fit fewer).
        const periods = [];
        const firstMeeting = (goals, random) => {
            for (let at = 0; at < 12; at++) {
                periods[at] ??= C.modelAnswer(C.fourPartExercise({ form: "numerals", tonic: "F", mode: "major", phrases: "parallel", random: seeded(11 + at) }), { random: seeded(12 + at) });
                const made = C.meetGoals({ ...periods[at], goals }, goals, random);
                if (C.goalProgress(made)[0]?.met) return made;
            }
            // Two voices passing at once come only from an answer made for them.
            for (let seed = 1; seed <= 8; seed++) {
                const exercise = C.fourPartExercise({ form: "numerals", tonic: "F", mode: "major", phrases: "parallel", goals: goals.map(goal => goal.kind), random: seeded(seed) });
                if (exercise?.goals) return C.modelAnswer(exercise);
            }
            return null;
        };
        const figure = (a, b) => new RegExp(`^${a}${dash}${b}$`);
        const labels = { accented: /^AP$/, appoggiatura: /^App$/, escape: /^ET$/, retardation: new RegExp(`^[0-9]${dash}[0-9]$`), sus43: figure(4, 3), sus76: figure(7, 6), sus98: figure(9, 8), sus23: figure(2, 3), twosuspension: new RegExp(dash), twoappoggiatura: /^App$/, twopassing: /^A?P$/, neighborgroup: /^NG$/, pedal: /^Ped$/, basspedal: /^Ped$/ };
        for (const [kind, label] of Object.entries(labels)) {
            const goals = [{ kind, count: 1 }];
            const done = firstMeeting(goals, seeded(kind.length));
            check(`goals: ${kind}: added to some plain answer`, Boolean(done));
            if (!done) continue;
            const of = C.nonChordTones(done).filter(tone => tone.voice !== done.given && C.GOAL_KINDS.find(each => each.id === kind).is(tone));
            check(`goals: ${kind}: labeled as it is (${of.map(tone => tone.label)})`, of.length > 0 && of.every(tone => label.test(tone.label)));
            check(`goals: ${kind}: no error`, !C.check(done).some(each => each.level === "error"));
            if (kind.startsWith("two")) check(`goals: ${kind}: two voices at one moment`, of.some(tone => of.some(other => other.voice !== tone.voice && other.chord === tone.chord && other.onset === tone.onset)));
            if (kind === "sus23") check("goals: sus23: in the bass", of.every(tone => tone.voice === 3));
            if (kind === "neighborgroup") check("goals: neighborgroup: its two tones in one voice", of.length === 2 && of[0].voice === of[1].voice && of[1].index === of[0].index + 1);
            if (kind === "pedal") check("goals: pedal: in a voice above the bass, held", of.every(tone => tone.voice < 3) && C.goalProgress({ ...done, goals })[0].found === 1);
            if (kind === "pedal") check("goals: pedal: inside a phrase, short of its cadence", done.phrases.ends.every(end => of.every(tone => Math.abs(tone.chord - end.at) > 1)));
            if (kind === "basspedal") check("goals: basspedal: in the bass, on the tonic or dominant, held", of.every(tone => tone.voice === 3) && C.goalProgress({ ...done, goals })[0].found === 1 && of.every(tone => ["F", "C"].includes(N.pitchLetterName(N.voicesOf(done.score)[3].notes[tone.index].p))));
        }
        // A pair counts once for its moment; one voice's tone alone isn't one.
        const counted = (kind, tones) => C.goalProgress({ kind: "fourpart", given: null, goals: [{ kind, count: 1 }] }, tones.map(([voice, tone, chord, onset]) => ({ voice, kind: tone, chord, onset, accented: false, label: "" })))[0].found;
        equal("goals: pairs counted by moment", counted("twopassing", [[0, "passing", 2, 10], [1, "passing", 2, 10], [2, "passing", 2, 10], [0, "passing", 3, 14], [1, "passing", 4, 18]]), 1);
        equal("goals: passing tones in the bass and a voice above, a pair", counted("twopassing", [[0, "passing", 2, 10], [3, "passing", 2, 10]]), 1);
        equal("goals: a double suspension with the bass isn't one", counted("twosuspension", [[1, "suspension", 2, 8], [3, "suspension", 2, 8]]), 0);
        equal("goals: a double suspension in two upper voices", counted("twosuspension", [[0, "suspension", 2, 8], [2, "suspension", 2, 8]]), 1);
        // A neighbor group counts once for its two tones, a pedal once for each chord it's held through.
        const wholes = (kind, tones) => C.goalProgress({ kind: "fourpart", given: null, goals: [{ kind, count: 1 }] }, tones.map(([voice, tone, chord, onset, index]) => ({ voice, kind: tone, chord, onset, index, accented: false, label: "" })))[0].found;
        equal("goals: a neighbor group, once", wholes("neighborgroup", [[1, "neighborGroup", 2, 11, 5], [1, "neighborGroup", 2, 12, 6]]), 1);
        equal("goals: two neighbor groups in one voice and one in another, three", wholes("neighborgroup", [[1, "neighborGroup", 2, 11, 5], [1, "neighborGroup", 2, 12, 6], [1, "neighborGroup", 4, 19, 9], [1, "neighborGroup", 4, 20, 10], [2, "neighborGroup", 4, 19, 8], [2, "neighborGroup", 4, 20, 9]]), 3);
        equal("goals: a pedal held through two chords, once", wholes("pedal", [[2, "pedal", 3, 12, 4], [2, "pedal", 4, 16, 4]]), 1);
        equal("goals: a pedal struck again, once", wholes("pedal", [[2, "pedal", 3, 12, 4], [2, "pedal", 3, 14, 5]]), 1);
        equal("goals: a pedal in the bass isn't asked for", wholes("pedal", [[3, "pedal", 3, 12, 4]]), 0);
        equal("goals: a bass pedal held through two chords, once", wholes("basspedal", [[3, "pedal", 3, 12, 4], [3, "pedal", 4, 16, 4]]), 1);
        equal("goals: a pedal above the bass isn't a bass pedal", wholes("basspedal", [[2, "pedal", 3, 12, 4]]), 0);
        const single = firstMeeting([{ kind: "passing", count: 1 }], seeded(2));
        equal("goals: one passing tone isn't a pair", single && C.goalProgress({ ...single, goals: [{ kind: "twopassing", count: 1 }] })[0].found, 0);

        // Exercises asking for the later kinds, as for the first four.
        let later = 0, laterFit = 0;
        for (const goals of [["accented"], ["appoggiatura"], ["escape"], ["retardation"], ["sus43"], ["sus98"], ["twosuspension"], ["twoappoggiatura"], ["accented", "escape", "retardation"], ["sus76", "twopassing"], ["sus23"], ["neighborgroup"], ["pedal"], ["passing", "neighborgroup", "pedal"]]) {
            for (const [form, phrases, mode, seed] of [["figured", "parallel", "major", 4], ["soprano", "phrase", "minor", 5]]) {
                const exercise = C.fourPartExercise({ form, tonic: mode === "major" ? "A" : "F", mode, phrases, goals, random: seeded(seed * 37 + goals.length) });
                later += 1;
                if (!exercise?.goals) continue;
                laterFit += 1;
                const answer = C.modelAnswer(exercise, { random: seeded(seed) });
                check(`goals: ${goals} ${form}: its answer meets them with no error`, Boolean(answer) && C.goalProgress(answer).every(goal => goal.met) && !C.check(answer).some(each => each.level === "error"));
            }
        }
        check(`goals: later kinds fit most exercises (${laterFit} of ${later})`, laterFit >= later - 4);
        // A bass pedal (2.16.0): asked for, the first phrase opens on the
        // tonic around a dominant chord, so the tonic can be held under it.
        let pedalMade = 0, pedalFit = 0;
        for (const [form, phrases, mode, seed] of [["numerals", "phrase", "major", 2], ["numerals", "parallel", "minor", 3], ["soprano", "parallel", "major", 4], ["soprano", "contrasting", "minor", 5]]) {
            const exercise = C.fourPartExercise({ form, tonic: mode === "major" ? "E" + flat : "C" + sharp, mode, phrases, goals: ["basspedal"], random: seeded(seed * 53) });
            pedalMade += 1;
            if (!exercise?.goals) continue;
            pedalFit += 1;
            const tonic = mode === "major" ? "I" : "i";
            check(`goals: basspedal ${form} ${phrases}: opens ${tonic}, a dominant chord, ${tonic} (${exercise.numerals.slice(0, 3)})`, exercise.numerals[0] === tonic && ["V65", "V43", "viio6"].includes(exercise.numerals[1]) && exercise.numerals[2] === tonic);
            const answer = C.modelAnswer(exercise, { random: seeded(seed) });
            check(`goals: basspedal ${form} ${phrases}: its answer holds the bass, no error`, Boolean(answer) && C.goalProgress(answer).every(goal => goal.met) && !C.check(answer).some(each => each.level === "error"));
        }
        check(`goals: a bass pedal fits most exercises (${pedalFit} of ${pedalMade})`, pedalFit >= pedalMade - 1);
        check("goals: figured bass, which gives the bass, leaves a bass pedal out", C.fourPartExercise({ form: "figured", tonic: "C", mode: "major", goals: ["basspedal"], random: seeded(8) })?.goals === null);
        equal("goals: figured bass keeps the kinds it can", C.fourPartExercise({ form: "figured", tonic: "C", mode: "major", goals: ["passing", "basspedal"], random: seeded(8) })?.goals?.map(goal => goal.kind).join(), "passing");
        // A kind left out draws another answer (its kinds seed it): that one meets the goals kept.
        const dropped = C.fourPartExercise({ form: "soprano", tonic: "B", mode: "minor", phrases: "parallel", embellished: true, harmonic: "mixed", goals: ["appoggiatura", "sus43", "twosuspension"], random: seeded(260) });
        check(`goals: with a kind left out, the answer meets those kept (${dropped?.goals?.map(goal => goal.kind)})`, Boolean(dropped?.goals) && C.goalProgress(C.modelAnswer(dropped)).every(goal => goal.met));
    }

    // ---- Modulation (2.16.0): to a closely related key through a pivot chord.
    {
        const key = (fifths, mode) => ({ fifths, mode });
        const C0 = key(0, "major"), G1 = key(1, "major"), a0 = key(0, "minor");
        const labels = list => list.map(each => C.keyLabel(each.key)).join(" ");
        equal("modulation: C major's closely related keys, likeliest first", labels(C.relatedKeys(C0)), "G: a: F: d: e:");
        equal("modulation: A minor's", labels(C.relatedKeys(a0)), "C: e: d: F: G:");
        equal("modulation: none past seven sharps (from C" + sharp + " major)", labels(C.relatedKeys(key(7, "major"))), `a${sharp}: F${sharp}: d${sharp}:`);
        const pairs = (from, to) => C.pivotsOf(from, to).map(each => `${each.from}=${each.to}`).join(" ");
        equal("modulation: C to G's pivots", pairs(C0, G1), "I=IV iii=vi vi=ii");
        equal("modulation: C to A minor's, vii" + dim + "6 as ii" + dim + "6 too", pairs(C0, a0), "I=III ii=iv IV=VI vi=i viio6=iio6");
        // A key's own chords: a minor key's raised leading tone, not its subtonic VII (G B D in A minor is V of C).
        check("modulation: E G" + sharp + " B is A minor's own, G B D isn't", C.inKey(C.chordFromNumeral("V", a0), a0) && !C.inKey(C.chordFromNumeral("V", C0), a0));
        equal("modulation: G's ii is vi in C", C.numeralIn(C.chordFromNumeral("ii", G1), C0), "vi");
        equal("modulation: G's V isn't a chord of C's", C.numeralIn(C.chordFromNumeral("V", G1), C0), null);
        const via = (at, to, how = "pivot") => ({ at, key: to, how });
        check("modulation: a pivot after the first chord and before the last, to another key, reached a way it knows", C.modulationFits(null, 5, C0) && C.modulationFits(via(1, G1), 5, C0) && C.modulationFits(via(1, G1, "common"), 5, C0)
            && !C.modulationFits(via(0, G1), 5, C0) && !C.modulationFits(via(4, G1), 5, C0) && !C.modulationFits(via(2, C0), 5, C0) && !C.modulationFits(via(2, key(8, "major")), 5, C0) && !C.modulationFits(via(1, G1, "sideways"), 5, C0) && !C.modulationFits({ at: 1, key: G1 }, 5, C0));

        // C: I, then vi as G's ii, V7 and I: each chord read in its key.
        const pivoting = C.fourPartExercise({ form: "numerals", tonic: "C", mode: "major", progression: ["I", "ii", "V7", "I"], keyChange: { at: 1, key: G1 }, random: seeded(3) });
        check("modulation: a progression with its modulation made", pivoting?.modulation?.at === 1 && pivoting.modulation.key.fifths === 1);
        equal("modulation: the numerals asked for, the new key's in a second row", C.numeralLine(pivoting).map(each => `${each.row}${each.key}${each.text}`).join(" "), "0I 0vi 1G:ii 1V7 1I");
        equal("modulation: the figures, against the signature: V7 of G has " + sharp + " for its third", C.figuredBass(pivoting).map(list => list.join(",") || "-").join(" "), `- - 7,${sharp} -`);
        const good = write(pivoting, [["C5", "C5", "C5", "B4"], ["E4", "E4", `F${sharp}4`, "G4"], ["G3", "A3", "A3", "G3"], ["C3", "A2", "D3", "G2"]]);
        equal("modulation: a good answer has no problems", C.checkFourPart(good).map(each => each.text).join(" | "), "");
        equal("modulation: its analysis, the pivot read in both keys", C.analysisLine(good).map(each => `${each.row}${each.key}${each.text}`).join(" "), "0I 0vi 1G:ii 1V7 1I");
        // G's leading tone, F♯, rises to G: the checker reads V7 in G (in C, D F♯ A C is no dominant).
        const astray = write(pivoting, [["E5", "E5", `F${sharp}5`, "D5"], ["G4", "A4", "A4", "B4"], ["C4", "C4", "C4", "B3"], ["C3", "A2", "D3", "G2"]]);
        check("modulation: the new key's leading tone in the soprano should rise", C.checkFourPart(astray).some(each => each.rule === "leadingTone" && each.text.includes("soprano")));
        const text = C.exerciseText(pivoting);
        check("modulation: kept as the pivot's number and the new key, after the numerals", text.includes("\nnumerals\tI ii V7 I\nmodulation\t2\t1\tmajor\n"));
        check("modulation: read back as it was", JSON.stringify(C.readExercise(text)?.modulation) === JSON.stringify(pivoting.modulation) && C.exerciseText(C.readExercise(text)) === text);
        check("modulation: none says nothing in the file", !C.exerciseText(satb).includes("modulation"));
        check("modulation: to its own key, or with the pivot first, refused", !C.readExercise(text.replace("modulation\t2\t1\tmajor", "modulation\t2\t0\tmajor")) && !C.readExercise(text.replace("modulation\t2\t1", "modulation\t1\t1")));
        equal("modulation: read back, the numerals from the pivot on are the new key's: V7 is D F" + sharp + " A C", C.chordsOf(C.readExercise(text)).map(chord => chord.pcs.join(",")).join(" "), "0,4,7 9,0,4 2,6,9,0 7,11,2");
        check("modulation: after the goals refused (its line comes before them)", !C.readExercise(text.replace("modulation\t2\t1\tmajor\n", "goals\tpassing:1\nmodulation\t2\t1\tmajor\n")));

        // Made: one phrase or a period, in every form, to a closely related key,
        // the new key prepared: the pivot a bar and a half before the last
        // chord or earlier, two chords or more between.
        const LENGTHS = { w: 8, h: 4, q: 2, e: 1 };
        const onsetsOf = codes => codes.map((code, k) => codes.slice(0, k).reduce((sum, each) => sum + LENGTHS[each[0]] * (each.endsWith(".") ? 1.5 : 1), 0));
        let made = 0, sound = 0;
        const problems = [];
        for (const form of ["numerals", "figured", "soprano"]) for (const phrases of ["phrase", "parallel", "contrasting"]) for (const [tonic, mode] of [["D", "major"], ["G", "minor"]]) {
            const random = seeded(form.length * 11 + phrases.length * 3 + mode.length);
            const exercise = C.fourPartExercise({ form, tonic, mode, phrases, harmonic: { phrase: "half", parallel: "quarter", contrasting: "mixed" }[phrases], embellished: form !== "numerals" && phrases === "phrase", modulation: "close", random });
            if (!exercise?.modulation) {
                problems.push(`${form} ${phrases} ${mode}: none`);
                continue;
            }
            made += 1;
            const { at, key: to } = exercise.modulation;
            const chords = C.chordsOf(exercise);
            const home = exercise.score.key;
            const ends = exercise.phrases.ends;
            const answer = C.modelAnswer(exercise, { random });
            const onsets = onsetsOf(exercise.harmonicRhythm);
            // The chord after the pivot is the new key's alone, or a pivot too (a cadential I6/4 is C's V6/4 as well as G's).
            const couldPivot = C.pivotsOf(home, to).some(pair => pair.to === exercise.numerals[at + 1] && pair.from === C.numeralIn(chords[at + 1], home));
            const fault = [
                !C.relatedKeys(home).some(each => each.key.fifths === to.fifths && each.key.mode === to.mode) && "not a related key",
                !(C.inKey(chords[at], home) && C.inKey(chords[at], to)) && "pivot not in both keys",
                couldPivot && "the chord after the pivot could pivot",
                (onsets.at(-1) - onsets[at] < 12 || exercise.numerals.length - 1 - at < 3) && "the new key not prepared",
                !/^[Ii]$/.test(exercise.numerals.at(-1)) && "not ending on the new tonic",
                !["PAC", "IAC"].includes(ends.at(-1).cadence) && "not an authentic cadence",
                phrases !== "phrase" && at <= ends[0].at && "pivot in the first phrase",
                !C.pivotNumeral(exercise) && "pivot not read in the old key",
                C.repeatedChords(exercise).some((j, k) => j >= 0 && k >= at) && "repeated past the pivot",
                (!answer || C.check(answer).some(each => each.level === "error")) && "answer with an error",
                answer && !C.analysisLine(answer).some(each => each.row === 1 && each.key === C.keyLabel(to)) && "analysis without the new key",
                C.exerciseText(C.readExercise(C.exerciseText(exercise)) ?? satb) !== C.exerciseText(exercise) && "not read back"
            ].filter(Boolean);
            if (fault.length) problems.push(`${form} ${phrases} ${mode} (${exercise.numerals.join(" ")} at ${at}): ${fault.join(", ")}`);
            else sound += 1;
        }
        equal(`modulation: made in every form, one phrase or a period, each sound (${sound} of ${made})`, problems.join(" | "), "");
        // With kinds of chords asked for, those of the new key's mode: from a major key with mixture, to a major key.
        const mixed = C.fourPartExercise({ form: "numerals", tonic: "F", mode: "major", phrases: "parallel", chords: ["mixture"], modulation: "close", random: seeded(41) });
        check("modulation: with mixture, to a major key, mixture in it", mixed?.modulation?.key.mode === "major" && mixed.numerals.some((text, k) => C.familyOf(text, C.keyAt(mixed, k).mode) === "mixture"));
        check("modulation: a half cadence refused for one phrase that modulates", C.fourPartExercise({ form: "numerals", tonic: "C", mode: "major", cadence: "HC", modulation: "close", random: seeded(5) }) === null);
        check("modulation: an unknown kind refused", C.fourPartExercise({ form: "numerals", tonic: "C", mode: "major", modulation: "far", random: seeded(5) }) === null);
        // With goals, the answer meets them in both keys.
        const goaled = C.fourPartExercise({ form: "soprano", tonic: "B" + flat, mode: "major", phrases: "parallel", goals: ["passing", "suspension"], modulation: "close", random: seeded(19) });
        check(`modulation: with goals, the answer meets them (${goaled?.goals?.map(goal => goal.kind)})`, Boolean(goaled?.modulation && goaled.goals) && C.goalProgress(C.modelAnswer(goaled)).every(goal => goal.met));

        // Farther keys: a borrowed pivot, a period's second phrase, a common tone.
        equal("modulation: the kinds offered", C.MODULATIONS.join(" "), "close altered phrase common enharmonic");
        const targets = (kind, from, form = "phrase") => labels(C.modulationTargets(kind, from, form));
        equal("modulation: through a borrowed pivot from C major, its minor's keys and D" + flat, targets("altered", C0), `E${flat}: A${flat}: c: f: D${flat}:`);
        equal("modulation: from A minor, its major, and through N6 F and B" + flat, targets("altered", a0), `A: F: B${flat}:`);
        equal("modulation: by a common tone, the chromatic mediants", targets("common", C0), `E${flat}: A${flat}: A: E:`);
        equal("modulation: at the second phrase, none in one phrase", targets("phrase", C0), "");
        equal("modulation: in a parallel period, to a key of its mode", targets("phrase", C0, "parallel"), "G: F:");
        equal("modulation: at the second phrase of a contrasting period, the parallel key too", targets("phrase", C0, "contrasting"), "G: a: F: d: e: c:");
        const borrowed = (from, to) => C.pivotsOf(from, to, true).map(each => `${each.from}=${each.to}`).join(" ");
        equal("modulation: C to E" + flat + "'s borrowed pivots", borrowed(C0, key(-3, "major")), "iv=ii bVI=IV iio6=viio6");
        equal("modulation: C to A" + flat + "'s, N6 as IV6", borrowed(C0, key(-4, "major")), "iv=vi bVI=I bII6=IV6");
        equal("modulation: A minor to A major's, borrowed in the new key", borrowed(a0, key(3, "major")), "iio6=iio6 iv=iv VI=bVI");
        equal("modulation: E" + flat + "'s ii is C's borrowed iv", C.numeralIn(C.chordFromNumeral("ii", key(-3, "major")), C0, true), "iv");
        equal("modulation: not one of C's own", C.numeralIn(C.chordFromNumeral("ii", key(-3, "major")), C0), null);

        // C: I V I, then E♭: I V7 I, G held in the tenor.
        const common = C.fourPartExercise({ form: "numerals", tonic: "C", mode: "major", progression: ["I", "V", "I", "I", "V7", "I"], keyChange: { at: 3, key: key(-3, "major"), how: "common" }, random: seeded(3) });
        check("modulation: by a common tone, made", common?.modulation?.how === "common");
        equal("modulation: no pivot, the new key named at its tonic", C.numeralLine(common).map(each => `${each.row}${each.key}${each.text}`).join(" "), `0I 0V 0I 1E${flat}:I 1V7 1I`);
        const heldGood = write(common, [["E5", "D5", "E5", `E${flat}5`, "D5", `E${flat}5`], ["C5", "B4", "C5", `B${flat}4`, `A${flat}4`, "G4"], ["G4", "G4", "G4", "G4", "F4", `E${flat}4`], ["C3", "G2", "C3", `E${flat}3`, `B${flat}2`, `E${flat}3`]]);
        equal("modulation: the common tone held, no problems", C.checkFourPart(heldGood).map(each => each.text).join(" | "), "");
        const heldNot = write(common, [["E5", "D5", "E5", `E${flat}5`, "D5", `E${flat}5`], ["C5", "B4", "C5", "G4", `A${flat}4`, "G4"], ["G4", "G4", "G4", `B${flat}3`, "F4", `E${flat}4`], ["C3", "G2", "C3", `E${flat}3`, `B${flat}2`, `E${flat}3`]]);
        check("modulation: the common tone not held in one voice", has(C.checkFourPart(heldNot), "heldTone"));
        const commonText = C.exerciseText(common);
        check("modulation: by a common tone, said after the key", commonText.includes("\nmodulation\t4\t-3\tmajor\tcommon\n"));
        check("modulation: read back so", C.readExercise(commonText)?.modulation?.how === "common" && C.exerciseText(C.readExercise(commonText)) === commonText);
        check("modulation: through a pivot never said, another way refused", !C.readExercise(commonText.replace("\tcommon\n", "\tpivot\n")) && !C.readExercise(commonText.replace("\tcommon\n", "\tsideways\n")));

        // Made: each farther kind in every form, one phrase or a period.
        let madeFar = 0, soundFar = 0;
        const farProblems = [];
        for (const kind of ["altered", "phrase", "common", "enharmonic"]) for (const form of ["numerals", "figured", "soprano"]) for (const phrases of ["phrase", "parallel", "contrasting"]) for (const [tonic, mode] of [["D", "major"], ["G", "minor"]]) {
            if (kind === "phrase" && phrases === "phrase") continue;
            const random = seeded(kind.length * 17 + form.length * 11 + phrases.length * 3 + mode.length);
            const exercise = C.fourPartExercise({ form, tonic, mode, phrases, harmonic: { phrase: "quarter", parallel: "half", contrasting: "mixed" }[phrases], modulation: kind, random });
            const change = exercise?.modulation;
            if (!change) {
                farProblems.push(`${kind} ${form} ${phrases} ${mode}: none`);
                continue;
            }
            madeFar += 1;
            const home = exercise.score.key, chords = C.chordsOf(exercise), at = change.at;
            const onsets = onsetsOf(exercise.harmonicRhythm);
            const answer = C.modelAnswer(exercise, { random });
            const problemsOf = answer ? C.check(answer) : [];
            const atPhrase = kind === "phrase" || (kind === "common" && phrases !== "phrase");
            const old = C.pivotNumeral(exercise);
            const fault = [
                change.how !== { altered: "pivot", phrase: "direct", common: "common", enharmonic: "enharmonic" }[kind] && `how ${change.how}`,
                !C.modulationTargets(kind, home, phrases).some(each => each.key.fifths === change.key.fifths && each.key.mode === change.key.mode) && "not a key it reaches",
                atPhrase && at !== exercise.phrases.ends[0].at + 1 && "not at the second phrase",
                !atPhrase && (onsets.at(-1) - onsets[at] < 12 || exercise.numerals.length - 1 - at < 3) && "the new key not prepared",
                kind === "altered" && !(old && (C.familyOf(old, home.mode) || C.familyOf(exercise.numerals[at], change.key.mode))) && "the pivot not borrowed",
                !["altered", "enharmonic"].includes(kind) && old && "a pivot shown",
                kind === "enharmonic" && !(old && C.enharmonicPivots(home, change.key).some(each => each.from === old && each.to === exercise.numerals[at])) && "not an enharmonic pivot",
                kind === "common" && !(/^[Ii]$/.test(exercise.numerals[at - 1]) && /^[Ii]$/.test(exercise.numerals[at]) && chords[at - 1].pcs.some(pc => chords[at].pcs.includes(pc))) && "not tonic to tonic, a note shared",
                (!answer || problemsOf.some(each => each.level === "error")) && "answer with an error",
                kind === "common" && problemsOf.some(each => each.rule === "heldTone") && "the answer doesn't hold the common tone",
                C.exerciseText(C.readExercise(C.exerciseText(exercise)) ?? satb) !== C.exerciseText(exercise) && "not read back"
            ].filter(Boolean);
            if (fault.length) farProblems.push(`${kind} ${form} ${phrases} ${mode} (${exercise.numerals.join(" ")} at ${at}): ${fault.join(", ")}`);
            else soundFar += 1;
        }
        equal(`modulation: farther keys made in every form, each sound (${soundFar} of ${madeFar})`, farProblems.join(" | "), "");
        const drawn = C.fourPartExercise({ form: "numerals", tonic: "F", mode: "major", phrases: "contrasting", modulation: ["phrase", "common"], random: seeded(23) });
        check("modulation: drawn from the kinds listed", ["direct", "common"].includes(drawn?.modulation?.how));
        check("modulation: an empty list, or one with an unknown kind, refused", C.fourPartExercise({ form: "numerals", tonic: "C", mode: "major", modulation: [], random: seeded(5) }) === null
            && C.fourPartExercise({ form: "numerals", tonic: "C", mode: "major", modulation: ["close", "far"], random: seeded(5) }) === null);
        check("modulation: at the second phrase alone, refused for one phrase", C.fourPartExercise({ form: "numerals", tonic: "C", mode: "major", modulation: "phrase", random: seeded(5) }) === null);

        // Enharmonically (2.16.0): a German sixth heard as V7, V7 as a German
        // sixth, a diminished seventh respelled; the pivot spelled in the new key.
        equal("modulation: enharmonically from C major, a half step either way, a minor third or a tritone off", targets("enharmonic", C0), `D${flat}: c${sharp}: B: b: E${flat}: e${flat}: A: G${flat}: f${sharp}:`);
        equal("modulation: from A minor, not its relative major", targets("enharmonic", a0), `B${flat}: b${flat}: A${flat}: g${sharp}: c: G${flat}: f${sharp}: E${flat}: e${flat}:`);
        const respelled = (from, to) => C.enharmonicPivots(from, to).map(each => `${each.from}=${each.to}:${each.run.join(" ")}`).join(" ");
        equal("modulation: C's German sixth as D" + flat + "'s V7, on to its tonic", respelled(C0, key(-5, "major")), "Ger6=V7:V7 I");
        equal("modulation: C's V7 as B's German sixth, on to its six-four, V and I", respelled(C0, key(5, "major")), "V7=Ger6:Ger6 I64 V I");
        equal("modulation: C's vii" + dim + "6/5 as E" + flat + "'s vii" + dim + "7", respelled(C0, key(-3, "major")), "viio65=viio7:viio7 I");
        equal("modulation: A minor's vii" + dim + "4/2 as F" + sharp + " minor's vii" + dim + "7", respelled(a0, key(3, "minor")), "viio42=viio7:viio7 i");
        equal("modulation: no enharmonic pivot to a closely related key", respelled(C0, G1), "");
        equal("modulation: D" + flat + "'s V7 is C's German sixth", C.enharmonicNumeral(C.chordFromNumeral("V7", key(-5, "major")), C0), "Ger6");

        // C: I IV, then D♭: V7 (C's Ger+6) I V I.
        const enharmonic = C.fourPartExercise({ form: "numerals", tonic: "C", mode: "major", progression: ["I", "IV", "V7", "I", "V", "I"], keyChange: { at: 2, key: key(-5, "major"), how: "enharmonic" }, random: seeded(3) });
        equal("modulation: an enharmonic pivot, its numeral in the old key over the new", C.numeralLine(enharmonic).map(each => `${each.row}${each.key}${each.text}`).join(" "), `0I 0IV 0Ger6 1D${flat}:V7 1I 1V 1I`);
        const enharmonicParts = [["E5", "F5", `G${flat}5`, "F5", `E${flat}5`, `D${flat}5`], ["G4", "A4", `A${flat}4`, `A${flat}4`, `A${flat}4`, "F4"], ["C4", "C4", "C4", `D${flat}4`, "C4", `D${flat}4`], ["C3", "F3", `A${flat}3`, `D${flat}3`, `A${flat}2`, `D${flat}3`]];
        const enharmonicGood = write(enharmonic, enharmonicParts);
        equal("modulation: the pivot spelled in the new key, no problems", C.checkFourPart(enharmonicGood).map(each => each.text).join(" | "), "");
        equal("modulation: analyzed in both keys", C.analysisLine(enharmonicGood).map(each => each.text).join(" "), "I IV Ger6 V7 I V I");
        check("modulation: spelled in the old key, its spelling warned of", has(C.checkFourPart(write(enharmonic, enharmonicParts.map((line, voice) => (voice ? line : line.map((text, index) => (index === 2 ? `F${sharp}5` : text)))))), "spelling"));
        const enharmonicText = C.exerciseText(enharmonic);
        check("modulation: through an enharmonic pivot, said after the key", enharmonicText.includes("\nmodulation\t3\t-5\tmajor\tenharmonic\n"));
        check("modulation: read back so", C.readExercise(enharmonicText)?.modulation?.how === "enharmonic" && C.exerciseText(C.readExercise(enharmonicText)) === enharmonicText);
        // C: I IV I, then f♯: vii°7 (C's vii°4/3) i V i: E in the tenor, then
        // E♯ in the bass is E to F as C hears it, no cross relation; G to G♯
        // in the alto is G to A♭, a half step.
        const respelling = C.fourPartExercise({ form: "numerals", tonic: "C", mode: "major", progression: ["I", "IV", "I", "viio7", "i", "V", "i"], keyChange: { at: 3, key: key(3, "minor"), how: "enharmonic" }, random: seeded(3) });
        const respellingAnswer = write(respelling, [["C5", "C5", "C5", "B4", "A4", `G${sharp}4`, "A4"], ["G4", "A4", "G4", `G${sharp}4`, `F${sharp}4`, `E${sharp}4`, `F${sharp}4`], ["E4", "F4", "E4", "D4", `C${sharp}4`, `C${sharp}4`, `C${sharp}4`], ["C3", "F3", "C3", `E${sharp}2`, `F${sharp}2`, `C${sharp}3`, `F${sharp}2`]]);
        equal("modulation: into an enharmonic pivot, read as the old key spells it", C.checkFourPart(respellingAnswer).map(each => each.text).join(" | "), "");
    }

    // Last: every rule in the catalogue was reported by some test above, and
    // nothing was reported under a name the catalogue doesn't know.
    {
        const ids = C.RULES.map(rule => rule.id);
        equal("rules: every rule in the catalogue is reported by a test", ids.filter(id => !reported.has(id)).join(), "");
        equal("rules: nothing reported outside the catalogue", [...reported].filter(id => !ids.includes(id) && !C.RULES_ALWAYS.includes(id)).join(), "");
    }
})();
