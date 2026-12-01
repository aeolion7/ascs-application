"use strict";
// maestro drive plan "pass-details" (2.12.1): large-pass parts no other plan,
// smoke check or unit test reaches (27, 38, 44, 70, 92), numbered as in
// tests\manual\large-pass.md. One run.

async function drivePlan(d) {
    await d.wait(2500);
    await d.resize(2540, 1224);
    await d.section("92 icon names", () => passIconNames(d));
    await d.section("27 drills", () => passDrills(d));
    await d.section("44 triplets", () => passTriplets(d));
    await d.section("70 ledger lines", () => passLedgerHover(d));
    await d.section("38 rhythm buttons", () => passRhythmButtons(d));
    return {};
}

// Every button that shows only an icon has a name: aria-label or a tooltip.
async function passIconNames(d) {
    const nameless = new Set();
    let seen = 0;
    const look = () => {
        for (const button of document.querySelectorAll(".view.active button, .view.active [role='button']")) {
            if (!d.visible(button) || !button.querySelector("svg")) continue;
            const words = [...button.childNodes].filter(node => node.nodeType === 3 || (node.nodeType === 1 && node.tagName !== "svg" && d.visible(node))).map(node => node.textContent).join("").trim();
            if (words) continue;
            seen++;
            if (!(button.getAttribute("aria-label") || button.title || button.getAttribute("aria-labelledby"))) nameless.add(`${document.querySelector(".view.active").id}: ${button.id || button.className}`);
        }
    };
    for (const view of validViews) {
        navigate(view);
        await d.wait(400);
        const tabs = d.tabs();
        for (const tab of tabs.length ? tabs : [null]) {
            if (tab) {
                d.click(tab);
                await d.wait(300);
            }
            look();
        }
    }
    d.check(92, `every icon-only button (${seen} seen, every page and tab) has a name for screen readers and a tooltip`, !nameless.size, [...nameless].slice(0, 8).join("; "));
    // At 1600 wide, Chords' Strum keeps its word.
    await d.resize(1600, 1000);
    await d.open("conservatory", "chords");
    await d.wait(300);
    const strum = $("consChordStrum");
    d.check(92, "at 1600 wide, Chords' Strum shows its word", Boolean(strum) && /Strum/.test(strum.textContent) && d.visible(strum.querySelector("span") ?? strum), `"${strum?.textContent.trim()}"`);
    await d.resize(2540, 1224);
}

// Each drill at each subdivision: notes evenly spaced at the tempo, each lit as it sounds.
async function passDrills(d) {
    await d.open("conservatory", "scales");
    const played = d.spy("startConsVoice", ([context, midi, when]) => ({ midi, when, now: context.currentTime }));
    const lit = d.spy("lightConsSounding", ([midi]) => ({ midi, audio: metro.context?.currentTime ?? 0 }));
    const tempo = 240;
    const keep = { tempo: metro.settings.tempo, count: metro.settings.count, drill: cons.settings.drill, chord: cons.chord };
    metro.settings.tempo = tempo;
    cons.chord = -1;
    const problems = [];
    let runs = 0;
    for (const drill of Object.keys(MaestroMusic.DRILLS)) {
        for (const count of Object.keys(MaestroMetronome.COUNTS)) {
            cons.settings.drill = drill;
            metro.settings.count = count;
            const fromPlayed = played.length, fromLit = lit.length;
            await playConsScale();
            const want = MaestroMusic.drillNotes(consShownNotes().map(note => 48 + ((note.pc - consShownNotes()[0].pc + 12) % 12) + consShownNotes()[0].pc), drill).length;
            await d.until(() => !cons.scalePlay, 20000, "the drill to end").catch(() => stopConsScale());
            const notes = played.slice(fromPlayed);
            const gaps = notes.slice(1).map((note, index) => note.when - notes[index].when);
            const step = 60 / tempo / MaestroMetronome.COUNTS[count];
            const off = gaps.reduce((most, gap) => Math.max(most, Math.abs(gap - step)), 0);
            // Lit each frame since 2.12.1: the notes in the order they were lit, each change once.
            const litOrder = lit.slice(fromLit).map(each => each.midi).filter((midi, at, all) => midi !== null && midi !== all[at - 1]);
            const order = notes.map(note => note.midi).filter((midi, at, all) => midi !== all[at - 1]);
            runs++;
            if (notes.length !== want || off > 0.001) problems.push(`${drill}/${count}: ${notes.length} of ${want} notes, worst off ${Math.round(off * 1000)} ms`);
            else if (litOrder.join(",") !== order.join(",")) problems.push(`${drill}/${count}: lit ${litOrder.length} notes, played ${order.length}`);
        }
    }
    Object.assign(metro.settings, { tempo: keep.tempo, count: keep.count });
    cons.settings.drill = keep.drill;
    cons.chord = keep.chord;
    d.check(27, `each drill at each subdivision (${runs} runs at ${tempo} BPM): every note evenly spaced, each lit as it sounds`, !problems.length, problems.slice(0, 5).join("; "));
    d.needsYou(27, "the drills by ear", "timing and lighting checked on the audio clock");
}

// A triplet's 3 above its beam or bracket: never touching a stem, never cut off.
async function passTriplets(d) {
    await d.open("conservatory", "rhythm");
    const keep = rh.rhythm;
    const blank = MaestroRhythm.newRhythm({ title: "Drive triplets", meter: "4/4", steps: 3 });
    const pattern = [1, 1, 1, 1, 0, 1, 1, 1, 0, 0, 1, 1];
    setRhythm(MaestroRhythm.cleanRhythm({ ...blank, rows: blank.rows.map((row, index) => ({ ...row, hits: row.hits.map((_, at) => (index === 1 ? pattern[at % pattern.length] : 0)) })) }), {});
    await d.wait(400);
    const svgs = [...document.querySelectorAll("#consRhythmPanel svg")].filter(svg => d.visible(svg));
    const threes = svgs.flatMap(svg => [...svg.querySelectorAll("text")].filter(text => text.textContent.includes("")).map(text => ({ svg, text })));
    const problems = [];
    for (const { svg, text } of threes) {
        const box = text.getBoundingClientRect(), area = svg.getBoundingClientRect();
        if (box.top < area.top - 1 || box.bottom > area.bottom + 1 || box.left < area.left - 1 || box.right > area.right + 1) problems.push("a 3 is cut off");
        for (const mark of svg.querySelectorAll("line, rect, path")) {
            const other = mark.getBoundingClientRect();
            const stem = other.width <= 3 && other.height >= 8;
            if (stem && Math.min(box.right, other.right) - Math.max(box.left, other.left) > 0.5 && Math.min(box.bottom, other.bottom) - Math.max(box.top, other.top) > 0.5) problems.push("a 3 touches a stem");
        }
    }
    setRhythm(keep, {});
    d.check(44, `the Rhythm tab's triplets: ${threes.length} 3s drawn, none touching a stem or cut off`, threes.length > 0 && !problems.length, threes.length ? [...new Set(problems)].join("; ") : "no 3 drawn");
    d.needsYou(44, "triplets printed", "");
}

// Hovering far above the top line: the faint note and its ledger lines are drawn, inside the drawing.
async function passLedgerHover(d) {
    await d.open("conservatory", "counterpoint");
    const svg = $("cpStaff").querySelector("svg");
    if (!svg) throw new Error("No staff drawn.");
    const area = svg.getBoundingClientRect();
    const top = Math.min(...[...svg.querySelectorAll("line")].map(line => line.getBoundingClientRect().top).filter(y => y > area.top + 2));
    const x = area.left + area.width * 0.4;
    for (const y of [top - 30, top - 45]) {
        d.hoverAt($("cpStaff"), x, y);
        d.hoverAt(svg, x, y);
        await d.wait(120);
        const ghost = svg.querySelector(".cp-ghost");
        const box = ghost?.getBoundingClientRect();
        const ledgers = ghost ? [...ghost.querySelectorAll("line, rect, path")].filter(mark => mark.getBoundingClientRect().width > 6 && mark.getBoundingClientRect().height <= 3) : [];
        // Shown, not clipped: nothing else is drawn at the highest ledger line's middle. The faint
        // note ignores the pointer, so that spot finds the staff, or what holds it where the
        // lines run above the staff's box (2.14.6: only the staff was taken, so that failed).
        const highest = ledgers.sort((one, two) => one.getBoundingClientRect().top - two.getBoundingClientRect().top)[0];
        const spot = highest ? d.center(highest) : null;
        const atSpot = spot ? document.elementFromPoint(spot.x, spot.y) : null;
        const clipped = [...(function* (node) { while ((node = node.parentElement)) yield node; })(svg)].concat([svg]).find(node => /(hidden|clip)/.test(getComputedStyle(node).overflow) && node.getBoundingClientRect().top > (spot?.y ?? 0));
        d.check(70, `hovering ${top - y} px above the top line: the faint note and its ledger lines show, not cut off`, Boolean(ghost) && ledgers.length > 0 && !clipped && Boolean(atSpot && (atSpot === svg || svg.contains(atSpot) || atSpot.contains(svg))),
            ghost ? `${ledgers.length} ledger lines, highest at ${Math.round(spot?.y ?? 0)}, drawing from ${Math.round(area.top)}, clipped by ${clipped ? `${clipped.tagName.toLowerCase()}#${clipped.id || clipped.className}` : "nothing"}, on screen there: ${atSpot?.tagName ?? "nothing"}` : "no faint note");
        await d.capture(`ledger-${top - y}`);
    }
    d.leave($("cpStaff"));
}

// The Rhythm tab's On, Spread… and × buttons look like Maestro's others when focused and disabled.
async function passRhythmButtons(d) {
    await d.open("conservatory", "rhythm");
    const house = document.querySelector("#consRhythmPanel button.secondary") ?? document.querySelector("button.secondary");
    const theirs = [...document.querySelectorAll("#consRhythmPanel button")].filter(button => d.visible(button) && /^(On|Spread…|×)$/.test(button.textContent.trim()) || button.getAttribute("aria-label")?.startsWith("Remove"));
    if (!theirs.length) {
        d.check(38, "the Rhythm tab's row buttons", "none found");
        return;
    }
    const focusRing = button => {
        button.focus({ focusVisible: true });
        const style = getComputedStyle(button);
        const ring = style.outlineStyle !== "none" && parseFloat(style.outlineWidth) > 0 || style.boxShadow !== "none";
        button.blur();
        return ring;
    };
    const noRing = theirs.filter(button => !focusRing(button)).map(button => button.textContent.trim() || button.getAttribute("aria-label"));
    d.check(38, `the Rhythm tab's row buttons (${theirs.length}) show a focus ring like the house buttons`, !noRing.length || !focusRing(house), `no ring: ${noRing.slice(0, 4).join(", ")}`);
    d.needsYou(38, "hover by eye", "a script can't raise :hover");
}
