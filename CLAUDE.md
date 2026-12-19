# R6 Strats: rules for working in this repo

The same rules as the stats app: object-oriented, SOLID, built-in testing, efficient, safe. Most of them are enforced by `tests/unit/structure.test.ts`, which fails with what to change. Don't weaken a rule there to get a change through. If a rule is wrong, change it on purpose and update this file too.

## Structure

The layers only import downward. A layer may import itself and the layers before it:

| Layer | What it holds | May use the browser? |
|---|---|---|
| `src/data` | map data (generated `maps.json`) and the operator/utility catalog | no |
| `src/model` | strats, item kinds, geometry, validation, codecs, comms text, storage interfaces, video links, the slide deck importer, the team book (encryption, client, sync) | no |
| `src/editor` | `EditorState` (the one owner of editor state), tools, keys, viewport | no |
| `src/ui` | everything that touches the DOM: `View`s, `Component`s, painters, PNG, dialogs | yes |
| `src/app` | routes (DOM-free), the `App` shell, `main.ts`, `http.ts` | yes |

`team-server/` is the team book's Cloudflare Worker. It isn't part of the page, but the structure test holds its source to the same rules (comment at the top, under 400 lines, no `any`, no `console`), and it must keep no logs. `team-server/tools/owner.ts` is the server owner's command-line tool: same rules, but it may print, it imports only `node:` modules, and it avoids enums and parameter properties, because Node runs it by stripping types.

Who may start a book is decided in `team-server/src/access.ts`, nowhere else:
- With no `OWNER_KEY`, a server holds one team's book.
- With `OWNER_KEY` (the public half of an Ed25519 key only the owner holds), a book needs an access code the owner signed: for one team name, used once, expiring within 30 days.
- Owner commands are signed too, expire in 10 minutes, and work once.
- The server must never hold anything that could approve a team. Don't add a shared admin password or an unsigned admin route.
- The in-app guide (`src/ui/team/server-guide.ts`) and `team-server/README.md` give the same steps; change both together.

- **One owner per concern.**
  - Only `src/app/main.ts` touches browser storage (local storage, IndexedDB). Everything else takes a `KeyValueStorage`, a `StratRepository` or an `AssetStore`. That includes the theme (`Appearance`).
  - Only `src/app/http.ts` makes network requests. Everything else takes an `Http` function, so the team book is tested against the real worker in Node.
  - Only `src/app/app.ts` reads or changes the address. Views move between screens through `services.nav`.
  - Only `src/ui/dom.ts` creates elements, via `h()` and `s()`; the one exception is the canvas in `png.ts`.
  - Only `EditorState` changes a strat being edited. UI parts call its methods and listen to its topics.
- **Screens never import each other.** `src/ui/editor`, `src/ui/library` and `src/ui/team` stay apart.
- **Open for extension, closed for modification.** Each of these is a class plus an entry in a registry, and the structure test checks the entry exists:
  - A new kind of item: an `ItemKind` subclass in `KINDS` (`src/model/kinds.ts`), a `Painter` in `PAINTERS` (`src/ui/paint.ts`), and a sample in `tests/unit/kinds.test.ts`. Code asks `kindOf(item)` and never switches on `item.k`.
  - A new tool: a `Tool` subclass in `TOOLS` (`src/editor/tools.ts`). The board asks `activeTool(state)` and never checks which tool it is.
  - A new way to export: an `Exporter` subclass in `EXPORTERS` (`src/ui/editor/exporters.ts`).
  - A new screen: a `View` subclass, made by `App.viewFor`.
  - A new video site: a `VideoProvider` subclass in `VIDEO_PROVIDERS` (`src/model/video.ts`), with a sample in `tests/unit/video.test.ts`. Its `frameOrigins` go into the CSP's `frame-src` automatically.
  - A new place to keep strats: another `StratRepository`. The team book (`TeamBook`) is one; `Books` routes each strat to the team book or this browser, and nothing else needed to change.
- **Depend on interfaces.** Views get `Services` (repository, team, assets, appearance, nav, notify, pageUrl). `EditorState` gets a `StratRepository`. Codecs implement `StratCodec`. `TeamBook` gets a `KeyValueStorage`, an `Http` and the local `StratRepository`.
- **Small modules.**
  - Every file opens with a comment saying what it is for, and stays under 400 lines.
  - No `any`, no `@ts-ignore`, no `console`.

## Look

R6 Strats has its own look, so it's never mistaken for the other R6 tools (Callout Drill, the stats apps, the dissect report). They're dark, set in Barlow or IBM Plex, with amber, copper or cyan. This one is a coach's playbook:
- warm charcoal (the default) or warm paper, with a highlighter (`--hl`) for primary actions, the selection on the board and the logo, and a blue ink (`--accent`) for links and notices;
- Bricolage Grotesque for headings, Instrument Sans for text, JetBrains Mono for codes; all self-hosted;
- rounded controls, pills for choices that go together, a faint dot grid behind the page;
- dark by default, light at the person's choice: a switch on every screen (`ThemeToggle`, `src/ui/theme-toggle.ts`). `Appearance` (`src/model/appearance.ts`) owns the choice and keeps it in the storage `main.ts` gives it; `App` applies it as `data-theme` on `<html>`. The floor plan is always on a dark slate.

The page's colours are the variables at the top of `src/styles.css`: dark in `:root`, light in `:root[data-theme="light"]`. The colours SVG and the PNG export draw with are in `src/ui/theme.ts`, and must match. The structure test fails if a style file uses another R6 tool's fonts or signature colours.

## Built-in testing

```sh
npm test           # unit, contract and structure tests (Vitest, Node)
npm run coverage   # the same, with coverage floors (tools/coverage_floor.mjs)
npm run e2e        # build, then browser tests (Playwright; BROWSERS=chromium,firefox,webkit for all)
npm run bench      # geometry and comms benchmarks
npm run check      # build, coverage and browser tests: run before pushing
```

- **Unit tests** cover the DOM-free layers (data, model, editor, routes). The coverage floors are 92% of statements and lines, 85% of branches, 90% of functions, and 80% of each file's lines. A new module needs tests of its own.
- **Contract tests** hold every member of a family to the same questions: `kinds.test.ts` for item kinds, `tools.test.ts` for tools, `video.test.ts` for video providers.
- **The team book** is tested end to end in Node: `team-server.test.ts` runs the worker against SQLite (`tests/unit/d1.ts`), and `team.test.ts` runs two devices syncing through it, conflicts included. Use them for any change to syncing.
- **The structure test** enforces the rules above, and the security rules below.
- **Browser tests** (`tests/e2e`) cover the UI:
  - placing items and checking the comms
  - saving and reloading
  - share links
  - every floor image
  - exports
  - the CSP, with a text-injection attempt
  - videos playing in their sandboxed frame
  - importing a slide deck, a backup and a refused file
  - two browsers sharing a team book (the worker answers at a workers.dev address through `context.route`)
- **Behaviour goes in the DOM-free layers** wherever it can, so it's unit-tested. The UI only draws and forwards events.

## Efficiency

- `FloorIndex.of(floor)` builds the bounding boxes once per floor. Use it for every callout lookup; it's about 20× faster than testing every polygon (`npm run bench`).
- UI parts listen only to the `EditorState` topics they show:
  - a drag redraws one item (`moved`);
  - drawing a route redraws only the draft;
  - pointer-move readouts and resize redraws wait for the next animation frame.
- Autosave waits 400 ms after the last change, and saves immediately when the page is hidden or the view is closed.
- History snapshots are JSON strings, capped at 200.

## Safety and security

- **All untrusted input goes through `sanitize()`** in `src/model/validate.ts`. That covers local storage, share links, files, slide decks and the team book. It drops unknown fields, clamps numbers, cuts text to `LIMITS`, and recomputes anchors. Video links are read only through `Video.read()`: https only, no logins in the URL, at most 400 characters.
- **Readers cap size before doing any work.** Links are capped at 16,000 characters and 1 MB once inflated; strat files at 2 MB; backups at 20 MB; decks at 80 MB, with each part's size checked from the zip's headers before it's inflated (and the inflater never writes past it). The deck reader keeps only text and pictures, and finds elements with `indexOf` (`blocks()`), never with patterns that can backtrack.
- **Text is never markup.** There is no `innerHTML`, `outerHTML`, `insertAdjacentHTML`, `eval`, `new Function` or string timers anywhere. `h()` refuses string event handlers, `style`, and `javascript:` or `data:` URLs.
- **The built page has a strict CSP** (in `vite.config.ts`): no inline or eval, `object-src 'none'`, `base-uri 'none'`. It also sets `referrer: no-referrer`. Don't add inline scripts or styles.
- **Local-first, with one optional server.** Without a team book the app makes no requests at all. With one, `src/app/http.ts` talks only to the book's address: no cookies, no referrer, no cache, no redirects. The CSP's `connect-src` is exactly `'self' https://*.workers.dev`, and the structure test checks it.
- **The team book is end-to-end encrypted** (`src/model/team-crypto.ts`, the stats app's scheme). The server gets a hash of the team's name, proofs it can check but not reverse, the team key sealed under the PIN and the recovery code, and strats encrypted with AES-256-GCM bound to their ids. Its tests check that a dump of its database holds no name, PIN, key, token or strat text. Never send the server anything readable.
- **A teammate's save is never overwritten.** Saves carry the revision they're based on; the server refuses a stale one, and `TeamBook` keeps the edit as a copy in My strats instead. Keep it that way.
- **Frames come only from video players.** The CSP's `frame-src` is built from `VIDEO_PROVIDERS`. Players load in a sandboxed `<iframe>` (scripts, full screen, popups to their own site); they get the page's origin as referrer (YouTube refuses to play without it) and nothing more. Other links open with `rel="noopener noreferrer"`.
- **Pictures stay on the device.** Slide pictures go to IndexedDB (`AssetStore`) after being redrawn at most 1600 px wide; phases name them by id. Links and the team book never carry them.
- **Ids come from `crypto.getRandomValues`.** Ids read from input must match `[A-Za-z0-9_-]{1,40}`.
- **CI runs `npm audit --omit=dev --audit-level=moderate`.** Dependabot keeps npm and Actions current; major versions of the test and build tools are upgraded by hand (see `.github/dependabot.yml`). Dependencies are pinned to exact versions.
- **Never commit secrets.** Don't put people's names or emails in data or tests.

## Data

`src/data/maps.json` and `public/maps/` are generated by `tools/import_drill.py` and `tools/extract_sites.py` (see README). Don't edit them by hand.
