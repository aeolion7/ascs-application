"use strict";
// maestro drive plan "pass-layout" (2.12.1): the large pass's layout parts
// (pages and tabs at the window sizes and text sizes the items name), in the
// real page with the user's data. Every page and tab at 2540 x 1224,
// 1920 x 1080 and 1600 x 1000, at Default, Larger and Largest text: nothing
// past the window's edges unless a scroller holds it, no two controls drawn
// over each other, and every popover opened from a chip or menu on screen,
// whole, without scrolling sideways. Screenshots of every page at 2540 and
// 1600 for a glance at the colors (item 118). One run.

const PASS_SIZES = [[2540, 1224], [1920, 1080], [1600, 1000]];
const PASS_TEXT = [100, 110, 120];

async function drivePlan(d) {
    await d.wait(2500);
    const views = [...validViews];
    const summary = { panels: 0, popovers: 0 };
    for (const [width, height] of PASS_SIZES) {
        await d.resize(width, height);
        await d.wait(500);
        // A window can't be larger than the display: one that didn't get its
        // size would fail for the wrong reasons, so its size isn't judged.
        if (Math.abs(innerWidth - width) > 4 || Math.abs(innerHeight - height) > 4) {
            d.check("layout", `the window at ${width}x${height}`, false, `got ${innerWidth}x${innerHeight}, as the display is smaller: this size isn't judged`);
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
