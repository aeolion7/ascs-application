"use strict";
// maestro drive plan "pass-printer" (2.15.0): the Podium's Printer module in a
// copy, end to end but for the network. The copy has no printer settings, so
// the drive hook stands in for them, and its helper may only play a recording
// kept in the copy (Isolate_MayRun): a print preparing, printing, with an error
// code, then paused. Maestro starts the helper when the module shows, the
// module draws what it plays; at the recording's end the printer goes quiet,
// and the module keeps the paused print, saying since when, while Maestro's log
// notes it; and once the module is hidden the helper stops itself within its
// 20-second lease. Meanwhile its maintenance log is kept in the copy's data:
// a task added, given an interval and done today is written there as sent, a
// refused one leaves the file as it was, and the log comes back from the file.
// One run.

async function drivePlan(d) {
    await d.wait(2500);
    await d.resize(2540, 1224);
    await d.section("shown", () => passShown(d));
    await d.section("care", () => passCare(d));
    await d.section("quiet", () => passQuiet(d));
    await d.section("hidden", () => passHidden(d));
    const log = String(await d.host("logsince"));
    const starts = (log.match(/Printer: started the status helper/g) || []).length;
    d.check("printer", "Maestro started the helper once, and logged it", starts === 1, `${starts} starts`);
    return {};
}

async function passShown(d) {
    const off = String(await d.host("printer", "running"));
    d.check("printer", "no helper runs before the module shows", off === "0", off);
    await d.host("printer", "on");
    navigate("home");
    const shown = { ...MaestroHomeLayout.defaults() };
    shown.hidden = shown.hidden.filter(id => id !== "printer");
    changeHomeLayout(shown);
    const asked = d.spy("send", ([type]) => ({ type: String(type ?? "") }));
    askHomeExtras(true);
    await d.until(() => printerView?.state === "connected" && printerView.print?.stage === "PAUSE", 20000, "the recording played to its pause").catch(() => false);
    const running = String(await d.host("printer", "running"));
    d.check("printer", "the module asked, and Maestro started its helper", asked.some(call => call.type === "GetPrinter") && running === "1", `asked ${asked.some(call => call.type === "GetPrinter")}, running ${running}`);
    // The module's text with its state, which sits beside its name.
    const text = $("homePrinter").closest(".module").textContent;
    d.check("printer", "the module shows the recorded print: paused, job, layer, temperatures, error code",
        /Paused/.test(text) && /Calibration cube/.test(text) && /Layer\s*50 \/ 120/.test(text) && /Nozzle\s*220°/.test(text) && /0700_8000_0001_0001/.test(text), text.replace(/\s+/g, " ").slice(0, 300));
    const swatches = [...$("homePrinter").querySelectorAll(".printer-tray")];
    d.check("printer", "four AMS spools, the second in use, each with grams and meters left", swatches.length === 4 && swatches[1].classList.contains("is-active") && swatches.every(item => /\d+% left, about [\d,]+ g and [\d,]+ m/.test(item.title)), swatches.map(item => item.title).join(" | "));
    const saved = String(await d.host("read", "printer-status.json"));
    d.check("printer", "the helper's file is in the copy's data, without the copy's settings", /"state":"connected"/.test(saved) && !/AccessCode|secrets/i.test(saved), saved.slice(0, 200));
}

async function passCare(d) {
    const replies = d.spy("receivePrinterCare", ([data]) => ({ count: Array.isArray(data?.tasks) ? data.tasks.length : -1 }));
    await d.until(() => printerCare !== null, 10000, "the maintenance log").catch(() => false);
    d.check("care", "the module asked for its maintenance log", printerCare !== null, "no log came");
    // The copy's data is a copy of yours: its log starts empty here.
    await d.host("write", "printer-care.txt|");
    printerCare = null;
    send("GetPrinterCare");
    await d.until(() => printerCare !== null, 10000, "the emptied log").catch(() => false);
    d.check("care", "an empty log comes back empty", Array.isArray(printerCare) && printerCare.length === 0, JSON.stringify(printerCare));
    const answered = async (before, what) => d.until(() => replies.length > before, 10000, what).catch(() => false);
    $("homePrinterCareButton").click();
    let before = replies.length;
    $("printerCareName").value = "Cold pull";
    $("printerCareAdd").requestSubmit();
    await answered(before, "the added task, sent back");
    before = replies.length;
    const every = $("printerCareList").querySelector('[data-part="every"]');
    every.value = "14";
    every.dispatchEvent(new Event("change"));
    await answered(before, "the interval, sent back");
    before = replies.length;
    $("printerCareList").querySelector('[data-part="done"]').click();
    await answered(before, "done today, sent back");
    const today = MaestroPrinter.dayOf(Date.now());
    const kept = String(await d.host("read", "printer-care.txt"));
    d.check("care", "a task added, given an interval and done today is kept in the copy's data as sent", kept === `task\tCold pull\t14\ndone\t${today}\n`, JSON.stringify(kept));
    d.check("care", "the log shows it done today, not due", /Done today · due in 14 days/.test($("printerCareList").textContent) && !$("homePrinterCareButton").classList.contains("is-due"), $("printerCareList").textContent.replace(/\s+/g, " ").slice(0, 200));
    before = replies.length;
    send("SavePrinterCare", "task\tCold pull\t999");
    await answered(before, "the refused log, sent back");
    const after = String(await d.host("read", "printer-care.txt"));
    d.check("care", "a log Maestro refuses says why, and the file is left as it was", after === kept && /every 0 to 730 days/.test($("printerCareStatus").textContent), `${JSON.stringify(after)} / ${$("printerCareStatus").textContent}`);
    togglePrinterCare(false);
    printerCare = null;
    before = replies.length;
    send("GetPrinterCare");
    await answered(before, "the log, read again");
    d.check("care", "the log comes back from the file", printerCare?.length === 1 && printerCare[0].name === "Cold pull" && printerCare[0].every === 14 && printerCare[0].done[0] === today, JSON.stringify(printerCare));
}

async function passQuiet(d) {
    await d.until(() => printerView?.state === "unreachable", 40000, "the recording's end").catch(() => false);
    const text = $("homePrinter").closest(".module").textContent;
    d.check("printer", "at the recording's end, the module keeps the paused print, dimmed, saying since when",
        printerView?.state === "unreachable" && /Not heard from since/.test(text) && /Paused/.test(text) && $("homePrinter").classList.contains("is-stale"), text.slice(0, 200));
    const log = String(await d.host("logsince"));
    d.check("printer", "Maestro's log notes the printer going quiet, once", (log.match(/Printer: unreachable/g) || []).length === 1, (log.match(/.*Printer: .*/g) || []).join("; ").slice(0, 300));
}

async function passHidden(d) {
    changeHomeLayout({ ...MaestroHomeLayout.defaults() });
    const started = Date.now();
    let running = "1";
    while (running === "1" && Date.now() - started < 40000) {
        await d.wait(2000);
        running = String(await d.host("printer", "running"));
    }
    const seconds = Math.round((Date.now() - started) / 1000);
    d.check("printer", "with the module hidden, the helper stopped itself within its lease", running === "0" && seconds <= 30, `stopped ${running === "0"}, after about ${seconds} s`);
    await d.host("printer", "off");
}
