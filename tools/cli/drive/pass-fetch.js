"use strict";
// maestro drive plan "pass-fetch" (2.14.7): what Maestro fetches, for real,
// from the copy (the large manual pass's C14, online; the user allowed these
// requests from a test copy, 2026-11-30). The weather turned off and on again
// deletes the cached forecast and fetches a new one; the Wikipedia almanac
// turned off and on again clears today's feeds and fetches them again.
// RetroAchievements isn't asked: a copy has no secrets file, and the user
// keeps test runs to its cached data. Offline is covered by 2.14.2's stand-in
// for WinHttp. One run.

async function drivePlan(d) {
    await d.wait(2500);
    await d.resize(2540, 1224);
    await d.section("weather", () => passWeather(d));
    await d.section("almanac", () => passAlmanac(d));
    const log = String(await d.host("logsince"));
    d.check("C14", "nothing in Maestro's log says a feed was unavailable", !/Weather unavailable|Almanac \w+ feed unavailable/.test(log), (log.match(/.*unavailable.*/g) || []).slice(0, 2).join("; "));
    return {};
}

async function passWeather(d) {
    navigate("home");
    await d.wait(800);
    const box = $("weatherEnabled");
    const weather = d.spy("handleWeather", ([text]) => ({ text: String(text ?? "").slice(0, 200000) }));
    const turn = async on => {
        box.checked = on;
        box.dispatchEvent(new Event("change"));
        await d.until(() => !box.disabled, 6000, "the weather setting").catch(() => false);
    };
    if (box.checked) await turn(false);
    const cleared = String(await d.host("read", "weather.json")) === "<missing>";
    await turn(true);
    await d.until(() => weather.some(reply => /"current"/.test(reply.text)), 30000, "a forecast").catch(() => false);
    await d.wait(200);
    // What the page made of it (Almanac.parseWeather): the reply is the service's own JSON.
    const forecast = Almanac.parseWeather(weather.find(reply => /"current"/.test(reply.text))?.text ?? "");
    const saved = String(await d.host("read", "weather.json"));
    d.check("C14", "with the forecast deleted, a new one is fetched, saved and read by the page", cleared && Number.isFinite(forecast?.current?.temperature) && Number.isFinite(weatherState.data?.current?.temperature) && saved.includes('"current"'),
        `cleared ${cleared}, temperature ${forecast?.current?.temperature}, page ${weatherState.data?.current?.temperature}, saved ${saved.length} characters`);
}

async function passAlmanac(d) {
    navigate("settings");
    await d.until(() => typeof almanacState !== "undefined" && almanacState.settings, 8000, "the almanac settings").catch(() => false);
    const box = $("almanacWikipedia");
    const feeds = d.spy("handleAlmanacFeed", ([kind, text]) => ({ kind: String(kind ?? ""), length: String(text ?? "").length }));
    const today = new Date();
    const date = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
    const todays = async () => String(await d.host("list", "almanac")).split("/").filter(name => name.startsWith(date));
    const turn = async on => {
        box.checked = on;
        box.dispatchEvent(new Event("change"));
        await d.wait(1200);
    };
    if (box.checked) await turn(false);
    const cleared = (await todays()).length === 0;
    await turn(true);
    await d.until(() => ["featured", "holidays"].every(kind => feeds.some(feed => feed.kind === kind && feed.length > 100)), 30000, "today's feeds").catch(() => false);
    const files = await todays();
    d.check("C14", "with today's feeds cleared, the featured article and observances are fetched, saved and sent to the page",
        cleared && ["featured", "holidays"].every(kind => feeds.some(feed => feed.kind === kind && feed.length > 100) && files.some(name => name.includes(kind))),
        `cleared ${cleared}, sent ${feeds.map(feed => `${feed.kind} ${feed.length}`).join(", ") || "nothing"}, files ${files.join(", ") || "none"}`);
}
