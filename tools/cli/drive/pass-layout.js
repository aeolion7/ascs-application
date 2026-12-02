"use strict";
// maestro drive plan "pass-layout" (2.12.1): the large pass's layout parts
// (pages and tabs at the window sizes and text sizes the items name), in the
// real page with the user's data. Every page and tab at 2540 x 1224,
// 1920 x 1080 and 1600 x 1000, the smallest window (2.14.7), at
// Default, Larger and Largest text: nothing
// past the window's edges unless a scroller holds it, no two controls drawn
// over each other, and every popover opened from a chip or menu on screen,
// whole, without scrolling sideways. Screenshots of every page at 2540 and
// 1600 for a glance at the colors (item 118). One run.

// The last is the smallest the window goes (ASCS_MinWidth x ASCS_MinHeight),
// judged at the size Windows gives the page, so a window that can't go that
// small is judged at its own smallest (760 x 520 until 2.14.7, where the pages
// didn't fit and were never meant to).
const PASS_SIZES = [[2540, 1224], [1920, 1080], [1600, 1000, "smallest"]];
const PASS_TEXT = [100, 110, 120];

async function drivePlan(d) {
    await d.wait(2500);
    const views = [...validViews];
    const summary = { panels: 0, popovers: 0 };
    for (const [askedWidth, askedHeight, smallest] of PASS_SIZES) {
        await d.resize(askedWidth, askedHeight);
        await d.wait(500);
        const width = smallest ? innerWidth : askedWidth, height = smallest ? innerHeight : askedHeight;
        // A window can't be larger than the display: one that didn't get its
        // size would fail for the wrong reasons, so its size isn't judged.
        const missed = smallest ? innerWidth > askedWidth + 40 || innerHeight > askedHeight + 40 : Math.abs(innerWidth - width) > 4 || Math.abs(innerHeight - height) > 4;
        if (missed) {
            d.check("layout", `the window at ${askedWidth}x${askedHeight}`, false, `got ${innerWidth}x${innerHeight}: this size isn't judged`);
            continue;
        }
        for (const text of PASS_TEXT) {
            await d.textSize(text);
            await d.wait(200);
            for (const view of views) {
                await d.section(`${view} at ${width}x${height}, text ${text}`, async () => {
                    navigate(view);
                    await d.wait(500);
                    const tabs = d.tabs();
                    for (const tab of tabs.length ? tabs : [null]) {
                        if (tab) {
                            d.click(tab);
                            await d.wait(400);
                        }
                        const where = `${view}${tab ? ` › ${tab.textContent.trim()}` : ""} at ${width}x${height}, text ${text}`;
                        const root = document.querySelector(".view.active");
                        summary.panels++;
                        const past = passPastWindow(d, root);
                        d.check("layout", `${where}: nothing past the window`, !past.length, past.slice(0, 4).join("; "));
                        const overlaps = passOverlaps(d, root);
                        d.check("layout", `${where}: no controls drawn over each other`, !overlaps.length, overlaps.slice(0, 4).join("; "));
                        // 2.14.7: what's drawn besides controls.
                        const drawn = passDrawn(d, root);
                        d.check("layout", `${where}: no control drawn over text`, !drawn.controlsOverText.length, drawn.controlsOverText.slice(0, 4).join("; "));
                        d.check("layout", `${where}: no text drawn over text`, !drawn.textOverText.length, drawn.textOverText.slice(0, 4).join("; "));
                        d.check("layout", `${where}: no cards drawn over each other`, !drawn.cards.length, drawn.cards.slice(0, 4).join("; "));
                        d.check("layout", `${where}: no text cut off`, !drawn.cut.length, drawn.cut.slice(0, 4).join("; "));
                        const off = await passPopovers(d, root);
                        summary.popovers += off.opened;
                        d.check("layout", `${where}: ${off.opened} popover(s) open on screen, whole`, !off.problems.length, off.problems.slice(0, 4).join("; "));
                    }
                    if (text === 100 && width !== 1920) await d.capture(`${view}-${width}`);
                });
            }
        }
    }
    await d.textSize(100);
    await d.resize(2540, 1224);
    navigate(views[0]);
    return summary;
}

const passName = element => `${element.tagName.toLowerCase()}${element.id ? `#${element.id}` : ""}${[...element.classList].slice(0, 2).map(name => `.${name}`).join("")}`;

// The nearest ancestor that clips or scrolls sideways.
function passClipper(element) {
    for (let node = element.parentElement; node; node = node.parentElement) {
        if (/(auto|scroll|hidden|clip)/.test(getComputedStyle(node).overflowX)) return node;
    }
    return null;
}

// Visible elements past the window's left or right edge, unless an ancestor
// that's itself inside the window scrolls or clips them.
function passPastWindow(d, root) {
    const found = [];
    for (const element of root.querySelectorAll("*")) {
        if (!d.visible(element)) continue;
        const box = element.getBoundingClientRect();
        if (box.right <= innerWidth + 1 && box.left >= -1) continue;
        const clipper = passClipper(element);
        const held = clipper && clipper.getBoundingClientRect().right <= innerWidth + 1 && clipper.getBoundingClientRect().left >= -1;
        if (!held) found.push(`${passName(element)} ${box.right > innerWidth ? `${Math.round(box.right - innerWidth)} px past the right` : `${Math.round(-box.left)} px past the left`}`);
        if (found.length >= 10) break;
    }
    return found;
}

// Buttons, fields and chips that cover one another by more than 2 px each way
// (neither inside the other).
function passOverlaps(d, root) {
    const controls = [...root.querySelectorAll("button, select, input:not([type=hidden]), [role='tab']")]
        .filter(element => d.visible(element) && !element.closest("[hidden], .prog-pop, [role='dialog']"));
    // What shows of each: its box cut to every ancestor that clips or scrolls.
    const boxes = controls.map(element => {
        let { left, top, right, bottom } = element.getBoundingClientRect();
        for (let node = element.parentElement; node; node = node.parentElement) {
            const style = getComputedStyle(node);
            if (!/(auto|scroll|hidden|clip)/.test(`${style.overflowX} ${style.overflowY}`)) continue;
            const clip = node.getBoundingClientRect();
            left = Math.max(left, clip.left); top = Math.max(top, clip.top);
            right = Math.min(right, clip.right); bottom = Math.min(bottom, clip.bottom);
        }
        return { left, top, right, bottom };
    });
    const found = [];
    for (let one = 0; one < controls.length && found.length < 6; one++) {
        for (let two = one + 1; two < controls.length; two++) {
            if (controls[one].contains(controls[two]) || controls[two].contains(controls[one])) continue;
            if (passOverlapMeant(controls[one], controls[two])) continue;
            const a = boxes[one], b = boxes[two];
            const wide = Math.min(a.right, b.right) - Math.max(a.left, b.left), tall = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
            if (wide > 2 && tall > 2) found.push(`${passName(controls[one])} and ${passName(controls[two])} by ${Math.round(wide)}x${Math.round(tall)} px`);
        }
    }
    return found;
}

// Overlaps that are meant: a saved chord's corner delete on its card, the
// windows drawn on an arrangement's monitor map, and Counterpoint's rule chip,
// drawn 4 px up into its problem's bottom padding (2.11.0).
function passOverlapMeant(one, two) {
    const both = selector => one.matches(selector) && two.matches(selector);
    const pair = (a, b) => (one.matches(a) && two.matches(b)) || (one.matches(b) && two.matches(a));
    return pair(".cons-saved-open", ".cons-saved-delete") || both(".ws-window") || pair(".cp-problem-open", ".cp-problem-rule");
}

// 2.14.7: what the page draws, not only its controls: a button over words,
// words over words, cards over cards, and words cut off by a box that doesn't
// scroll (shortened with "…" on purpose is fine). Each run of words is its
// text's own line boxes, cut to everything above it that clips or scrolls, so
// words scrolled out of sight don't count. Drawings (SVG) are left out: their
// marks overlap by design.
const PASS_CONTROLS = "button, select, input:not([type=hidden]), textarea, [role='tab']";

function passDrawn(d, root) {
    const clips = new Map();
    // The part of the window an element's contents can show in: its own box if
    // it clips or scrolls, and every such box above it. `cutOnly` counts only
    // the boxes that don't scroll, for words cut off.
    const showing = (element, cutOnly) => {
        const key = cutOnly ? "cut" : "all";
        if (!clips.has(element)) clips.set(element, {});
        const cache = clips.get(element);
        if (cache[key]) return cache[key];
        let area = element.parentElement && root.contains(element.parentElement) ? { ...showing(element.parentElement, cutOnly) } : { left: -1e9, top: -1e9, right: 1e9, bottom: 1e9 };
        const style = getComputedStyle(element);
        const overflow = `${style.overflowX} ${style.overflowY}`;
        if (cutOnly ? /(hidden|clip)/.test(overflow) && !/(auto|scroll)/.test(overflow) : /(auto|scroll|hidden|clip)/.test(overflow)) {
            const box = element.getBoundingClientRect();
            area = { left: Math.max(area.left, box.left), top: Math.max(area.top, box.top), right: Math.min(area.right, box.right), bottom: Math.min(area.bottom, box.bottom), by: element };
        }
        return (cache[key] = area);
    };
    const cut = (box, area) => ({ left: Math.max(box.left, area.left), top: Math.max(box.top, area.top), right: Math.min(box.right, area.right), bottom: Math.min(box.bottom, area.bottom) });
    const across = (a, b) => Math.min(a.right, b.right) - Math.max(a.left, b.left);
    const down = (a, b) => Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
    // Drawn: not in a closed details section (laid out but not drawn), not
    // invisible or faded out entirely, by itself or by anything above it.
    const shown = element => d.visible(element) && !element.closest("[hidden], .prog-pop, [role='dialog'], .sr-only")
        && element.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true });
    const quote = text => `"${text.trim().replace(/\s+/g, " ").slice(0, 24)}"`;

    // The words, outside controls (a control's own words are the controls check's).
    const runs = [];
    const range = document.createRange();
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        const parent = node.parentElement;
        if (!node.data.trim() || !parent || parent.closest(`svg, ${PASS_CONTROLS}`) || !shown(parent)) continue;
        range.selectNodeContents(node);
        const area = showing(parent, false), cutArea = showing(parent, true);
        for (const line of range.getClientRects()) {
            const box = cut(line, area);
            if (box.right - box.left <= 1 || box.bottom - box.top <= 1) continue;
            runs.push({ node, parent, box, line, cutArea });
        }
    }

    const controls = [...root.querySelectorAll(PASS_CONTROLS)].filter(shown)
        .map(element => ({ element, box: cut(element.getBoundingClientRect(), showing(element, false)) }))
        .filter(({ box }) => box.right - box.left > 1 && box.bottom - box.top > 1);
    const controlsOverText = [];
    for (const { element, box } of controls) {
        for (const run of runs) {
            if (controlsOverText.length >= 6) break;
            if (across(box, run.box) > 2 && down(box, run.box) > 2 && !passDrawnMeant(element, run.parent))
                controlsOverText.push(`${passName(element)} over ${quote(run.node.data)} by ${Math.round(across(box, run.box))}x${Math.round(down(box, run.box))} px`);
        }
    }

    // Words over words: by the top of each run, comparing only runs that share
    // rows. Lines set tight let a glyph box reach into the next line's, so a
    // collision has to cover a quarter of the shorter run's height.
    const textOverText = [];
    const byTop = [...runs].sort((a, b) => a.box.top - b.box.top);
    for (let one = 0; one < byTop.length && textOverText.length < 6; one++) {
        for (let two = one + 1; two < byTop.length && byTop[two].box.top < byTop[one].box.bottom; two++) {
            const a = byTop[one], b = byTop[two];
            if (a.node === b.node) continue;
            const tall = down(a.box, b.box), shorter = Math.min(a.box.bottom - a.box.top, b.box.bottom - b.box.top);
            if (across(a.box, b.box) > 2 && tall > 2 && tall > shorter / 4 && !passDrawnMeant(a.parent, b.parent))
                textOverText.push(`${quote(a.node.data)} and ${quote(b.node.data)} by ${Math.round(across(a.box, b.box))}x${Math.round(tall)} px`);
        }
    }

    // Cards over cards (neither inside the other).
    const cards = [];
    const modules = [...root.querySelectorAll(".module")].filter(shown)
        .map(element => ({ element, box: cut(element.getBoundingClientRect(), showing(element, false)) }));
    for (let one = 0; one < modules.length && cards.length < 6; one++) {
        for (let two = one + 1; two < modules.length; two++) {
            const a = modules[one], b = modules[two];
            if (a.element.contains(b.element) || b.element.contains(a.element)) continue;
            if (across(a.box, b.box) > 2 && down(a.box, b.box) > 2)
                cards.push(`${passName(a.element)} and ${passName(b.element)} by ${Math.round(across(a.box, b.box))}x${Math.round(down(a.box, b.box))} px`);
        }
    }

    // Words cut off by a box that doesn't scroll, unless shortened on purpose.
    const cutOff = [];
    for (const run of runs) {
        if (cutOff.length >= 6) break;
        const area = run.cutArea;
        const past = Math.max(area.left - run.line.left, run.line.right - area.right, area.top - run.line.top, run.line.bottom - area.bottom);
        if (past > 2 && !passShortenedOnPurpose(run.parent, area.by))
            cutOff.push(`${quote(run.node.data)} in ${passName(run.parent)}, ${Math.round(past)} px cut off by ${area.by ? passName(area.by) : "?"}`);
    }
    return { controlsOverText, textOverText, cards, cut: cutOff };
}

// Shortened with an ellipsis or a line clamp, between the words and the box
// that cuts them.
function passShortenedOnPurpose(element, by) {
    for (let node = element; node; node = node.parentElement) {
        const style = getComputedStyle(node);
        if (style.textOverflow === "ellipsis" || (style.webkitLineClamp && style.webkitLineClamp !== "none")) return true;
        if (node === by) break;
    }
    return false;
}

// Overlaps of words that are meant (none known yet).
function passDrawnMeant(one, two) {
    return false;
}

// Every chip or menu button on the open page that opens a panel: opened, the
// panel checked, and closed again with Escape (or a second click).
async function passPopovers(d, root) {
    const problems = [];
    let opened = 0;
    const buttons = [...root.querySelectorAll('button[aria-haspopup="dialog"][aria-controls], button[aria-haspopup="menu"][aria-controls]')]
        .filter(button => d.visible(button) && !button.disabled);
    for (const button of buttons) {
        const panel = document.getElementById(button.getAttribute("aria-controls"));
        if (!panel || !panel.hidden) continue;
        d.click(button);
        await d.paint();
        if (panel.hidden || !d.visible(panel)) continue;
        opened++;
        const name = (button.getAttribute("aria-label") || button.textContent || button.id).trim().replace(/\s+/g, " ").slice(0, 40);
        if (!d.onScreen(panel)) {
            const box = panel.getBoundingClientRect();
            problems.push(`${name}: panel at ${Math.round(box.left)},${Math.round(box.top)} to ${Math.round(box.right)},${Math.round(box.bottom)} in ${innerWidth}x${innerHeight}`);
        }
        if (panel.scrollWidth > panel.clientWidth + 2) problems.push(`${name}: scrolls sideways (${panel.scrollWidth} in ${panel.clientWidth} px)`);
        d.key("Escape", { code: "Escape" }, document.activeElement ?? panel);
        await d.paint();
        if (!panel.hidden) {
            d.click(button);
            await d.paint();
        }
        if (!panel.hidden) problems.push(`${name}: didn't close with Escape or a second click`);
    }
    return { opened, problems };
}
