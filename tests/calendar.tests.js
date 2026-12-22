"use strict";

(function () {
    const C = globalThis.ASCSCalendar;
    const { check, equal } = globalThis.TestHarness;
    const local = (y, mo, d, h = 0, mi = 0) => new Date(y, mo - 1, d, h, mi).getTime();
    const ymdhm = ms => { const t = new Date(ms); return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, "0")}-${String(t.getDate()).padStart(2, "0")} ${String(t.getHours()).padStart(2, "0")}:${String(t.getMinutes()).padStart(2, "0")}`; };
    const cal = (...lines) => ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Test//EN", ...lines, "END:VCALENDAR"].join("\r\n");
    const ev = (...lines) => ["BEGIN:VEVENT", "UID:test-1", ...lines, "END:VEVENT"];

    // Reading
    equal("unfold: continuation lines", C.unfold("SUMMARY:Long\r\n  title\r\nUID:x").join("|"), "SUMMARY:Long title|UID:x");
    const line = C.parseLine('ATTENDEE;CN="Doe; John":mailto:j@example.com');
    equal("line: quoted parameter with ; and :", `${line.name}|${line.params.CN}|${line.value}`, "ATTENDEE|Doe; John|mailto:j@example.com");
    equal("text: escapes", C.unescapeText("a\\, b\\; c\\nd\\\\e"), "a, b; c\nd\\e");
    equal("text: escape round trip", C.unescapeText(C.escapeText("Dinner; Mom, Dad\nback\\slash")), "Dinner; Mom, Dad\nback\\slash");
    const long = "DESCRIPTION:" + "é".repeat(60);
    check("fold: lines at most 75 octets", C.fold(long).split("\r\n").every(part => new TextEncoder().encode(part).length <= 75));
    equal("fold: unfolds back", C.unfold(C.fold(long)).join(""), long);

    const timed = C.readResource(cal(...ev("DTSTART:20261110T150000", "DTEND:20261110T163000", "SUMMARY:Dentist\\, Dr. Lee", "LOCATION:Main St")));
    equal("event: floating time is local", ymdhm(timed.master.start), "2026-11-10 15:00");
    equal("event: summary unescaped", timed.master.summary, "Dentist, Dr. Lee");
    equal("event: length", (timed.master.end - timed.master.start) / 60000, 90);
    const allDay = C.readResource(cal(...ev("DTSTART;VALUE=DATE:20261225", "DTEND;VALUE=DATE:20261226", "SUMMARY:Christmas")));
    equal("event: all-day", `${allDay.master.allDay} ${ymdhm(allDay.master.start)}`, "true 2026-12-25 00:00");
    const utc = C.readResource(cal(...ev("DTSTART:20261110T200000Z", "DURATION:PT1H")));
    equal("event: UTC instant", new Date(utc.master.start).toISOString(), "2026-11-10T20:00:00.000Z");
    equal("event: DURATION", (utc.master.end - utc.master.start) / 60000, 60);
    const tokyo = C.readResource(cal(...ev("DTSTART;TZID=Asia/Tokyo:20261111T090000", "DTEND;TZID=Asia/Tokyo:20261111T100000")));
    equal("event: another time zone (Tokyo 09:00 = 00:00 UTC)", new Date(tokyo.master.start).toISOString(), "2026-11-11T00:00:00.000Z");
    const la = C.readResource(cal(...ev("DTSTART;TZID=America/Los_Angeles:20260701T120000", "DTEND;TZID=America/Los_Angeles:20260701T130000")));
    equal("event: summer time in another zone (LA noon in July = 19:00 UTC)", new Date(la.master.start).toISOString(), "2026-07-01T19:00:00.000Z");
    const unknownZone = C.readResource(cal(...ev("DTSTART;TZID=Eastern Standard Time:20261110T150000", "DTEND;TZID=Eastern Standard Time:20261110T160000")));
    equal("event: an unknown zone name is read as local time", ymdhm(unknownZone.master.start), "2026-11-10 15:00");
    equal("event: garbage", C.readResource("not a calendar"), null);
    equal("event: no start", C.readResource(cal(...ev("SUMMARY:x"))), null);

    // Reminders
    const withAlarm = C.readResource(cal("BEGIN:VEVENT", "UID:a", "DTSTART:20261110T150000", "DTEND:20261110T160000", "SUMMARY:Dentist",
        "BEGIN:VALARM", "ACTION:DISPLAY", "TRIGGER:-PT15M", "END:VALARM", "END:VEVENT"));
    const due = C.reminders(withAlarm, local(2026, 11, 10, 14, 0), local(2026, 11, 10, 16, 0));
    equal("reminder: 15 minutes before", due.length && ymdhm(due[0].at), "2026-11-10 14:45");
    equal("reminder: outside the window", C.reminders(withAlarm, local(2026, 11, 11), local(2026, 11, 12)).length, 0);
    equal("trigger: minutes / hours / days", [15, 60, 1440, 0].map(C.formatTrigger).join(" "), "-PT15M -PT1H -P1D PT0S");
    equal("duration: parsed", C.parseDuration("-P1DT2H"), -(26 * 3600000));

    // Repeats
    const starts = (lines, from, to) => C.occurrences(C.readResource(cal(...ev(...lines))), from, to).map(o => ymdhm(o.start));
    equal("weekly: Tue and Thu", starts(["DTSTART:20261103T090000", "DTEND:20261103T100000", "RRULE:FREQ=WEEKLY;BYDAY=TU,TH"], local(2026, 11, 1), local(2026, 11, 13)).join(", "),
        "2026-11-03 09:00, 2026-11-05 09:00, 2026-11-10 09:00, 2026-11-12 09:00");
    equal("weekly: stays at 09:00 across the end of daylight saving (1 Nov 2026)",
        starts(["DTSTART:20261026T090000", "DTEND:20261026T100000", "RRULE:FREQ=WEEKLY"], local(2026, 10, 20), local(2026, 11, 10)).join(", "),
        "2026-10-26 09:00, 2026-11-02 09:00, 2026-11-09 09:00");
    equal("weekly: every 2 weeks, count 3", starts(["DTSTART:20261102T180000", "DTEND:20261102T190000", "RRULE:FREQ=WEEKLY;INTERVAL=2;COUNT=3"], local(2026, 1, 1), local(2027, 6, 1)).join(", "),
        "2026-11-02 18:00, 2026-11-16 18:00, 2026-11-30 18:00");
    equal("daily: until (inclusive)", starts(["DTSTART:20261101T070000", "DTEND:20261101T073000", "RRULE:FREQ=DAILY;UNTIL=20261103T120000Z"], local(2026, 10, 1), local(2026, 12, 1)).length, 3);
    equal("daily: skipped dates", starts(["DTSTART:20261101T070000", "DTEND:20261101T073000", "RRULE:FREQ=DAILY;COUNT=4", "EXDATE:20261102T070000"], local(2026, 10, 1), local(2026, 12, 1)).join(", "),
        "2026-11-01 07:00, 2026-11-03 07:00, 2026-11-04 07:00");
    equal("monthly: the 31st skips short months", starts(["DTSTART:20260131T120000", "DTEND:20260131T130000", "RRULE:FREQ=MONTHLY;COUNT=4"], local(2026, 1, 1), local(2027, 1, 1)).join(", "),
        "2026-01-31 12:00, 2026-03-31 12:00, 2026-05-31 12:00, 2026-07-31 12:00");
    equal("monthly: 2nd Tuesday", starts(["DTSTART:20261110T190000", "DTEND:20261110T200000", "RRULE:FREQ=MONTHLY;BYDAY=2TU"], local(2026, 11, 1), local(2027, 2, 1)).join(", "),
        "2026-11-10 19:00, 2026-12-08 19:00, 2027-01-12 19:00");
    equal("monthly: last Friday", starts(["DTSTART:20261127T170000", "DTEND:20261127T180000", "RRULE:FREQ=MONTHLY;BYDAY=-1FR"], local(2026, 11, 1), local(2027, 2, 1)).join(", "),
        "2026-11-27 17:00, 2026-12-25 17:00, 2027-01-29 17:00");
    equal("yearly: 29 February only in leap years", starts(["DTSTART;VALUE=DATE:20280229", "DTEND;VALUE=DATE:20280301", "RRULE:FREQ=YEARLY"], local(2028, 1, 1), local(2033, 1, 1)).join(", "),
        "2028-02-29 00:00, 2032-02-29 00:00");
    equal("yearly: birthdays (all-day)", starts(["DTSTART;VALUE=DATE:19900315", "DTEND;VALUE=DATE:19900316", "RRULE:FREQ=YEARLY"], local(2026, 1, 1), local(2028, 1, 1)).join(", "),
        "2026-03-15 00:00, 2027-03-15 00:00");
    const overridden = C.readResource(cal(...ev("DTSTART:20261103T090000", "DTEND:20261103T100000", "RRULE:FREQ=WEEKLY;COUNT=3", "SUMMARY:Standup"),
        "BEGIN:VEVENT", "UID:test-1", "RECURRENCE-ID:20261110T090000", "DTSTART:20261110T113000", "DTEND:20261110T123000", "SUMMARY:Standup (moved)", "END:VEVENT"));
    equal("override: a moved occurrence replaces the original", C.occurrences(overridden, local(2026, 11, 1), local(2026, 12, 1)).map(o => `${ymdhm(o.start)} ${o.event.summary}`).join(", "),
        "2026-11-03 09:00 Standup, 2026-11-10 11:30 Standup (moved), 2026-11-17 09:00 Standup");
    equal("rule: round trip", C.formatRrule(C.parseRrule("FREQ=MONTHLY;INTERVAL=2;BYDAY=-1FR;COUNT=5")), "FREQ=MONTHLY;INTERVAL=2;BYDAY=-1FR;COUNT=5");
    equal("rule: an unknown frequency shows only its first date", starts(["DTSTART:20261101T070000", "DTEND:20261101T073000", "RRULE:FREQ=HOURLY;COUNT=5"], local(2026, 10, 1), local(2026, 12, 1)).join(", "), "2026-11-01 07:00");
    check("rule: a daily rule from long ago stays bounded", starts(["DTSTART:19000101T000000", "DTEND:19000101T010000", "RRULE:FREQ=DAILY"], local(2026, 1, 1), local(2026, 1, 2)).length <= 1);

    // 2.18.0: repeats as an iPhone writes them
    const lineOf = (text, name) => C.unfold(text).filter(line => line.startsWith(name)).join("|");
    equal("iPhone rule: the last weekday of the month (BYSETPOS)", starts(["DTSTART:20261130T090000", "DTEND:20261130T100000", "RRULE:FREQ=MONTHLY;BYDAY=MO,TU,WE,TH,FR;BYSETPOS=-1"], local(2026, 11, 1), local(2027, 3, 1)).join(", "),
        "2026-11-30 09:00, 2026-12-31 09:00, 2027-01-29 09:00, 2027-02-26 09:00");
    equal("iPhone rule: the first Monday of January and July (BYMONTH)", starts(["DTSTART;VALUE=DATE:20260105", "DTEND;VALUE=DATE:20260106", "RRULE:FREQ=YEARLY;BYMONTH=1,7;BYDAY=1MO"], local(2026, 1, 1), local(2027, 2, 1)).join(", "),
        "2026-01-05 00:00, 2026-07-06 00:00, 2027-01-04 00:00");
    equal("iPhone rule: the 1st and 15th", starts(["DTSTART:20261101T120000", "DTEND:20261101T130000", "RRULE:FREQ=MONTHLY;BYMONTHDAY=1,15"], local(2026, 11, 1), local(2027, 1, 1)).join(", "),
        "2026-11-01 12:00, 2026-11-15 12:00, 2026-12-01 12:00, 2026-12-15 12:00");
    equal("iPhone rule: every other week, weeks from Sunday (WKST=SU)", starts(["DTSTART:20261101T180000", "DTEND:20261101T190000", "RRULE:FREQ=WEEKLY;INTERVAL=2;BYDAY=SU,MO;WKST=SU"], local(2026, 11, 1), local(2026, 12, 1)).join(", "),
        "2026-11-01 18:00, 2026-11-02 18:00, 2026-11-15 18:00, 2026-11-16 18:00, 2026-11-29 18:00, 2026-11-30 18:00");
    equal("iPhone rule: and from Monday, as a rule that doesn't say has them", starts(["DTSTART:20261101T180000", "DTEND:20261101T190000", "RRULE:FREQ=WEEKLY;INTERVAL=2;BYDAY=SU,MO"], local(2026, 11, 1), local(2026, 12, 1)).join(", "),
        "2026-11-01 18:00, 2026-11-09 18:00, 2026-11-15 18:00, 2026-11-23 18:00, 2026-11-29 18:00");
    equal("rule: the start is the first date, and counts, even off the rule", starts(["DTSTART:20261104T090000", "DTEND:20261104T100000", "RRULE:FREQ=WEEKLY;BYDAY=TH;COUNT=3"], local(2026, 11, 1), local(2027, 1, 1)).join(", "),
        "2026-11-04 09:00, 2026-11-05 09:00, 2026-11-12 09:00");
    equal("iPhone rule: a reminder only on its real dates", C.reminders(C.readResource(cal(...ev("DTSTART:20261130T090000", "DTEND:20261130T100000", "RRULE:FREQ=MONTHLY;BYDAY=MO,TU,WE,TH,FR;BYSETPOS=-1",
        "BEGIN:VALARM", "ACTION:DISPLAY", "TRIGGER:-PT15M", "END:VALARM"))), local(2026, 12, 1), local(2026, 12, 31)).length, 0);

    // ... and written back as written: an unchanged rule isn't Maestro's version of it
    const lastWeekday = cal(...ev("DTSTART:20261130T090000", "DTEND:20261130T100000", "SUMMARY:Rent", "RRULE:FREQ=MONTHLY;INTERVAL=1;BYDAY=MO,TU,WE,TH,FR;BYSETPOS=-1;WKST=SU"));
    const rent = C.fieldsOf(C.readResource(lastWeekday).master);
    equal("rule: kept as the iPhone wrote it", lineOf(C.editResource(lastWeekday, { ...rent, summary: "Rent due" }), "RRULE"), "RRULE:FREQ=MONTHLY;INTERVAL=1;BYDAY=MO,TU,WE,TH,FR;BYSETPOS=-1;WKST=SU");
    equal("rule: moved with its series, too", lineOf(C.editResource(lastWeekday, { ...rent, start: rent.start + 3600000, end: rent.end + 3600000 }), "RRULE"), "RRULE:FREQ=MONTHLY;INTERVAL=1;BYDAY=MO,TU,WE,TH,FR;BYSETPOS=-1;WKST=SU");
    const holidays = cal(...ev("DTSTART;VALUE=DATE:20261126", "DTEND;VALUE=DATE:20261127", "RRULE:FREQ=WEEKLY;UNTIL=20261231"));
    equal("rule: an all-day series' last date stays a date", lineOf(C.editResource(holidays, { ...C.fieldsOf(C.readResource(holidays).master), summary: "x" }), "RRULE"), "RRULE:FREQ=WEEKLY;UNTIL=20261231");
    equal("rule: ... and its day's end when the event gets a time", C.formatRrule(C.parseRrule("FREQ=WEEKLY;UNTIL=20261231"), false), `FREQ=WEEKLY;UNTIL=${C.formatUtc(local(2026, 12, 31, 23, 59) + 59000)}`);
    equal("rule: a time's date when the event becomes all-day", C.formatRrule(C.parseRrule("FREQ=DAILY;UNTIL=20261231T045959Z"), true), `FREQ=DAILY;UNTIL=${C.formatDate(Date.UTC(2026, 11, 31, 4, 59, 59))}`);
    equal("rule: an all-day UNTIL made in the editor is a date", C.formatRrule({ freq: "DAILY", interval: 1, until: local(2026, 12, 31), untilAllDay: true }, true), "FREQ=DAILY;UNTIL=20261231");
    equal("rule: the editor's every-other-week counts weeks from Sunday", C.formatRrule({ freq: "WEEKLY", interval: 2, byday: [{ n: 0, day: 0 }, { n: 0, day: 1 }], wkst: 0 }), "FREQ=WEEKLY;INTERVAL=2;BYDAY=SU,MO;WKST=SU");

    // What the editor's controls can show; the rest is "Custom" there
    const fits = (rule, y, mo, d) => C.fitsEditor(C.parseRrule(rule), local(y, mo, d, 9));
    equal("editor: shows weekly days, a day of the month and its place", [fits("FREQ=WEEKLY;BYDAY=TU,TH", 2026, 11, 3), fits("FREQ=MONTHLY;BYMONTHDAY=15", 2026, 11, 15), fits("FREQ=MONTHLY;BYDAY=2TU", 2026, 11, 10), fits("FREQ=MONTHLY;BYDAY=-1FR", 2026, 11, 27), fits("FREQ=YEARLY;COUNT=5", 2026, 3, 15)].join(), "true,true,true,true,true");
    equal("editor: not the last weekday, several days, other months, another weekday's place or a week from Monday", [fits("FREQ=MONTHLY;BYDAY=MO,TU,WE,TH,FR;BYSETPOS=-1", 2026, 11, 30), fits("FREQ=MONTHLY;BYMONTHDAY=1,15", 2026, 11, 1),
        fits("FREQ=YEARLY;BYMONTH=1,7;BYDAY=1MO", 2026, 1, 5), fits("FREQ=MONTHLY;BYDAY=2WE", 2026, 11, 10), fits("FREQ=WEEKLY;INTERVAL=2;BYDAY=SU,MO", 2026, 11, 1), fits("FREQ=DAILY;BYHOUR=9,17", 2026, 11, 1), fits("FREQ=HOURLY", 2026, 11, 1)].join(), "false,false,false,false,false,false,false");
    equal("editor: a week from Sunday it can show", fits("FREQ=WEEKLY;INTERVAL=2;BYDAY=SU,MO;WKST=SU", 2026, 11, 1), true);
    const thursdays = C.readResource(cal(...ev("DTSTART:20261105T090000", "DTEND:20261105T100000", "RRULE:FREQ=WEEKLY;BYDAY=TH;WKST=SU"))).master;
    equal("editor: what it would write instead gives the same dates, or doesn't", `${C.sameRepeat(thursdays, thursdays.rrule, { freq: "WEEKLY", interval: 1, byday: [{ n: 0, day: 4 }], wkst: 0 })} ${C.sameRepeat(thursdays, thursdays.rrule, { freq: "WEEKLY", interval: 1, byday: [{ n: 0, day: 5 }], wkst: 0 })}`, "true false");

    // Alerts stay as they are unless the reminder changes
    const twoAlerts = cal(...ev("DTSTART:20261110T150000", "DTEND:20261110T160000", "SUMMARY:Flight", "LOCATION:JFK Terminal 4", "X-APPLE-STRUCTURED-LOCATION;VALUE=URI;X-TITLE=JFK Terminal 4:geo:40.64,-73.78",
        "BEGIN:VALARM", "ACTION:DISPLAY", "TRIGGER:-PT1H", "X-WR-ALARMUID:A1", "END:VALARM", "BEGIN:VALARM", "ACTION:DISPLAY", "TRIGGER:-P1D", "END:VALARM"));
    const flightFields = C.fieldsOf(C.readResource(twoAlerts).master);
    const triggers = text => lineOf(text, "TRIGGER");
    equal("alerts: both kept when the reminder isn't changed", triggers(C.editResource(twoAlerts, { ...flightFields, summary: "Flight home" })), "TRIGGER:-PT1H|TRIGGER:-P1D");
    equal("alerts: a new reminder takes the shown one's place", triggers(C.editResource(twoAlerts, { ...flightFields, reminder: 30 })), "TRIGGER:-P1D|TRIGGER:-PT30M");
    equal("alerts: none removes them all", triggers(C.editResource(twoAlerts, { ...flightFields, reminder: null })), "");
    const nineAm = cal(...ev("DTSTART;VALUE=DATE:20261126", "DTEND;VALUE=DATE:20261127", "BEGIN:VALARM", "ACTION:DISPLAY", "TRIGGER:-PT15H", "END:VALARM"));
    const nineFields = C.fieldsOf(C.readResource(nineAm).master);
    equal("alerts: the day before at 9 AM is read as it is, and kept", `${nineFields.reminder} ${triggers(C.editResource(nineAm, { ...nineFields, summary: "x" }))}`, "900 TRIGGER:-PT15H");
    equal("alerts: in words when the list hasn't them", [C.describeReminder(900, true), C.describeReminder(2340, true), C.describeReminder(-540, true), C.describeReminder(90, false), C.describeReminder(4320, false), C.describeReminder(-10, false)].join(" | "),
        "1 day before at 9:00 AM | 2 days before at 9:00 AM | On the day at 9:00 AM | 1 hour 30 minutes before | 3 days before | 10 minutes after it starts");
    equal("alerts: on the day at 9 AM is after the start", `${C.fieldsOf(C.readResource(cal(...ev("DTSTART;VALUE=DATE:20261126", "BEGIN:VALARM", "ACTION:DISPLAY", "TRIGGER:PT9H", "END:VALARM"))).master).reminder} ${C.formatTrigger(-540)}`, "-540 PT9H");
    equal("alerts: the iPhone's 'no alert' placeholder isn't one", C.readResource(cal(...ev("DTSTART:20261110T150000", "BEGIN:VALARM", "ACTION:NONE", "TRIGGER;VALUE=DATE-TIME:19760401T005545Z", "END:VALARM"))).master.alarms.length, 0);
    const beforeEnd = C.reminders(C.readResource(cal(...ev("DTSTART:20261110T150000", "DTEND:20261110T160000", "BEGIN:VALARM", "ACTION:DISPLAY", "TRIGGER;RELATED=END:-PT5M", "END:VALARM"))), local(2026, 11, 10), local(2026, 11, 11));
    equal("alerts: one set from the end", beforeEnd.length && ymdhm(beforeEnd[0].at), "2026-11-10 15:55");
    const weeklyAlerts = cal(...ev("DTSTART:20261103T090000", "DTEND:20261103T100000", "RRULE:FREQ=WEEKLY", "BEGIN:VALARM", "ACTION:DISPLAY", "TRIGGER:-PT1H", "END:VALARM", "BEGIN:VALARM", "ACTION:DISPLAY", "TRIGGER:-P1D", "END:VALARM"));
    const weeklyFields = C.fieldsOf(C.readResource(weeklyAlerts).master);
    const onceMoved = C.overrideOccurrence(weeklyAlerts, local(2026, 11, 10, 9), { ...weeklyFields, start: local(2026, 11, 10, 11), end: local(2026, 11, 10, 12), rrule: null });
    equal("alerts: one date changed keeps the series' alerts", triggers(onceMoved), "TRIGGER:-PT1H|TRIGGER:-P1D|TRIGGER:-PT1H|TRIGGER:-P1D");
    check("place: the map pin stays with its place", C.editResource(twoAlerts, { ...flightFields, summary: "x" }).includes("X-APPLE-STRUCTURED-LOCATION"));
    check("place: and goes when the place is changed here", !C.editResource(twoAlerts, { ...flightFields, location: "LGA" }).includes("X-APPLE-STRUCTURED-LOCATION"));

    // A series begun long ago still reaches today; passing over the years
    // before gives the dates counting from the start would.
    equal("rule: a daily series begun in 2000 still shows today", starts(["DTSTART:20000101T080000", "DTEND:20000101T083000", "RRULE:FREQ=DAILY"], local(2026, 11, 10), local(2026, 11, 12)).join(", "),
        "2026-11-10 08:00, 2026-11-11 08:00");
    equal("rule: and every weekday since 1990", starts(["DTSTART:19900101T080000", "DTEND:19900101T083000", "RRULE:FREQ=DAILY;BYDAY=MO,TU,WE,TH,FR"], local(2026, 11, 13), local(2026, 11, 17)).join(", "),
        "2026-11-13 08:00, 2026-11-16 08:00");
    const fromTheStart = rule => {
        const resource = C.readResource(cal(...ev("DTSTART:20100105T100000", "DTEND:20100105T110000", `RRULE:${rule}`)));
        const from = local(2026, 11, 1), to = local(2027, 3, 1);
        const counted = C.expandStarts(resource.master, to, 100000).filter(ms => ms >= from && ms < to).map(ymdhm).join(", ");
        return counted !== "" && counted === C.occurrences(resource, from, to).map(o => ymdhm(o.start)).join(", ");
    };
    equal("rule: passing over the years before gives the same dates", ["FREQ=DAILY;INTERVAL=3", "FREQ=WEEKLY;INTERVAL=2;BYDAY=SU,WE;WKST=SU", "FREQ=MONTHLY;INTERVAL=5;BYDAY=-1FR", "FREQ=YEARLY;INTERVAL=4;BYMONTH=12,1;BYDAY=1TU"].map(fromTheStart).join(), "true,true,true,true");
    check("rule: a COUNT is still counted from the start", starts(["DTSTART:20000101T080000", "DTEND:20000101T083000", "RRULE:FREQ=DAILY;COUNT=3"], local(2026, 11, 1), local(2026, 12, 1)).length === 0);

    // A series moved to other days takes its rule with it
    const master = (...lines) => C.readResource(cal(...ev(...lines))).master;
    const moveBy = (event, days, ms = days * C.DAY) => C.moveRule(event, C.seriesMove(event.start, event.start + ms, ""));
    const movedRule = (start, rule, days) => C.formatRrule(moveBy(master(`DTSTART${start.length === 8 ? ";VALUE=DATE" : ""}:${start}`, `RRULE:${rule}`), days)) || "refused";
    equal("move: a weekly day goes with the series", movedRule("20261110T090000", "FREQ=WEEKLY;BYDAY=TU", 1), "FREQ=WEEKLY;BYDAY=WE");
    equal("move: every day it names does", movedRule("20261110T090000", "FREQ=WEEKLY;BYDAY=TU,TH", -1), "FREQ=WEEKLY;BYDAY=MO,WE");
    equal("move: other parts stay as written", movedRule("20261110T090000", "FREQ=WEEKLY;INTERVAL=1;BYDAY=TU;WKST=SU;X-ORDER=1", 1), "FREQ=WEEKLY;INTERVAL=1;BYDAY=WE;WKST=SU;X-ORDER=1");
    equal("move: every other weekend, its weeks begin a day later", movedRule("20261114T090000", "FREQ=WEEKLY;INTERVAL=2;BYDAY=SA,SU", 1), "FREQ=WEEKLY;INTERVAL=2;BYDAY=SU,MO;WKST=TU");
    const sameDatesMoved = (start, rule, days) => {
        const before = master(`DTSTART:${start}`, `DTEND:${start}`, `RRULE:${rule}`);
        const move = C.seriesMove(before.start, before.start + days * C.DAY, "");
        const after = { ...before, start: move(before.start), end: move(before.end), rrule: C.moveRule(before, move) };
        const until = local(2027, 6, 1);
        return C.expandStarts(after, until).join() === C.expandStarts(before, until + 7 * C.DAY).map(move).filter(ms => ms <= until).join();
    };
    equal("move: each date moves by the same days", [sameDatesMoved("20261114T090000", "FREQ=WEEKLY;INTERVAL=2;BYDAY=SA,SU", 1), sameDatesMoved("20261110T090000", "FREQ=WEEKLY;BYDAY=TU,TH,SA", 2),
        sameDatesMoved("20261109T090000", "FREQ=DAILY;BYDAY=MO,TU,WE,TH,FR", -1), sameDatesMoved("20261110T090000", "FREQ=MONTHLY;BYDAY=TU", 1)].join(), "true,true,true,true");
    equal("move: a place in the month becomes the new date's", [movedRule("20261110T190000", "FREQ=MONTHLY;BYDAY=2TU", 1), movedRule("20261127T170000", "FREQ=MONTHLY;BYDAY=-1FR", 1),
        movedRule("20261126", "FREQ=YEARLY;BYMONTH=11;BYDAY=4TH", 1)].join(" | "), "FREQ=MONTHLY;BYDAY=2WE | FREQ=MONTHLY;BYDAY=-1SA | FREQ=YEARLY;BYMONTH=11;BYDAY=4FR");
    equal("move: a day of the month, counted from either end, and a month", [movedRule("20261115T120000", "FREQ=MONTHLY;BYMONTHDAY=15", 2), movedRule("20261130T120000", "FREQ=MONTHLY;BYMONTHDAY=-1", -1),
        movedRule("20261130", "FREQ=YEARLY;BYMONTH=11", 1)].join(" | "), "FREQ=MONTHLY;BYMONTHDAY=17 | FREQ=MONTHLY;BYMONTHDAY=-2 | FREQ=YEARLY;BYMONTH=12");
    equal("move: its last date moves too, as it was written", [movedRule("20261110", "FREQ=WEEKLY;BYDAY=TU;UNTIL=20261222", 1), movedRule("20261110T090000", "FREQ=WEEKLY;BYDAY=TU;UNTIL=20261222T235959", 1),
        movedRule("20261110T090000", "FREQ=WEEKLY;UNTIL=20261223T045959Z", -1)].join(" | "),
        `FREQ=WEEKLY;BYDAY=WE;UNTIL=20261223 | FREQ=WEEKLY;BYDAY=WE;UNTIL=20261223T235959 | FREQ=WEEKLY;UNTIL=${C.formatUtc(Date.UTC(2026, 11, 23, 4, 59, 59) - C.DAY)}`);
    equal("move: refused where it can't go with the series", [movedRule("20261130T090000", "FREQ=MONTHLY;BYDAY=MO,TU,WE,TH,FR;BYSETPOS=-1", 1), movedRule("20261101T120000", "FREQ=MONTHLY;BYMONTHDAY=1,15", 1),
        movedRule("20261103T190000", "FREQ=MONTHLY;BYDAY=2TU", 1), movedRule("20260105", "FREQ=YEARLY;BYDAY=1MO", 1), movedRule("20261101T070000", "FREQ=HOURLY", 1)].join(), "refused,refused,refused,refused,refused");
    const lastWeekdayMaster = master("DTSTART:20261130T090000", "RRULE:FREQ=MONTHLY;BYDAY=MO,TU,WE,TH,FR;BYSETPOS=-1");
    check("move: within its day, any rule stays itself", moveBy(lastWeekdayMaster, 0, 3600000) === lastWeekdayMaster.rrule);

    // Dates added to a series (RDATE)
    const clinic = C.readResource(cal(...ev("DTSTART:20261103T120000", "DTEND:20261103T130000", "SUMMARY:Clinic", "RRULE:FREQ=WEEKLY;COUNT=2", "RDATE:20261119T120000,20261110T120000",
        "RDATE;VALUE=PERIOD:20261125T150000/PT3H", "EXDATE:20261119T120000")));
    equal("added dates: shown, once each, a period with its own end, less a skipped one", C.occurrences(clinic, local(2026, 11, 1), local(2026, 12, 1)).map(o => `${ymdhm(o.start)}-${ymdhm(o.end).slice(11)}`).join(", "),
        "2026-11-03 12:00-13:00, 2026-11-10 12:00-13:00, 2026-11-25 15:00-18:00");
    const onlyAdded = C.readResource(cal(...ev("DTSTART;VALUE=DATE:20261103", "DTEND;VALUE=DATE:20261104", "RDATE;VALUE=DATE:20261201")));
    equal("added dates: with no rule, it's a series all the same", `${C.isSeries(onlyAdded.master)} ${C.occurrences(onlyAdded, local(2026, 11, 1), local(2027, 1, 1)).map(o => ymdhm(o.start)).join(", ")}`, "true 2026-11-03 00:00, 2026-12-01 00:00");
    const clinicText = cal(...ev("DTSTART:20261103T120000", "DTEND:20261103T130000", "RDATE:20261119T120000", "RDATE;VALUE=PERIOD:20261125T150000Z/20261125T180000Z"));
    const clinicFields = C.fieldsOf(C.readResource(clinicText).master);
    equal("added dates: kept as written unless given", lineOf(C.editResource(clinicText, { ...clinicFields, summary: "x" }), "RDATE"), "RDATE:20261119T120000|RDATE;VALUE=PERIOD:20261125T150000Z/20261125T180000Z");
    equal("added dates: given, they're written; none removes them", `${lineOf(C.editResource(clinicText, { ...clinicFields, rdates: [{ start: local(2026, 11, 20, 12), end: null }] }), "RDATE")}|${lineOf(C.editResource(clinicText, { ...clinicFields, rdates: [] }), "RDATE")}`,
        "RDATE:20261120T120000|");

    // An event called off
    const calledOff = C.readResource(cal(...ev("DTSTART:20261118T150000", "DTEND:20261118T160000", "STATUS:CANCELLED", "BEGIN:VALARM", "ACTION:DISPLAY", "TRIGGER:-PT10M", "END:VALARM")));
    const offShown = C.occurrences(calledOff, local(2026, 11, 18), local(2026, 11, 19));
    equal("cancelled: still shown, marked", `${offShown.length} ${C.isCancelled(offShown[0]?.event)}`, "1 true");
    equal("cancelled: no reminder, and not next up", `${C.reminders(calledOff, local(2026, 11, 18), local(2026, 11, 19)).length} ${C.nextUp(offShown, local(2026, 11, 18)).length}`, "0 0");

    const skipped = C.skipOccurrence(C.serializeComponent(overridden.calendar), local(2026, 11, 10, 9, 0));
    equal("skip one: the moved override is gone and the date skipped", C.occurrences(C.readResource(skipped), local(2026, 11, 1), local(2026, 12, 1)).map(o => ymdhm(o.start)).join(", "),
        "2026-11-03 09:00, 2026-11-17 09:00");
    const skipped2 = C.skipOccurrence(C.serializeComponent(overridden.calendar), local(2026, 11, 17, 9, 0));
    equal("skip one: a plain occurrence", C.occurrences(C.readResource(skipped2), local(2026, 11, 1), local(2026, 12, 1)).length, 2);
    equal("skip one: keeps the series' reminder settings untouched", C.skipOccurrence(withAlarm.calendar ? C.serializeComponent(withAlarm.calendar) : "", local(2026, 11, 10, 15)).includes("TRIGGER:-PT15M"), true);

    // Writing
    const fresh = C.newResource("ascs-test@ascs", { summary: "Raid night; bring snacks", location: "", description: "Line one\nLine two", start: local(2026, 11, 12, 20, 0), end: local(2026, 11, 12, 23, 0), allDay: false, rrule: { freq: "WEEKLY", interval: 1, byday: [{ n: 0, day: 4 }] }, exdates: [], reminder: 30 }, Date.UTC(2026, 10, 3, 12));
    const back = C.readResource(fresh);
    equal("new: reads back", `${back.master.summary}|${ymdhm(back.master.start)}|${back.master.rrule.freq}|${back.master.alarms[0].offset / 60000}`, "Raid night; bring snacks|2026-11-12 20:00|WEEKLY|-30");
    equal("new: multi-line notes", back.master.description, "Line one\nLine two");
    check("new: CRLF line endings and a PRODID", /\r\nPRODID:-\/\/Aeolionware\/\/ASCS/.test(fresh) && !/[^\r]\n/.test(fresh));
    const iphone = cal("BEGIN:VTIMEZONE", "TZID:America/New_York", "END:VTIMEZONE", "BEGIN:VEVENT", "UID:iphone-1", "DTSTART;TZID=America/New_York:20261110T150000",
        "DTEND;TZID=America/New_York:20261110T160000", "SUMMARY:From the phone", "X-APPLE-TRAVEL-ADVISORY-BEHAVIOR:AUTOMATIC", "ATTENDEE;CN=Sam:mailto:sam@example.com",
        "SEQUENCE:2", "BEGIN:VALARM", "TRIGGER:-PT10M", "ACTION:DISPLAY", "END:VALARM", "END:VEVENT");
    const edited = C.editResource(iphone, { summary: "Edited in ASCS", location: "", description: "", start: local(2026, 11, 10, 16, 0), end: local(2026, 11, 10, 17, 0), allDay: false, rrule: null, exdates: [] });
    check("edit: keeps the phone's own properties and attendees", edited.includes("X-APPLE-TRAVEL-ADVISORY-BEHAVIOR:AUTOMATIC") && edited.includes("ATTENDEE;CN=Sam:mailto:sam@example.com"));
    check("edit: keeps the time zone component", edited.includes("BEGIN:VTIMEZONE"));
    check("edit: keeps the alarm when the reminder isn't changed", edited.includes("TRIGGER:-PT10M"));
    equal("edit: bumps SEQUENCE", /SEQUENCE:3/.test(edited), true);
    equal("edit: new title and time", (r => `${r.master.summary} ${ymdhm(r.master.start)}`)(C.readResource(edited)), "Edited in ASCS 2026-11-10 16:00");
    const noAlarm = C.editResource(iphone, { summary: "x", start: local(2026, 11, 10, 16), end: local(2026, 11, 10, 17), allDay: false, rrule: null, exdates: [], reminder: null });
    equal("edit: removing the reminder", noAlarm.includes("VALARM"), false);

    // 2.18.0: an event keeps the time zones it has, whatever Maestro changes
    const away = cal("BEGIN:VTIMEZONE", "TZID:Asia/Tokyo", "END:VTIMEZONE", "BEGIN:VEVENT", "UID:away-1", "DTSTART;TZID=Asia/Tokyo:20261111T090000",
        "DTEND;TZID=Asia/Tokyo:20261111T100000", "SUMMARY:Call", "RRULE:FREQ=WEEKLY", "EXDATE;TZID=Asia/Tokyo:20261118T090000", "END:VEVENT");
    const call = C.fieldsOf(C.readResource(away).master);
    const renamed = C.editResource(away, { ...call, summary: "Renamed" });
    equal("zone: a new title leaves the times as they were", `${lineOf(renamed, "DTSTART")}|${lineOf(renamed, "DTEND")}|${lineOf(renamed, "EXDATE")}`,
        "DTSTART;TZID=Asia/Tokyo:20261111T090000|DTEND;TZID=Asia/Tokyo:20261111T100000|EXDATE;TZID=Asia/Tokyo:20261118T090000");
    const hourLater = C.editResource(away, { ...call, start: call.start + 3600000, end: call.end + 3600000 });
    equal("zone: a new time is written on the event's own clock", `${lineOf(hourLater, "DTSTART")}|${lineOf(hourLater, "DTEND")}`,
        "DTSTART;TZID=Asia/Tokyo:20261111T100000|DTEND;TZID=Asia/Tokyo:20261111T110000");
    equal("zone: and is the time chosen here", C.readResource(hourLater).master.start, call.start + 3600000);
    const skipAway = C.skipOccurrence(away, Date.UTC(2026, 10, 25));
    equal("zone: skipping one date", `${lineOf(skipAway, "DTSTART")}|${lineOf(skipAway, "EXDATE")}`,
        "DTSTART;TZID=Asia/Tokyo:20261111T090000|EXDATE;TZID=Asia/Tokyo:20261118T090000|EXDATE;TZID=Asia/Tokyo:20261125T090000");
    const onceLater = C.overrideOccurrence(away, Date.UTC(2026, 10, 25), { ...call, start: Date.UTC(2026, 10, 25, 2), end: Date.UTC(2026, 10, 25, 3), rrule: null });
    equal("zone: changing one date", `${lineOf(onceLater, "RECURRENCE-ID")}|${lineOf(onceLater, "DTSTART")}`,
        "RECURRENCE-ID;TZID=Asia/Tokyo:20261125T090000|DTSTART;TZID=Asia/Tokyo:20261111T090000|DTSTART;TZID=Asia/Tokyo:20261125T110000");
    const dayOn = C.moveOverrides(onceLater, ms => ms + C.DAY);
    equal("zone: a changed date moves with its series", lineOf(dayOn, "RECURRENCE-ID"), "RECURRENCE-ID;TZID=Asia/Tokyo:20261126T090000");
    const flight = cal(...ev("DTSTART;TZID=America/Los_Angeles:20260701T120000", "DTEND;TZID=America/New_York:20260701T203000", "SUMMARY:Flight"));
    const flown = C.editResource(flight, { ...C.fieldsOf(C.readResource(flight).master), location: "Gate 4" });
    equal("zone: the start's and the end's can differ", `${lineOf(flown, "DTSTART")}|${lineOf(flown, "DTEND")}`,
        "DTSTART;TZID=America/Los_Angeles:20260701T120000|DTEND;TZID=America/New_York:20260701T203000");
    const inUtc = cal(...ev("DTSTART:20260701T160000Z", "DURATION:PT30M"));
    const utcEdited = C.editResource(inUtc, { ...C.fieldsOf(C.readResource(inUtc).master), summary: "x" });
    equal("zone: UTC stays UTC, a length becoming an end", `${lineOf(utcEdited, "DTSTART")}|${lineOf(utcEdited, "DTEND")}`, "DTSTART:20260701T160000Z|DTEND:20260701T163000Z");
    const outlook = cal(...ev("DTSTART;TZID=Tokyo Standard Time:20261111T090000", "DTEND;TZID=Tokyo Standard Time:20261111T100000"));
    const outlookEdited = C.editResource(outlook, { ...C.fieldsOf(C.readResource(outlook).master), summary: "x" });
    equal("zone: one this PC doesn't know is kept as written", lineOf(outlookEdited, "DTSTART"), "DTSTART;TZID=Tokyo Standard Time:20261111T090000");
    const wholeDay = C.editResource(away, { ...call, start: local(2026, 11, 11), end: local(2026, 11, 12), allDay: true, rrule: null, exdates: [] });
    equal("zone: none for an all-day event", lineOf(wholeDay, "DTSTART"), "DTSTART;VALUE=DATE:20261111");
    equal("zone: none for an event made in Maestro", `${lineOf(fresh, "DTSTART")}|${lineOf(C.editResource(fresh, C.fieldsOf(back.master)), "DTSTART")}`, "DTSTART:20261112T200000|DTSTART:20261112T200000");
    const elsewhere = C.newResource("moved@ascs", { ...call, rrule: null, exdates: [] }, 0, away);
    equal("zone: one date moved to another calendar keeps the series' zone, and its definition", `${lineOf(elsewhere, "DTSTART")}|${elsewhere.includes("BEGIN:VTIMEZONE")}`, "DTSTART;TZID=Asia/Tokyo:20261111T090000|true");

    // A series moves on its own clock: a day on from 9:00 in Los Angeles is 9:00
    // there, either side of its clocks going back (November 1, 2026).
    const onClock = C.seriesMove(Date.UTC(2026, 9, 20, 16), Date.UTC(2026, 9, 21, 17), "America/Los_Angeles");
    equal("series move: the dragged date lands where it was put", onClock(Date.UTC(2026, 9, 20, 16)), Date.UTC(2026, 9, 21, 17));
    equal("series move: a later date keeps the clock time", onClock(Date.UTC(2026, 9, 31, 16)), Date.UTC(2026, 10, 1, 18));
    equal("series move: with no zone, on this PC's clock", ymdhm(C.seriesMove(local(2026, 10, 20, 9), local(2026, 10, 21, 8, 30), "")(local(2026, 10, 31, 9))), "2026-11-01 08:30");
    check("uid: shape", /^ascs-\d{14}-[0-9a-f]{8}$/.test(C.uidNew(Date.UTC(2026, 10, 3), () => 0.5)));

    // Server replies
    const xml = `<?xml version="1.0"?><multistatus xmlns="DAV:" xmlns:C="urn:ietf:params:xml:ns:caldav" xmlns:ICAL="http://apple.com/ns/ical/">
        <response><href>/maestro/</href><propstat><prop><resourcetype><collection/></resourcetype></prop><status>HTTP/1.1 200 OK</status></propstat></response>
        <response><href>/maestro/gaming/</href><propstat><prop><resourcetype><collection/><C:calendar/></resourcetype><displayname>Gaming &amp; Retro</displayname><ICAL:calendar-color>#E3C072FF</ICAL:calendar-color></prop><status>HTTP/1.1 200 OK</status></propstat>
        <propstat><prop><getctag/></prop><status>HTTP/1.1 404 Not Found</status></propstat></response>
        <response><href>/maestro/gaming/a%40ascs.ics</href><propstat><prop><getetag>"e1"</getetag><C:calendar-data>BEGIN:VCALENDAR&#13;
END:VCALENDAR</C:calendar-data></prop><status>HTTP/1.1 200 OK</status></propstat></response></multistatus>`;
    const responses = C.parseMultistatus(xml);
    equal("multistatus: calendars found", responses.filter(r => r.isCalendar).map(r => `${r.href} ${r.displayName} ${r.color}`).join(), "/maestro/gaming/ Gaming & Retro #E3C072FF");
    equal("multistatus: event data and version", `${responses[2].href} ${responses[2].etag} ${responses[2].data.startsWith("BEGIN:VCALENDAR")}`, '/maestro/gaming/a@ascs.ics "e1" true');
    // 2.18.0: what the iPhone's Reminders made when the account was added with
    // Reminders on: a collection for tasks, which isn't a calendar of events.
    const kinds = C.parseMultistatus(`<?xml version="1.0"?><multistatus xmlns="DAV:" xmlns:C="urn:ietf:params:xml:ns:caldav">${[
        ["F090856E-B371-4B6E-A450-CFEA396920EB", "DEFAULT_TASK_CALENDAR_NAME", "<C:comp name=\"VTODO\"/>"],
        ["personal", "Personal", "<C:comp name=\"VEVENT\"/>"],
        ["both", "Both", "<C:comp name=\"VTODO\"/><C:comp name=\"VEVENT\"/>"]
    ].map(([id, name, kind]) => `<response><href>/maestro/${id}/</href><propstat><prop><resourcetype><collection/><C:calendar/></resourcetype><displayname>${name}</displayname><C:supported-calendar-component-set>${kind}</C:supported-calendar-component-set></prop><status>HTTP/1.1 200 OK</status></propstat></response>`).join("")}</multistatus>`);
    equal("multistatus: a list of tasks isn't a calendar", kinds.filter(r => r.isCalendar).map(r => r.displayName).join(), "Personal,Both");
    equal("multistatus: garbage", C.parseMultistatus("<not xml").length, 0);

    // Quick add (reference: Tuesday 3 November 2026, 10:00)
    const ref = local(2026, 11, 3, 10, 0);
    const qa = text => { const r = C.parseQuickAdd(text, ref); return r ? `${r.summary} | ${ymdhm(r.start)}${r.allDay ? " all day" : ` – ${ymdhm(r.end).slice(11)}`}${r.calendar ? ` #${r.calendar}` : ""}` : null; };
    equal("quick add: weekday and time", qa("Dentist tue 3pm"), "Dentist | 2026-11-03 15:00 – 16:00");
    equal("quick add: today's weekday with a time already gone means next week", qa("Dentist tue 9am"), "Dentist | 2026-11-10 09:00 – 10:00");
    equal("quick add: 'this' keeps today", qa("Dentist this tue 9am"), "Dentist | 2026-11-03 09:00 – 10:00");
    equal("quick add: a range with one meridiem", qa("PSO raid fri 8-11pm #gaming"), "PSO raid | 2026-11-06 20:00 – 23:00 #gaming");
    equal("quick add: across noon", qa("Workshop thu 11-2pm"), "Workshop | 2026-11-05 11:00 – 14:00");
    equal("quick add: tomorrow at a bare hour (afternoon)", qa("Call Sam tomorrow at 3"), "Call Sam | 2026-11-04 15:00 – 16:00");
    equal("quick add: a bare morning hour", qa("Gym at 9 thursday"), "Gym | 2026-11-05 09:00 – 10:00");
    equal("quick add: 24-hour time and a length", qa("Standup 09:30 for 15m"), "Standup | 2026-11-04 09:30 – 09:45");
    equal("quick add: a time already past today means tomorrow", qa("Coffee 8am"), "Coffee | 2026-11-04 08:00 – 09:00");
    equal("quick add: month name, all day", qa("Mom's birthday nov 12"), "Mom's birthday | 2026-11-12 00:00 all day");
    equal("quick add: day before month", qa("Trip 3 Dec"), "Trip | 2026-12-03 00:00 all day");
    equal("quick add: a past date means next year", qa("New year party jan 1"), "New year party | 2027-01-01 00:00 all day");
    equal("quick add: US numeric date", qa("Taxes 4/15 noon"), "Taxes | 2027-04-15 12:00 – 13:00");
    equal("quick add: ISO date", qa("Launch 2026-12-01 at 10:30am for 2h"), "Launch | 2026-12-01 10:30 – 12:30");
    equal("quick add: next friday", qa("Review next fri"), "Review | 2026-11-13 00:00 all day");
    equal("quick add: in N days", qa("Follow up in 10 days"), "Follow up | 2026-11-13 00:00 all day");
    equal("quick add: tonight", qa("Movie tonight"), "Movie | 2026-11-03 19:00 – 20:00");
    equal("quick add: numbers in titles stay", qa("Halo 3 tournament sat"), "Halo 3 tournament | 2026-11-07 00:00 all day");
    equal("quick add: connectors trimmed", qa("Lunch with Sam on wed at 12:30pm"), "Lunch with Sam | 2026-11-04 12:30 – 13:30");
    equal("quick add: overnight range", qa("Stream sat 10pm-2am"), "Stream | 2026-11-07 22:00 – 02:00");
    equal("quick add: no title", C.parseQuickAdd("tomorrow 3pm", ref), null);
    equal("quick add: an impossible date isn't a date", qa("Party feb 30"), "Party feb 30 | 2026-11-03 00:00 all day");

    // .ics files
    const file = cal("BEGIN:VTIMEZONE", "TZID:America/New_York", "END:VTIMEZONE",
        "BEGIN:VEVENT", "UID:a@x", "DTSTART;TZID=America/New_York:20261110T090000", "DTEND;TZID=America/New_York:20261110T100000", "RRULE:FREQ=WEEKLY", "SUMMARY:Series", "END:VEVENT",
        "BEGIN:VEVENT", "UID:a@x", "RECURRENCE-ID;TZID=America/New_York:20261117T090000", "DTSTART;TZID=America/New_York:20261117T110000", "DTEND;TZID=America/New_York:20261117T120000", "SUMMARY:Moved", "END:VEVENT",
        "BEGIN:VEVENT", "UID:b@x", "DTSTART;VALUE=DATE:20261201", "DTEND;VALUE=DATE:20261202", "SUMMARY:Other", "END:VEVENT");
    const parts = C.splitIcs(file);
    equal("ics split: one resource per event, overrides kept with their series", parts.map(p => `${p.uid}:${(p.text.match(/BEGIN:VEVENT/g) || []).length}`).join(" "), "a@x:2 b@x:1");
    check("ics split: time zones travel with each resource", parts.every(p => p.text.includes("TZID:America/New_York")));
    equal("ics split: each resource reads back", parts.map(p => C.readResource(p.text).master.summary).join(", "), "Series, Other");
    const joined = C.joinIcs(parts.map(p => p.text), "Gaming, retro");
    equal("ics join: one time zone, all events, the calendar's name", `${(joined.match(/BEGIN:VTIMEZONE/g) || []).length} ${(joined.match(/BEGIN:VEVENT/g) || []).length} ${/X-WR-CALNAME:Gaming\\, retro/.test(joined)}`, "1 3 true");
    equal("ics split: not a calendar", C.splitIcs("hello").length, 0);
    equal("resource name: a safe id is used as it is", C.resourceNameFor("imp-1@example.com"), "imp-1@example.com");
    check("resource name: an unsafe id gets a safe, stable name", /^imp-[0-9a-f]{16}$/.test(C.resourceNameFor("not a valid/name")) && C.resourceNameFor("not a valid/name") === C.resourceNameFor("not a valid/name"));
    check("resource name: different ids, different names", C.resourceNameFor("a/b") !== C.resourceNameFor("a/c"));

    // Spanning bars
    const sunday = local(2026, 11, 1);
    const span = (id, startDay, endDayExclusive, allDay = true) => ({ id, start: local(2026, 11, startDay), end: local(2026, 11, endDayExclusive), allDay });
    equal("spans: all-day", C.spansDays(span("a", 3, 4)), true);
    equal("spans: a timed event crossing midnight", C.spansDays({ start: local(2026, 11, 3, 22), end: local(2026, 11, 4, 2), allDay: false }), true);
    equal("spans: a timed event within a day", C.spansDays({ start: local(2026, 11, 3, 9), end: local(2026, 11, 3, 17), allDay: false }), false);
    equal("spans: ending exactly at midnight stays on its day", C.spansDays({ start: local(2026, 11, 3, 22), end: local(2026, 11, 4, 0), allDay: false }), false);
    const bars = C.layoutSpans([span("trip", 5, 10), span("conf", 2, 4), span("talk", 3, 4), span("before", 28 - 30, 3)], sunday, 7);
    const describe = id => { const b = bars.find(x => x.id === id); return `${b.startCol}-${b.endCol} lane ${b.lane}${b.continuesBefore ? " <" : ""}${b.continuesAfter ? " >" : ""}`; };
    equal("spans: a trip into next week continues with an arrow", describe("trip"), "4-6 lane 0 >");
    equal("spans: started last week continues from the left", describe("before"), "0-1 lane 0 <");
    equal("spans: overlapping bars take separate lanes, and a lane is reused once free", `${describe("before")} | ${describe("conf")} | ${describe("talk")}`, "0-1 lane 0 < | 1-2 lane 1 | 2-2 lane 0");
    const nextWeek = C.layoutSpans([span("trip", 5, 10)], local(2026, 11, 8), 7);
    equal("spans: the next week picks the trip up from the left", `${nextWeek[0].startCol}-${nextWeek[0].endCol}${nextWeek[0].continuesBefore ? " <" : ""}${nextWeek[0].continuesAfter ? " >" : ""}`, "0-1 <");
    equal("spans: outside the row", C.layoutSpans([span("x", 20, 22)], sunday, 7).length, 0);
    equal("spans: across the end of daylight saving (1 Nov)", C.layoutSpans([span("dst", 1, 3)], local(2026, 10, 25), 14).map(b => `${b.startCol}-${b.endCol}`).join(), "7-8");

    // Countdowns as all-day days
    const days = list => list.map(d => `${new Date(d.start).toDateString().slice(4)} ${d.name}`).join(", ");
    const countdowns = [{ date: "12-25", name: "Christmas" }, { date: "2026-11-26", name: "Thanksgiving" }, { date: "02-29", name: "Leap day" },
        { date: "13-40", name: "Impossible" }, { date: "2026-02-30", name: "Also impossible" }, { date: "11-10", name: "  " }];
    equal("countdowns: yearly and one-off in range", days(C.countdownDays(countdowns, local(2026, 11, 1), local(2027, 1, 1))), "Nov 26 2026 Thanksgiving, Dec 25 2026 Christmas");
    equal("countdowns: yearly repeats every year", days(C.countdownDays(countdowns, local(2027, 12, 1), local(2029, 1, 1)).filter(d => d.name === "Christmas")), "Dec 25 2027 Christmas, Dec 25 2028 Christmas");
    // Next Up (2.2.0): by day, a day's all-day events first, ended ones left out.
    const occ = (name, start, end, allDay = false) => ({ name, start, end, allDay });
    const coming = [
        occ("Thanksgiving", local(2026, 11, 26), local(2026, 11, 27), true),
        occ("Veterans Day", local(2026, 11, 11), local(2026, 11, 12), true),
        occ("Family visit", local(2026, 11, 20, 18), local(2026, 11, 20, 20)),
        occ("Dinner", local(2026, 11, 12, 19), local(2026, 11, 12, 21)),
        occ("Lunch", local(2026, 11, 12, 12), local(2026, 11, 12, 13)),
        occ("Trip", local(2026, 11, 12), local(2026, 11, 15), true),
        occ("Standup", local(2026, 11, 12, 9), local(2026, 11, 12, 9, 30)),
        occ("Late call", local(2026, 11, 11, 23), local(2026, 11, 12, 16))
    ];
    const names = list => list.map(item => item.name).join(", ");
    const noon = local(2026, 11, 12, 12, 30);
    equal("next up: by day, all-day first, ended left out", names(C.nextUp(coming, noon, 10)), "Late call, Trip, Lunch, Dinner, Family visit, Thanksgiving");
    equal("next up: a holiday weeks out doesn't push out tonight", names(C.nextUp(coming, noon, 3)), "Late call, Trip, Lunch");

    // The agenda's "how far" line (2.21.0): calendar days, whatever the hour.
    const morning = local(2026, 12, 21, 8);
    equal("relative day: today, tomorrow, yesterday, ahead and past", [local(2026, 12, 21, 23, 59), local(2026, 12, 22, 0, 1), local(2026, 12, 20), local(2026, 12, 25), local(2026, 12, 18)].map(d => C.relativeDay(d, morning)).join(", "), "Today, Tomorrow, Yesterday, In 4 days, 3 days ago");
    equal("relative day: counts calendar days across a clock change", C.relativeDay(local(2026, 11, 2), local(2026, 10, 31, 23)), "In 2 days");
    equal("relative day: nothing for a day it can't read", C.relativeDay(NaN, morning), "");
    equal("next up: five by default", C.nextUp(coming, local(2026, 11, 1)).length, 5);
    equal("next up: the list given isn't reordered", coming[0].name, "Thanksgiving");
    equal("countdowns: a one-off appears once",C.countdownDays(countdowns, local(2027, 11, 1), local(2028, 1, 1)).some(d => d.name === "Thanksgiving"), false);
    equal("countdowns: 02-29 on leap years only", days(C.countdownDays(countdowns, local(2026, 1, 1), local(2029, 1, 1)).filter(d => d.name === "Leap day")), "Feb 29 2028 Leap day");
    const christmas = C.countdownDays(countdowns, local(2026, 12, 25), local(2026, 12, 26))[0];
    equal("countdowns: a whole local day", `${christmas.start === local(2026, 12, 25)} ${christmas.end === local(2026, 12, 26)} ${christmas.date}`, "true true 12-25");
    equal("countdowns: nothing given", C.countdownDays(undefined, local(2026, 1, 1), local(2027, 1, 1)).length, 0);

    // Week layout
    const lanes = C.layoutDay([{ id: "a", start: 9, end: 11 }, { id: "b", start: 10, end: 12 }, { id: "c", start: 11, end: 12 }, { id: "d", start: 13, end: 14 }]);
    equal("layout: overlapping events side by side", lanes.map(p => `${p.id}${p.lane}/${p.lanes}`).join(" "), "a0/2 b1/2 c0/2 d0/1");

    // Dragging in Day and Week (1.8.0): 15-minute steps, kept within the day.
    equal("drag: snaps to the nearest 15 minutes", [C.snapStart(607, 0, 60), C.snapStart(608, 0, 60), C.snapStart(622, 0, 60)].join(), "600,615,615");
    equal("drag: where it was grabbed is kept", C.snapStart(630, 25, 60), 600);
    equal("drag: not before midnight", C.snapStart(5, 40, 60), 0);
    equal("drag: the end stays within the day", C.snapStart(1430, 0, 90), 1350);
    equal("drag: a 50-minute event can start at 11 PM", C.snapStart(1439, 0, 50), 1380);
    equal("drag: other steps", C.snapStart(611, 0, 30, 5), 610);

    // 1.9.0: resizing
    equal("resize: the end snaps to 15 minutes", C.resizeEdge(667, 540, "end"), 660);
    equal("resize: at least one step long", C.resizeEdge(500, 540, "end"), 555);
    equal("resize: the end stays within the day", C.resizeEdge(1500, 540, "end"), 1440);
    equal("resize: the start snaps", C.resizeEdge(488, 600, "start"), 495);
    equal("resize: the start keeps one step", C.resizeEdge(700, 600, "start"), 585);
    equal("resize: not before midnight", C.resizeEdge(-40, 600, "start"), 0);

    // 1.9.0: moving between days in Month
    equal("days: forward", C.daysBetween(new Date(2026, 10, 4, 15).getTime(), new Date(2026, 10, 12, 1).getTime()), 8);
    equal("days: backward", C.daysBetween(new Date(2026, 10, 4).getTime(), new Date(2026, 9, 30).getTime()), -5);
    equal("days: across daylight saving", C.daysBetween(new Date(2026, 2, 7).getTime(), new Date(2026, 2, 9).getTime()), 2);
    const moved = new Date(C.shiftDays(new Date(2026, 2, 6, 15, 30).getTime(), 3));
    equal("days: the clock time is kept across daylight saving", `${moved.getDate()} ${moved.getHours()}:${moved.getMinutes()}`, "9 15:30");

    // 1.9.0: the wheel time picker
    equal("time: parts", JSON.stringify(C.timeParts("14:05")), JSON.stringify({ hour: 2, minute: 5, meridiem: "PM" }));
    equal("time: midnight is 12 AM", C.timeParts("00:30").hour + C.timeParts("00:30").meridiem, "12AM");
    equal("time: noon is 12 PM", C.timeParts("12:00").hour + C.timeParts("12:00").meridiem, "12PM");
    equal("time: hour up crosses into PM", C.stepTime("11:30", "hour", 1), "12:30");
    equal("time: hour wraps at midnight", C.stepTime("23:15", "hour", 1), "00:15");
    equal("time: hour down", C.stepTime("00:15", "hour", -1), "23:15");
    equal("time: minutes step by 5", C.stepTime("09:30", "minute", 1), "09:35");
    equal("time: minutes snap up first", C.stepTime("09:07", "minute", 1), "09:10");
    equal("time: minutes snap down first", C.stepTime("09:07", "minute", -1), "09:05");
    equal("time: minutes carry into the hour", C.stepTime("09:55", "minute", 1), "10:00");
    equal("time: minutes borrow from the hour", C.stepTime("10:00", "minute", -1), "09:55");
    equal("time: AM to PM", C.stepTime("09:30", "meridiem", 1), "21:30");
    equal("time: PM to AM either way", C.stepTime("21:30", "meridiem", -1), "09:30");
    equal("time: nothing to read starts at 9 AM", C.stepTime("", "minute", 0), "09:00");
    equal("time: typed hour keeps PM", C.setTimePart("14:20", "hour", 3), "15:20");
    equal("time: typed 12 in the morning is midnight", C.setTimePart("09:20", "hour", 12), "00:20");
    equal("time: typed minute", C.setTimePart("14:20", "minute", 45), "14:45");
    equal("time: typed PM", C.setTimePart("09:20", "meridiem", "PM"), "21:20");
    equal("time: out of range is ignored", C.setTimePart("09:20", "minute", 75), "09:20");

    // 1.9.0: the wheel date picker
    equal("date: parts", JSON.stringify(C.dateParts("2026-11-05")), JSON.stringify({ month: 11, day: 5, year: 2026 }));
    equal("date: day up", C.stepDate("2026-11-05", "day", 1), "2026-11-06");
    equal("date: day carries into the next month", C.stepDate("2026-11-30", "day", 1), "2026-12-01");
    equal("date: day carries into the next year", C.stepDate("2026-12-31", "day", 1), "2027-01-01");
    equal("date: day borrows from the month before", C.stepDate("2026-03-01", "day", -1), "2026-02-28");
    equal("date: month keeps the day where it can", C.stepDate("2026-01-31", "month", 1), "2026-02-28");
    equal("date: month across the year", C.stepDate("2026-12-15", "month", 1), "2027-01-15");
    equal("date: month back across the year", C.stepDate("2026-01-15", "month", -1), "2025-12-15");
    equal("date: year from a leap day", C.stepDate("2028-02-29", "year", 1), "2029-02-28");
    equal("date: not past 2100", C.stepDate("2100-06-01", "year", 1), "2100-06-01");
    equal("date: typed month keeps the day where it can", C.setDatePart("2026-03-31", "month", 4), "2026-04-30");
    equal("date: typed day", C.setDatePart("2026-11-05", "day", 23), "2026-11-23");
    equal("date: a day the month lacks is ignored", C.setDatePart("2026-02-10", "day", 30), "2026-02-10");
    equal("date: typed year", C.setDatePart("2026-11-05", "year", 2027), "2027-11-05");
    equal("date: a year out of range is ignored", C.setDatePart("2026-11-05", "year", 1850), "2026-11-05");
    equal("date: nothing to read stays empty", C.stepDate("", "day", 1), "");

    // 1.9.0: "Only this one" stays in its series (an override)
    const weekly = { summary: "Standup", location: "", description: "", start: new Date(2026, 10, 2, 9, 30).getTime(), end: new Date(2026, 10, 2, 9, 45).getTime(),
        allDay: false, rrule: { freq: "WEEKLY", interval: 1, byday: [] }, exdates: [], reminder: 5 };
    const seriesText = C.newResource("standup@ascs", weekly, 0);
    const second = new Date(2026, 10, 9, 9, 30).getTime();
    const changed = { ...C.fieldsOf(C.readResource(seriesText).master), start: new Date(2026, 10, 9, 11, 0).getTime(), end: new Date(2026, 10, 9, 11, 30).getTime(), rrule: null };
    const withOverride = C.overrideOccurrence(seriesText, second, changed, 0);
    const parsedOverride = C.readResource(withOverride);
    equal("override: kept in the same resource", parsedOverride.overrides.length, 1);
    equal("override: it replaces that date", parsedOverride.overrides[0].recurrenceId, second);
    equal("override: same UID as the series", parsedOverride.overrides[0].uid, parsedOverride.master.uid);
    const week = C.occurrences(parsedOverride, new Date(2026, 10, 8).getTime(), new Date(2026, 10, 10).getTime());
    equal("override: shown at its new time, once", week.map(o => new Date(o.start).getHours()).join(), "11");
    equal("override: still knows its date in the series", week[0].original, second);
    equal("override: the series keeps no gap (no EXDATE)", parsedOverride.master.exdates.length, 0);
    const changedAgain = C.overrideOccurrence(withOverride, second, { ...changed, summary: "Standup (long)" }, 0);
    equal("override: changing it again edits the same override", C.readResource(changedAgain).overrides.length, 1);
    const putBack = C.overrideOccurrence(withOverride, second, { ...changed, start: second, end: second + 15 * 60000 }, 0);
    equal("override: back exactly as the series has it rejoins", C.readResource(putBack).overrides.length, 0);
    equal("override: a different title doesn't count as back", C.readResource(C.overrideOccurrence(withOverride, second, { ...changed, start: second, end: second + 15 * 60000, summary: "Other" }, 0)).overrides.length, 1);
    equal("override: Back to the series", C.readResource(C.restoreOccurrence(withOverride, second)).overrides.length, 0);
    const later = ms => ms + 3600000;
    const shifted = C.readResource(C.moveOverrides(withOverride, later, null, null, 0));
    equal("override: moves with the series (its date)", shifted.overrides[0].recurrenceId, later(second));
    equal("override: moves with the series (its own time)", new Date(shifted.overrides[0].start).getHours(), 12);
    const editedOne = C.readResource(C.moveOverrides(withOverride, later, second, { ...changed, summary: "Renamed", start: later(changed.start), end: later(changed.end) }, 0));
    equal("override: the edited one takes the edit", editedOne.overrides[0].summary, "Renamed");
})();
