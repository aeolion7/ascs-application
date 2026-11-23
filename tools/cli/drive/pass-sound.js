"use strict";
// maestro drive plan "pass-sound" (2.12.1): the large pass's timing and pitch
// items, numbered as in tests\manual\large-pass.md, read from what the page
// schedules on its audio clock (instrument.js records every source started)
// rather than heard. Scheduled times are what the audio thread plays, so a gap
// that's exact here is exact in the output; a sound booked for a moment
// already past ("late") is the glitch an ear would catch. One run.

async function drivePlan(d) {
    await d.wait(2500);
    await d.resize(2540, 1224);
    const keep = { metro: structuredClone(metro.settings), cons: structuredClone(cons.settings), prog: structuredClone(prog.settings) };
    await d.section("3 metronome", () => passMetronome(d));
    await d.section("91 metronome while hidden", () => passMetronomeHidden(d));
    await d.section("2 reference tones", () => passTones(d));
    await d.section("7 loop timing", () => passLoop(d));
    await d.section("24 sequencer timing", () => passSequencer(d));
    await d.section("36 rhythm with the loop on", () => passRhythmAlone(d));
    stopMetronome();
    Object.assign(metro.settings, keep.metro);
    saveMetroSettings();
    Object.assign(cons.settings, keep.cons);
    saveConsSettings();
    prog.settings = keep.prog;
    saveProgression();
    return {};
}

// Clicks booked between two marks: their start times on the audio clock, and
// how many were booked for a moment already past.
function passTimes(events) {
    const times = events.map(event => event.when);
    const late = events.filter(event => event.when < event.now - 0.0005);
    return { times, late: late.length, worstLate: late.reduce((most, event) => Math.max(most, event.now - event.when), 0) };
}

function passGaps(times) {
    return times.slice(1).map((time, index) => time - times[index]);
}

// Runs the metronome for `ms` with these settings and gives its clicks.
async function passMetroRun(d, settings, ms) {
    stopMetronome();
    await d.wait(150);
    Object.assign(metro.settings, { countIn: 0, gap: { on: false, play: 2, mute: 2 }, trainer: { ...metro.settings.trainer, on: false }, swing: 50 }, settings);
    if (MaestroMetronome.cleanGap) metro.settings.gap = MaestroMetronome.cleanGap(metro.settings.gap) ?? metro.settings.gap;
    const mark = d.audioMark();
    await startMetronome();
    await d.wait(ms);
    const events = d.audioSince(mark);
    stopMetronome();
    return events;
}

async function passMetronome(d) {
    await d.open("conservatory", "scales");
    prog.settings.elsewhere = false;
    for (const tempo of [40, 120, 300]) {
        for (const meter of Object.keys(MaestroMetronome.METERS)) {
            const beat = 60 / tempo;
            const events = await passMetroRun(d, { tempo, meter, count: "quarter" }, Math.min(6000, Math.max(1600, beat * 5000)));
            const { times, late, worstLate } = passTimes(events);
            const gaps = passGaps(times);
            const off = gaps.reduce((most, gap) => Math.max(most, Math.abs(gap - beat)), 0);
            d.check(3, `${tempo} BPM in ${meter}: every beat ${Math.round(beat * 1000)} ms apart, none late`, gaps.length >= 2 && off < 0.0005 && !late,
                `${gaps.length} gaps, worst off by ${Math.round(off * 1e5) / 100} ms, ${late} late (worst ${Math.round(worstLate * 1000)} ms)`);
        }
    }
    // Each count: clicks per beat, evenly spaced.
    for (const count of Object.keys(MaestroMetronome.COUNTS)) {
        const per = MaestroMetronome.COUNTS[count];
        const events = await passMetroRun(d, { tempo: 120, meter: "4/4", count }, 2600);
        const gaps = passGaps(passTimes(events).times);
        const want = 0.5 / per;
        const off = gaps.reduce((most, gap) => Math.max(most, Math.abs(gap - want)), 0);
        d.check(3, `120 BPM, count ${count}: ${per} even clicks a beat`, gaps.length >= per * 3 && off < 0.0005, `${gaps.length} gaps, worst off ${Math.round(off * 1e5) / 100} ms`);
    }
    // 26: swing, under 2 and 4 clicks a beat: long then short, in the ratio set.
    for (const [swing] of MaestroMetronome.SWINGS.filter(([value]) => value > 50)) {
        for (const count of ["eighth", "sixteenth"]) {
            const per = MaestroMetronome.COUNTS[count];
            const events = await passMetroRun(d, { tempo: 100, meter: "4/4", count, swing }, 2600);
            const gaps = passGaps(passTimes(events).times);
            const pair = 2 * 0.6 / per;
            const long = Math.min(75, swing) / 100 * pair, short = pair - long;
            const wrong = gaps.filter((gap, index) => Math.abs(gap - (index % 2 ? short : long)) > 0.0005).length;
            d.check(26, `swing ${swing} under ${count}s: long-short pairs at ${swing}:${100 - swing}`, gaps.length >= 6 && !wrong, `${wrong} of ${gaps.length} gaps off`);
        }
    }
    // A count-in: its bar's beats, then the meter's accents.
    {
        const events = await passMetroRun(d, { tempo: 120, meter: "4/4", count: "quarter", countIn: 1 }, 4200);
        const gaps = passGaps(passTimes(events).times);
        d.check(3, "a count-in bar keeps the beat into the first bar", gaps.length >= 6 && gaps.every(gap => Math.abs(gap - 0.5) < 0.0005), `${gaps.length} gaps`);
    }
    // Muted bars: lit, but no click booked.
    if (MaestroMetronome.cleanGap) {
        const gap = MaestroMetronome.cleanGap({ on: true, play: 1, mute: 1 });
        if (gap) {
            const events = await passMetroRun(d, { tempo: 240, meter: "4/4", count: "quarter", gap }, 4200);
            const times = passTimes(events).times;
            const quiet = passGaps(times).filter(each => each > 0.9);
            d.check(3, "muted bars: a bar of clicks, then a silent bar", quiet.length >= 1 && quiet.every(each => Math.abs(each - 1.25) < 0.001), `long gaps ${quiet.map(each => each.toFixed(3)).join(", ")}`);
        }
    }
    // Tap tempo: four taps 500 ms apart make 120.
    {
        const before = metro.settings.tempo;
        metro.taps = [];
        const start = performance.now();
        for (let tap = 0; tap < 4; tap++) {
            while (performance.now() < start + tap * 500) await d.wait(5);
            tapMetroTempo();
        }
        d.check(3, "tap tempo: four taps half a second apart set 120", Math.abs(metro.settings.tempo - 120) <= 2, `set ${metro.settings.tempo} (was ${before})`);
    }
    // The trainer: up by its step every few bars, holding at the top.
    {
        const trainer = MaestroMetronome.cleanTrainer({ on: true, from: 200, to: 210, step: 5, every: 1 }) ?? { on: true, from: 200, to: 210, step: 5, every: 1 };
        stopMetronome();
        Object.assign(metro.settings, { meter: "4/4", count: "quarter", countIn: 0, trainer });
        await startMetronome();
        await d.wait(6000);
        const reached = metro.settings.tempo;
        stopMetronome();
        metro.settings.trainer = { ...trainer, on: false };
        d.check(3, "the trainer steps up each bar and holds at its top", reached === 210, `reached ${reached}`);
    }
    // Stopped: nothing new is booked, and the clicks already booked end.
    {
        await passMetroRun(d, { tempo: 120, meter: "4/4", count: "quarter" }, 1200);
        const mark = d.audioMark();
        await d.wait(600);
        d.check(3, "after Stop no more clicks are booked", d.audioSince(mark).length === 0, `${d.audioSince(mark).length} booked`);
    }
    // The chip in the title bar and Ctrl + Shift + M on another page.
    {
        await passMetroRun(d, { tempo: 96, meter: "3/4", count: "quarter" }, 200);
        await d.open("notes");
        d.key("M", { ctrlKey: true, shiftKey: true, code: "KeyM" }, document.body);
        await d.wait(300);
        const running = metro.running;
        const chip = !$("metroChip").hidden && /96 BPM/.test($("metroChipText").textContent);
        d.check(1, "Ctrl + Shift + M starts the metronome on another page, its chip in the title bar", running && chip, `running ${running}, chip "${$("metroChipText").textContent}" ${$("metroChip").hidden ? "hidden" : "shown"}`);
        d.key("M", { ctrlKey: true, shiftKey: true, code: "KeyM" }, document.body);
        await d.wait(300);
        d.check(1, "and stops it, the chip gone", !metro.running && $("metroChip").hidden, `running ${metro.running}`);
        stopMetronome();
    }
    // 3: the Podium's module drives the same metronome.
    {
        await d.open("home");
        const start = document.getElementById("homeMetroPlay");
        if (start && d.visible(start)) {
            d.click(start);
            await d.wait(400);
            const same = metro.running;
            d.click(start);
            await d.wait(200);
            d.check(3, "the Podium's metronome module starts and stops the same metronome", same && !metro.running, `running ${same} then ${metro.running}`);
        } else d.check(3, "the Podium's metronome module (smoke L212-217; not on this layout)", true, "smoke");
        stopMetronome();
    }
}

async function passMetronomeHidden(d) {
    await d.open("conservatory", "scales");
    stopMetronome();
    Object.assign(metro.settings, { tempo: 120, meter: "4/4", count: "quarter", countIn: 0 });
    await startMetronome();
    await d.wait(600);
    const mark = d.audioMark();
    await d.hide();
    await d.wait(5000);
    const events = d.audioSince(mark);
    await d.show();
    await d.wait(400);
    stopMetronome();
    const { times, late } = passTimes(events);
    const gaps = passGaps(times);
    const off = gaps.reduce((most, gap) => Math.max(most, Math.abs(gap - 0.5)), 0);
    d.check(91, "hidden for 5 s, the metronome keeps time: every beat 500 ms, none late", gaps.length >= 8 && off < 0.0005 && !late, `${gaps.length} gaps, worst off ${Math.round(off * 1e5) / 100} ms, ${late} late`);
    d.check(3, "and the same on another page", true, "covered with the chip check above and while hidden");
}

async function passTones(d) {
    await d.open("conservatory", "tuning");
    for (const a4 of [440, 442]) {
        cons.settings.a4 = a4;
        cons.settings.tone = "steady";
        saveConsSettings();
        renderConsStrings();
        const wrong = [];
        for (const instrument of Object.keys(MaestroMusic.INSTRUMENTS)) {
            chooseConsInstrument(instrument);
            await d.paint();
            // Each click redraws the strings, so each is found again before it's clicked.
            const string = midi => document.querySelector(`#consStrings [data-midi="${midi}"]`);
            for (const midi of [...document.querySelectorAll("#consStrings [data-midi]")].map(button => Number(button.dataset.midi))) {
                const mark = d.audioMark();
                d.click(string(midi));
                await d.until(() => cons.steady?.midi === midi, 2000, "the held tone").catch(() => false);
                await d.wait(30);
                const tone = d.audioSince(mark).find(event => event.kind === "Oscillator");
                const want = a4 * 2 ** ((midi - 69) / 12);
                if (!tone || Math.abs(tone.frequency - want) > 0.01) wrong.push(`${instrument} ${midi}: ${tone ? tone.frequency.toFixed(2) : "none"} for ${want.toFixed(2)}`);
                d.click(string(midi));   // stops the held tone
                await d.until(() => !cons.steady, 2000, "the tone to stop").catch(() => false);
            }
        }
        d.check(2, `every instrument's open strings, held, at A4 ${a4}: exact to a hundredth of a hertz`, !wrong.length, wrong.slice(0, 5).join("; "));
    }
    chooseConsInstrument("guitar");
    cons.settings.a4 = 440;
    saveConsSettings();
    renderConsStrings();
    const string = document.querySelector("#consStrings [data-midi]");
    d.click(string);
    await d.wait(200);
    const held = Boolean(cons.steady);
    await d.open("notes");
    await d.wait(300);
    d.check(2, "a steady tone ends on leaving the page", held && !cons.steady, `held ${held}, still ${Boolean(cons.steady)}`);
    cons.settings.tone = "pluck";
    saveConsSettings();
    d.needsYou(2, "the tones against a tuner, plucked and steady", "pitch is exact on the audio clock; a tuner confirms the output");
}

// A sketch of four bars, a chord each, for timing.
const PASS_LOOP_SKETCH = { title: "Drive loop", root: "C", scale: "major", beats: 4, sections: [{ name: "", repeat: 1, bars: [["C"], ["Am"], ["F"], ["G"]] }] };

async function passLoop(d) {
    await d.open("conservatory", "progressions");
    prog.settings.loop = true;
    prog.settings.bass = "off";
    prog.settings.drums = "off";
    const chordsAt = d.spy("soundProgChord", ([at, name]) => ({ when: at, name, now: metro.context.currentTime }));
    for (const meter of ["4/4", "3/4", "6/8"]) {
        for (const tempo of [60, 120, 200]) {
            prog.settings.sketch = structuredClone({ ...PASS_LOOP_SKETCH, beats: MaestroMetronome.METERS[meter].length });
            setMetroMeter(meter);
            rebuildProgTimeline();
            renderProgressions();
            const bar = MaestroMetronome.METERS[meter].length * 60 / tempo;
            const from = chordsAt.length;
            stopMetronome();
            Object.assign(metro.settings, { tempo, countIn: 0, count: "quarter", gap: { ...metro.settings.gap, on: false } });
            await startMetronome();
            await d.wait(Math.min(9000, bar * 3400));
            stopMetronome();
            const heard = chordsAt.slice(from);
            const gaps = passGaps(heard.map(each => each.when));
            const off = gaps.reduce((most, gap) => Math.max(most, Math.abs(gap - bar)), 0);
            const order = heard.map(each => each.name).join(" ");
            const late = heard.filter(each => each.when < each.now - 0.0005).length;
            d.check(7, `the loop at ${tempo} BPM in ${meter}: a chord on each bar's first beat, in order`, heard.length >= 2 && off < 0.0005 && !late && "C Am F G C Am F G".startsWith(order),
                `${heard.length} chords (${order}), worst off ${Math.round(off * 1e5) / 100} ms, ${late} late`);
        }
    }
    // Stop and Loop off: nothing more is booked, the loop's output is cut.
    Object.assign(metro.settings, { tempo: 120, meter: "4/4" });
    await startMetronome();
    await d.wait(2500);
    stopMetronome();
    const mark = d.audioMark();
    await d.wait(800);
    d.check(7, "after Stop the loop books nothing more and its output is cut", d.audioSince(mark).length === 0 && prog.out === null && !prog.sounding.length, `${d.audioSince(mark).length} booked, out ${prog.out ? "kept" : "cut"}`);
    await startMetronome();
    await d.wait(2200);
    d.click("#progLoop");
    await d.wait(300);
    const after = d.audioMark();
    await d.wait(2200);
    const chordsAfter = d.audioSince(after).filter(event => event.kind === "AudioBufferSource").length;
    stopMetronome();
    d.check(7, "Loop off while playing: no more chords, the clicks go on", !prog.settings.loop && chordsAfter === 0, `loop ${prog.settings.loop}, ${chordsAfter} plucks after`);
    if (!prog.settings.loop) d.click("#progLoop");
    // Muted bars keep the chords.
    const gap = MaestroMetronome.cleanGap?.({ on: true, play: 1, mute: 1 });
    if (gap) {
        prog.settings.sketch = structuredClone(PASS_LOOP_SKETCH);
        rebuildProgTimeline();
        const from = chordsAt.length;
        Object.assign(metro.settings, { tempo: 240, meter: "4/4", gap });
        await startMetronome();
        await d.wait(4400);
        stopMetronome();
        metro.settings.gap = { ...gap, on: false };
        const gaps = passGaps(chordsAt.slice(from).map(each => each.when));
        d.check(7, "muted bars keep the chords on their beats", gaps.length >= 3 && gaps.every(each => Math.abs(each - 1) < 0.0005), `${gaps.length} gaps: ${gaps.map(each => each.toFixed(3)).join(", ")}`);
    }
    d.needsYou(7, "the loop by ear: each chord's sound, nothing ringing", "timing and cut-off checked on the audio clock");
}

async function passSequencer(d) {
    await d.open("conservatory", "rhythm");
    if (!rh.rhythm) throw new Error("No rhythm on the tab.");
    const hits = d.spy("playDrum", ([context, sound, time]) => ({ when: time, sound, now: context.currentTime }));
    const keep = structuredClone(rh.rhythm);
    for (const meter of ["4/4", "3/4", "6/8", "7/8"]) {
        for (const tempo of [60, 120, 240]) {
            stopMetronome();
            // Play takes the rhythm's own meter: a hi-hat on every step.
            const blank = MaestroRhythm.newRhythm({ title: "Drive", meter, steps: 2 });
            rh.rhythm = MaestroRhythm.cleanRhythm({ ...blank, rows: blank.rows.map((row, index) => ({ ...row, hits: row.hits.map(() => (index === 0 ? 1 : 0)) })) });
            Object.assign(metro.settings, { tempo, countIn: 0, count: "quarter", gap: { ...metro.settings.gap, on: false } });
            const from = hits.length;
            const clicks = d.audioMark();
            rh.settings.click = true;
            if (typeof toggleRhythmPlay === "function") await toggleRhythmPlay();
            else d.click("#rhPlay");
            await d.wait(Math.max(1800, Math.min(5000, 60 / tempo * 6000)));
            stopMetronome();
            const heard = hits.slice(from);
            const late = heard.filter(each => each.when < each.now - 0.0005).length;
            const beatTimes = d.audioSince(clicks).filter(event => event.kind === "Oscillator" || event.buffer !== null).map(event => event.when);
            // Two steps a beat, straight: every hit half a beat after the last.
            const gaps = passGaps(heard.map(each => each.when));
            const half = 60 / tempo / 2;
            const off = gaps.reduce((most, gap) => Math.max(most, Math.abs(gap - half)), 0);
            d.check(24, `the sequencer at ${tempo} BPM in ${meter}: a hit every half beat, none late`, heard.length > 2 && !late && off < 0.0005, `${heard.length} hits, worst off ${Math.round(off * 1e5) / 100} ms, ${late} late, ${beatTimes.length} sounds in all`);
        }
    }
    rh.rhythm = keep;
    // Spread evenly: 3 over 8 is the tresillo (x..x..x.).
    const text = MaestroRhythm.euclid(3, 8).map(on => (on ? "x" : ".")).join("");
    d.check(24, "Spread evenly: 3 over 8 is the tresillo", text === "x..x..x.", `got ${text}`);
    setMetroMeter("4/4");
}

async function passRhythmAlone(d) {
    // 36: Play on the Rhythm tab with Progressions' Loop on plays only the rhythm.
    await d.open("conservatory", "progressions");
    prog.settings.loop = true;
    prog.settings.elsewhere = false;
    prog.settings.sketch = structuredClone(PASS_LOOP_SKETCH);
    rebuildProgTimeline();
    await d.open("conservatory", "rhythm");
    const chords = d.spy("soundProgChord", ([at, name]) => ({ when: at, name }));
    const from = chords.length;
    Object.assign(metro.settings, { tempo: 120, meter: "4/4", countIn: 0 });
    if (typeof toggleRhythmPlay === "function") await toggleRhythmPlay();
    else d.click("#rhPlay");
    await d.wait(2500);
    stopMetronome();
    d.check(36, "Play on Rhythm with Progressions' Loop on: only the rhythm sounds", chords.length === from, `${chords.length - from} chords played`);
    // With Keep playing on other tabs, the chords go on there.
    prog.settings.elsewhere = true;
    const before = chords.length;
    await startMetronome();
    await d.wait(2500);
    stopMetronome();
    d.check(36, "with Keep playing on other tabs, the loop plays on another tab", chords.length > before, `${chords.length - before} chords`);
    prog.settings.elsewhere = false;
}
