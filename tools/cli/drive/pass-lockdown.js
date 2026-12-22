"use strict";
// maestro drive plan "pass-lockdown" (2.20.0): the page's requests for browser
// permissions are refused at once, with no prompt (LockDownWebView in
// ASCS.ahk), while the page's own sound may still start: autoplay is the one
// kind left as WebView2 has it. A prompt would sit unanswered in a run that
// nobody sees, so each request has 5 s to be answered. Notifications and
// location are asked for because neither needs the window in front, which a
// drive run never is. One run.

async function drivePlan(d) {
    await d.wait(2500);
    const asks = [
        ["notifications", () => Notification.requestPermission()],
        ["your location", () => new Promise(resolve => navigator.geolocation.getCurrentPosition(
            () => resolve("granted"),
            error => resolve(error.code === error.PERMISSION_DENIED ? "denied" : `error ${error.code}`)))],
    ];
    for (const [what, ask] of asks) {
        const started = performance.now();
        const answer = await Promise.race([
            Promise.resolve().then(ask).catch(error => String(error?.name ?? error)),
            d.wait(5000).then(() => "no answer in 5 s"),
        ]);
        const ms = Math.round(performance.now() - started);
        d.check("T7", `asking for ${what} is refused at once, with no prompt`, answer === "denied" && ms < 2000, `${answer} after ${ms} ms`);
    }
    const context = new AudioContext();
    await Promise.race([context.resume(), d.wait(3000)]);
    d.check("T7", "the page's own sound can still start (autoplay isn't refused)", context.state === "running", `the audio context is ${context.state}`);
    await context.close();
    const log = String(await d.host("logsince"));
    const refused = log.match(/Refused the page a browser permission \(kind \d+\)/g) || [];
    d.check("T7", "Maestro's log names each refusal once, and none is autoplay (kind 9)",
        refused.includes("Refused the page a browser permission (kind 4)") && refused.length === new Set(refused).size && !refused.some(line => line.includes("(kind 9)")),
        refused.join("; ") || "no refusal in the log");
    d.check("T7", "the window's lockdown logged no failure", !/WebView (permission requests aren't refused|form filling wasn't turned off|file drops weren't turned off|downloads aren't canceled)/.test(log),
        (log.match(/.*WebView (permission|form|file|downloads).*/g) || []).join("; "));
    return {};
}
