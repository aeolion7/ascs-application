# Aeolionware Maestro

**Brand:** AEOLIONWARE MAESTRO (code name ASCS: the repo, folders and file names keep it)  
**Platform:** Windows 10/11 (Windows 11 target verification)  
**Releases:** the current version, and each release with its checks, are in [CHANGELOG.md](CHANGELOG.md).

Maestro is a keyboard-driven Windows utility suite. It uses AutoHotkey v2 for hotkeys and Windows automation, WebView2 for its interface, and a web frontend in plain HTML, CSS and JavaScript.

## Contents

- [1. Project Overview](#1-project-overview)
- [2. Architecture](#2-architecture)
- [3. Visual Identity](#3-visual-identity)
- [4. Application Structure](#4-application-structure)
- [5. Interfaces](#5-interfaces)
- [6. Keyboard Shortcuts](#6-keyboard-shortcuts)
- [7. Frontend and Backend Communication](#7-frontend-and-backend-communication)
- [8. Security](#8-security)
- [9. Dependencies](#9-dependencies)
- [10. Installation and Startup](#10-installation-and-startup)
- [11. Testing](#11-testing)
- [12. Development Status](#12-development-status)
- [13. Known Limitations](#13-known-limitations)
- [14. Development Roadmap](#14-development-roadmap)
- [Changelog](CHANGELOG.md)

## 1. Project Overview

Maestro brings application launching, window and desktop control, notes, games, sounds, a calendar, system monitoring and a music workshop behind one dedicated key, **Super** (F24, mapped by Keychron Launcher).

Its pages, in the sidebar: **Podium**, **Quick Notes**, **Calendar**, **Workspaces**, **Games**, **System**, **Sounds**, **Commands** and **Conservatory**, with **Preferences** and **Power** at the foot. **Super + Space** opens the **Command Palette** over any of them.

## 2. Architecture

| Layer | Technology | Responsibility |
| --- | --- | --- |
| Keyboard input | Keychron Launcher | Maps the physical Super key to F24 |
| Automation | AutoHotkey v2 (64-bit) | Hotkeys, Windows commands, files and system queries (`ASCS.ahk` and `lib\features\*.ahk`) |
| Core logic | AutoHotkey v2 | Pure, tested validators and algorithms (`lib\ASCS.Core.ahk`) |
| Web interface | Microsoft Edge WebView2 | Hosts the frontend |
| Frontend | HTML, CSS, JavaScript | The pages; pure logic modules are tested headlessly |
| File search | Voidtools Everything | Opened with a query; not embedded |
| Calendar store | Radicale (CalDAV), local only | Calendars, on 127.0.0.1 |
| Printer status | Python, standard library only | Reads a Bambu Lab printer's reports on the home network while the Podium's Printer module shows (`lib\printer_status.py`) |
| Persistent data | `data\` | Notes, settings, arrangements, songs, exercises, rhythms, logs and the WebView2 profile |

AutoHotkey does everything that touches Windows. The frontend presents and asks: it can request only the operations in the allowlist in [section 7](#7-frontend-and-backend-communication), and AutoHotkey validates every request.

**Startup.** `ASCS.ahk` creates the WebView window, maps `frontend\` to `https://ascs.localhost`, registers the message and navigation handlers, and starts hidden. When the page reports `Ready`, AutoHotkey sends its data. The first show after a start puts up a start screen while the page finishes drawing.

**Responsiveness.** Nothing slow runs on a hotkey or message: metrics are pushed on timers, drive and hardware probes run in separate processes, polling happens only while its view is visible, and pages show the shape of what's loading so nothing moves when data arrives.

## 3. Visual Identity

**Aeolionware Obsidian**: a dark desktop theme with layered, rounded modules and three accents.

| Accent | Meaning | Used for |
| --- | --- | --- |
| Indigo, anchored on `#2B0071` | Interaction | Active navigation, primary buttons, selection; lighter tints (`#7B5CF0`, text `#B6A5FB`) wherever it must be legible |
| Burgundy `#B4476F` | Resources and saved items | Usage bars, saved items, favorites, destructive actions |
| Gold `#D9B95F` | Distinction and attention | Anything at 90% or more, pinned and recent items, custom commands |
| Metallic gold | The Maestro signature | Only the brand mark, the Super keycap on the keyboard map, and the palette title |

- **Type:** Bahnschrift SemiCondensed (titles, numbers, controls; shipped with Windows) and Lato (reading; bundled), in seven sizes (`--t-*`, 18 to 58 px), scaled by Preferences › Text size. For music, Libre Bodoni and Bravura Text (bundled). The smoke test fails on any other size.
- **Tokens:** colors, depth (page, module, overlay) and motion live in `frontend\styles\25-2.0.0-tokens.css`. Motion uses one curve at 120, 200 and 320 ms, moves only position and opacity, and stops under Windows' reduced motion.
- **Parts:** one set of controls on every page: primary, secondary and quiet buttons; segmented controls with a sliding marker (they also step with a sideways wheel); one icon set of 51 drawings (`icons.js`). A repeated action in a row or list (delete, rename, edit, duplicate) is its icon alone, named in its tooltip; playing and stopping keep their word beside the icon; everything else is words.

## 4. Application Structure

```text
C:\Maestro\
├── ASCS.ahk                  Main script: globals, the WebView, navigation and the message allowlist
├── ASCS.DriveProbe.ahk       Drive metrics, in its own process
├── ASCS.HardwareProbe.ahk    Hardware inventory, in its own process
├── ASCS.Launcher.ahk         Resident Ctrl+Alt+Shift+A helper: starts or reloads Maestro
├── frontend\
│   ├── index.html, app.js    The shell: navigation, messaging, shared components
│   ├── dom.js                Loaded first: page errors, and the helpers that build elements
│   ├── styles\               Stylesheets in cascade order, 01-foundation.css … 62-2.15.0-printer.css
│   ├── assets\               Icon, fonts (with licenses), start-screen pictures
│   ├── *.js                  Pure logic (palette, notes, charts, almanac, games, sounds, calendar,
│   │                         workspaces, logs, keymap, metronome, music, harmony, prompts, notation,
│   │                         counterpoint, rhythm, melody, routines, printer) and views (*view.js, homemodules, gamenotes …)
├── lib\
│   ├── ASCS.Core.ahk         Pure helpers shared with the tests
│   ├── features\             One file per feature, included by ASCS.ahk (SuperKey, Launcher, Desktops,
│   │                         Notes, Games, Sounds, Calendar, Power, Mixer, Routines, Workspaces, …)
│   ├── printer_status.py     The Printer module's helper: the printer's status, read only
│   └── VirtualDesktopAccessor.dll   Optional: desktop switching and cross-desktop focus
├── tests\                    The runner, the suites, the smoke test and preview scenes
├── tools\                    Installers and the maestro command (tools\cli)
├── webview\                  WebViewToo and WebView2 wrappers (vendored)
└── data\                     Created at runtime; ignored by git
```

What `data\` holds:

| Path | Contents |
| --- | --- |
| `notes.json` (+ `.bak`), `notes-history\` | Quick Notes; the previous save, and one copy a day for 14 days |
| `settings.ini`, `commands.ini`, `routines.txt`, `printer-care.txt` | Preferences, shortcut letters, quick actions; custom commands; routines; the printer's maintenance log |
| `workspace.ini`, `workspaces\`, `rules.ini` | Arrangements and launch rules |
| `chords.ini`, `charts\`, `counterpoint\`, `rhythms\`, `exports\` | The Conservatory's saved chords, songs, exercises, rhythms and MusicXML exports |
| `startup-sounds.ini`, `sound-origins.ini`, `sound-lengths.txt` | Sign-in and shutdown sounds, where leveled copies came from, cached lengths |
| `radicale\` | The calendar server and its store; in `phone\`, the iPhone's pairing (its certificates, key and password hash) and when it last collected each calendar, which backups leave out |
| `consoles.ini`, `consoles\` | The console hub: the chosen payload, its folder, the dates each console was last updated; copies of console SD cards' config files (five of each) |
| `secrets.ini` | Optional: the RetroAchievements key, the calendar password, and the printer's address, serial, LAN access code and certificate fingerprint. Never sent to the page or logged |
| `play-log.txt`, `play-log-open.txt` | Maestro's play log: each game session of a minute or more (start, end, program, game), and the sessions running now, so a restart doesn't split one |
| `activity.log`, `ASCS_Log.txt` | The activity feed; the diagnostic log (rotated at 1 MiB), which also names a request that held Maestro a second or more |
| `almanac\`, `ra-images\`, `retroachievements-*.txt`, `games-library.json`, `games-files.txt`, `games-covers.txt`, `weather.json`, `printer-status.json` | Caches: the game list the last build made, what it read and where each cover is, which a start shows before it builds again; Wikipedia feeds, RetroAchievements images (capped at the limit set in Preferences › Storage), RetroAchievements' replies and each game's time on every device, the forecast, the printer's last status (with `printer-status.lease`, which keeps its helper running) |
| `WebView2\` | The WebView profile, including page-side settings in local storage |

## 5. Interfaces

### Podium

Super shows Maestro on the last view open (the Podium after a start) and hides it when it's in front. The Podium is a three-by-three grid of modules sized to fit the window without scrolling: **Now Playing**, **Today** (the almanac: moon, sun, countdowns, seasons and a rotating line from history, quotes and, if turned on, Wikipedia), **Next Up** (calendar, with **+** for a new event), **System**, **Quick Actions and Arrangements**, **Continue Playing** and **Quick Note**. **Arrange** moves, sizes (one to three squares wide, and up to three tall for a module with more to show) and hides modules, each going in the first space where it fits, and adds others: Weather, Top Apps, Network, Audio, Controllers, Pinned Notes, Recent Unlocks, Metronome, Timer, Routines and Printer. **Printer** shows a Bambu Lab printer's model and state beside its name (with the step it's on, or an error code), the job and its progress, the time left, when it's done, the layer and the temperatures (between prints, the nozzle size, light and Wi-Fi), and a row per AMS spool, named by its color (from Bambu Studio's own table, when it's installed), with what's left as a bar, a percentage, grams and meters, read from the printer on the home network while the module shows. Wider, the print, the spools and the printer's details (speed, plate, fans, nozzle size, light, Wi-Fi, the AMS's humidity and temperature) stand side by side; taller, each spool adds its material and slot. A printer that stops answering keeps its last print on screen, dimmed, saying since when. It's set up under `[Printer]` in `data\secrets.ini`. The wrench beside its state opens a maintenance log you keep: tasks, every how many days each comes due, and the days you did them; the wrench is marked while one is due. Saved **layouts**, chosen from the chip beside the title or the palette, keep different arrangements of modules; one can be used while a game runs, switching back as it closes.

**Power**, at the sidebar's foot, opens a tray in four named groups: **Session** (Lock, Turn off display), **Sound** (the audio output, its volume and Mute, media keys, and **Apps**: each app's volume and Mute beside the tray), **Recycle Bin** and **Power** (Sleep, Restart, Shut down, Sign out). Emptying the Recycle Bin and the four power actions need a 1.5 s press-and-hold (or holding the button's letter); the power actions then count down with Cancel. Restart, Shut down and Sign out wait while any window shows unsaved work.

**Maestro sounds** play when Maestro shows and hides (or starts and exits), chosen in Sounds.

### Command Palette

Super + Space, or **/** inside Maestro. One search over views, apps and actions, custom commands, routines, arrangements, notes and open windows on this desktop; math answered as you type; `?` searches the web; `+` adds a calendar event in plain words (`+Dentist tue 3pm #work`); and the last rows search files (Everything) or the web. Modes paste a note, restore or save an arrangement, or switch windows. Ranking learns from use.

### Quick Notes

Notes with titles, groups, `#tags`, pinning and a 30-day trash with Undo. Each note is **Text** (a Markdown viewer and a spell-checked editor) or **Code** (monospace, pasted exactly). Placeholders such as `{date}`, `{ask:name}`, `{clipboard}` and `{cursor}` are filled when a note is pasted from the palette. Ctrl + F finds text across notes. **Quick capture** (Super + Shift + C) saves the selection as a note without showing Maestro. Notes are saved atomically to `data\notes.json` with a backup and daily history; links open only on Ctrl + click.

### Calendar

Day, Week, Month and Agenda views of local calendars, stored in a Radicale CalDAV server on 127.0.0.1; the agenda names each month as it begins and says how far off each day is. Events repeat, have reminders (tray pop-ups with a sound, even while Maestro is hidden), and can be dragged and resized; every change has Undo. The page, and Home's Next Up, load the calendars again by themselves within seconds of a change made on a paired iPhone, and the page says beside **Calendars** whether the iPhone has the changes made here. An event made in another time zone keeps its zone when it's edited, and one made on the iPhone keeps its repeat and its alerts: a repeat the editor's controls can't show is **Custom** there, kept as it is unless another is chosen. A series moved to another day for every event takes its repeat with it, or is refused if its repeat can't move that way. Dates added to a series show with it, and an event called off shows struck through, with no reminder. Countdowns and US holidays show beside events. Calendars import and export `.ics` files through Windows' own dialogs.

### Workspaces

Arrangements of windows: Super + S and Super + R save and restore the Default, and named ones are saved and restored from the palette or the Workspaces page. The page draws each arrangement on its monitors and desktops, where windows can be moved, resized, pinned or switched off before restoring. With `VirtualDesktopAccessor.dll`, arrangements span virtual desktops. **Launch rules** send an app's first window to a remembered place when it starts.

### Games

Play time, recent games and achievements across Steam, RetroArch, Dolphin, PCSX2 and Phantasy Star Online, read from each program's own records. **Playing** shows what's running with a session timer and the game's notes (a Quick Note per game, shown formatted until a click, Enter or Tab writes in them), and otherwise the last game played, laid out the same way: its emulator and system, when it was last played, its time in all and, for RetroArch, its sessions, its achievements, where RetroAchievements last saw you and the badges of your last session's unlocks, and buttons to play it, open its achievements and show its file (Steam: its folder); the Podium's Now Playing shows the same without sessions or where you left off, with a button to the game's notes, and, two squares tall, the next achievement and the notes themselves. On Games, a column beside the game holds Continue Playing, the games played before the one shown, with Play Time under it; the Podium's Last Played, two squares tall, lists the four before it, each started with a click. A game RetroAchievements tracks shows one time, on every device, with a bar split between this PC and other devices, in Now Playing, in the Library and its details, and in Play Time, whose totals then count every device, each program's bar split the same way (Steam's, which doesn't say where, striped) and, as chosen in Setup, full width or on one scale, with the games played on RetroAchievements but not here in a row of their own, Other devices only; **Sync now** in Setup asks RetroAchievements for each game with no time kept or played since, one every 2 seconds, carries on whatever page shows and stops when asked or at the first error; Play Time also shows the last 14 days, a bar for each day's play, from Maestro's own log of each session; **Achievements** shows RetroAchievements progress, site badges and each game's achievements, with hardcore and softcore unlocks shown together and a filter for those still to earn in hardcore, and, by a switch in its heading, Steam's achievements as Steam last saved them on this PC: what's unlocked across your Steam games, recent unlocks, and each game's list, with hidden ones folded until shown and the count toward one Steam counts (a Steam game shows its own in Now Playing, Next Up and the Library, every one unlocked as Perfect); **Library** lists every game played, with covers from local folders and, for the games RetroAchievements tracks and Steam's, how many of their achievements you have; **Controllers** lists controllers with a live input tester, rumble and renaming; **Consoles** pushes a Switch payload with TegraRcmGUI's sender (listing its favorites and a folder you choose, with hekate's version and each file's SHA-256), says when a Switch in RCM mode is plugged in and can push the chosen payload then, recognizes Switch, 3DS and Wii U SD cards as they're inserted (their free space, the versions their files record, a copy of their config files) and copies the Switch's album to Pictures\Switch, and keeps each console's last update date, release pages and notes; **Setup** holds program paths, the PSO session, RetroAchievements with Sync now, and Play Time's bars. **Super + G** opens a small window over the game with the running game's notes; it stays on top and doesn't take the focus until clicked.

### System

**Live** graphs processor and memory (5 minutes to 24 hours) and shows the monitored drives. **Hardware** shows what Windows reports about each component, read once a session in a separate process. **Startup** graphs the last 20 sign-ins' timings. **Activity and Logs** shows the activity feed and a viewer for Maestro's logs.

### Sounds

Every Windows sound from 3.x to 11, from a local library, plus a custom folder, with your favorites under the versions. Sounds can be previewed, measured (RMS, peak and loudness in LUFS), leveled into copies, and used for Windows events, Maestro's own sounds, or the sign-in roll and shutdown sound. **In Use** matches every sound in use to one notification level; **Startup** sets the sign-in sounds' chances and their level. Originals are never changed.

### Commands

**Key Map** draws the customized keyboard with every Super binding, where letters are reassigned; **Custom Commands** adds apps, folders and links to the palette and to free letters; **Routines** are named lists of steps run in order from here, the palette or the Podium (restore an arrangement, go to a desktop, open an app, run a custom command, play a game, set the volume or an app's, press a media key, show a page, wait), using only what Maestro already knows; a routine can also start as a game does (any game, Steam, an emulator, PSO or one Steam game), and then can't play a game itself; **Palette** sets the web search address; **Quick Actions** chooses the Podium's buttons.

### Conservatory

A music workshop for guitar, bass, mandolin, ukulele and keyboard, with a neck or keyboard across the top, nine tabs and a metronome along the bottom. **Neck** (or **Keys**), beside the instrument's chip, shows or hides it on every tab at once, so moving between tabs or quiz kinds never moves the page; hidden, the modules take the room. It stays where a tab works on it (Scales, Chords, the Finder and the Notes quiz), and the Rhythm tab never has it.

- **Scales:** 49 scales on the neck, spelled by key, with their chords, positions, a drone and drills.
- **Chords:** build a chord on the neck, name it, see it on a staff, and keep a library of chords.
- **Progressions:** a song as a chord chart in sections, looped with the metronome, with bass and drums; chord suggestions, voicings, the circle of fifths, cadences, forms and writing prompts; a **Staff** view where each chord's voicing is written and edited note by note, and a **Tab** view with its frets under the staff on a stringed instrument; the whole song in negative harmony; songs saved, printed and linked from Quick Notes. The title's menu opens over the page and lists the saved songs newest first, with their dates; past five, a filter narrows them by title or key.
- **Counterpoint:** species and four-part exercises (four parts in any of the 30 major and minor keys, in 4/4, 3/4 or 2/4, their chords a half note each, mixed, or mostly a quarter note each, as a short progression, a phrase (four bars, eight in 2/4) ending in the cadence asked for, or a parallel or contrasting period, its cadences labeled under the staff, in one key or modulating to another, through a pivot chord to a closely related key, through a borrowed pivot to one farther off, at a period's second phrase, by a common tone to a chromatic mediant, or through an enharmonic pivot (a German sixth heard as V7, V7 as a German sixth, a diminished seventh respelled), with chords in the key or, chosen or drawn at random, secondary dominants, leading-tone chords, mixture, a Picardy third, the Neapolitan sixth, augmented sixths, chromatic mediants, the common-tone diminished seventh or altered dominants) and melodies in 4/4, 3/4 or 2/4, written on a staff and checked as they're written, with model answers, playback, clefs chosen per staff, printing and MusicXML export; saved exercises are listed in the title's menu as songs are. Each problem names the rule it breaks, which opens that rule in Rules; each rule can be switched off there except the fundamentals (parallel and hidden fifths and octaves, dissonance treatment, crossing voices, the leading tone and sevenths), and an exercise is checked in a style: species as Fux has it or in the Renaissance style, four parts in common practice or as Bach's chorales have it. Four-part voices can move in quarters and eighths and hold notes over, and their non-chord tones are named by their notes as Kostka and Payne's *Tonal Harmony* names them (hovered, a label says what makes that tone one); Embellish adds some to a finished answer, and a new exercise's given bass or soprano can come with them. A new exercise can ask for some as goals, up to three kinds chosen or one or two drawn at random (so many passing or accented passing tones, neighbors, appoggiaturas, escape tones, neighbor groups, anticipations, suspensions, or ones figured 4–3, 7–6, 9–8 or 2–3 in the bass, retardations, pedal points above the bass or in it, or passing tones, suspensions or appoggiaturas in two voices at once, in the voices written), shown over the checker as they're written and checked once every note is; its model answer meets them. Phrases and periods are drawn from Kostka and Payne's chart of diatonic progressions, with cadential, passing and pedal six-fours and the descending-fifths sequence among their chords; harmonizing a soprano, the chords written are checked for the cadence asked for and against the meter. Chords are spelled as their numerals say (vii°7/V is F♯ A C E♭ in C), chords that sound alike are told apart by how they're written, and a note spelled otherwise than its chord has it is pointed out. A note entered takes its chord's spelling, or the key's where it is after a modulation; harmonizing a soprano, the given line's.
- **Rhythm:** a step sequencer on a synthesized kit, rhythms written on percussion staves, and a polyrhythm trainer that scores taps.
- **Theory:** a twelve-tone row's matrix, its forms played or sent to Counterpoint; a pitch-class set's Forte name, prime form, interval vector and transformations; and negative harmony in a key.
- **Finder:** names the chord from notes picked on the neck, and the scales that hold them.
- **Quiz:** notes on the neck, and intervals, chords, progressions, melodies and rhythms by ear and by reading; progressions can be written on the staff and graded note by note.
- **Tuning:** reference tones for each string, at a chosen concert pitch, and your own tunings.

Each instrument is written as it usually is: a keyboard on a grand staff, guitar and bass an octave above where they sound under a clef with an 8, mandolin and ukulele on a treble clef. Sounds are synthesized in the page (no sample files): plucked strings heard in a small room, and an organ for Counterpoint's staff, each voice in its own stop and place from left to right. The **metronome** keeps playing on every page and while Maestro is hidden; Ctrl + Shift + M starts or stops it anywhere.

### Preferences

Only what belongs to the whole app: text size and the logo's swing, window snapping, the power delay, the daily backup of `data\` to a folder you choose, each backup open to your account alone, **Storage**: the size of each cache, the image cache limit (100 MB to 1 GB, which RetroAchievements' images and Steam's achievement icons each keep to) and clearing a cache, and **iPhone Sync**: one iPhone syncs its calendars with Maestro over the home network. Pairing makes a certificate and a password of their own, the password shown once in a window that can't be copied from or captured; the module then shows whether the server is running, when the iPhone last synced and how many changes wait for it, the address and account to enter on the iPhone, the certificate's days left and fingerprint, connections refused, and, in its heading, how many changes from the iPhone were refused: a button that lists them by event, until you dismiss them. Sync turns on once Windows Firewall lets in the iPhone alone, through one rule Maestro adds when you allow it; setting it up, the iPhone's side included, is in [iPhone calendar sync](#iphone-calendar-sync). Settings that belong to one page live on that page.

### Other parts

- **Title bar:** where you are, the attention list when something needs you (gold, or burgundy when something has failed), the search box that opens the palette, help, and the clock.
- **Toasts:** what a hotkey just did, at the top of the active monitor; they never take focus.
- **Tray menu:** show Maestro, the palette, Quick Notes, arrangements, the data folder and log, Reload and Exit.
- **Vivaldi, Terminal and Explorer:** Super + B, T and E bring an open window forward, switching to its desktop if it's on another, and open one only when none exists; an app still opening isn't opened again, and comes forward when it's up, switching to its desktop if it opens on another.
- **Explorer items:** Super + Shift + D and F create a folder or an empty file in the active Explorer folder.

## 6. Keyboard Shortcuts

"Super" is the dedicated key (F24). Letters marked *configurable* change under Commands › Key Map.

| Shortcut | Action |
| --- | --- |
| Super | Show Maestro on the last-used view, or hide it |
| Super + Space | Command palette |
| Super + Q *(configurable)* | Quick Notes |
| Super + Shift + C | Quick capture: the selection (or clipboard) into a new note |
| Super + Shift + P | Palette: paste a note |
| Super + S / R | Save / restore the Default arrangement |
| Super + Shift + S / R | Save an arrangement as… / choose one |
| Super + F / I *(configurable)* | Everything / System |
| Super + B | Vivaldi: focus it here, go to its desktop, or open it |
| Super + T / E *(configurable)* | Terminal / Explorer, reused across desktops |
| Super + Shift + T / E | New Terminal / Explorer window |
| Super + C / H *(configurable)* | Ask Claude / Task Manager |
| Super + M4 | PSO session (headphones, Discord, the launcher) |
| Super + M5 / M6 / M7 | Recent RetroArch / Dolphin / PCSX2 games |
| Super + *letter* | A custom command assigned that letter |
| Super + Shift + D / F | New folder / empty file in the active Explorer folder |
| Super + 1–9 | Switch to virtual desktop 1–9 |
| Super + Shift + 1–9 | Move the active window to that desktop and follow it |
| Super + Left / Right / Up / Down | Left or right half / maximize / restore or minimize, at once; Left or Right, then Up or Down within 150 ms, for a quarter (Up or Down first gets a notice saying so) |
| Super + Shift + Up / Down | Bring back the last minimized window, or the windows minimized together (again for the ones before) / minimize every other window on this desktop |
| Super held through a mouse's desktop gesture | Carry the active window to the next desktop that way, and follow it (gestures that send Ctrl + Win + arrow, as Logi Options+ does) |
| Super + Shift + Left / Right | Move the window to the adjacent monitor |
| Super + L / M / V | Lock / toggle mute / Clipboard History |
| Super + J / Y | Type a timestamp / date |
| Super + G | Game notes window: the running game's notes over the game |
| Ctrl + Shift + M | Start or stop the metronome |
| Ctrl + Alt + Shift + A | Start Maestro, or save notes and reload it |
| Inside Maestro | Ctrl + 1–9 pages, **/** search, F6 next area, Alt + Left/Right back and forward, Ctrl + N new note, Ctrl + E new event, Ctrl + F find, F1 help |

When C, D, F or P has no Super assignment, Super + that letter passes the Windows shortcut through.

A Super chord fires only while Windows also has Super down, within 30 seconds of the press; otherwise the key types as itself, so a release Maestro missed (Super let go on the lock or sign-in screen) can't turn letters into chords.

## 7. Frontend and Backend Communication

The contract is defined by `ASCS.ahk` (`HandleWebMessage`, with the messages whose whole check is one rule in its table, `WebMessageTable`) and `frontend\app.js`; change both together. The smoke test checks that every message the page sends is one `ASCS.ahk` accepts.

### Frontend to AutoHotkey

The page sends text through `window.chrome.webview.postMessage()`: the message type, a newline, then the content. AutoHotkey validates every field; the page never sends a file path or a command line.

| Message | Content | Purpose |
| --- | --- | --- |
| `Ready` | None | The page has loaded |
| `GetNotes` / `SaveNotes` | None / notes JSON (≤ 5 MB) | Load / atomically save notes (groups, trash and game links checked) |
| `WindowAction` | `minimize`, `maximize`, `close` | Window controls; close hides |
| `Launch` | An allowlisted id (`everything`, `vivaldi`, `terminal`, `explorer`, `calculator`, `claude`, `taskmanager`, `settings`, `downloads`, `projects`, `snipping`, `lock`, `mute`, `reload`) | Built-in launches and actions |
| `GetMetrics` / `SetHistoryScale` | `home`, `dashboard` or empty / `seconds`, `tens`, `minutes` | Metrics push / the history System shows |
| `GetWeather` / `SetWeather` | None / `on`, `off` | The forecast (cached 30 minutes) / turn it off, deleting the cache |
| `GetHomeStats` | `network`, `processes` | Network speed and the busiest apps |
| `GetPrinter` | None | The printer's status; the first ask starts its helper, which stops itself once the asking stops |
| `GetPrinterCare` / `SavePrinterCare` | None / the whole log as text (≤ 8 KB): up to 12 tasks, each due every 0–730 days, with up to 20 days done | The printer's maintenance log, checked again and kept in `data\printer-care.txt` |
| `CountdownTimer` | Seconds 1–86400, `0` cancels | The Timer module |
| `GetAlmanac` / `SaveAlmanac` / `OpenWikipedia` | None / settings and up to 12 countdowns (≤ 2 KB) / an article title (≤ 200) | Almanac data and settings / open an article Maestro addresses itself |
| `GetGames` / `GetGamesLive` / `GetRunning` | None | Library (no paths) / now playing and controllers / running apps |
| `LaunchGame` / `GetGameDetails` / `ShowGameFile` | A game id from Maestro's index | Play / details / show in Explorer |
| `GetCovers` | Up to 40 game ids | Cover art as checked data URIs |
| `GetGameSettings` / `SaveGameSettings` / `SetShowCovers` | None / setup fields / `0`, `1` | Games › Setup |
| `GetRetroAchievements` / `SetupRetroAchievements` / `RefreshRaPicture` | `refresh` (optional) / None / None | Summary / create and open `secrets.ini` / refetch the picture |
| `GetRaGame` / `GetRaUnlocks` / `GetRaAwards` / `GetRaImages` | A game id (1–9 digits) / `refresh` / `refresh` / up to 30 image tokens | One game's achievements / recent unlocks / site badges / cached images |
| `GetSteamAchievements` / `GetSteamGame` / `GetSteamImages` | None or `refresh` / an app id (1–10 digits) / up to 20 icon tokens (`s:<app id>/<file>.jpg`) | Steam's achievements for every library game / one game's list / its icons |
| `GetRaCompletion` / `GetRaPlaytime` / `GetRaPlaytimes` / `GetPlayLog` | None / a game id (1–7 digits) / None / None | The games played on RetroAchievements / one game's time on every device / the times kept, and Sync now's state / the play log's last 15 days |
| `SyncRaTimes` / `StopRaSync` | None | Start Sync now (or say how it's going) / stop it |
| `OpenRetroAchievementsProfile` / `OpenBluetoothRename` | None | The profile page / Devices and Printers |
| `GetControllerInput` / `RumbleController` / `RenameController` | `x0`–`x3`, `j0`–`j15` / same / `VVVV:PPPP\|name` | Controller tester, rumble, rename |
| `StartControllerTester` / `StopControllerTester` | `h<handle>` / None | Raw Input tester |
| `CalDav` / `SetReminders` | `id\|operation\|calendar\|event\|version` and a body / reminder lines | One CalDAV request Maestro builds, or, for `watch`, what its calendars' folders say has changed, with no request / the next three days' reminders |
| `ExportCalendarFile` / `ImportCalendarFile` | Calendar name and `.ics` text / None | Through Windows' Save and Open dialogs |
| `PowerArm` / `PowerRun` / `PowerCancel` / `PowerAnyway` / `PowerNow` | An action / `action\|ticket` / None / None / `lock`, `display` | Guarded power actions with a single-use ticket; Lock and Turn off display at once |
| `GetRecycleBin` / `GetAudioDevices` / `SelectAudioDevice` | None / None / a device name | The power tray |
| `GetVolume` / `SetVolume` / `SetMute` | None / a whole number 0–100 / `0`, `1` | The default output's volume and mute, in the power tray |
| `GetAppVolumes` / `SetAppVolume` / `SetAppMute` | None / `app\|level` / `app\|0`, `app\|1` | Each app's volume in the power tray; an app is a program's file name, `system` or `maestro` |
| `MediaKey` | `playpause`, `next`, `previous`, `stop` | The tray's media keys |
| Sounds: `DeleteLeveledSound(s)`, `RestoreAllSounds`, `SetCustomSounds`, `GetInUseOrigin` | Sound ids (≤ 10 a request) / None / a folder (≤ 400) / an in-use key | Leveled copies, restoring, the custom folder |
| Startup: `GetSignInHistory`, `GetStartupSounds`, `SetStartupSound`, `RemoveStartupSound`, `RestoreStartupSound`, `SaveStartupOdds` | Slots, sound ids and whole-number chances | Sign-in timings and sounds |
| `GetLog` / `OpenLogFile` | `ascs`, `activity`, `codebutton` | Log tail / open in Notepad |
| `GetSettings` / `SaveSettings` / `SetStartScreen` | None / settings fields / `on`, `off` | Preferences and Commands |
| `SaveCommands` / `RunCommand` / `BrowseCommandTarget` | Up to 30 commands / an index 1–30 / `row\|app`, `row\|folder` | Custom commands |
| `GetRoutines` / `SaveRoutines` / `RunRoutine` / `StopRoutine` | None / up to 30 routines as text / a name / None | Routines |
| `SaveBackups` / `ChooseBackupsFolder` / `BackupNow` / `OpenBackupsFolder` | `0\|HHmm`, `1\|HHmm` / None | The daily backup; the folder comes from Windows' picker |
| `GetPhoneSync` / `PairPhone` / `SetPhoneSync` | None / the iPhone's address and this PC's, both on a home network / `0`, `1` | How iPhone sync stands / pair, or pair again / turn sync off or on (on only once the firewall rule is right) |
| `AllowPhoneFirewall` / `RemovePhoneFirewall` / `ForgetPhone` / `ShowPhoneCertificate` | None | Add or put right the firewall rule, through Windows' prompt / remove a forgotten iPhone's rule / delete the pairing / show the certificate file in Explorer |
| `DismissPhoneRefused` | The newest one's time and how many were shown | Dismiss the iPhone's refused changes; none, if another was refused since |
| `GetStorage` / `SetCacheLimit` / `ClearCache` | None / `100`, `250`, `500`, `1000` / `images`, `almanac`, `forecast` | The caches' sizes / the image cache's limit in MB / clears a cache, deleting only files named as Maestro's own |
| `GameNotesWindowState` / `ToggleGameNotes` | The running game's note as JSON (up to 220,000 characters) / None | Passed to the game notes window, which checks it / opens or closes that window |
| `GetConsoles` / `PushPayload` / `GetPayloadBytes` / `SetPayloadChoice` / `ChoosePayloadFolder` | None or `refresh` / a payload's place in Maestro's list / the same / its place (0 for none) and `0` or `1` / None | The console hub; Maestro keeps the payloads' paths, and the page hashes the bytes it's sent |
| `SetConsoleUpdated` / `OpenConsoleCard`, `ImportAlbum` / `OpenAlbumFolder`, `OpenConsoleBackups` / `OpenConsoleLink` | `switch`, `3ds` or `wiiu` and a date / a drive letter Maestro recognized / None / `hekate`, `atmosphere`, `luma` or `aroma` | A console's last update / a card's folder, its album copied / the copies' folders / a fixed release page |
| Workspaces: `GetWorkspaces`, `SaveWorkspace`, `RestoreWorkspace`, `DeleteWorkspace`, `RenameWorkspace`, `DuplicateWorkspace`, `SetWorkspaceWindow`, `RemoveWorkspaceWindow`, `AddWorkspaceWindow` | Validated names, indexes and range-checked places | Arrangements; never an app's path |
| Launch rules: `GetLaunchRules`, `RememberWindowRule`, `RuleFromWorkspaceWindow`, `SetLaunchRuleEnabled`, `DeleteLaunchRule` | A window handle, `name\|index`, or a validated path | Launch rules |
| `GetWindows` / `FocusWindow` | None / a window handle | Window switcher |
| `PasteNote` / `CopyNote` | Note text (≤ 256 KB) | Paste into the previous window / copy |
| `SearchWeb` / `SearchFiles` / `OpenNoteLink` | A query (≤ 1000) / same / an address (≤ 2048) | Web search / Everything / an http(s) link from a note |
| `SaveQuickActions` | Up to six validated ids | Podium buttons |
| `GetChords` / `SaveChords` | None / saved chords (≤ 32 KB) | The Conservatory's chord library (`data\chords.ini`) |
| `GetCharts` / `SaveChart` / `DeleteChart` | None / an id and a chart (≤ 64 KB) / an id | Songs in `data\charts`, checked line by line |
| `GetExercises` / `SaveExercise` / `DeleteExercise` | None / an id and an exercise (≤ 64 KB) / an id | Counterpoint exercises in `data\counterpoint` |
| `ExportMusicXml` / `ShowExport` | A title and MusicXML (≤ 512 KB) / None | Write into `data\exports` under a name Maestro makes / show it in Explorer |
| `GetRhythms` / `SaveRhythm` / `DeleteRhythm` | None / an id and a rhythm (≤ 16 KB) / an id | Rhythms in `data\rhythms` |

Song, exercise and rhythm ids are 8 to 24 lowercase letters and digits, so they can only name a file in their own folder. The lists Maestro sends give each one's id, text and when its file last changed.

### AutoHotkey to Frontend

AutoHotkey sends JSON with `PostWebMessageAsJson()`: views to show (`navigate`, `resume`), window state, notes, metrics, settings, commands, workspaces, launch rules, windows, activity, sounds, games, RetroAchievements data, saved Conservatory files, acknowledgements, notices and errors. Larger payloads (covers, images, calendar replies, game data) arrive as tagged strings the page parses and checks field by field.

## 8. Security

### Boundaries

- The backend accepts bridge messages only from `https://ascs.localhost`, validates every message type and payload, cancels navigation to other origins, and blocks new windows.
- WebView settings disable DevTools, default context menus, browser accelerator keys, zoom, form filling, password saving and host objects (WebViewToo would otherwise expose every AutoHotkey function to page script). Each window refuses, without a prompt, every browser permission a page can ask for (location, notifications, the camera, the microphone, reading the clipboard and the rest) except autoplay, which the page's own sound uses; cancels any download; and opens no file dropped on it. Each window also drops the folder mapping WebViewToo makes for its working folder (all of `C:\Maestro`, `data\` included, at `https://ahk.localhost`) before its page loads. The **webview** test suite fails if any of these is undone.
- The **game notes window** is a second WebView with the same settings, origin and policy. It accepts messages only from its own page, with a short list of its own: an edit for a note named by a checked key, a timestamp, opening the note in Maestro, and closing. It writes nothing itself: the main page changes the note and saves it as every other note.
- The Content Security Policy allows only Maestro's own scripts, styles, fonts and images (inline styles and data images too) and no connections, so the page has no network access.
- Nothing in the bridge runs arbitrary commands. Custom commands run only validated entries from `data\commands.ini`, referred to by index. The page never sends a file path: files are named by ids Maestro checks, or chosen in Windows' own dialogs.
- Maestro listens on the network only through its calendar servers: the one for Maestro on 127.0.0.1, and, once an iPhone is paired and sync turned on, the iPhone's on this PC's home-network address. It asks for administrator rights only to add, put right or remove the iPhone's firewall rule, each time through Windows' prompt. Restrict write access to `C:\Maestro` to the installing account, Administrators and SYSTEM, and don't run Maestro elevated.

### Network use

Every request names the client `Maestro/<version> (Aeolionware)` with no contact details, uses HTTPS with certificate checks (a request to any other address is refused before it's made), no redirects, timeouts and size caps, and goes to an address Maestro builds itself.

- **Weather** (Open-Meteo), only while its module shows, at most every 30 minutes; the location is rounded to two decimals.
- **Wikipedia almanac**, off until turned on; two fixed feeds a day; links are never taken from the feeds.
- **RetroAchievements**, opt-in through `data\secrets.ini`; fixed API addresses with a validated user name and game ids. For each game's time on every device, the list of games you've played is asked at most once a day, and, only while Games shows, one game's time at most every 5 seconds, each game again only once played since, here or as the recently played list shows; Sync now, only when clicked, asks for one game at a time, 2 seconds after the last reply, and stops at the first error; images only from `media.retroachievements.org`, by numbers Maestro checks, PNG-signature-checked and capped. The key is never sent to the page or logged.
- **Steam achievement icons**, only those the page shows, each once: from Steam's image server (`shared.akamai.steamstatic.com`), by an app id and file name Maestro checks, JPEG-signature-checked and capped at 256 KB, four at a time, kept in `data\steam-images` under the image cache limit. The achievements themselves are read from Steam's files on this PC; nothing else is asked of Steam.
- **3D printer**, only while its module shows, and not a web request: one connection to the address under `[Printer]`, which must be on the home network (10/8, 172.16/12 or 192.168/16), on port 8883, MQTT over TLS. The printer's certificate must match the SHA-256 fingerprint under `[Printer]` before the access code is sent. The helper, `lib\printer_status.py` (Python's standard library only), reads `secrets.ini` itself, so the code is never on a command line, logged or sent to the page; it signs in, subscribes to the printer's own reports and keeps the connection alive, and has no code that sends the printer a request or a command. It stops itself 20 seconds after Maestro stops asking, or once Maestro exits, so Maestro never ends a process by its number, and a second helper for the same data folder exits at once (a named mutex). Filament color names come from Bambu Studio's table of Bambu's colors, and the printer's model from its printer definitions, each read once, read-only and size-capped; only the names reach the page, as text. Each change of the printer's state goes in Maestro's log, never the access code.
- **iPhone sync** makes no request: the iPhone connects to Maestro. Its server listens on the paired PC address and port 5240, with TLS 1.3 alone, only while sync is on, the PC is on the paired network (its id and the router's hardware address) and the firewall rule is right.
- Everything else (covers, sounds, fonts, music) is local; nothing is downloaded.

### Data and actions

- **Power actions** need a completed press-and-hold, then a single-use 10-second ticket from Maestro; shutdowns are never forced, are counted down by Maestro and can be canceled. None is on a hotkey, quick action or the palette.
- **Calendar:** Radicale listens on 127.0.0.1 only, with a random password Maestro keeps (the page never sees it), and was installed from hash-pinned wheels. The password goes only to Maestro's own server: before each request, the one process on the port must be the one started with Maestro's config, so a program that takes the port first, or after the server stops, gets nothing. The page names an operation; Maestro builds the one request and guards edits with `If-Match` / `If-None-Match`.
- **iPhone sync:** a second Radicale, from the same hash-pinned install, serves the same calendars to one account with a password kept only as a hash. Pairing makes a private certificate authority whose name constraints let it vouch only for this PC's address, and whose key is never saved; the pairing lives in `data\radicale\phone`, which only the signed-in account and SYSTEM can open, and backups leave it out. The password is shown once, in a window whose text can't be selected and which Windows leaves out of screenshots and screen sharing, and is never sent to the page or logged. The firewall rule lets in TCP on port 5240 from the iPhone's address to this PC's, on Wi-Fi, for the server's Python alone; Maestro reads it back through Windows Firewall's own interface and starts the server only while the rule says exactly that, and not while the firewall is off for that network, a rule blocks the port, or another rule lets in more, to the server's Python or to every program. It changes only its own rule, through `netsh` in Windows' prompt, whose details show the command; other rules are named, never removed. The page sends only the two addresses, on or off, and which button was pressed. A test build (`maestro try`) pairs in its copy of the data, and the pairing goes with the copy; its server and firewall rule are real ones.
- **Files Maestro writes** (notes, settings, songs, exercises, rhythms, chords, sounds) are validated in AutoHotkey on save and on read, written through a temporary file and moved into place. Leveled sound copies go only into `ASCS Leveled`; Windows sounds change only for 19 allowlisted events, with the previous value kept for Restore; deletions go to the Recycle Bin.
- **Notes:** Markdown never becomes HTML and images are never loaded; a link opens only on Ctrl + click and only as a checked http(s) address. Notes are pasted through the clipboard (restored afterwards), never typed as keystrokes.
- **Consoles:** a payload is pushed only by TegraRcmGUI's own sender, with a path Maestro read from TegraRcmGUI's files or your folder and checked (a .bin, no characters the command line would read); the page names it only by its place in the list. Maestro listens for USB devices to see a Switch in RCM mode; with automatic pushing on (off unless you turn it on), any device that names itself as one is sent the chosen payload, so leave it off where others can plug a device in. It reads SD cards without changing them: their config files are copied into `data\consoles`, and the album is copied, never moved or overwritten. Release pages open in the browser; Maestro checks nothing online.
- **Games and controllers:** emulator and Steam files are only read (Steam's achievement files too, each size-capped and read a slice at a time); games start through Maestro's own index or `steam://rungameid/` with a checked id. Controllers are read through XInput and Raw Input only: DirectInput and the winmm joystick API corrupted Maestro's memory in testing. Every new native call is probed with guard bytes.
- **Routines** take their steps from a fixed list checked in AutoHotkey on save, on read and before each step: arrangements, desktops, apps and games by Maestro's own names and ids, never a path, a power action or an audio device. They run when started, or when a game starts for one set to start with it: the game is noticed by the same look Now playing already takes, and a routine a game starts can't start a game, so one can't set off another.
- **Each app's volume** is set through Windows' audio sessions (COM), probed with guard bytes in a separate process before use; Maestro reads them only while the tray's Apps panel is open or a routine step runs, and names apps by program name, never by a path from the page.
- **Workspaces and launch rules** never take an app's path from the page; paths are captured by AutoHotkey from real windows and checked again at restore.
- **Backups** hold `secrets.ini`; the folder must be on a fixed drive of this PC, outside Maestro's folder, and is checked before every backup. Each backup, as it's made and from then on, is open only to the signed-in account and SYSTEM, as the iPhone's pairing is; the folder you chose keeps its own permissions, since it may hold other things. A backup that can't be locked (on a drive without permissions) is still made, with a warning. The backup runs PowerShell 7 from Program Files or its Microsoft Store package, where only Windows and administrators can write, never from the `PATH`. A test build never backs up.
- **Upkeep commands** (`maestro doctor`, `preview`, `isolate`, `try`) use no network, listener or elevation; `isolate` copies no `data\` and runs a copy only after a scan finds nothing in it that could act outside. `drive` runs such a copy with a test hook that can run script in its page and read the results, read and write files only inside the copy's own `data\`, and switch the real virtual desktops, moving, minimizing and bringing back a window (only a test window of the copy's own; it refuses any other), while the copy brings forward no other program's window; the hook lives only in `tools\cli`, `maestro check` fails if the app's own files ever name it, and the copy of `data\` it can take leaves out `secrets.ini`. For the large pass's plans the hook can also start stand-in games (copies of AutoHotkey under a game's program name, in the copy's own `drive\standins`, the only programs a copy may start besides its own scripts and calendar server), answer which Steam game is running in place of Steam's registry, and end a run through Maestro's own Exit; a copy closes only processes of its own. A plan can ask for a calendar server of the copy's own, listening on 127.0.0.1:5233 with a test user, whose `secrets.ini` (that user alone) is the only one the scan lets a copy hold; one plan fetches the weather and Wikipedia's feeds for real. A copy's printer helper may only play a recording kept in the copy, never connect to a printer.
- Maestro exits or reloads on its own window messages, which any program running as the same user can send.
- **Keys:** the Super key and the reload keys need AutoHotkey's keyboard hook, which sees every key typed; Maestro keeps only the last two key events, which a tap of Super reads, and its launcher keeps none.
- **Minimized windows:** for Super + Shift + Up, Windows tells Maestro when any window is minimized (an event hook for minimizes alone). Maestro keeps only which windows, at most 20 groups, in memory: never written, logged or sent to the page.

## 9. Dependencies

**Required:** Windows 10 or 11; AutoHotkey v2 (64-bit); the Microsoft Edge WebView2 Runtime; WebViewToo under `webview\` (vendored for now; planned to become an external dependency); and Keychron Launcher mapping the Super key to F24.

**Optional:** Voidtools Everything (file search); `lib\VirtualDesktopAccessor.dll` (desktop switching, moving windows between desktops, workspaces across desktops, and bringing Vivaldi, Terminal and Explorer forward from another desktop; without it those report a failure and everything stays on the current desktop); Radicale 3.8.3, installed by `tools\Install-Radicale.ps1` (the calendar); 64-bit Python 3.14, for Radicale's private environment and the Printer module's helper; Microsoft Edge (the headless tests and previews).

## 10. Installation and Startup

1. Install AutoHotkey v2 (64-bit) and the WebView2 Runtime.
2. Configure the Keychron Super key to emit F24.
3. Place the repository at `C:\Maestro`, with WebViewToo under `webview` and, optionally, the virtual-desktop DLL under `lib`.
4. Restrict write access as described in [Security](#8-security).
5. Run `pwsh -File C:\Maestro\tools\Install-Shortcut.ps1`: it creates a Start Menu shortcut and registers the launcher, which owns **Ctrl + Alt + Shift + A** (start Maestro, or save notes and reload it). `-Startup` also starts Maestro at sign-in; `-Remove` undoes it all.
6. Press Ctrl + Alt + Shift + A. Maestro starts hidden; tap Super, or click the tray icon, to show it.

### iPhone calendar sync

One iPhone syncs Maestro's calendars over the home network, set up from Preferences › iPhone Sync. Parts A to E are done once, in order.

#### A. Before pairing

1. Calendar must work in Maestro: if it doesn't, run `tools\Install-Radicale.ps1` with Maestro closed, then start Maestro.
2. On the iPhone, open Settings › Wi-Fi and tap ⓘ beside the home network. Set **Private Wi-Fi Address** to **Fixed**. If **Wi-Fi 6E Mode** is there and this PC is on the 6 GHz band, turn it **Off**: a router may not pass traffic between two devices on 6 GHz, and the iPhone then can't reach the PC. Note the **IP Address**.
3. On the router, reserve that address for the iPhone, and one for this PC, so neither changes. This PC's reservation holds only with **Random hardware addresses** off for the home network (Settings › Network & internet › Wi-Fi).
4. Give the iPhone a passcode if it has none: iOS asks for it to install the certificate, and it guards the account's password.
5. A VPN on the iPhone or the PC must let home-network traffic through (in ProtonVPN, **Allow LAN connections**), or the iPhone can't reach the PC.

#### B. Pair, and let the iPhone in

1. In Preferences › iPhone Sync, type the iPhone's address. **This PC's address** is filled in; when the PC has more than one on a network with a router, it offers the one on the iPhone's. Select **Pair**. If it can't pair, the module says why, and the log keeps it.
2. A window shows the iPhone's password, the server's address, the user (`maestro`) and the certificate's SHA-256 fingerprint. Its text can't be copied, and Windows leaves it out of screenshots and screen sharing. Maestro keeps only the password's hash, so leave the window open until part D is done; if it's closed too soon, **Pair again…** makes a new password and certificate.
3. Beside **Firewall**, select **Allow…**. Under **Show more details**, Windows' prompt shows the command: `netsh advfirewall firewall add rule name="Maestro iPhone sync"` with `localport=5240`, `localip=` this PC's address, `remoteip=` the iPhone's and `interfacetype=wireless`. Check those, then allow it. The row then reads **Lets in the iPhone alone, on Wi-Fi.**
4. Turn on **Sync with the iPhone**. It reads **Running. No sync since it started.**

#### C. Install the certificate on the iPhone

1. Select the folder button beside **Certificate**: Explorer shows `ca.cer`. Send it to the iPhone, for example by mail to yourself. It holds no secret, and the fingerprint check below catches a file changed on the way.
2. On the iPhone, open the file, then go to Settings › General › VPN & Device Management and tap **Maestro iPhone sync** under Downloaded Profile.
3. Before installing, tap **More Details**, then the certificate, and compare its **SHA-256** fingerprint, pair by pair, with the one in the password window (also under **SHA-256…** in the module). If any pair differs, don't install it: remove the profile and send the file again.
4. Install it (iOS asks for the passcode), then go to Settings › General › About › Certificate Trust Settings and turn on full trust for **Maestro iPhone sync**. iOS warns that this lets others see private data sent to websites. The warning is about an authority whose key somebody holds. This one can vouch only for this PC's address, and its key was discarded once the pairing was made, so nobody can use it to vouch for anything else.

#### D. Add the calendar account on the iPhone

1. Go to Settings › Apps › Calendar › Calendar Accounts › Add Account › Other › **Add CalDAV Account** (before iOS 18, Settings › Calendar › Accounts).
2. Server: the module's **Server** address, `https://<this PC's address>:5240/maestro/`. User Name: `maestro`. Password: the one in the window. Description: any name, such as Maestro. Tap **Next**.
3. If iOS says **Cannot Connect Using SSL** and offers to go on without it, or says it can't verify the server's identity, tap **Cancel**, never Continue: going on without SSL sends the password over Wi-Fi unencrypted, and an unverified server could be anything that answers. The SSL message can show when the iPhone hasn't reached the PC at all, even with everything right. Check the certificate's full trust (C4), that the module says Running and the firewall row, then tap **Next** again.
4. Leave **Calendars** on, turn **Reminders** off (Maestro shows no tasks), and **Save**.
5. Close the password window with **Done**. After the iPhone's first sync, the module reads **Running. Last synced …**.

#### E. Keep events out of iCloud

Maestro's calendars sync with this PC alone. These keep the iPhone from putting events in iCloud instead.

1. Move any iCloud event you want in Maestro: open it in Calendar, tap **Edit**, then **Calendar**, and choose one of Maestro's. Delete any you don't want left in iCloud.
2. In Settings › your name › iCloud, tap **See All** beside Saved to iCloud and turn **iCloud Calendar** off. If iOS asks, **Delete from My iPhone** takes those calendars off the iPhone; what's in them stays in iCloud.
3. In Settings › Apps › Calendar › **Default Calendar**, choose one of Maestro's. New events go to it unless you pick another.
4. Apple lists calendar events among what iCloud Backup keeps, and doesn't say whether another account's are included. To be certain, back the iPhone up to this PC instead: in Apple's Apple Devices app, with **Encrypt local backup** on, then turn **iCloud Backup** off in Settings › your name › iCloud. This affects everything iCloud Backup keeps, not only calendars.

#### F. Everyday use

- **To sync, open Calendar on the iPhone, tap Calendars and pull down on the list.** Opening Calendar alone doesn't always start a sync, and the PC can't start one.
- The iPhone syncs while this PC is awake with Maestro running and both are on the home network; until then, changes on either side wait.
- A change made on the iPhone shows on Maestro's Calendar page within seconds of its sync. A change made in Maestro waits for the iPhone's next one: beside **Calendars**, the page says how many are waiting, or **iPhone up to date**, and the module says the same.
- **Sync before changing the same event on the iPhone.** If an event is changed in Maestro and then on the iPhone, with no sync in between, Maestro's change is kept and the iPhone's is refused: sync, then make it again. All the dates of a repeating event count as one event. Maestro says when it happens, beside **Calendars**, on the attention list and in the module's heading; **View changes** on the attention list, or the module's button, lists the event until you select **Dismiss**. It can't say what the change was.
- Otherwise the iPhone syncs when iOS chooses. Under Settings › Apps › Calendar › Calendar Accounts › **Fetch New Data**, **Automatically** fetches while the iPhone charges on Wi-Fi; a schedule, such as Every 15 Minutes, is tried but not always kept; **Manually** leaves it to you.
- An event made in Maestro can alert you on the iPhone only once the iPhone has synced it: after adding one with a reminder, sync the iPhone.
- The module shows when the iPhone last synced and connections the server refused. Refusals you can't explain are a reason to pair again.
- When the firewall row says **The rule isn't right**, **Put right…** sets it back, through the same prompt.
- 30 days before the certificate expires (it lasts about two and a quarter years), the module and the attention list say so. Select **Pair again…**; on the iPhone, remove the old profile, install the new certificate (part C) and type the new password into the account (Settings › Apps › Calendar › Calendar Accounts › the account › Password).

#### G. A lost or replaced iPhone

1. Select **Forget iPhone…** at once: sync stops, and the certificates, key and password hash are deleted, so the old password and certificate open nothing.
2. Erase a lost iPhone with Find My.
3. A new iPhone starts again at part A. At the same reserved address, the firewall rule serves it as it is; at another, **Put right…** changes it. With no new iPhone, **Remove…** takes the rule away.

#### H. Removing it

1. On the iPhone, delete the account (Settings › Apps › Calendar › Calendar Accounts › the account › Delete Account) and the certificate (Settings › General › VPN & Device Management › Maestro iPhone sync › Remove Profile).
2. In Maestro, select **Forget iPhone…**, then **Remove…** beside the firewall rule; Windows asks first.
3. The router's reservations can stay. iCloud Calendar and iCloud Backup, if you turned them off in part E, can be turned on again.

### Developing and running apart

Maestro runs from the folder it's in, so `C:\Maestro` stays on `master` as the copy in use, and branch work happens in a version's checkout inside it (`C:\Maestro\_X.Y`, ignored by git). The `maestro` command (`tools\cli\Maestro-Cli.ps1`) manages that; `maestro help` lists everything. `C:\Scripts\maestro.cmd` runs it through a launcher beside it (a copy of `tools\cli\maestro.ps1`), which picks the newest copy: a version's checkout newer than `master`, else `master`'s, so a release in progress is never judged by older rules and nothing needs running by hand. `check`, `bump` and `commit-release` on an older version's checkout run that checkout's own copy. `maestro doctor` says if the installed launcher differs from the repo's.

| Command | What it does |
| --- | --- |
| `maestro status` | Each checkout's branch and version, what's running, and errors logged since it started |
| `maestro check [--quick] [--release]` | The tests, the AutoHotkey parse check and the hidden-character scan; `--release` also checks the version and the CHANGELOG entry with its counts |
| `maestro new-release <version> [branch]` | A version's checkout on a new branch off `master`, with its CHANGELOG heading |
| `maestro bump <version>` | Writes the version in its four places |
| `maestro commit-release [version]` / `cut-release` | Commits a release in your name after `check --release` / pushes it and fast-forwards `master` |
| `maestro clean` | Removes checkouts whose branches are merged and pushed, and forgets ones whose folders were deleted |
| `maestro try [version or folder]` / `try --end` | Runs a version's checkout (`try 2.7.1`) on a copy of your data / ends it and starts your real Maestro |
| `maestro backup-data` / `restore-data` | Copies `data\` to the backups folder / puts a backup back (Maestro closed) |
| `maestro doctor` | Checks what Maestro needs and the sign-in side, changing nothing |
| `maestro isolate` | A copy of the checkout that can't act outside itself, for probes |
| `maestro drive` | The scripted test: such a copy run for real, off-screen, while a plan works its page and records timings, memory, CPU, errors and screenshots (one plan, `moves`, times window moves on a small test window on screen and switches desktops); the large pass's plans (`pass-*`) check its items in the real page and backend, some with stand-in games, a test calendar or live fetches, and fail on any message Maestro rejects; the PC is kept awake while runs go; `--summary` and `--compare` read the results back, release against release |
| `maestro preview <scene,...>` | Screenshots and layout audits of the page with stand-in data |

## 11. Testing

```powershell
pwsh -File C:\Maestro\tests\run-tests.ps1
```

`maestro check` runs it with the parse check and hidden-character scan. The suites:

- **core:** `tests\core.tests.ahk` covers `lib\ASCS.Core.ahk`: every validator and parser, with hostile input; the helper that saves songs, exercises and rhythms, on a folder of its own; and RetroAchievements' times with Sync now run to the end, stopped and failed, with the site stood in.
- **timers** and **startup:** no timer is set both repeating and once; the startup scripts behave.
- **chords:** `tests\chords.tests.ps1` presses Super chords as a keyboard does, with two key codes no keyboard has standing in for Super and a letter: a chord fires while Super is held and is refused while Windows has Super up.
- **webview:** each window keeps host objects and DevTools off, drops WebViewToo's folder mapping and takes navigation and messages only from Maestro's page, and each page keeps its Content Security Policy.
- **frontend:** `tests\frontend.tests.html`, in headless Edge, covers every pure frontend module, with hostile input.
- **smoke:** `tests\smoke.js` runs the real page with a stand-in for WebView2: every view opens without a script error, every message is in the allowlist, every text is one of the seven sizes, every control is in the house style, and each feature's main paths work.
- **noframes:** the smoke page again, with animation frames that never come, so no check passes only when a frame happens to arrive in time.
- **printer:** `tests\printer.tests.py`, on the Python the helper runs on, covers the Printer module's helper against a stand-in printer: its settings, the certificate check before the access code, that it sends nothing but its sign-in, subscription and keep-alive, what it reads from the printer's reports (the extra details and named colors included) and how it writes them, how fresh it says it is, a printer that goes quiet, one helper per file, and a recording played to its end.
- **radicale:** `tests\radicale.tests.ps1` covers the calendar installer's renaming of the account and its order, the iPhone's certificates and password, and every button of Preferences › iPhone Sync, from pairing to an event synced by a stand-in for the iPhone, a calendar and a Reminders list it makes, what the Calendar page is told of them, and changes the server refuses, against a real server on 127.0.0.1. It needs a home network with a router.
- **cli:** `tests\cli.tests.ps1` covers the `maestro` command against throwaway repositories.

`tests\preview\preview.ps1` screenshots the real page in any state, at any window and text size, and `-Audit` measures each scene (text sizes, contrast, overflow, focus rings). Its browsers run at idle priority, so a long run gives way to everything else, and a scene whose browser stalls is tried once more. The tests never touch the running Maestro or `data\` (the chords suite's key codes go to the window in front, which ignores them), and their browsers don't use Edge Sync.

Hotkeys, WebView behavior and window management need the real desktop, so releases are also checked by hand.

## 12. Development Status

The current version, and each release's contents and checks, are in [CHANGELOG.md](CHANGELOG.md).

## 13. Known Limitations

- **Virtual desktops:** cross-desktop focus, workspaces across desktops and desktop switching need `VirtualDesktopAccessor.dll`. The window switcher and **Add an open window…** list the current desktop only.
- **Maestro's window:** goes no smaller than 1600 × 1000, the smallest size its pages are laid out for, so it can't take a quarter of a screen under 3200 × 2000.
- **Windows and workspaces:** restore launches apps without arguments (except Explorer folders and Terminal) and captures up to 24 windows (48 across desktops). Launch rules act only on an app's own new process. A window that fills the usable screen counts as maximized. Dragging keeps a window on its monitor.
- **Routines:** one runs at a time, and a step only starts once the one before it has been done, not once its app has finished opening: a Wait step gives an app time. An app's volume applies to an app that has made a sound since it started, on the default output; media keys go to whichever player Windows chooses. A game starting is noticed within about 10 seconds, not if it was already running when Maestro started, and not while another routine runs; RetroArch starts it even at its menu, and only Steam games can be named one by one.
- **Power:** actions count down inside Maestro, so they don't happen if Maestro closes first; unsaved work is recognized only by a mark in a window's title (and VS Code's backups).
- **Steam:** uninstalled games appear only if Steam's app cache names them. Achievements are as Steam last saved them on this PC, for games in the library: Steam rewrites its copy when it refreshes a game's stats, not as each achievement unlocks, so a new one can show a while later. The first look reads every game's files and takes a while; after that only a game whose files changed is read again.
- **Controllers:** identical controllers share a name; battery isn't reported through a 2.4 GHz receiver or in D-input and Switch modes; the Bluetooth name needs administrator rights.
- **RetroArch:** a core loaded with no game reads as its last game.
- **Dolphin:** it keeps no record of when a game was played, so a game's date comes from Maestro's play log, which starts with the first session Maestro sees; before then, it's the day Dolphin's cache of the game last changed, shown without a time.
- **Play log:** a session is logged only while Maestro runs and when it lasts a minute or more; one cut off by a crash ends at Maestro's last look, within about a minute. A game's time on every device is matched to RetroAchievements by name (without its tags or accents), and by console when two of your games share one. A game played only on other devices counts once Sync now has asked for it, or once the recently played list shows it while Games shows; a game here whose name doesn't match counts among them, beside this PC's time for it. RetroAchievements counts only time signed in, so where its time is less than this PC's, this PC's is shown.
- **Almanac:** the location is fixed to New York City.
- **PSO session:** switches audio through SoundSwitch's hotkey, and Discord shows the voice channel rather than joining it.
- **Startup history:** timed from `SignIn.ahk` starting, about a second after sign-in.
- **Quick Notes:** quick capture copies with Ctrl+C; paste uses Ctrl+V in the previous window and falls back to the clipboard if it can't refocus it.
- **Toasts and the game notes window:** a game in exclusive fullscreen can draw over them.
- **Consoles:** pushing needs TegraRcmGUI in its usual folder and its USB driver; a Switch already in RCM mode when Maestro starts is found once, 30 seconds in. Versions are read only where a card's files record them (hekate's update.bin, Luma3DS's boot.firm); Atmosphère's and Aroma's show as present. Only removable drives are checked for console cards.
- **Podium:** module heights apply in a window over 1700 pixels wide; narrower, modules stack in two columns at their own heights. A taller Now Playing shows the next achievement only once Games has loaded the game's list. Up to 12 layouts, kept on this PC with the page's other settings.
- **Metrics:** depend on Windows APIs, WMI and drive reporting; drive probes time out after eight seconds and are cached for 30. Hardware details are read once a session.
- **Backups:** need PowerShell 7, run only while Maestro runs, and aren't compressed or encrypted.
- **Conservatory:**
  - **Progressions:** a song has one key and time signature, up to 12 sections of 64 bars (256 in all) and four chords a bar. A chord's voicing has up to ten notes, eight on a stringed instrument's single staff. Print writes the chart, not the staff.
  - **Counterpoint:** species are in 4/4 against whole notes, and four-part writing is in 4/4, 3/4 or 2/4 with each chord a whole, dotted half, half or quarter note inside its bar and a phrase four bars long (eight in 2/4), not in compound meters such as 6/8, its voices moving in notes from a whole to an eighth. Both are checked by the rules of their style (four parts' non-chord tones by Kostka and Payne's classification), each of which can be switched off, the fundamentals excepted, but not changed. The styles are two each: species counterpoint in the tonal, harmony-based tradition of the nineteenth century isn't one of them. Clefs are treble, alto, tenor and bass.
  - **Theory:** prime forms are Rahn's; matrix forms are numbered from the row's first note. Negative harmony mirrors across the tonic and its dominant only, and a written voicing is let go. In a window narrower than 2100 px, the set and negative harmony take turns.
  - **Melodies and rhythms:** melodies are in 4/4, 3/4 or 2/4 up to 32 bars, not in compound meters such as 6/8, with chords beneath them one a bar in 3/4; a rhythm has one time signature, up to eight rows and four bars.
  - **Library and timing:** saved chords ignore the capo, and the library holds 200. The metronome and tones play through Windows' default output.
  - **Quiz:** in a 1600 × 1000 window with the neck shown, the Quiz's taller kinds need the tab scrolled; hiding the neck gives them the room.
- **Printer:** Bambu Lab printers on the home network, read only: no camera, no control, one printer. It needs the printer's address, serial, LAN access code and certificate fingerprint under `[Printer]` in `secrets.ini`, and the Python the calendar server uses. A step of a print is named only for the steps Maestro knows; a refused access code or a changed certificate waits for `secrets.ini` to change. Colors and the model are named only with Bambu Studio installed, and colors only for Bambu's own filaments; fans are reported in 16 steps, shown to the nearest 10%. The maintenance log is the one you keep: the printer's own maintenance data is undocumented, so Maestro doesn't read it, and the log counts days, not hours of printing (12 tasks, 20 days each).
- **iPhone sync:** one iPhone, on one Wi-Fi network, at an address that doesn't change (reserve it in the router), and this PC's address likewise. The server runs only while Maestro does; Maestro looks for the paired network every 30 seconds, and after a server that stopped or a firewall rule that isn't right, tries again five minutes later (at once when the rule is put right from the module). Pairing needs PowerShell 7, from the Microsoft Store or in Program Files. The certificate lasts about two and a quarter years; pairing again renews it, and the new one has to be installed on the iPhone. The iPhone decides when it syncs; opening its Calendar is the sure way. Task lists made on it aren't shown in Maestro.
- **Logs:** the diagnostic log rotates at 1 MiB; the activity feed keeps 50 entries.
- **Super:** chords work for 30 seconds of one press; after a longer hold, press Super again.

## 14. Development Roadmap

**Next:** **tasks on the calendar server**. Later, **more meters** for the four-part exercises and melodies: compound ones such as 6/8, and 2/2 and 3/2.

**Held** until they can be tested here, with a microphone and a MIDI device: one gate that refuses every WebView2 permission request except those named, from Maestro's own page; a tuner that uses the microphone; and MIDI in for the Trainer, the by-ear quiz and Counterpoint.

**Later:**

- **Moving `C:\Scripts` into Maestro,** with a migration and rollback plan.
- **A tonal style for species counterpoint:** species in major and minor keys, each bar's implied chord worked out and its other notes treated as dissonances, as nineteenth-century courses teach it.
- **Ideas needing new access, each with its own plan first:** MIDI out, MusicXML import and slowing a track.
- **Smaller ideas:** notes and settings export, reminders that aren't events, live Markdown in the editor, and palette actions on results.
