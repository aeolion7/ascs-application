"use strict";
// maestro drive plan "pass-calendar" (2.14.7): the calendar server for real,
// on a test calendar of the copy's own (the large manual pass's A5, and C15's
// Calendar). Run it with --runs 3. Phase 1: the server starts, an event is
// saved, and the run ends as a reload does, leaving the server running.
// Phase 2: Maestro adopts that server and finds the event, then ends as Exit
// does, which stops it. Phase 3: Maestro starts a server of its own and finds
// the event again.
// drive needs: calendar

const PASS_EVENT = "Drive event";

async function drivePlan(d) {
    const phase = Number(d.phase) || 1;
    await d.wait(2500);
    await d.resize(2540, 1224);
    await d.open("calendar");
    await d.until(() => calState.server.state === "running", 30000, "the calendar server").catch(() => false);
    const started = await passThisStart(d);
    d.check("A5", "the calendar server is running", calState.server.state === "running", `state ${calState.server.state}: ${calState.server.message}; log: ${started.slice(-300)}`);
    if (calState.server.state !== "running") return {};
    await d.until(() => calState.loaded && !calState.loading, 15000, "the calendar").catch(() => false);
    const adopted = /Calendar: adopted the running server/.test(started);
    const fresh = /Calendar: server started\./.test(started);

    if (phase === 1) {
        d.check("A5", "a new copy starts a server of its own", fresh && !adopted, started.slice(-300));
        if (!calState.calendars.length) {
            await calRequest("createCalendar", "drive", "", "", "Drive\n#2B0071");
            await passRefreshed(d);
        }
        openEventEditor({});
        $("calSummary").value = PASS_EVENT;
        $("calEventForm").requestSubmit();
        await d.until(() => passHasEvent(), 15000, "the event").catch(() => false);
        await d.wait(500);
        d.check("C15", "an event is saved on the server and shown", passHasEvent() && $("calendar").textContent.includes(PASS_EVENT), `calendars ${calState.calendars.length}, events ${calState.resources.size}, error "${calState.error}"`);
        d.check("A5", "a reload leaves the server running", String(await d.host("keepcalendar")) === "ok", "the hook couldn't keep it");
    } else if (phase === 2) {
        d.check("A5", "after a reload, Maestro adopts the server it left running", adopted && !fresh, started.slice(-300));
        d.check("C15", "the event is there", passHasEvent(), `events ${calState.resources.size}, error "${calState.error}"`);
    } else {
        d.check("A5", "after Exit, no server was left: Maestro starts its own", fresh && !adopted, started.slice(-300));
        d.check("C15", "the event was kept", passHasEvent(), `events ${calState.resources.size}, error "${calState.error}"`);
    }
    return {};
}

// Maestro's log since this copy started (the hook notes where it was).
async function passThisStart(d) {
    return String(await d.host("logsince"));
}

function passHasEvent() {
    return [...calState.resources.values()].some(resource => resource.parsed?.master?.summary === PASS_EVENT);
}

async function passRefreshed(d) {
    refreshCalendar();
    await d.wait(300);
    await d.until(() => calState.loaded && !calState.loading, 15000, "the calendar").catch(() => false);
}
