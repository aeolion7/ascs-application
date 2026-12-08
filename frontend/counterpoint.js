"use strict";
// Counterpoint (2.5.0): species counterpoint in two voices and four-part
// writing. Exercises (Fux's cantus firmi and generated ones; progressions as
// numerals, a figured bass or a soprano), the checkers that name every
// problem with its bar, the analysis under the staff, and exercises as kept
// in Maestro's data folder. Pure: written in MaestroNotation's terms.
globalThis.MaestroCounterpoint = (() => {
    const N = globalThis.MaestroNotation;
    const SHARP = String.fromCodePoint(0x266F), FLAT = String.fromCodePoint(0x266D), NATURAL_SIGN = String.fromCodePoint(0x266E);
    const DIM = String.fromCodePoint(0x00B0), HALF_DIM = String.fromCodePoint(0x00F8), DASH = String.fromCodePoint(0x2013);
    const SIGN = { "-2": FLAT + FLAT, "-1": FLAT, "0": NATURAL_SIGN, "1": SHARP, "2": SHARP + SHARP };
    const modulo = (value, base) => ((value % base) + base) % base;
    const midi = p => N.midiOf(p);
    const name = p => N.pitchName(p);
    const METER = Object.freeze({ beats: 4, unit: 4 });
    const BAR = N.barLength(METER);
    // Four parts' and a melody's meters (2.17.0): 4/4, as before, 3/4 and
    // 2/4, each beat a quarter note. An exercise's meter is its score's.
    const EXERCISE_METERS = Object.freeze(["4/4", "3/4", "2/4"]);
    const exerciseMeter = id => (EXERCISE_METERS.includes(id) ? Object.freeze({ beats: Number(id[0]), unit: 4 }) : null);
    const meterName = meter => `${meter.beats}/${meter.unit}`;

    // ---- Cantus firmi: Fux's, from Gradus ad Parnassum (1725), one in each mode.
    const FUX = Object.freeze([
        { id: "fux-dorian", label: "Fux, Dorian", mode: "dorian", final: "D", notes: "D4 F4 E4 D4 G4 F4 A4 G4 F4 E4 D4" },
        { id: "fux-phrygian", label: "Fux, Phrygian", mode: "phrygian", final: "E", notes: "E4 C4 D4 C4 A3 A4 G4 E4 F4 E4" },
        { id: "fux-lydian", label: "Fux, Lydian", mode: "lydian", final: "F", notes: "F4 G4 A4 F4 D4 E4 F4 C5 A4 F4 G4 F4" },
        { id: "fux-mixolydian", label: "Fux, Mixolydian", mode: "mixolydian", final: "G", notes: "G3 C4 B3 G3 C4 E4 D4 G4 E4 C4 D4 B3 A3 G3" },
        { id: "fux-aeolian", label: "Fux, Aeolian", mode: "aeolian", final: "A", notes: "A3 C4 B3 D4 C4 E4 F4 E4 D4 C4 B3 A3" },
        { id: "fux-ionian", label: "Fux, Ionian", mode: "ionian", final: "C", notes: "C4 E4 F4 G4 E4 A4 G4 E4 F4 E4 D4 C4" }
    ].map(Object.freeze));
    // From chant (2.5.0): phrases of hymns in the Liber Usualis (1961), one
    // note a syllable (a neume's first note, the cadence's last), repeated
    // notes merged. Read from GregoBase's transcriptions
    // (gregobase.selapa.net) and checked against the book's pages; each keeps
    // every rule of a cantus firmus.
    const CHANT = Object.freeze([
        { id: "chant-lucis-creator", label: "Lucis Creator optime", source: "Liber Usualis, p. 256", mode: "mixolydian", final: "G", notes: "G3 A3 C4 A3 C4 D4 B3 C4 E4 D4 C4 B3 A3 G3" },
        { id: "chant-jam-lucis-1", label: "Jam lucis orto sidere, line 1", source: "Liber Usualis, p. 224", mode: "dorian", final: "D", notes: "D4 C4 D4 F4 G4 F4 E4 D4 G4 F4 G4 A4 F4 E4 D4" },
        { id: "chant-jam-lucis-2", label: "Jam lucis orto sidere, line 2", source: "Liber Usualis, p. 224", mode: "dorian", final: "D", notes: "D4 E4 C4 A3 C4 D4 C4 D4 F4 G4 F4 E4 D4" },
        { id: "chant-vexilla-regis", label: "Vexilla Regis, lines 3 and 4", source: "Liber Usualis, p. 575", mode: "dorian", final: "D", notes: "D4 F4 D4 F4 G4 F4 A4 F4 E4 D4" }
    ].map(Object.freeze));
    // A cantus's notes as pitches: Fux's or a chant's.
    const fuxNotes = cantus => cantus.notes.split(" ").map(N.parsePitch);

    // A voice moved by octaves to sit around a target (MIDI): the cantus below
    // (around E3) or above (around G4) the counterpoint.
    function placeByOctaves(pitches, target) {
        const average = pitches.reduce((sum, p) => sum + midi(p), 0) / pitches.length;
        const octaves = Math.round((target - average) / 12);
        return pitches.map(p => N.pitch(p.step + 7 * octaves, p.alter));
    }

    // ---- Scale degrees in a key or mode

    const tonicOf = key => N.pitch(N.tonicLetter(key.fifths, key.mode), N.keyAlter(N.tonicLetter(key.fifths, key.mode), key.fifths));
    // A degree (0 the tonic) as a letter and its alteration in the key.
    function degreePitch(key, degree, octave = 4) {
        const tonic = tonicOf(key);
        const letter = modulo(tonic.step + degree, 7);
        return N.pitch(letter + 7 * octave, N.keyAlter(letter, key.fifths));
    }
    const degreeOf = (key, p) => modulo(p.step - tonicOf(key).step, 7);

    // The alterations the mode allows beyond its own notes: the raised leading
    // tone (and in minor the raised sixth), and Lydian's lowered fourth.
    function allowedAlter(key, p) {
        const own = N.keyAlter(modulo(p.step, 7), key.fifths);
        if (p.alter === own) return true;
        const degree = degreeOf(key, p);
        if (["minor", "aeolian"].includes(key.mode) && (degree === 5 || degree === 6) && p.alter === own + 1) return true;
        if (["dorian", "mixolydian"].includes(key.mode) && degree === 6 && p.alter === own + 1) return true;
        if (key.mode === "lydian" && degree === 3 && p.alter === own - 1) return true;
        return false;
    }

    // ---- A cantus firmus made to the rules: the rules each one breaks, by
    // name, as the cantus checker finds them (errors and warnings alone).
    function cantusProblems(pitches, key) {
        const exercise = cantusExercise({ mode: key.mode, final: N.keyTonic(key.fifths, key.mode), pitches });
        if (!exercise) return ["unreadable"];
        return checkCantus(exercise).filter(each => each.level !== "info").map(each => each.rule);
    }

    function makeCantus(key, length = 10, random = Math.random) {
        const tonic = degreePitch(key, 0, 4);
        for (let attempt = 0; attempt < 400; attempt++) {
            const line = [tonic];
            let ok = true;
            for (let index = 1; index < length - 2 && ok; index++) {
                const previous = line.at(-1);
                const lastStep = line.length > 1 ? previous.step - line.at(-2).step : 0;
                const options = Math.abs(lastStep) >= 3 ? [-Math.sign(lastStep)] : [1, -1, 1, -1, 2, -2, 3, -3, 4];
                const step = options[Math.floor(random() * options.length)];
                const target = previous.step + step;
                const letter = modulo(target, 7);
                const next = N.pitch(target, N.keyAlter(letter, key.fifths));
                if (Math.abs(target - tonic.step) > 6) { ok = false; break; }
                line.push(next);
            }
            if (!ok) continue;
            line.push(N.pitch(tonic.step + 1, N.keyAlter(modulo(tonic.step + 1, 7), key.fifths)), tonic);
            if (!cantusProblems(line, key).length) return line;
        }
        return fuxNotes(FUX[0]);
    }

    // ---- Species exercises

    // Each species' rhythm in a bar: the first bar may open with a rest, the
    // last is a whole note.
    const SPECIES_BAR = { 1: ["w"], 2: ["h", "h"], 3: ["q", "q", "q", "q"], 4: ["h", "h"], 5: ["h", "q", "q"] };
    function speciesTemplate(species, bars) {
        const notes = [];
        for (let bar = 0; bar < bars; bar++) {
            const last = bar === bars - 1;
            const rhythm = last ? ["w"] : SPECIES_BAR[species];
            rhythm.forEach((d, at) => notes.push({ p: null, d, dot: false, tie: false, opening: bar === 0 && at === 0 && species > 1 }));
        }
        return notes.map(({ opening, ...note }) => note);
    }

    // In the fourth and fifth species a note carried over the bar line to the
    // same pitch is tied, a suspension; elsewhere no note is tied.
    function tieSuspensions(notes, species) {
        let time = 0;
        return notes.map((note, index) => {
            const end = time + N.lengthOf(note);
            time = end;
            const next = notes[index + 1];
            const tie = species >= 4 && Boolean(note.p && next?.p) && end % BAR === 0 && midi(note.p) === midi(next.p);
            return { ...note, tie };
        });
    }

    // A species exercise: the cantus (pitches, one a bar) below or above, in
    // its mode; the counterpoint's bars to write.
    function speciesExercise({ species = 1, cantus, cantusBelow = true, mode = "dorian", final = "D", title = "", style = null }) {
        const fifths = N.keyFifths(final, mode);
        if (!Number.isInteger(species) || species < 1 || species > 5 || fifths === null || !Array.isArray(cantus) || cantus.length < 4) return null;
        const cf = placeByOctaves(cantus, cantusBelow ? 50 : 67);
        const cfVoice = { name: "Cantus firmus", notes: cf.map(p => ({ p, d: "w", dot: false, tie: false })) };
        const cpVoice = { name: "Counterpoint", notes: speciesTemplate(species, cf.length) };
        const staves = cantusBelow
            ? [{ clef: "treble", voices: [cpVoice] }, { clef: "bass", voices: [cfVoice] }]
            : [{ clef: "treble", voices: [cfVoice] }, { clef: "bass", voices: [cpVoice] }];
        const score = N.cleanScore({ title, key: { fifths, mode }, meter: METER, staves });
        return score && withStyle(Object.freeze({ kind: "species", species, cantusBelow, title: score.title, given: cantusBelow ? 1 : 0, numerals: Object.freeze([]), score }), style);
    }

    // ---- Cantus firmi of one's own (2.5.0): a line of whole notes in a mode,
    // written on one staff and checked as a cantus firmus; once whole, a
    // cantus to write species counterpoint against.

    const CANTUS_MODES = Object.freeze(["dorian", "phrygian", "lydian", "mixolydian", "aeolian", "ionian", "major", "minor"]);
    const CANTUS_LENGTH = Object.freeze({ min: 4, max: 32, shortest: 8, longest: 16, usual: 11 });
    // The finals a mode is offered on: those with no more than five sharps or flats.
    const CANTUS_FINALS = Object.freeze(["C", "D", "E", "F", "G", "A", "B", `B${FLAT}`, `E${FLAT}`, `A${FLAT}`, `F${SHARP}`, `C${SHARP}`]);
    const cantusFinals = mode => CANTUS_FINALS.filter(final => {
        const fifths = N.keyFifths(final, mode);
        return fifths !== null && Math.abs(fifths) <= 5;
    });

    // A cantus to write (its notes blank), or one with its pitches.
    function cantusExercise({ mode = "dorian", final = "D", clef = "treble", length = CANTUS_LENGTH.usual, pitches = null, title = "" }) {
        const fifths = N.keyFifths(final, mode);
        const count = pitches ? pitches.length : length;
        if (fifths === null || !CANTUS_MODES.includes(mode) || !["treble", "bass"].includes(clef)) return null;
        if (!Number.isInteger(count) || count < CANTUS_LENGTH.min || count > CANTUS_LENGTH.max) return null;
        const notes = Array.from({ length: count }, (_, index) => ({ p: pitches?.[index] ?? null, d: "w", dot: false, tie: false }));
        const score = N.cleanScore({ title, key: { fifths, mode }, meter: METER, staves: [{ clef, voices: [{ name: "Cantus firmus", notes }] }] });
        return score && Object.freeze({ kind: "cantus", title: score.title, given: -1, numerals: Object.freeze([]), score });
    }

    // ---- Melodies (2.6.0): one line in a key, for an instrument (melody.js
    // knows each one's range and how its part is written). Each bar begins as
    // its beats' quarters to write (2.17.0: in 4/4, 3/4 or 2/4); a rest is a
    // rest, not a note still to write.
    const MELODY_BARS = Object.freeze({ min: 1, max: 32, usual: 8 });
    const melodyInstrument = id => globalThis.MaestroMelody?.INSTRUMENTS.find(each => each.id === id) ?? null;
    function melodyExercise({ tonic = "C", mode = "major", instrument = "concert", bars = MELODY_BARS.usual, notes = null, title = "", meter = "4/4" }) {
        const fifths = N.keyFifths(tonic, mode);
        const played = melodyInstrument(instrument);
        const time = exerciseMeter(meter);
        if (fifths === null || !CANTUS_MODES.includes(mode) || !played || !time) return null;
        if (!notes && (!Number.isInteger(bars) || bars < MELODY_BARS.min || bars > MELODY_BARS.max)) return null;
        const line = notes ?? Array.from({ length: bars * time.beats }, () => ({ p: null, d: "q", dot: false, tie: false }));
        const score = N.cleanScore({ title, key: { fifths, mode }, meter: time, staves: [{ clef: played.clef, voices: [{ name: "Melody", notes: line }] }] });
        if (!score || N.bars(N.voicesOf(score)[0].notes, time).bars.length > MELODY_BARS.max) return null;
        return Object.freeze({ kind: "melody", instrument, title: score.title, given: -1, numerals: Object.freeze([]), score });
    }

    // A melody's notes, the instrument, the key and the meter kept.
    function withMelodyNotes(exercise, notes) {
        return melodyExercise({ tonic: N.keyTonic(exercise.score.key.fifths, exercise.score.key.mode), mode: exercise.score.key.mode, instrument: exercise.instrument, notes, title: exercise.title, meter: meterName(exercise.score.meter) }) ?? exercise;
    }

    // A melody's checker: its range on the instrument, wide and awkward leaps,
    // and how it ends. Warnings and suggestions only: a melody has no rules
    // to break, as counterpoint has.
    function checkMelody(exercise) {
        const list = [];
        const notes = N.voicesOf(exercise.score)[0].notes;
        const entries = N.timed(notes);
        const sounding = entries.filter(entry => entry.note.p && !entry.held);
        const played = melodyInstrument(exercise.instrument);
        const at = entry => [{ voice: 0, index: entry.index }];
        // Bars counted in the melody's meter (2.17.0).
        const size = N.barLength(exercise.score.meter);
        if (!sounding.length) {
            problem(list, "info", "empty", "Nothing written yet. A rest stays a rest.", null, []);
            return list;
        }
        if (played?.range) {
            const [low, high] = played.range;
            for (const entry of sounding) {
                const m = midi(entry.note.p);
                if (m < low || m > high) problem(list, "warning", "voiceRange", `${name(entry.note.p)} is ${m < low ? "below" : "above"} the range of the ${played.label[0].toLowerCase()}${played.label.slice(1)} (${name(N.pitchFromMidi(low, 0))}${DASH}${name(N.pitchFromMidi(high, 0))}, as it sounds).`, entry.onset, at(entry), size);
            }
        }
        for (let n = 1; n < sounding.length; n++) {
            const a = sounding[n - 1], b = sounding[n];
            const leap = N.interval(a.note.p, b.note.p);
            if (leap.number > 8) problem(list, "warning", "leap", `A leap of ${leap.name}, wider than an octave.`, b.onset, [...at(a), ...at(b)], size);
            else if (/^[Ad]/.test(leap.quality) && leap.number > 1) problem(list, "info", "augmented", `A leap of ${leap.name}, an augmented or diminished interval: harder to sing or hear.`, b.onset, [...at(a), ...at(b)], size);
        }
        const last = sounding.at(-1);
        const tonic = tonicOf(exercise.score.key);
        if (modulo(last.note.p.step - tonic.step, 7) !== 0 || last.note.p.alter !== tonic.alter) {
            problem(list, "info", "close", `It ends on ${N.pitchLetterName(last.note.p)}; ${N.pitchLetterName(tonic)}, the tonic, would close it.`, last.onset, at(last), size);
        }
        return sortProblems(list);
    }

    // A whole cantus as a species exercise takes it: its pitches, mode and
    // final. Null while a note is unwritten.
    function cantusOf(exercise) {
        if (exercise?.kind !== "cantus") return null;
        const notes = N.voicesOf(exercise.score)[0].notes;
        if (!notes.every(note => note.p)) return null;
        const { fifths, mode } = exercise.score.key;
        return { pitches: notes.map(note => note.p), mode, final: N.keyTonic(fifths, mode) };
    }

    // The cantus checker: the rules of a cantus firmus as errors and
    // warnings, and, as it's written, suggestions for what comes next.
    function checkCantus(exercise) {
        const key = exercise.score.key;
        const entries = N.timed(N.voicesOf(exercise.score)[0].notes);
        const count = entries.length;
        const list = [];
        const at = entry => [{ voice: 0, index: entry.index }];
        const written = entries.filter(entry => entry.note.p).map(entry => ({ ...entry, p: entry.note.p }));
        const unwritten = count - written.length;
        const finalName = N.pitchLetterName(degreePitch(key, 0));
        const secondName = N.pitchLetterName(degreePitch(key, 1));
        // The seventh degree as the mode has it, and raised when it's a whole step below the final.
        const seventh = degreePitch(key, 6);
        const finalAbove = N.pitch(seventh.step + 1, N.keyAlter(modulo(seventh.step + 1, 7), key.fifths));
        const leading = midi(finalAbove) - midi(seventh) === 1 ? seventh : N.pitch(seventh.step, seventh.alter + 1);
        const leadingName = N.pitchLetterName(leading);
        const fromBelow = key.mode !== "phrygian";
        if (unwritten) problem(list, "info", "unfinished", `${unwritten} ${unwritten === 1 ? "note" : "notes"} still to write.`, null, []);

        // The opening and the close: the final, reached by step from the
        // second degree or the raised leading tone.
        const first = entries[0], last = entries.at(-1), before = entries.at(-2);
        if (first.note.p && degreeOf(key, first.note.p) !== 0) problem(list, "error", "opening", `Begin on the final, ${finalName}.`, first.onset, at(first));
        if (last.note.p && degreeOf(key, last.note.p) !== 0) problem(list, "error", "close", `End on the final, ${finalName}.`, last.onset, at(last));
        if (before.note.p) {
            const degree = degreeOf(key, before.note.p);
            const lastIsFinal = last.note.p && degreeOf(key, last.note.p) === 0;
            const step = lastIsFinal ? last.note.p.step - before.note.p.step : (degree === 1 ? -1 : degree === 6 ? 1 : 0);
            if (lastIsFinal && Math.abs(step) !== 1) {
                problem(list, "error", "approach", "Reach the final by step.", last.onset, at(last));
            } else if (degree !== 1 && degree !== 6) {
                problem(list, "error", "penult", fromBelow ? `Before the last note, the second degree, ${secondName}, or the leading tone, ${leadingName}.` : `Before the last note, the second degree, ${secondName}.`, before.onset, at({ index: before.index }));
            } else if (step === 1 && !fromBelow) {
                problem(list, "error", "penult", `In Phrygian, reach the final from above: ${secondName} to ${finalName}.`, before.onset, at({ index: before.index }));
            } else if (step === 1) {
                const target = N.pitch(before.note.p.step + 1, N.keyAlter(modulo(before.note.p.step + 1, 7), key.fifths));
                if (midi(target) - midi(before.note.p) !== 1) problem(list, "error", "leading", `Raise the leading tone: ${leadingName}, a half step below the final.`, before.onset, at({ index: before.index }));
            }
        }

        // The line, note to note where both are written.
        const steps = [];
        for (let n = 1; n < written.length; n++) {
            const a = written[n - 1], b = written[n];
            if (b.index !== a.index + 1) continue;
            const step = b.p.step - a.p.step;
            steps.push({ step, at: b });
            const melodic = N.interval(a.p, b.p);
            if (midi(a.p) === midi(b.p)) problem(list, "error", "repeat", "A repeated note.", b.onset, at(b));
            else forbiddenLeap(list, melodic, step, b.onset, [...at(a), ...at(b)]);
            const c = written[n + 1];
            if (!c || c.index !== b.index + 1) continue;
            const after = c.p.step - b.p.step;
            if (Math.abs(step) >= 3 && !(Math.abs(after) === 1 && Math.sign(after) !== Math.sign(step))) {
                problem(list, "warning", "recover", `After a leap of ${melodic.name}, turn back by step.`, c.onset, at(c));
            }
            if (Math.abs(step) > 1 && Math.abs(after) > 1 && Math.sign(after) === Math.sign(step)) {
                const outline = N.interval(a.p, c.p);
                if (outline.number > 8 || !["P5", "P8", "M6", "m6", "P4", "M3", "m3"].includes(outline.simpleName === "P1" ? "P8" : outline.name)) {
                    problem(list, "warning", "leaps", `Two leaps the same way outline ${outline.name}.`, c.onset, at(c));
                }
            }
        }
        // A tritone outlined: three or more notes moving one way, from one end
        // of it to the other.
        const runs = [];
        written.forEach((note, n) => {
            const previous = written[n - 1];
            const run = runs.at(-1);
            const way = previous && note.index === previous.index + 1 ? Math.sign(note.p.step - previous.p.step) : 0;
            if (run && way !== 0 && (run.way === 0 || run.way === way)) {
                run.notes.push(note);
                run.way = way;
            } else runs.push({ notes: previous && way !== 0 ? [previous, note] : [note], way });
        });
        for (const { notes } of runs) {
            if (notes.length < 3) continue;
            const from = notes[0], to = notes.at(-1);
            if (["A4", "d5"].includes(N.interval(from.p, to.p).simpleName)) problem(list, "warning", "tritone", `The line outlines a tritone, ${N.pitchLetterName(from.p)} to ${N.pitchLetterName(to.p)}.`, to.onset, at(to));
        }
        // A figure of two moves repeated at once, unless it's a scale.
        for (let n = 3; n < steps.length; n++) {
            const [a, b, c, d] = steps.slice(n - 3, n + 1);
            const joined = [b, c, d].every((each, k) => each.at.index === [a, b, c][k].at.index + 1);
            if (joined && a.step === c.step && b.step === d.step && a.step !== b.step) problem(list, "warning", "sequence", "The same figure twice in a row; vary the line.", d.at.onset, at(d.at));
        }

        // The whole: its range, its high point, its notes and leaps.
        if (written.length > 1) {
            const pitches = written.map(note => midi(note.p));
            const low = written[pitches.indexOf(Math.min(...pitches))], high = written[pitches.indexOf(Math.max(...pitches))];
            const span = N.interval(low.p, high.p);
            if (span.number > 10) problem(list, "warning", "range", `The cantus spans ${span.name}; keep it within a tenth.`, null, []);
            const tops = written.filter(note => midi(note.p) === midi(high.p));
            if (!unwritten) {
                if (tops.length > 1) problem(list, "warning", "climax", `The highest note, ${N.pitchLetterName(high.p)}, comes ${tops.length} times; one high point is stronger.`, tops[1].onset, at(tops[1]));
                else if (high.index === 0 || high.index === count - 1) problem(list, "warning", "climax", `The high point is the ${high.index === 0 ? "first" : "last"} note; let the line rise to it in the middle.`, high.onset, at(high));
                if (span.number < 5) problem(list, "info", "narrow", `The cantus spans only ${span.name}; a sixth to a tenth gives it room.`, null, []);
                const leaps = steps.filter(each => Math.abs(each.step) > 1).length;
                if (leaps > steps.length / 2) problem(list, "info", "leapy", `${leaps} leaps in ${steps.length} moves; a cantus moves mostly by step.`, null, []);
                else if (!leaps) problem(list, "info", "stepwise", "Every move a step; a leap or two gives the line its shape.", null, []);
            }
            const counts = new Map();
            written.forEach(note => counts.set(midi(note.p), [...(counts.get(midi(note.p)) ?? []), note]));
            for (const notes of counts.values()) {
                if (notes.length > 3) problem(list, "info", "circling", `${N.pitchLetterName(notes[0].p)} comes ${notes.length} times; let the line travel.`, notes[3].onset, at(notes[3]));
            }
        }
        for (const note of written) {
            if (!allowedAlter(key, note.p)) problem(list, "error", "mode", `${N.pitchLetterName(note.p)} is outside the mode.`, note.onset, at(note));
            else if (note.p.alter !== N.keyAlter(modulo(note.p.step, 7), key.fifths) && note.index !== count - 2) {
                problem(list, "warning", "inflection", `${N.pitchLetterName(note.p)}: in a cantus, raise a note only for the leading tone at the close.`, note.onset, at(note));
            }
        }

        // Suggestions while it's written: what the next note wants.
        if (unwritten) {
            const next = entries.find(entry => !entry.note.p);
            const a = entries[next.index - 2]?.note.p, b = entries[next.index - 1]?.note.p;
            if (a && b && Math.abs(b.step - a.step) >= 3 && next.index < count - 1) {
                const up = b.step > a.step;
                problem(list, "info", "suggest", `After the leap ${up ? "up" : "down"}, step ${up ? "down" : "up"}.`, next.onset, at(next));
            }
            if (!before.note.p && !last.note.p && unwritten === 2) {
                problem(list, "info", "suggest", fromBelow ? `To close: ${secondName} then ${finalName}, or ${leadingName} then ${finalName}.` : `To close: ${secondName} then ${finalName}.`, before.onset, at({ index: before.index }));
            }
            if (written.length >= count / 2 && unwritten > 2) {
                const pitches = written.map(note => midi(note.p));
                if (Math.max(...pitches) <= midi(written[0].p)) problem(list, "info", "suggest", "Rise to a high point before the close.", next.onset, at(next));
            }
        }
        return sortProblems(list);
    }

    // ---- Checking

    // How an interval sounds against another voice.
    function consonance(i) {
        if (i.quality === "P" && (i.simple === 1 || i.simple === 5)) return "perfect";
        if ((i.quality === "M" || i.quality === "m") && (i.simple === 3 || i.simple === 6)) return "imperfect";
        return "dissonant";
    }
    const MELODIC = new Set(["m2", "M2", "m3", "M3", "P4", "P5", "P8"]);
    // A leap a cantus or a species line can't take, under the rule it breaks:
    // augmented or diminished, a sixth other than a minor sixth up, or a
    // seventh or past an octave. Hoisted: the checkers above use it.
    function forbiddenLeap(list, melodic, step, onset, at) {
        if (MELODIC.has(melodic.name) || (melodic.name === "m6" && step > 0)) return;
        if (/^[Ad]/.test(melodic.quality)) problem(list, "error", "augmented", `A leap of ${melodic.name}, an augmented or diminished interval.`, onset, at);
        else if (melodic.number === 6) problem(list, "error", "sixth", melodic.name === "m6" ? "A leap of a minor sixth down; a sixth leaps only up." : `A leap of ${melodic.name}; of the sixths, only a minor sixth up.`, onset, at);
        else problem(list, "error", "leap", `A leap of ${melodic.name}.`, onset, at);
    }
    const beatOf = onset => modulo(onset, BAR);
    const barOf = (onset, size = BAR) => Math.floor(onset / size) + 1;
    const motion = (a1, a2, b1, b2) => {
        const da = Math.sign(midi(a2) - midi(a1)), db = Math.sign(midi(b2) - midi(b1));
        if (da === 0 && db === 0) return "none";
        if (da === 0 || db === 0) return "oblique";
        return da === db ? "similar" : "contrary";
    };
    const intervalWord = i => ({ 1: "unison", 2: "second", 3: "third", 4: "fourth", 5: "fifth", 6: "sixth", 7: "seventh", 8: "octave" })[i.number] ?? (i.simple === 1 ? "octave" : `${i.number}th`);
    const perfectKind = i => (i.simple === 1 ? "octaves" : "fifths");
    const VOICE_WORDS = ["soprano", "alto", "tenor", "bass"];

    // ---- The checker's rules (2.11.0), each one named: the id every problem
    // carries, a name, the groups of 2.8.0 they sit in, and the kinds of
    // exercise each judges (s species, c cantus, f four parts, m melody).
    // A locked rule is a fundamental and is never switched off. A rule kept
    // to some styles is checked only in those (a kind without styles, the
    // cantus, always checks it). What's written so far, and a suggestion for
    // what comes next, are always shown.
    const RULE_SECTIONS = Object.freeze({ voices: "Between the voices", line: "Each line", ends: "Beginning and end", parts: "Four parts" });
    const RULE_GROUPS = Object.freeze([
        ["voices", "parallel", "Parallel fifths and octaves"],
        ["voices", "hidden", "Hidden fifths and octaves"],
        ["voices", "contrary", "Other fifths and octaves"],
        ["voices", "crossing", "Voices crossing and overlapping"],
        ["voices", "spacing", "Space between the voices"],
        ["voices", "unison", "Unisons inside the exercise"],
        ["voices", "dissonance", "Dissonances and suspensions"],
        ["voices", "eighths", "Eighths in fifth species"],
        ["voices", "run", "Long runs of thirds or sixths"],
        ["line", "leap", "Leaps: how wide, and which intervals"],
        ["line", "recover", "Turning back after a leap"],
        ["line", "leaps", "Two leaps the same way"],
        ["line", "repeat", "Repeated notes"],
        ["line", "tritone", "Outlined tritones"],
        ["line", "climax", "One high point"],
        ["line", "range", "Range"],
        ["line", "mode", "Notes outside the mode"],
        ["line", "shape", "Notes on the line's shape"],
        ["ends", "opening", "How it begins"],
        ["ends", "cadence", "The cadence"],
        ["parts", "chords", "Chords of the key, and their bass"],
        ["parts", "doubling", "Doubling the leading tone"],
        ["parts", "seventh", "The leading tone and sevenths"],
        ["parts", "chromatic", "Chromatic notes"],
        ["parts", "nonchord", "Non-chord tones and suspensions"],
        ["parts", "harmonic", "Harmonic rhythm"]
    ].map(([section, id, label]) => Object.freeze({ section, id, label })));
    const KIND_CODES = { s: "species", c: "cantus", f: "fourpart", m: "melody" };
    const RULES = Object.freeze([
        ["parallel", "parallel", "Parallel fifths and octaves, note to note", "sf", { locked: true }],
        ["parallel", "downbeats", "Fifths and octaves on successive downbeats", "s", { locked: true }],
        ["hidden", "hidden", "Hidden fifths and octaves", "sf", { locked: true }],
        ["contrary", "contrary", "Fifths and octaves by contrary motion", "f"],
        ["contrary", "unequal", "A diminished fifth to a perfect fifth, with the bass", "f"],
        ["crossing", "crossing", "Voices crossing", "sf", { locked: true }],
        ["crossing", "overlap", "Voices overlapping", "f"],
        ["spacing", "spacing", "Upper voices within an octave", "f"],
        ["spacing", "bassSpacing", "Tenor and bass within a twelfth", "f", { styles: ["bach"] }],
        ["spacing", "apart", "Voices within a twelfth", "s"],
        ["unison", "unison", "No unison inside the exercise", "s"],
        ["dissonance", "consonant", "Only consonances in first species", "s", { locked: true }],
        ["dissonance", "strongBeat", "A consonance on the downbeat", "s", { locked: true }],
        ["dissonance", "weakBeat", "Dissonances pass, or turn back, by step", "s", { locked: true }],
        ["dissonance", "preparation", "A suspension prepared by a consonance", "s", { locked: true }],
        ["dissonance", "suspension", "A suspension resolves down by step", "s", { locked: true }],
        ["dissonance", "ninthEighth", `The 9${DASH}8 suspension above`, "s", { styles: ["fux"] }],
        ["eighths", "eighths", "Eighths in pairs, by step", "s"],
        ["run", "run", "No more than three thirds or sixths in a row", "s", { styles: ["renaissance"] }],
        ["leap", "leap", "No leap of a seventh, or past an octave", "scfm"],
        ["leap", "sixth", "A sixth only as a minor sixth up", "sc"],
        ["leap", "augmented", "Augmented and diminished leaps", "scfm"],
        ["recover", "recover", "Back by step after a leap", "sc"],
        ["leaps", "leaps", "Two leaps the same way", "sc"],
        ["repeat", "repeat", "Repeated notes", "sc"],
        ["tritone", "tritone", "An outlined tritone", "c"],
        ["climax", "climax", "One high point", "sc", { styles: ["renaissance"] }],
        ["range", "range", "Within a tenth", "sc"],
        ["range", "voiceRange", "Each voice in its range", "fm"],
        ["mode", "mode", "Notes of the mode", "sc"],
        ["mode", "inflection", "A note raised only at the close", "c"],
        ["shape", "circling", "No note too often", "c"],
        ["shape", "leapy", "Mostly steps", "c"],
        ["shape", "narrow", "Room enough: a fifth or more", "c"],
        ["shape", "stepwise", "A leap or two", "c"],
        ["shape", "sequence", "No figure repeated at once", "c"],
        ["opening", "opening", "How it begins", "sc"],
        ["cadence", "close", "How it ends", "scm"],
        ["cadence", "approach", "The last note reached by step", "sc"],
        ["cadence", "penult", "The note before the last", "c"],
        ["cadence", "leading", "The leading tone raised at the close", "sc"],
        ["chords", "chord", "The chord asked for, or one of the key", "f"],
        ["chords", "inversion", "The bass asked for", "f"],
        ["chords", "third", "Each chord with its third", "f"],
        ["chords", "cadenceAsked", "The cadence asked for", "f"],
        ["chords", "spelling", "Each chord spelled as it is", "f"],
        ["doubling", "doubled", "No doubled leading tone", "f", { locked: true }],
        ["seventh", "leadingTone", "The leading tone rises to the tonic", "f", { locked: true }],
        ["seventh", "seventh", "A seventh falls by step", "f", { locked: true }],
        ["seventh", "secondaryTone", "A secondary chord's leading tone rises to its target", "f"],
        ["seventh", "augmentedSixth", "An augmented sixth opens out to the fifth", "f"],
        ["chromatic", "crossRelation", "A note altered in the voice that had it", "f"],
        ["chromatic", "borrowedSixth", "A lowered sixth falls by step or is kept", "f"],
        ["chromatic", "neapolitan", "A Neapolitan's lowered second falls", "f"],
        ["chromatic", "commonTone", "A common-tone diminished seventh moves by step", "f"],
        ["chromatic", "raisedFifth", "An augmented fifth rises", "f"],
        ["chromatic", "heldTone", "A common tone kept into the new key", "f"],
        ["nonchord", "nonchord", "Non-chord tones approached and left as one", "f", { locked: true }],
        ["nonchord", "suspend", "A suspension prepared and resolved", "f", { locked: true }],
        ["nonchord", "doubledres", "A suspension's resolution not doubled", "f"],
        ["nonchord", "goals", "The goals asked for", "f"],
        ["harmonic", "weakStrong", "No chord struck again on a stronger beat", "f"],
        ["harmonic", "sixFour", "A cadential six-four on a stronger beat than its V", "f"]
    ].map(([group, id, label, kinds, { locked = false, styles = null } = {}]) => Object.freeze({
        group, id, label, locked, styles: styles && Object.freeze(styles),
        kinds: Object.freeze([...kinds].map(code => KIND_CODES[code]))
    })));
    const ruleById = id => RULES.find(rule => rule.id === id) ?? null;
    const RULES_ALWAYS = Object.freeze(["empty", "unfinished", "suggest"]);

    // The styles (2.11.0): where the sources differ, each kind's rules as one
    // tradition has them. The first is the kind's own; an exercise keeps its
    // style, and one without a style is in the first.
    const STYLES = Object.freeze({
        species: Object.freeze([
            Object.freeze({ id: "fux", label: "Fux, strict", note: "Fux's Gradus ad Parnassum (1725): hidden fifths and octaves by any similar motion, fifths on successive downbeats an error, 9-8 above a weaker suspension" }),
            Object.freeze({ id: "renaissance", label: "Renaissance", note: "As Jeppesen and Open Music Theory teach it: hidden fifths and octaves only when the upper voice leaps, a warning for fifths on successive downbeats in third species, and their guidelines for runs of thirds and the high point" })
        ]),
        fourpart: Object.freeze([
            Object.freeze({ id: "common", label: "Common practice", note: "As Kostka and Payne's Tonal Harmony has it: tenor and bass as far apart as needed" }),
            Object.freeze({ id: "bach", label: "Bach chorales", note: "As Bach's chorales are written: tenor and bass within a twelfth, octaves by contrary motion in the outer voices at the close" })
        ])
    });
    const stylesOf = kind => STYLES[kind] ?? null;
    const styleOf = exercise => {
        const list = stylesOf(exercise?.kind);
        if (!list) return null;
        return list.some(style => style.id === exercise.style) ? exercise.style : list[0].id;
    };
    // An exercise in another style: unknown styles, and kinds without them, unchanged.
    function withStyle(exercise, style) {
        const list = stylesOf(exercise?.kind);
        if (!list?.some(each => each.id === style) || styleOf(exercise) === style) return exercise;
        return Object.freeze({ ...exercise, style });
    }
    // Whether a rule judges an exercise of this kind, in its style.
    const ruleApplies = (rule, exercise) => rule.kinds.includes(exercise.kind) && (!rule.styles || !stylesOf(exercise.kind) || rule.styles.includes(styleOf(exercise)));
    const rulesFor = exercise => RULES.filter(rule => ruleApplies(rule, exercise));

    // Essentials: only what breaks the voices' independence, the dissonance
    // treatment, and the chords themselves; Strict, every rule.
    const RULE_ESSENTIALS = Object.freeze(["parallel", "hidden", "crossing", "dissonance", "chords", "doubling", "seventh", "nonchord"]);
    const RULE_PRESETS = Object.freeze({
        strict: Object.freeze([]),
        essentials: Object.freeze(RULES.filter(rule => !rule.locked && !RULE_ESSENTIALS.includes(rule.group)).map(rule => rule.id))
    });

    // The rules switched off, as stored: known ids that may be switched off,
    // once each, in order.
    function cleanRulesOff(list) {
        if (!Array.isArray(list)) return [];
        return RULES.filter(rule => !rule.locked && list.includes(rule.id)).map(rule => rule.id);
    }
    // Before 2.11.0 whole groups were switched off: their rules, now.
    const rulesOfGroups = groups => (Array.isArray(groups) ? cleanRulesOff(RULES.filter(rule => groups.includes(rule.group)).map(rule => rule.id)) : []);

    // The problems the rules still on report. A locked rule always reports.
    function withRules(problems, off) {
        const quiet = new Set(cleanRulesOff(off));
        return problems.filter(each => !quiet.has(each.rule));
    }

    // Problems: { level: "error" | "warning" | "info", rule, text, bar, at: [{ voice, index }] }.
    // `size`, the bar's length: four parts' meter's (2.17.0).
    function problem(list, level, rule, text, onset, at, size = BAR) {
        list.push(Object.freeze({ level, rule, text, bar: onset === null ? 0 : barOf(onset, size), at: Object.freeze(at) }));
    }

    function checkSpecies(exercise) {
        const { score, species } = exercise;
        const key = score.key;
        const voices = N.voicesOf(score);
        const cfIndex = exercise.given, cpIndex = 1 - cfIndex;
        const cpAbove = cpIndex === 0;
        const cp = N.timed(voices[cpIndex].notes);
        const cf = N.timed(voices[cfIndex].notes);
        const list = [];
        const cfAt = time => cf.find(entry => entry.onset <= time && time < entry.onset + entry.length);
        // The notes written so far, struck or held, with the cantus under each.
        const notes = cp.filter(entry => entry.note.p).map(entry => {
            const under = cfAt(entry.onset);
            const upper = cpAbove ? entry.note.p : under.note.p, lower = cpAbove ? under.note.p : entry.note.p;
            return { ...entry, p: entry.note.p, cf: under, vertical: N.interval(lower, upper), crossed: midi(upper) < midi(lower) };
        });
        const opening = cp.findIndex(entry => entry.note.p);
        const unwritten = cp.filter((entry, index) => !entry.note.p && !(index === 0 && species > 1)).length;
        if (unwritten) problem(list, "info", "unfinished", `${unwritten} ${unwritten === 1 ? "note" : "notes"} still to write.`, null, []);
        const at = entry => [{ voice: cpIndex, index: entry.index }];
        const struck = notes.filter(note => !note.held);
        const strict = styleOf(exercise) === "fux";
        // The double neighbor (2.11.0), as Open Music Theory has it: in a bar
        // of quarters the first and last notes the same, the two between a
        // step above and below it (either order), and the line going on the
        // same way into the next downbeat (once that's written).
        const doubleNeighbor = n => {
            const beat = beatOf(notes[n].onset);
            const start = beat === 2 ? n - 1 : beat === 4 ? n - 2 : -1;
            const figure = start >= 0 ? notes.slice(start, start + 4) : [];
            if (figure.length !== 4 || figure.some((note, k) => N.lengthOf(note.note) !== 2 || beatOf(note.onset) !== 2 * k || barOf(note.onset) !== barOf(figure[0].onset))) return false;
            const [first, second, third, last] = figure;
            if (midi(first.p) !== midi(last.p)) return false;
            if ([second.p.step - first.p.step, third.p.step - first.p.step].sort((a, b) => a - b).join() !== "-1,1") return false;
            const after = notes[start + 4];
            return !after || Math.sign(after.p.step - last.p.step) === Math.sign(last.p.step - third.p.step);
        };

        notes.forEach((note, n) => {
            const beat = beatOf(note.onset);
            const kind = consonance(note.vertical);
            const previous = notes[n - 1], next = notes[n + 1];
            const stepIn = previous && Math.abs(note.p.step - previous.p.step) === 1;
            const stepOut = next && Math.abs(next.p.step - note.p.step) === 1;
            const sameWay = previous && next && Math.sign(note.p.step - previous.p.step) === Math.sign(next.p.step - note.p.step);
            const passing = stepIn && stepOut && sameWay;
            const neighbor = stepIn && stepOut && !sameWay && midi(next.p) === midi(previous.p);
            const word = `a ${note.vertical.name} (${intervalWord(note.vertical)})`;
            if (note.crossed) problem(list, "error", "crossing", `The counterpoint crosses the cantus firmus.`, note.onset, at(note));
            if (kind === "dissonant") {
                const strong = beat === 0 || (beat === 4 && species === 5 && N.lengthOf(note.note) >= 4);
                if (note.held) {
                    // A suspension: resolved down by step onto a consonance.
                    const resolves = next && !next.held && next.p.step === note.p.step - 1 && consonance(next.vertical) !== "dissonant";
                    if (!resolves) problem(list, "error", "suspension", `A suspension, ${word}, should resolve down by step to a consonance.`, note.onset, at(note));
                    // 9-8 (or 2-1) above the cantus: in the strict style a weaker suspension than 7-6 and 4-3.
                    else if (strict && cpAbove && note.vertical.simple === 2) problem(list, "warning", "ninthEighth", `A 9${DASH}8 suspension: in the strict style, 7${DASH}6 and 4${DASH}3 are the suspensions above the cantus.`, note.onset, at(note));
                } else if (species === 1) {
                    problem(list, "error", "consonant", `A dissonance: ${word}. First species uses only consonances.`, note.onset, at(note));
                } else if (species === 4 && note.note.tie) {
                    // The fourth species' preparation: a note tied over the bar line.
                    problem(list, "error", "preparation", `The note before a tie must be consonant, not ${word}.`, note.onset, at(note));
                } else if (strong) {
                    problem(list, "error", "strongBeat", `A dissonance on the downbeat: ${word}.`, note.onset, at(note));
                } else {
                    // Untied in the fourth species (2.11.0), the syncopation is broken and the
                    // bar is written as in the second: a weak-beat dissonance passes by step.
                    const freer = species === 3 || species === 5;
                    const cambiata = freer && stepIn && previous.p.step > note.p.step && next && next.p.step === note.p.step - 2 && notes[n + 2] && notes[n + 2].p.step === next.p.step + 1;
                    const allowed = passing || (freer && (neighbor || cambiata || doubleNeighbor(n)));
                    if (!allowed) problem(list, "error", "weakBeat", freer ? `A dissonance must pass, or turn back, by step: ${word}.` : `A dissonance on the weak beat must pass by step: ${word}.`, note.onset, at(note));
                }
            }
            if (note.vertical.simple === 1 && note.vertical.number === 1 && n > 0 && n < notes.length - 1 && beat === 0 && !note.held) {
                problem(list, "error", "unison", "A unison in the middle of the exercise: the voices merge.", note.onset, at(note));
            }
        });

        // The opening: a perfect consonance, never a fifth below the cantus.
        const first = struck[0];
        if (first) {
            const ok = cpAbove ? ["P1", "P5", "P8"].includes(first.vertical.simpleName) : first.vertical.simpleName === "P1";
            if (!ok) problem(list, "error", "opening", cpAbove ? `Begin on a unison, fifth or octave, not ${first.vertical.name}.` : `Below the cantus, begin on a unison or octave, not ${first.vertical.name}.`, first.onset, at(first));
        }
        // The close: an octave or unison, reached by step, the leading tone raised.
        const last = notes.at(-1);
        if (!unwritten && last) {
            if (last.vertical.simpleName !== "P1") problem(list, "error", "close", `End on a unison or octave, not ${last.vertical.name}.`, last.onset, at(last));
            const before = struck.at(-2);
            if (before) {
                const step = last.p.step - before.p.step;
                if (Math.abs(step) !== 1) problem(list, "error", "approach", "Reach the last note by step.", last.onset, at(last));
                else if (step === 1 && midi(last.p) - midi(before.p) !== 1 && key.mode !== "phrygian") {
                    const raised = N.pitch(before.p.step, before.p.alter + 1);
                    problem(list, "error", "leading", `Raise the leading tone: ${N.pitchLetterName(raised)}, a half step below the final.`, before.onset, at(before));
                }
            }
        }

        // Parallels and hidden perfect intervals, note to note (and in the
        // second and third species from downbeat to downbeat).
        const pairs = [];
        for (let n = 1; n < struck.length; n++) pairs.push([struck[n - 1], struck[n], "next"]);
        if (species === 2 || species === 3) {
            const downs = struck.filter(note => beatOf(note.onset) === 0);
            for (let n = 1; n < downs.length; n++) if (barOf(downs[n].onset) === barOf(downs[n - 1].onset) + 1) pairs.push([downs[n - 1], downs[n], "downbeats"]);
        }
        for (const [a, b, how] of pairs) {
            const cpA = a.p, cpB = b.p, cfA = a.cf.note.p, cfB = b.cf.note.p;
            const move = motion(cpA, cpB, cfA, cfB);
            if (consonance(b.vertical) !== "perfect" || move === "oblique" || move === "none") continue;
            const same = consonance(a.vertical) === "perfect" && a.vertical.simple === b.vertical.simple;
            if (same && move === "similar") {
                // On successive downbeats in third species: an error in the strict style, a warning in the Renaissance style.
                if (how === "downbeats") problem(list, species === 3 && !strict ? "warning" : "error", "downbeats", `Parallel ${perfectKind(b.vertical)} on successive downbeats.`, b.onset, [...at(a), ...at(b)]);
                else problem(list, "error", "parallel", `Parallel ${perfectKind(b.vertical)}.`, b.onset, [...at(a), ...at(b)]);
            } else if (move === "similar" && how === "next") {
                // Fux reaches a perfect consonance only by contrary or oblique motion;
                // The Renaissance style minds similar motion only when the upper voice leaps.
                const upperA = cpAbove ? cpA : cfA, upperB = cpAbove ? cpB : cfB;
                if (strict) problem(list, "error", "hidden", `Hidden ${perfectKind(b.vertical)}: both voices move the same way into a perfect interval.`, b.onset, at(b));
                else if (Math.abs(upperB.step - upperA.step) > 1) problem(list, "error", "hidden", `Hidden ${perfectKind(b.vertical)}: both voices move the same way into a perfect interval, the upper by leap.`, b.onset, at(b));
            }
        }

        // The line: its leaps, repeats, range and highest note.
        for (let n = 1; n < struck.length; n++) {
            const a = struck[n - 1], b = struck[n];
            if (notes.indexOf(b) !== notes.indexOf(a) + 1 && !notes.slice(notes.indexOf(a) + 1, notes.indexOf(b)).every(note => note.held)) continue;
            const melodic = N.interval(a.p, b.p);
            const step = b.p.step - a.p.step;
            if (midi(a.p) === midi(b.p)) {
                problem(list, species === 2 || species === 3 ? "error" : "warning", "repeat", "A repeated note.", b.onset, at(b));
            } else forbiddenLeap(list, melodic, step, b.onset, [...at(a), ...at(b)]);
            const c = struck[n + 1];
            if (Math.abs(step) >= 3 && c) {
                const after = c.p.step - b.p.step;
                if (!(Math.abs(after) === 1 && Math.sign(after) !== Math.sign(step))) problem(list, "warning", "recover", `After a leap of ${N.interval(a.p, b.p).name}, turn back by step.`, c.onset, at(c));
            }
            if (c && Math.abs(step) > 1) {
                const after = c.p.step - b.p.step;
                if (Math.abs(after) > 1 && Math.sign(after) === Math.sign(step)) {
                    const outline = N.interval(a.p, c.p);
                    if (outline.number > 8 || !["P5", "P8", "M6", "m6", "P4", "M3", "m3"].includes(outline.simpleName === "P1" ? "P8" : outline.name)) {
                        problem(list, "warning", "leaps", `Two leaps the same way outline ${outline.name}.`, c.onset, at(c));
                    }
                }
            }
        }
        if (struck.length > 1) {
            const pitches = struck.map(note => midi(note.p));
            const span = N.interval(struck[pitches.indexOf(Math.min(...pitches))].p, struck[pitches.indexOf(Math.max(...pitches))].p);
            if (span.number > 10) problem(list, "warning", "range", `The counterpoint spans ${span.name}; keep it within a tenth.`, null, []);
            const top = Math.max(...pitches);
            const tops = struck.filter(note => midi(note.p) === top);
            if (!strict && tops.length > 1 && !unwritten) problem(list, "warning", "climax", `The highest note, ${N.pitchLetterName(tops[0].p)}, comes ${tops.length} times; one high point is stronger.`, tops[1].onset, at(tops[1]));
        }
        for (const note of struck) {
            if (note.vertical.number > 12) problem(list, "warning", "apart", "The voices are more than a twelfth apart.", note.onset, at(note));
            if (!allowedAlter(key, note.p)) problem(list, "error", "mode", `${N.pitchLetterName(note.p)} is outside the mode.`, note.onset, at(note));
        }
        // Too many thirds or sixths in a row, downbeat to downbeat.
        const downs = struck.filter(note => beatOf(note.onset) === 0);
        let run = 1;
        for (let n = 1; n < downs.length; n++) {
            const same = consonance(downs[n].vertical) === "imperfect" && downs[n].vertical.simple === downs[n - 1].vertical.simple;
            run = same ? run + 1 : 1;
            if (!strict && run === 4) problem(list, "warning", "run", `Four ${downs[n].vertical.simple === 3 ? "thirds" : "sixths"} in a row; vary the intervals.`, downs[n].onset, at(downs[n]));
        }
        // Fifth species: eighths come in pairs on a weak beat, by step.
        if (species === 5) {
            const eighths = notes.filter(note => note.note.d === "e");
            for (let n = 0; n < eighths.length; n += 2) {
                const a = eighths[n], b = eighths[n + 1];
                const pair = b && b.onset === a.onset + 1 && (beatOf(a.onset) === 2 || beatOf(a.onset) === 6) && Math.abs(b.p.step - a.p.step) === 1;
                if (!pair) {
                    problem(list, "error", "eighths", "Eighths come in pairs, on the second or fourth beat, moving by step.", a.onset, at(a));
                    if (b && b.onset !== a.onset + 1) n -= 1;
                }
            }
        }
        return sortProblems(list);
    }

    const LEVELS = { error: 0, warning: 1, info: 2 };
    const sortProblems = list => Object.freeze([...list].sort((a, b) => (a.level === "info") - (b.level === "info") || a.bar - b.bar || LEVELS[a.level] - LEVELS[b.level]));

    // ---- Four-part writing: chords from numerals

    // A numeral as kept: ASCII, "o" for diminished and "h" for half-
    // diminished, a figure for the inversion, and a target for a secondary;
    // b or # before a numeral or its target (2.16.0) lowers or raises the root:
    // I, ii6, IV64, V7, V65, viio43, iih42, V7/V, viio7/ii, bVI, V7/bVI.
    const NUMERAL = /^([b#])?(VII|VI|V|IV|III|II|I|vii|vi|v|iv|iii|ii|i)(o|h|\+)?(7|65|43|42|64|6)?(?:\/([b#])?(VII|VI|V|IV|III|II|I|vii|vi|v|iv|iii|ii|i))?$/;
    const ROMAN = ["I", "II", "III", "IV", "V", "VI", "VII"];
    // The augmented sixths (2.16.0), kept by name: It6, Fr6, Ger6.
    const AUGMENTED = /^(It|Fr|Ger)6$/;
    // The common-tone diminished seventh (2.16.0), over the tonic: cto7.
    const COMMON_TONE = /^cto7$/;
    const FIGURES = { "": [0, false], 6: [1, false], 64: [2, false], 7: [0, true], 65: [1, true], 43: [2, true], 42: [3, true] };
    const SHIFT = Object.freeze({ "": 0, b: -1, "#": 1 });
    const SHIFT_SIGN = Object.freeze({ "": "", b: FLAT, "#": SHARP });
    // A triad's third and fifth over its root, in semitones, by its quality.
    const TRIADS = Object.freeze({ major: [4, 7], minor: [3, 7], diminished: [3, 6], augmented: [4, 8] });
    // The alteration that makes a letter sound a pitch class, or null past a double sharp or flat.
    const alterFor = (letter, pc) => {
        const alter = modulo(pc - N.NATURAL[letter] + 6, 12) - 6;
        return Math.abs(alter) > 2 ? null : alter;
    };

    // A chord's notes, as its numeral's quality has them (2.16.0: before,
    // the key's notes, so vii°7/V was spelled F♯ A C E and iv in major
    // F A C). Its root is the key's degree, in minor with the leading tone
    // raised for V and vii (v and VII keep the key's), or for a secondary,
    // the degree in the major key of its target; moved by a b or # before
    // it. Over the root, a capital numeral's third and fifth are major, a
    // small one's minor, diminished with o or h and augmented with +; its
    // seventh is diminished with o, minor with h, else the scale's (V7's
    // minor, IV7's major) on its own root, and minor on a root moved.
    // A secondary carries its target's root and the leading tone that rises
    // to it; vii°7/V's F♯ rises to G.
    function chordFromNumeral(text, key) {
        const augmented = AUGMENTED.exec(String(text ?? ""));
        if (augmented) return augmentedSixth(augmented[1], key);
        if (COMMON_TONE.test(String(text ?? ""))) return commonToneSeventh(key);
        const match = NUMERAL.exec(String(text ?? ""));
        if (!match) return null;
        const [, shift = "", numeral, quality = "", figure = "", targetShift = "", target = ""] = match;
        const [inversion, seventh] = FIGURES[figure];
        const degree = ROMAN.indexOf(numeral.toUpperCase());
        const minor = ["minor", "aeolian"].includes(key.mode);
        const lower = numeral === numeral.toLowerCase();
        let scale = key, raise = minor && ((degree === 4 && numeral === "V") || (degree === 6 && numeral === "vii"));
        if (target) {
            const targetRoot = spellDegree(key, ROMAN.indexOf(target.toUpperCase()), minor && target === "vii");
            targetRoot.alter += SHIFT[targetShift];
            // The major key on the target's root, past seven sharps or flats
            // when it must be (2.16.0): V/V in C♯ major is spelled in G♯ major.
            scale = { fifths: N.keyFifths(N.pitchLetterName(N.pitch(targetRoot.letter, 0)), "major") + 7 * targetRoot.alter, mode: "major" };
            raise = false;
        }
        const diatonic = stack(scale, degree, seventh, raise);
        const root = { letter: diatonic[0].letter, alter: diatonic[0].alter + SHIFT[shift] };
        const rootPc = modulo(N.NATURAL[root.letter] + root.alter, 12);
        const over = (steps, semitones) => {
            const letter = modulo(root.letter + steps, 7);
            return { letter, alter: alterFor(letter, rootPc + semitones) };
        };
        const [third, fifth] = TRIADS[quality === "o" || quality === "h" ? "diminished" : quality === "+" ? "augmented" : lower ? "minor" : "major"];
        const tones = [root, over(2, third), over(4, fifth)];
        if (seventh) tones.push(quality === "o" ? over(6, 9) : quality === "h" || shift ? over(6, 10) : diatonic[3]);
        // Past a double sharp or flat, there's no note to write.
        if (tones.some(tone => tone.alter === null || Math.abs(tone.alter) > 2)) return null;
        const pcs = tones.map(tone => modulo(N.NATURAL[tone.letter] + tone.alter, 12));
        const leads = Boolean(target) && (numeral === "V" || (numeral === "vii" && quality));
        const leadingPc = leads ? pcs[numeral === "V" ? 1 : 0] : null;
        return Object.freeze({
            numeral: text, tones: Object.freeze(tones.map(tone => Object.freeze(tone))), pcs: Object.freeze(pcs), inversion, seventh, bass: tones[inversion], bassPc: pcs[inversion], quality, lower,
            mask: pcs.reduce((bits, pc) => bits | (1 << pc), 0), target: target ? targetShift + target : null, leadingPc, goalPc: leads ? modulo(leadingPc + 1, 12) : null
        });
    }

    // An augmented sixth (2.16.0) over the lowered sixth degree: ♭6, ♯4 and
    // the tonic (It+6, the tonic doubled), with 2 (Fr+6) or ♭3 (Ger+6; in a
    // major key spelled ♯2, as it rises to the third of I6/4, unless
    // `flatThird`): in C, A♭ F♯ C, with D, E♭ or D♯. It has no root: ♭6 and
    // ♯4 come first, every note is needed, and ♭6 is always its bass.
    function augmentedSixth(kind, key, flatThird = false) {
        const tonic = tonicOf(key);
        const tonicPc = modulo(N.NATURAL[tonic.step] + tonic.alter, 12);
        const minor = ["minor", "aeolian"].includes(key.mode);
        const at = (steps, semitones) => {
            const letter = modulo(tonic.step + steps, 7);
            return { letter, alter: alterFor(letter, tonicPc + semitones) };
        };
        const tones = [at(5, 8), at(3, 6), at(0, 0)];
        if (kind === "Fr") tones.push(at(1, 2));
        if (kind === "Ger") tones.push(minor || flatThird ? at(2, 3) : at(1, 3));
        if (tones.some(tone => tone.alter === null)) return null;
        const pcs = tones.map(tone => modulo(N.NATURAL[tone.letter] + tone.alter, 12));
        return Object.freeze({
            numeral: `${kind}6`, tones: Object.freeze(tones.map(tone => Object.freeze(tone))), pcs: Object.freeze(pcs), inversion: 0, seventh: false, bass: tones[0], bassPc: pcs[0], quality: "", lower: false,
            mask: pcs.reduce((bits, pc) => bits | (1 << pc), 0), target: null, leadingPc: null, goalPc: null, aug: kind
        });
    }
    // A common-tone diminished seventh (2.16.0), the tonic held under ♯2, ♯4
    // and 6 (in C, C D♯ F♯ A): each of them a neighbor to the tonic chord it
    // embellishes. Kept by itself, the tonic first and always its bass.
    function commonToneSeventh(key) {
        const tonic = tonicOf(key);
        const tonicPc = modulo(N.NATURAL[tonic.step] + tonic.alter, 12);
        const tones = [[0, 0], [1, 3], [3, 6], [5, 9]].map(([steps, semitones]) => {
            const letter = modulo(tonic.step + steps, 7);
            return { letter, alter: alterFor(letter, tonicPc + semitones) };
        });
        if (tones.some(tone => tone.alter === null)) return null;
        const pcs = tones.map(tone => modulo(N.NATURAL[tone.letter] + tone.alter, 12));
        return Object.freeze({
            numeral: "cto7", tones: Object.freeze(tones.map(tone => Object.freeze(tone))), pcs: Object.freeze(pcs), inversion: 0, seventh: false, bass: tones[0], bassPc: pcs[0], quality: "o", lower: true,
            mask: pcs.reduce((bits, pc) => bits | (1 << pc), 0), target: null, leadingPc: null, goalPc: null, ct: true
        });
    }
    // A chord named by itself rather than by a root (2.16.0): an augmented
    // sixth or a common-tone diminished seventh, every note needed, the bass fixed.
    const fixedChord = chord => Boolean(chord.aug || chord.ct);
    // The notes a chord needs (2.16.0): its root and third, and its seventh;
    // every note of one named by itself.
    const neededPcs = chord => (fixedChord(chord) ? chord.pcs : chord.seventh ? [chord.pcs[0], chord.pcs[1], chord.pcs[3]] : [chord.pcs[0], chord.pcs[1]]);

    function spellDegree(key, degree, raise) {
        const tonic = tonicOf(key);
        const letter = modulo(tonic.step + degree, 7);
        return { letter, alter: N.keyAlter(letter, key.fifths) + (raise ? 1 : 0) };
    }

    // A chord's notes by thirds from a degree: root, third, fifth (seventh).
    function stack(key, degree, seventh, raiseLeading) {
        const tones = [];
        const leading = modulo(tonicOf(key).step + 6, 7);
        for (let k = 0; k < (seventh ? 4 : 3); k++) {
            const tone = spellDegree(key, degree + 2 * k, false);
            if (raiseLeading && tone.letter === leading) tone.alter += 1;
            tones.push(Object.freeze(tone));
        }
        return tones;
    }

    // The figures under a bass for a chord: its inversion's (6, 6 4, 7, 6 5,
    // 4 3, 4 2), each with the accidental its note needs against the key; a
    // third that needs one is shown by the accidental alone.
    function figuresFor(chord, key) {
        // An augmented sixth or a common-tone diminished seventh (2.16.0):
        // each note's number over the bass, with the accidental it needs
        // against the key: ♯6 3, ♯6 4 3, ♯6 5 3; 6 ♯4 ♯2.
        if (fixedChord(chord)) {
            const numbers = new Map();
            chord.tones.slice(1).forEach(tone => {
                const number = modulo(tone.letter - chord.bass.letter, 7) + 1;
                numbers.set(number, (tone.alter === N.keyAlter(tone.letter, key.fifths) ? "" : SIGN[String(tone.alter)]) + String(number));
            });
            return Object.freeze([...numbers.entries()].sort((a, b) => b[0] - a[0]).map(([, text]) => text));
        }
        const base = chord.seventh ? [["7"], ["6", "5"], ["4", "3"], ["4", "2"]][chord.inversion] : [[], ["6"], ["6", "4"]][chord.inversion];
        const figures = [...base];
        const bass = chord.bass;
        chord.tones.forEach((tone, index) => {
            if (index === chord.inversion) return;
            if (tone.alter === N.keyAlter(tone.letter, key.fifths)) return;
            const number = String(modulo(tone.letter - bass.letter, 7) + 1);
            const sign = SIGN[String(tone.alter)];
            const at = figures.indexOf(number);
            if (at >= 0) figures[at] = sign + number;
            else if (number === "3") figures.push(sign);
            else figures.push(sign + number);
        });
        // Stacked by number, the highest on top; an accidental alone is the
        // third's (2.16.0: V7/V in minor read 7 ♯ ♯5).
        const numberOf = figure => Number(figure.replace(/[^0-9]/g, "")) || 3;
        return Object.freeze(figures.sort((a, b) => numberOf(b) - numberOf(a)));
    }

    // How a numeral is shown: the numeral, its quality sign, its figures
    // stacked after it, and a target: { numeral, figures, target }.
    // Kostka and Payne's names (2.16.0): N for the Neapolitan, ♭II; It+6,
    // Fr+6, Ger+6 for the augmented sixths.
    function numeralParts(text) {
        const augmented = AUGMENTED.exec(String(text ?? ""));
        if (augmented) return Object.freeze({ numeral: augmented[1], figures: Object.freeze(["+6"]), target: "" });
        if (COMMON_TONE.test(String(text ?? ""))) return Object.freeze({ numeral: `ct${DIM}`, figures: Object.freeze(["7"]), target: "" });
        const match = NUMERAL.exec(String(text ?? ""));
        if (!match) return null;
        const [, shift = "", numeral, quality = "", figure = "", targetShift = "", target = ""] = match;
        if (shift === "b" && numeral === "II" && !quality && !target && ["", "6"].includes(figure)) return Object.freeze({ numeral: "N", figures: Object.freeze(figure ? ["6"] : []), target: "" });
        const sign = quality === "o" ? DIM : quality === "h" ? HALF_DIM : quality;
        const figures = { "": [], 6: ["6"], 64: ["6", "4"], 7: ["7"], 65: ["6", "5"], 43: ["4", "3"], 42: ["4", "2"] }[figure];
        return Object.freeze({ numeral: SHIFT_SIGN[shift] + numeral + sign, figures: Object.freeze(figures), target: target ? `/${SHIFT_SIGN[targetShift]}${target}` : "" });
    }
    const numeralText = text => {
        const parts = numeralParts(text);
        return parts ? parts.numeral + parts.figures.join("") + parts.target : String(text ?? "");
    };

    // The chords a key offers for analysis: each degree's triad and seventh
    // (minor with its raised leading tone in V and vii, and the subtonic VII
    // as well, 2.16.0), and (2.16.0; before, V/V and V7/V alone) the
    // secondary dominants of each major and minor triad: V, V7, vii° and
    // vii°7 of it, and viiø7 of a major one. Kept a key at a time.
    const SECONDARY_TARGETS = Object.freeze({ major: Object.freeze(["ii", "iii", "IV", "V", "vi"]), minor: Object.freeze(["III", "iv", "V", "VI", "VII"]) });
    // A major key's chords borrowed from its parallel minor (2.16.0): i, ii°,
    // iiø7, iv, ♭III, ♭VI, ♭VII, v and vii°7. Read after the key's own and
    // its secondaries, with the Neapolitan and the augmented sixths.
    const BORROWED = Object.freeze(["i", "iio", "iih7", "iv", "bIII", "bVI", "bVII", "v", "viio7"]);
    const borrowedChords = new WeakSet();
    const MEDIANTS = Object.freeze(["III", "VI", "biii", "bvi"]);
    const mediantChords = new WeakSet();
    const keyChordsKept = new Map();
    function keyChords(key) {
        const id = `${key.fifths} ${key.mode}`;
        if (keyChordsKept.has(id)) return keyChordsKept.get(id);
        const minor = ["minor", "aeolian"].includes(key.mode);
        const triads = minor ? ["i", "iio", "III", "iv", "V", "VI", "viio", "VII"] : ["I", "ii", "iii", "IV", "V", "vi", "viio"];
        const sevenths = minor ? ["i7", "iih7", "III7", "iv7", "V7", "VI7", "viio7", "VII7"] : ["I7", "ii7", "iii7", "IV7", "V7", "vi7", "viih7"];
        const secondaries = SECONDARY_TARGETS[minor ? "minor" : "major"].flatMap(target => ["V", "V7", "viio", "viio7", ...(target === target.toUpperCase() ? ["viih7"] : [])].map(numeral => `${numeral}/${target}`));
        // And in both modes the Neapolitan and the augmented sixths (2.16.0),
        // a major key's German sixth spelled with ♭3 as well as ♯2.
        const borrowed = [...(minor ? [] : BORROWED), "bII", "It6", "Fr6", "Ger6"].map(text => chordFromNumeral(text, key)).concat(minor ? [] : [augmentedSixth("Ger", key, true)]).filter(Boolean);
        borrowed.forEach(chord => borrowedChords.add(chord));
        // A major key's chromatic mediants, read after its secondaries (E G♯ B
        // in C is V/vi, unless it's asked for as III), its altered dominants
        // and its common-tone diminished seventh (2.16.0).
        const mediants = (minor ? [] : MEDIANTS).map(text => chordFromNumeral(text, key)).filter(Boolean);
        mediants.forEach(chord => mediantChords.add(chord));
        const altered = (minor ? [] : ["V+", "V+7", "cto7"]).map(text => chordFromNumeral(text, key)).filter(Boolean);
        altered.forEach(chord => borrowedChords.add(chord));
        const chords = Object.freeze([...[...triads, ...sevenths, ...secondaries].map(text => chordFromNumeral(text, key)).filter(Boolean), ...borrowed, ...mediants, ...altered]);
        keyChordsKept.set(id, chords);
        return chords;
    }
    // A minor key's last chord may be major (2.16.0), a Picardy third: there,
    // and only there, A C♯ E in A minor is I, not V/iv.
    const closingChordsKept = new Map();
    function closingChords(key) {
        const id = `${key.fifths} ${key.mode}`;
        if (!closingChordsKept.has(id)) {
            const minor = ["minor", "aeolian"].includes(key.mode);
            closingChordsKept.set(id, minor ? Object.freeze([...keyChords(key), chordFromNumeral("I", key)].filter(Boolean)) : keyChords(key));
        }
        return closingChordsKept.get(id);
    }

    // Four notes as a numeral with its figures, or null: the key's chord whose
    // notes these are, its root and third present (its seventh, for a seventh
    // chord), the bass naming the inversion. Of chords that sound alike
    // (2.16.0: vii°7/V and vii°7/iii, I and V/IV), one spelled as the notes
    // are comes first, then one of the key's own, then a secondary, then a
    // borrowed one, then the plainer;
    // `spelled` says whether the notes are spelled as the chord's.
    // A common-tone diminished seventh, over the tonic, before vii°4/2 of iii,
    // which sounds the same there (2.16.0); a chromatic mediant last.
    const tierOf = chord => (chord.ct ? 0.5 : chord.target ? 1 : mediantChords.has(chord) ? 3 : borrowedChords.has(chord) ? 2 : 0);
    // Over a bass pedal (`overPedal`, 2.16.0), the notes above it named in
    // root position, as no note of theirs is the bass.
    function analyze(pitches, key, known = keyChords(key), overPedal = false) {
        const sounding = pitches.filter(Boolean);
        if (sounding.length < 3) return null;
        const pcs = new Set(sounding.map(p => modulo(midi(p), 12)));
        const mask = [...pcs].reduce((bits, pc) => bits | (1 << pc), 0);
        const bassPc = modulo(midi(sounding.reduce((low, p) => (midi(p) < midi(low) ? p : low))), 12);
        const fits = known.filter(chord => (mask & ~chord.mask) === 0 && neededPcs(chord).every(pc => pcs.has(pc)) && (overPedal || (fixedChord(chord) ? bassPc === chord.bassPc : chord.pcs.includes(bassPc))));
        if (!fits.length) return null;
        const spelledAs = chord => sounding.every(p => chord.tones.some(tone => tone.letter === modulo(p.step, 7) && tone.alter === p.alter));
        const chord = fits.map(each => ({ each, spelled: spelledAs(each) }))
            .sort((a, b) => Number(b.spelled) - Number(a.spelled) || tierOf(a.each) - tierOf(b.each) || Number(a.each.seventh) - Number(b.each.seventh) || a.each.numeral.length - b.each.numeral.length)[0];
        // An augmented sixth is named as it is, spelled either way (Ger+6).
        if (fixedChord(chord.each)) return Object.freeze({ numeral: chord.each.numeral, chord: chord.each, spelled: chord.spelled });
        const inversion = overPedal ? 0 : chord.each.pcs.indexOf(bassPc);
        const figure = chord.each.seventh ? ["7", "65", "43", "42"][inversion] : ["", "6", "64"][inversion];
        const [main, target] = chord.each.numeral.split("/");
        const plain = main.replace(/7$/, "");
        return Object.freeze({ numeral: plain + figure + (target ? `/${target}` : ""), chord: chordFromNumeral(plain + figure + (target ? `/${target}` : ""), key), spelled: chord.spelled });
    }

    // ---- Four-part exercises

    const PROGRESSIONS = Object.freeze({
        major: Object.freeze([
            ["I", "IV", "V", "I"], ["I", "vi", "ii6", "V", "I"], ["I", "ii65", "V7", "I"], ["I", "IV6", "V6", "I"], ["I", "IV", "I64", "V", "I"],
            ["I", "V6", "vi", "IV", "V7", "I"], ["I", "V43", "I6", "IV", "V7", "I"], ["I", "vi", "IV", "ii6", "V7", "vi"], ["I", "ii6", "V/V", "V", "I"],
            ["I", "IV", "viio6", "I6", "ii6", "V", "I"], ["I", "V65", "I", "IV", "V42", "I6", "V", "I"]
        ].map(Object.freeze)),
        minor: Object.freeze([
            ["i", "iv", "V", "i"], ["i", "iv6", "V", "i"], ["i", "iio6", "V7", "i"], ["i", "VI", "iv", "V", "i"], ["i", "iv", "i64", "V", "i"],
            ["i", "V65", "i", "iv6", "V", "i"], ["i", "VI", "iio6", "V7", "VI"], ["i", "iv", "viio7", "i"]
        ].map(Object.freeze))
    });
    // Every key (2.16.0; before, six major and five minor), for four parts and
    // a cantus made to the rules: by how many sharps or flats, sharps first.
    const FOURPART_KEYS = Object.freeze({
        major: Object.freeze(["C", "G", "F", "D", `B${FLAT}`, "A", `E${FLAT}`, "E", `A${FLAT}`, "B", `D${FLAT}`, `F${SHARP}`, `G${FLAT}`, `C${SHARP}`, `C${FLAT}`]),
        minor: Object.freeze(["A", "E", "D", "B", "G", `F${SHARP}`, "C", `C${SHARP}`, "F", `G${SHARP}`, `B${FLAT}`, `D${SHARP}`, `E${FLAT}`, `A${SHARP}`, `A${FLAT}`])
    });
    const RANGES = Object.freeze([[60, 79], [55, 74], [48, 67], [40, 60]]);   // soprano C4\u2013G5, alto G3\u2013D5, tenor C3\u2013G4, bass E2\u2013C4
    const FORMS = ["numerals", "figured", "soprano"];

    // The chords' rhythm: a half note each, the last a whole note when it
    // begins a bar. In 3/4 (2.17.0), a half and a quarter a bar, and in 2/4
    // a half; the last chord fills a bar from its downbeat, and a chord left
    // over fills the first.
    function chordRhythm(count, meter = METER) {
        if (meter.beats === 4) return Array.from({ length: count }, (_, index) => (index === count - 1 && (index * 4) % BAR === 0 ? "w" : "h"));
        const bar = meter.beats === 3 ? ["h", "q"] : ["h"];
        const codes = [WHOLE_BAR[meter.beats]];
        let left = count - 1;
        for (; left >= bar.length; left -= bar.length) codes.unshift(...bar);
        if (left > 0) codes.unshift(WHOLE_BAR[meter.beats]);
        return codes;
    }

    // Harmonic rhythm (2.16.0): how long each chord lasts. "half" is the
    // rhythm above, as before 2.16.0. "mixed" and "quarter" fill whole bars,
    // a bar's chords by one of the patterns below, and end with a chord
    // filling the last bar from its downbeat; no chord crosses a bar line.
    const HARMONIC_RHYTHMS = Object.freeze(["half", "mixed", "quarter"]);
    const CHORD_CODES = Object.freeze(["w", "h.", "h", "q"]);
    // A chord a whole bar, by the meter's beats (2.17.0).
    const WHOLE_BAR = Object.freeze({ 4: "w", 3: "h.", 2: "h" });
    // Each pattern's weight in "mixed" and "quarter", and in "mixed" in the
    // bar before the cadence, where the chords move faster; by the meter's
    // beats (2.17.0: 3/4 and 2/4).
    const BAR_PATTERNS = Object.freeze(Object.fromEntries(Object.entries({
        4: [
            [["w"], 2, 0.2, 1],
            [["h", "h"], 4, 0.5, 3],
            [["h.", "q"], 2, 0.2, 1],
            [["h", "q", "q"], 2, 1, 4],
            [["q", "q", "h"], 2, 1, 4],
            [["q", "q", "q", "q"], 0.5, 8, 1]
        ],
        3: [
            [["h."], 2, 0.2, 0.5],
            [["h", "q"], 4, 1, 3],
            [["q", "h"], 2, 1, 2],
            [["q", "q", "q"], 1, 8, 2]
        ],
        2: [
            [["h"], 3, 2, 1],
            [["q", "q"], 2, 8, 3]
        ]
    }).map(([beats, rows]) => [beats, Object.freeze(rows.map(([codes, mixed, quarter, closing]) => Object.freeze({ codes: Object.freeze(codes), mixed, quarter, closing })))])));
    // How strong a moment in the bar is: the downbeat, then in 4/4 the third
    // beat, the other beats, between them (2.17.0: in 3/4 and 2/4, the
    // downbeat, the other beats, between them).
    const BEAT_STRENGTHS = Object.freeze({ 4: Object.freeze([3, 0, 1, 0, 2, 0, 1, 0]), 3: Object.freeze([3, 0, 1, 0, 1, 0]), 2: Object.freeze([3, 0, 1, 0]) });
    const beatStrength = (onset, meter = METER) => {
        const strengths = BEAT_STRENGTHS[meter.beats];
        return strengths[modulo(onset, strengths.length)] ?? 0;
    };
    // Chords with one root, quality and target: I and I6, V and V7.
    const sameHarmony = (a, b) => Boolean(a && b) && a.pcs[0] === b.pcs[0] && a.pcs[1] === b.pcs[1] && a.pcs[2] === b.pcs[2];
    // Whether chord lengths fit: one a chord, each a quarter or longer, starting
    // on a beat and ending by the bar line.
    function rhythmFits(codes, count, meter = METER) {
        if (!Array.isArray(codes) || codes.length !== count || !codes.every(code => CHORD_CODES.includes(code))) return false;
        const bar = N.barLength(meter);
        let at = 0;
        for (const code of codes) {
            if (at % 2 !== 0 || (at % bar) + codeLength(code) > bar) return false;
            at += codeLength(code);
        }
        return true;
    }
    // A harmonic rhythm for these chords. Mixed and Quarter notes are drawn
    // bar by bar from the cadence back, so what's left over is the opening
    // bar's (a tonic held for a bar, say); a draw is kept when a cadential
    // six-four falls on a stronger beat than the V after it and no chord is
    // struck again on a stronger beat than the one it follows. Half notes
    // when no draw fits.
    const RHYTHM_DRAWS = 60;
    function harmonicRhythm(chords, kind = "half", random = Math.random, meter = METER) {
        const count = chords.length;
        if (kind === "half" || count < 2) return chordRhythm(count, meter);
        const patterns = BAR_PATTERNS[meter.beats];
        const sixFour = (chord, next) => /^[Ii]64$/.test(chord.numeral) && /^V7?$/.test(next.numeral);
        const ok = codes => {
            let at = 0;
            const onsets = codes.map(code => (at += codeLength(code)) - codeLength(code));
            return chords.every((chord, k) => {
                if (k === count - 1) return true;
                const here = beatStrength(onsets[k], meter), next = beatStrength(onsets[k + 1], meter);
                if (sixFour(chord, chords[k + 1]) && here <= next) return false;
                return !(sameHarmony(chord, chords[k + 1]) && next > here);
            });
        };
        for (let draw = 0; draw < RHYTHM_DRAWS; draw++) {
            const bars = [];
            let left = count - 1;
            while (left > 0) {
                const closing = kind === "mixed" && !bars.length;
                const options = patterns.filter(each => each.codes.length <= left);
                const chosen = pickWeighted(options, options.map(each => (closing ? each.closing : each[kind])), random);
                bars.unshift(chosen.codes);
                left -= chosen.codes.length;
            }
            const codes = [...bars.flat(), WHOLE_BAR[meter.beats]];
            if (ok(codes)) return codes;
        }
        return chordRhythm(count, meter);
    }
    // One of the options, each as likely as its weight.
    function pickWeighted(options, weights, random) {
        let pick = random() * weights.reduce((sum, weight) => sum + weight, 0);
        for (let at = 0; at < options.length; at++) {
            pick -= weights[at];
            if (pick < 0) return options[at];
        }
        return options.at(-1);
    }
    // A chord length as a note's duration and dot.
    const lengthOf = code => ({ d: code[0], dot: code.endsWith(".") });

    // ---- Phrases and periods (2.16.0). A phrase is four bars, its last chord
    // a whole note on the fourth bar's downbeat (2.17.0: in 2/4, eight bars;
    // the last chord a bar long, on the last bar's), and it ends in a cadence:
    // perfect authentic (V to I, both in root position, the tonic in the
    // soprano), imperfect authentic (V to I, the soprano on the third or
    // fifth), half (on V), deceptive (V to vi) or plagal (IV to I). A period
    // is two phrases: the first ends with a half or an imperfect authentic
    // cadence, the second with a perfect authentic one. A parallel period's
    // second phrase begins as the first did, with its first two bars' chords
    // and rhythm (in 2/4, four); a contrasting period's begins otherwise.
    const PHRASE_FORMS = Object.freeze(["phrase", "parallel", "contrasting"]);
    const CADENCES = Object.freeze(["PAC", "IAC", "HC", "DC", "PC"]);
    // A phrase's bars, by the meter's beats (2.17.0).
    const PHRASE_BARS = Object.freeze({ 4: 4, 3: 4, 2: 8 });
    const CADENCE_AT = /^(\d{1,2}):(PAC|IAC|HC|DC|PC)$/;
    // What each cadence asks of the chords, in a major or minor key.
    const CADENCE_ASKED = Object.freeze({
        PAC: minor => `A perfect authentic cadence: V to ${minor ? "i" : "I"}, both in root position.`,
        IAC: minor => `An imperfect authentic cadence: V or vii${DIM} to ${minor ? "i" : "I"}.`,
        HC: () => "A half cadence: the phrase ends on V.",
        DC: minor => `A deceptive cadence: V to ${minor ? "VI" : `vi or ${FLAT}VI`}.`,
        PC: minor => `A plagal cadence: ${minor ? "iv to i" : "IV or iv to I"}.`
    });

    // Kostka and Payne's chart of diatonic progressions, as a phrase walks
    // it: each chord's area (0 the tonic and the chords that prolong it, 1
    // the submediant and mediant, 2 the predominants, 3 the cadential
    // six-four and the dominant) and the chords that may follow it, as
    // "numeral weight". A phrase moves through the areas in order, and only
    // its last chord, the cadence's, steps back. The devices: the cadential
    // six-four (I64 before V, on a stronger beat), the passing six-four (V64
    // between I and I6, on a weaker beat than the chord before), the pedal
    // six-four (IV64 between two I's, on a weaker beat) and the
    // descending-fifths sequence (SEQ: I IV viio iii vi ii, in root position;
    // in minor with the subtonic VII).
    const chartOf = (rows, sequence) => Object.freeze({
        sequence: Object.freeze(sequence),
        chords: Object.freeze(Object.fromEntries(Object.entries(rows).map(([numeral, [area, next]]) => [numeral, Object.freeze({
            area, next: Object.freeze(next.split(", ").map(pair => {
                const [to, weight] = pair.split(" ");
                return Object.freeze([to, Number(weight)]);
            }))
        })])))
    });
    const PHRASE_CHART = Object.freeze({
        major: chartOf({
            I: [0, "I6 2, V6 1.5, V65 1, V43 1.5, V42 1, viio6 1, V64 1, IV64 1, vi 3, iii 0.5, IV 3, ii 1, ii6 3, ii65 1.5, V 1, V7 0.5, SEQ 1.5"],
            I6: [0, "I 1, V43 1, V64 1, viio6 0.5, IV 3, ii6 2, ii65 1.5, ii 1, V 1, V7 1"],
            V6: [0, "I 1"], V65: [0, "I 1"], V43: [0, "I 1, I6 1"], V42: [0, "I6 1"], viio6: [0, "I 1, I6 1"], V64: [0, "I 1, I6 1"], IV64: [0, "I 1"],
            vi: [1, "IV 2, ii 1, ii6 2, ii65 1"],
            iii: [1, "vi 2, IV 1"],
            IV: [2, "ii6 1, V 3, V7 2, I64 2, I 1"],
            ii: [2, "V 3, V7 2, I64 2"], ii6: [2, "V 3, V7 2, I64 2"], ii65: [2, "V 2, V7 2, I64 2"],
            I64: [3, "V 1, V7 1"],
            V: [3, "I 1, vi 1"], V7: [3, "I 1, vi 1"],
            // Borrowed from the minor (2.16.0), reached only in their
            // diatonic chords' places (BORROWED_FOR) or from one another.
            viio65: [0, "I 1, I6 1"],
            bVI: [1, "iv 2, iio6 2, iih65 1, V 1, I64 1"],
            iv: [2, "V 3, V7 2, I64 2, I 1"], iih7: [2, "V 3, V7 2, I64 2"], iio6: [2, "V 3, V7 2, I64 2"], iih65: [2, "V 2, V7 2, I64 2"],
            // The Neapolitan and the augmented sixths (2.16.0), and IV6 as
            // it leads into an augmented sixth (its bass falling A to A♭).
            // The Neapolitan reaches V through I6/4 (or vii°7/V, with
            // leading-tone chords): going straight to V, its ♭2 falling to the
            // leading tone, V's ♮2 makes a cross relation in another voice.
            bII6: [2, "I64 1"], It6: [2, "V 1, I64 1"], Fr6: [2, "V 1, I64 1"], Ger6: [2, "I64 1"], IV6: [2, "V 1"],
            // Chromatic mediants and the common-tone diminished seventh
            // prolong the tonic, and an altered dominant takes V's place
            // before I (2.16.0); reached as MEDIANT_BEFORE, COMMON_TONE_RUN
            // and ALTERED_FOR have them.
            III: [0, "I6 1, IV 1"], VI: [0, "I6 1, IV 1"], VI6: [0, "I 1"], biii: [0, "I6 1"], bvi: [0, "I6 1"], bvi6: [0, "I 1"], cto7: [0, "I 1"],
            "V+": [3, "I 1, vi 1"], "V+7": [3, "I 1, vi 1"]
        }, ["IV", "viio", "iii", "vi", "ii"]),
        minor: chartOf({
            i: [0, "i6 2, V6 1.5, V65 1, V43 1.5, V42 1, viio6 1, V64 1, iv64 1, VI 3, III 0.5, iv 3, iio6 3, iih65 1.5, iv6 0.7, V 1, V7 0.5, SEQ 1.5"],
            i6: [0, "i 1, V43 1, V64 1, viio6 0.5, iv 3, iio6 2, iih65 1.5, V 1, V7 1"],
            V6: [0, "i 1"], V65: [0, "i 1"], V43: [0, "i 1, i6 1"], V42: [0, "i6 1"], viio6: [0, "i 1, i6 1"], V64: [0, "i 1, i6 1"], iv64: [0, "i 1"],
            VI: [1, "iv 2, iio6 2, iih65 1, iv6 0.5"],
            III: [1, "VI 2, iv 1"],
            iv: [2, "iio6 1, V 3, V7 2, i64 2, i 1"],
            iio: [2, "V 3, V7 2, i64 2"], iio6: [2, "V 3, V7 2, i64 2"], iih65: [2, "V 2, V7 2, i64 2"],
            iv6: [2, "V 1"],
            i64: [3, "V 1, V7 1"],
            V: [3, "i 1, VI 1"], V7: [3, "i 1, VI 1"],
            bII6: [2, "i64 1"], It6: [2, "V 1, i64 1"], Fr6: [2, "V 1, i64 1"], Ger6: [2, "i64 1"]
        }, ["iv", "VII", "III", "VI", "iio"])
    });
    // The numerals each mode's chart names by role.
    const CHART_ROLES = Object.freeze({
        major: Object.freeze({ tonic: "I", tonic6: "I6", sub: "IV", sixth: "vi", pedal: "IV64", cadential: "I64", phrygian: null }),
        minor: Object.freeze({ tonic: "i", tonic6: "i6", sub: "iv", sixth: "VI", pedal: "iv64", cadential: "i64", phrygian: "iv6" })
    });

    // The bar rhythms of a phrase's bars but the last, after those given (a
    // parallel period's second phrase keeps the first's opening half); the
    // last is the cadence's chord, a bar long. In 2/4 (2.17.0), whose bars
    // are half as long, a phrase is eight bars; a bar's chords at a half
    // note each are one in 2/4, and a half and a quarter in 3/4. Before its
    // cadence a phrase has twelve chords at most, as three bars of 4/4 in
    // quarter notes do: more than the chart can fill past the tonic's half
    // (2/4's seven bars of quarters, fourteen), so bars are drawn again.
    const HALF_BARS = Object.freeze({ 4: Object.freeze(["h", "h"]), 3: Object.freeze(["h", "q"]), 2: Object.freeze(["h"]) });
    const PHRASE_CHORDS = 12, PHRASE_BAR_DRAWS = 20;
    function phraseBars(kind, random, given = [], meter = METER) {
        const size = PHRASE_BARS[meter.beats], patterns = BAR_PATTERNS[meter.beats];
        let bars = [];
        for (let draw = 0; draw < PHRASE_BAR_DRAWS; draw++) {
            bars = [...given];
            while (bars.length < size - 1) {
                const closing = kind === "mixed" && bars.length === size - 2;
                bars.push(kind === "half" ? HALF_BARS[meter.beats] : pickWeighted(patterns, patterns.map(each => (closing ? each.closing : each[kind])), random).codes);
            }
            if (bars.flat().length <= PHRASE_CHORDS) return bars;
        }
        // The last draw, its bars past the given each one chord.
        return [...given, ...bars.slice(given.length).map(() => [WHOLE_BAR[meter.beats]])];
    }

    // The kinds of chords beyond the key an exercise may drill (2.16.0), New
    // Exercise's Chords, chosen or drawn at random: each kind chosen comes
    // at least once. Following Kostka and Payne, a secondary leading-tone
    // chord (vii°7/V) is a kind of its own, apart from a secondary dominant
    // (V7/V). Mixture borrows a major key's chords from its minor; a Picardy
    // third ends a minor key on a major tonic; the Neapolitan sixth and the
    // augmented sixths come before the dominant; in a major key, chromatic
    // mediants and the common-tone diminished seventh prolong the tonic, and
    // an altered dominant leads to it.
    const CHORD_FAMILIES = Object.freeze([
        ["secondary", "Secondary dominants", "V and V7 of a chord of the key, just before it", ["major", "minor"]],
        ["leading", "Leading-tone chords", `vii${DIM}, vii${DIM}7 of a chord of the key, just before it`, ["major", "minor"]],
        ["mixture", "Mixture", `Chords borrowed from the minor: iv, ii${DIM}6, ii${HALF_DIM}6 5, ${FLAT}VI, vii${DIM}7`, ["major"]],
        ["picardy", "Picardy third", "The last chord major", ["minor"]],
        ["neapolitan", "Neapolitan sixth", `N6, ${FLAT}II in first inversion, before V or a cadential six-four`, ["major", "minor"]],
        ["augmented", "Augmented sixths", `It+6, Fr+6, Ger+6 over the lowered sixth, opening out to the fifth`, ["major", "minor"]],
        ["mediant", "Chromatic mediants", `III, VI, ${FLAT}iii, ${FLAT}vi: a third from the tonic, back to it or on to IV`, ["major"]],
        ["commonTone", "Common-tone diminished seventh", `ct${DIM}7 over the tonic, between two I's`, ["major"]],
        ["altered", "Altered dominants", "V+ and V+7 before I, the raised fifth rising to its third", ["major"]]
    ].map(([id, label, title, modes]) => Object.freeze({ id, label, title, modes: Object.freeze(modes) })));
    const familiesOf = mode => CHORD_FAMILIES.filter(family => family.modes.includes(mode)).map(family => family.id);
    // Drawn at random: one kind or two of those a mode has.
    const drawFamilies = (mode, random = Math.random) => drawSome(familiesOf(mode), random);
    // One or two of a pool, in its order.
    function drawSome(pool, random) {
        const count = Math.min(pool.length, random() < 0.5 ? 1 : 2);
        const drawn = [];
        while (drawn.length < count) {
            const each = pool[Math.floor(random() * pool.length)];
            if (!drawn.includes(each)) drawn.push(each);
        }
        return pool.filter(each => drawn.includes(each));
    }
    // The kind a chord of a phrase is, or null for one of the key's own.
    function familyOf(numeral, mode) {
        if (AUGMENTED.test(String(numeral ?? ""))) return "augmented";
        if (COMMON_TONE.test(String(numeral ?? ""))) return "commonTone";
        const match = NUMERAL.exec(String(numeral ?? ""));
        if (!match) return null;
        const [, shift, root, quality, figure = "", , target] = match;
        if (target) return root === "V" ? "secondary" : "leading";
        if (shift === "b" && root === "II" && !quality && ["", "6"].includes(figure)) return "neapolitan";
        if (mode === "minor") return root === "I" && !figure.includes("7") && ["", "6", "64"].includes(figure) ? "picardy" : null;
        if (root === "V" && quality === "+") return "altered";
        if ((!shift && !quality && ["III", "VI"].includes(root)) || (shift === "b" && !quality && ["iii", "vi"].includes(root))) return "mediant";
        const seventh = ["7", "65", "43", "42"].includes(figure);
        if (shift === "b" || ["i", "iv", "v"].includes(root) || (root === "ii" && quality) || (root === "vii" && quality === "o" && seventh)) return "mixture";
        return null;
    }
    // The kinds of a phrase's chords beyond the key, borrowed chords in a row once.
    const chromaticRun = (numerals, mode) => numerals.map(numeral => familyOf(numeral, mode))
        .filter((kind, at, kinds) => kind && !(kind === "mixture" && kinds[at - 1] === "mixture"));
    // Secondaries: before a chord of the key they may tonicize (ii, IV, V,
    // vi; in minor iv, V, VI), V7, V65 or V of it, or V42 or V43 of it in
    // first inversion; vii°7 of it, or vii°43 before its first inversion;
    // and vii°7 or V7 of V before a cadential six-four. V of IV, which is I,
    // isn't one.
    const SECONDARY_BEFORE = Object.freeze({ major: Object.freeze(["ii", "IV", "V", "vi"]), minor: Object.freeze(["iv", "V", "VI"]) });
    function secondariesBefore(numeral, mode) {
        const roles = CHART_ROLES[mode];
        if (numeral === roles.cadential) return ["viio7/V", "V7/V"];
        const match = NUMERAL.exec(numeral);
        if (!match || match[1] || match[3] || numeral === roles.phrygian || !SECONDARY_BEFORE[mode].includes(match[2])) return [];
        const forms = { "": ["V7", "V65", "viio7", "V"], 7: ["V7", "V65", "viio7", "V"], 6: ["V42", "V43", "viio43"], 65: ["V42", "V43", "viio43"] }[match[4] ?? ""] ?? [];
        return forms.map(form => `${form}/${match[2]}`).filter(each => each !== "V/IV");
    }
    // Borrowed chords in the places of their diatonic ones, in a major key;
    // IV may also go on to iv.
    const BORROWED_FOR = Object.freeze({ IV: ["iv"], ii: ["iih7"], ii6: ["iio6"], ii65: ["iih65"], vi: ["bVI"], viio6: ["viio65"] });
    // The Neapolitan sixth in a predominant's place (2.16.0), going on to a
    // cadential six-four or vii°7/V; an augmented
    // sixth just before V (It+6, Fr+6) or a cadential six-four (any, the
    // German only there, as it would make fifths with V), led into by IV6 or
    // iv6 at times, their bass falling a half step to ♭6.
    const NEAPOLITAN_FOR = Object.freeze({ major: Object.freeze({ IV: ["bII6"], ii: ["bII6"], ii6: ["bII6"], ii65: ["bII6"] }), minor: Object.freeze({ iv: ["bII6"], iio6: ["bII6"], iih65: ["bII6"] }) });
    const AUGMENTED_LEAD = Object.freeze({ major: "IV6", minor: "iv6" });
    // In a major key (2.16.0): a chromatic mediant after a chord of the
    // tonic, just before I, I6 or IV; ct°7 between two I's; V+ or V+7 for V or V7 before I.
    const MEDIANT_BEFORE = Object.freeze(["I6", "IV"]);
    // The warnings for chromatic notes that don't go where they lead (2.16.0).
    const CHROMATIC_ASTRAY = Object.freeze(["crossRelation", "borrowedSixth", "neapolitan", "commonTone", "raisedFifth"]);
    // The ones drawn: VI6 and ♭vi6 too, whose bass moves a chromatic half
    // step from I's (in root position the bass would make a cross relation).
    const MEDIANT_RUNS = Object.freeze(["III", "VI", "VI6", "biii", "bvi6"]);
    const ALTERED_FOR = Object.freeze({ V: ["V+"], V7: ["V+7"] });

    // A phrase's chords, one a beat strength in `slots`, from the opening
    // given to the cadence asked for, or null: a walk through the chart,
    // each step drawn by weight (the later in the phrase, the less likely
    // to stay behind), backing up where it can't go on. Chords beyond the key
    // of the kinds `allowed`, those `required` at least once each, and at
    // most one in four chords (or one a kind required), borrowed chords in a
    // row counted as one; a secondary just before the chord it tonicizes, a
    // borrowed chord in its diatonic one's place.
    const PHRASE_STEPS = 4000;
    // `last` (2.16.0), numerals, ends the walk on one of them in place of a
    // cadence: a modulating phrase's pivot; with `leave`, a test of a
    // numeral, a chord before the last passes it, by the index `leaveBy`;
    // `steps` caps the walk.
    function phraseChords({ key, mode, slots, cadence, opening, random, allowed = [], required = [], last = null, leave = null, leaveBy = Infinity, steps: stepCap = PHRASE_STEPS }) {
        const chart = PHRASE_CHART[mode], roles = CHART_ROLES[mode];
        const mixture = mode === "major" && allowed.includes("mixture");
        // The lowered sixth as spelled (A♭, not V/vi's G♯), in a major key.
        const sixth = keyRoles(key).lowSixth;
        const lowSixthPc = sixth ? modulo(N.NATURAL[sixth.letter] + sixth.alter, 12) : null;
        const hasLowSixth = chord => Boolean(sixth) && chord.tones.some(tone => tone.letter === sixth.letter && tone.alter === sixth.alter);
        const subdominants = mixture ? [roles.sub, "iv"] : [roles.sub];
        const n = slots.length;
        const known = new Map();
        const chordOf = numeral => {
            if (!known.has(numeral)) known.set(numeral, chordFromNumeral(numeral, key));
            return known.get(numeral);
        };
        const secondary = numeral => numeral.includes("/");
        // A secondary is in its target's area.
        const areaOf = numeral => chart.chords[numeral]?.area ?? (secondary(numeral) ? chart.chords[numeral.split("/")[1]]?.area ?? 0 : 0);
        // After a secondary (one a parallel period's opening ends on), a chord with its target's root.
        const towardTarget = numeral => {
            const target = numeral.split("/")[1];
            return Object.keys(chart.chords).filter(each => {
                const match = NUMERAL.exec(each);
                return (match?.[2] === target && !match[3]) || (target === "V" && each === roles.cadential);
            }).map(each => [each, 1]);
        };
        const reachable = numeral => (secondary(numeral) ? towardTarget(numeral) : chart.chords[numeral]?.next ?? [])
            .flatMap(([to]) => [to, ...(mixture ? BORROWED_FOR[to] ?? [] : []), ...(allowed.includes("neapolitan") ? NEAPOLITAN_FOR[mode][to] ?? [] : [])]);
        const dominant = numeral => ["V", "V7", "V+", "V+7"].includes(numeral);
        const tonicForm = numeral => numeral === roles.tonic || numeral === roles.tonic6;
        // The cadence's last two chords.
        const closes = (before, last) => ({
            PAC: dominant(before) && last === roles.tonic,
            IAC: dominant(before) && last === roles.tonic,
            HC: last === "V",
            DC: dominant(before) && (last === roles.sixth || (mixture && last === "bVI")),
            PC: subdominants.includes(before) && last === roles.tonic
        })[cadence];
        const path = [...opening];
        // Whether a chord may stand at p, after the chords in the path.
        const fits = (p, numeral, inSequence, next = null) => {
            const before = path[p - 1], earlier = path[p - 2];
            // iv6 (or IV6) may lead into an augmented sixth (2.16.0).
            const leading = AUGMENTED.test(next ?? "");
            if (p === n - 1) {
                if (last ? !last.includes(numeral) : !closes(before, numeral)) return false;
            } else {
                // The chord before a `last` goes on to it, or to a borrowed chord or the Neapolitan in its place.
                if (last && p === n - 2 && !reachable(numeral).some(to => last.includes(to))) return false;
                if (dominant(before) || (before === roles.phrygian && !AUGMENTED.test(numeral))) return false;
                if (subdominants.includes(before) && numeral === roles.tonic) return false;
                if (dominant(numeral) && p !== n - 2) return false;
                if (numeral === roles.phrygian && !(cadence === "HC" && p === n - 2) && !leading) return false;
                if (!inSequence && areaOf(numeral) < areaOf(before)) return false;
                // The tonic's area is the phrase's first half at most (before a
                // plagal cadence, whose IV only vi or iii may come before, three
                // quarters), and each chord that prolongs the tonic comes once.
                if (!inSequence && areaOf(numeral) === 0 && (cadence === "PC" ? 4 * p >= 3 * n : 2 * p >= n)) return false;
                if (areaOf(numeral) === 0 && !tonicForm(numeral) && path.slice(0, p).includes(numeral)) return false;
            }
            // No chord struck again on a stronger beat than the one before it.
            const a = chordOf(before), b = chordOf(numeral);
            if (!a || !b || (sameHarmony(a, b) && slots[p] > slots[p - 1])) return false;
            // No cross relation the bass makes certain (2.16.0): C in iv6's
            // tenor, then C♯ in the bass of vii°7/V.
            if (boundCross(a, b)) return false;
            // A lowered sixth has somewhere to go: kept, or a half step down
            // (2.16.0: iv to V7/V has neither, and a cross relation or ♭6
            // rising to ♮6 is all that's left).
            if (hasLowSixth(a) && !b.pcs.includes(lowSixthPc) && !b.pcs.includes(modulo(lowSixthPc - 1, 12))) return false;
            // A seventh has somewhere to go: kept, or a step down (2.16.0: ii65
            // to V/V has neither).
            if (a.seventh && !b.pcs.some(pc => [0, 1, 2].includes(modulo(a.pcs[3] - pc, 12)))) return false;
            if (numeral === "V64" && !(tonicForm(before) && slots[p] < slots[p - 1])) return false;
            if (before === "V64" && (!tonicForm(numeral) || numeral === earlier)) return false;
            if (numeral === roles.pedal && !(before === roles.tonic && slots[p] < slots[p - 1])) return false;
            if (before === roles.cadential && !(slots[p - 1] > slots[p])) return false;
            return true;
        };
        let steps = 0;
        const kindOf = numeral => familyOf(numeral, mode);
        // A parallel period's second phrase counts the kinds its opening
        // brings from the first with those it's asked for (2.16.0).
        const most = Math.max(1, Math.floor(n / 4), new Set([...required, ...chromaticRun(opening, mode)]).size);
        const left = (from, to) => path.slice(from, to).some(leave);
        const walk = p => {
            if (p === n) return required.every(family => path.some(numeral => kindOf(numeral) === family)) && (!leave || left(opening.length, n - 1));
            if (leave && p > leaveBy && !left(opening.length, p)) return false;
            if (++steps > stepCap) return false;
            // A chord the chart doesn't go on from (one inside the sequence) ends the walk.
            const from = chart.chords[path[p - 1]] ?? (secondary(path[p - 1]) ? { next: towardTarget(path[p - 1]) } : null);
            if (!from) return false;
            const behind = Math.floor((4 * p) / n);
            const placed = chromaticRun(path.slice(0, p), mode);
            // A kind still wanted is likelier than one already in.
            const weightOf = family => (required.includes(family) && !placed.includes(family) ? 1.5 : 0.35);
            const options = from.next.flatMap(([to, weight]) => {
                // Past the most, no chord beyond the key but a borrowed one after another (♭VI to iv).
                if (kindOf(to) && placed.length >= most && !(kindOf(to) === "mixture" && kindOf(path[p - 1]) === "mixture")) return [];
                const plain = { run: to === "SEQ" ? chart.sequence : [to], weight, to };
                // None after a cadential six-four, nor after a secondary.
                if (placed.length >= most || path[p - 1] === roles.cadential || secondary(path[p - 1])) return [plain];
                const secondaries = secondariesBefore(to, mode).filter(each => allowed.includes(kindOf(each)))
                    .map(each => ({ run: [each, to], weight: weight * weightOf(kindOf(each)), to }));
                const borrowed = !mixture ? [] : [
                    // ♭VI, rarer in vi's place than ii°6 in ii6's, a little likelier.
                    ...(BORROWED_FOR[to] ?? []).map(each => ({ run: [each], weight: weight * weightOf("mixture") * (each === "bVI" ? 2 : 1), to: each })),
                    ...(to === "IV" ? [{ run: ["IV", "iv"], weight: weight * weightOf("mixture") * 0.5, to: "iv" }] : [])
                ];
                const neapolitans = !allowed.includes("neapolitan") ? [] : (NEAPOLITAN_FOR[mode][to] ?? []).map(each => ({ run: [each], weight: weight * weightOf("neapolitan"), to: each }));
                const augmented = !allowed.includes("augmented") || !["V", roles.cadential].includes(to) ? [] : (to === "V" ? ["It6", "Fr6"] : ["It6", "Fr6", "Ger6"]).flatMap(each => [
                    { run: [each, to], weight: weight * weightOf("augmented"), to },
                    { run: [AUGMENTED_LEAD[mode], each, to], weight: weight * weightOf("augmented") * 0.7, to }
                ]);
                const major = mode === "major";
                const mediants = !major || !allowed.includes("mediant") || !MEDIANT_BEFORE.includes(to) || !tonicForm(path[p - 1]) ? [] : MEDIANT_RUNS.map(each => ({ run: [each, to], weight: weight * weightOf("mediant"), to }));
                const altered = !major || !allowed.includes("altered") ? [] : (ALTERED_FOR[to] ?? []).map(each => ({ run: [each], weight: weight * weightOf("altered"), to: each }));
                return [plain, ...secondaries, ...borrowed, ...neapolitans, ...augmented, ...mediants, ...altered];
            });
            // A chromatic mediant back to I, after a chord of the tonic.
            if (mode === "major" && allowed.includes("mediant") && tonicForm(path[p - 1]) && placed.length < most) {
                for (const each of MEDIANT_RUNS) options.push({ run: [each, roles.tonic], weight: weightOf("mediant"), to: roles.tonic });
            }
            // ct°7 between two I's, after I.
            if (mode === "major" && allowed.includes("commonTone") && path[p - 1] === roles.tonic && placed.length < most) {
                options.push({ run: ["cto7", roles.tonic], weight: 2 * weightOf("commonTone"), to: roles.tonic });
            }
            const order = options.map(option => ({ option, rank: random() ** (1 / (option.weight * (option.to !== "SEQ" && areaOf(option.to) + 1 < behind ? 0.3 : 1))) }))
                .sort((x, y) => y.rank - x.rank);
            for (const { option } of order) {
                // The sequence leaves room for the cadence after it.
                const run = option.run;
                if (option.to === "SEQ" && p + run.length > n - 1) continue;
                let placed = 0;
                while (placed < run.length && fits(p + placed, run[placed], option.to === "SEQ", run[placed + 1] ?? null)) path[p + placed] = run[placed++];
                if (placed === run.length && walk(p + run.length)) return true;
                path.length = p;
            }
            return false;
        };
        return walk(opening.length) ? Object.freeze(path.slice(0, n)) : null;
    }

    // A phrase or a period's chords, rhythm and cadences, or null: up to a
    // few draws of rhythm and chords. A period's first cadence is a half
    // cadence two times in three, else an imperfect authentic one. The kinds
    // of chords beyond the key in `families` (2.16.0): in a period, one kind
    // comes in each phrase, two or more are shared between them; a Picardy
    // third is the last chord's, when it's a tonic.
    const PHRASE_DRAWS = 24;
    // With `to` (2.16.0), a key, the plan modulates there: one phrase as it
    // goes, a period in its second phrase, which ends there with a perfect
    // authentic cadence; the kinds of chords asked for come in the new key
    // (or a period's first phrase), and the plan has `change`, { at, key, how }.
    // `how` is the kind of modulation (MODULATIONS): through a pivot, a
    // borrowed pivot or a common tone, or at the second phrase. A period
    // that changes key at its second phrase begins it in the new key, after
    // the first closes on its tonic for a common tone.
    // `pedal` (2.16.0): a bass pedal asked for, the first phrase opens on a
    // tonic around a dominant chord whose bass the tonic can be held under.
    // `meter` (2.17.0): the bars' and beats' (PHRASE_BARS); a parallel
    // period keeps its opening half, a quarter when it modulates through a
    // pivot, and the pivot leads by three eighths of a phrase, in whole
    // beats (in 4/4 and 2/4, six; in 3/4, four, a bar and a beat).
    const PEDAL_OPENINGS = Object.freeze(["V65", "V43", "viio6"]);
    function phrasePlan({ key, mode, form, cadence, harmonic, random, families = [], to = null, how = "close", pedal = false, meter = METER }) {
        const roles = CHART_ROLES[mode];
        const strengths = codes => {
            let at = 0;
            return codes.map(code => beatStrength((at += codeLength(code)) - codeLength(code), meter));
        };
        const size = PHRASE_BARS[meter.beats], ending = WHOLE_BAR[meter.beats];
        const lead = 2 * Math.floor((3 * size * N.barLength(meter)) / 16);
        const allowed = families.filter(family => family !== "picardy" && familiesOf(mode).includes(family));
        const allowedTo = to ? allowed.filter(family => familiesOf(to.mode).includes(family)) : allowed;
        const last = to ?? key;
        const picardy = last.mode === "minor" && families.includes("picardy");
        const closing = numerals => (picardy && numerals.at(-1) === CHART_ROLES[last.mode].tonic ? Object.freeze([...numerals.slice(0, -1), "I"]) : numerals);
        for (let draw = 0; draw < PHRASE_DRAWS; draw++) {
            // Shared between a period's phrases, the Neapolitan goes in the
            // first: the second, after a parallel period's opening, may have
            // no room for its six-four; nor, past the phrase's first half, for
            // the chords that prolong the tonic, so in a parallel period they
            // go in the first too.
            const firstOnly = family => family === "neapolitan" || (form === "parallel" && (family === "mediant" || family === "commonTone"));
            const shuffled = allowed.map(family => ({ family, rank: firstOnly(family) ? -1 : random() })).sort((a, b) => a.rank - b.rank).map(each => each.family);
            const half = Math.max(Math.ceil(shuffled.length / 2), shuffled.filter(firstOnly).length);
            // Kinds that can't all come in a phrase (a Neapolitan and an
            // augmented sixth both before V; either before a plagal cadence,
            // which has no V) are asked for fewer: all of them, then one at a
            // time, then one with the second phrase free of them, then none.
            const tier = draw < PHRASE_DRAWS / 3 ? 0 : draw < (2 * PHRASE_DRAWS) / 3 ? 1 : draw < PHRASE_DRAWS - 2 ? 2 : 3;
            const fewer = list => (tier === 0 || !list.length ? list : tier === 3 ? [] : [list[draw % list.length]]);
            // The Neapolitan and an augmented sixth are never asked for in one
            // phrase: both want the place before V, and N6 can't go on to one.
            const apart = list => (list.includes("neapolitan") && list.includes("augmented") ? list.filter(family => family !== (draw % 2 ? "neapolitan" : "augmented")) : list);
            const [needs1, needs2] = (form === "phrase" || shuffled.length < 2 ? [shuffled, shuffled] : [shuffled.slice(0, half), shuffled.slice(half)]).map(apart).map(fewer);
            // A Neapolitan's phrase can't end on V: it reaches V through a
            // cadential six-four, which a half cadence's V, on the downbeat,
            // would follow on a weaker beat; nor an altered dominant's, which
            // goes on to I.
            const atPhrase = Boolean(to) && (how === "phrase" || how === "common") && form !== "phrase";
            const first = form === "phrase" ? cadence : (atPhrase && how === "common") || needs1.some(kind => ["neapolitan", "altered"].includes(kind)) || random() >= 2 / 3 ? "IAC" : "HC";
            const bars = phraseBars(harmonic, random, [], meter);
            const rhythm = [...bars.flat(), ending];
            const way = !to ? null : how === "phrase" ? "direct" : ["common", "enharmonic"].includes(how) ? how : "pivot";
            if (form === "phrase" && to) {
                const options = { key, to, slots: strengths(rhythm), lengths: rhythm.map(codeLength), cadence: first, opening: [roles.tonic], random, allowed: allowedTo, allowedFrom: allowed, required: needs1, lead };
                const made = how === "common" ? commonTonePhrase(options) : how === "enharmonic" ? enharmonicPhrase(options) : how === "phrase" ? null : modulatingPhrase({ ...options, altered: how === "altered" });
                if (!made) continue;
                const ends = [Object.freeze({ at: made.numerals.length - 1, cadence: first })];
                return { numerals: closing(made.numerals), rhythm, shape: Object.freeze({ form, ends: Object.freeze(ends) }), change: Object.freeze({ at: made.at, key: to, how: way }) };
            }
            const opening1 = pedal ? [roles.tonic, PEDAL_OPENINGS[Math.floor(random() * PEDAL_OPENINGS.length)], roles.tonic] : [roles.tonic];
            const chords = phraseChords({ key, mode, slots: strengths(rhythm), cadence: first, opening: opening1, random, allowed, required: needs1 });
            if (!chords) continue;
            const ends = [Object.freeze({ at: chords.length - 1, cadence: first })];
            if (form === "phrase") return { numerals: closing(chords), rhythm, shape: Object.freeze({ form, ends: Object.freeze(ends) }), change: null };
            // A period that modulates through a pivot keeps its opening bar
            // alone, leaving the second phrase room to prepare the new key;
            // one in the new key from its start opens there as the first did.
            const kept = form === "parallel" ? bars.slice(0, ((to && !atPhrase ? 1 : 2) * size) / 4) : [];
            const second = phraseBars(harmonic, random, kept, meter);
            const rhythm2 = [...second.flat(), ending];
            const opening = form === "parallel" ? chords.slice(0, kept.flat().length) : [roles.tonic];
            const newTonic = to ? CHART_ROLES[to.mode].tonic : null;
            // The second phrase takes its own kinds and those the first missed;
            // in later draws, else those it missed, and then what it can.
            const missed = allowed.filter(family => !chords.some(numeral => familyOf(numeral, mode) === family));
            const asks = [[...new Set([...needs2, ...missed])], missed, []].slice(0, Math.min(tier, 2) + 1).filter((list, at, all) => all.findIndex(each => each.join() === list.join()) === at);
            let chords2 = null, pivotAt = -1;
            for (const required of asks) {
                if (atPhrase) {
                    chords2 = phraseChords({ key: to, mode: to.mode, slots: strengths(rhythm2), cadence: "PAC", opening: form === "parallel" && to.mode === mode ? opening : [newTonic], random, allowed: allowedTo, required });
                    pivotAt = chords.length;
                } else if (to) {
                    const options = { key, to, slots: strengths(rhythm2), lengths: rhythm2.map(codeLength), cadence: "PAC", opening, random, allowed: allowedTo, allowedFrom: allowed, required, lead };
                    const made = how === "enharmonic" ? enharmonicPhrase(options) : modulatingPhrase({ ...options, altered: how === "altered" });
                    chords2 = made?.numerals ?? null;
                    pivotAt = made ? chords.length + made.at : -1;
                } else {
                    chords2 = phraseChords({ key, mode, slots: strengths(rhythm2), cadence: "PAC", opening, random, allowed, required });
                }
                if (chords2) break;
            }
            if (!chords2) continue;
            // A contrasting period's second phrase opens otherwise than the first.
            const openingOf = (list, codes, barsOf) => list.slice(0, barsOf.slice(0, size / 2).flat().length).join(" ") + "|" + codes.slice(0, barsOf.slice(0, size / 2).flat().length).join(" ");
            if (form === "contrasting" && openingOf(chords, rhythm, bars) === openingOf(chords2, rhythm2, second)) continue;
            ends.push(Object.freeze({ at: chords.length + chords2.length - 1, cadence: "PAC" }));
            return { numerals: closing([...chords, ...chords2]), rhythm: [...rhythm, ...rhythm2], shape: Object.freeze({ form, ends: Object.freeze(ends) }), change: to ? Object.freeze({ at: pivotAt, key: to, how: way }) : null };
        }
        return null;
    }

    // Whether a shape fits an exercise's chords: one phrase or two, each
    // ending after the one before, the last on the last chord.
    function phrasesFit(shape, count) {
        if (shape === null) return true;
        if (!shape || !PHRASE_FORMS.includes(shape.form) || !Array.isArray(shape.ends)) return false;
        if (shape.ends.length !== (shape.form === "phrase" ? 1 : 2)) return false;
        return shape.ends.every((end, at) => Number.isInteger(end.at) && CADENCES.includes(end.cadence) && end.at > (at ? shape.ends[at - 1].at : 0))
            && shape.ends.at(-1).at === count - 1;
    }

    // ---- Modulation (2.16.0). A four-part exercise may move to another key
    // at a pivot chord, one both keys hold: its numerals from the pivot on
    // are the new key's, and each chord is read in its own key. The key
    // signature stays, and the new key's notes take accidentals.
    // A modulation is { at, key, how }: the index of the chord where the new
    // key begins, the new key, and how it's reached (MODULATION_WAYS):
    // through a pivot, there (a chord both keys hold), or directly, the
    // new key's first chord there, at a phrase's start or by a common tone;
    // or through an enharmonic pivot, a chord of the old key respelled as
    // one of the new.

    // The kinds of modulation New Exercise offers (2.16.0), as Kostka and
    // Payne teach them: through a diatonic pivot to a closely related key;
    // through a borrowed pivot (one chord beyond one key, of the other's
    // own) to a key farther off; at a period's second phrase, which begins
    // in the new key; by a common tone, the tonic of one key to a
    // chromatic mediant's; and enharmonically, a German sixth heard as V7,
    // V7 as a German sixth, or a diminished seventh respelled.
    const MODULATION_KINDS = Object.freeze([
        ["close", "Closely related", "To a closely related key through a pivot chord", false],
        ["altered", "Borrowed pivot", "To a key farther off through a borrowed chord or the Neapolitan as its pivot", false],
        ["phrase", "Phrase", "A period's second phrase begins in the new key", true],
        ["common", "Common tone", "From the tonic to a chromatic mediant's, a note of both held", false],
        ["enharmonic", "Enharmonic", "To a key farther off through a chord respelled: a German sixth as V7, V7 as a German sixth, or a diminished seventh as another", false]
    ].map(([id, label, title, period]) => Object.freeze({ id, label, title, period })));
    const MODULATIONS = Object.freeze(MODULATION_KINDS.map(kind => kind.id));
    const MODULATION_WAYS = Object.freeze(["pivot", "direct", "common", "enharmonic"]);
    // The key chord k is read in.
    const keyFor = (home, change, k) => (change && k >= change.at ? change.key : home);
    const keyAt = (exercise, k) => keyFor(exercise.score.key, exercise.modulation, k);
    // An exercise's chords, each in its key.
    const chordsOf = exercise => exercise.numerals.map((text, k) => chordFromNumeral(text, keyAt(exercise, k)));
    const sameKey = (a, b) => a.fifths === b.fifths && a.mode === b.mode;

    // Whether a modulation fits an exercise of `count` chords in `home`: the
    // pivot after the first chord, and a chord after it; another key.
    function modulationFits(change, count, home) {
        if (change === null) return true;
        const key = change?.key;
        return Boolean(key) && Number.isInteger(change.at) && change.at >= 1 && change.at <= count - 2 && Number.isInteger(key.fifths) && Math.abs(key.fifths) <= 7
            && ["major", "minor"].includes(key.mode) && !sameKey(key, home) && MODULATION_WAYS.includes(change.how);
    }

    // The keys closely related to a key, their signatures a sharp or flat
    // apart at most, each with a weight: from a major key V, vi, IV, ii and
    // iii; from a minor one III, v, iv, VI and VII. The dominant and the
    // relative keys are the likeliest, as Kostka and Payne find them commonest.
    const RELATED_KEYS = Object.freeze({
        major: Object.freeze([[1, "major", 4], [0, "minor", 3], [-1, "major", 1.5], [-1, "minor", 1.5], [1, "minor", 1]]),
        minor: Object.freeze([[0, "major", 4], [1, "minor", 3], [-1, "minor", 1.5], [-1, "major", 1.5], [1, "major", 1]])
    });
    const keysFrom = (key, list) => list.map(([shift, mode, weight]) => Object.freeze({ key: Object.freeze({ fifths: key.fifths + shift, mode }), weight }))
        .filter(each => Math.abs(each.key.fifths) <= 7);
    const relatedKeys = key => keysFrom(key, RELATED_KEYS[key.mode]);
    // The keys each other kind reaches (2.16.0). Through a borrowed pivot,
    // from a major key those of its minor's chords: flat III, flat VI, the
    // minor itself, iv, and flat II through the Neapolitan; from a minor
    // key its major, and through the Neapolitan VI and flat II. At the
    // second phrase, a closely related key or the parallel one. By a common
    // tone, a chromatic mediant: a key of the same mode a third away, its
    // tonic sharing one note with the old one's.
    const FARTHER_KEYS = Object.freeze({
        altered: Object.freeze({ major: [[-3, "major", 2], [-4, "major", 2], [-3, "minor", 3], [-4, "minor", 1], [-5, "major", 1]], minor: [[3, "major", 3], [-1, "major", 1], [-2, "major", 1]] }),
        phrase: Object.freeze({ major: [...RELATED_KEYS.major, [-3, "minor", 2]], minor: [...RELATED_KEYS.minor, [3, "major", 2]] }),
        common: Object.freeze({ major: [[-3, "major", 1], [-4, "major", 1], [3, "major", 1], [4, "major", 1]], minor: [[-3, "minor", 1], [-4, "minor", 1], [3, "minor", 1], [4, "minor", 1]] })
    });
    // Enharmonically (2.16.0), a key whose tonic is a half step above the
    // old one's (a German sixth as its V7) or below (V7 as its German
    // sixth), a minor third either way or a tritone off (a diminished
    // seventh as its vii°7), in either mode; as its tonic's half steps above
    // the old one's, each with a weight. Not the key itself, a closely
    // related one, nor the parallel one (a minor key's relative major is
    // a minor third up).
    const ENHARMONIC_STEPS = Object.freeze([[1, "major", 2], [1, "minor", 1], [11, "major", 1.5], [11, "minor", 1.5], [3, "major", 1], [3, "minor", 1], [9, "major", 1], [9, "minor", 1], [6, "major", 0.5], [6, "minor", 0.5]]);
    const keyPc = key => modulo(7 * key.fifths + (key.mode === "minor" ? 9 : 0), 12);
    // The key of a mode whose tonic is `pc`, with the fewest sharps or
    // flats, on the side of `fifths` when two have as few (F♯ or G♭; from
    // C, G♭ and E♭ minor).
    function keyOfPc(pc, mode, fifths) {
        const found = [];
        for (let each = -7; each <= 7; each++) if (keyPc({ fifths: each, mode }) === pc) found.push(each);
        found.sort((a, b) => Math.abs(a) - Math.abs(b) || (fifths <= 0 ? a - b : b - a));
        return found.length ? Object.freeze({ fifths: found[0], mode }) : null;
    }
    function enharmonicKeys(key) {
        const near = [key, { fifths: key.fifths + (key.mode === "major" ? -3 : 3), mode: key.mode === "major" ? "minor" : "major" }, ...relatedKeys(key).map(each => each.key)];
        return ENHARMONIC_STEPS.map(([step, mode, weight]) => ({ key: keyOfPc(modulo(keyPc(key) + step, 12), mode, key.fifths), weight }))
            .filter(each => each.key && !near.some(other => sameKey(other, each.key)) && enharmonicPivots(key, each.key).length).map(each => Object.freeze(each));
    }
    // The keys a kind of modulation reaches from a key, each with a weight,
    // in a phrase form: at the second phrase only in a period, a parallel
    // one's to a key of its mode, so the second phrase opens as the first.
    function modulationTargets(kind, key, form = "phrase") {
        if (kind === "close") return relatedKeys(key);
        if (kind === "enharmonic") return enharmonicKeys(key);
        if (!FARTHER_KEYS[kind] || (kind === "phrase" && form === "phrase")) return [];
        return keysFrom(key, FARTHER_KEYS[kind][key.mode]).filter(each => (kind !== "altered" || pivotsOf(key, each.key, true).length) && (kind !== "phrase" || form !== "parallel" || each.key.mode === key.mode));
    }

    // A key's own chords, as a modulation reads them: its degrees' triads and
    // sevenths, a minor key's with the raised leading tone, and without its
    // subtonic VII, which most often leads to III, the relative major. Kept
    // as their notes' spellings, so in any inversion.
    const spellingOf = chord => chord.tones.map(tone => `${tone.letter}${tone.alter}`).sort().join(" ");
    const ownKept = new Map();
    function ownChords(key) {
        const id = `${key.fifths} ${key.mode}`;
        if (!ownKept.has(id)) {
            const numerals = key.mode === "minor" ? ["i", "iio", "III", "iv", "V", "VI", "viio", "i7", "iih7", "III7", "iv7", "V7", "VI7", "viio7"]
                : ["I", "ii", "iii", "IV", "V", "vi", "viio", "I7", "ii7", "iii7", "IV7", "V7", "vi7", "viih7"];
            ownKept.set(id, new Set(numerals.map(text => chordFromNumeral(text, key)).filter(Boolean).map(spellingOf)));
        }
        return ownKept.get(id);
    }
    const inKey = (chord, key) => Boolean(chord) && ownChords(key).has(spellingOf(chord));

    // A chord's numeral in another key, the one a pivot has in the key it
    // leaves, or null when it isn't one of that key's own chords; `beyond`,
    // one of its chords beyond the key too (a borrowed pivot's iv).
    function numeralIn(chord, key, beyond = false) {
        if (!chord || (!beyond && !inKey(chord, key))) return null;
        const pitches = chord.tones.map((tone, at) => N.pitch(tone.letter + 7 * (at === chord.inversion ? 3 : 5), tone.alter));
        const found = analyze(pitches, key);
        return found && (!beyond || spellingOf(found.chord) === spellingOf(chord)) ? found.numeral : null;
    }

    // The pivots from one key to another: a chord of the old key's a phrase
    // may move through, in root position or first inversion, that the new
    // key holds as the same chord, with its numeral there and a weight: as a
    // predominant in the new key likeliest, then as its submediant or
    // mediant, least as its tonic.
    const PIVOTS = Object.freeze({ major: Object.freeze(["I", "I6", "ii", "ii6", "iii", "IV", "vi", "viio6"]), minor: Object.freeze(["i", "i6", "iio6", "III", "iv", "VI"]) });
    // A borrowed pivot's (2.16.0, `altered`): a chord one key borrows, or
    // its Neapolitan, that the other holds; in the key left (iv, flat VI,
    // ii dim 6 or N6 in a major key, N6 in a minor one) or the new (a major
    // key's iv, flat VI or ii dim 6, as a minor key's iv, VI or ii dim 6).
    const BORROWED_PIVOTS = Object.freeze({
        from: Object.freeze({ major: Object.freeze(["iv", "bVI", "iio6", "bII6"]), minor: Object.freeze(["bII6"]) }),
        to: Object.freeze({ major: Object.freeze(["iv", "bVI", "iio6", "IV6"]), minor: Object.freeze([]) })
    });
    function pivotsOf(from, to, altered = false) {
        const pairs = [];
        for (const old of [...PIVOTS[from.mode], ...(altered ? BORROWED_PIVOTS.from[from.mode] : [])]) {
            const a = chordFromNumeral(old, from);
            for (const now of [...PIVOTS[to.mode], ...(altered ? BORROWED_PIVOTS.to[to.mode] : [])]) {
                const b = chordFromNumeral(now, to);
                if (!a || !b || spellingOf(a) !== spellingOf(b) || a.bass.letter !== b.bass.letter || a.bass.alter !== b.bass.alter) continue;
                if (altered && !familyOf(old, from.mode) && !familyOf(now, to.mode)) continue;
                pairs.push(Object.freeze({ from: old, to: now, weight: [0.6, 2, 3][PHRASE_CHART[to.mode].chords[now].area] }));
            }
        }
        return pairs;
    }

    // An enharmonic pivot (2.16.0): a chord of the key left heard as one of
    // the new key, its notes respelled. A German sixth as V7 (C's A♭ C D♯
    // F♯ as D♭'s A♭ C E♭ G♭) goes on to the new tonic; V7 as a German sixth
    // (C's G B D F as B's G B D E♯), to its cadential six-four, V and I; a
    // diminished seventh as the new key's vii°7, to its tonic, in the old
    // key in the inversion whose bass is the new leading tone (C's vii°6/5,
    // D F A♭ B, as E♭'s vii°7, D F A♭ C♭). Each is { from, to, run }: its
    // numerals in the key left and the new, and the new key's chords from it.
    const ENHARMONIC_PAIRS = Object.freeze([["Ger6", "V7"], ["V7", "Ger6"], ["viio65", "viio7"], ["viio43", "viio7"], ["viio42", "viio7"]]);
    const bassPc = chord => modulo(N.NATURAL[chord.bass.letter] + chord.bass.alter, 12);
    const samePitches = (a, b) => Boolean(a && b) && a.pcs.length === b.pcs.length && a.pcs.every(pc => b.pcs.includes(pc)) && bassPc(a) === bassPc(b);
    function enharmonicPivots(from, to) {
        const tonic = CHART_ROLES[to.mode].tonic;
        return ENHARMONIC_PAIRS.filter(([old, now]) => {
            const a = chordFromNumeral(old, from), b = chordFromNumeral(now, to);
            return samePitches(a, b) && spellingOf(a) !== spellingOf(b);
        }).map(([old, now]) => Object.freeze({ from: old, to: now, run: Object.freeze(now === "Ger6" ? [now, CHART_ROLES[to.mode].cadential, "V", tonic] : [now, tonic]) }));
    }
    // A chord's numeral as an enharmonic pivot in the key it leaves, or null.
    const enharmonicNumeral = (chord, key) => ENHARMONIC_PAIRS.map(([old]) => old).find(old => samePitches(chordFromNumeral(old, key), chord)) ?? null;

    // A phrase that modulates, { numerals, at }, or null: from its opening in
    // the old key through a pivot to its cadence in the new. The chart is
    // walked to the pivot in the old key, then on from it in the new, where a
    // chord before the last isn't one of the old key's own. The pivot is then
    // the last chord that can be one before the first that can't, so the
    // chords the walk took between are named in the old key: a chord both
    // keys hold, with one of the pivots' numerals in each (a cadential I6/4
    // in G is C's V6/4, but G's alone). The new key is prepared before its cadence, not
    // reached at its V: the pivot comes a bar and a half before the last
    // chord or earlier, with two chords or more between; where a walk from
    // it can't fill the time (a predominant can't go back to the tonic),
    // the new key is confirmed first, the pivot going on to its V and I.
    // `lengths` are the chords' lengths; `lead`, how long before the last
    // chord the pivot comes at the latest (2.17.0: by the meter). `altered`, through a borrowed pivot,
    // the chord after it the new key's alone. Kinds of chords beyond the key: those `allowedFrom`
    // before the pivot, those `allowed` after it, each `required` once in
    // all. A few tries, fewer once the new key's walk keeps failing.
    const MODULATION_TRIES = 8, MODULATION_MISSES = 3, MODULATION_STEPS = 1500, MODULATION_LEAD = 1.5 * BAR;
    function modulatingPhrase({ key, to, slots, lengths, cadence, opening, random, allowed = [], allowedFrom = [], required = [], altered = false, lead = MODULATION_LEAD }) {
        const n = slots.length;
        const onsets = lengths.map((length, at) => lengths.slice(0, at).reduce((sum, each) => sum + each, 0));
        const prepared = at => at <= n - 4 && onsets[n - 1] - onsets[at] >= lead;
        let high = n - 4;
        while (high >= 0 && !prepared(high)) high -= 1;
        const low = Math.max(opening.length, 2, Math.floor(n / 3));
        // The new key's alone: no pivot, so past the pivot.
        const named = new Map();
        const oldName = numeral => {
            if (!named.has(numeral)) named.set(numeral, numeralIn(chordFromNumeral(numeral, to), key));
            return named.get(numeral);
        };
        const newOnly = numeral => !(PIVOTS[to.mode].includes(numeral) && PIVOTS[key.mode].includes(oldName(numeral)));
        const pivots = pivotsOf(key, to, altered);
        if (low > high || !pivots.length) return null;
        // A borrowed pivot's kind is allowed before it.
        const allowedOld = [...new Set([...allowedFrom, ...pivots.map(each => familyOf(each.from, key.mode)).filter(Boolean)])];
        // From the pivot at p to the new tonic, struck no weaker than its V,
        // then on to the cadence; or null.
        const tonic = CHART_ROLES[to.mode].tonic;
        const confirmed = (p, pivot, required) => {
            const ends = [];
            for (let end = p + 2; end <= Math.min(high + 2, n - 3); end++) if (slots[end] >= slots[end - 1]) ends.push(end);
            if (!ends.length) return null;
            const end = ends[Math.floor(random() * ends.length)];
            const first = phraseChords({ key: to, mode: to.mode, slots: slots.slice(p, end + 1), cadence: "PAC", opening: [pivot.to], random, allowed, leave: newOnly, leaveBy: high + 1 - p, steps: MODULATION_STEPS });
            if (!first) return null;
            const rest = phraseChords({ key: to, mode: to.mode, slots: slots.slice(end), cadence, opening: [tonic], random, allowed, required, steps: MODULATION_STEPS });
            return rest ? [...first, ...rest.slice(1)] : null;
        };
        const froms = [...new Set(pivots.map(each => each.from))];
        let misses = 0;
        for (let tries = 0; tries < MODULATION_TRIES && misses < MODULATION_MISSES; tries++) {
            const p = low + Math.floor(random() * (high - low + 1));
            // To any chord that can pivot; then its pivots, in turn by weight.
            const old = phraseChords({ key, mode: key.mode, slots: slots.slice(0, p + 1), cadence: null, last: froms, opening, random, allowed: allowedOld, steps: MODULATION_STEPS });
            if (!old) continue;
            const left = required.filter(family => !old.some(numeral => familyOf(numeral, key.mode) === family));
            if (!left.every(family => allowed.includes(family))) continue;
            const options = pivots.filter(each => each.from === old[p]);
            let missed = true;
            while (options.length) {
                const pivot = pickWeighted(options, options.map(each => each.weight), random);
                options.splice(options.indexOf(pivot), 1);
                // The new key's own chord comes soon enough for the pivot to prepare it.
                const after = phraseChords({ key: to, mode: to.mode, slots: slots.slice(p), cadence, opening: [pivot.to], random, allowed, required: left, leave: newOnly, leaveBy: high + 1 - p, steps: MODULATION_STEPS })
                    ?? confirmed(p, pivot, left);
                if (!after) continue;
                missed = false;
                const at = after.findIndex((numeral, k) => k && newOnly(numeral)) - 1;
                if (at < 0 || (altered && at > 0) || !prepared(p + at)) continue;
                const renamed = after.slice(1, Math.max(1, at)).map(oldName);
                return { numerals: Object.freeze([...old.slice(0, at ? p + 1 : p), ...renamed, ...after.slice(at)]), at: p + at };
            }
            if (missed) misses += 1;
        }
        return null;
    }

    // A phrase that modulates by a common tone (2.16.0), { numerals, at }, or
    // null: in the old key to its tonic, then from the new key's tonic, on
    // a beat (the first or third), to the cadence. The new key is prepared
    // as through a pivot: its tonic a bar and a half before the last chord
    // or earlier.
    function commonTonePhrase({ key, to, slots, lengths, cadence, opening, random, allowed = [], allowedFrom = [], required = [], lead = MODULATION_LEAD }) {
        const n = slots.length;
        const onsets = lengths.map((length, at) => lengths.slice(0, at).reduce((sum, each) => sum + each, 0));
        const places = [];
        for (let at = Math.max(opening.length + 1, 2, Math.floor(n / 3)); at <= n - 4; at++) if (slots[at] >= 2 && onsets[n - 1] - onsets[at] >= lead) places.push(at);
        for (let tries = 0; tries < MODULATION_TRIES && places.length; tries++) {
            const at = places[Math.floor(random() * places.length)];
            const old = phraseChords({ key, mode: key.mode, slots: slots.slice(0, at), cadence: null, last: [CHART_ROLES[key.mode].tonic], opening, random, allowed: allowedFrom, steps: MODULATION_STEPS });
            if (!old) continue;
            const left = required.filter(family => !old.some(numeral => familyOf(numeral, key.mode) === family));
            if (!left.every(family => allowed.includes(family))) continue;
            const after = phraseChords({ key: to, mode: to.mode, slots: slots.slice(at), cadence, opening: [CHART_ROLES[to.mode].tonic], random, allowed, required: left, steps: MODULATION_STEPS });
            if (after) return { numerals: Object.freeze([...old, ...after]), at };
        }
        return null;
    }

    // A phrase that modulates through an enharmonic pivot (2.16.0), { numerals,
    // at }, or null: in the old key to a chord that goes on to the pivot's
    // numeral there (the tonic or a predominant before a German sixth, a
    // chord the chart takes to V7 before V7, the tonic or IV before a
    // diminished seventh), then the pivot, spelled and named in the new key,
    // and the chords it goes on to there; then from the new tonic to the
    // cadence, or the pivot's run the cadence itself when it ends the
    // phrase. The new tonic is no weaker than the chord before it, and a
    // six-four stronger than the chords beside it. The pivot is prepared as
    // any: a bar and a half before the last chord or earlier.
    function enharmonicPhrase({ key, to, slots, lengths, cadence, opening, random, allowed = [], allowedFrom = [], required = [], lead = MODULATION_LEAD }) {
        const n = slots.length;
        const onsets = lengths.map((length, at) => lengths.slice(0, at).reduce((sum, each) => sum + each, 0));
        const pairs = enharmonicPivots(key, to);
        const roles = CHART_ROLES[key.mode], chart = PHRASE_CHART[key.mode].chords;
        const into = target => Object.keys(chart).filter(each => chart[each].next.some(([next]) => next === target) && [null, "mixture"].includes(familyOf(each, key.mode)));
        const before = old => (old === "V7" ? into("V7") : old === "Ger6" ? [roles.tonic, roles.tonic6, ...into(roles.cadential)] : [roles.tonic, roles.tonic6, roles.sub]);
        const cadential = CHART_ROLES[to.mode].cadential, tonic = CHART_ROLES[to.mode].tonic;
        const fitsRun = (run, p) => run.every((numeral, i) => numeral !== cadential || (slots[p + i] > slots[p + i - 1] && slots[p + i] > slots[p + i + 1]))
            && slots[p + run.length - 1] >= slots[p + run.length - 2];
        const places = [];
        for (let p = Math.max(opening.length + 1, 2, Math.floor(n / 3)); p <= n - 4; p++) if (onsets[n - 1] - onsets[p] >= lead) places.push(p);
        for (let tries = 0; tries < MODULATION_TRIES && places.length && pairs.length; tries++) {
            const p = places[Math.floor(random() * places.length)];
            const pair = pairs[Math.floor(random() * pairs.length)];
            const end = p + pair.run.length - 1;
            if (end > n - 1 || !fitsRun(pair.run, p)) continue;
            // Ending the phrase, the run is its authentic cadence, V to I.
            if (end === n - 1 && !(["PAC", "IAC"].includes(cadence) && pair.run.at(-2) === "V")) continue;
            // Into the pivot as the old key spells it, no cross relation the
            // bass makes certain (2.16.0: iiø65's D in the bass, then the
            // German sixth's D♯).
            const pivot = chordFromNumeral(pair.from, key);
            const last = before(pair.from).filter(numeral => !boundCross(chordFromNumeral(numeral, key), pivot));
            const old = last.length ? phraseChords({ key, mode: key.mode, slots: slots.slice(0, p), cadence: null, last, opening, random, allowed: allowedFrom, steps: MODULATION_STEPS }) : null;
            if (!old) continue;
            const left = required.filter(family => !old.some(numeral => familyOf(numeral, key.mode) === family) && !pair.run.some(numeral => familyOf(numeral, to.mode) === family));
            if (!left.every(family => allowed.includes(family))) continue;
            if (end === n - 1) {
                if (!left.length) return { numerals: Object.freeze([...old, ...pair.run]), at: p };
                continue;
            }
            const rest = phraseChords({ key: to, mode: to.mode, slots: slots.slice(end), cadence, opening: [tonic], random, allowed, required: left, steps: MODULATION_STEPS });
            if (rest) return { numerals: Object.freeze([...old, ...pair.run, ...rest.slice(1)]), at: p };
        }
        return null;
    }

    // A key's name before its numerals, as Kostka and Payne write it: G: for
    // G major, e: for E minor.
    const keyLabel = key => {
        const name = N.pitchLetterName(tonicOf(key));
        return `${key.mode === "minor" ? name[0].toLowerCase() + name.slice(1) : name}:`;
    };
    // The pivot's numeral in the key it leaves, for an exercise that
    // modulates through one, enharmonic or not.
    const pivotNumeral = exercise => pivotIn(chordsOf(exercise)[exercise.modulation?.at], exercise.score.key, exercise.modulation?.how);
    const pivotIn = (chord, key, how) => (!chord ? null : how === "pivot" ? numeralIn(chord, key, true) : how === "enharmonic" ? enharmonicNumeral(chord, key) : null);
    // The numerals asked for, as written under the staff, each at its chord's
    // start (not the soprano's notes, which may be shorter): { onset, parts,
    // row, key }. A modulation's are in a second row from the pivot on, the
    // new key named before them; the pivot has its old key's numeral over
    // its new one.
    function numeralLine(exercise) {
        const spans = chordSpans(exercise.harmonicRhythm);
        const change = exercise.modulation;
        const old = pivotNumeral(exercise);
        return Object.freeze(exercise.numerals.flatMap((text, k) => {
            const entry = { onset: spans[k].onset, text, parts: numeralParts(text), row: change && k >= change.at ? 1 : 0, key: change && k === change.at ? keyLabel(change.key) : "" };
            return change && k === change.at && old ? [Object.freeze({ onset: entry.onset, text: old, parts: numeralParts(old), row: 0, key: "" }), Object.freeze(entry)] : [Object.freeze(entry)];
        }));
    }

    // For each chord, the earlier chord it repeats in a parallel period's
    // second phrase (its opening), or -1.
    function repeatedChords(exercise) {
        const repeats = exercise.numerals.map(() => -1);
        if (exercise.phrases?.form !== "parallel") return repeats;
        const start = exercise.phrases.ends[0].at + 1;
        // Not past a modulation's pivot (2.16.0), where the numerals are another key's.
        const until = exercise.modulation?.at ?? Infinity;
        for (let j = 0; start + j < exercise.numerals.length - 1 && j < start - 1 && start + j < until; j++) {
            if (exercise.numerals[j] !== exercise.numerals[start + j] || exercise.harmonicRhythm[j] !== exercise.harmonicRhythm[start + j]) break;
            repeats[start + j] = j;
        }
        return repeats;
    }

    // Each phrase's cadence where its last chord begins: { onset, cadence }.
    function cadenceMarks(exercise) {
        if (exercise?.kind !== "fourpart" || !exercise.phrases) return Object.freeze([]);
        const spans = chordSpans(exercise.harmonicRhythm);
        return Object.freeze(exercise.phrases.ends.map(end => Object.freeze({ onset: spans[end.at].onset, cadence: end.cadence })));
    }

    // A line through the chords, as smooth as it can be: each chord offers
    // pitches (MIDI), and the cheapest path wins; random only breaks ties.
    function smoothLine(options, cost, random) {
        let best = options[0].map(value => ({ value, total: cost(null, value, 0) + random() * 0.01, path: [value] }));
        for (let k = 1; k < options.length; k++) {
            best = options[k].map(value => {
                const from = best.map(each => ({ each, total: each.total + cost(each.value, value, k) + random() * 0.01 })).sort((a, b) => a.total - b.total)[0];
                return { value, total: from.total, path: [...from.each.path, value] };
            });
        }
        return best.sort((a, b) => a.total - b.total)[0].path;
    }
    const inRange = (pcs, [low, high]) => {
        const values = [];
        for (let m = low; m <= high; m++) if (pcs.includes(modulo(m, 12))) values.push(m);
        return values;
    };

    // A pitch for a MIDI note sounding a chord's tone: spelled as the chord spells it.
    function spellAs(value, chord) {
        const tone = chord.tones.find(each => modulo(N.NATURAL[each.letter] + each.alter, 12) === modulo(value, 12));
        if (!tone) return null;
        const octave = Math.round((value - tone.alter - N.NATURAL[tone.letter]) / 12) - 1;
        return N.pitch(tone.letter + 7 * octave, tone.alter);
    }

    // Embellished (2.11.0), the given bass or soprano has non-chord tones: it's
    // taken from a model answer given them in that voice alone. One the other
    // voices can't be written to (2.16.0: a few could) is drawn again, and
    // after four tries the line is given plain, so every exercise has an answer.
    // `harmonic` (2.16.0) chooses the chords' lengths, or `rhythm` gives them.
    // `phrases` and `cadence` (2.16.0) ask for a phrase with its cadence or a
    // period, made from the chart; one phrase with any cadence is one of the
    // fixed progressions, as before. With `progression`, `shape` gives its
    // phrases. `chords` (2.16.0), kinds of chords beyond the key, lets them
    // in (those of the other mode are left out): then the phrase is made from
    // the chart even with any cadence, which is drawn, a tonic one when a
    // Picardy third is asked for.
    // `goals` (2.16.0), kinds of non-chord tones, asks for some of each in
    // the voices written (see withGoals): a few exercises are made till one
    // takes them all, else the one taking the most, else one without goals.
    // A kind the form gives the voice of (figured bass's bass) is left out.
    // In 3/4 (2.17.0), whose bars have one strong beat for a suspension to
    // fall on where 4/4's have two, up to eight exercises while none fit.
    function fourPartExercise(options = {}) {
        const { goals: asked = [], random = Math.random } = options;
        if (!Array.isArray(asked) || asked.length > GOALS_MAX || !asked.every(kind => goalKind(kind))) return null;
        const kinds = asked.filter(kind => goalSuits(kind, options.form ?? "numerals"));
        if (!kinds.length) return plainFourPart({ ...options, goals: [] });
        let best = null, plain = null;
        const most = options.meter === "3/4" ? 8 : 4;
        // Twice, or till four times while none fit (a short phrase, made quickly).
        for (let tries = 0; tries < (best ? 2 : most); tries++) {
            const made = plainFourPart(options);
            if (!made) return best ?? plain;
            plain ??= made;
            const fitted = withGoals(made, kinds, random);
            if (fitted && (!best || fitted.goals.length > best.goals.length)) best = fitted;
            if (best?.goals.length === new Set(kinds).size) break;
        }
        return best ?? plain;
    }

    function plainFourPart({ form = "numerals", tonic = "C", mode = "major", progression = null, random = Math.random, title = "", embellished = false, style = null, harmonic = "half", rhythm = null, phrases = "phrase", cadence = "any", shape = null, chords: kinds = [], modulation = "none", keyChange = null, goals = [], meter = "4/4" }) {
        const time = exerciseMeter(meter);
        if (!FORMS.includes(form) || !["major", "minor"].includes(mode) || !HARMONIC_RHYTHMS.includes(harmonic) || !time) return null;
        if (!PHRASE_FORMS.includes(phrases) || !(cadence === "any" || CADENCES.includes(cadence))) return null;
        if (!Array.isArray(kinds) || !kinds.every(kind => CHORD_FAMILIES.some(family => family.id === kind))) return null;
        // A kind of modulation, or a list to draw from (2.16.0).
        const ways = modulation === "none" ? [] : Array.isArray(modulation) ? modulation : [modulation];
        if (!ways.every(way => MODULATIONS.includes(way)) || (Array.isArray(modulation) && !modulation.length)) return null;
        const families = kinds.filter(kind => familiesOf(mode).includes(kind));
        const fifths = N.keyFifths(tonic, mode);
        if (fifths === null) return null;
        const key = { fifths, mode };
        // A modulation (2.16.0) of a kind asked for, to a key it reaches whose
        // mode has the kinds of chords asked for, drawn for each plan; one
        // phrase ends there with an authentic cadence.
        const targets = ways.flatMap(way => modulationTargets(way, key, phrases).filter(each => families.every(kind => familiesOf(each.key.mode).includes(kind))).map(each => ({ ...each, way })));
        if (!progression && ways.length && (!targets.length || (phrases === "phrase" && !["any", "PAC", "IAC"].includes(cadence)))) return null;
        // Each kind as likely as another, its keys by their weights.
        const sums = {};
        for (const each of targets) sums[each.way] = (sums[each.way] ?? 0) + each.weight;
        // A phrase or period from the chart: a few plans, till one's given
        // line can be written to.
        const pedal = Array.isArray(goals) && goals.includes("basspedal") && form !== "figured";
        if (!progression && (pedal || !(phrases === "phrase" && cadence === "any" && !families.length && !ways.length))) {
            const tonicOnly = families.includes("picardy");
            // A given soprano or bass that leaves a chromatic change to another
            // voice (2.16.0: V7/V's F♯ rising to G in a given soprano, V7's F
            // then in an inner voice) is kept only if no other plan of the three
            // has one that doesn't.
            const chromatic = form !== "numerals" && (families.length > 0 || ways.length > 0);
            let crossed = null;
            for (let tries = 0; tries < 3; tries++) {
                // A plagal cadence has no V for a Neapolitan or an augmented
                // sixth to come before, and a half cadence no room for the
                // Neapolitan's six-four.
                const plagal = families.some(kind => ["neapolitan", "augmented", "altered"].includes(kind)) ? 0 : 1;
                const half = families.some(kind => ["neapolitan", "altered"].includes(kind)) ? 0 : 2;
                const target = targets.length ? pickWeighted(targets, targets.map(each => each.weight / sums[each.way]), random) : null;
                const to = target?.key ?? null;
                const asked = phrases === "phrase" && cadence === "any" ? pickWeighted(CADENCES, tonicOnly || to ? [4, 1, 0, 0, to ? 0 : plagal] : [4, 1, half, 1, plagal], random) : cadence;
                const plan = phrasePlan({ key, mode, form: phrases, cadence: asked, harmonic, random, families, to, how: target?.way, pedal, meter: time });
                const made = plan && fourPartExercise({ form, tonic, mode, progression: plan.numerals, random, title, embellished, style, rhythm: plan.rhythm, shape: plan.shape, keyChange: plan.change, meter });
                // The other forms are answered as their given line is drawn;
                // numerals that modulate, whose voicings the change of key
                // narrows, are answered here (2.16.0).
                if (made && (form !== "numerals" || !made.modulation || modelAnswer(made, { random }))) {
                    if (!chromatic || !givenCrosses(made)) return made;
                    crossed ??= made;
                }
            }
            return crossed;
        }
        const numerals = progression ?? PROGRESSIONS[mode][Math.floor(random() * PROGRESSIONS[mode].length)];
        // A given progression's modulation, `keyChange` (2.16.0): its numerals
        // from the pivot on in the new key; through a pivot unless it says.
        const change = progression && keyChange ? Object.freeze({ at: keyChange.at, key: keyChange.key, how: keyChange.how ?? "pivot" }) : null;
        if (!modulationFits(change, numerals.length, key)) return null;
        const chords = numerals.map((text, k) => chordFromNumeral(text, keyFor(key, change, k)));
        if (chords.some(chord => !chord)) return null;
        const lengths = rhythm ?? harmonicRhythm(chords, harmonic, random, time);
        if (!rhythmFits(lengths, chords.length, time)) return null;
        const phraseShape = progression ? shape : null;
        if (!phrasesFit(phraseShape, chords.length)) return null;
        const blank = () => lengths.map(code => ({ p: null, ...lengthOf(code), tie: false }));
        const voices = [blank(), blank(), blank(), blank()];
        let given = -1;
        const make = (lines, givenVoice) => {
            const named = ["Soprano", "Alto", "Tenor", "Bass"].map((voiceName, index) => ({ name: voiceName, notes: lines[index] }));
            const score = N.cleanScore({ title, key, meter: time, staves: [{ clef: "treble", voices: [named[0], named[1]] }, { clef: "bass", voices: [named[2], named[3]] }] });
            return score && withStyle(Object.freeze({ kind: "fourpart", form, title: score.title, given: givenVoice, numerals: Object.freeze([...numerals]), harmonicRhythm: Object.freeze([...lengths]), phrases: phraseShape, modulation: change, goals: null, score }), style);
        };
        // A parallel period's given line opens its second phrase as it opened
        // the first (2.16.0): a drawn line through the same pitches there, an
        // embellished one with the first phrase's notes copied in.
        const repeats = phraseShape?.form === "parallel" ? repeatedChords({ numerals, harmonicRhythm: lengths, phrases: phraseShape, modulation: change }) : null;
        const repeating = Boolean(repeats?.some(j => j >= 0));
        const second = phraseShape ? phraseShape.ends[0].at + 1 : 0;
        const lineThrough = (options, cost) => {
            const line = smoothLine(options, cost, random);
            return repeating ? smoothLine(options.map((list, k) => (k < second ? [line[k]] : repeats[k] >= 0 ? [line[repeats[k]]] : list)), cost, random) : line;
        };
        // The line with its notes over the first `count` repeated chords copied in.
        const repeatLine = (line, count = repeats.filter(j => j >= 0).length) => {
            if (!repeating || count < 1) return line;
            const spans = chordSpans(lengths);
            const from = spans[second].onset, to = spanEnd(spans[second + count - 1]);
            const timed = N.timed(line);
            const notesIn = (start, end) => timed.filter(entry => entry.onset >= start && entry.onset < end).map(entry => ({ ...entry.note }));
            const made = [...notesIn(0, from), ...notesIn(spans[0].onset, spanEnd(spans[count - 1])), ...notesIn(to, Infinity)];
            // A tie holds only the same pitch.
            return made.map((note, at) => ({ ...note, tie: note.tie && Boolean(note.p && made[at + 1]?.p) && midi(note.p) === midi(made[at + 1].p) }));
        };
        // An embellished line copied in whole, or but for the last repeated
        // chord, whose non-chord tones led on to the first phrase's next chord.
        const decorated = (model, voice) => {
            const count = repeating ? repeats.filter(j => j >= 0).length : 0;
            for (let tries = 0; tries < 4; tries++) {
                const plain = N.voicesOf(embellishFourPart(model, { voices: [voice], random }).score)[voice].notes.map(note => ({ ...note }));
                for (const line of count ? [repeatLine(plain, count), repeatLine(plain, count - 1)] : [plain]) {
                    const trial = make(voices.map((each, index) => (index === voice ? line : each)), voice);
                    if (trial && modelAnswer(trial, { random })) return line;
                }
            }
            return null;
        };
        if (form === "figured" && embellished) {
            const free = fourPartExercise({ form: "numerals", tonic, mode, progression: numerals, title, style, rhythm: lengths, shape: phraseShape, keyChange: change, meter });
            const model = free && modelAnswer(free, { random });
            const line = model && decorated(model, 3);
            if (line) {
                voices[3] = line;
                given = 3;
            }
        }
        if (form === "figured" && given < 0) {
            // No augmented leap in the bass (2.16.0): F to B in the sequence goes down.
            const augmented = (from, to, k) => ["A", "AA"].includes(N.interval(spellAs(from, chords[k - 1]), spellAs(to, chords[k])).quality);
            const options = chords.map(chord => inRange([chord.bassPc], RANGES[3]));
            const cost = (from, to, k) => (from === null ? Math.abs(to - 48) / 4 : Math.abs(to - from) + (Math.abs(to - from) > 7 ? 6 : 0) + (augmented(from, to, k) ? 40 : 0)) + (k === chords.length - 1 && to > 52 ? 4 : 0);
            // A phrase's bass (2.16.0) is one the upper voices can be written
            // to: repeated in a parallel period if it can be, else not; with
            // neither, the phrase is drawn again.
            const lines = [lineThrough(options, cost)];
            if (repeating) lines.push(smoothLine(options, cost, random));
            const toNotes = line => line.map((value, k) => ({ p: spellAs(value, chords[k]), ...lengthOf(lengths[k]), tie: false }));
            const bass = lines.map(toNotes).find(notes => !phraseShape || modelAnswer(make(voices.map((each, index) => (index === 3 ? notes : each)), 3), { random }));
            if (!bass) return null;
            voices[3] = bass;
            given = 3;
        } else if (form === "soprano") {
            // A soprano from a model answer (2.6.0), so the other three voices
            // can always be written under it: of a few, best one ending on the
            // last chord's root and moving no more than a fourth at a time, else
            // the smoothest. With none, one drawn as before.
            const free = fourPartExercise({ form: "numerals", tonic, mode, progression: numerals, title, style, rhythm: lengths, shape: phraseShape, keyChange: change, meter });
            const rootPc = chords.at(-1).pcs[0];
            // On the root after a perfect authentic cadence or one of the fixed
            // progressions; after another cadence the soprano ends where it may.
            const onRoot = !phraseShape || phraseShape.ends.at(-1).cadence === "PAC";
            let smoothest = null;
            const astrayIn = answer => checkFourPart(answer).filter(each => CHROMATIC_ASTRAY.includes(each.rule)).length;
            for (let tries = 0; tries < 6 && free; tries++) {
                const model = modelAnswer(free, { random });
                const line = model && N.voicesOf(model.score)[0].notes;
                if (!line) continue;
                const widest = Math.max(...line.map((note, at) => (at ? Math.abs(midi(note.p) - midi(line[at - 1].p)) : 0)));
                // A line whose answer has a chromatic note astray (2.16.0: ct°7's
                // 6 not falling) costs more: the soprano would keep it.
                const astray = astrayIn(model);
                const cost = widest + (!onRoot || modulo(midi(line.at(-1).p), 12) === rootPc ? 0 : 10) + 10 * astray;
                if (!smoothest || cost < smoothest.cost) smoothest = { line, cost, model, astray };
                if (cost <= 5) break;
            }
            if (smoothest) {
                // A parallel period's soprano opens its phrases alike, if the
                // voices under it can still be written, with no more chromatic
                // notes astray (2.16.0: a copied A before ii°6 left its A♭ to
                // another voice).
                const plain = smoothest.line.map(note => ({ ...note }));
                const count = repeating ? repeats.filter(j => j >= 0).length : 0;
                const fits = line => {
                    const answer = modelAnswer(make(voices.map((each, index) => (index === 0 ? line : each)), 0), { random });
                    return Boolean(answer) && astrayIn(answer) <= smoothest.astray;
                };
                const kept = count ? [repeatLine(plain, count), repeatLine(plain, count - 1)].find(line => line !== plain && fits(line)) ?? plain : plain;
                voices[0] = (embellished && decorated(smoothest.model, 0)) || kept;
                given = 0;
            }
        }
        // Drawn for a phrase, a soprano no model answer was found for is drawn again.
        if (form === "soprano" && given < 0 && phraseShape) return null;
        if (form === "soprano" && given < 0) {
            const tonicPc = chords.at(-1).pcs[0];
            // A phrase's cadence asks for its soprano (2.16.0): the tonic for a
            // perfect authentic one, the third or fifth for an imperfect one.
            const ends = new Map((phraseShape?.ends ?? []).map(end => [end.at, end.cadence]));
            // Each chord's key's tonic (2.16.0: a modulation's new key from its pivot on).
            const tonicAt = k => keyRoles(keyFor(key, change, k)).tonicPc;
            const line = lineThrough(chords.map((chord, k) => {
                const triad = chord.pcs.slice(0, 3);
                const keyTonic = tonicAt(k);
                const tones = ends.get(k) === "PAC" ? [keyTonic] : ends.get(k) === "IAC" ? triad.filter(pc => pc !== keyTonic)
                    : k === chords.length - 1 && triad.includes(tonicPc) ? [tonicPc] : triad;
                return inRange(tones, [62, 77]);
            }), (from, to, k) => {
                if (from === null) return Math.abs(to - 69) / 6;
                const leap = Math.abs(to - from);
                let cost = leap + (leap > 5 ? 8 : 0) + (leap === 0 ? 2 : 0);
                // A leading tone in the soprano rises to the tonic (the key's,
                // 2.16.0: this took the last chord's root, wrong for vi or V).
                const previous = chords[k - 1];
                const leading = modulo(tonicAt(k - 1) - 1, 12);
                if (modulo(from, 12) === leading && previous.pcs.includes(leading) && (to - from !== 1)) cost += 50;
                return cost;
            });
            voices[0] = line.map((value, k) => ({ p: spellAs(value, chords[k]), ...lengthOf(lengths[k]), tie: false }));
            given = 0;
        }
        return make(voices, given);
    }

    // What the figured bass shows under each bass note.
    // Each chord in its key, its accidentals against the signature (2.16.0).
    const figuredBass = exercise => chordsOf(exercise).map(chord => (chord ? figuresFor(chord, exercise.score.key) : Object.freeze([])));

    // Where the figures stand, { onset, figures } (2.16.0): under each chord's
    // first bass note; but a suspension or retardation in the given bass is
    // figured by the chord's other notes over it (5 2 before I6), and the
    // chord's figures stand under the note it resolves to. Before, the
    // chord's figures stood under the suspension.
    function figuredBassMarks(exercise) {
        const key = exercise.score.key;
        const spans = chordSpans(exercise.harmonicRhythm);
        const held = new Map(nonChordTones(exercise).filter(tone => tone.voice === 3 && (tone.kind === "suspension" || tone.kind === "retardation")).map(tone => [tone.chord, tone]));
        const bass = N.timed(N.voicesOf(exercise.score)[3].notes);
        return Object.freeze(figuredBass(exercise).flatMap((figures, k) => {
            const tone = held.get(k), chord = chordFromNumeral(exercise.numerals[k], keyAt(exercise, k));
            const suspended = tone && bass.find(entry => entry.index === tone.index)?.note.p;
            const resolution = suspended && bass.find(entry => entry.onset > tone.onset && entry.onset < spanEnd(spans[k]) && entry.note.p && chord.pcs.includes(pcOf(entry.note.p)));
            if (!resolution) return [Object.freeze({ onset: spans[k].onset, figures })];
            const over = chord.tones.filter(each => modulo(N.NATURAL[each.letter] + each.alter, 12) !== pcOf(resolution.note.p)).map(each => {
                const number = modulo(each.letter - modulo(suspended.step, 7), 7) + 1;
                const sign = each.alter === N.keyAlter(each.letter, key.fifths) ? "" : SIGN[String(each.alter)];
                return { number: number === 1 ? 8 : number, text: sign + String(number === 1 ? 8 : number) };
            }).sort((a, b) => b.number - a.number);
            return [Object.freeze({ onset: spans[k].onset, figures: Object.freeze(over.map(each => each.text)) }), Object.freeze({ onset: resolution.onset, figures })];
        }));
    }

    // A key's roles for chords (2.6.0, shared with model answers): the
    // leading tone; a chord on the fifth or seventh degree holding it acts as
    // a dominant; the tonic and submediant chords take its resolution.
    function keyRoles(key) {
        const tonic = tonicOf(key);
        const tonicPc = modulo(N.NATURAL[tonic.step] + tonic.alter, 12);
        const leadingPc = modulo(tonicPc - 1, 12);
        const rootDegree = chord => modulo(chord.tones[0].letter - tonic.step, 7);
        // A major key's sixth lowered (2.16.0), as mixture borrows it: A♭ in C.
        const sixthLetter = modulo(tonic.step + 5, 7);
        const lowSixth = key.mode === "major" ? Object.freeze({ letter: sixthLetter, alter: N.keyAlter(sixthLetter, key.fifths) - 1 }) : null;
        return {
            tonicPc, leadingPc, rootDegree, lowSixth,
            // Not a secondary (2.16.0: vii°/vi, G♯ B D, holds the key's B too).
            dominant: chord => Boolean(chord) && !chord.target && [4, 6].includes(rootDegree(chord)) && chord.pcs.includes(leadingPc),
            resolving: chord => Boolean(chord) && [0, 5].includes(rootDegree(chord))
        };
    }

    // Cross relations (2.16.0): a note in one chord, and its letter altered
    // otherwise in the next chord in another voice, when no voice makes the
    // change itself (A♭ in the alto, then A♮ in the soprano): [from, to]
    // voices, one pair a letter.
    function crossRelations(a, b) {
        const pairs = [], letters = new Set();
        const is = (p, letter, alter) => Boolean(p) && modulo(p.step, 7) === letter && p.alter === alter;
        for (let u = 0; u < 4; u++) for (let w = 0; w < 4; w++) {
            if (u === w || !a[u] || !b[w]) continue;
            const letter = modulo(a[u].step, 7);
            if (letters.has(letter) || modulo(b[w].step, 7) !== letter || a[u].alter === b[w].alter) continue;
            if ([0, 1, 2, 3].some(v => is(a[v], letter, a[u].alter) && is(b[v], letter, b[w].alter))) continue;
            letters.add(letter);
            pairs.push([u, w]);
        }
        return pairs;
    }
    // A pitch respelled as a chord's tone of its pitch class, or as it was
    // (2.16.0): an enharmonic pivot's notes as the key left spells them, so
    // the way into it is read as it sounds there (E to F, not E to E♯; C to
    // D, not C to C𝄪).
    function respelledAs(p, chord) {
        const tone = p && chord ? chord.tones.find(each => modulo(N.NATURAL[each.letter] + each.alter, 12) === pcOf(p)) : null;
        return tone ? N.pitch(p.step + modulo(tone.letter - modulo(p.step, 7) + 3, 7) - 3, tone.alter) : p;
    }
    // An exercise's enharmonic pivot, { at, chord }: its index, and its
    // chord as the key left spells it; or null.
    function enharmonicPivot(exercise) {
        const change = exercise.modulation;
        if (change?.how !== "enharmonic") return null;
        const old = enharmonicNumeral(chordsOf(exercise)[change.at], exercise.score.key);
        return old ? { at: change.at, chord: chordFromNumeral(old, exercise.score.key) } : null;
    }
    // Whether two chords in a row make a cross relation however they're
    // voiced: a letter altered otherwise from one to the next, in the bass of
    // one of them alone, so in an upper voice of the other.
    const boundCross = (a, b) => a.tones.some(x => b.tones.some(y => x.letter === y.letter && x.alter !== y.alter && (a.bass.letter === x.letter) !== (b.bass.letter === y.letter)));
    // Whether an exercise's given line makes a cross relation certain
    // (2.16.0): its last note in a chord, a letter the next chord needs
    // altered otherwise, or its first in a chord, a letter the one before
    // needs altered otherwise, the line not making the change itself. Into
    // an enharmonic pivot (not out of it), as the key left spells it.
    function givenCrosses(exercise) {
        const g = exercise.given;
        if (g < 0) return false;
        const chords = chordsOf(exercise), pivot = enharmonicPivot(exercise);
        const read = readFourPart(exercise, { asked: true }).chords;
        const altered = (p, chord) => chord.tones.some(tone => tone.letter === modulo(p.step, 7) && tone.alter !== p.alter && neededPcs(chord).includes(modulo(N.NATURAL[tone.letter] + tone.alter, 12)));
        return chords.some((chord, k) => {
            if (!k || !read[k - 1] || !read[k]) return false;
            const from = read[k - 1].exits[g]?.p ?? read[k - 1].reps[g];
            const reached = read[k].reps[g];
            const into = pivot?.at === k ? pivot.chord : chord;
            const to = reached && pivot?.at === k ? respelledAs(reached, into) : reached;
            if (!from || !to || (modulo(from.step, 7) === modulo(to.step, 7))) return false;
            return altered(from, into) || altered(to, chords[k - 1]);
        });
    }
    // A step, up or down (2.16.0).
    const byStep = (from, to) => Math.abs(from.step - to.step) === 1 && Math.abs(midi(from) - midi(to)) <= 2;
    // A Neapolitan's ♭2 falling a half step to the tonic, or a diminished
    // third to the leading tone (2.16.0), or kept.
    const neapolitanFalls = (from, to) => midi(from) === midi(to) || ([1, 2].includes(from.step - to.step) && [1, 2].includes(midi(from) - midi(to)));
    // A lowered sixth left otherwise than by falling a half step or being
    // kept (2.16.0); the bass may also leap down from it (♭VI to iv).
    const sixthAstray = (from, to, v, sixth) => Boolean(from && to && sixth) && modulo(from.step, 7) === sixth.letter && from.alter === sixth.alter
        && midi(from) !== midi(to) && !(from.step - to.step === 1 && midi(from) - midi(to) === 1) && !(v === 3 && midi(to) < midi(from));

    // ---- Non-chord tones in four parts (2.11.0). A chord still lasts a half
    // note (the last a whole note when it begins a bar); inside it a voice may
    // move in shorter notes, or hold a note over from the chord before.

    // The chords' places in time, in eighths: { onset, length } each, from
    // their lengths (an exercise's harmonicRhythm).
    function chordSpans(rhythm) {
        let at = 0;
        return rhythm.map(code => {
            const span = Object.freeze({ onset: at, length: codeLength(code) });
            at += span.length;
            return span;
        });
    }
    const spanEnd = span => span.onset + span.length;

    // How a note entered at `onset` is spelled (2.16.0; before, always by the
    // signature: F, not F♯, after moving to G), { tones, key }: in four parts
    // from numerals or a figured bass, the chord's notes there and its key, a
    // modulation's new key from the pivot on; harmonizing a soprano, whose
    // chords are the writer's to choose, the given soprano's notes up to
    // there, the latest first, and the home key; else the home key alone.
    function entrySpelling(exercise, onset) {
        const home = exercise.score.key;
        if (exercise.kind !== "fourpart") return { tones: [], key: home };
        if (exercise.form === "soprano") {
            const given = exercise.given >= 0 ? N.voicesOf(exercise.score)[exercise.given]?.notes ?? [] : [];
            const tones = N.timed(given).filter(entry => entry.note.p && entry.onset <= onset).reverse().map(entry => ({ letter: modulo(entry.note.p.step, 7), alter: entry.note.p.alter }));
            return { tones, key: home };
        }
        const spans = chordSpans(exercise.harmonicRhythm ?? []);
        const k = spans.findIndex(span => span.onset <= onset && onset < spanEnd(span));
        if (k < 0) return { tones: [], key: home };
        const key = keyAt(exercise, k);
        return { tones: chordFromNumeral(exercise.numerals[k], key)?.tones ?? [], key };
    }
    // The alteration a letter entered there takes: the chord's (or the given
    // soprano's) if it has the letter, else the key's.
    function entryAlter(exercise, step, onset) {
        const letter = modulo(step, 7), { tones, key } = entrySpelling(exercise, onset);
        return tones.find(tone => tone.letter === letter)?.alter ?? N.keyAlter(letter, key.fifths);
    }
    // A pitch entered by its sound there (a neck's or a keyboard's): as the
    // chord (or the given soprano) spells it, else as its key would.
    function entryPitch(exercise, value, onset) {
        const { tones, key } = entrySpelling(exercise, onset);
        const tone = tones.find(each => modulo(N.NATURAL[each.letter] + each.alter, 12) === modulo(value, 12));
        if (!tone) return N.pitchFromMidi(value, key.fifths, key.mode);
        return N.pitch(tone.letter + 7 * (Math.round((value - N.NATURAL[tone.letter] - tone.alter) / 12) - 1), tone.alter);
    }

    // A four-part voice's rhythm: as long as its chords, each note inside one
    // chord, whole note to eighth (a note held into the next chord is tied).
    function fitsChords(notes, rhythm) {
        if (!notes.every(note => SPECIES_CODES.includes(codeOf(note)))) return false;
        const spans = chordSpans(rhythm);
        const timed = N.timed(notes);
        if (timed.reduce((sum, entry) => sum + entry.length, 0) !== spanEnd(spans.at(-1))) return false;
        return timed.every(entry => spans.some(span => entry.onset >= span.onset && entry.onset + entry.length <= spanEnd(span)));
    }

    // A voice's notes as heard: a note and those tied to it are one,
    // { p, onset, end, parts: [{ index, onset }] }.
    function soundedNotes(notes) {
        const sounded = [];
        for (const entry of N.timed(notes)) {
            const last = sounded.at(-1);
            if (entry.held && last) {
                last.end = entry.onset + entry.length;
                last.parts.push({ index: entry.index, onset: entry.onset });
            } else {
                sounded.push({ p: entry.note.p, onset: entry.onset, end: entry.onset + entry.length, parts: [{ index: entry.index, onset: entry.onset }] });
            }
        }
        return sounded;
    }
    // The note (by index) of a sounded note's part sounding at a moment.
    const partAt = (sounded, time) => sounded.parts.filter(part => part.onset <= time).at(-1).index;
    const pcOf = p => modulo(midi(p), 12);
    // Where a secondary's leading tone may go in the soprano or bass: up a
    // half step to its target's root, or (2.16.0) down a chromatic half step
    // to the next chord's seventh, as V7/V's F♯ to V7's F, the change kept in
    // one voice rather than heard as a cross relation.
    const leadingToneGoes = (chordB, from, to) => midi(to) - midi(from) === 1
        || (Boolean(chordB.seventh) && !chordB.aug && to.step === from.step && midi(to) - midi(from) === -1 && pcOf(to) === chordB.pcs[3]);

    // Non-chord tones as Kostka and Payne's Tonal Harmony classifies them, by
    // how each is approached and left: passing tone (step, step on the same
    // way), neighboring tone (step, step back), suspension and retardation
    // (the same note, then a step down or up, perhaps after a note between:
    // a decorated resolution), appoggiatura (leap, step), escape tone (step,
    // leap), neighbor group (both neighbors in turn, then the note they
    // surround), anticipation (step or leap, then the same note) and pedal
    // point (the same note in and out, a chord tone where it begins and
    // ends). Labeled over their notes: P, N (AP and AN on the chord's
    // start), App, ET, NG, A, Ped; a suspension or retardation by its figures.
    const NCT_LABELS = Object.freeze({ passing: "P", neighbor: "N", suspension: "S", retardation: "R", appoggiatura: "App", escape: "ET", neighborGroup: "NG", anticipation: "A", pedal: "Ped" });
    const NCT_KINDS = Object.freeze(Object.keys(NCT_LABELS));

    // Goals (2.16.0): non-chord tones a four-part exercise asks for, by kind,
    // at least so many of each, in the voices written (the given line's own
    // don't count). Counted as the reading finds them, so a tone misused isn't
    // one; accented passing and neighboring tones count as theirs. `counts`
    // are those drawn for a new exercise; a file may ask for up to 9. Each
    // kind is in a `group` (one voice's tones, those held over, the same in
    // two voices at once: `pair`), tells its tones by `is`, and is added by
    // `moves` (embellishOnce's) in the voices `on` names (a double suspension
    // is two upper voices'). A suspension's figures
    // (4-3 and the rest) and an accented passing tone count for the plainer
    // kind too; a pair counts once for the two voices' tones at one moment.
    // Random draws leave out those that fit an exercise only half the time
    // or less (`rare`: a 2-3 in the bass, passing tones in two voices).
    // A neighbor group and a pedal point (2.16.0) count once for their notes
    // (`whole`): a group's two, a pedal's through each chord it's held in;
    // a pedal is an upper voice's, or the bass's on the tonic or dominant
    // (asked for apart), held from one chord through the next to
    // the one after.
    const GOALS_RARE = new Set(["sus23", "twopassing"]);
    const GOALS_WHOLE = new Set(["neighborgroup", "pedal", "basspedal"]);
    const isKind = kind => tone => tone.kind === kind;
    const isFigure = (figure, bass = false) => tone => tone.kind === "suspension" && tone.label === figure && (tone.voice === 3) === bass;
    const GOAL_KINDS = Object.freeze([
        ["passing", "single", "Passing tones", "passing tone", "passing tones", [2, 3, 4], isKind("passing"), ["passing", "run"]],
        ["accented", "single", "Accented passing", "accented passing tone", "accented passing tones", [1, 2], tone => tone.kind === "passing" && tone.accented, ["accented"]],
        ["neighbor", "single", "Neighbors", "neighboring tone", "neighboring tones", [1, 2], isKind("neighbor"), ["neighbor"]],
        ["appoggiatura", "single", "Appoggiaturas", "appoggiatura", "appoggiaturas", [1, 2], isKind("appoggiatura"), ["appoggiatura"]],
        ["escape", "single", "Escape tones", "escape tone", "escape tones", [1], isKind("escape"), ["escape"]],
        ["neighborgroup", "single", "Neighbor groups", "neighbor group", "neighbor groups", [1], isKind("neighborGroup"), ["group"]],
        ["suspension", "held", "Suspensions", "suspension", "suspensions", [1, 2], isKind("suspension"), ["suspension"]],
        ["sus43", "held", `4${DASH}3`, `suspension (4${DASH}3)`, `suspensions (4${DASH}3)`, [1], isFigure(`4${DASH}3`), ["suspension"], "upper"],
        ["sus76", "held", `7${DASH}6`, `suspension (7${DASH}6)`, `suspensions (7${DASH}6)`, [1], isFigure(`7${DASH}6`), ["suspension"], "upper"],
        ["sus98", "held", `9${DASH}8`, `suspension (9${DASH}8)`, `suspensions (9${DASH}8)`, [1], isFigure(`9${DASH}8`), ["suspension"], "upper"],
        ["sus23", "held", `2${DASH}3 in the bass`, `bass suspension (2${DASH}3)`, `bass suspensions (2${DASH}3)`, [1], isFigure(`2${DASH}3`, true), ["suspension"], "bass"],
        ["retardation", "held", "Retardations", "retardation", "retardations", [1], isKind("retardation"), ["retardation"]],
        ["pedal", "held", "Pedal points", "pedal point", "pedal points", [1], isKind("pedal"), ["pedal"], "upper"],
        ["basspedal", "held", "Bass pedals", "bass pedal", "bass pedals", [1], isKind("pedal"), ["pedal"], "bass"],
        ["anticipation", "single", "Anticipations", "anticipation", "anticipations", [1], isKind("anticipation"), ["anticipation"]],
        ["twopassing", "double", "Passing tones", "pair of passing tones", "pairs of passing tones", [1, 2], isKind("passing"), ["passing"], "all", true],
        ["twosuspension", "double", "Suspensions", "double suspension", "double suspensions", [1], isKind("suspension"), ["suspension"], "upper", true],
        ["twoappoggiatura", "double", "Appoggiaturas", "double appoggiatura", "double appoggiaturas", [1], isKind("appoggiatura"), ["appoggiatura"], "all", true]
    ].map(([id, group, label, one, many, counts, is, moves, on = "all", pair = false]) => Object.freeze({ id, group, label, one, many, counts: Object.freeze(counts), is, moves: Object.freeze(moves), on, pair, whole: GOALS_WHOLE.has(id), rare: GOALS_RARE.has(id) })));
    // Whether a voice is one a kind's tones are in: any, the upper three, the bass.
    const goalVoice = (on, voice) => on === "all" || (on === "bass") === (voice === 3);
    const GOAL_GROUPS = Object.freeze([["single", "Single"], ["held", "Held"], ["double", "Two voices"]].map(([id, label]) => Object.freeze({ id, label })));
    const GOALS_MAX = 3;
    const GOAL_AT = /^([a-z0-9]+):([1-9])$/;
    const goalKind = id => GOAL_KINDS.find(each => each.id === id) ?? null;
    // "3 passing tones", "a suspension", "an anticipation".
    function goalWords({ kind, count }) {
        const each = goalKind(kind);
        return count === 1 ? `${/^[aeiou]/.test(each.one) ? "an" : "a"} ${each.one}` : `${count} ${each.many}`;
    }
    // Goals as an exercise keeps them: one to three, each kind once, in GOAL_KINDS' order.
    const goalsFit = goals => Array.isArray(goals) && goals.length >= 1 && goals.length <= GOALS_MAX
        && goals.every(goal => goalKind(goal?.kind) && Number.isInteger(goal.count) && goal.count >= 1 && goal.count <= 9)
        && goals.every((goal, at) => !at || GOAL_KINDS.indexOf(goalKind(goal.kind)) > GOAL_KINDS.indexOf(goalKind(goals[at - 1].kind)));
    // Whether a form leaves a kind's voices to write: figured bass gives the bass.
    const goalSuits = (id, form) => goalKind(id)?.on !== "bass" || form !== "figured";
    // Drawn at random: one kind or two, none of the rare.
    const drawGoalKinds = (random = Math.random) => drawSome(GOAL_KINDS.filter(each => !each.rare).map(each => each.id), random);
    // An interval over the bass as figured bass writes it: a ninth stays 9,
    // an octave is 8. A suspension falling to the octave is 9-8 even inside
    // one (2.16.0: a second over the bass to a unison read 2-1).
    const figureOf = (low, high, falling = false) => {
        const i = N.interval(low, high);
        if (i.simple === 1) return i.number === 1 && !falling ? "1" : "8";
        return i.simple === 2 && (i.number > 2 || falling) ? "9" : String(i.simple);
    };

    // Four parts read chord by chord: which notes are each chord's and which
    // decorate it. A note at a chord's start that isn't in the chord is taken
    // at the note it resolves to by step inside the chord (a suspension, an
    // appoggiatura or an accented passing tone), or, held over, left out of
    // the chord (a pedal point). The chords are the numerals', or in the
    // soprano form (unless `asked`) the analysis's.
    // Returns { spans, chords, voices, tones, problems }: for each chord its
    // notes (`reps`, by voice; null for a pedal), where they are (`repAt`),
    // which voices hold a pedal (`pedal`), and each voice's last chord note
    // in it (`exits`); `tones` lists the non-chord tones
    // { voice, index, kind, label, accented, chord, onset }.
    function readFourPart(exercise, { asked: askAlways = false } = {}) {
        const spans = chordSpans(exercise.harmonicRhythm);
        // The last chord may be a Picardy third (2.16.0); each chord is read
        // in its key, a modulation's new key from its pivot on.
        const knownAt = k => (k === spans.length - 1 ? closingChords(keyAt(exercise, k)) : keyChords(keyAt(exercise, k)));
        const asked = exercise.form !== "soprano" || askAlways ? chordsOf(exercise) : null;
        const voices = N.voicesOf(exercise.score).map(voice => soundedNotes(voice.notes));
        const soundingAt = (v, time) => voices[v].find(each => each.onset <= time && time < each.end) ?? null;
        const around = (v, sounded) => {
            const at = voices[v].indexOf(sounded);
            const before = voices[v][at - 1], after = voices[v][at + 1];
            return [before?.p ? before : null, after?.p ? after : null];
        };
        const spanOf = time => spans.findIndex(span => span.onset <= time && time < spanEnd(span));
        // The note a voice's note resolves to by step inside its chord: the
        // next, or the one after a note between; a note of the chord when one is given.
        const resolutionOf = (v, sounded, span, chord = null) => {
            const at = voices[v].indexOf(sounded);
            for (const next of voices[v].slice(at + 1, at + 3)) {
                if (!next?.p || next.onset >= spanEnd(span)) return null;
                if (Math.abs(next.p.step - sounded.p.step) === 1 && (!chord || chord.pcs.includes(pcOf(next.p)))) return next;
            }
            return null;
        };
        // Held into a chord: tied over, or struck again at its start.
        const heldInto = (v, sounded, span) => {
            if (!sounded?.p) return false;
            const before = around(v, sounded)[0];
            return sounded.onset < span.onset || (sounded.onset === span.onset && Boolean(before) && before.end === span.onset && midi(before.p) === midi(sounded.p));
        };
        const chords = spans.map((span, k) => {
            const first = [0, 1, 2, 3].map(v => soundingAt(v, span.onset));
            const held = first.map((sounded, v) => heldInto(v, sounded, span));
            let chosen = first;
            let chord = asked ? asked[k] : null;
            if (chord) {
                chosen = first.map((sounded, v) => {
                    if (!sounded?.p || chord.pcs.includes(pcOf(sounded.p))) return sounded;
                    return resolutionOf(v, sounded, span, chord) ?? (held[v] ? null : sounded);
                });
            } else if (!asked) {
                // The fewest notes taken at their resolution, or left out as a
                // pedal, that make a chord of the key.
                const options = first.map((sounded, v) => {
                    const list = [sounded];
                    if (!sounded?.p) return list;
                    const resolved = resolutionOf(v, sounded, span);
                    if (resolved) list.push(resolved);
                    if (held[v]) list.push(null);
                    return list;
                });
                let best = null;
                const pick = (v, made, cost) => {
                    if (v === 4) {
                        const found = analyze(made.map(each => each?.p ?? null), keyAt(exercise, k), knownAt(k));
                        if (found && (!best || cost < best.cost)) best = { cost, made, chord: found.chord };
                        return;
                    }
                    options[v].forEach((option, at) => pick(v + 1, [...made, option], cost + (at ? 1 : 0)));
                };
                pick(0, [], 0);
                if (best) {
                    chosen = best.made;
                    chord = best.chord;
                }
            }
            const reps = chosen.map(each => each?.p ?? null);
            const pedal = chosen.map((each, v) => !each && Boolean(first[v]?.p));
            const repAt = chosen.map(each => (each ? partAt(each, Math.max(each.onset, span.onset)) : -1));
            const exits = [0, 1, 2, 3].map(v => {
                const inside = voices[v].filter(each => each.p && each.onset < spanEnd(span) && each.end > span.onset);
                const last = (chord ? inside.filter(each => chord.pcs.includes(pcOf(each.p))) : inside).at(-1) ?? chosen[v];
                return last?.p ? { p: last.p, index: partAt(last, Math.min(spanEnd(span), last.end) - 0.5) } : null;
            });
            const analysis = analyze(reps, keyAt(exercise, k), knownAt(k), pedal[3]);
            // A pivot's numeral in the key it leaves, too (2.16.0).
            const pivot = exercise.modulation?.at === k && analysis ? pivotIn(analysis.chord, exercise.score.key, exercise.modulation.how) : null;
            return { span, chord, asked: asked?.[k] ?? null, reps, repAt, pedal, exits, analysis, numeral: analysis?.numeral ?? "", pivot: pivot ?? "" };
        });

        // A pedal point: the same note held or struck again from a chord it's
        // in, through this one, to a later chord it's in.
        const pedalPoint = (v, sounded, k) => {
            const line = voices[v];
            let from = line.indexOf(sounded), to = from;
            while (from > 0 && line[from - 1].p && midi(line[from - 1].p) === midi(sounded.p)) from -= 1;
            while (to < line.length - 1 && line[to + 1].p && midi(line[to + 1].p) === midi(sounded.p)) to += 1;
            const begins = spanOf(line[from].onset), ends = spanOf(line[to].end - 0.5);
            return begins < k && ends > k && Boolean(chords[begins].chord?.pcs.includes(pcOf(sounded.p))) && Boolean(chords[ends].chord?.pcs.includes(pcOf(sounded.p)));
        };

        const found = [], problems = [];
        voices.forEach((line, v) => line.forEach(sounded => {
            if (!sounded.p) return;
            const [before, after] = around(v, sounded);
            spans.forEach((span, k) => {
                if (sounded.end <= span.onset || sounded.onset >= spanEnd(span)) return;
                const chord = chords[k].chord;
                if (!chord || chord.pcs.includes(pcOf(sounded.p))) return;
                const onset = Math.max(sounded.onset, span.onset);
                const index = partAt(sounded, onset);
                const here = [{ voice: v, index }];
                const inside = Boolean(after && after.onset < spanEnd(span));
                const stepIn = Boolean(before && Math.abs(sounded.p.step - before.p.step) === 1);
                const stepOut = Boolean(after && Math.abs(after.p.step - sounded.p.step) === 1);
                const leapIn = Boolean(before && Math.abs(sounded.p.step - before.p.step) >= 2);
                const leapOut = Boolean(after && Math.abs(after.p.step - sounded.p.step) >= 2);
                const wayIn = before ? Math.sign(sounded.p.step - before.p.step) : 0;
                const wayOut = after ? Math.sign(after.p.step - sounded.p.step) : 0;
                const returns = Boolean(before && after && midi(after.p) === midi(before.p));
                const nextChord = chords[k + 1]?.chord;
                let kind = null, resolved = null;
                if (heldInto(v, sounded, span)) {
                    // Held over: a suspension prepared in the chord before and
                    // resolved by step to a note of this one, or a pedal point.
                    const prepared = Boolean(chords[k - 1]?.chord?.pcs.includes(pcOf(sounded.p)));
                    resolved = resolutionOf(v, sounded, span, chord);
                    if (prepared && resolved) kind = resolved.p.step < sounded.p.step ? "suspension" : "retardation";
                    else if (pedalPoint(v, sounded, k)) kind = "pedal";
                    else {
                        problems.push(prepared
                            ? { level: "error", rule: "suspend", text: `The suspension in the ${VOICE_WORDS[v]} (${name(sounded.p)}) should resolve by step to a note of its chord.`, onset, at: here }
                            : { level: "error", rule: "suspend", text: `${name(sounded.p)} in the ${VOICE_WORDS[v]} is held into a chord it isn't in; a suspension is first a note of the chord before.`, onset, at: here });
                        return;
                    }
                } else if (before && midi(before.p) === midi(sounded.p) && pedalPoint(v, sounded, k)) {
                    // Struck again inside a chord, the same note as before it: still the pedal.
                    kind = "pedal";
                } else if (sounded.onset === span.onset) {
                    // On the chord's start: resolved by step to a note of the chord, inside it.
                    if (inside && stepOut && chord.pcs.includes(pcOf(after.p))) kind = stepIn && wayIn === wayOut ? "passing" : stepIn && returns ? "neighbor" : leapIn ? "appoggiatura" : null;
                } else if (after && midi(after.p) === midi(sounded.p) && after.onset === spanEnd(span) && nextChord?.pcs.includes(pcOf(sounded.p))) {
                    kind = "anticipation";
                } else if (sounded.end > spanEnd(span) && nextChord?.pcs.includes(pcOf(sounded.p))) {
                    kind = "anticipation";
                } else if (stepIn && stepOut) {
                    kind = wayIn === wayOut ? "passing" : returns ? "neighbor" : null;
                } else if (stepIn && leapOut) {
                    kind = "escape";
                } else if (leapIn && stepOut) {
                    kind = "appoggiatura";
                }
                if (!kind) {
                    problems.push({ level: "error", rule: "nonchord", text: `${name(sounded.p)} in the ${VOICE_WORDS[v]} isn't in the chord, and isn't approached and left as a non-chord tone is.`, onset, at: here });
                    return;
                }
                const accented = sounded.onset <= span.onset;
                let label = NCT_LABELS[kind];
                if ((kind === "passing" || kind === "neighbor") && accented) label = `A${label}`;
                if (kind === "suspension" || kind === "retardation") {
                    // Its figures over the bass at each moment (the bass may move
                    // meanwhile); at the resolution against a voice's note of the
                    // chord, not one passing through (2.16.0: 4-9 and 2-4 were read).
                    const chordNoteAt = (u, time) => {
                        const heard = soundingAt(u, time)?.p;
                        return heard && chord.pcs.includes(pcOf(heard)) ? heard : chords[k].reps[u] ?? heard;
                    };
                    const bassThen = soundingAt(3, onset)?.p, bassNow = chordNoteAt(3, resolved.onset);
                    // A retardation rising from a second over the bass is 2-3, not 9-3 (2.16.0).
                    const figure = (low, high) => (kind === "suspension" ? figureOf(low, high, true) : figureOf(low, high).replace(/^9$/, "2"));
                    if (v < 3 && bassThen && bassNow) label = `${figure(bassThen, sounded.p)}${DASH}${figure(bassNow, resolved.p)}`;
                    else if (v === 3) {
                        // Against the voice it's dissonant with: a second (2-3) before a fourth or seventh.
                        const uppers = [0, 1, 2].filter(u => soundingAt(u, onset)?.p);
                        const upper = [2, 4, 7].map(simple => uppers.find(u => N.interval(sounded.p, soundingAt(u, onset).p).simple === simple)).find(u => u !== undefined);
                        const later = upper === undefined ? null : chordNoteAt(upper, resolved.onset);
                        if (later) label = `${N.interval(sounded.p, soundingAt(upper, onset).p).simple}${DASH}${N.interval(resolved.p, later).simple}`;
                    }
                    // The note it resolves to isn't doubled above the bass meanwhile.
                    if (kind === "suspension" && v < 3) {
                        const doubled = [0, 1, 2].find(u => u !== v && soundingAt(u, span.onset)?.p && pcOf(soundingAt(u, span.onset).p) === pcOf(resolved.p));
                        if (doubled !== undefined) {
                            problems.push({ level: "warning", rule: "doubledres", text: `${N.pitchLetterName(resolved.p)}, where the suspension in the ${VOICE_WORDS[v]} resolves, already sounds in the ${VOICE_WORDS[doubled]}.`, onset, at: [...here, { voice: doubled, index: partAt(soundingAt(doubled, span.onset), span.onset) }] });
                        }
                    }
                }
                found.push({ voice: v, index, kind, label, accented, chord: k, onset, sounded });
            });
        }));
        // A neighbor group: an escape tone and an appoggiatura in turn, a
        // third apart on either side of the note before them, which follows.
        found.forEach((each, at) => {
            const next = found[at + 1];
            if (each.kind !== "escape" || next?.kind !== "appoggiatura" || next.voice !== each.voice) return;
            const line = voices[each.voice];
            const n = line.indexOf(each.sounded);
            if (line[n + 1] !== next.sounded) return;
            const before = line[n - 1], after = line[n + 2];
            if (!before?.p || !after?.p || midi(before.p) !== midi(after.p) || Math.abs(next.sounded.p.step - each.sounded.p.step) !== 2) return;
            if (Math.sign(each.sounded.p.step - before.p.step) === Math.sign(next.sounded.p.step - before.p.step)) return;
            for (const tone of [each, next]) {
                tone.kind = "neighborGroup";
                tone.label = NCT_LABELS.neighborGroup;
            }
        });
        const tones = Object.freeze(found.map(({ sounded, ...tone }) => Object.freeze(tone)));
        return { spans, chords, voices, tones, problems };
    }

    // The non-chord tones of a four-part exercise, for labels over the staff.
    const nonChordTones = exercise => (exercise?.kind === "fourpart" ? readFourPart(exercise).tones : Object.freeze([]));

    // Each of an exercise's goals with how many of its tones the voices
    // written have (`found`) and whether that's enough (`met`).
    function goalProgress(exercise, tones = null) {
        if (exercise?.kind !== "fourpart" || !exercise.goals) return Object.freeze([]);
        const written = (tones ?? readFourPart(exercise).tones).filter(tone => tone.voice !== exercise.given);
        return Object.freeze(exercise.goals.map(goal => {
            const found = goalCount(goalKind(goal.kind), written);
            return Object.freeze({ ...goal, found, met: found >= goal.count });
        }));
    }
    // How many of a kind's tones there are; of a pair, the moments two voices
    // or more have one; of a whole, those that don't go on from the voice's
    // note before (or the same note, held into another chord).
    function goalCount(kind, tones) {
        const of = tones.filter(tone => kind.is(tone) && goalVoice(kind.on, tone.voice));
        if (kind.whole) return of.filter(tone => !of.some(other => other !== tone && other.voice === tone.voice && other.onset < tone.onset && tone.index - other.index <= 1 && tone.index >= other.index)).length;
        if (!kind.pair) return of.length;
        const voicesAt = new Map();
        for (const tone of of) voicesAt.set(`${tone.chord}:${tone.onset}`, (voicesAt.get(`${tone.chord}:${tone.onset}`) ?? 0) + 1);
        return [...voicesAt.values()].filter(count => count >= 2).length;
    }
    const goalsReached = exercise => goalProgress(exercise).every(goal => goal.met);

    // Four parts as drawn (2.11.0): a half note at a bar's start, tied to its
    // pitch for the next chord, is drawn as one note, a whole note (a dotted
    // half when it's held into a quarter), when the bar has room for it
    // (2.17.0: in 3/4 only the dotted half, in 2/4 neither); unless the note held into is a
    // non-chord tone, which keeps its own head for its label. `indices` lists,
    // by voice, the notes each drawn note stands for. Null but for four parts.
    function drawnFourPart(exercise) {
        if (exercise?.kind !== "fourpart") return null;
        const labeled = new Set(nonChordTones(exercise).map(tone => `${tone.voice}:${tone.index}`));
        const size = N.barLength(exercise.score.meter);
        const indices = [];
        let voice = 0;
        const staves = exercise.score.staves.map(staff => ({
            clef: staff.clef,
            voices: staff.voices.map(each => {
                const v = voice++;
                const notes = [];
                const map = [];
                const timed = N.timed(each.notes);
                for (let at = 0; at < timed.length; at++) {
                    const { note, onset } = timed[at];
                    const next = timed[at + 1]?.note;
                    const holds = note.p && note.tie && codeOf(note) === "h" && onset % size === 0 && next?.p && midi(next.p) === midi(note.p)
                        && (codeOf(next) === "h" || codeOf(next) === "q") && codeLength(codeOf(next)) + 4 <= size && !labeled.has(`${v}:${at + 1}`);
                    if (holds) {
                        notes.push({ ...note, d: codeOf(next) === "h" ? "w" : "h", dot: codeOf(next) === "q", tie: next.tie });
                        map.push([at, at + 1]);
                        at++;
                    } else {
                        notes.push(note);
                        map.push([at]);
                    }
                }
                indices.push(map);
                return { name: each.name, notes };
            })
        }));
        return { score: { ...exercise.score, staves }, indices };
    }

    function checkFourPart(exercise) {
        const { score } = exercise;
        const list = [];
        // Each problem's bar, by the meter's (2.17.0).
        const size = N.barLength(score.meter);
        const flag = (level, rule, text, onset, at) => problem(list, level, rule, text, onset, at, size);
        const reading = readFourPart(exercise);
        const timed = N.voicesOf(score).map(voice => N.timed(voice.notes));
        const unwritten = timed.reduce((sum, entries) => sum + entries.filter(entry => !entry.note.p).length, 0);
        if (unwritten) flag("info", "unfinished", `${unwritten} ${unwritten === 1 ? "note" : "notes"} still to write.`, null, []);
        const at = (voice, index) => ({ voice, index });
        // Each chord's key's roles (2.16.0: a modulation's new key from its pivot on).
        const roles = [score.key, exercise.modulation?.key].filter(Boolean).map(keyRoles);
        const rolesAt = k => roles[exercise.modulation && k >= exercise.modulation.at ? 1 : 0];
        // Into an enharmonic pivot, the notes as the key left spells them (2.16.0).
        const enharmonic = enharmonicPivot(exercise), pivotSpan = enharmonic ? reading.spans[enharmonic.at] : null;
        const into = (before, sounded) => (pivotSpan && before.onset < pivotSpan.onset && sounded.onset >= pivotSpan.onset && sounded.onset < spanEnd(pivotSpan) ? respelledAs(sounded.p, enharmonic.chord) : sounded.p);
        const bach = styleOf(exercise) === "bach";
        const entryAt = (v, time) => timed[v].find(entry => entry.onset <= time && time < entry.onset + entry.length) ?? null;

        // Every note in its voice's range.
        timed.forEach((entries, v) => entries.forEach(entry => {
            if (!entry.note.p || entry.held) return;
            const [low, high] = RANGES[v];
            if (midi(entry.note.p) < low || midi(entry.note.p) > high) flag("error", "voiceRange", `The ${VOICE_WORDS[v]} is out of its range (${name(N.pitchFromMidi(low, 0))}${DASH}${name(N.pitchFromMidi(high, 0))}).`, entry.onset, [at(v, entry.index)]);
        }));

        // No voice above the one over it, at any moment (once a chord).
        const moments = [...new Set(timed.flatMap(entries => entries.map(entry => entry.onset)))].sort((a, b) => a - b);
        const crossed = new Set();
        for (const time of moments) {
            const k = reading.spans.findIndex(span => span.onset <= time && time < spanEnd(span));
            for (let v = 0; v < 3; v++) {
                const upper = entryAt(v, time), lower = entryAt(v + 1, time);
                if (!upper?.note.p || !lower?.note.p || crossed.has(`${v}:${k}`) || midi(upper.note.p) >= midi(lower.note.p)) continue;
                crossed.add(`${v}:${k}`);
                flag("error", "crossing", `The ${VOICE_WORDS[v + 1]} is above the ${VOICE_WORDS[v]}.`, time, [at(v, upper.index), at(v + 1, lower.index)]);
            }
        }

        // Each chord: its spacing, the chord asked for (or a chord of the key), its bass.
        reading.chords.forEach(({ span, asked, reps: slot, repAt, pedal, analysis }, k) => {
            const onset = span.onset;
            const { leadingPc, dominant } = rolesAt(k);
            const here = v => at(v, repAt[v]);
            for (let v = 0; v < 3; v++) {
                const upper = slot[v], lower = slot[v + 1];
                if (!upper || !lower) continue;
                const apart = midi(upper) - midi(lower);
                if (v < 2 && apart > 12) flag("error", "spacing", `The ${VOICE_WORDS[v]} and ${VOICE_WORDS[v + 1]} are more than an octave apart.`, onset, [here(v), here(v + 1)]);
                // Kostka and Payne set no limit between tenor and bass; Bach's chorales keep them within a twelfth.
                if (v === 2 && apart > 19 && bach) flag("warning", "bassSpacing", "The tenor and bass are more than a twelfth apart.", onset, [here(2), here(3)]);
            }
            // A pedal point is left out of the chord over it (and so is the bass's figure).
            if (!slot.every((p, v) => p || pedal[v])) return;
            const pcs = slot.map(p => (p ? pcOf(p) : null));
            const present = pcs.filter(pc => pc !== null);
            const all = slot.map((_, v) => here(v)).filter((_, v) => slot[v]);
            if (dominant(asked ?? analysis?.chord) && present.filter(pc => pc === leadingPc).length > 1) flag("error", "doubled", "The leading tone is doubled.", onset, slot.map((_, v) => here(v)).filter((_, v) => pcs[v] === leadingPc));
            // A secondary's leading tone isn't doubled either (2.16.0).
            const chordHere = asked ?? analysis?.chord ?? null;
            const toneName = pc => {
                const tone = chordHere.tones.find(each => modulo(N.NATURAL[each.letter] + each.alter, 12) === pc);
                return N.pitchLetterName(N.pitch(tone.letter, tone.alter));
            };
            if (chordHere?.leadingPc != null && present.filter(pc => pc === chordHere.leadingPc).length > 1) {
                flag("error", "doubled", `The leading tone of ${numeralText(chordHere.numeral)} (${toneName(chordHere.leadingPc)}) is doubled.`, onset, slot.map((_, v) => here(v)).filter((_, v) => pcs[v] === chordHere.leadingPc));
            }
            // Nor an augmented sixth's ♭6 or ♯4 (2.16.0), which each move to the fifth.
            if (chordHere?.aug) {
                for (const pc of chordHere.pcs.slice(0, 2)) {
                    if (present.filter(each => each === pc).length > 1) flag("error", "doubled", `${toneName(pc)} in ${numeralText(chordHere.numeral)} is doubled; it moves to the fifth.`, onset, slot.map((_, v) => here(v)).filter((_, v) => pcs[v] === pc));
                }
            }
            // Each note spelled as its chord has it (2.16.0): F♯ in V/V, not G♭.
            const misspelled = chordHere ? slot.map((p, v) => ({ p, v })).filter(({ p }) => p && chordHere.pcs.includes(pcOf(p)) && !chordHere.tones.some(tone => tone.letter === modulo(p.step, 7) && tone.alter === p.alter)) : [];
            if (misspelled.length && (!asked || present.every(pc => asked.pcs.includes(pc)))) {
                flag("warning", "spelling", `${misspelled.map(({ p }) => N.pitchLetterName(p)).join(", ")} here ${misspelled.length > 1 ? "are" : "is"} ${misspelled.map(({ p }) => toneName(pcOf(p))).join(", ")} in ${numeralText(chordHere.numeral)}.`, onset, misspelled.map(({ v }) => here(v)));
            }
            if (asked) {
                const fits = present.every(pc => asked.pcs.includes(pc)) && neededPcs(asked).every(pc => present.includes(pc));
                const tones = asked.tones.map(tone => N.pitchLetterName(N.pitch(tone.letter, tone.alter))).join(" ");
                if (!fits) flag("error", "chord", `Asked for ${numeralText(asked.numeral)} (${tones}).`, onset, all);
                else if (slot[3] && pcs[3] !== asked.bassPc) flag("error", "inversion", `${numeralText(asked.numeral)} needs ${N.pitchLetterName(N.pitch(asked.bass.letter, asked.bass.alter))} in the bass.`, onset, [here(3)]);
            } else if (!analysis) {
                // A root and fifth alone (2.11.0): named for the missing third. The
                // analysis finds no chord without its third, so this was never reached.
                const open = slot[3] && keyChords(keyAt(exercise, k)).some(chord => !chord.seventh && present.every(pc => chord.pcs.includes(pc)) && present.includes(chord.pcs[0]) && !present.includes(chord.pcs[1]) && pcs[3] === chord.pcs[0]);
                if (open) flag("error", "third", "The chord has no third.", onset, all);
                else flag("error", "chord", "These notes aren't a chord of the key.", onset, all);
            }
        });

        // The cadence asked for at each phrase's end (2.16.0): harmonizing a
        // soprano, the chords written; in every form, the soprano's last note.
        const notesOf = each => each.repAt.map((index, v) => (each.reps[v] ? at(v, index) : null)).filter(Boolean);
        for (const end of exercise.phrases?.ends ?? []) {
            const before = reading.chords[end.at - 1], last = reading.chords[end.at];
            const { tonicPc, rootDegree, dominant } = rolesAt(end.at);
            const minor = keyAt(exercise, end.at).mode === "minor";
            if (!before || !last) continue;
            const a = before.chord, b = last.chord;
            if (exercise.form === "soprano" && a && b) {
                const isV = chord => rootDegree(chord) === 4 && dominant(chord);
                const isTonic = chord => rootDegree(chord) === 0 && !chord.seventh;
                const made = {
                    PAC: isV(a) && a.inversion === 0 && isTonic(b) && b.inversion === 0,
                    IAC: dominant(a) && isTonic(b),
                    HC: isV(b) && !b.seventh,
                    DC: isV(a) && rootDegree(b) === 5,
                    PC: rootDegree(a) === 3 && isTonic(b)
                }[end.cadence];
                if (!made) {
                    flag("error", "cadenceAsked", CADENCE_ASKED[end.cadence](minor), last.span.onset, [...notesOf(before), ...notesOf(last)]);
                    continue;
                }
            }
            // Its soprano once its chord is known (harmonizing a soprano, once
            // the chord is written: till then a suspension reads as its note).
            // A perfect one has the tonic there; an imperfect one doesn't, or
            // has V or I inverted.
            const top = last.reps[0];
            if (!top || !a || !b || !["PAC", "IAC"].includes(end.cadence)) continue;
            const perfect = pcOf(top) === tonicPc && a.inversion === 0 && b.inversion === 0;
            if (perfect === (end.cadence === "PAC")) continue;
            flag("error", "cadenceAsked", end.cadence === "PAC" ? "A perfect authentic cadence ends with the tonic in the soprano."
                : "An imperfect authentic cadence: the soprano ends on the third or fifth, or V or I is inverted.", last.span.onset, [at(0, last.repAt[0])]);
        }

        // The chords against the meter (2.16.0), harmonizing a soprano, the one
        // form where they're chosen: none struck again on a stronger beat than
        // the one before it, and a cadential six-four on a stronger beat than its V.
        for (let k = 1; k < reading.chords.length && exercise.form === "soprano"; k++) {
            const before = reading.chords[k - 1], after = reading.chords[k];
            const a = before.chord, b = after.chord;
            if (!a || !b) continue;
            const { rootDegree, dominant } = rolesAt(k - 1);
            const weaker = beatStrength(before.span.onset, score.meter), stronger = beatStrength(after.span.onset, score.meter);
            if (sameHarmony(a, b) && stronger > weaker) flag("warning", "weakStrong", "The same chord again, from a weak beat onto a stronger one.", after.span.onset, notesOf(after));
            if (rootDegree(a) === 0 && a.inversion === 2 && !a.seventh && rootDegree(b) === 4 && b.inversion === 0 && dominant(b) && weaker <= stronger) {
                flag("warning", "sixFour", "The cadential six-four is on a beat no stronger than its V.", before.span.onset, notesOf(before));
            }
        }

        // Each line, note to note: no augmented interval, nothing wider than an octave, no seventh.
        reading.voices.forEach((line, v) => line.forEach((sounded, n) => {
            const before = line[n - 1];
            if (!sounded.p || !before?.p) return;
            const melodic = N.interval(before.p, into(before, sounded));
            const pair = [at(v, before.parts.at(-1).index), at(v, sounded.parts[0].index)];
            // A chromatic half step (F to F♯) is no augmented leap (2.16.0: it
            // was refused, so V/V's F♯ had to come in another voice than ii6's F).
            if ((melodic.quality === "A" || melodic.quality === "AA") && melodic.number !== 1) flag("error", "augmented", `An augmented ${intervalWord(melodic)} in the ${VOICE_WORDS[v]}.`, sounded.onset, pair);
            else if (melodic.number > 8 || melodic.simple === 7) flag("error", "leap", `A leap of ${melodic.name} in the ${VOICE_WORDS[v]}.`, sounded.onset, pair);
        }));

        // From each chord to the next, chord note to chord note.
        for (let k = 1; k < reading.chords.length; k++) {
            const before = reading.chords[k - 1], after = reading.chords[k];
            const b = after.reps, onset = after.span.onset;
            // Read in the first chord's key: at a pivot, the key it leaves.
            const { leadingPc, rootDegree, dominant, resolving, lowSixth } = rolesAt(k - 1);
            // Each voice from its last chord note, the one it moves on from;
            // parallels from its first too, beat to beat (2.16.0: a line
            // decorating V that rose A♯ to B was read from the F♯ it began on,
            // an octave over the bass, as octaves by contrary motion).
            const exitOf = v => (before.reps[v] ? before.exits[v] : null);
            const a = before.reps.map((p, v) => exitOf(v)?.p ?? p), struck = before.reps;
            const from = v => (exitOf(v) ? at(v, exitOf(v).index) : at(v, before.repAt[v])), to = v => at(v, after.repAt[v]);
            for (let v = 0; v < 3; v++) {
                if (!a[v] || !b[v] || !a[v + 1] || !b[v + 1]) continue;
                if (midi(b[v + 1]) > midi(a[v])) flag("warning", "overlap", `The ${VOICE_WORDS[v + 1]} moves above where the ${VOICE_WORDS[v]} was.`, onset, [to(v + 1)]);
                if (midi(b[v]) < midi(a[v + 1])) flag("warning", "overlap", `The ${VOICE_WORDS[v]} moves below where the ${VOICE_WORDS[v + 1]} was.`, onset, [to(v)]);
            }
            const closing = k === reading.chords.length - 1;
            const sameParallel = (x, u, w) => {
                const first = N.interval(x[w], x[u]), then = N.interval(b[w], b[u]);
                return consonance(then) === "perfect" && consonance(first) === "perfect" && first.simple === then.simple && motion(x[u], b[u], x[w], b[w]) === "similar";
            };
            for (let u = 0; u < 4; u++) for (let w = u + 1; w < 4; w++) {
                if (!a[u] || !a[w] || !b[u] || !b[w]) continue;
                const first = N.interval(a[w], a[u]), then = N.interval(b[w], b[u]);
                const move = motion(a[u], b[u], a[w], b[w]);
                const pair = `${VOICE_WORDS[u]} and ${VOICE_WORDS[w]}`;
                // Unequal fifths (2.11.0): a diminished fifth to a perfect one, with the bass.
                if (w === 3 && first.simple === 5 && first.quality === "d" && then.simpleName === "P5" && (move === "similar" || move === "contrary")) {
                    flag("warning", "unequal", `A diminished fifth to a perfect fifth: ${pair}.`, onset, [from(u), to(u), from(w), to(w)]);
                }
                if (sameParallel(struck, u, w)) {
                    flag("error", "parallel", `Parallel ${perfectKind(then)}: ${pair}.`, onset, [at(u, before.repAt[u]), to(u), at(w, before.repAt[w]), to(w)]);
                    continue;
                }
                if (consonance(then) !== "perfect" || consonance(first) !== "perfect" || first.simple !== then.simple) continue;
                // Bach's chorales close with octaves by contrary motion in the outer voices.
                const bachClose = bach && closing && u === 0 && w === 3 && then.simple === 1;
                if (move === "similar") flag("error", "parallel", `Parallel ${perfectKind(then)}: ${pair}.`, onset, [from(u), to(u), from(w), to(w)]);
                else if (move === "contrary" && !bachClose) flag("warning", "contrary", `${then.simple === 1 ? "Octaves" : "Fifths"} by contrary motion: ${pair}.`, onset, [to(u), to(w)]);
            }
            // Hidden fifths and octaves in the outer voices, the soprano leaping:
            // an error, but a warning when an inner voice moves against them.
            if (a[0] && a[3] && b[0] && b[3]) {
                const outer = N.interval(b[3], b[0]);
                if (consonance(outer) === "perfect" && motion(a[0], b[0], a[3], b[3]) === "similar" && Math.abs(b[0].step - a[0].step) > 1) {
                    const first = N.interval(a[3], a[0]);
                    const way = Math.sign(midi(b[0]) - midi(a[0]));
                    const against = [1, 2].some(v => a[v] && b[v] && Math.sign(midi(b[v]) - midi(a[v])) === -way);
                    if (!(consonance(first) === "perfect" && first.simple === outer.simple)) {
                        flag(against ? "warning" : "error", "hidden", against
                            ? `Hidden ${perfectKind(outer)} in the outer voices, the soprano leaping into them; an inner voice moving the other way softens them.`
                            : `Hidden ${perfectKind(outer)} in the outer voices: the soprano leaps into them.`, onset, [to(0), to(3)]);
                    }
                }
            }
            // The leading tone in an outer voice rises to the tonic; a seventh
            // falls by step. In the bass only into the tonic chord (2.6.0): a
            // bass falling from V6 to vi (C B A) is a line. Each from the
            // voice's last chord note, so a decorated one resolves too.
            const chordA = before.chord, chordB = after.chord;
            if (dominant(chordA) && resolving(chordB)) {
                for (const v of rootDegree(chordB) === 0 ? [0, 3] : [0]) {
                    const exit = before.exits[v];
                    if (exit && b[v] && pcOf(exit.p) === leadingPc && midi(b[v]) - midi(exit.p) !== 1) {
                        flag("error", "leadingTone", `The leading tone in the ${VOICE_WORDS[v]} should rise to the tonic.`, onset, [at(v, exit.index), to(v)]);
                    }
                }
            }
            // A secondary's leading tone (2.16.0) rises to its target's root, as
            // the key's does to the tonic, in the soprano and in the bass; or
            // falls chromatically to the next chord's seventh.
            if (chordA?.leadingPc != null && chordB && chordB.pcs[0] === chordA.goalPc) {
                for (const v of [0, 3]) {
                    const exit = before.exits[v];
                    if (exit && b[v] && pcOf(exit.p) === chordA.leadingPc && !leadingToneGoes(chordB, exit.p, b[v])) {
                        flag("error", "secondaryTone", `The leading tone of ${numeralText(chordA.numeral)} (${N.pitchLetterName(exit.p)}) in the ${VOICE_WORDS[v]} should rise to ${N.pitchLetterName(N.pitch(chordB.tones[0].letter, chordB.tones[0].alter))}.`, onset, [at(v, exit.index), to(v)]);
                    }
                }
            }
            // A modulation by a common tone keeps it in one voice (2.16.0).
            if (exercise.modulation?.how === "common" && k === exercise.modulation.at && before.chord && after.chord && a.every(Boolean) && b.every(Boolean)) {
                const shared = before.chord.pcs.filter(pc => after.chord.pcs.includes(pc));
                const held = [0, 1, 2, 3].some(v => shared.includes(pcOf(a[v])) && midi(a[v]) === midi(b[v]));
                const tone = a.find(p => shared.includes(pcOf(p)));
                if (shared.length && !held) flag("warning", "heldTone", `The common tone${tone ? `, ${N.pitchLetterName(tone)},` : ""} should be kept in one voice into the new key.`, onset, [0, 1, 2, 3].map(to));
            }
            // A note altered in another voice than the one that had it (2.16.0).
            // Into an enharmonic pivot, as the key left hears it (A, then A♭ written G♯).
            const heard = enharmonic?.at === k ? b.map(each => respelledAs(each, enharmonic.chord)) : b;
            for (const [u, w] of crossRelations(struck, heard)) {
                const written = N.pitchLetterName(heard[w]) === N.pitchLetterName(b[w]) ? "" : ` written ${N.pitchLetterName(b[w])}`;
                flag("warning", "crossRelation", `A cross relation: ${N.pitchLetterName(struck[u])} in the ${VOICE_WORDS[u]}, then ${N.pitchLetterName(heard[w])}${written} in the ${VOICE_WORDS[w]}. Keep the change in one voice.`, onset, [at(u, before.repAt[u]), to(w)]);
            }
            // An augmented sixth opens out to the fifth (2.16.0): ♭6 falls a half
            // step, ♯4 rises one; and a Neapolitan's ♭2 falls, to the tonic or
            // a diminished third to the leading tone.
            if (chordA?.aug && chordB?.pcs.includes(modulo(chordA.pcs[2] + 7, 12))) {
                for (let v = 0; v < 4; v++) {
                    const exit = before.exits[v];
                    if (!exit || !b[v]) continue;
                    const pc = pcOf(exit.p), move = midi(b[v]) - midi(exit.p);
                    if ((pc === chordA.pcs[0] && move !== -1) || (pc === chordA.pcs[1] && move !== 1)) {
                        flag("error", "augmentedSixth", `${N.pitchLetterName(exit.p)} in the ${VOICE_WORDS[v]} should ${pc === chordA.pcs[0] ? "fall" : "rise"} a half step to the fifth.`, onset, [at(v, exit.index), to(v)]);
                    }
                }
            }
            if (chordA && familyOf(chordA.numeral, keyAt(exercise, k - 1).mode) === "neapolitan") {
                for (let v = 0; v < 4; v++) {
                    const exit = before.exits[v];
                    if (exit && b[v] && pcOf(exit.p) === chordA.pcs[0] && !neapolitanFalls(exit.p, b[v])) flag("warning", "neapolitan", `The Neapolitan's ${N.pitchLetterName(exit.p)} in the ${VOICE_WORDS[v]} should fall, to the tonic or the leading tone.`, onset, [at(v, exit.index), to(v)]);
                }
            }
            // A common-tone diminished seventh's notes but the tonic move by
            // step; an augmented fifth (V+'s D♯ in C) rises a half step (2.16.0).
            if (chordA?.ct) {
                for (let v = 0; v < 4; v++) {
                    const exit = before.exits[v];
                    if (exit && b[v] && pcOf(exit.p) !== chordA.pcs[0] && !byStep(exit.p, b[v])) flag("warning", "commonTone", `${N.pitchLetterName(exit.p)} in the ${VOICE_WORDS[v]} should move by step, as a neighbor to the chord after.`, onset, [at(v, exit.index), to(v)]);
                }
            }
            if (chordA?.quality === "+" && !chordA.lower) {
                for (let v = 0; v < 4; v++) {
                    const exit = before.exits[v];
                    if (exit && b[v] && pcOf(exit.p) === chordA.pcs[2] && midi(b[v]) - midi(exit.p) !== 1) flag("warning", "raisedFifth", `The augmented fifth (${N.pitchLetterName(exit.p)}) in the ${VOICE_WORDS[v]} should rise a half step.`, onset, [at(v, exit.index), to(v)]);
                }
            }
            // A lowered sixth falls to the fifth, or is kept (2.16.0).
            for (let v = 0; v < 4; v++) {
                const exit = before.exits[v];
                if (exit && sixthAstray(exit.p, b[v], v, lowSixth)) flag("warning", "borrowedSixth", `The lowered sixth (${N.pitchLetterName(exit.p)}) in the ${VOICE_WORDS[v]} should fall a half step or be kept.`, onset, [at(v, exit.index), to(v)]);
            }
            if (chordA?.seventh) {
                // V4/3 to I6 (2.11.0): the seventh may rise a step to the fifth of
                // I6 when it moves in parallel tenths with the bass, as both styles allow.
                const risingInV43 = (v, exit) => a[3] && b[3] && dominant(chordA) && pcOf(a[3]) === chordA.pcs[2]
                    && chordB && rootDegree(chordB) === 0 && pcOf(b[3]) === chordB.pcs[1]
                    && b[v].step - exit.p.step === 1 && b[3].step - a[3].step === 1
                    && N.interval(a[3], exit.p).simple === 3 && N.interval(b[3], b[v]).simple === 3;
                for (let v = 0; v < 4; v++) {
                    const exit = before.exits[v];
                    if (!exit || !b[v] || pcOf(exit.p) !== chordA.pcs[3]) continue;
                    const fall = exit.p.step - b[v].step;
                    const kept = midi(exit.p) === midi(b[v]);
                    if (!(fall === 1 && midi(exit.p) - midi(b[v]) <= 2) && !kept && !risingInV43(v, exit)) flag("error", "seventh", `The seventh (${N.pitchLetterName(exit.p)}) in the ${VOICE_WORDS[v]} should fall by step.`, onset, [at(v, exit.index), to(v)]);
                }
            }
        }

        // Parallels as heard, moment to moment: a passing tone can make them too.
        for (let m = 1; m < moments.length; m++) {
            const a = [0, 1, 2, 3].map(v => entryAt(v, moments[m - 1])), b = [0, 1, 2, 3].map(v => entryAt(v, moments[m]));
            for (let u = 0; u < 4; u++) for (let w = u + 1; w < 4; w++) {
                if (![a[u], a[w], b[u], b[w]].every(entry => entry?.note.p)) continue;
                const first = N.interval(a[w].note.p, a[u].note.p), then = N.interval(b[w].note.p, b[u].note.p);
                if (consonance(then) !== "perfect" || consonance(first) !== "perfect" || first.simple !== then.simple) continue;
                if (motion(a[u].note.p, b[u].note.p, a[w].note.p, b[w].note.p) !== "similar") continue;
                flag("error", "parallel", `Parallel ${perfectKind(then)}: ${VOICE_WORDS[u]} and ${VOICE_WORDS[w]}.`, moments[m], [at(u, a[u].index), at(u, b[u].index), at(w, a[w].index), at(w, b[w].index)]);
            }
        }

        // The non-chord tones.
        for (const each of reading.problems) flag(each.level, each.rule, each.text, each.onset, each.at);
        // Once each: chord to chord and moment to moment can find the same parallels.
        const seen = new Set();
        return sortProblems(list.filter(each => {
            const id = `${each.rule}|${each.text}|${each.bar}|${JSON.stringify(each.at)}`;
            return !seen.has(id) && seen.add(id);
        }));
    }

    const check = exercise => (exercise.kind === "species" ? checkSpecies(exercise) : exercise.kind === "cantus" ? checkCantus(exercise)
        : exercise.kind === "melody" ? checkMelody(exercise) : checkGoals(exercise, checkFourPart(exercise)));

    // The goals asked for (2.16.0), once every note is written: one problem
    // for each not met. Here, not in checkFourPart, whose answers to an
    // exercise are made before its goals' tones are added.
    function checkGoals(exercise, list) {
        if (!exercise.goals || list.some(each => each.rule === "unfinished")) return list;
        const missed = goalProgress(exercise).filter(goal => !goal.met);
        if (!missed.length) return list;
        return [...list, ...missed.map(goal => Object.freeze({ level: "error", rule: "goals", text: `Asked for ${goalWords(goal)}; the answer has ${goal.found || "none"}.`, bar: 0, at: Object.freeze([]) }))];
    }

    // Under the staff: in species, each counterpoint note's interval with the
    // cantus (8, 6, 3); in a cantus firmus, each note's degree (♯7 raised);
    // in four parts, each chord's numeral and figures.
    function analysisLine(exercise) {
        const { score } = exercise;
        if (exercise.kind === "cantus" || exercise.kind === "melody") {
            return N.timed(N.voicesOf(score)[0].notes).map(entry => {
                const p = entry.note.p;
                if (!p) return { onset: entry.onset, text: "" };
                const change = p.alter - N.keyAlter(modulo(p.step, 7), score.key.fifths);
                return { onset: entry.onset, text: `${change ? SIGN[String(Math.max(-2, Math.min(2, change)))] : ""}${degreeOf(score.key, p) + 1}` };
            });
        }
        if (exercise.kind === "species") {
            const voices = N.voicesOf(score);
            const cp = N.timed(voices[1 - exercise.given].notes);
            const cf = N.timed(voices[exercise.given].notes);
            const cantusAt = time => cf.find(each => each.onset <= time && time < each.onset + each.length);
            return cp.map((entry, at) => {
                const under = cantusAt(entry.onset);
                // A tied note again where the cantus moves under it (2.16.0: a
                // suspension's dissonance, the 7 of 7-6, went unmarked).
                if (!entry.note.p || !under || (entry.held && cantusAt(cp[at - 1].onset) === under)) return { onset: entry.onset, text: "" };
                const i = N.interval(under.note.p, entry.note.p);
                return { onset: entry.onset, text: String(i.number > 9 ? i.simple + (i.simple === 1 ? 7 : 0) : i.number) };
            });
        }
        // Each chord's own notes (2.11.0): a suspension read at its resolution.
        // A modulation's chords from the pivot on in a second row (2.16.0),
        // the new key named before them, the pivot's old numeral over its new.
        const change = exercise.modulation;
        return readFourPart(exercise).chords.flatMap((each, k) => {
            const entry = { onset: each.span.onset, text: each.numeral, parts: each.numeral ? numeralParts(each.numeral) : null, row: change && k >= change.at ? 1 : 0, key: change && k === change.at && each.numeral ? keyLabel(change.key) : "" };
            return each.pivot ? [{ onset: entry.onset, text: each.pivot, parts: numeralParts(each.pivot), row: 0, key: "" }, entry] : [entry];
        });
    }

    // ---- Exercises as kept (data\counterpoint, a file each):
    //   Maestro exercise 1
    //   <title>
    //   kind <species|fourpart|cantus> <1-5 | numerals|figured|soprano | -> <below|above|->
    //   key <fifths> <mode>
    //   style <renaissance|bach>        (2.11.0; only when not the kind's first style)
    //   meter <3/4|2/4>                 (2.17.0; four parts not in 4/4)
    //   numerals <I IV V7 I>            (four-part only)
    //   rhythm <h h q q w>              (2.16.0; four parts, each chord's length, only when not a half note each)
    //   phrases <phrase|parallel|contrasting> <7:HC 14:PAC>   (2.16.0; four parts made as a phrase or period: each phrase's last chord, by number, and its cadence)
    //   modulation <pivot> <fifths> <mode> [direct|common]   (2.16.0; four parts that modulate: the pivot chord's number, from which the numerals are the new key's, and the key; without a pivot, the new key's first chord and how it's reached)
    //   goals <passing:3 sus43:1>       (2.16.0; four parts: kinds of non-chord tones asked for, and how many)
    //   voice <staff 1|2> <clef> <given|written> <name> <notes>   (one for a cantus firmus)
    // Fields are separated by tabs. A note is its step, an alteration (+1, -2),
    // its duration (w, h, q, e), "." if dotted and "~" if tied: 28h, 29+1q~, 33-1w.
    // A rest is r and its duration.

    const HEADER = "Maestro exercise 1";
    const ID = /^[a-z0-9]{1,40}$/;
    const NOTE_TOKEN = /^(r|(\d{1,2})([+-][12])?)([whqestf])(\.?)(~?)$/;

    function noteToken(note) {
        const pitchPart = note.p ? `${note.p.step}${note.p.alter > 0 ? `+${note.p.alter}` : note.p.alter < 0 ? note.p.alter : ""}` : "r";
        return `${pitchPart}${note.d}${note.dot ? "." : ""}${note.tie && note.p ? "~" : ""}`;
    }

    function readNote(token) {
        const match = NOTE_TOKEN.exec(token);
        if (!match) return null;
        const p = match[1] === "r" ? null : N.pitch(Number(match[2]), Number(match[3] ?? 0));
        if (p && !N.isPitch(p)) return null;
        return { p, d: match[4], dot: match[5] === ".", tie: match[6] === "~" };
    }

    const cleanTitle = text => [...String(text ?? "").replace(/[\u0000-\u001F\u007F]/g, " ").replace(/\s+/g, " ").trim()].slice(0, N.TITLE_MAX).join("").trim();

    function exerciseText(exercise) {
        const { score } = exercise;
        const lines = [HEADER, cleanTitle(exercise.title) || "Untitled"];
        const kindOf = { species: String(exercise.species), fourpart: exercise.form, cantus: "-", melody: exercise.instrument }[exercise.kind];
        lines.push(["kind", exercise.kind, kindOf, exercise.kind === "species" ? (exercise.cantusBelow ? "below" : "above") : "-"].join("\t"));
        lines.push(["key", String(score.key.fifths), score.key.mode].join("\t"));
        // An exercise in its kind's first style says nothing, so 2.10.0 still opens it.
        const style = styleOf(exercise);
        if (style && style !== stylesOf(exercise.kind)[0].id) lines.push(["style", style].join("\t"));
        // A meter other than 4/4 (2.17.0), which 2.16.0 doesn't open.
        if (["fourpart", "melody"].includes(exercise.kind) && meterName(score.meter) !== "4/4") lines.push(["meter", meterName(score.meter)].join("\t"));
        if (exercise.kind === "fourpart") lines.push(["numerals", exercise.numerals.join(" ")].join("\t"));
        // Chords a half note each say nothing, so 2.15.0 still opens the exercise.
        if (exercise.kind === "fourpart" && exercise.harmonicRhythm.join(" ") !== chordRhythm(exercise.numerals.length, score.meter).join(" ")) lines.push(["rhythm", exercise.harmonicRhythm.join(" ")].join("\t"));
        if (exercise.kind === "fourpart" && exercise.phrases) lines.push(["phrases", exercise.phrases.form, exercise.phrases.ends.map(end => `${end.at + 1}:${end.cadence}`).join(" ")].join("\t"));
        // A modulation (2.16.0): the pivot's number and the new key.
        if (exercise.kind === "fourpart" && exercise.modulation) lines.push(["modulation", String(exercise.modulation.at + 1), String(exercise.modulation.key.fifths), exercise.modulation.key.mode, ...(exercise.modulation.how === "pivot" ? [] : [exercise.modulation.how])].join("\t"));
        // Its goals (2.16.0): passing:3 suspension:1.
        if (exercise.kind === "fourpart" && exercise.goals) lines.push(["goals", exercise.goals.map(goal => `${goal.kind}:${goal.count}`).join(" ")].join("\t"));
        let index = 0;
        score.staves.forEach((staff, staffIndex) => staff.voices.forEach(voice => {
            lines.push(["voice", String(staffIndex + 1), staff.clef, index === exercise.given ? "given" : "written", cleanTitle(voice.name).replace(/\t/g, " ") || "Voice", voice.notes.map(noteToken).join(" ")].join("\t"));
            index += 1;
        }));
        return `${lines.join("\n")}\n`;
    }

    // An exercise read back, or null if anything in it is out of place.
    function readExercise(text) {
        const lines = String(text ?? "").replace(/\r\n/g, "\n").replace(/\n$/, "").split("\n");
        if (lines[0] !== HEADER || lines.length < 5 || lines.length > 15) return null;
        const title = cleanTitle(lines[1]);
        const kind = lines[2].split("\t");
        const keyLine = lines[3].split("\t");
        if (kind[0] !== "kind" || keyLine[0] !== "key" || keyLine.length !== 3) return null;
        const fifths = Number(keyLine[1]);
        const key = { fifths, mode: keyLine[2] };
        let numerals = [];
        let lengths = [];
        let phrases = null;
        let modulation = null;
        let goals = null;
        let at = 4;
        let style = null;
        if (lines[at]?.startsWith("style\t")) {
            const line = lines[at++].split("\t");
            const list = stylesOf(kind[1]);
            if (line.length !== 2 || !list || !list.slice(1).some(each => each.id === line[1])) return null;
            style = line[1];
        }
        let meter = METER;
        if (["fourpart", "melody"].includes(kind[1]) && lines[at]?.startsWith("meter\t")) {
            const line = lines[at++].split("\t");
            meter = line.length === 2 && line[1] !== "4/4" ? exerciseMeter(line[1]) : null;
            if (!meter) return null;
        }
        if (kind[1] === "fourpart") {
            const line = lines[at++]?.split("\t");
            if (!line || line[0] !== "numerals" || line.length !== 2) return null;
            numerals = line[1].split(" ").filter(Boolean);
            if (numerals.length < 2 || numerals.length > 32 || numerals.some(text => !NUMERAL.test(text) && !AUGMENTED.test(text) && !COMMON_TONE.test(text))) return null;
            const plain = chordRhythm(numerals.length, meter);
            lengths = plain;
            if (lines[at]?.startsWith("rhythm\t")) {
                const row = lines[at++].split("\t");
                lengths = row.length === 2 ? row[1].split(" ") : null;
                if (!rhythmFits(lengths, numerals.length, meter) || lengths.join(" ") === plain.join(" ")) return null;
            }
            if (lines[at]?.startsWith("phrases\t")) {
                const row = lines[at++].split("\t");
                const ends = row.length === 3 ? row[2].split(" ").map(text => CADENCE_AT.exec(text)) : [null];
                if (ends.some(match => !match)) return null;
                phrases = Object.freeze({ form: row[1], ends: Object.freeze(ends.map(match => Object.freeze({ at: Number(match[1]) - 1, cadence: match[2] }))) });
                if (!phrasesFit(phrases, numerals.length)) return null;
            }
            if (lines[at]?.startsWith("modulation\t")) {
                const row = lines[at++].split("\t");
                if (![4, 5].includes(row.length) || !/^[0-9]{1,2}$/.test(row[1]) || !/^-?[0-9]$/.test(row[2]) || (row.length === 5 && !["direct", "common", "enharmonic"].includes(row[4]))) return null;
                modulation = Object.freeze({ at: Number(row[1]) - 1, key: Object.freeze({ fifths: Number(row[2]), mode: row[3] }), how: row[4] ?? "pivot" });
                if (!modulationFits(modulation, numerals.length, key)) return null;
            }
            if (lines[at]?.startsWith("goals\t")) {
                const row = lines[at++].split("\t");
                const found = row.length === 2 ? row[1].split(" ").map(text => GOAL_AT.exec(text)) : [null];
                if (found.some(match => !match)) return null;
                goals = Object.freeze(found.map(match => Object.freeze({ kind: match[1], count: Number(match[2]) })));
                if (!goalsFit(goals)) return null;
            }
        }
        const staves = [];
        let given = -1;
        let voiceIndex = 0;
        for (const line of lines.slice(at)) {
            const parts = line.split("\t");
            if (parts.length !== 6 || parts[0] !== "voice" || !["1", "2"].includes(parts[1]) || !STAFF_CLEFS.includes(parts[2]) || !["given", "written"].includes(parts[3])) return null;
            const notes = parts[5] ? parts[5].split(" ").map(readNote) : [];
            if (notes.some(note => !note)) return null;
            const staffIndex = Number(parts[1]) - 1;
            if (staffIndex > staves.length) return null;
            staves[staffIndex] ??= { clef: parts[2], voices: [] };
            if (staves[staffIndex].clef !== parts[2]) return null;
            staves[staffIndex].voices.push({ name: parts[4], notes });
            if (parts[3] === "given") {
                if (given >= 0) return null;
                given = voiceIndex;
            }
            voiceIndex += 1;
        }
        const score = N.cleanScore({ title, key, meter, staves });
        if (!score) return null;
        const count = N.voicesOf(score).length;
        // Sixteenths and shorter, and a dotted eighth, are a melody's alone (2.6.0).
        if (kind[1] !== "melody" && N.voicesOf(score).some(voice => voice.notes.some(note => !SPECIES_CODES.includes(note.d + (note.dot ? "." : ""))))) return null;
        if (kind[1] === "species") {
            const species = Number(kind[2]);
            if (!Number.isInteger(species) || species < 1 || species > 5 || !["below", "above"].includes(kind[3]) || count !== 2 || given !== (kind[3] === "below" ? 1 : 0)) return null;
            return withStyle(Object.freeze({ kind: "species", species, cantusBelow: kind[3] === "below", title, given, numerals: Object.freeze([]), score }), style);
        }
        if (kind[1] === "fourpart") {
            if (!FORMS.includes(kind[2]) || count !== 4 || !["major", "minor"].includes(key.mode)) return null;
            const wantGiven = { numerals: -1, figured: 3, soprano: 0 }[kind[2]];
            if (given !== wantGiven || numerals.some((text, k) => !chordFromNumeral(text, keyFor(key, modulation, k)))) return null;
            if (!N.voicesOf(score).every(voice => fitsChords(voice.notes, lengths))) return null;
            return withStyle(Object.freeze({ kind: "fourpart", form: kind[2], title, given, numerals: Object.freeze(numerals), harmonicRhythm: Object.freeze(lengths), phrases, modulation, goals, score }), style);
        }
        if (kind[1] === "melody") {
            if (!melodyInstrument(kind[2]) || kind[3] !== "-" || count !== 1 || given !== -1 || !CANTUS_MODES.includes(key.mode)) return null;
            const notes = N.voicesOf(score)[0].notes;
            if (!notes.length || N.bars(notes, meter).bars.length > MELODY_BARS.max) return null;
            return Object.freeze({ kind: "melody", instrument: kind[2], title, given: -1, numerals: Object.freeze([]), score });
        }
        if (kind[1] === "cantus") {
            const notes = count === 1 ? N.voicesOf(score)[0].notes : [];
            if (kind[2] !== "-" || kind[3] !== "-" || count !== 1 || given !== -1 || !CANTUS_MODES.includes(key.mode)) return null;
            if (notes.length < CANTUS_LENGTH.min || notes.length > CANTUS_LENGTH.max || notes.some(note => note.d !== "w" || note.dot || note.tie)) return null;
            return Object.freeze({ kind: "cantus", title, given: -1, numerals: Object.freeze([]), score });
        }
        return null;
    }

    // A written note set: a counterpoint or four-part voice's note at an index
    // given a pitch (or cleared), its rhythm kept. Ties follow for suspensions.
    function setNote(exercise, voice, index, p) {
        if (voice === exercise.given || voice < 0) return exercise;
        const voices = N.voicesOf(exercise.score);
        const notes = voices[voice]?.notes;
        if (!notes || index < 0 || index >= notes.length) return exercise;
        let changed = notes.map((note, at) => (at === index ? { ...note, p: p ?? null, tie: false } : note));
        if (exercise.kind !== "cantus") changed = mendTies(exercise, changed);
        return withVoiceNotes(exercise, voice, changed);
    }

    // ---- Rhythm, bar by bar and note by note: the fifth species' line and
    // a melody's (2.6.0). Times are in eighths, as everywhere here.

    // The fifth species' bar rhythms, offered to choose from, and a
    // melody's in 4/4; in 3/4 and 2/4 (2.17.0), a melody's own.
    const FIFTH_BARS = Object.freeze(["w", "h h", "h q q", "q q h", "q q q q", "h. q", "q e e h", "q e e q q", "h q e e"].map(text => Object.freeze(text.split(" "))));
    const BAR_RHYTHMS = Object.freeze({
        4: FIFTH_BARS,
        3: Object.freeze(["h.", "h q", "q h", "q q q", "q. e q", "q e e q", "e e q q"].map(text => Object.freeze(text.split(" ")))),
        2: Object.freeze(["h", "q q", "q. e", "q e e", "e e q", "e e e e"].map(text => Object.freeze(text.split(" "))))
    });
    const barRhythms = exercise => BAR_RHYTHMS[exercise.score.meter.beats] ?? FIFTH_BARS;
    // The lengths a note may have, and where each may start in the bar: a
    // whole at its start, a half or a quarter on a beat (a half on the second
    // beat is a syncopation, q h q), an eighth anywhere, and in a melody
    // (2.6.0) a sixteenth, thirty-second or sixty-fourth on its own grid,
    // dotted or not (a sixty-fourth not). The fifth species keeps whole to
    // eighth, with no dotted eighth.
    const CODES = Object.freeze(["w", "h.", "h", "q.", "q", "e.", "e", "s.", "s", "t.", "t", "f"]);
    const SPECIES_CODES = Object.freeze(["w", "h.", "h", "q.", "q", "e"]);
    const codesFor = exercise => (exercise?.kind === "melody" ? CODES : SPECIES_CODES);
    // A gap is filled with these, longest first: no dotted value shorter than a quarter.
    const FILL_CODES = Object.freeze(["w", "h.", "h", "q.", "q", "e", "s", "t", "f"]);
    const codeLength = code => N.DURATIONS[code[0]] * (code.endsWith(".") ? 1.5 : 1);
    const ALIGN = Object.freeze({ "w": 8, "h.": 2, "h": 2, "q.": 2, "q": 2, "e.": 1, "e": 1, "s.": 0.5, "s": 0.5, "t.": 0.25, "t": 0.25, "f": 0.125 });
    const codeOf = note => note.d + (note.dot ? "." : "");

    // Whether an exercise's rhythm is written, not given, and in which voice:
    // in four parts (2.11.0), the voice being written, never the given one.
    const rhythmEditable = exercise => exercise?.kind === "melody" || exercise?.kind === "fourpart" || (exercise?.kind === "species" && exercise.species === 5);
    function rhythmVoice(exercise, voice = null) {
        if (exercise.kind === "melody") return 0;
        if (exercise.kind !== "fourpart") return 1 - exercise.given;
        if (Number.isInteger(voice) && voice >= 0 && voice < 4 && voice !== exercise.given) return voice;
        return [0, 1, 2, 3].find(each => each !== exercise.given);
    }
    // The bars whose rhythm may change: all of a melody's; the fifth
    // species' but its last, a whole note. Four parts change chord by chord.
    function rhythmBars(exercise) {
        if (!rhythmEditable(exercise) || exercise.kind === "fourpart") return 0;
        const bars = Math.ceil(N.timed(N.voicesOf(exercise.score)[rhythmVoice(exercise)].notes).reduce((sum, entry) => sum + entry.length, 0) / N.barLength(exercise.score.meter));
        return exercise.kind === "melody" ? bars : bars - 1;
    }

    // A span of time, from a place in the bar, as the fewest lengths that each
    // start where they may.
    function fillCodes(from, length, bar = BAR) {
        const codes = [];
        let at = from;
        const end = from + length;
        while (at < end) {
            const code = FILL_CODES.find(each => codeLength(each) <= end - at && (at % bar) % ALIGN[each] === 0 && (at % bar) + codeLength(each) <= bar);
            if (!code) break;
            codes.push(code);
            at += codeLength(code);
        }
        return codes;
    }

    // A melody's ties, and four parts' (2.11.0), hold only to the same pitch;
    // the fifth species' are its suspensions.
    function mendTies(exercise, notes) {
        if (exercise.kind === "species") return tieSuspensions(notes, exercise.species);
        return notes.map((note, index) => {
            const next = notes[index + 1];
            return note.tie && !(note.p && next?.p && midi(note.p) === midi(next.p)) ? { ...note, tie: false } : note;
        });
    }

    function rhythmSplit(exercise, from, to = from) {
        const timed = N.timed(N.voicesOf(exercise.score)[rhythmVoice(exercise)].notes);
        const size = N.barLength(exercise.score.meter);
        return {
            timed,
            before: timed.filter(entry => entry.onset < from * size).map(entry => entry.note),
            inside: timed.filter(entry => entry.onset >= from * size && entry.onset < (to + 1) * size),
            after: timed.filter(entry => entry.onset >= (to + 1) * size).map(entry => entry.note)
        };
    }

    // A bar's rhythm as its lengths, to copy.
    function barRhythm(exercise, bar) {
        if (!rhythmEditable(exercise)) return null;
        const { inside } = rhythmSplit(exercise, bar);
        return inside.length ? inside.map(entry => codeOf(entry.note)) : null;
    }

    // A bar's notes given a rhythm: each new note keeps the pitch of the note
    // that began at the same moment, the rest are to write (in a melody,
    // rests). Those listed in rests are empty whatever began there.
    function setBarRhythm(exercise, bar, pattern, { rests = [] } = {}) {
        if (!rhythmEditable(exercise) || !Number.isInteger(bar) || bar < 0 || bar >= rhythmBars(exercise)) return exercise;
        if (!Array.isArray(pattern) || !pattern.length || !pattern.every(code => codesFor(exercise).includes(code))) return exercise;
        const size = N.barLength(exercise.score.meter);
        if (pattern.reduce((sum, code) => sum + codeLength(code), 0) !== size) return exercise;
        const { before, inside, after } = rhythmSplit(exercise, bar);
        if (!inside.length) return exercise;
        let at = bar * size;
        const notes = pattern.map((code, index) => {
            const began = rests.includes(index) ? null : inside.find(entry => entry.onset === at);
            at += codeLength(code);
            return { p: began?.note.p ?? null, d: code[0], dot: code.endsWith("."), tie: false };
        });
        const changed = withVoiceNotes(exercise, rhythmVoice(exercise), mendTies(exercise, [...before, ...notes, ...after]));
        return exerciseText(changed) === exerciseText(exercise) ? exercise : changed;
    }

    // Bars given rhythms copied, in turn, from the first bar named on: as
    // many bars as were copied, or every bar of a range, the copied ones
    // repeating. Bars past the end are left out.
    function pasteRhythms(exercise, from, to, rhythms) {
        if (!Array.isArray(rhythms) || !rhythms.length) return exercise;
        const last = Math.min(rhythmBars(exercise) - 1, to > from ? to : from + rhythms.length - 1);
        let result = exercise;
        for (let bar = from; bar <= last; bar++) result = setBarRhythm(result, bar, rhythms[(bar - from) % rhythms.length]);
        return result;
    }

    // Bars emptied, their rhythm kept.
    function clearBars(exercise, from, to = from) {
        if (!rhythmEditable(exercise)) return exercise;
        const voice = rhythmVoice(exercise);
        const { before, inside, after } = rhythmSplit(exercise, from, Math.min(to, rhythmBars(exercise) - 1));
        if (!inside.some(entry => entry.note.p)) return exercise;
        const emptied = inside.map(entry => ({ ...entry.note, p: null, tie: false }));
        return withVoiceNotes(exercise, voice, mendTies(exercise, [...before, ...emptied, ...after]));
    }

    // One note's length changed, within its bar (in four parts, in the voice
    // named, held as tied notes into the chords it reaches). Longer, it takes
    // the time of the notes after it (one cut short keeps its pitch for what's
    // left); shorter, it leaves the time to write. Null when it doesn't fit.
    function setNoteLength(exercise, index, code, voice = null) {
        if (!rhythmEditable(exercise) || !codesFor(exercise).includes(code)) return null;
        voice = rhythmVoice(exercise, voice);
        const timed = N.timed(N.voicesOf(exercise.score)[voice].notes);
        const entry = timed[index];
        if (!entry) return null;
        let from;
        let barEnd;
        const start = entry.onset, end = start + codeLength(code);
        // Notes filled in by the bar's length (2.17.0: the meter's).
        const size = N.barLength(exercise.score.meter);
        // Four parts: a note longer than what's left of its chord is held
        // into the next (2.11.0), as tied notes, one a chord.
        let held = null;
        if (exercise.kind === "fourpart") {
            const spans = chordSpans(exercise.harmonicRhythm);
            const span = spans.find(each => start >= each.onset && start < spanEnd(each));
            if (!span) return null;
            const last = spans.find(each => end > each.onset && end <= spanEnd(each));
            if (!last) return null;
            [from, barEnd] = [span.onset, spanEnd(last)];
            if (last !== span) held = spans.filter(each => each.onset < end && spanEnd(each) > start).flatMap(each => fillCodes(Math.max(start, each.onset), Math.min(end, spanEnd(each)) - Math.max(start, each.onset), size));
        } else {
            const bar = Math.floor(entry.onset / size);
            if (bar >= rhythmBars(exercise)) return null;
            [from, barEnd] = [bar * size, (bar + 1) * size];
        }
        if (end > barEnd || (start - from) % ALIGN[code] !== 0) return null;
        if (!held && codeOf(entry.note) === code) return exercise;
        const inBar = timed.filter(each => each.onset >= start && each.onset < barEnd && each.index > index);
        const kept = inBar.filter(each => each.onset >= end);
        const cut = inBar.find(each => each.onset < end && each.onset + each.length > end);
        const nextOnset = kept[0]?.onset ?? barEnd;
        const gap = fillCodes(end, nextOnset - end, size).map((each, at) => ({ p: at === 0 && cut ? cut.note.p : null, d: each[0], dot: each.endsWith("."), tie: false }));
        const notes = [
            ...timed.filter(each => each.index < index).map(each => each.note),
            ...(held
                ? held.map((each, at) => ({ ...entry.note, d: each[0], dot: each.endsWith("."), tie: at < held.length - 1 ? Boolean(entry.note.p) : entry.note.tie }))
                : [{ ...entry.note, d: code[0], dot: code.endsWith(".") }]),
            ...gap,
            ...kept.map(each => each.note),
            ...timed.filter(each => each.onset >= barEnd).map(each => each.note)
        ];
        const changed = withVoiceNotes(exercise, voice, mendTies(exercise, notes));
        return exerciseText(changed) === exerciseText(exercise) ? exercise : changed;
    }

    // A melody's note tied to the next, which takes its pitch; again, untied.
    // In four parts (2.11.0), in the voice named, and across a chord's start
    // too: that's how a suspension is written.
    function toggleTie(exercise, index, voice = null) {
        if (exercise?.kind !== "melody" && exercise?.kind !== "fourpart") return null;
        voice = rhythmVoice(exercise, voice);
        const notes = N.voicesOf(exercise.score)[voice].notes;
        const note = notes[index], next = notes[index + 1];
        if (!note?.p || !next) return null;
        const changed = notes.map((each, at) => (at === index ? { ...each, tie: !each.tie } : at === index + 1 && !note.tie ? { ...each, p: note.p } : each));
        return withVoiceNotes(exercise, voice, mendTies(exercise, changed));
    }

    // Four parts' rhythms a chord (2.11.0), offered to choose from, by the
    // chord's length: since 2.16.0 a quarter note's and a dotted half's too.
    const CHORD_RHYTHMS = Object.freeze({
        q: Object.freeze(["q", "e e"].map(text => Object.freeze(text.split(" ")))),
        h: Object.freeze(["h", "q q", "q. e", "q e e", "e e q"].map(text => Object.freeze(text.split(" ")))),
        "h.": Object.freeze(["h.", "h q", "q h", "q q q"].map(text => Object.freeze(text.split(" ")))),
        w: Object.freeze(["w", "h h", "h. q", "h q q", "q q h"].map(text => Object.freeze(text.split(" "))))
    });

    // A chord's notes in one voice given a rhythm: each new note keeps the
    // pitch of the note that began at the same moment; the rest are to write.
    function setChordRhythm(exercise, voice, chord, pattern) {
        if (exercise?.kind !== "fourpart" || voice === exercise.given || !Array.isArray(pattern)) return exercise;
        const span = chordSpans(exercise.harmonicRhythm)[chord];
        if (!span || !Number.isInteger(voice) || voice < 0 || voice > 3) return exercise;
        if (!pattern.length || !pattern.every(code => SPECIES_CODES.includes(code)) || pattern.reduce((sum, code) => sum + codeLength(code), 0) !== span.length) return exercise;
        const timed = N.timed(N.voicesOf(exercise.score)[voice].notes);
        let at = span.onset;
        const notes = pattern.map(code => {
            const began = timed.find(entry => entry.onset === at);
            at += codeLength(code);
            return { p: began?.note.p ?? null, d: code[0], dot: code.endsWith("."), tie: false };
        });
        // A note held into the chord stays held into its first note.
        const before = timed.filter(entry => entry.onset < span.onset).map(entry => entry.note);
        const after = timed.filter(entry => entry.onset >= spanEnd(span)).map(entry => entry.note);
        const lastTie = timed.filter(entry => entry.onset >= span.onset && entry.onset < spanEnd(span)).at(-1)?.note.tie;
        if (lastTie) notes[notes.length - 1].tie = true;
        const changed = withVoiceNotes(exercise, voice, mendTies(exercise, [...before, ...notes, ...after]));
        return exerciseText(changed) === exerciseText(exercise) ? exercise : changed;
    }

    // A chord's rhythm in one voice, as its lengths.
    function chordRhythmOf(exercise, voice, chord) {
        const span = exercise?.kind === "fourpart" ? chordSpans(exercise.harmonicRhythm)[chord] : null;
        if (!span) return null;
        return N.timed(N.voicesOf(exercise.score)[voice].notes).filter(entry => entry.onset >= span.onset && entry.onset < spanEnd(span)).map(entry => codeOf(entry.note));
    }

    // Taps, in eighths from the first bar's start, as bars' rhythms: each tap
    // to the nearest eighth begins a note that lasts to the next; time before
    // the first is a rest. Each bar: { pattern, rests } for setBarRhythm;
    // `bar` its length (2.17.0: a melody's meter's).
    function rhythmFromTaps(taps, bars = 1, bar = BAR) {
        const span = bars * bar;
        const onsets = [...new Set(taps.filter(Number.isFinite).map(Math.round))].filter(at => at >= 0 && at < span).sort((a, b) => a - b);
        if (!onsets.length) return null;
        const result = Array.from({ length: bars }, () => ({ pattern: [], rests: [] }));
        const put = (from, length, rest) => {
            fillCodes(from, length, bar).forEach((code, at) => {
                const place = result[Math.floor(from / bar)];
                if (rest || at > 0) place.rests.push(place.pattern.length);
                place.pattern.push(code);
                from += codeLength(code);
            });
        };
        // Each span is cut at the bar lines it crosses.
        const mark = (from, to, rest) => {
            while (from < to) {
                const stop = Math.min(to, (Math.floor(from / bar) + 1) * bar);
                put(from, stop - from, rest);
                from = stop;
                rest = true;
            }
        };
        if (onsets[0] > 0) mark(0, onsets[0], true);
        onsets.forEach((at, k) => mark(at, onsets[k + 1] ?? span, false));
        return result;
    }

    // The exercise begun again: every written voice emptied, the given one
    // kept; a species' own rhythm back (the fifth species' bars as they
    // began), four parts' chords unwritten, each its chord's length again. The same
    // exercise when there's nothing to clear.
    function clearWritten(exercise) {
        const voices = N.voicesOf(exercise.score);
        const blank = exercise.kind === "fourpart" ? exercise.harmonicRhythm.map(code => ({ p: null, ...lengthOf(code), tie: false })) : null;
        const fresh = exercise.kind === "species"
            ? withVoiceNotes(exercise, 1 - exercise.given, speciesTemplate(exercise.species, voices[exercise.given].notes.length))
            : voices.reduce((done, voice, index) => (index === exercise.given ? done : withVoiceNotes(done, index, blank ?? voice.notes.map(note => ({ ...note, p: null, tie: false })))), exercise);
        return exerciseText(fresh) === exerciseText(exercise) ? exercise : fresh;
    }

    // A staff's clef (2.7.0): treble, alto, tenor or bass, chosen as it's
    // read; the notes stay where they sound.
    const STAFF_CLEFS = Object.freeze(["treble", "alto", "tenor", "bass"]);
    function withClef(exercise, staffIndex, clef) {
        const staff = exercise.score.staves[staffIndex];
        if (!staff || !STAFF_CLEFS.includes(clef) || staff.clef === clef) return exercise;
        const staves = exercise.score.staves.map((each, index) => ({ clef: index === staffIndex ? clef : each.clef, voices: each.voices }));
        const score = N.cleanScore({ title: exercise.title, key: exercise.score.key, meter: exercise.score.meter, staves });
        return score ? Object.freeze({ ...exercise, score }) : exercise;
    }

    function withVoiceNotes(exercise, voice, notes) {
        let index = 0;
        const staves = exercise.score.staves.map(staff => ({ clef: staff.clef, voices: staff.voices.map(each => (index++ === voice ? { name: each.name, notes } : each)) }));
        const score = N.cleanScore({ title: exercise.title, key: exercise.score.key, meter: exercise.score.meter, staves });
        return score ? Object.freeze({ ...exercise, score }) : exercise;
    }

    // ---- Model answers (2.6.0): what's to be written, written so the checker
    // finds no error, by a search the checker itself guides; of the answers
    // found, the one with the fewest warnings. Null when none is found within
    // `budget` checks, so it never runs long.

    // An exercise with some voices' notes replaced, unchecked: for the search alone.
    function quickVoices(exercise, replaced) {
        let index = 0;
        const staves = exercise.score.staves.map(staff => ({
            clef: staff.clef,
            voices: staff.voices.map(each => {
                const notes = replaced[index++];
                return notes ? { name: each.name, notes } : each;
            })
        }));
        return { ...exercise, score: { ...exercise.score, staves } };
    }
    const countOf = (problems, level) => problems.filter(each => each.level === level).length;
    // Problems the next note can still mend: a dissonance resolved, a pair of eighths finished.
    const MENDED_NEXT = new Set(["consonant", "strongBeat", "weakBeat", "preparation", "suspension", "eighths"]);
    // Fresh starts, each with its share of the budget: a line that's boxed
    // itself in near the cadence is begun again rather than searched to the end.
    const MODEL_RUNS = 6;

    function modelSpecies(exercise, random, budget) {
        const { species, given } = exercise;
        const key = exercise.score.key;
        const voices = N.voicesOf(exercise.score);
        const cpIndex = 1 - given, cpAbove = cpIndex === 0;
        const cf = voices[given].notes.map(note => note.p);
        if (cf.some(p => !p)) return null;
        const written = voices[cpIndex].notes;
        const timed = N.timed(written);
        const last = written.length - 1;
        // The first bar of the second species on opens with a rest.
        const first = species > 1 ? 1 : 0;
        const cfAt = index => cf[Math.min(cf.length - 1, Math.floor(timed[index].onset / BAR))];
        const steps = cf.map(p => p.step);
        const low = cpAbove ? Math.min(...steps) : Math.min(...steps) - 9;
        const high = cpAbove ? Math.max(...steps) + 9 : Math.max(...steps);
        const scale = [];
        for (let step = low; step <= high; step++) scale.push(N.pitch(step, N.keyAlter(modulo(step, 7), key.fifths)));
        const above = (p, c) => (cpAbove ? midi(p) - midi(c) : midi(c) - midi(p));
        // It ends on the final at a unison or octave; the note before it is a step away, the leading tone raised.
        const final = cf.at(-1);
        const finals = scale.filter(p => modulo(midi(p) - midi(final), 12) === 0 && above(p, final) >= 0);
        const beforeFinal = [];
        for (const f of finals) {
            for (const p of scale.filter(each => Math.abs(each.step - f.step) === 1)) {
                const raised = N.pitch(p.step, p.alter + 1);
                const lift = p.step < f.step && midi(f) - midi(p) === 2 && key.mode !== "phrygian" && allowedAlter(key, raised);
                beforeFinal.push(lift ? raised : p);
            }
        }
        // Near the close the mode's raised notes too (minor's sixth leads to its
        // leading tone: F sharp, G sharp, A).
        const raisedToo = scale.flatMap(p => {
            const raised = N.pitch(p.step, p.alter + 1);
            return allowedAlter(key, raised) ? [p, raised] : [p];
        });
        const closing = Math.max(0, cf.length - 2) * BAR;
        const options = index => {
            if (index === last) return finals;
            if (index === last - 1) return beforeFinal.filter(p => above(p, cfAt(index)) >= 0);
            return (timed[index].onset >= closing ? raisedToo : scale).filter(p => {
                const apart = above(p, cfAt(index));
                return apart >= 0 && apart <= 19;
            });
        };
        // Steps first, then small leaps; a consonance first where the beat is strong; in the
        // fourth species the downbeat held over from the beat before.
        const order = (list, index, previous) => list.map(p => {
            const beat = modulo(timed[index].onset, BAR);
            const strong = beat === 0 || species === 1;
            const c = cfAt(index);
            const vertical = cpAbove ? N.interval(c, p) : N.interval(p, c);
            let weight = random() * 1.5;
            if (strong && consonance(vertical) === "dissonant") weight += species === 4 && beat === 0 ? 0 : 6;
            if (consonance(vertical) === "perfect") weight += 0.6;
            if (previous) {
                const leap = Math.abs(p.step - previous.step);
                if (leap === 0) weight += species === 4 && beat === 0 ? -3 : 4;
                else weight += leap === 1 ? 0 : leap === 2 ? 0.9 : 1.8 + leap * 0.4;
            }
            return { p, weight };
        }).sort((a, b) => a.weight - b.weight).map(each => each.p);

        let checks = 0;
        const found = [];
        for (let run = 0; run < MODEL_RUNS && checks < budget; run++) {
            const until = Math.min(budget, checks + Math.ceil(budget / MODEL_RUNS));
            const notes = written.map(note => ({ p: null, d: note.d, dot: note.dot, tie: false }));
            let done = null;
            const look = () => {
                checks += 1;
                const tied = tieSuspensions(notes, species);
                return { tied, problems: checkSpecies(quickVoices(exercise, { [cpIndex]: tied })) };
            };
            // An error on a note already settled, or on this one when the next can't mend it, ends the branch.
            const fails = (problems, index) => problems.some(each => each.level === "error" && each.at.some(at => at.index <= index)
                && !(MENDED_NEXT.has(each.rule) && index < last && each.at.every(at => at.index >= index)));
            const search = (index, previous) => {
                for (const p of order(options(index), index, previous)) {
                    if (done || checks >= until) return;
                    notes[index].p = p;
                    const { tied, problems } = look();
                    if (fails(problems, index)) continue;
                    if (index === last) done = { notes: tied, warnings: countOf(problems, "warning") };
                    else search(index + 1, p);
                }
                if (!done) notes[index].p = null;
            };
            search(first, null);
            if (done) found.push(done);
        }
        if (!found.length) return null;
        const best = found.sort((a, b) => a.warnings - b.warnings)[0];
        return withVoiceNotes(exercise, cpIndex, best.notes);
    }

    // A move from chord to chord (soprano first): null if it breaks a rule
    // checkFourPart counts an error, else the warnings it would give.
    function fourPartMove(a, b, chordA, chordB, roles) {
        let warnings = 0;
        for (let v = 0; v < 4; v++) {
            const melodic = N.interval(a[v], b[v]);
            if (((melodic.quality === "A" || melodic.quality === "AA") && melodic.number !== 1) || melodic.number > 8 || melodic.simple === 7) return null;
            if (v < 3 && midi(b[v + 1]) > midi(a[v])) warnings += 1;
            if (v < 3 && midi(b[v]) < midi(a[v + 1])) warnings += 1;
        }
        for (let u = 0; u < 4; u++) for (let w = u + 1; w < 4; w++) {
            const before = N.interval(a[w], a[u]), after = N.interval(b[w], b[u]);
            // Unequal fifths with the bass, a warning (2.16.0).
            if (w === 3 && before.simple === 5 && before.quality === "d" && after.simpleName === "P5" && ["similar", "contrary"].includes(motion(a[u], b[u], a[w], b[w]))) warnings += 1;
            if (consonance(after) !== "perfect" || consonance(before) !== "perfect" || before.simple !== after.simple) continue;
            const move = motion(a[u], b[u], a[w], b[w]);
            if (move === "similar") return null;
            if (move === "contrary") warnings += 1;
        }
        const outer = N.interval(b[3], b[0]);
        if (consonance(outer) === "perfect" && motion(a[0], b[0], a[3], b[3]) === "similar" && Math.abs(b[0].step - a[0].step) > 1) {
            const before = N.interval(a[3], a[0]);
            if (!(consonance(before) === "perfect" && before.simple === outer.simple)) return null;
        }
        if (roles.dominant(chordA) && roles.resolving(chordB)) {
            for (const v of roles.rootDegree(chordB) === 0 ? [0, 3] : [0]) {
                if (modulo(midi(a[v]), 12) === roles.leadingPc && midi(b[v]) - midi(a[v]) !== 1) return null;
            }
        }
        // A secondary's leading tone rises to its target's root (2.16.0), or
        // falls chromatically to the next chord's seventh.
        if (chordA.leadingPc != null && chordB.pcs[0] === chordA.goalPc) {
            for (const v of [0, 3]) {
                if (modulo(midi(a[v]), 12) === chordA.leadingPc && !leadingToneGoes(chordB, a[v], b[v])) return null;
            }
        }
        // An augmented sixth opens out to the fifth (2.16.0).
        if (chordA.aug && chordB.pcs.includes(modulo(chordA.pcs[2] + 7, 12))) {
            for (let v = 0; v < 4; v++) {
                const pc = modulo(midi(a[v]), 12), move = midi(b[v]) - midi(a[v]);
                if ((pc === chordA.pcs[0] && move !== -1) || (pc === chordA.pcs[1] && move !== 1)) return null;
            }
        }
        // A common-tone diminished seventh's neighbors, and an augmented fifth (2.16.0), warnings.
        if (chordA.ct) for (let v = 0; v < 4; v++) if (modulo(midi(a[v]), 12) !== chordA.pcs[0] && !byStep(a[v], b[v])) warnings += 1;
        if (chordA.quality === "+" && !chordA.lower) for (let v = 0; v < 4; v++) if (modulo(midi(a[v]), 12) === chordA.pcs[2] && midi(b[v]) - midi(a[v]) !== 1) warnings += 1;
        // A Neapolitan's ♭2 that doesn't fall (2.16.0), a warning.
        if (familyOf(chordA.numeral, "major") === "neapolitan") {
            for (let v = 0; v < 4; v++) if (modulo(midi(a[v]), 12) === chordA.pcs[0] && !neapolitanFalls(a[v], b[v])) warnings += 1;
        }
        // Cross relations and a lowered sixth gone astray (2.16.0), warnings.
        warnings += crossRelations(a, b).length;
        for (let v = 0; v < 4; v++) if (sixthAstray(a[v], b[v], v, roles.lowSixth)) warnings += 1;
        if (chordA.seventh) {
            for (let v = 0; v < 4; v++) {
                if (modulo(midi(a[v]), 12) !== chordA.pcs[3]) continue;
                const fall = a[v].step - b[v].step;
                if (!(fall === 1 && midi(a[v]) - midi(b[v]) <= 2) && midi(a[v]) !== midi(b[v])) return null;
            }
        }
        return warnings;
    }

    // Four parts' model answer: each chord's voicings, then the cheapest path
    // through them by the checker's rules for moves. A given voice may have
    // non-chord tones (2.11.0): its chord note in each chord is fixed, the
    // others keep clear of every note it sounds there, and its notes heard
    // across each chord's start make no parallels. A few tries, each with
    // other ties broken, while the budget lasts; embellished, the answer is
    // then given non-chord tones of its own.
    const MODEL_FOURPART_RUNS = 4;
    // An exercise with goals is answered the same way each time (2.16.0),
    // drawn from its chords, given line and goals' kinds: so the answer its
    // goals were fitted to (withGoals) is the one shown.
    function goalRandom(exercise) {
        const given = exercise.given >= 0 ? N.voicesOf(exercise.score)[exercise.given].notes.map(noteToken).join(" ") : "";
        // A modulation's too, and a meter other than 4/4 (2.17.0), said only when there is one, so other exercises draw as before.
        const text = [exercise.score.key.fifths, exercise.score.key.mode, exercise.form, exercise.numerals.join(" "), exercise.harmonicRhythm.join(" "), JSON.stringify(exercise.phrases), given, exercise.goals.map(goal => goal.kind).join(" "), ...(exercise.modulation ? [JSON.stringify({ at: exercise.modulation.at, key: exercise.modulation.key, ...(exercise.modulation.how === "pivot" ? {} : { how: exercise.modulation.how }) })] : []), ...(meterName(exercise.score.meter) === "4/4" ? [] : [meterName(exercise.score.meter)])].join("|");
        let seed = 2166136261;
        for (const character of text) seed = Math.imul(seed ^ character.codePointAt(0), 16777619) >>> 0;
        return () => {
            seed = (seed + 0x6D2B79F5) >>> 0;
            let t = Math.imul(seed ^ (seed >>> 15), seed | 1);
            t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
            return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        };
    }

    function modelFourPart(exercise, drawn, budget, embellish = false) {
        const random = exercise.goals ? goalRandom(exercise) : drawn;
        const chords = chordsOf(exercise);
        if (chords.some(chord => !chord)) return null;
        const spans = chordSpans(exercise.harmonicRhythm);
        const given = exercise.given;
        let fixed = null, bounds = null, heard = null;
        if (given >= 0) {
            const reading = readFourPart(exercise, { asked: true });
            const line = reading.voices[given];
            fixed = reading.chords.map(each => each.reps[given]);
            if (fixed.some(p => !p) || line.some(each => !each.p)) return null;
            const at = time => line.find(each => each.onset <= time && time < each.end).p;
            bounds = spans.map(span => {
                const inside = line.filter(each => each.onset < spanEnd(span) && each.end > span.onset).map(each => midi(each.p));
                return [Math.min(...inside), Math.max(...inside)];
            });
            heard = spans.map((span, k) => (k ? { from: at(span.onset - 0.5), to: at(span.onset) } : null));
        }
        const rootPc = chords.at(-1).pcs[0];
        // The key's leading tone and roles (2.16.0: before, the one below the
        // last chord's root, wrong when it was vi or V), each chord's key's: a
        // modulation's new key from its pivot on.
        const keyRolesOf = [exercise.score.key, exercise.modulation?.key].filter(Boolean).map(keyRoles);
        const rolesAt = chords.map((_, k) => keyRolesOf[exercise.modulation && k >= exercise.modulation.at ? 1 : 0]);
        // A phrase's cadence asks for its soprano: the tonic for a perfect
        // authentic one, the third or fifth for an imperfect one (2.16.0).
        const ends = new Map((exercise.phrases?.ends ?? []).map(end => [end.at, end.cadence]));
        const picardyAt = familyOf(exercise.numerals.at(-1), keyAt(exercise, chords.length - 1).mode) === "picardy" ? chords.length - 1 : -1;
        const lowSixthPcAt = rolesAt.map(roles => (roles.lowSixth ? modulo(N.NATURAL[roles.lowSixth.letter] + roles.lowSixth.alter, 12) : null));
        const spelledLowSixth = chords.map((chord, k) => Boolean(rolesAt[k].lowSixth) && chord.tones.some(tone => tone.letter === rolesAt[k].lowSixth.letter && tone.alter === rolesAt[k].lowSixth.alter));
        const kinds = exercise.numerals.map((text, k) => familyOf(text, keyAt(exercise, k).mode));
        // Each chord's voicings: complete, in range, spaced, the bass on its bass note;
        // a doubled root is best, a missing fifth or a doubled third a little worse.
        const VOICINGS_KEPT = 36, VOICINGS_NEAR_NEIGHBORS = 120;
        const voicingsOf = () => chords.map((chord, k) => {
            const pick = v => (v === given ? [midi(fixed[k])] : inRange(v === 3 ? [chord.bassPc] : chord.pcs, RANGES[v]));
            const list = [];
            for (const b of pick(3)) for (const t of pick(2)) for (const a of pick(1)) for (const s of pick(0)) {
                if (!(b <= t && t <= a && a <= s) || s - a > 12 || a - t > 12 || t - b > 19) continue;
                const values = [s, a, t, b];
                if (given > 0 && values[given - 1] < bounds[k][1]) continue;
                if (given >= 0 && given < 3 && values[given + 1] > bounds[k][0]) continue;
                const pcs = values.map(value => modulo(value, 12));
                if (!neededPcs(chord).every(pc => pcs.includes(pc))) continue;
                // An augmented sixth's ♭6 and ♯4 aren't doubled, nor the
                // Neapolitan's ♭2, whose third, its bass, is (2.16.0).
                if (chord.aug && chord.pcs.slice(0, 2).some(pc => pcs.filter(each => each === pc).length > 1)) continue;
                if (kinds[k] === "neapolitan" && pcs.filter(pc => pc === chord.pcs[0]).length > 1) continue;
                // Nor a secondary's (2.16.0).
                if (pcs.filter(pc => pc === rolesAt[k].leadingPc).length > 1 || pcs.filter(pc => pc === chord.leadingPc).length > 1) continue;
                // A Picardy third isn't doubled (2.16.0).
                if (picardyAt === k && pcs.filter(pc => pc === chord.pcs[1]).length > 1) continue;
                if (ends.get(k) === "PAC" && pcs[0] !== rolesAt[k].tonicPc) continue;
                if (ends.get(k) === "IAC" && pcs[0] === rolesAt[k].tonicPc) continue;
                let cost = random() * 0.5;
                if (!chord.seventh && !pcs.includes(chord.pcs[2])) cost += 3;
                if (pcs.filter(pc => pc === chord.pcs[1]).length > 1) cost += kinds[k] === "neapolitan" ? 0 : 2;
                if (kinds[k] === "neapolitan" && pcs.filter(pc => pc === chord.pcs[1]).length < 2) cost += 1;
                // Nor a lowered sixth, which can't fall in both voices (2.16.0).
                if (spelledLowSixth[k] && pcs.filter(pc => pc === lowSixthPcAt[k]).length > 1) continue;
                cost += Math.abs(s - 70) / 4 + Math.abs(a - 64) / 6 + Math.abs(t - 57) / 6;
                if (k === chords.length - 1 && pcs[0] !== rootPc) cost += 8;
                list.push({ values, cost });
            }
            return list.sort((x, y) => x.cost - y.cost);
        });
        const spelled = (each, k) => ({ ...each, pitches: each.values.map((value, v) => (v === given ? fixed[k] : spellAs(value, chords[k]))) });
        // The given voice's notes across a chord's start against another voice's move.
        const heardClear = (a, b, { from, to }) => [0, 1, 2, 3].every(v => {
            if (v === given) return true;
            const [upperA, lowerA, upperB, lowerB] = v < given ? [a[v], from, b[v], to] : [from, a[v], to, b[v]];
            const first = N.interval(lowerA, upperA), then = N.interval(lowerB, upperB);
            return !(consonance(then) === "perfect" && consonance(first) === "perfect" && first.simple === then.simple && motion(upperA, upperB, lowerA, lowerB) === "similar");
        });
        // From one chord to the next, by the checker's rules for moves: an error
        // rules the move out, a warning costs, and the upper voices move as
        // little as they can. The answer is checked whole at the end.
        let checks = 0;
        const commonAt = exercise.modulation?.how === "common" ? exercise.modulation.at : -1;
        // Into an enharmonic pivot, the notes as the key left spells them (2.16.0).
        const enharmonic = enharmonicPivot(exercise);
        const pair = (from, to, k) => {
            checks += 1;
            const moved = fourPartMove(from.pitches, k === enharmonic?.at ? to.pitches.map(each => respelledAs(each, enharmonic.chord)) : to.pitches, chords[k - 1], chords[k], rolesAt[k - 1]);
            if (moved === null || (heard?.[k] && !heardClear(from.pitches, to.pitches, heard[k]))) return Infinity;
            // A modulation by a common tone keeps it in one voice (2.16.0).
            const warnings = moved + (k === commonAt && ![0, 1, 2, 3].some(v => midi(from.pitches[v]) === midi(to.pitches[v])) ? 1 : 0);
            const moves = [0, 1, 2].reduce((sum, v) => sum + Math.abs(to.values[v] - from.values[v]), 0);
            // A soprano that leaps past a fourth costs more: it's the line that's heard.
            const leap = Math.abs(to.values[0] - from.values[0]);
            return warnings * 8 + moves + (leap > 5 ? 6 : 0) + Math.abs(to.values[3] - from.values[3]) / 4;
        };
        // The cheapest paths through the chords' voicings, from the first, one
        // for each voicing of the last, cheapest first.
        const ranked = voicings => {
            let best = voicings[0].map(voicing => ({ total: voicing.cost, path: [voicing] }));
            for (let k = 1; k < voicings.length && checks <= budget; k++) {
                best = voicings[k].map(voicing => {
                    let choice = null;
                    for (const each of best) {
                        if (each.total === Infinity) continue;
                        const total = each.total + pair(each.path.at(-1), voicing, k) + voicing.cost;
                        if (!choice || total < choice.total) choice = { total, path: [...each.path, voicing] };
                    }
                    return choice ?? { total: Infinity, path: [] };
                });
            }
            return best.filter(each => each.total < Infinity).sort((a, b) => a.total - b.total).map(each => each.path);
        };
        const cheapest = voicings => ranked(voicings)[0] ?? null;
        const crossingsOf = path => path.reduce((sum, voicing, k) => sum + (k ? crossRelations(path[k - 1].pitches, voicing.pitches).length : 0), 0);
        // A parallel period's answer opens its second phrase as it opened the
        // first (2.16.0): the first phrase found alone, then the rest with its
        // voicings again over the chords repeated, if they fit there; else
        // the first phrase ending otherwise, up to three ways.
        const repeats = repeatedChords(exercise);
        const start = repeats.some(j => j >= 0) ? exercise.phrases.ends[0].at + 1 : 0;
        let closest = null;
        const finish = answer => (embellish ? embellishFourPart(answer, { voices: [0, 1, 2, 3].filter(v => v !== given), random }) : answer);
        for (let run = 0; run < MODEL_FOURPART_RUNS && checks <= budget; run++) {
            const all = voicingsOf();
            if (all.some(list => !list.length)) return null;
            // More beside ct°7 and V+, whose notes resolve by step into a
            // voicing the cheapest few may leave out (2.16.0).
            const keptAt = k => ([k - 1, k, k + 1].some(j => chords[j]?.ct || (chords[j]?.quality === "+" && !chords[j].lower)) ? VOICINGS_NEAR_NEIGHBORS : VOICINGS_KEPT);
            const voicings = all.map((list, k) => list.slice(0, keptAt(k)).map(each => spelled(each, k)));
            let path = null;
            for (const first of start ? ranked(voicings.slice(0, start)).slice(0, 3) : []) {
                const again = repeats.map((j, k) => {
                    if (j < 0) return null;
                    const found = all[k].find(each => each.values.every((value, v) => value === first[j].values[v]));
                    return found ? spelled(found, k) : undefined;
                });
                if (again.includes(undefined)) continue;
                path = cheapest(voicings.map((list, k) => (k < start ? [first[k]] : again[k] ? [again[k]] : list)));
                if (path) break;
            }
            // Unless opening alike leaves a chromatic change to another voice
            // where an answer opening otherwise wouldn't (2.16.0).
            if (path && crossingsOf(path)) {
                const free = cheapest(voicings);
                if (free && crossingsOf(free) < crossingsOf(path)) path = free;
            }
            path ??= cheapest(voicings);
            if (checks > budget || !path) break;
            const answer = [0, 1, 2, 3].reduce((done, v) => (v === given ? done : withVoiceNotes(done, v, path.map((voicing, k) => ({ p: voicing.pitches[v], ...lengthOf(exercise.harmonicRhythm[k]), tie: false })))), exercise);
            if (checkFourPart(answer).some(each => each.level === "error")) continue;
            // An exercise's goals (2.16.0) met, or the next run tried; with
            // none that can, the answer meeting the most.
            const done = meetGoals(answer, exercise.goals, random);
            if (exercise.goals && !goalsReached(done)) {
                const met = goalProgress(done).filter(goal => goal.met).length;
                if (!closest || met > closest.met) closest = { answer: done, met, tries: (closest?.tries ?? 0) + 1 };
                else closest.tries += 1;
                // Two answers' worth of trying is enough.
                if (closest.tries >= 2) break;
                continue;
            }
            return finish(done);
        }
        return closest ? finish(closest.answer) : null;
    }

    // A step from a pitch, up or down: the key's note on that letter, or one
    // inflected when the key's would make an augmented or diminished second
    // with the note before or after (in minor, the raised sixth on the way
    // to the raised seventh).
    function stepPitch(key, from, way, to) {
        const step = from.step + way;
        const plain = N.keyAlter(modulo(step, 7), key.fifths);
        for (const alter of [plain, plain + 1, plain - 1]) {
            const p = N.pitch(step, alter);
            const seconds = [from, to].filter(Boolean).every(other => {
                const i = N.interval(p, other);
                return i.number === 2 && (i.quality === "M" || i.quality === "m");
            });
            if (seconds) return p;
        }
        return null;
    }

    // One non-chord tone added at a chord change (k to k + 1) in one voice,
    // or null where it can't go: a passing tone through a third and a
    // neighbor around a held note take the second half of the note before
    // the change, a run through a fourth its last two eighths; a suspension holds the note before into the next chord
    // when it falls by step to a note of that chord; an anticipation sounds
    // the last chord's note early. For goals (2.16.0): a retardation holds
    // it when it rises; on the new chord's start, taking the first half of
    // its note, an accented passing tone through a third, an appoggiatura
    // (a leap to the note a step from it, not in the chord, most often above);
    // an escape tone steps from the note before away from the next, a third
    // from it, and leaps back; a neighbor group, before the same note again,
    // a step to one side, a third to the other: from a half note, its last
    // quarter as two eighths, else across the change, the step on the last
    // half of the note before, the third on the first of the next; a pedal
    // holds the note before through the next chord, which it isn't in, to
    // the one after, where it is, inside a phrase and short of its cadence;
    // in the bass, the key's tonic or dominant, a voice above taking a note
    // the chord over it needs from the one the bass had.
    function embellishOnce(exercise, { voice, k, kind }, spans, chords) {
        // The new chord's key (2.16.0: a modulation's from its pivot on).
        const key = keyAt(exercise, k + 1);
        const notes = N.voicesOf(exercise.score)[voice].notes;
        const timed = N.timed(notes);
        const last = timed.find(entry => entry.onset + entry.length === spanEnd(spans[k]));
        const into = timed.find(entry => entry.onset === spans[k + 1].onset);
        if (!last || !into || !last.note.p || !into.note.p || last.held || into.held || last.note.tie || into.note.tie) return null;
        const a = last.note.p, b = into.note.p;
        // In 3/4 (2.17.0), a chord a bar long gives its last beat to a tone
        // before the change, and its first to one on it; 4/4's dotted half
        // keeps its whole length, as before.
        const triple = exercise.score.meter.beats === 3;
        const halves = { 4: ["q", "q"], 2: ["e", "e"], ...(triple ? { 6: ["h", "q"] } : {}) }[last.length];
        const intoHalves = { 4: ["q", "q"], 8: ["h", "h"], ...(triple ? { 6: ["q", "h"] } : {}) }[into.length];
        // A run's or a neighbor group's last two eighths, after a quarter or a half.
        const leading = { 4: "q", ...(triple ? { 6: "h" } : {}) }[last.length];
        const note = (p, d) => ({ p, d, dot: false, tie: false });
        const replace = (list, entry, made) => [...list.slice(0, entry.index), ...made, ...list.slice(entry.index + 1)];
        let changed = null;
        if (kind === "passing" && halves && Math.abs(b.step - a.step) === 2) {
            const p = stepPitch(key, a, Math.sign(b.step - a.step), b);
            if (p) changed = replace(notes, last, [note(a, halves[0]), note(p, halves[1])]);
        } else if (kind === "run" && leading && Math.abs(b.step - a.step) === 3) {
            // Through a fourth by step: a quarter (or a half), then two eighths.
            const way = Math.sign(b.step - a.step);
            const p = stepPitch(key, a, way, null);
            const q = p && stepPitch(key, p, way, b);
            if (q) changed = replace(notes, last, [note(a, leading), note(p, "e"), note(q, "e")]);
        } else if (kind === "neighbor" && halves && midi(a) === midi(b)) {
            for (const way of (k + voice) % 2 ? [1, -1] : [-1, 1]) {
                const p = stepPitch(key, a, way, b);
                if (p) {
                    changed = replace(notes, last, [note(a, halves[0]), note(p, halves[1])]);
                    break;
                }
            }
        } else if (kind === "anticipation" && halves && k === spans.length - 2 && midi(a) !== midi(b) && Math.abs(b.step - a.step) <= 2) {
            changed = replace(notes, last, [note(a, halves[0]), note(b, halves[1])]);
        } else if ((kind === "suspension" ? a.step - b.step : kind === "retardation" ? b.step - a.step : 0) === 1 && !chords[k + 1].pcs.includes(pcOf(a)) && intoHalves) {
            const tied = notes.map((each, at) => (at === last.index ? { ...each, tie: true } : each));
            changed = replace(tied, into, [note(a, intoHalves[0]), note(b, intoHalves[1])]);
        } else if (kind === "accented" && intoHalves && Math.abs(b.step - a.step) === 2) {
            const p = stepPitch(key, a, Math.sign(b.step - a.step), b);
            if (p && !chords[k + 1].pcs.includes(pcOf(p))) changed = replace(notes, into, [note(p, intoHalves[0]), note(b, intoHalves[1])]);
        } else if (kind === "appoggiatura" && intoHalves) {
            for (const way of [1, -1]) {
                const p = stepPitch(key, b, way, b);
                const leap = p && Math.abs(p.step - a.step);
                if (!p || chords[k + 1].pcs.includes(pcOf(p)) || leap < 2 || leap > 5 || /[Ad]/.test(N.interval(a, p).quality)) continue;
                changed = replace(notes, into, [note(p, intoHalves[0]), note(b, intoHalves[1])]);
                break;
            }
        } else if (kind === "escape" && halves && Math.abs(b.step - a.step) === 1) {
            const p = stepPitch(key, a, -Math.sign(b.step - a.step), null);
            if (p && !chords[k].pcs.includes(pcOf(p)) && !/[Ad]/.test(N.interval(p, b).quality)) changed = replace(notes, last, [note(a, halves[0]), note(p, halves[1])]);
        } else if (kind === "group" && midi(a) === midi(b) && (leading || (halves && intoHalves))) {
            const within = Boolean(leading);
            for (const way of (k + voice) % 2 ? [1, -1] : [-1, 1]) {
                const p = stepPitch(key, a, way, null), q = stepPitch(key, a, -way, b);
                if (!p || !q || chords[k].pcs.includes(pcOf(p)) || chords[within ? k : k + 1].pcs.includes(pcOf(q)) || /[Ad]/.test(N.interval(p, q).quality)) continue;
                changed = within ? replace(notes, last, [note(a, leading), note(p, "e"), note(q, "e")])
                    : replace(replace(notes, into, [note(q, intoHalves[0]), note(b, intoHalves[1])]), last, [note(a, halves[0]), note(p, halves[1])]);
                break;
            }
        } else if (kind === "pedal" && spans[k + 2] && !(exercise.phrases?.ends.map(end => end.at) ?? [spans.length - 1]).some(end => end >= k && end <= k + 2) && midi(a) !== midi(b) && !chords[k + 1].pcs.includes(pcOf(a)) && chords[k].pcs.includes(pcOf(a)) && chords[k + 2].pcs.includes(pcOf(a))
            && (voice < 3 || (keyAt(exercise, k + 2) === keyAt(exercise, k) && [0, 7].includes(modulo(pcOf(a) - keyRoles(keyAt(exercise, k)).tonicPc, 12))))) {
            const after = timed.find(entry => entry.onset === spans[k + 2].onset);
            if (into.onset + into.length === spanEnd(spans[k + 1]) && after?.note.p && !after.held && midi(after.note.p) === midi(a)) {
                changed = notes.map((each, at) => (at === last.index ? { ...each, tie: true } : at === into.index ? { ...each, p: a, tie: true } : each));
            }
        }
        if (!changed) return null;
        const made = withVoiceNotes(exercise, voice, changed);
        if (made === exercise) return null;
        return kind === "pedal" && voice === 3 ? overBassPedal(made, k + 1, spans[k + 1], chords[k + 1]) : made;
    }

    // The chord over a bass pedal (2.16.0) with the notes it needs: as it
    // is, or a voice above taking the one missing, the nearest of its notes
    // within a fourth, that voice's note there a chord note alone, struck
    // at the chord's start and held through it. The first with no error, or null.
    function overBassPedal(exercise, k, span, chord) {
        const lines = N.voicesOf(exercise.score).map(voice => N.timed(voice.notes));
        const whole = lines.map(entries => entries.find(entry => entry.onset === span.onset && entry.onset + entry.length === spanEnd(span) && entry.note.p && !entry.held && !entry.note.tie) ?? null);
        const sounding = [0, 1, 2].map(v => lines[v].find(entry => entry.onset <= span.onset && span.onset < entry.onset + entry.length)?.note.p ?? null);
        const missing = neededPcs(chord).filter(pc => !sounding.some(p => p && pcOf(p) === pc));
        if (!missing.length) return checkFourPart(exercise).some(each => each.level === "error") ? null : exercise;
        if (missing.length > 1) return null;
        const tone = chord.tones.find(each => modulo(N.NATURAL[each.letter] + each.alter, 12) === missing[0]);
        for (let v = 0; v < 3; v++) {
            const entry = whole[v];
            if (!entry) continue;
            const from = entry.note.p;
            const near = [-1, 0, 1].map(o => N.pitch(tone.letter + 7 * (Math.floor(from.step / 7) + o), tone.alter))
                .filter(p => Math.abs(midi(p) - midi(from)) <= 5 && midi(p) !== midi(from))
                .sort((p, q) => Math.abs(midi(p) - midi(from)) - Math.abs(midi(q) - midi(from)));
            for (const p of near) {
                const made = withVoiceNotes(exercise, v, N.voicesOf(exercise.score)[v].notes.map((each, at) => (at === entry.index ? { ...each, p } : each)));
                if (!checkFourPart(made).some(each => each.level === "error")) return made;
            }
        }
        return null;
    }

    // An answer given non-chord tones (2.11.0), in the voices named, each kept
    // only if the checker then finds no error and no more warnings than
    // before: about one every two chord changes, never two at one change.
    // Passing tones are tried most often.
    const EMBELLISHMENTS = Object.freeze({ passing: 3, run: 2, neighbor: 1, suspension: 2, anticipation: 1 });
    function embellishFourPart(exercise, { voices = [0, 1, 2, 3], random = Math.random, share = 0.5 } = {}) {
        if (exercise?.kind !== "fourpart") return exercise;
        const first = checkFourPart(exercise);
        if (first.some(each => each.level === "error" || each.rule === "unfinished")) return exercise;
        const warnings = countOf(first, "warning");
        const spans = chordSpans(exercise.harmonicRhythm);
        const chords = chordsOf(exercise);
        if (chords.some(chord => !chord)) return exercise;
        const wanted = Math.max(1, Math.round((spans.length - 1) * share));
        const tries = [];
        for (const voice of voices) {
            if (voice === exercise.given) continue;
            for (let k = 0; k < spans.length - 1; k++) for (const [kind, weight] of Object.entries(EMBELLISHMENTS)) tries.push({ voice, k, kind, order: random() / weight });
        }
        tries.sort((a, b) => a.order - b.order);
        let current = exercise, added = 0;
        const used = new Set();
        for (const each of tries) {
            if (added >= wanted) break;
            if (used.has(each.k)) continue;
            const next = embellishOnce(current, each, spans, chords);
            if (!next) continue;
            const problems = checkFourPart(next);
            if (problems.some(found => found.level === "error") || countOf(problems, "warning") > warnings) continue;
            current = next;
            added += 1;
            used.add(each.k);
        }
        return current;
    }

    // An answer given its goals' tones (2.16.0), as embellishing adds them:
    // each kept only if the checker then finds no error and no more warnings
    // than before, and no goal loses a tone; one at a chord change at most.
    // In rounds, a tone for each goal not yet met, so a short phrase keeps
    // every kind it can. A pair's tones are added in two voices at once.
    // Returns the answer with as many as fit.
    function meetGoals(exercise, goals = exercise?.goals, random = Math.random) {
        if (exercise?.kind !== "fourpart" || !goals?.length) return exercise;
        const first = checkFourPart(exercise);
        if (first.some(each => each.level === "error" || each.rule === "unfinished")) return exercise;
        const warnings = countOf(first, "warning");
        const spans = chordSpans(exercise.harmonicRhythm);
        const chords = chordsOf(exercise);
        if (chords.some(chord => !chord)) return exercise;
        const voices = [0, 1, 2, 3].filter(v => v !== exercise.given);
        const counted = made => goalProgress({ ...made, goals }).map(goal => goal.found);
        // Each goal's places to try, in a drawn order, each tried once.
        const pairs = voices.flatMap((v, at) => voices.slice(at + 1).map(u => [v, u]));
        const placesOf = kind => (kind.pair ? pairs.filter(pair => pair.every(v => goalVoice(kind.on, v))) : voices.filter(v => goalVoice(kind.on, v)).map(v => [v]));
        const tries = goals.map(goal => {
            const kind = goalKind(goal.kind), list = [];
            for (const place of placesOf(kind)) for (let k = 0; k < spans.length - 1; k++) for (const move of kind.moves) list.push({ place, k, kind: move, order: random() });
            return list.sort((a, b) => a.order - b.order);
        });
        let current = exercise, have = counted(exercise);
        const used = new Set();
        const addOne = g => {
            while (tries[g].length) {
                const each = tries[g].shift();
                // A pedal is held over two chord changes.
                const changes = each.kind === "pedal" ? [each.k, each.k + 1] : [each.k];
                if (changes.some(at => used.has(at))) continue;
                const next = each.place.reduce((made, voice) => made && embellishOnce(made, { voice, k: each.k, kind: each.kind }, spans, chords), current);
                if (!next) continue;
                const problems = checkFourPart(next);
                if (problems.some(found => found.level === "error") || countOf(problems, "warning") > warnings) continue;
                const now = counted(next);
                if (now[g] <= have[g] || now.some((count, at) => count < have[at])) continue;
                current = next;
                have = now;
                changes.forEach(at => used.add(at));
                return true;
            }
            return false;
        };
        for (let added = true; added;) {
            added = false;
            goals.forEach((goal, g) => {
                if (have[g] < goal.count && addOne(g)) added = true;
            });
        }
        return current;
    }

    // Goals for an exercise of the kinds asked (2.16.0): each a count drawn,
    // lowered to what a model answer could be given, a kind none fit left
    // out; so that answer meets them. The answer is drawn from the goals'
    // kinds, so with one left out it's another: fitted again till the answer
    // meets the goals it's drawn for, three times at most. Null if no kind fits.
    function withGoals(exercise, kinds, random) {
        let goals = GOAL_KINDS.filter(each => kinds.includes(each.id)).map(each => Object.freeze({ kind: each.id, count: each.counts[Math.floor(random() * each.counts.length)] }));
        for (let round = 0; round < 3 && goals.length; round++) {
            const asked = Object.freeze({ ...exercise, goals: Object.freeze(goals) });
            const answer = modelAnswer(asked, { random });
            if (!answer) return null;
            const progress = goalProgress(answer);
            if (progress.every(goal => goal.met)) return asked;
            goals = progress.filter(goal => goal.found > 0).map(goal => Object.freeze({ kind: goal.kind, count: Math.min(goal.count, goal.found) }));
        }
        return null;
    }

    // The budget counts checks of a species line, or moves from chord to chord
    // in four parts, which cost far less: by default about 50 ms of searching at most.
    const MODEL_BUDGET = Object.freeze({ species: 6000, fourpart: 60000 });
    // Embellished (2.11.0), four parts' answer has non-chord tones too.
    function modelAnswer(exercise, { random = Math.random, budget = null, embellish = false } = {}) {
        if (exercise?.kind === "species") return modelSpecies(exercise, random, budget ?? MODEL_BUDGET.species);
        if (exercise?.kind === "fourpart") return modelFourPart(exercise, random, budget ?? MODEL_BUDGET.fourpart, embellish);
        return null;
    }

    return Object.freeze({
        RULE_GROUPS, RULE_SECTIONS, RULES_ALWAYS, RULE_PRESETS, cleanRulesOff, withRules,
        RULES, ruleById, rulesFor, rulesOfGroups, STYLES, stylesOf, styleOf, withStyle,
        FUX, CHANT, PROGRESSIONS, FOURPART_KEYS, EXERCISE_METERS, FORMS, RANGES, FIFTH_BARS, BAR_RHYTHMS, barRhythms, HEADER, ID, METER, CANTUS_MODES, CANTUS_LENGTH,
        fuxNotes, makeCantus, cantusProblems, cantusFinals, cantusExercise, cantusOf, checkCantus, speciesTemplate, tieSuspensions, speciesExercise, consonance, checkSpecies,
        chordFromNumeral, figuresFor, numeralParts, numeralText, keyChords, analyze, chordRhythm, HARMONIC_RHYTHMS, harmonicRhythm, rhythmFits, fourPartExercise, figuredBass, checkFourPart,
        PHRASE_FORMS, CADENCES, CHORD_FAMILIES, familiesOf, drawFamilies, familyOf, chromaticRun, phrasePlan, phrasesFit, repeatedChords, cadenceMarks, figuredBassMarks,
        MODULATIONS, MODULATION_KINDS, MODULATION_WAYS, modulationTargets, keyAt, chordsOf, modulationFits, relatedKeys, inKey, numeralIn, pivotsOf, modulatingPhrase, commonTonePhrase, enharmonicPivots, enharmonicNumeral, enharmonicPhrase, keyLabel, pivotNumeral, numeralLine,
        NCT_KINDS, NCT_LABELS, GOAL_KINDS, GOAL_GROUPS, GOALS_MAX, goalSuits, goalWords, drawGoalKinds, goalProgress, meetGoals, CHORD_RHYTHMS, chordSpans, fitsChords, nonChordTones, drawnFourPart, embellishFourPart, setChordRhythm, chordRhythmOf,
        check, analysisLine, exerciseText, readExercise, setNote, entryAlter, entryPitch, setBarRhythm, clearWritten, allowedAlter, degreePitch, modelAnswer,
        CODES, codesFor, rhythmEditable, rhythmVoice, rhythmBars, fillCodes, barRhythm, pasteRhythms, clearBars, setNoteLength, toggleTie, rhythmFromTaps,
        MELODY_BARS, melodyExercise, withMelodyNotes, checkMelody, STAFF_CLEFS, withClef
    });
})();
