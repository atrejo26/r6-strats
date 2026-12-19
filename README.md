# R6 Strats

A strat planner for Rainbow Six Siege where the maps know their callouts.

Most teams build strats in Google Slides: a screenshot of a blueprint, some arrows, a text box. R6 Strats replaces that with one page where you place operators, routes, utility and notes on the real floor plans, and every item is named by the callout it sits in. A route from Office through Tuck to Archives reads as **"2F Office → Tuck → Archives"**, and a reinforcement between two rooms reads as **"reinforce 2F Fountain / Office"**. That text is ready to paste into Discord or read out before the round.

It is the sister project of [R6 Callout Drill](https://github.com/atrejo26/r6-callout-drill), and its map data comes from there.

## What it does (v0.2)

- **Strats library** in your browser: create one from a map, a side and a bomb site; duplicate it, delete it, find it by map.
- **Editor**: 5 players (operator, name, role) plus a Team slot; tools for operator tokens, routes, utility (reinforce, rotate, shields, wires, cams, breach, smokes, flashes…), notes and videos; phases (Prep / Execute / Post-plant, or Setup / Round start / Retake) where each new phase starts from the last one's positions; floor tabs; zoom and pan; undo and redo; keyboard shortcuts (`1`–`5`, `T`, `V O R U N C E`, `Ctrl+Z`, `Delete`, `Esc`, `Enter`).
- **Comms panel**: each player's lines for the current phase, written in callouts.
- **Sharing with no server**: the whole strat, compressed, goes in the link after `#s=` (a typical strat is about 1,100 characters). The part after `#` never reaches a web server. Whoever opens it sees a read-only copy and can save their own.
- **Videos**: pin a clip on the map where it shows something (the Video tool), or list VODs that explain the whole strat. Paste a YouTube, Twitch (VOD or clip), Vimeo, Streamable or Google Drive link and it plays inside the strat, from the time in the link or one you set. Any other https link (Medal, Outplayed…) opens in a new tab. Videos are links, so teammates and share links see them too.
- **Import your old strats**:
  - **Google Slides decks**: in Slides, File → Download → Microsoft PowerPoint (.pptx), then Import. PowerPoint and Keynote exports work the same way. Each slide's words are read for the map, side, site and operators; slides are grouped into strats (a slide becomes a phase), and you check and correct the plan before anything is saved. Every word goes in the strat's notes, video links on the slides are added, and each slide's main picture is kept on your device and shown under the board, to redraw on the map.
  - **Screenshots** of old strats, the same way.
  - **Strat files and backups** (`.json`), many at once. "Download all strats" makes one file with everything.
- **Team strat book** (optional): one book your whole team sees and edits, on a small server that runs free on Cloudflare and never sleeps. Run your own (the team page walks through it step by step, as does [team-server/README.md](team-server/README.md)), or use a server whose owner approved your team: an owner hosts other teams only with access codes that only they can sign. End-to-end encrypted: the server stores only data it can't read. The captain sends an invite link; teammates' changes arrive within 30 seconds; a teammate's save is never overwritten (if two people edit the same strat, the second person's edits are kept as a copy, and they're told). Without it, everything stays in your browser as before.
- **Exports**: copy as text (with video links), a PNG of the floor with the comms beside it, or a `.json` file that can be opened again.
- **Bomb sites** on every map, named in the editor (Border 2F Armory / Archives, and so on).
- Works on phones: the floor plan stays at the top of the screen while the controls scroll under it.
- **A look of its own**: a coach's playbook with a highlighter accent, so it's never mistaken for Callout Drill or the stats apps (amber, copper or cyan). Dark by default; the Light / Dark switch on every screen is remembered in this browser.

Everything a strat holds is validated when it is loaded, from storage, a link, a file, a deck or the team book. Text is never inserted as HTML, and the built page ships a strict Content Security Policy: frames only from the video players above, connections only to a team book on workers.dev.

## Running it

Needs Node 22.

```sh
npm install
npm run dev        # http://localhost:5173
npm run build      # type check (app and tests), then build to dist/
npm test           # unit, contract and structure tests (Vitest)
npm run coverage   # the same, held to coverage floors
npm run e2e        # build, then browser tests (Playwright)
npm run bench      # geometry and comms benchmarks
npm run check      # everything CI runs: build, coverage, browser tests
```

`npm run e2e` runs Chromium by default. Set `BROWSERS=chromium,firefox,webkit` to run more (CI runs all three).

The site is static. `dist/` can be hosted anywhere, and `.github/workflows/pages.yml` deploys it to GitHub Pages from `main` once **Settings → Pages → Source** is set to **GitHub Actions**.

## How the code is built

The code is object-oriented and follows SOLID principles, in layers that only import downward. [CLAUDE.md](CLAUDE.md) has the full rules, and `tests/unit/structure.test.ts` enforces them.

- `src/data`: the map data and the operator and utility catalog.
- `src/model`:
  - strats, and one `ItemKind` class per kind of item (operator, route, utility, note, video);
  - video links, one `VideoProvider` class per site;
  - the slide deck reader (`pptx.ts`) and the importer that turns slides into strats;
  - the team book: its encryption, its server client, and `TeamBook`, which syncs and is a `StratRepository`;
  - `FloorIndex` for callout lookups;
  - `sanitize()`, the single gate for untrusted input;
  - the link and file codecs, and the comms text;
  - the `StratRepository` interface.
- `src/editor`: `EditorState`, which owns everything the editor knows, plus one class per tool, the keyboard shortcuts and the viewport. It uses no DOM, so it's unit-tested in Node.
- `src/ui`: the screens (`View`s) and their parts (`Component`s), the painters that draw items, and the PNG export.
- `src/app`: the routes and the app shell, the only code that touches the address, browser storage and the network (`http.ts`).
- `team-server/`: the team book's Cloudflare Worker, its database schema, and `tools/owner.ts` (the server owner's tool: owner key, access codes, list and remove books). Its tests run in Node against SQLite (`tests/unit/team-server.test.ts`, `team-access.test.ts`, and `team.test.ts` for two devices syncing through it).

Adding something means adding a class and its entry in a registry: a kind of item, a tool, an exporter or a screen. The tests fail if one is left out.

## Map data

`src/data/maps.json` and `public/maps/*.webp` are generated; don't edit them by hand.

- `tools/import_drill.py <path to r6-callout-drill>` copies the floor images and callouts from the drill, turns callout zones into floor-image coordinates, and adds full names and parent rooms. Run it again when the drill's data changes. It keeps the bomb sites already in `maps.json`.
- `tools/extract_sites.py <dir of R6Calls map SVGs> [--check <dir>]` places the bomb sites. It reads the bomb positions from R6Calls' SVG layers, finds the orange bomb icons in the floor images, fits one to the other, and names each site after the rooms its bombs are in. Villa, Lair and Kafe 1B are placed by hand (see the `MANUAL` table) and Nighthaven 1F uses fitted positions because its images have no icons. `--check` writes images to look over.

Both need Python 3 with `lxml`, `Pillow` and `opencv-python-headless`.

Each item in a saved strat also stores the id of the callout it was placed in. If a later data update removes that callout, the editor flags the item so it can be checked.

### Known gaps

- R6Calls has updated some maps since the drill's images were made. On Villa, for example, the current SVG puts a site in the basement while the drill's image shows it on 1F. The app follows the images it ships.
- The operator list is a set of suggestions; any name can be typed.

## Credits

- Floor art: [R6Calls](https://www.r6calls.com), built on Ubisoft's maps.
- Callouts: Paltry's call sheets, via R6 Callout Drill.
- Fonts: Bricolage Grotesque, Instrument Sans and JetBrains Mono, all under the SIL Open Font License ([src/fonts/OFL.txt](src/fonts/OFL.txt)).

Rainbow Six Siege is a trademark of Ubisoft. This is a fan project, not affiliated with Ubisoft or R6Calls.

**Before a public launch:** ask R6Calls for permission to use their floor art and map layers in this app.

## Roadmap

- **Live edits**: see a teammate's changes as they make them, not within 30 seconds.
- **Roles** in a team book: who can edit, who can only read.
- **Learn mode**: drill a strat's callouts with the drill's quiz.
- **Command bar**: type "Valk Office → Tuck" to place things.
- **More layers**: breakable walls, hatches and cameras from R6Calls' SVGs, so reinforcements snap to real walls.
- More maps as the drill adds them.
