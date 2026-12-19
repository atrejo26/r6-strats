# R6 Strats: rules for working in this repo

The same rules as the stats app: object-oriented, SOLID, built-in testing, efficient, safe. Most of them are enforced by `tests/unit/structure.test.ts`, which fails with what to change. Don't weaken a rule there to get a change through. If a rule is wrong, change it on purpose and update this file too.

## Structure

The layers only import downward. A layer may import itself and the layers before it:

| Layer | What it holds | May use the browser? |
|---|---|---|
| `src/data` | map data (generated `maps.json`) and the operator/utility catalog | no |
| `src/model` | strats, item kinds, geometry, validation, codecs, comms text, storage interface | no |
| `src/editor` | `EditorState` (the one owner of editor state), tools, keys, viewport | no |
| `src/ui` | everything that touches the DOM: `View`s, `Component`s, painters, PNG, dialogs | yes |
| `src/app` | routes (DOM-free), the `App` shell, `main.ts` | yes |

- **One owner per concern.**
  - Only `src/app/main.ts` touches browser storage. Everything else takes a `KeyValueStorage` or a `StratRepository`.
  - Only `src/app/app.ts` reads or changes the address. Views move between screens through `services.nav`.
  - Only `src/ui/dom.ts` creates elements, via `h()` and `s()`; the one exception is the canvas in `png.ts`.
  - Only `EditorState` changes a strat being edited. UI parts call its methods and listen to its topics.
- **Screens never import each other.** `src/ui/editor` and `src/ui/library` stay apart.
- **Open for extension, closed for modification.** Each of these is a class plus an entry in a registry, and the structure test checks the entry exists:
  - A new kind of item: an `ItemKind` subclass in `KINDS` (`src/model/kinds.ts`), a `Painter` in `PAINTERS` (`src/ui/paint.ts`), and a sample in `tests/unit/kinds.test.ts`. Code asks `kindOf(item)` and never switches on `item.k`.
  - A new tool: a `Tool` subclass in `TOOLS` (`src/editor/tools.ts`). The board asks `activeTool(state)` and never checks which tool it is.
  - A new way to export: an `Exporter` subclass in `EXPORTERS` (`src/ui/editor/exporters.ts`).
  - A new screen: a `View` subclass, made by `App.viewFor`.
  - A new place to keep strats, such as a sync server: another `StratRepository`. Nothing else changes.
- **Depend on interfaces.** Views get `Services` (repository, nav, notify, pageUrl). `EditorState` gets a `StratRepository`. Codecs implement `StratCodec`.
- **Small modules.**
  - Every file opens with a comment saying what it is for, and stays under 400 lines.
  - No `any`, no `@ts-ignore`, no `console`.

## Built-in testing

```sh
npm test           # unit, contract and structure tests (Vitest, Node)
npm run coverage   # the same, with coverage floors (tools/coverage_floor.mjs)
npm run e2e        # build, then browser tests (Playwright; BROWSERS=chromium,firefox,webkit for all)
npm run bench      # geometry and comms benchmarks
npm run check      # build, coverage and browser tests: run before pushing
```

- **Unit tests** cover the DOM-free layers (data, model, editor, routes). The coverage floors are 92% of statements and lines, 85% of branches, 90% of functions, and 80% of each file's lines. A new module needs tests of its own.
- **Contract tests** hold every member of a family to the same questions: `kinds.test.ts` for item kinds, `tools.test.ts` for tools.
- **The structure test** enforces the rules above, and the security rules below.
- **Browser tests** (`tests/e2e`) cover the UI:
  - placing items and checking the comms
  - saving and reloading
  - share links
  - every floor image
  - exports
  - the CSP, with a text-injection attempt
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

- **All untrusted input goes through `sanitize()`** in `src/model/validate.ts`. That covers local storage, share links, files, and anything a future server sends. It drops unknown fields, clamps numbers, cuts text to `LIMITS`, and recomputes anchors.
- **Codecs cap size before doing any work.** Links are capped at 16,000 characters and 1 MB once inflated; files at 2 MB.
- **Text is never markup.** There is no `innerHTML`, `outerHTML`, `insertAdjacentHTML`, `eval`, `new Function` or string timers anywhere. `h()` refuses string event handlers, `style`, and `javascript:` or `data:` URLs.
- **The built page has a strict CSP** (in `vite.config.ts`): no inline or eval, `object-src 'none'`, `base-uri 'none'`. It also sets `referrer: no-referrer`. Don't add inline scripts or styles.
- **No network requests.** The app is local-first. Adding sync needs a design, a CSP change, and the structure test updated.
- **Ids come from `crypto.getRandomValues`.** Ids read from input must match `[A-Za-z0-9_-]{1,40}`.
- **CI runs `npm audit --omit=dev --audit-level=moderate`.** Dependabot keeps npm and Actions current. Dependencies are pinned to exact versions.
- **Never commit secrets.** Don't put people's names or emails in data or tests.

## Data

`src/data/maps.json` and `public/maps/` are generated by `tools/import_drill.py` and `tools/extract_sites.py` (see README). Don't edit them by hand.
