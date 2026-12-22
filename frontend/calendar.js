"use strict";

// Pure logic for the Calendar page (1.8.0): iCalendar reading and writing,
// time zones, repeating events, reminders, and the week view's layout. Edits
// change only the properties Maestro manages and keep everything else in the
// event (an iPhone's own properties, attendees, other components), so events
// round-trip intact. Nothing here touches the page.
(function (global) {
    const DAY = 86400000;
    const WEEKDAYS = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"];

    // ---- iCalendar text

    function unfold(text) {
        return String(text || "").replace(/\r\n/g, "\n").replace(/\r/g, "\n").replace(/\n[ \t]/g, "").split("\n");
    }

    // "DTSTART;TZID=America/New_York:20261110T150000" -> property
    function parseLine(line) {
        let i = 0, quoted = false;
        for (; i < line.length; i++) {
            const c = line[i];
            if (c === '"') quoted = !quoted;
            else if (c === ":" && !quoted) break;
        }
        if (i >= line.length) return null;
        const head = line.slice(0, i), value = line.slice(i + 1);
        const parts = [];
        let current = "";
        quoted = false;
        for (const c of head) {
            if (c === '"') { quoted = !quoted; current += c; } else if (c === ";" && !quoted) { parts.push(current); current = ""; } else current += c;
        }
        parts.push(current);
        const params = {};
        parts.slice(1).forEach(part => {
            const eq = part.indexOf("=");
            if (eq > 0) params[part.slice(0, eq).toUpperCase()] = part.slice(eq + 1).replace(/^"|"$/g, "");
        });
        return { name: parts[0].toUpperCase(), params, value };
    }

    // A component tree: { name, props: [{name, params, value}], children: [] }
    function parseComponent(text) {
        const root = { name: "ROOT", props: [], children: [] };
        const stack = [root];
        for (const line of unfold(text)) {
            if (!line.trim()) continue;
            const prop = parseLine(line);
            if (!prop) continue;
            if (prop.name === "BEGIN") {
                const child = { name: prop.value.toUpperCase(), props: [], children: [] };
                stack[stack.length - 1].children.push(child);
                if (stack.length > 20) return null;
                stack.push(child);
            } else if (prop.name === "END") {
                if (stack.length > 1) stack.pop();
            } else {
                stack[stack.length - 1].props.push(prop);
            }
        }
        return root.children.find(child => child.name === "VCALENDAR") || null;
    }

    const quoteParam = value => (/[;:,"]/.test(value) ? `"${value.replace(/"/g, "")}"` : value);

    // Lines folded at 75 octets (UTF-8), as RFC 5545 asks.
    function fold(line) {
        const encoder = new TextEncoder();
        if (encoder.encode(line).length <= 75) return line;
        const out = [];
        let current = "", size = 0, limit = 75;
        for (const ch of line) {
            const n = encoder.encode(ch).length;
            if (size + n > limit) { out.push(current); current = " "; size = 1; limit = 75; }
            current += ch;
            size += n;
        }
        out.push(current);
        return out.join("\r\n");
    }

    function serializeComponent(component) {
        const lines = [`BEGIN:${component.name}`];
        component.props.forEach(prop => {
            const params = Object.entries(prop.params || {}).map(([k, v]) => `;${k}=${quoteParam(String(v))}`).join("");
            lines.push(fold(`${prop.name}${params}:${prop.value}`));
        });
        component.children.forEach(child => lines.push(serializeComponent(child)));
        lines.push(`END:${component.name}`);
        return lines.join("\r\n");
    }

    const escapeText = text => String(text ?? "").replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
    const unescapeText = text => String(text ?? "").replace(/\\(n|N|\\|;|,)/g, (_, c) => (c === "n" || c === "N" ? "\n" : c));

    // ---- time

    function localZone() {
        try { return Intl.DateTimeFormat().resolvedOptions().timeZone || ""; } catch { return ""; }
    }

    // The offset (ms) of a time zone from UTC at an instant; null if unknown.
    function zoneOffset(zone, ms) {
        try {
            const parts = new Intl.DateTimeFormat("en-US", {
                timeZone: zone, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit",
                hour: "2-digit", minute: "2-digit", second: "2-digit"
            }).formatToParts(new Date(ms));
            const get = type => Number(parts.find(p => p.type === type).value);
            return Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute"), get("second")) - Math.floor(ms / 1000) * 1000;
        } catch {
            return null;
        }
    }

    // Wall-clock fields in a zone ("" = this PC's local time, "UTC") -> instant (ms).
    function wallToInstant(wall, zone) {
        const { y, mo, d, h = 0, mi = 0, s = 0 } = wall;
        if (zone === "UTC") return Date.UTC(y, mo, d, h, mi, s);
        if (!zone || zone === localZone()) return new Date(y, mo, d, h, mi, s).getTime();
        const guess = Date.UTC(y, mo, d, h, mi, s);
        const first = zoneOffset(zone, guess);
        if (first === null) return new Date(y, mo, d, h, mi, s).getTime();   // unknown zone: treat as local
        let instant = guess - first;
        const second = zoneOffset(zone, instant);
        if (second !== null && second !== first) instant = guess - second;
        return instant;
    }

    function instantToWall(ms, zone) {
        if (zone === "UTC") {
            const t = new Date(ms);
            return { y: t.getUTCFullYear(), mo: t.getUTCMonth(), d: t.getUTCDate(), h: t.getUTCHours(), mi: t.getUTCMinutes(), s: t.getUTCSeconds() };
        }
        if (zone && zone !== localZone()) {
            const offset = zoneOffset(zone, ms);
            if (offset !== null) return instantToWall(ms + offset, "UTC");
        }
        const t = new Date(ms);
        return { y: t.getFullYear(), mo: t.getMonth(), d: t.getDate(), h: t.getHours(), mi: t.getMinutes(), s: t.getSeconds() };
    }

    // A DTSTART/DTEND/EXDATE/RECURRENCE-ID value -> { ms, allDay, zone }.
    function parseDateValue(prop) {
        const value = String(prop?.value || "").trim().split(",")[0];
        const m = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})(Z)?)?$/.exec(value);
        if (!m) return null;
        const wall = { y: +m[1], mo: +m[2] - 1, d: +m[3], h: +(m[4] || 0), mi: +(m[5] || 0), s: +(m[6] || 0) };
        if (!m[4] || prop.params?.VALUE === "DATE") return { ms: new Date(wall.y, wall.mo, wall.d).getTime(), allDay: true, zone: "" };
        const zone = m[7] ? "UTC" : (prop.params?.TZID || "");
        return { ms: wallToInstant(wall, zone), allDay: false, zone };
    }

    const pad = (n, w = 2) => String(n).padStart(w, "0");
    function formatDate(ms) {
        const t = new Date(ms);
        return `${t.getFullYear()}${pad(t.getMonth() + 1)}${pad(t.getDate())}`;
    }
    const formatWall = wall => `${wall.y}${pad(wall.mo + 1)}${pad(wall.d)}T${pad(wall.h)}${pad(wall.mi)}${pad(wall.s)}`;
    const formatLocalDateTime = ms => formatWall(instantToWall(ms, ""));
    const formatUtc = ms => `${formatWall(instantToWall(ms, "UTC"))}Z`;

    function parseDuration(text) {
        const m = /^([+-])?P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(String(text || "").trim());
        if (!m) return null;
        const ms = ((+m[2] || 0) * 7 * DAY) + ((+m[3] || 0) * DAY) + ((+m[4] || 0) * 3600000) + ((+m[5] || 0) * 60000) + ((+m[6] || 0) * 1000);
        return m[1] === "-" ? -ms : ms;
    }

    // A negative number is an alert after the start (2.18.0), as an iPhone's
    // "on the day at 9 AM" is for an all-day event.
    function formatTrigger(minutesBefore) {
        if (!minutesBefore) return "PT0S";
        const sign = minutesBefore < 0 ? "" : "-", minutes = Math.abs(minutesBefore);
        if (minutes % 1440 === 0) return `${sign}P${minutes / 1440}D`;
        if (minutes % 60 === 0) return `${sign}PT${minutes / 60}H`;
        return `${sign}PT${minutes}M`;
    }

    // Words for a reminder the editor's list doesn't have (2.18.0), such as an
    // iPhone's "1 day before at 9:00 AM" for an all-day event (-PT15H).
    function describeReminder(minutesBefore, allDay) {
        const many = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;
        const clock = minutes => `${(Math.floor(minutes / 60) + 11) % 12 + 1}:${pad(minutes % 60)} ${minutes < 720 ? "AM" : "PM"}`;
        if (allDay) {
            if (minutesBefore <= 0) return `On the day at ${clock(Math.min(1439, -minutesBefore))}`;
            const days = Math.ceil(minutesBefore / 1440), at = days * 1440 - minutesBefore;
            return `${many(days, "day")} before${at ? ` at ${clock(at)}` : ""}`;
        }
        const minutes = Math.abs(minutesBefore), after = minutesBefore < 0 ? "after it starts" : "before";
        const parts = minutes % 1440 === 0 ? [many(minutes / 1440, "day")]
            : [Math.floor(minutes / 60) ? many(Math.floor(minutes / 60), "hour") : "", minutes % 60 ? many(minutes % 60, "minute") : ""].filter(Boolean);
        return `${parts.join(" ")} ${after}`;
    }

    // ---- events

    // A repeat rule (2.18.0: every part an iPhone writes). `text` is the rule
    // as written, so one that isn't changed is written back as it was: until
    // then Maestro wrote its own version, which lost BYMONTH, BYSETPOS and
    // WKST, so "the last weekday of the month" became every weekday. Times
    // within a day (BYHOUR and the like) are left to the start's; a part that
    // changes the dates in a way Maestro doesn't work out makes the rule
    // `unknown`, and only its first date is shown. `fits`: the editor's
    // controls can show it (see fitsEditor).
    const RULE_PARTS = new Set(["FREQ", "INTERVAL", "COUNT", "UNTIL", "BYDAY", "BYMONTHDAY", "BYMONTH", "BYSETPOS", "WKST"]);
    const RULE_TIMES = new Set(["BYHOUR", "BYMINUTE", "BYSECOND"]);
    function parseRrule(value) {
        const text = String(value || "").trim();
        const rule = {};
        text.split(";").forEach(part => {
            const eq = part.indexOf("=");
            if (eq > 0) rule[part.slice(0, eq).trim().toUpperCase()] = part.slice(eq + 1).trim();
        });
        if (!rule.FREQ) return null;
        const out = { freq: rule.FREQ.toUpperCase(), interval: Math.max(1, Math.min(999, parseInt(rule.INTERVAL, 10) || 1)), wkst: 1, text };
        const names = Object.keys(rule);
        out.unknown = !["DAILY", "WEEKLY", "MONTHLY", "YEARLY"].includes(out.freq) || names.some(k => !RULE_PARTS.has(k) && !RULE_TIMES.has(k) && !k.startsWith("X-"));
        out.extra = names.some(k => !RULE_PARTS.has(k));
        if (rule.COUNT) out.count = Math.max(1, Math.min(5000, parseInt(rule.COUNT, 10) || 1));
        if (rule.UNTIL) {
            const until = parseDateValue({ value: rule.UNTIL, params: {} });
            out.until = until?.ms ?? null;
            out.untilAllDay = Boolean(until?.allDay);
        }
        if (rule.BYDAY) {
            out.byday = rule.BYDAY.split(",").map(item => {
                const m = /^([+-]?\d{1,2})?(SU|MO|TU|WE|TH|FR|SA)$/.exec(item.trim().toUpperCase());
                return m ? { n: m[1] ? parseInt(m[1], 10) : 0, day: WEEKDAYS.indexOf(m[2]) } : null;
            }).filter(Boolean);
        }
        if (rule.BYMONTHDAY) out.bymonthday = rule.BYMONTHDAY.split(",").map(n => parseInt(n, 10)).filter(n => n && Math.abs(n) <= 31);
        if (rule.BYMONTH) out.bymonth = rule.BYMONTH.split(",").map(n => parseInt(n, 10) - 1).filter(n => n >= 0 && n < 12);
        if (rule.BYSETPOS) out.bysetpos = rule.BYSETPOS.split(",").map(n => parseInt(n, 10)).filter(n => n && Math.abs(n) <= 366);
        if (WEEKDAYS.includes((rule.WKST || "").toUpperCase())) out.wkst = WEEKDAYS.indexOf(rule.WKST.toUpperCase());
        return out;
    }

    // UNTIL as an event of that kind writes it: a date for an all-day event,
    // otherwise a UTC time (an all-day UNTIL becomes the end of its day).
    function formatUntil(rule, allDay) {
        if (allDay) return formatDate(rule.until);
        if (!rule.untilAllDay) return formatUtc(rule.until);
        const t = new Date(rule.until);
        return formatUtc(new Date(t.getFullYear(), t.getMonth(), t.getDate(), 23, 59, 59).getTime());
    }

    // The rule's text. One read from an event is written as it was, its UNTIL
    // rewritten only if the event changed between all-day and timed.
    function formatRrule(rule, allDay = rule?.untilAllDay) {
        if (!rule) return "";
        if (rule.text) {
            if (!rule.until || Boolean(allDay) === Boolean(rule.untilAllDay)) return rule.text;
            return rule.text.replace(/(^|;)UNTIL=[^;]*/i, `$1UNTIL=${formatUntil(rule, allDay)}`);
        }
        const parts = [`FREQ=${rule.freq}`];
        if (rule.interval > 1) parts.push(`INTERVAL=${rule.interval}`);
        if (rule.byday?.length) parts.push(`BYDAY=${rule.byday.map(b => `${b.n || ""}${WEEKDAYS[b.day]}`).join(",")}`);
        if (rule.bymonthday?.length) parts.push(`BYMONTHDAY=${rule.bymonthday.join(",")}`);
        if (rule.count) parts.push(`COUNT=${rule.count}`);
        else if (rule.until) parts.push(`UNTIL=${formatUntil(rule, allDay)}`);
        // Weeks from Sunday, as the editor's day buttons are, where it matters.
        if (rule.freq === "WEEKLY" && rule.interval > 1 && (rule.byday?.length ?? 0) > 1 && Number.isInteger(rule.wkst) && rule.wkst !== 1) parts.push(`WKST=${WEEKDAYS[rule.wkst]}`);
        return parts.join(";");
    }

    // Whether the editor's controls show a rule exactly, for a date of it
    // starting at `start` (2.18.0): otherwise the editor calls it custom and
    // keeps it. The controls give the start's day of the month or its place
    // in the month ("the second Tuesday", "the last Friday").
    function fitsEditor(rule, start) {
        if (!rule) return true;
        if (rule.unknown || rule.extra || rule.interval > 99 || rule.count > 999 || (rule.count && rule.until) || rule.bymonth?.length || rule.bysetpos?.length) return false;
        const byday = rule.byday || [], bymonthday = rule.bymonthday || [];
        const t = new Date(start), date = t.getDate();
        if (rule.freq === "DAILY" || rule.freq === "YEARLY") return !byday.length && !bymonthday.length;
        if (rule.freq === "WEEKLY") {
            const days = new Set(byday.map(b => b.day));
            return !bymonthday.length && byday.every(b => !b.n) && !(rule.interval > 1 && days.size > 1 && days.has(0) && rule.wkst !== 0);
        }
        if (byday.length) {
            const { n, day } = byday[0];
            const last = date + 7 > new Date(t.getFullYear(), t.getMonth() + 1, 0).getDate();
            return byday.length === 1 && !bymonthday.length && day === t.getDay() && (n === -1 ? last : n >= 1 && n <= 4 && n === Math.ceil(date / 7));
        }
        return !bymonthday.length || (bymonthday.length === 1 && bymonthday[0] === date);
    }

    const propOf = (component, name) => component.props.find(p => p.name === name);

    // An event's alerts: at a time, or an offset from its start (or from its
    // end, RELATED=END). An iPhone's placeholder that means "no alert"
    // (ACTION:NONE) isn't one. `node` is the VALARM it was read from.
    function alarmsOf(vevent) {
        return vevent.children.filter(c => c.name === "VALARM").map(node => {
            const trigger = propOf(node, "TRIGGER");
            if (!trigger || (propOf(node, "ACTION")?.value || "").toUpperCase() === "NONE") return null;
            if (trigger.params.VALUE === "DATE-TIME") {
                const at = parseDateValue(trigger)?.ms;
                return Number.isFinite(at) ? { at, node } : null;
            }
            const offset = parseDuration(trigger.value);
            if (offset === null) return null;
            return (trigger.params.RELATED || "").toUpperCase() === "END" ? { offset, fromEnd: true, node } : { offset, node };
        }).filter(Boolean);
    }

    // The alert the editor shows: the first one set before or after the
    // start, in minutes before it (negative after it), or null.
    function shownAlarm(alarms) {
        return (alarms || []).find(a => a.offset !== undefined && !a.fromEnd) || null;
    }
    const reminderOf = alarms => { const alarm = shownAlarm(alarms); return alarm ? Math.round(-alarm.offset / 60000) : null; };

    function readEvent(vevent) {
        const start = parseDateValue(propOf(vevent, "DTSTART"));
        if (!start) return null;
        let end = parseDateValue(propOf(vevent, "DTEND"));
        if (!end) {
            const duration = parseDuration(propOf(vevent, "DURATION")?.value);
            end = { ms: start.ms + (duration ?? (start.allDay ? DAY : 0)), allDay: start.allDay, zone: start.zone };
        }
        if (end.ms < start.ms) end = { ...end, ms: start.ms };
        const exdates = vevent.props.filter(p => p.name === "EXDATE").flatMap(p =>
            String(p.value).split(",").map(v => parseDateValue({ value: v, params: p.params })?.ms).filter(Number.isFinite));
        // Dates added to a series (RDATE, 2.18.0): a day, a time, or a period
        // with its own end. Until then they weren't shown.
        const rdates = vevent.props.filter(p => p.name === "RDATE").flatMap(p => String(p.value).split(",").map(v => {
            const [from, to] = v.trim().split("/");
            const params = { ...p.params, VALUE: p.params.VALUE === "DATE" ? "DATE" : undefined };
            const at = parseDateValue({ value: from, params })?.ms;
            if (!Number.isFinite(at)) return null;
            const until = to === undefined ? null : parseDateValue({ value: to, params })?.ms ?? (at + (parseDuration(to) ?? NaN));
            return { start: at, end: Number.isFinite(until) && until >= at ? until : null };
        })).filter(Boolean);
        const alarms = alarmsOf(vevent);
        const rid = propOf(vevent, "RECURRENCE-ID");
        return {
            uid: unescapeText(propOf(vevent, "UID")?.value || ""),
            summary: unescapeText(propOf(vevent, "SUMMARY")?.value || ""),
            location: unescapeText(propOf(vevent, "LOCATION")?.value || ""),
            description: unescapeText(propOf(vevent, "DESCRIPTION")?.value || ""),
            start: start.ms, end: end.ms, allDay: start.allDay, zone: start.zone,
            rrule: parseRrule(propOf(vevent, "RRULE")?.value),
            exdates, rdates, alarms,
            recurrenceId: rid ? parseDateValue(rid)?.ms ?? null : null,
            status: (propOf(vevent, "STATUS")?.value || "").toUpperCase()
        };
    }

    // An event resource: the master event and any single-occurrence overrides.
    function readResource(text) {
        const calendar = parseComponent(text);
        if (!calendar) return null;
        const events = calendar.children.filter(c => c.name === "VEVENT").map(readEvent).filter(Boolean);
        const master = events.find(e => e.recurrenceId === null) || events[0];
        if (!master) return null;
        return { master, overrides: events.filter(e => e !== master && e.recurrenceId !== null), calendar };
    }

    // ---- repeating events

    function addDays(wall, n) {
        const t = new Date(Date.UTC(wall.y, wall.mo, wall.d + n));
        return { ...wall, y: t.getUTCFullYear(), mo: t.getUTCMonth(), d: t.getUTCDate() };
    }
    const daysInMonth = (y, mo) => new Date(Date.UTC(y, mo + 1, 0)).getUTCDate();
    const weekdayOf = wall => new Date(Date.UTC(wall.y, wall.mo, wall.d)).getUTCDay();

    // The days of a month matching BYDAY entries like 2TU or -1FR (or every TU).
    function monthDaysByDay(y, mo, byday) {
        const total = daysInMonth(y, mo);
        const days = [];
        byday.forEach(({ n, day }) => {
            const matches = [];
            for (let d = 1; d <= total; d++) if (new Date(Date.UTC(y, mo, d)).getUTCDay() === day) matches.push(d);
            if (!n) days.push(...matches);
            else if (n > 0 && matches[n - 1]) days.push(matches[n - 1]);
            else if (n < 0 && matches[matches.length + n]) days.push(matches[matches.length + n]);
        });
        return [...new Set(days)].sort((a, b) => a - b);
    }

    // The days of a month that BYMONTHDAY and BYDAY give (BYDAY only limits
    // BYMONTHDAY), or the start's day; a day the month lacks is skipped.
    function monthDays(rule, y, mo, startDay) {
        const total = daysInMonth(y, mo);
        let days;
        if (rule.bymonthday?.length) {
            days = rule.bymonthday.map(d => (d < 0 ? total + d + 1 : d)).filter(d => d >= 1 && d <= total);
            if (rule.byday?.length) days = days.filter(d => rule.byday.some(b => b.day === weekdayOf({ y, mo, d })));
        } else {
            days = rule.byday?.length ? monthDaysByDay(y, mo, rule.byday) : (startDay <= total ? [startDay] : []);
        }
        return [...new Set(days)].sort((a, b) => a - b);
    }

    // The weekdays of a year matching BYDAY entries like 20MO or -1FR.
    function yearDaysByDay(y, byday, base) {
        const out = [];
        byday.forEach(({ n, day }) => {
            const matches = [];
            for (let wall = { ...base, y, mo: 0, d: 1 }; wall.y === y; wall = addDays(wall, 1)) if (weekdayOf(wall) === day) matches.push(wall);
            if (!n) out.push(...matches);
            else if (matches[n > 0 ? n - 1 : matches.length + n]) out.push(matches[n > 0 ? n - 1 : matches.length + n]);
        });
        return out;
    }

    const wallOrder = (a, b) => a.y - b.y || a.mo - b.mo || a.d - b.d;

    // A rule's periods (2.18.0): for period k (a day, a week from WKST, a month
    // or a year on from the start's), the day it begins and the dates the rule
    // gives in it, in order. BYMONTH, BYMONTHDAY and BYDAY expand or limit as
    // RFC 5545 has them for each frequency, then BYSETPOS picks from what's
    // left. What doesn't change from one period to the next is worked out once.
    function periodsOf(rule, base) {
        const months = rule.bymonth?.length ? new Set(rule.bymonth) : null;
        const pick = dates => {
            if (!rule.bysetpos?.length || !dates.length) return dates;
            return [...new Set(rule.bysetpos.map(p => dates[p > 0 ? p - 1 : dates.length + p]).filter(Boolean))].sort(wallOrder);
        };
        if (rule.freq === "DAILY") {
            const weekdays = rule.byday?.length ? new Set(rule.byday.map(b => b.day)) : null;
            return k => {
                const day = addDays(base, k);
                const fits = (!months || months.has(day.mo)) && (!weekdays || weekdays.has(weekdayOf(day)))
                    && (!rule.bymonthday?.length || monthDays({ bymonthday: rule.bymonthday }, day.y, day.mo, day.d).includes(day.d));
                return { begins: day, dates: fits ? [day] : [] };
            };
        }
        if (rule.freq === "WEEKLY") {
            const wkst = Number.isInteger(rule.wkst) ? rule.wkst : 1;      // Monday, unless the rule says
            const first = addDays(base, -((weekdayOf(base) - wkst + 7) % 7));
            const offsets = [...new Set((rule.byday?.length ? rule.byday.map(b => b.day) : [weekdayOf(base)]).map(day => (day - wkst + 7) % 7))].sort((a, b) => a - b);
            return k => {
                const begins = addDays(first, 7 * k);
                return { begins, dates: pick(offsets.map(offset => addDays(begins, offset)).filter(wall => !months || months.has(wall.mo))) };
            };
        }
        if (rule.freq === "MONTHLY") {
            return k => {
                const total = base.mo + k, y = base.y + Math.floor(total / 12), mo = total % 12;
                const dates = !months || months.has(mo) ? monthDays(rule, y, mo, base.d).map(d => ({ ...base, y, mo, d })) : [];
                return { begins: { ...base, y, mo, d: 1 }, dates: pick(dates) };
            };
        }
        const inYear = months ? [...months].sort((a, b) => a - b) : [base.mo];
        const byYear = !months && !rule.bymonthday?.length && rule.byday?.length;
        return k => {
            const y = base.y + k;
            const dates = byYear ? yearDaysByDay(y, rule.byday, base) : inYear.flatMap(mo => monthDays(rule, y, mo, base.d).map(d => ({ ...base, y, mo, d })));
            return { begins: { ...base, y, mo: 0, d: 1 }, dates: pick(dates.sort(wallOrder)) };
        };
    }

    // Start instants of a repeating event, from its start to `until` (ms), at
    // most `limit` of them. Dates are worked out on the wall clock of the
    // event's zone, so a weekly 9:00 meeting stays at 9:00 across DST. The
    // start is always the first (RFC 5545), even where the rule wouldn't give
    // it; a rule Maestro can't work out shows only that. Periods that end
    // before `after` are passed over, a period early to be safe (2.18.0): until
    // then the dates were counted from the start, so a daily series begun
    // about 14 years ago ran out (at 5000) before today. A rule with a COUNT
    // is counted from its start.
    function expandStarts(event, until, limit = 5000, after = -Infinity) {
        const rule = event.rrule;
        if (!rule || rule.unknown) return [event.start];
        const zone = event.allDay ? "" : event.zone;
        const base = instantToWall(event.start, zone);
        const toMs = wall => (event.allDay ? new Date(wall.y, wall.mo, wall.d).getTime() : wallToInstant(wall, zone));
        const stopAt = Math.min(until, rule.until ?? Infinity);
        if (event.start > stopAt) return [];
        const out = [event.start];
        const done = () => (rule.count && out.length >= rule.count) || out.length >= limit;
        const periods = { DAILY: 20000, WEEKLY: 5000, MONTHLY: 2000, YEARLY: 500 }[rule.freq];
        const period = periodsOf(rule, base);
        let from = 0;
        if (!rule.count && after > event.start) {
            const w = instantToWall(after, zone);
            const days = Math.floor((Date.UTC(w.y, w.mo, w.d) - Date.UTC(base.y, base.mo, base.d)) / DAY);
            const units = { DAILY: days, WEEKLY: Math.floor(days / 7), MONTHLY: (w.y - base.y) * 12 + w.mo - base.mo, YEARLY: w.y - base.y }[rule.freq];
            from = Math.max(0, Math.floor((units - 1) / rule.interval) * rule.interval);
        }
        outer: for (let k = from, guard = 0; !done() && guard++ < periods; k += rule.interval) {
            const { begins, dates } = period(k);
            // A period with no dates ends the search once it begins after the
            // end; one with dates ends it at its first date after.
            if (!dates.length) {
                if (toMs({ ...begins, h: 0, mi: 0, s: 0 }) > stopAt) break;
                continue;
            }
            for (const wall of dates) {
                const ms = toMs(wall);
                if (ms <= event.start) continue;
                if (ms > stopAt) break outer;
                out.push(ms);
                if (done()) break outer;
            }
        }
        return out;
    }

    // Occurrences of a resource overlapping [from, to): the rule's dates from
    // shortly before `from` (an earlier one can run into it), and the dates
    // added to it, a period keeping its own end.
    function occurrences(resource, from, to) {
        const { master, overrides } = resource;
        const length = master.end - master.start;
        const skip = new Set(master.exdates);
        const replaced = new Set(overrides.map(o => o.recurrenceId));
        const out = [];
        const dates = new Map(expandStarts(master, to, 5000, from - length - DAY).map(start => [start, null]));
        (master.rdates || []).forEach(r => { if (r.start < to && !dates.has(r.start)) dates.set(r.start, r.end); });
        dates.forEach((own, start) => {
            if (skip.has(start) || replaced.has(start)) return;   // an override is added below in its own right
            let end = own ?? start + length;
            if (own === null && master.allDay) {     // whole days, whatever DST does
                const days = Math.round(length / DAY);
                const t = new Date(start);
                end = new Date(t.getFullYear(), t.getMonth(), t.getDate() + days).getTime();
            }
            if (end > from && start < to) out.push({ event: master, start, end, allDay: master.allDay, original: start });
        });
        overrides.forEach(o => {
            if (o.status === "CANCELLED") return;
            if (o.end > from && o.start < to) out.push({ event: o, start: o.start, end: o.end, allDay: o.allDay, original: o.recurrenceId });
        });
        return out.sort((a, b) => a.start - b.start);
    }

    // An event its organizer called off (STATUS:CANCELLED, 2.18.0): it's still
    // shown, struck through, so it can be opened and deleted, but it reminds
    // no one and isn't next up. Until then it showed as if it were on.
    const isCancelled = event => event?.status === "CANCELLED";

    // Reminders due in [from, to): { at, title, start }.
    function reminders(resource, from, to) {
        const out = [];
        const horizon = to + 8 * DAY;                // a reminder can be days before its event
        occurrences(resource, from - 8 * DAY, horizon).forEach(occ => {
            if (isCancelled(occ.event)) return;
            (occ.event.alarms || []).forEach(alarm => {
                const at = alarm.at ?? (alarm.fromEnd ? occ.end : occ.start) + alarm.offset;
                if (at >= from && at < to) out.push({ at, title: occ.event.summary || "(No title)", start: occ.start, allDay: occ.allDay, location: occ.event.location || "" });
            });
        });
        return out;
    }

    // ---- writing

    function uidNew(now = Date.now(), random = Math.random) {
        return `ascs-${formatUtc(now).replace(/[TZ]/g, "").slice(0, 14)}-${Math.floor(random() * 0x100000000).toString(16).padStart(8, "0")}`;
    }

    // A time as `zone` writes it: "" (no zone) as this PC's clock, which is how
    // Maestro writes its own events, "UTC", or the clock of a named zone.
    function dateProps(name, ms, allDay, zone = "") {
        if (allDay) return { name, params: { VALUE: "DATE" }, value: formatDate(ms) };
        if (zone === "UTC") return { name, params: {}, value: formatUtc(ms) };
        return { name, params: zone ? { TZID: zone } : {}, value: formatWall(instantToWall(ms, zone)) };
    }

    // The zones an event's start and end are written in (2.18.0). They can
    // differ, as a flight's do; an end that isn't there has the start's.
    function zonesOf(vevent) {
        const start = parseDateValue(propOf(vevent, "DTSTART"))?.zone ?? "";
        return { start, end: parseDateValue(propOf(vevent, "DTEND"))?.zone ?? start };
    }

    // Applies the fields Maestro edits to a VEVENT component, keeping all others.
    // fields: summary, location, description, start, end, allDay, rrule (or
    // null), exdates (ms list), reminder (minutes before, or null). The times
    // stay in the zones the event has, or take `zones` (2.18.0): until then any
    // change rewrote them as this PC's clock, and an iPhone's event lost its zone.
    // Alerts change only when the reminder does (2.18.0): until then every
    // change rewrote them as one, so a second alert was lost, and one the
    // editor couldn't show became 15 minutes before. A new reminder takes the
    // shown alert's place and keeps the others; none removes them all. The
    // iPhone's map pin for a place goes when the place's text changes. Dates
    // added to a series (rdates) are kept unless `fields` gives them.
    const MANAGED = new Set(["DTSTART", "DTEND", "DURATION", "SUMMARY", "LOCATION", "DESCRIPTION", "RRULE", "EXDATE", "DTSTAMP", "LAST-MODIFIED", "SEQUENCE"]);
    function applyFields(vevent, fields, now = Date.now(), zones = zonesOf(vevent)) {
        const sequence = parseInt(propOf(vevent, "SEQUENCE")?.value, 10) || 0;
        const moved = (fields.location || "") !== unescapeText(propOf(vevent, "LOCATION")?.value || "");
        const kept = vevent.props.filter(p => !MANAGED.has(p.name) && !(moved && p.name === "X-APPLE-STRUCTURED-LOCATION")
            && !(fields.rdates !== undefined && p.name === "RDATE"));
        const props = [];
        props.push({ name: "DTSTAMP", params: {}, value: formatUtc(now) });
        props.push(dateProps("DTSTART", fields.start, fields.allDay, zones.start));
        props.push(dateProps("DTEND", fields.end, fields.allDay, zones.end));
        if (fields.summary) props.push({ name: "SUMMARY", params: {}, value: escapeText(fields.summary) });
        if (fields.location) props.push({ name: "LOCATION", params: {}, value: escapeText(fields.location) });
        if (fields.description) props.push({ name: "DESCRIPTION", params: {}, value: escapeText(fields.description) });
        if (fields.rrule) props.push({ name: "RRULE", params: {}, value: formatRrule(fields.rrule, fields.allDay) });
        (fields.exdates || []).forEach(ms => props.push(dateProps("EXDATE", ms, fields.allDay, zones.start)));
        (fields.rdates || []).forEach(r => props.push(r.end === null
            ? dateProps("RDATE", r.start, fields.allDay, zones.start)
            : { name: "RDATE", params: { VALUE: "PERIOD" }, value: `${formatUtc(r.start)}/${formatUtc(r.end)}` }));
        props.push({ name: "LAST-MODIFIED", params: {}, value: formatUtc(now) });
        props.push({ name: "SEQUENCE", params: {}, value: String(sequence + (vevent.props.length ? 1 : 0)) });
        vevent.props = [...kept.filter(p => p.name === "UID"), ...props, ...kept.filter(p => p.name !== "UID")];
        const alarms = alarmsOf(vevent);
        if (fields.reminder !== undefined && fields.reminder !== reminderOf(alarms)) {
            const shown = shownAlarm(alarms)?.node;
            vevent.children = vevent.children.filter(c => (fields.reminder === null ? c.name !== "VALARM" : c !== shown));
            if (fields.reminder !== null) {
                vevent.children.push({ name: "VALARM", props: [
                    { name: "ACTION", params: {}, value: "DISPLAY" },
                    { name: "DESCRIPTION", params: {}, value: "Reminder" },
                    { name: "TRIGGER", params: {}, value: formatTrigger(fields.reminder) }
                ], children: [] });
            }
        }
        return vevent;
    }

    // Whether two repeat rules give a series the same dates (over ten years,
    // or the first 600): the editor keeps the rule as it was written when what
    // it would write instead comes to the same (2.18.0).
    function sameRepeat(event, a, b) {
        if (!a || !b || a.unknown || b.unknown) return a === b;
        const until = event.start + 3660 * DAY;
        const dates = rule => expandStarts({ ...event, rrule: rule }, until, 600).join(",");
        return dates(a) === dates(b);
    }

    // A whole new resource for an event. `like` is the resource it was part of,
    // for one date of a series moved to another calendar: it keeps the series'
    // time zones and what defines them.
    function newResource(uid, fields, now = Date.now(), like = "") {
        const vevent = { name: "VEVENT", props: [{ name: "UID", params: {}, value: uid }], children: [] };
        const from = like ? parseComponent(like) : null;
        const series = from && masterNodeOf(from);
        applyFields(vevent, fields, now, series ? zonesOf(series) : undefined);
        vevent.props = vevent.props.filter(p => p.name !== "SEQUENCE").concat({ name: "SEQUENCE", params: {}, value: "0" });
        const calendar = { name: "VCALENDAR", props: [
            { name: "VERSION", params: {}, value: "2.0" },
            { name: "PRODID", params: {}, value: "-//Aeolionware//ASCS 2.21.0//EN" },
            { name: "CALSCALE", params: {}, value: "GREGORIAN" }
        ], children: [...(from ? from.children.filter(c => c.name === "VTIMEZONE") : []), vevent] };
        return serializeComponent(calendar) + "\r\n";
    }

    // The resource text with its master event's fields changed (all else kept).
    function editResource(text, fields, now = Date.now()) {
        const calendar = parseComponent(text);
        if (!calendar) return null;
        const vevent = calendar.children.find(c => c.name === "VEVENT" && !propOf(c, "RECURRENCE-ID")) || calendar.children.find(c => c.name === "VEVENT");
        if (!vevent) return null;
        applyFields(vevent, fields, now);
        return serializeComponent(calendar) + "\r\n";
    }

    // "This event only" for an occurrence: the series skips it (EXDATE), and
    // any override a phone made for it is removed; the page then saves the
    // edited occurrence as an event of its own.
    function skipOccurrence(text, original, now = Date.now()) {
        const calendar = parseComponent(text);
        if (!calendar) return null;
        calendar.children = calendar.children.filter(c =>
            !(c.name === "VEVENT" && propOf(c, "RECURRENCE-ID") && parseDateValue(propOf(c, "RECURRENCE-ID"))?.ms === original));
        const master = calendar.children.find(c => c.name === "VEVENT" && !propOf(c, "RECURRENCE-ID"));
        if (!master) return null;
        const event = readEvent(master);
        applyFields(master, { ...fieldsOf(event), exdates: [...event.exdates, original], reminder: undefined }, now);
        return serializeComponent(calendar) + "\r\n";
    }

    // ---- "Only this one", kept in its series (1.9.0)
    // A changed occurrence is an override inside the series' own resource
    // (a VEVENT with the same UID and RECURRENCE-ID = the start it replaces),
    // the iCalendar way, so it can be changed again (and asked about again)
    // or put back. Before 1.9.0 it was cut loose as an event of its own.
    const masterNodeOf = calendar => calendar.children.find(c => c.name === "VEVENT" && !propOf(c, "RECURRENCE-ID"));
    const overrideIdOf = node => node.name === "VEVENT" && propOf(node, "RECURRENCE-ID") ? parseDateValue(propOf(node, "RECURRENCE-ID"))?.ms ?? null : null;

    // The end the series gives an occurrence starting at `original`.
    function seriesEnd(master, original) {
        if (!master.allDay) return original + (master.end - master.start);
        const t = new Date(original);
        return new Date(t.getFullYear(), t.getMonth(), t.getDate() + Math.round((master.end - master.start) / DAY)).getTime();
    }

    // Whether fields are exactly what the series has on that date.
    function matchesSeries(master, original, fields) {
        const series = fieldsOf(master);
        return fields.start === original && fields.end === seriesEnd(master, original) && Boolean(fields.allDay) === Boolean(master.allDay)
            && (fields.summary || "") === (series.summary || "") && (fields.location || "") === (series.location || "")
            && (fields.description || "") === (series.description || "") && (fields.reminder ?? null) === (series.reminder ?? null);
    }

    // Saves `fields` as the occurrence at `original`. A change that puts it
    // back exactly as the series has it removes the override instead.
    function overrideOccurrence(text, original, fields, now = Date.now()) {
        const calendar = parseComponent(text);
        const masterNode = calendar && masterNodeOf(calendar);
        if (!masterNode) return null;
        const master = readEvent(masterNode);
        const zones = zonesOf(masterNode);
        const existing = calendar.children.find(c => overrideIdOf(c) === original);
        if (matchesSeries(master, original, fields)) {
            calendar.children = calendar.children.filter(c => c !== existing);
        } else {
            // A date changed for the first time starts with the series' alerts,
            // all of them, which it would otherwise lose (it replaces that date).
            const node = existing || { name: "VEVENT", props: [
                { name: "UID", params: {}, value: propOf(masterNode, "UID")?.value || "" },
                dateProps("RECURRENCE-ID", original, master.allDay, zones.start)
            ], children: JSON.parse(JSON.stringify(masterNode.children.filter(c => c.name === "VALARM"))) };
            if (!existing) calendar.children.push(node);
            applyFields(node, { ...fields, rrule: null, exdates: [] }, now, existing ? undefined : zones);
        }
        return serializeComponent(calendar) + "\r\n";
    }

    // "Back to the series": the occurrence at `original` loses its override.
    function restoreOccurrence(text, original) {
        const calendar = parseComponent(text);
        if (!calendar || !masterNodeOf(calendar)) return null;
        calendar.children = calendar.children.filter(c => overrideIdOf(c) !== original);
        return serializeComponent(calendar) + "\r\n";
    }

    // How a whole series moves when one of its dates goes from `from` to `to`
    // (2.18.0): by the same days and the same change of clock time, on the clock
    // of the series' zone, so its other dates land where its rule puts them,
    // whatever daylight saving does here or there.
    function seriesMove(from, to, zone) {
        const a = instantToWall(from, zone), b = instantToWall(to, zone);
        const days = Math.round((Date.UTC(b.y, b.mo, b.d) - Date.UTC(a.y, a.mo, a.d)) / DAY);
        const seconds = wall => (wall.h * 60 + wall.mi) * 60 + wall.s;
        const clock = seconds(b) - seconds(a);
        return ms => {
            const wall = instantToWall(ms, zone);
            return wallToInstant({ ...wall, d: wall.d + days, s: wall.s + clock }, zone);
        };
    }

    // A series' rule as the series moves (2.18.0): the days it names move
    // with it, so every date moves by the same amount. Until then they stayed,
    // and a weekly series dragged from Tuesday to Wednesday began on that
    // Wednesday and went on on Tuesdays. A date's place in its month ("the
    // second Tuesday") becomes the new date's place, and the end date (UNTIL)
    // moves by the same days, so no date is lost; every other part is kept as
    // written. Gives the rule itself when no day changes, or null for one that
    // can't move that way (BYSETPOS, a day of the month other than the
    // start's, more than one place in the month).
    function moveRule(event, move) {
        const rule = event.rrule;
        if (!rule) return rule;
        const zone = event.allDay ? "" : event.zone;
        const a = instantToWall(event.start, zone), b = instantToWall(move(event.start), zone);
        const days = Math.round((Date.UTC(b.y, b.mo, b.d) - Date.UTC(a.y, a.mo, a.d)) / DAY);
        if (!days) return rule;
        if (rule.unknown || rule.bysetpos?.length) return null;
        const byday = rule.byday || [], bymonthday = rule.bymonthday || [], bymonth = rule.bymonth || [];
        const turn = day => WEEKDAYS[((day + days) % 7 + 7) % 7];
        const turned = () => byday.map(entry => turn(entry.day)).join(",");
        const plain = byday.every(entry => !entry.n);
        // A date's place in its month, counted from the start, or (n < 0) the end.
        const place = (wall, n) => (n > 0 ? Math.ceil(wall.d / 7) : -Math.floor((daysInMonth(wall.y, wall.mo) - wall.d) / 7) - 1);
        const parts = {};
        if (rule.freq === "DAILY" || rule.freq === "WEEKLY") {
            if (bymonth.length || bymonthday.length || !plain) return null;
            if (byday.length) parts.BYDAY = turned();
            // Weeks begin as many days later, so days that shared a week still do.
            if (rule.freq === "WEEKLY" && rule.interval > 1 && new Set(byday.map(entry => entry.day)).size > 1) parts.WKST = turn(rule.wkst);
        } else {
            if (bymonth.length > 1 || (bymonth.length && (rule.freq === "MONTHLY" || bymonth[0] !== a.mo)) || (byday.length && bymonthday.length)) return null;
            if (bymonth.length) parts.BYMONTH = String(b.mo + 1);
            if (byday.length && plain) {
                parts.BYDAY = turned();
            } else if (byday.length) {
                const [{ n, day }] = byday;
                if (byday.length > 1 || (rule.freq === "YEARLY" && !bymonth.length) || day !== weekdayOf(a) || n !== place(a, n)) return null;
                parts.BYDAY = `${place(b, n)}${WEEKDAYS[weekdayOf(b)]}`;
            } else if (bymonthday.length) {
                const dayOf = wall => (bymonthday[0] > 0 ? wall.d : wall.d - daysInMonth(wall.y, wall.mo) - 1);
                if (bymonthday.length > 1 || bymonthday[0] !== dayOf(a)) return null;
                parts.BYMONTHDAY = String(dayOf(b));
            }
        }
        let text = rule.text || formatRrule(rule);
        if (rule.until) {
            const written = /(?:^|;)UNTIL=([^;]*)/i.exec(text)?.[1] || "";
            const t = new Date(rule.until), w = instantToWall(rule.until, zone);
            parts.UNTIL = rule.untilAllDay ? formatDate(new Date(t.getFullYear(), t.getMonth(), t.getDate() + days).getTime())
                : /Z$/i.test(written) ? formatUtc(wallToInstant({ ...w, d: w.d + days }, zone))
                : formatWall(instantToWall(wallToInstant({ ...w, d: w.d + days }, zone), ""));
        }
        Object.entries(parts).forEach(([name, value]) => {
            const part = new RegExp(`(^|;)${name}=[^;]*`, "i");
            text = part.test(text) ? text.replace(part, `$1${name}=${value}`) : `${text};${name}=${value}`;
        });
        return parseRrule(text);
    }

    // Whether an event is a series: it repeats, or has dates added (RDATE).
    const isSeries = event => Boolean(event?.rrule || event?.rdates?.length);

    // When the whole series moves (move: old start -> new start), its
    // overrides move with it, keeping their own changes; the one being
    // edited (at `edited`, before the move) takes `fields` instead.
    function moveOverrides(text, move, edited = null, fields = null, now = Date.now()) {
        const calendar = parseComponent(text);
        const masterNode = calendar && masterNodeOf(calendar);
        if (!masterNode) return null;
        const allDay = readEvent(masterNode).allDay;
        const zone = zonesOf(masterNode).start;
        calendar.children.forEach(node => {
            const id = overrideIdOf(node);
            if (id === null) return;
            const event = readEvent(node);
            node.props = node.props.filter(p => p.name !== "RECURRENCE-ID");
            node.props.splice(1, 0, dateProps("RECURRENCE-ID", move(id), allDay, zone));
            const own = id === edited && fields
                ? { ...fields, rrule: null, exdates: [] }
                : { ...fieldsOf(event), start: move(event.start), end: move(event.start) + (event.end - event.start), rrule: null, exdates: [], reminder: undefined };
            applyFields(node, own, now);
        });
        return serializeComponent(calendar) + "\r\n";
    }

    // The fields of a resource's master event, for the editor.
    // Dragging in Day and Week (1.8.0): where a dragged event starts, in
    // minutes after midnight, from the pointer's minute in the day and how far
    // into the event it was grabbed; in steps (15 minutes), and kept so the
    // whole event stays within the day.
    function snapStart(pointerMinutes, grabMinutes, durationMinutes, step = 15) {
        const length = Math.min(1440, Math.max(step, durationMinutes));
        const latest = Math.floor((1440 - length) / step) * step;
        const wanted = Math.round((pointerMinutes - grabMinutes) / step) * step;
        return Math.min(latest, Math.max(0, wanted));
    }

    // ---- 1.9.0: resizing, moving between days, and the wheel time picker

    // Resizing: the dragged edge (minutes into the day), snapped to the step,
    // keeping at least one step of event and staying within the day.
    function resizeEdge(pointerMinutes, fixedMinutes, edge, step = 15) {
        const wanted = Math.round(pointerMinutes / step) * step;
        return edge === "end"
            ? Math.min(1440, Math.max(fixedMinutes + step, wanted))
            : Math.max(0, Math.min(fixedMinutes - step, wanted));
    }

    // Whole calendar days from one day to another, unaffected by daylight
    // saving (counted on the dates, not in hours).
    function daysBetween(from, to) {
        const a = new Date(from), b = new Date(to);
        return Math.round((Date.UTC(b.getFullYear(), b.getMonth(), b.getDate()) - Date.UTC(a.getFullYear(), a.getMonth(), a.getDate())) / 86400000);
    }

    // A time moved by whole days, at the same clock time.
    function shiftDays(ms, days) {
        const t = new Date(ms);
        return new Date(t.getFullYear(), t.getMonth(), t.getDate() + days, t.getHours(), t.getMinutes(), t.getSeconds()).getTime();
    }

    const clockOf = value => {
        const m = /^(\d{2}):(\d{2})$/.exec(value || "");
        return m && +m[1] < 24 && +m[2] < 60 ? +m[1] * 60 + +m[2] : null;
    };
    const clockText = total => {
        const minutes = ((total % 1440) + 1440) % 1440;
        return `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
    };

    // The parts the picker shows: 12-hour hour, minute, AM or PM.
    function timeParts(value) {
        const total = clockOf(value) ?? 540;
        const hour = Math.floor(total / 60);
        return { hour: hour % 12 || 12, minute: total % 60, meridiem: hour < 12 ? "AM" : "PM" };
    }

    // One step of one part: hours by one (11 AM -> 12 PM), minutes by the
    // step (snapping to it first, and carrying into the hour), AM/PM by
    // twelve hours. The day never changes: 11 PM + 1 hour is 12 AM.
    function stepTime(value, part, delta, minuteStep = 5) {
        const total = clockOf(value) ?? 540;
        if (!delta) return clockText(total);
        if (part === "hour") return clockText(total + 60 * delta);
        if (part === "meridiem") return clockText(total + 720);
        const onStep = total % minuteStep === 0;
        const base = onStep ? total : delta > 0 ? Math.ceil(total / minuteStep) * minuteStep - minuteStep : Math.floor(total / minuteStep) * minuteStep + minuteStep;
        return clockText(base + delta * minuteStep);
    }

    // A typed value for one part: hour 1-12 (keeping AM/PM), minute 0-59,
    // or "AM"/"PM". Anything else leaves the time as it was.
    function setTimePart(value, part, typed) {
        const total = clockOf(value) ?? 540;
        const hour = Math.floor(total / 60), minute = total % 60;
        if (part === "hour" && Number.isInteger(typed) && typed >= 1 && typed <= 12) return clockText(((typed % 12) + (hour >= 12 ? 12 : 0)) * 60 + minute);
        if (part === "minute" && Number.isInteger(typed) && typed >= 0 && typed <= 59) return clockText(hour * 60 + typed);
        if (part === "meridiem" && (typed === "AM" || typed === "PM")) return clockText(((hour % 12) + (typed === "PM" ? 12 : 0)) * 60 + minute);
        return clockText(total);
    }

    // ---- the wheel date picker (1.9.0): "YYYY-MM-DD" by month, day, year
    const dateOf = value => {
        const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value || "");
        return m ? { y: +m[1], m: +m[2], d: +m[3] } : null;
    };
    const monthLength = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate();
    const dateText = (y, m, d) => `${String(y).padStart(4, "0")}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
    const YEARS = [1900, 2100];

    function dateParts(value, now = Date.now()) {
        const p = dateOf(value);
        if (p) return { month: p.m, day: p.d, year: p.y };
        const t = new Date(now);
        return { month: t.getMonth() + 1, day: t.getDate(), year: t.getFullYear() };
    }

    // One step of one part: days carry across months and years (Nov 30 + 1
    // is Dec 1); months and years keep the day where they can (Jan 31 + 1
    // month is Feb 28). Outside 1900-2100 nothing changes.
    function stepDate(value, part, delta) {
        const p = dateOf(value);
        if (!p || !delta) return value;
        let y = p.y, m = p.m, d = p.d;
        if (part === "day") {
            const t = new Date(Date.UTC(y, m - 1, d + delta));
            y = t.getUTCFullYear(); m = t.getUTCMonth() + 1; d = t.getUTCDate();
        } else if (part === "month") {
            const total = y * 12 + (m - 1) + delta;
            y = Math.floor(total / 12); m = total - y * 12 + 1;
            d = Math.min(d, monthLength(y, m));
        } else if (part === "year") {
            y += delta;
            d = Math.min(d, monthLength(y, m));
        } else {
            return value;
        }
        return y < YEARS[0] || y > YEARS[1] ? value : dateText(y, m, d);
    }

    // A typed value for one part: month 1-12, a day the month has, or a year
    // from 1900 to 2100. Anything else leaves the date as it was.
    function setDatePart(value, part, typed) {
        const p = dateOf(value);
        if (!p || !Number.isInteger(typed)) return value;
        if (part === "month" && typed >= 1 && typed <= 12) return dateText(p.y, typed, Math.min(p.d, monthLength(p.y, typed)));
        if (part === "day" && typed >= 1 && typed <= monthLength(p.y, p.m)) return dateText(p.y, p.m, typed);
        if (part === "year" && typed >= YEARS[0] && typed <= YEARS[1]) return dateText(typed, p.m, Math.min(p.d, monthLength(typed, p.m)));
        return value;
    }

    function fieldsOf(event) {
        return {
            summary: event.summary, location: event.location, description: event.description,
            start: event.start, end: event.end, allDay: event.allDay, rrule: event.rrule, exdates: event.exdates || [],
            reminder: reminderOf(event.alarms)
        };
    }

    // ---- CalDAV replies (DAV multistatus XML)

    function parseMultistatus(xml) {
        if (typeof DOMParser === "undefined" || typeof xml !== "string" || !xml.trim()) return [];
        const doc = new DOMParser().parseFromString(xml, "application/xml");
        if (doc.getElementsByTagName("parsererror").length) return [];
        const DAV = "DAV:", CAL = "urn:ietf:params:xml:ns:caldav";
        const text = (el, ns, name) => el.getElementsByTagNameNS(ns, name)[0]?.textContent ?? "";
        // What a collection is for; one that doesn't say takes anything. The
        // iPhone's Reminders makes one for tasks alone, which isn't a calendar here.
        const holdsEvents = parts => {
            const kinds = parts.flatMap(ps => [...ps.getElementsByTagNameNS(CAL, "comp")]).map(kind => kind.getAttribute("name"));
            return !kinds.length || kinds.includes("VEVENT");
        };
        return [...doc.getElementsByTagNameNS(DAV, "response")].map(response => {
            const ok = [...response.getElementsByTagNameNS(DAV, "propstat")].filter(ps => /\s200\s/.test(text(ps, DAV, "status")));
            const pick = (ns, name) => ok.map(ps => text(ps, ns, name)).find(Boolean) || "";
            const type = ok.flatMap(ps => [...ps.getElementsByTagNameNS(DAV, "resourcetype")])[0];
            return {
                href: decodeURIComponent(text(response, DAV, "href")),
                displayName: pick(DAV, "displayname"),
                color: pick("http://apple.com/ns/ical/", "calendar-color"),
                etag: pick(DAV, "getetag"),
                data: pick(CAL, "calendar-data"),
                isCalendar: Boolean(type && type.getElementsByTagNameNS(CAL, "calendar").length) && holdsEvents(ok)
            };
        });
    }

    // ---- quick add: "Dentist tue 3pm #work", "PSO raid fri 8-11pm", "Trip nov 12"

    const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
    const DAYNAMES = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];

    // Hours from a 12-hour clock; a bare hour (after "at") of 1-7 means PM.
    function hour24(h, m, meridiem, bare) {
        h = Number(h);
        if (meridiem) {
            const pm = /^p/i.test(meridiem);
            if (h === 12) h = pm ? 12 : 0; else if (pm) h += 12;
        } else if (bare && h >= 1 && h <= 7) {
            h += 12;
        }
        return h * 60 + Number(m || 0);
    }

    // Returns { summary, start, end, allDay, calendar (tag or ""), when } or
    // null for an empty title. `now` is the reference time.
    function parseQuickAdd(text, now = Date.now()) {
        let rest = ` ${String(text || "").replace(/\s+/g, " ").trim()} `;
        const take = re => {
            const m = re.exec(rest);
            if (m) rest = `${rest.slice(0, m.index)} ${rest.slice(m.index + m[0].length)}`;
            return m;
        };
        const today = localDay(now);
        let calendar = "", day = null, startMin = null, endMin = null, duration = null, allDayHint = false;
        const tag = take(/\s#([\p{L}\p{N}][\p{L}\p{N}_-]{0,47})(?=\s)/u);
        if (tag) calendar = tag[1].toLowerCase();
        const dur = take(/\sfor\s+(\d+(?:\.\d+)?)\s*(h|hr|hrs|hours?|m|mins?|minutes?)(?=\s)/i);
        if (dur) duration = Math.round(Number(dur[1]) * (/^h/i.test(dur[2]) ? 60 : 1));
        // Times: a range first, then a single time.
        let m = take(/\s(?:at\s+|from\s+)?(\d{1,2})(?::([0-5]\d))?\s*(am|pm|a|p)?\s*(?:-|–|to)\s*(\d{1,2})(?::([0-5]\d))?\s*(am|pm|a|p)?(?=\s)/i);
        if (m && (m[3] || m[6] || m[2] || m[5])) {
            const endMeridiem = m[6] || m[3];
            endMin = hour24(m[4], m[5], endMeridiem, !endMeridiem);
            startMin = hour24(m[1], m[2], m[3] || (endMeridiem && Number(m[1]) <= Number(m[4]) ? endMeridiem : ""), !m[3] && !endMeridiem);
        } else if (m) {
            rest = ` ${String(text || "").replace(/\s+/g, " ").trim()} `;           // a bare "3-5": not a time; start over
            if (tag) take(/\s#([\p{L}\p{N}][\p{L}\p{N}_-]{0,47})(?=\s)/u);
            if (dur) take(/\sfor\s+(\d+(?:\.\d+)?)\s*(h|hr|hrs|hours?|m|mins?|minutes?)(?=\s)/i);
        }
        if (startMin === null) {
            if ((m = take(/\s(?:at\s+)?(\d{1,2})(?::([0-5]\d))?\s*(am|pm|a\.m\.|p\.m\.)(?=\s)/i))) startMin = hour24(m[1], m[2], m[3], false);
            else if ((m = take(/\s(?:at\s+)?([01]?\d|2[0-3]):([0-5]\d)(?=\s)/))) startMin = Number(m[1]) * 60 + Number(m[2]);
            else if ((m = take(/\s(?:at\s+)?(noon|midday)(?=\s)/i))) startMin = 12 * 60;
            else if ((m = take(/\s(?:at\s+)?midnight(?=\s)/i))) startMin = 0;
            else if ((m = take(/\sat\s+(\d{1,2})(?=\s)/i)) && Number(m[1]) >= 1 && Number(m[1]) <= 12) startMin = hour24(m[1], 0, "", true);
        }
        // Dates. A pattern that isn't a real date (feb 30) stays in the title.
        const year = new Date(now).getFullYear();
        const beforeDate = rest;
        const dated = (y, mo, d) => {
            const t = new Date(y, mo, d);
            return t.getMonth() === mo && t.getDate() === d ? t.getTime() : null;
        };
        if ((m = take(/\s(?:on\s+)?(\d{4})-(\d{2})-(\d{2})(?=\s)/))) day = dated(+m[1], +m[2] - 1, +m[3]);
        else if ((m = take(/\s(?:on\s+)?(\d{1,2})\/(\d{1,2})(?:\/(\d{2}|\d{4}))?(?=\s)/))) {
            const y = m[3] ? (m[3].length === 2 ? 2000 + +m[3] : +m[3]) : year;
            day = dated(y, +m[1] - 1, +m[2]);
            if (day !== null && !m[3] && day < today) day = dated(y + 1, +m[1] - 1, +m[2]);
        } else if ((m = take(new RegExp(`\\s(?:on\\s+)?(${MONTHS.join("|")})[a-z]*\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?(?:,?\\s+(\\d{4}))?(?=\\s)`, "i")))
            || (m = take(new RegExp(`\\s(?:on\\s+)?(\\d{1,2})(?:st|nd|rd|th)?\\s+(${MONTHS.join("|")})[a-z]*\\.?(?:,?\\s+(\\d{4}))?(?=\\s)`, "i")))) {
            const monthFirst = isNaN(Number(m[1]));
            const mo = MONTHS.indexOf((monthFirst ? m[1] : m[2]).slice(0, 3).toLowerCase());
            const d = Number(monthFirst ? m[2] : m[1]);
            const y = m[3] ? +m[3] : year;
            day = dated(y, mo, d);
            if (day !== null && !m[3] && day < today) day = dated(y + 1, mo, d);
        } else if ((m = take(/\s(today|tonight)(?=\s)/i))) {
            day = today;
            if (/tonight/i.test(m[1]) && startMin === null) startMin = 19 * 60;
        } else if ((m = take(/\s(tomorrow|tmrw|tmr)(?=\s)/i))) {
            day = localDay(new Date(new Date(today).setDate(new Date(today).getDate() + 1)).getTime());
        } else if ((m = take(/\sin\s+(\d{1,3})\s+(days?|weeks?)(?=\s)/i))) {
            const n = Number(m[1]) * (/^w/i.test(m[2]) ? 7 : 1);
            const t = new Date(today); day = new Date(t.getFullYear(), t.getMonth(), t.getDate() + n).getTime();
        } else if ((m = take(/\s(?:on\s+)?(?:(next|this)\s+)?(sun|mon|tue|wed|thu|fri|sat)[a-z]*(?=\s)/i))) {
            const want = DAYNAMES.indexOf(m[2].toLowerCase());
            const t = new Date(today);
            let ahead = (want - t.getDay() + 7) % 7;
            if (m[1] && m[1].toLowerCase() === "next") ahead += 7;     // "next fri": the one after the coming one
            // Today's weekday with a time already gone means next week.
            else if (!m[1] && ahead === 0 && startMin !== null && today + startMin * 60000 <= now) ahead = 7;
            day = new Date(t.getFullYear(), t.getMonth(), t.getDate() + ahead).getTime();
        }
        if (m && day === null) rest = beforeDate;
        if ((m = take(/\sall[\s-]day(?=\s)/i))) allDayHint = true;
        const summary = rest.replace(/\s+/g, " ").replace(/^\s*(?:on|at|from)\s+|\s+(?:on|at|from)\s*$/gi, "").replace(/^[\s,;:-]+|[\s,;:-]+$/g, "").trim();
        if (!summary) return null;
        let allDay = startMin === null || allDayHint;
        if (day === null) {
            day = today;
            // A time that has already passed today means tomorrow.
            if (!allDay && today + startMin * 60000 <= now) { const t = new Date(today); day = new Date(t.getFullYear(), t.getMonth(), t.getDate() + 1).getTime(); }
        }
        const t = new Date(day);
        if (allDay) {
            return { summary, start: day, end: new Date(t.getFullYear(), t.getMonth(), t.getDate() + 1).getTime(), allDay: true, calendar };
        }
        const start = new Date(t.getFullYear(), t.getMonth(), t.getDate(), 0, startMin).getTime();
        let end;
        if (endMin !== null) end = new Date(t.getFullYear(), t.getMonth(), t.getDate() + (endMin <= startMin ? 1 : 0), 0, endMin).getTime();
        else end = start + (duration || 60) * 60000;
        return { summary, start, end, allDay: false, calendar };
    }

    // ---- .ics files: import (one resource per UID) and export (one file)

    // Splits a calendar file into one resource per event UID (overrides stay
    // with their series; time-zone definitions go with every resource).
    function splitIcs(text) {
        const calendar = parseComponent(text);
        if (!calendar) return [];
        const zones = calendar.children.filter(c => c.name === "VTIMEZONE");
        const byUid = new Map();
        calendar.children.filter(c => c.name === "VEVENT").forEach(vevent => {
            const uid = unescapeText(propOf(vevent, "UID")?.value || "").trim() || uidNew();
            if (!propOf(vevent, "UID")) vevent.props.unshift({ name: "UID", params: {}, value: uid });
            if (!byUid.has(uid)) byUid.set(uid, []);
            byUid.get(uid).push(vevent);
        });
        return [...byUid.entries()].slice(0, 5000).map(([uid, vevents]) => ({
            uid,
            text: serializeComponent({ name: "VCALENDAR", props: [
                { name: "VERSION", params: {}, value: "2.0" },
                { name: "PRODID", params: {}, value: "-//Aeolionware//ASCS 2.21.0//EN" }
            ], children: [...zones, ...vevents] }) + "\r\n"
        }));
    }

    // The server file name for an event id: the id itself when it is a safe
    // name, otherwise one derived from it (FNV-1a, 2 x 32 bits), so importing
    // the same file twice finds the same events instead of duplicating them.
    function resourceNameFor(uid) {
        const text = String(uid || "");
        if (/^[A-Za-z0-9][A-Za-z0-9._@-]{0,127}$/.test(text) && !text.includes("..")) return text;
        let a = 0x811c9dc5, b = 0x01000193 ^ 0x5bd1e995;
        for (const ch of new TextEncoder().encode(text)) {
            a = Math.imul(a ^ ch, 0x01000193) >>> 0;
            b = Math.imul(b ^ ch, 0x5bd1e995) >>> 0;
        }
        return `imp-${a.toString(16).padStart(8, "0")}${b.toString(16).padStart(8, "0")}`;
    }

    // One file from many resources (time zones de-duplicated by TZID).
    function joinIcs(texts, name = "") {
        const zones = new Map(), events = [];
        texts.forEach(text => {
            const calendar = parseComponent(text);
            if (!calendar) return;
            calendar.children.forEach(c => {
                if (c.name === "VTIMEZONE") zones.set(propOf(c, "TZID")?.value || String(zones.size), c);
                else if (c.name === "VEVENT") events.push(c);
            });
        });
        const props = [{ name: "VERSION", params: {}, value: "2.0" }, { name: "PRODID", params: {}, value: "-//Aeolionware//ASCS 2.21.0//EN" }, { name: "CALSCALE", params: {}, value: "GREGORIAN" }];
        if (name) props.push({ name: "X-WR-CALNAME", params: {}, value: escapeText(name) });
        return serializeComponent({ name: "VCALENDAR", props, children: [...zones.values(), ...events] }) + "\r\n";
    }

    // ---- spanning bars: multi-day events across a row of day cells

    const localDay = ms => { const t = new Date(ms); return new Date(t.getFullYear(), t.getMonth(), t.getDate()).getTime(); };
    const dayIndex = (ms, rowStart) => Math.round((localDay(ms) - localDay(rowStart)) / DAY);

    // Whether an occurrence is drawn as a bar: all-day, or crossing midnight.
    function spansDays(occ) {
        return occ.allDay || localDay(occ.start) !== localDay(Math.max(occ.start, occ.end - 1));
    }

    // For a row of `days` columns starting at rowStart: each bar's first and
    // last column, its lane (bars that share a column never share a lane;
    // earlier and longer bars take the upper lanes), and whether it continues
    // before or after the row (drawn with an arrow).
    function layoutSpans(items, rowStart, days) {
        const placed = items.map(item => {
            const first = dayIndex(item.start, rowStart);
            const last = dayIndex(Math.max(item.start, item.end - 1), rowStart);
            return { item, first, last };
        }).filter(p => p.last >= 0 && p.first < days)
            .map(p => ({ ...p, startCol: Math.max(0, p.first), endCol: Math.min(days - 1, p.last), continuesBefore: p.first < 0, continuesAfter: p.last >= days }))
            .sort((a, b) => a.startCol - b.startCol || (b.endCol - b.startCol) - (a.endCol - a.startCol) || a.item.start - b.item.start);
        const lanes = [];
        placed.forEach(p => {
            let lane = lanes.findIndex(lastCol => lastCol < p.startCol);
            if (lane < 0) { lane = lanes.length; lanes.push(-1); }
            lanes[lane] = p.endCol;
            p.lane = lane;
        });
        return placed.map(({ item, startCol, endCol, lane, continuesBefore, continuesAfter }) => ({ ...item, startCol, endCol, lane, continuesBefore, continuesAfter }));
    }

    // ---- the week view's layout: side-by-side lanes for overlapping events

    function layoutDay(items) {
        const sorted = [...items].sort((a, b) => a.start - b.start || b.end - a.end);
        const placed = [];
        let cluster = [], clusterEnd = -Infinity;
        const flush = () => {
            const lanes = [];
            cluster.forEach(item => {
                let lane = lanes.findIndex(end => end <= item.start);
                if (lane < 0) { lane = lanes.length; lanes.push(0); }
                lanes[lane] = item.end;
                placed.push({ ...item, lane });
            });
            placed.slice(placed.length - cluster.length).forEach(p => { p.lanes = lanes.length; });
            cluster = [];
            clusterEnd = -Infinity;
        };
        sorted.forEach(item => {
            if (item.start >= clusterEnd && cluster.length) flush();
            cluster.push(item);
            clusterEnd = Math.max(clusterEnd, item.end);
        });
        if (cluster.length) flush();
        return placed;
    }

    // ---- the almanac's countdowns as all-day days
    // A countdown is {date, name}: "MM-DD" every year or "YYYY-MM-DD" once.
    // Returns the days that fall in [from, to) as {start, end, name, date};
    // 02-29 falls on leap years only, and impossible dates give nothing.
    function countdownDays(countdowns, from, to) {
        const out = [];
        const local = (y, m, d) => {
            const t = new Date(y, m - 1, d);
            return t.getFullYear() === y && t.getMonth() === m - 1 && t.getDate() === d ? t.getTime() : null;
        };
        const add = (start, item) => {
            if (start === null) return;
            const t = new Date(start);
            const end = new Date(t.getFullYear(), t.getMonth(), t.getDate() + 1).getTime();
            if (start < to && end > from) out.push({ start, end, name: item.name, date: item.date });
        };
        (Array.isArray(countdowns) ? countdowns : []).forEach(item => {
            const name = String(item?.name ?? "").trim();
            const date = String(item?.date ?? "");
            if (!name) return;
            let match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
            if (match) return add(local(+match[1], +match[2], +match[3]), { name, date });
            match = /^(\d{2})-(\d{2})$/.exec(date);
            if (!match || local(2024, +match[1], +match[2]) === null) return;
            for (let year = new Date(from).getFullYear(); year <= new Date(to).getFullYear(); year++) add(local(year, +match[1], +match[2]), { name, date });
        });
        return out.sort((a, b) => a.start - b.start || a.name.localeCompare(b.name));
    }

    // The Podium's Next Up (2.2.0): what hasn't ended, in date order,
    // with a day's all-day events before its timed ones. The calendar's own
    // order puts every all-day event first, which suits a day's cell but would
    // put a holiday weeks away above tonight.
    function nextUp(occurrences, now, limit = 5) {
        const day = ms => { const t = new Date(ms); return new Date(t.getFullYear(), t.getMonth(), t.getDate()).getTime(); };
        return occurrences.filter(occ => occ.end > now && !isCancelled(occ.event))
            .sort((a, b) => day(a.start) - day(b.start) || (b.allDay - a.allDay) || a.start - b.start || a.end - b.end)
            .slice(0, limit);
    }

    // How far a day is from today, in words, for the agenda (2.21.0): "Today",
    // "Tomorrow", "In 4 days", "Yesterday", "3 days ago". Counts calendar days
    // (local midnights), so a change of clock time doesn't make it a day off.
    function relativeDay(day, today) {
        const midnight = value => {
            const t = new Date(value);
            return Date.UTC(t.getFullYear(), t.getMonth(), t.getDate());
        };
        const days = Math.round((midnight(day) - midnight(today)) / DAY);
        if (!Number.isFinite(days)) return "";
        if (days === 0) return "Today";
        if (days === 1) return "Tomorrow";
        if (days === -1) return "Yesterday";
        return days > 0 ? `In ${days} days` : `${-days} days ago`;
    }

    global.ASCSCalendar = {
        countdownDays, nextUp, relativeDay,
        DAY, WEEKDAYS, unfold, parseLine, parseComponent, serializeComponent, escapeText, unescapeText, fold,
        parseDateValue, parseDuration, formatTrigger, parseRrule, formatRrule, fitsEditor, sameRepeat, describeReminder, wallToInstant, zoneOffset,
        readEvent, readResource, expandStarts, occurrences, reminders, uidNew, newResource, editResource, skipOccurrence, snapStart,
        resizeEdge, daysBetween, shiftDays, timeParts, stepTime, setTimePart, dateParts, stepDate, setDatePart,
        overrideOccurrence, restoreOccurrence, moveOverrides, seriesMove, moveRule, isSeries, isCancelled, matchesSeries,
        fieldsOf, parseMultistatus, layoutDay, spansDays, layoutSpans, parseQuickAdd, splitIcs, joinIcs, resourceNameFor, formatDate, formatLocalDateTime, formatUtc
    };
})(globalThis);
