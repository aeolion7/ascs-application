"use strict";

// 2.18.0: what Preferences › iPhone Sync and the attention list say.
(function () {
    const P = globalThis.MaestroPhoneSync;
    const { check, equal } = globalThis.TestHarness;
    const now = new Date(2026, 11, 11, 22, 0, 0);     // Dec 11, 2026, 10:00 PM
    const fingerprint = "C7DB1801968820A66BD6A2FDB845ED97E4683A3ABB0912B57DF38DF62B89C4F3";
    const paired = {
        type: "phoneSync", full: true, installed: true, pairing: false, changingFirewall: false,
        state: "running", message: "", port: 5240, user: "maestro", paired: true, phone: "192.168.68.52", address: "192.168.68.53",
        networkName: "jowifi 6", fingerprint, daysLeft: 812, enabled: true, addresses: ["192.168.56.1", "192.168.68.53", "10.2.0.2"],
        firewall: { state: "ready", rule: "right", detail: "" },
        log: { seen: "2026-12-11 21:13:05", seenFrom: "192.168.68.52", failures: 0, lastFailure: "", failedFrom: "", handshakes: 0 }
    };
    const withChanges = changes => ({ ...paired, ...changes });

    equal("phone: home addresses pass", ["192.168.68.52", "10.0.0.2", "172.31.255.1"].filter(P.isAddress).length, 3);
    equal("phone: others don't, as Maestro checks them", ["127.0.0.1", "8.8.8.8", "172.32.0.1", "192.168.068.53", "192.168.68.256", " 192.168.68.52", "192.168.68.52\n", "", null].filter(P.isAddress).length, 0);
    equal("phone: a log time is read as local time", P.parseLogTime("2026-12-11 21:13:05")?.getTime(), new Date(2026, 11, 11, 21, 13, 5).getTime());
    equal("phone: a time that isn't one isn't", [P.parseLogTime("2026-13-11 21:13:05"), P.parseLogTime("2026-12-11"), P.parseLogTime(5)].filter(Boolean).length, 0);

    const odd = P.clean({ state: "hacked", port: 70000, user: "Root!", phone: "8.8.8.8", fingerprint: "c7db", daysLeft: "soon",
        addresses: ["192.168.68.53", "8.8.8.8", "192.168.68.53", 7], firewall: { state: "open", rule: "all", detail: 5 }, log: { failures: -3, seen: "yesterday" } });
    check("phone: what isn't expected is dropped", odd.state === "off" && odd.port === 5240 && odd.user === "" && odd.phone === "" && odd.fingerprint === "" && odd.daysLeft === null);
    check("phone: only home addresses, once each", odd.addresses.join() === "192.168.68.53");
    check("phone: an unknown firewall state is unknown, with no rule", odd.firewall.state === "unknown" && odd.firewall.rule === "" && odd.firewall.detail === "" && odd.log.failures === 0 && odd.log.seen === null);
    check("phone: nothing at all is safe", P.clean(null).paired === false && P.clean(undefined).firewall === null && P.clean("x").log === null);

    equal("phone: the server's address for the iPhone", P.serverUrl(paired), "https://192.168.68.53:5240/maestro/");
    equal("phone: none without an address or a user", P.serverUrl(withChanges({ user: "" })) + P.serverUrl(withChanges({ address: "" })), "");
    equal("phone: the fingerprint in four lines of eight pairs", P.fingerprintLines(fingerprint).join("|"),
        "C7 DB 18 01 96 88 20 A6|6B D6 A2 FD B8 45 ED 97|E4 68 3A 3A BB 09 12 B5|7D F3 8D F6 2B 89 C4 F3");
    equal("phone: no lines for what isn't one", P.fingerprintLines("C7DB").length + P.fingerprintLines(fingerprint.toLowerCase()).length, 0);

    const addresses = ["192.168.56.1", "192.168.68.53", "10.2.0.2"];
    equal("phone: this PC's address on the iPhone's network comes first", P.defaultAddress(addresses, "192.168.68.52"), "192.168.68.53");
    equal("phone: else the one paired before", P.defaultAddress(addresses, "", "10.2.0.2"), "10.2.0.2");
    equal("phone: else the first", P.defaultAddress(addresses, "172.16.0.9"), "192.168.56.1");
    equal("phone: none when the PC has none", P.defaultAddress([], "192.168.68.52"), "");
    equal("phone: the iPhone's own address isn't offered as the PC's", P.defaultAddress(["192.168.68.52", "192.168.68.53"], "192.168.68.52"), "192.168.68.53");

    equal("phone: pairing needs the iPhone's address", P.pairProblem("", "192.168.68.53"), "Type the iPhone's address to pair.");
    equal("phone: on a home network", P.pairProblem("8.8.8.8", "192.168.68.53"), "That isn't an address on a home network.");
    equal("phone: and this PC's", P.pairProblem("192.168.68.52", ""), "This PC has no address on a home network.");
    equal("phone: not the same one", P.pairProblem("192.168.68.53", "192.168.68.53"), "The iPhone and the PC can't have the same address.");
    equal("phone: spaces around it are let go", P.pairProblem(" 192.168.68.52 ", "192.168.68.53"), "");

    equal("phone: running, with the last sync", P.describeState(paired, now).text, "Running. Last synced today at 9:13 PM.");
    equal("phone: running, with none yet", P.describeState(withChanges({ log: { seen: "" } }), now).text, "Running. No sync since it started.");
    equal("phone: with what hasn't reached the iPhone", P.describeState(withChanges({ waiting: 2 }), now).text, "Running. Last synced today at 9:13 PM. 2 waiting: pull down on Calendars on the iPhone.");
    equal("phone: or that everything has", P.describeState(withChanges({ waiting: 0 }), now).text, "Running. Last synced today at 9:13 PM. The iPhone has the latest changes.");
    equal("phone: one change, in gold on the Calendar page", JSON.stringify(P.describeWaiting(1)),
        JSON.stringify({ short: "iPhone: 1 waiting", text: "1 waiting: pull down on Calendars on the iPhone.", tone: "gold" }));
    check("phone: none is no cause for gold", P.describeWaiting(0).tone === "" && P.describeWaiting(0).short === "iPhone up to date");
    const at = Math.floor(new Date(2026, 11, 11, 20, 5).getTime() / 1000);
    const refusal = (changes = {}) => ({ at, method: "PUT", status: 412, there: true, title: "Gaming stuff", ...changes });
    const one = withChanges({ refused: { count: 1, items: [refusal()] } });
    const several = withChanges({ refused: { count: 23, items: [refusal(), refusal({ at: at - 60, method: "DELETE", title: "" }), refusal({ at: at - 90, there: false, title: "" }), refusal({ at: at - 100, status: 507 })] } });
    check("phone refused: none, or not paired, says nothing", P.describeRefused(withChanges({}), now) === null && P.describeRefused(withChanges({ refused: { count: 0, items: [] } }), now) === null
        && P.describeRefused({ ...one, paired: false }, now) === null && P.describeRefused(null, now) === null);
    equal("phone refused: what to do about one", P.describeRefused(one, now).advice, "A change from the iPhone was refused. If it's missing there, sync, then make it again.");
    equal("phone refused: and about several", P.describeRefused(several, now).advice, "23 changes from the iPhone were refused. If one's missing there, sync, then make it again.");
    equal("phone refused: which event, when and why", JSON.stringify(P.describeRefused(several, now).items.map(item => `${item.title} | ${item.detail}`)), JSON.stringify([
        "Gaming stuff | Change refused today at 8:05 PM: it had changed in Maestro since the iPhone last synced.",
        "(No title) | Deletion refused today at 8:04 PM: it had changed in Maestro since the iPhone last synced.",
        "An event deleted in Maestro | Change refused today at 8:03 PM: it had been deleted in Maestro.",
        "Gaming stuff | Change refused today at 8:03 PM: the calendar server refused it (507)."]));
    equal("phone refused: those not listed are counted", P.describeRefused(several, now).more, "And 19 more.");
    equal("phone refused: dismissed by the newest one's time and how many", P.describeRefused(several, now).key, `${at}|23`);
    equal("phone refused: first on the Calendar page, with what's waiting in its tooltip", JSON.stringify(P.describeLine(2, one)),
        JSON.stringify({ short: "iPhone: 1 refused", text: "A change from the iPhone was refused: see Preferences › iPhone Sync. 2 waiting: pull down on Calendars on the iPhone.", tone: "burgundy" }));
    check("phone refused: with none, that line is as it was", P.describeLine(0, withChanges({})).short === "iPhone up to date" && P.describeLine(null, null) === null && P.describeLine(null, one).short === "iPhone: 1 refused");
    const listed = P.attention(one).find(item => item.key.startsWith("phone-refused"));
    equal("phone refused: on the attention list", `${listed?.tone} | ${listed?.title} | ${listed?.detail}`, "burgundy | A change from the iPhone was refused | Gaming stuff: it had changed in Maestro since the iPhone last synced.");
    equal("phone refused: several are named there", P.attention(several).at(-1).detail, "Gaming stuff, (No title) and 21 more.");
    check("phone refused: their list opens from there, and from the module's heading row", listed?.action === "phoneRefused" && P.describeRefused(one, now).open === "1 refused…" && P.describeRefused(several, now).open === "23 refused…");
    check("phone refused: another one shows again after Dismiss all", P.attention(one).at(-1).key !== P.attention(several).at(-1).key);
    const tidied = P.clean({ refused: { count: -3, items: [refusal({ at: "x" }), null, refusal({ status: "412" }), refusal({ title: "x".repeat(500) })] } }).refused;
    check("phone refused: only what's expected is read", tidied.count === 1 && tidied.items.length === 1 && tidied.items[0].title.length === 120);
    check("phone: nothing is said when it isn't known", [null, undefined, -1, "2", 1.5].every(n => P.describeWaiting(n) === null) && P.clean({ waiting: -1 }).waiting === null);
    equal("phone: off, the firewall ready", P.describeState(withChanges({ enabled: false, state: "off" }), now).text, "Off.");
    equal("phone: off, waiting for the firewall", P.describeState(withChanges({ enabled: false, state: "off", firewall: { state: "missing", rule: "missing" } }), now).text, "Off. It can be turned on once Windows Firewall lets the iPhone in.");
    const failed = P.describeState(withChanges({ state: "failed", message: "The iPhone's server stopped." }), now);
    check("phone: a server that stopped, in burgundy", failed.text === "The iPhone's server stopped." && failed.tone === "burgundy");
    const away = P.describeState(withChanges({ state: "away", message: "The PC isn't on the network the iPhone was paired on (jowifi 6)." }), now);
    check("phone: away from home, in gold", away.tone === "gold" && away.text.includes("jowifi 6"));
    equal("phone: pairing says so above all", P.describeState(withChanges({ pairing: true, state: "failed" }), now).text, "Pairing…");

    equal("phone: nothing refused says nothing", P.describeRefusals(paired, now), "");
    equal("phone: sign-ins refused and connections without TLS 1.3",
        P.describeRefusals(withChanges({ log: { failures: 3, lastFailure: "2026-12-11 19:38:23", failedFrom: "192.168.68.99", handshakes: 1 } }), now),
        "3 sign-ins refused, the last today at 7:38 PM from 192.168.68.99; 1 connection without TLS 1.3 refused.");

    const fw = changes => P.describeFirewall(withChanges({ firewall: { state: "ready", rule: "right", detail: "", ...changes } }));
    check("phone: a ready firewall offers nothing to press", fw({}).button === "" && fw({}).tone === "" && fw({}).text === "Lets in the iPhone alone, on Wi-Fi.");
    check("phone: no rule offers Allow, in gold", fw({ state: "missing", rule: "missing" }).button === "Allow…" && fw({ state: "missing", rule: "missing" }).tone === "gold");
    equal("phone: a wrong rule says how, and offers to put it right", JSON.stringify(fw({ state: "differs", rule: "differs", detail: "it's for another kind of network" })),
        JSON.stringify({ text: "The rule isn't right: it's for another kind of network.", tone: "gold", button: "Put right…" }));
    check("phone: another rule letting more in is burgundy, with nothing to press when the rule is right", fw({ state: "wider", detail: "Another rule…" }).tone === "burgundy" && fw({ state: "wider", detail: "Another rule…" }).button === "");
    check("phone: a block or a firewall that's off are burgundy too", fw({ state: "blocked", detail: "x" }).tone === "burgundy" && fw({ state: "off", detail: "y" }).tone === "burgundy");
    equal("phone: while Windows asks, nothing to press", JSON.stringify(P.describeFirewall(withChanges({ changingFirewall: true, firewall: { state: "missing", rule: "missing" } }))), JSON.stringify({ text: "Waiting for Windows…", tone: "", button: "" }));
    equal("phone: before a full reading, checking", P.describeFirewall(withChanges({ firewall: undefined })).text, "Checking…");

    equal("phone: a certificate with time left", P.describeCertificate(paired).text, "Valid for 812 more days.");
    check("phone: due for renewal within 30 days, in gold", P.describeCertificate(withChanges({ daysLeft: 30 })).tone === "gold" && P.describeCertificate(withChanges({ daysLeft: 1 })).text === "Expires in 1 day. Pair again to renew it.");
    check("phone: expired, in burgundy", P.describeCertificate(withChanges({ daysLeft: 0 })).tone === "burgundy" && P.describeCertificate(withChanges({ daysLeft: -5 })).tone === "burgundy");

    equal("phone: nothing needs attention while all is well", P.attention(paired).length, 0);
    equal("phone: renewal is on the list", P.attention(withChanges({ daysLeft: 21 })).map(item => `${item.key}|${item.tone}|${item.title}|${item.action}`).join(), "phone-renew|gold|iPhone sync's certificate expires in 21 days|phone");
    equal("phone: and an expired certificate", P.attention(withChanges({ daysLeft: 0 }))[0]?.key, "phone-expired");
    equal("phone: a server that stopped while on", P.attention(withChanges({ state: "failed", message: "It stopped." })).map(item => `${item.key}|${item.detail}`).join(), "phone-failed|It stopped.");
    equal("phone: waiting for the firewall while on", P.attention(withChanges({ state: "firewall", message: "x" }))[0]?.key, "phone-firewall");
    equal("phone: nothing while off or unpaired", P.attention(withChanges({ enabled: false, state: "failed" })).length + P.attention(withChanges({ paired: false, daysLeft: 0 })).length, 0);
})();
