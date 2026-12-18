"use strict";

// iPhone sync (2.18.0): what Preferences › iPhone Sync and the attention list
// say about the iPhone's calendar server. This file only turns Maestro's plain
// data into text; phonesyncview.js puts it on screen as text. Times come from
// MaestroBackups.when, so both modules say them alike.
globalThis.MaestroPhoneSync = (() => {
    const STATES = ["off", "starting", "running", "away", "failed", "firewall"];
    const FIREWALL_STATES = ["ready", "missing", "differs", "wider", "blocked", "off", "unknown", ""];
    const RULES = ["right", "differs", "missing", "leftover", ""];
    const RENEW_DAYS = 30;

    // An IPv4 address on a home network, written plainly, as Maestro checks it.
    function isAddress(text) {
        const parts = /^(0|[1-9]\d{0,2})\.(0|[1-9]\d{0,2})\.(0|[1-9]\d{0,2})\.(0|[1-9]\d{0,2})$/.exec(String(text ?? ""));
        if (!parts) return false;
        const [a, b, c, d] = parts.slice(1).map(Number);
        if ([a, b, c, d].some(n => n > 255)) return false;
        return a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168);
    }

    // A log time ("2026-12-11 19:38:22", local) as a Date, or null.
    function parseLogTime(text) {
        const parts = /^(\d{4})-(\d\d)-(\d\d) (\d\d):(\d\d):(\d\d)$/.exec(String(text ?? ""));
        if (!parts) return null;
        const [year, month, day, hour, minute, second] = parts.slice(1).map(Number);
        const date = new Date(year, month - 1, day, hour, minute, second);
        return date.getMonth() === month - 1 && date.getDate() === day && hour < 24 && minute < 60 ? date : null;
    }

    // Only what's expected, in the shape the rest of this file reads.
    function clean(state) {
        const text = (value, max = 200) => (typeof value === "string" ? value.slice(0, max) : "");
        const address = value => (isAddress(value) ? value : "");
        const count = value => (Number.isInteger(value) && value >= 0 ? value : 0);
        const firewall = state?.firewall;
        const log = state?.log;
        const refused = (Array.isArray(state?.refused?.items) ? state.refused.items : []).slice(0, 20)
            .filter(item => Number.isInteger(item?.at) && item.at > 0 && Number.isInteger(item.status))
            .map(item => ({ at: item.at, deleting: item.method === "DELETE", status: item.status, there: item.there === true, title: text(item.title, 120) }));
        return {
            installed: state?.installed === true,
            pairing: state?.pairing === true,
            changingFirewall: state?.changingFirewall === true,
            state: STATES.includes(state?.state) ? state.state : "off",
            message: text(state?.message, 300),
            port: Number.isInteger(state?.port) && state.port > 0 && state.port < 65536 ? state.port : 5240,
            user: /^[a-z][a-z0-9]{0,31}$/.test(String(state?.user ?? "")) ? state.user : "",
            paired: state?.paired === true,
            phone: address(state?.phone),
            address: address(state?.address),
            networkName: text(state?.networkName, 64),
            fingerprint: /^[0-9A-F]{64}$/.test(String(state?.fingerprint ?? "")) ? state.fingerprint : "",
            daysLeft: Number.isInteger(state?.daysLeft) ? state.daysLeft : null,
            waiting: Number.isInteger(state?.waiting) && state.waiting >= 0 ? state.waiting : null,
            refused: { count: refused.length ? Math.max(count(state.refused.count), refused.length) : 0, items: refused },
            enabled: state?.enabled === true,
            addresses: Array.isArray(state?.addresses) ? [...new Set(state.addresses.filter(isAddress))].slice(0, 16) : [],
            firewall: firewall && typeof firewall === "object" ? {
                state: FIREWALL_STATES.includes(firewall.state) ? firewall.state : "unknown",
                rule: RULES.includes(firewall.rule) ? firewall.rule : "",
                detail: text(firewall.detail, 300)
            } : null,
            log: log && typeof log === "object" ? {
                seen: parseLogTime(log.seen),
                seenFrom: address(log.seenFrom),
                failures: count(log.failures),
                lastFailure: parseLogTime(log.lastFailure),
                failedFrom: address(log.failedFrom),
                handshakes: count(log.handshakes)
            } : null
        };
    }

    // The address the calendar account on the iPhone is given.
    function serverUrl(state) {
        const sync = clean(state);
        return sync.address && sync.user ? `https://${sync.address}:${sync.port}/${sync.user}/` : "";
    }

    // The fingerprint as iOS shows it, pairs of hex digits, in four lines of 8.
    function fingerprintLines(fingerprint) {
        const pairs = /^[0-9A-F]{64}$/.test(String(fingerprint ?? "")) ? fingerprint.match(/../g) : [];
        return pairs.length ? [0, 8, 16, 24].map(start => pairs.slice(start, start + 8).join(" ")) : [];
    }

    // This PC's address to offer first: the one on the iPhone's network when
    // the iPhone's address is known, else the one paired before, else the first.
    function defaultAddress(addresses, phone, paired = "") {
        const list = Array.isArray(addresses) ? addresses.filter(isAddress) : [];
        const prefix = isAddress(phone) ? phone.split(".").slice(0, 3).join(".") + "." : "";
        return list.find(ip => prefix && ip.startsWith(prefix) && ip !== phone)
            ?? list.find(ip => ip === paired)
            ?? list[0]
            ?? "";
    }

    // Why the pairing form can't be sent yet, or "" when it can.
    function pairProblem(phone, address) {
        if (!String(phone ?? "").trim()) return "Type the iPhone's address to pair.";
        if (!isAddress(String(phone).trim())) return "That isn't an address on a home network.";
        if (!isAddress(address)) return "This PC has no address on a home network.";
        if (String(phone).trim() === address) return "The iPhone and the PC can't have the same address.";
        return "";
    }

    // Whether the iPhone has what changed here (2.18.0), from how many changes
    // it hasn't collected; null when there's nothing to say. `short` is for the
    // Calendar page, `text` for Preferences and the short one's tooltip.
    function describeWaiting(waiting) {
        if (!Number.isInteger(waiting) || waiting < 0) return null;
        if (!waiting) return { short: "iPhone up to date", text: "The iPhone has the latest changes.", tone: "" };
        return {
            short: `iPhone: ${waiting} waiting`,
            text: `${waiting} waiting: pull down on Calendars on the iPhone.`,
            tone: "gold"
        };
    }

    // Changes made on the iPhone that its server refused and nobody has
    // dismissed, newest first; null with none. `key` is what Maestro dismisses
    // them by. Why: the event had changed here, or gone, since the iPhone last
    // had it; or, for any other answer, the server's status.
    function describeRefused(state, now = new Date()) {
        const { paired, refused: { count, items } } = clean(state);
        if (!paired || !count) return null;
        const name = item => (item.there ? item.title || "(No title)" : "An event deleted in Maestro");
        const why = item => {
            if (item.status !== 412) return `the calendar server refused it (${item.status}).`;
            return item.there ? "it had changed in Maestro since the iPhone last synced." : "it had been deleted in Maestro.";
        };
        const title = count === 1 ? "A change from the iPhone was refused" : `${count} changes from the iPhone were refused`;
        const named = items.slice(0, 2).map(name);
        return {
            count,
            key: `${items[0].at}|${count}`,
            title,
            open: `${count} refused…`,
            advice: `${title}. If ${count === 1 ? "it's" : "one's"} missing there, sync, then make it again.`,
            detail: count === 1 ? `${named[0]}: ${why(items[0])}` : `${named.join(", ")}${count > 2 ? ` and ${count - 2} more` : ""}.`,
            items: items.map(item => ({ title: name(item), detail: `${item.deleting ? "Deletion" : "Change"} refused ${MaestroBackups.when(new Date(item.at * 1000), now)}: ${why(item)}` })),
            more: count > items.length ? `And ${count - items.length} more.` : ""
        };
    }

    // Beside Calendars, on the Calendar page, with room for one thing: what was
    // refused comes first, as it needs something done; what's waiting is then in
    // its tooltip.
    function describeLine(waiting, state) {
        const said = describeWaiting(waiting);
        const refused = describeRefused(state);
        if (!refused) return said;
        return {
            short: `iPhone: ${refused.count} refused`,
            text: `${refused.title}: see Preferences › iPhone Sync.${waiting > 0 ? ` ${said.text}` : ""}`,
            tone: "burgundy"
        };
    }

    const days = n => `${n} ${n === 1 ? "day" : "days"}`;

    // The line under the switch: how the server is doing. tone is "",
    // "gold" (waiting for something) or "burgundy" (something went wrong).
    function describeState(state, now = new Date()) {
        const sync = clean(state);
        if (sync.pairing) return { text: "Pairing…", tone: "" };
        if (!sync.enabled) {
            const ready = sync.firewall?.state === "ready";
            return { text: ready || !sync.firewall ? "Off." : "Off. It can be turned on once Windows Firewall lets the iPhone in.", tone: "" };
        }
        switch (sync.state) {
            case "starting":
                return { text: "Starting…", tone: "" };
            case "running":
                return {
                    text: [sync.log?.seen ? `Running. Last synced ${MaestroBackups.when(sync.log.seen, now)}.` : "Running. No sync since it started.",
                        describeWaiting(sync.waiting)?.text].filter(Boolean).join(" "),
                    tone: ""
                };
            case "away":
            case "firewall":
                return { text: sync.message || "Waiting.", tone: "gold" };
            case "failed":
                return { text: sync.message || "The iPhone's server stopped.", tone: "burgundy" };
            default:
                return { text: "On.", tone: "" };
        }
    }

    // Sign-ins refused and connections that weren't the iPhone's, or "".
    function describeRefusals(state, now = new Date()) {
        const log = clean(state).log;
        if (!log) return "";
        const parts = [];
        if (log.failures) parts.push(`${log.failures} ${log.failures === 1 ? "sign-in" : "sign-ins"} refused, the last ${MaestroBackups.when(log.lastFailure ?? now, now)}${log.failedFrom ? ` from ${log.failedFrom}` : ""}`);
        if (log.handshakes) parts.push(`${log.handshakes} ${log.handshakes === 1 ? "connection" : "connections"} without TLS 1.3 refused`);
        return parts.length ? `${parts.join("; ")}.` : "";
    }

    // The firewall's row: its words, their tone, and what its button offers
    // ("" for no button).
    function describeFirewall(state) {
        const sync = clean(state);
        const firewall = sync.firewall;
        if (!firewall) return { text: "Checking…", tone: "", button: "" };
        if (sync.changingFirewall) return { text: "Waiting for Windows…", tone: "", button: "" };
        const button = firewall.rule === "missing" ? "Allow…" : firewall.rule === "differs" ? "Put right…" : "";
        switch (firewall.state) {
            case "ready":
                return { text: "Lets in the iPhone alone, on Wi-Fi.", tone: "", button: "" };
            case "missing":
                return { text: "Doesn't let the iPhone in yet. Windows asks before the rule is added.", tone: "gold", button };
            case "differs":
                return { text: `The rule isn't right: ${firewall.detail}.`, tone: "gold", button };
            case "wider":
            case "blocked":
            case "off":
                return { text: firewall.detail, tone: "burgundy", button };
            default:
                return { text: firewall.detail || "Windows Firewall couldn't be read.", tone: "", button };
        }
    }

    function describeCertificate(state) {
        const left = clean(state).daysLeft;
        if (left === null) return { text: "", tone: "" };
        if (left <= 0) return { text: "Expired. Pair again, then install the new certificate on the iPhone.", tone: "burgundy" };
        if (left <= RENEW_DAYS) return { text: `Expires in ${days(left)}. Pair again to renew it.`, tone: "gold" };
        return { text: `Valid for ${left === 1 ? "1 more day" : `${left} more days`}.`, tone: "" };
    }

    // For the attention list, while an iPhone is paired.
    function attention(state) {
        const sync = clean(state);
        if (!sync.paired) return [];
        const items = [];
        if (sync.daysLeft !== null && sync.daysLeft <= 0) {
            items.push({ key: "phone-expired", tone: "burgundy", title: "iPhone sync's certificate expired", detail: "Pair the iPhone again.", action: "phone" });
        } else if (sync.daysLeft !== null && sync.daysLeft <= RENEW_DAYS) {
            items.push({ key: "phone-renew", tone: "gold", title: `iPhone sync's certificate expires in ${days(sync.daysLeft)}`, detail: "Pair the iPhone again to renew it.", action: "phone" });
        }
        if (sync.enabled && sync.state === "failed") {
            items.push({ key: "phone-failed", tone: "burgundy", title: "iPhone sync stopped", detail: sync.message, action: "phone" });
        } else if (sync.enabled && sync.state === "firewall") {
            items.push({ key: "phone-firewall", tone: "gold", title: "iPhone sync waits for the firewall", detail: sync.message, action: "phone" });
        }
        const refused = describeRefused(state);
        if (refused) items.push({ key: `phone-refused:${refused.key}`, tone: "burgundy", title: refused.title, detail: refused.detail, action: "phoneRefused" });
        return items;
    }

    return { isAddress, parseLogTime, clean, serverUrl, fingerprintLines, defaultAddress, pairProblem, describeWaiting, describeRefused, describeLine, describeState, describeRefusals, describeFirewall, describeCertificate, attention };
})();
