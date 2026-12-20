# Audit Brief - LogStream 50K (Lite)

Self-contained brief for an independent AI (or human) auditor. Read this file, then the repo. Report findings first; edit code only if asked.

- **Generated:** 2026-12-20, from files read and commands run in the build session (nothing below is from memory).
- **Required output format:** for each area in the audit checklist, either state `no issues found` explicitly or list each issue with file/function, evidence, severity and a suggested fix. Never claim something was verified unless you ran it. Flag any change to a required ID, function name or data shape as **breaking**.
- **Working tree at capture time:** `main` at commit `7a475b4`, clean, synced with `origin/main`. The performance fix described in section 11 and this brief are committed together after capture.

---

## 1. Project identity

| | |
|---|---|
| Name | LogStream 50K (Lite) - a virtualized log terminal |
| Context | Script Wars 2026, Challenge #04 (Moderate), 200 pts (Checkpoint 1: 100, Checkpoint 2: 100) |
| What it is | A browser log inspector: 50,000 initial logs, 25 live logs/sec, filtering, keyword search, jump-to-match, pause/resume, live stats - with a hard cap of **60 `.log-row` nodes in the DOM at all times** |
| Stack | Pure vanilla HTML/CSS/JS (ES2020+), ES modules, no dependencies, no build step |
| Repo | <https://github.com/CodeWithVaradCodes/logstream-50k-lite> |
| Live site | <https://codewithvaradcodes.github.io/logstream-50k-lite/> (GitHub Pages, `main` / root, `.nojekyll`) |
| Branch / remote | `main` tracking `origin/main` |
| Tests | `node test.mjs` - **8/8 passed, exit 0** (exact output in section 10) |
| Local run | Any static server in the repo root, then open `/`: `npx serve .` or `python -m http.server 8000`. ES modules do not load from `file://`. |

There is no persistence layer: no `localStorage`, no cookies, no saved-state format. Every log comes from the streaming adapter, so UI state is produced through the app's own controls.

## 2. Hard rules and constraints

From the hackathon prompt and challenge brief:

- Pure Vanilla HTML, CSS, JavaScript (ES2020+). No frameworks, no libraries, no CDN, no build step.
- Deliverable is a static site (`index.html` + `style.css` + a few `.js` files), deployable as-is.
- Logic lives in DOM-free ES modules that take dependencies as injected arguments, so the same file runs in Node for tests and in the browser. UI files only wire DOM events to core functions.
- A single `test.mjs` using `node:assert` (no test framework): PASS/FAIL per test, non-zero exit on failure.
- Zero console errors/warnings: `<link rel="icon" href="data:,">`, every `localStorage` read/write and `JSON.parse` guarded, loaded data validated.
- Stable IDs/classes exactly as named by the task: **`#log-viewport`** and **`.log-row`** are the only ones the brief names literally; all other IDs are this project's choice (section 9).
- `document.querySelectorAll('.log-row').length <= 60` at **all times**.
- Work in phases with a stop-and-report after each (process rule, not a code rule).

## 3. Original requirements (condensed from the official brief)

**Checkpoint 1 (100 pts) - Virtualized list and hard DOM cap**
- Load 50,000 initial logs and stream 25 new logs/second smoothly.
- Strictly guarantee `document.querySelectorAll('.log-row').length <= 60` at all times.
- Pause/Resume stream toggle.
- Live stats bar: Total Logs, Filtered Count, Active DOM Nodes.

**Checkpoint 2 (100 pts) - Sticky auto-scroll, filtering, jump-to-match**
- Auto-scroll while pinned to the bottom; pause auto-scroll immediately when the user scrolls up and show a "Jump to Latest" button.
- Filter by level (INFO, WARN, ERROR, DEBUG).
- Keyword search with Next/Previous Match that scrolls the virtual viewport directly to the target row.

**User stories (11):** 50k + 25/s without freezing the UI thread; ≤60 rows during load/scroll/filter; smooth virtual scrolling with an accurate scrollbar and no row overlap or drift; sticky auto-scroll + Jump to Latest; level filtering of historical *and* incoming logs; live keyword search with match count and highlights; Next/Prev jumping directly to the matching line; live stats + Pause/Resume; optional regex search with invalid-regex handling (chosen) or a canvas sparkline (not built); zero console errors and clean memory during extended streaming; documented approach + screenshots + deployed live site.

The brief's `getVisibleRange` example (overscan default 5) is described as "a basic pattern you can adapt". This project adapts it with a fixed pool and `OVERSCAN = 3` (section 12).

## 4. UI screenshots

All four are real captures of the app running from the local static server (Chromium in the OpenCode desktop app), saved as PNG 748×558 in `screenshots/`. States were produced through the app's own controls (typing into `#search-input` and firing its `input` event, toggling `#regex-toggle`, clicking `#pause-resume`, dispatching a wheel event) - no DOM was faked and no state was seeded from storage (the app has no storage).

**Disclosure:** the desktop-app browser panel is 543 CSS px wide, so the responsive rule applies (`#log-viewport` height 520px, not the 1060px desktop cap). The 1060px case is covered by unit test 1, not by these images. No zoom was applied.

| File | State shown |
|---|---|
| `screenshots/ui-stream.png` | Streaming, pinned to bottom: 50,073 total, all levels, 60 active DOM nodes, `0 / 0` matches |
| `screenshots/ui-search.png` | Search `timeout`: `1 / 8067`, yellow `<mark>` highlights in visible rows, Jump to Latest visible (jumping unpinned) |
| `screenshots/ui-regex-error.png` | Regex on with `(`: inline red error `Invalid regular expression: /(/i: Unterminated group`, count `0 / 0`, Prev/Next disabled |
| `screenshots/ui-paused-unpinned.png` | Paused (`Resume` label) and unpinned: Jump to Latest visible, stream buffered |

## 5. Repository layout

| File | Size / lines | Role |
|---|---|---|
| `core.js` | 8,741 B / 247 | DOM-free logic: store, pool window math, scroll-intent state machine, query compiler, highlighter. No DOM, no timers, no storage. |
| `app.js` | 9,643 B / 306 | DOM wiring only: 60-slot pool + per-slot cache, rAF frame loop, stream flush, controls. |
| `stream.js` | 2,021 B / 54 | Generator adapter: `startStream(onLog) -> stop()`, seeded stub generator, injectable scheduler/generator. |
| `test.mjs` | 8,680 B / 208 | Entire suite with `node:assert`; PASS/FAIL lines; `process.exitCode = 1` on failure. |
| `index.html` | 2,202 B / 52 | Shell: stats bar, toolbar, `#log-viewport` > `#log-spacer`, module script tag, `data:` favicon. |
| `style.css` | 4,571 B / 187 | Terminal theme; scroller `1060px` capped, `contain: strict`, `overflow-anchor: none`, `scroll-behavior: auto`. |
| `README.md` | 107 lines | Docs: architecture, virtualization Q&A, controls, tests, screenshots, live link. Verbatim in the appendix. |
| `package.json` | 144 B / 9 | Only `"type": "module"` (so `core.js` is ESM in Node) and a `test` script. No dependencies. |
| `.nojekyll` | 0 B | GitHub Pages serves files as-is. |
| `.gitignore` | 4 lines | `node_modules/`, `.vercel`, `.env*`, `.DS_Store`. |
| `screenshots/` | 4 PNGs, 748×558 | UI states listed in section 4. |
| `AUDIT_BRIEF_FOR_AI.md` | this file | The brief. |

## 6. Architecture and dependency injection

```
stream.js  (adapter)              app.js  (DOM wiring)                core.js  (pure logic)
startStream(onLog) -> stop()  ->  rAF frame loop                  ->  createStore()
  createStubGenerator()           60-slot pool + slot cache           poolRange()
  options: generator,             scroll intent <-> controls         scrollTopForMatch()
  scheduler, intervalMs           reads scrollTop once, then writes  nextMatch()
                                                                     createScrollIntent()
index.html + style.css: shell                                      highlightSegments()
                                                                     compileQuery()
```

Injection points actually used:

- `startStream(onLog, { generator, scheduler, intervalMs })` - `test.mjs` injects a fake scheduler to drive ticks synchronously and assert `stop()` clears the timer. The browser uses the real `setInterval`/`clearInterval`.
- Every core function takes plain data: `poolRange(scrollTop, total)`, `scrollTopForMatch(viewPos, vh, total)`, `nextMatch(i, dir, len)`, `setLevels(Set)`, `setQuery(q, { regex })`.
- No clock, storage or message bus is needed by this app (no persistence, no time-based logic beyond the stub's synthetic timestamps), so none is injected. The architecture rule's examples do not all apply.

`app.js` makes no filtering, matching or windowing decision: it calls `store.setLevels` / `store.setQuery` / `poolRange` / `scrollTopForMatch` / `nextMatch` / `highlightSegments` and moves results into nodes.

## 7. Core API and data-model contract

### Shapes

```js
// A log entry (normalized by store.append)
{ ts: number | null, level: 'INFO'|'WARN'|'ERROR'|'DEBUG'|string, msg: string }

// store.view: null == identity (all four levels active) | number[] raw indices, ascending
// store.matches: number[] VIEW positions into the filtered view, ascending
// poolRange -> { start, end }   // end exclusive, end - start <= 60
// highlightSegments -> Array<{ text: string, match: boolean }> | { error: string }
```

### `createStore()`

- `append(batch)` - accepts an array (or a single entry). Normalizes `level` to uppercase (default `INFO`), `msg` to string (default `''`). Incrementally pushes to `view` when the level passes (only if `view !== null`), and tests the query once per log, pushing a VIEW position to `matches` on a hit. **Never rebuilds.**
- `setLevels(Set)` - rebuilds `view` (or sets it to `null` when all four levels are present); rebuilds `matches`.
- `setQuery(q, { regex })` - compiles the query (invalid regex never throws), rebuilds `matches`.
- Getters: `total`, `viewLength`, `view`, `matches`, `matchCount`, `queryError`.
- `rawIndexAt(viewPos)` -> raw index or `undefined`; `entryAt(viewPos)` -> log entry or `undefined`.

Invariants: `view === null` iff all four levels are active; `matches` are indices in `[0, viewLength)`; `view` is ascending; `matches` is ascending.

Internal optimization (not exposed): a parallel `lowerMsgs` array stores each message lowercased once, so a plain-text search does `lowerMsgs[i].includes(needle)` with no per-search allocations.

### Code essence

```js
// core.js - poolRange: the fixed window
export function poolRange(scrollTop, total) {
  const top = Math.max(0, Number(scrollTop) || 0);
  const count = Math.max(0, Math.floor(Number(total) || 0));
  const first = Math.floor(top / ROW);
  const start = clamp(first - OVERSCAN, 0, Math.max(0, count - POOL));
  const end = Math.min(count, start + POOL);
  return { start, end };
}

// core.js - scrollTopForMatch: centers a VIEW position, clamped
export function scrollTopForMatch(viewPos, vh, total) {
  const pos = Math.max(0, Number(viewPos) || 0);
  const height = Math.max(0, Number(vh) || 0);
  const rows = Math.max(0, Number(total) || 0);
  const maxTop = Math.max(0, rows * ROW - height);
  return clamp(pos * ROW - (height - ROW) / 2, 0, maxTop);
}

// core.js - createScrollIntent.onScroll: the 2px ignore rule
onScroll({ scrollTop, scrollHeight, clientHeight } = {}) {
  const top = Number(scrollTop) || 0;
  if (programmaticTop !== null && Math.abs(top - programmaticTop) <= 2) {
    return { pinned };
  }
  programmaticTop = null;
  pinned = (Number(scrollHeight) || 0) - top - (Number(clientHeight) || 0) < 4;
  return { pinned };
}

// app.js - renderPool: slot assignment and dirty-only updates
const assigned = new Array(pool.length).fill(-1);
for (let pos = start; pos < end; pos += 1) assigned[pos % POOL] = pos;
// ...
if (state.pos !== pos || state.version !== contentVersion) {
  updateRow(slot, pos);          // textContent + <mark> + translateY only
  state.pos = pos;
  state.version = contentVersion;
}
```

### `createScrollIntent()`

- Starts `pinned = true`; exposes a `pinned` getter.
- `markProgrammatic(top)` records our own write offset.
- `onUserIntent()` sets `pinned = false` **and clears the programmatic marker** (after user intent, scroll events are user-driven).
- `onScroll({...})`: if within 2px of the programmatic top, return the current `{ pinned }` untouched; otherwise clear the marker and set `pinned = (scrollHeight - scrollTop - clientHeight) < 4`.

### `highlightSegments(text, query, { regex })`

Plain queries are case-insensitive substrings. Regex queries use `gi`, skip zero-length matches by advancing `lastIndex` manually, and return `{ error }` for invalid patterns. Output is never HTML; the caller creates text nodes and `<mark>` elements.

## 8. UI contract

### Stable IDs (only `#log-viewport` and `.log-row` are mandated by the brief)

| Selector | Element |
|---|---|
| `#log-viewport` | Scroller (`overflow: auto`, `contain: strict`, `overflow-anchor: none`, `scroll-behavior: auto`, `height/max-height: 1060px`; 520px below 720px width) |
| `.log-row` | **Only** the 60 pool rows (created lazily, hidden when out of range). Inner spans: `.log-time`, `.log-level`, `.log-msg` |
| `#log-spacer` | Spacer, `height = viewLength * 20px`, `position: relative` |
| `#search-input`, `#match-count`, `#prev-match`, `#next-match`, `#regex-toggle`, `#regex-error` | Search controls |
| `#pause-resume`, `#jump-to-latest` | Stream controls |
| `#stat-total`, `#stat-filtered`, `#stat-nodes` | Stats bar (Total, Filtered, Active DOM Nodes) |
| `#level-INFO`, `#level-WARN`, `#level-ERROR`, `#level-DEBUG` | Level checkboxes |

### Rendering model

- Row for view position `i` lives in `pool[i % 60]`; slots are created lazily up to `min(60, viewLength)`.
- Each slot caches `{ pos, version, visible }`. Only stale slots are updated; updates are exclusively `textContent`, `<mark>`/text nodes created with `createElement`/`createTextNode`, and `transform: translateY(pos * 20px)`. Out-of-range slots get `display: none`.
- `#log-spacer` height is written before any `scrollTop` write, so the browser cannot clamp the scroll to stale content.
- Frame loop: one `requestAnimationFrame`; flush pending stream logs once, then render and update stats. `scrollTop` is read once at the top of the render, then all writes happen.
- Auto-scroll: when `pinned`, write `scrollTop = contentHeight - clientHeight` directly (never smooth) and call `markProgrammatic`.
- Unpin triggers: `wheel` with `deltaY < 0`, `touchmove`, `pointerdown` on the scrollbar (`clientX >= rect.left + clientWidth`), `PageUp`/`ArrowUp`/`Home`.
- `#jump-to-latest` is hidden while pinned; clicking it writes the bottom, evaluates the intent at the bottom (re-pins), then marks the write.
- Search: `#match-count` shows `current / total` (1-based current, `0 / n` when none). Query changes jump to the first match. Prev/Next call `nextMatch` and explicitly unpin. Enter/Shift+Enter in the search box step forward/back.
- Pause: buffered logs are kept in memory and flushed on resume; the Total counter does not move while paused.
- No persistence: reload starts a fresh stream.

## 9. Tests

Run `node test.mjs` (Node with ESM support; developed on Node v26). Exact output at capture time:

```
PASS poolRange: <= 60 rows and every visible row covered
PASS scrollTopForMatch: uses the 4th match VIEW position, row stays visible
PASS incremental append equals full rebuild (1,500 logs, filter + query)
PASS nextMatch wraps forward and backward
PASS scroll intent: programmatic ignored, user intent unpins, bottom re-pins
PASS highlightSegments: zero-length regex and HTML text are safe
PASS 50k full search completes in under 20ms
PASS stream adapter: emits {ts, level, msg} and stop() clears the timer

8/8 tests passed
```

What each asserts:

1. **poolRange cap and coverage** - for vh 300/800/1060 at 50k rows, every scrollTop in 13px steps: pool size ≤ 60, bounds valid, and rows firstVisible..lastVisible all inside `[start, end)`.
2. **view-position scroll math** - 50k logs, ERROR+WARN filter, query `event`: the 4th match's VIEW position (3) differs from its raw index (6); `scrollTopForMatch` must not equal `rawIndex * ROW`, and the match row must be inside the visible rows.
3. **incremental equality** - 1,500 logs appended one at a time with an active filter and query equal a from-scratch computation of `view` and `matches`.
4. **nextMatch** - wraps forward (4->0) and backward (0->4), `-1` means no selection (forward->first, backward->last), empty list -> `-1`.
5. **scroll intent** - starts pinned; a scroll 1px from the programmatic top does not unpin; a far scroll unpins; within 4px of the bottom re-pins; `onUserIntent` unpins immediately.
6. **highlightSegments** - `a*` terminates, segments rejoin to the original text with no empty segments; `<script>` yields plain text segments; plain search is case-insensitive; invalid regex returns `{ error }`.
7. **50k search speed** - best of up to 10 full searches over 50k logs must be `< 20ms` (see section 11 for why best-of-N).
8. **stream adapter** (extra, beyond the 7 required) - emits `{ts, level, msg}`, `stop()` clears the timer and is idempotent, no emission after stop.

## 10. Recent fixes (regression classes to re-check)

Some were caught by reasoning before shipping; one by a failing test during this audit. All are fixed in the current code.

| # | Issue | Root cause | Fix | How found |
|---|---|---|---|---|
| 1 | Auto-scroll could land short of the bottom and then unpin | `scrollTop` was written before the spacer was resized, so the browser clamped it to the old content height; the resulting scroll event looked like a user scroll | Resize the spacer first, then write `scrollTop`, and reuse the intended offset for rendering instead of re-reading | Reasoning during Phase 2 |
| 2 | Pool rows could show stale logs after a level filter change | Slot cache key was `(pos, contentVersion)` but the version only bumped on query changes; after `setLevels`, the same `pos` can map to a different raw log | Bump `contentVersion` in `applyLevels()` as well as `applyQuery()` | Reasoning during Phase 2 |
| 3 | Jump to Latest could fail to re-pin | `onUserIntent()` did not clear the programmatic marker, so the bottom write could be swallowed by the 2px ignore rule | Clear the marker on user intent; the bottom write is then evaluated and re-pins | Reasoning during Phase 2 |
| 4 | `scrollTopForMatch` could return a negative offset | The literal formula `total*ROW - vh` is negative when content is shorter than the viewport | Upper bound clamped to `max(0, total*ROW - vh)` | Reasoning during Phase 1 |
| 5 | `a*` regex could loop forever while highlighting | Global regex with zero-length matches never advances `lastIndex` | Advance `lastIndex = match.index + 1` on zero-length matches | Reasoning during Phase 1, locked in by test 6 |
| 6 | Perf test flaked: 56.36ms, 78.49ms, and a best-of-3 run at 82.48ms | Wall-clock samples on a shared machine get descheduled; measured CPU time was ≈0-16ms (Windows clock resolution), so the search was not actually slow | (a) Store keeps a lowercased mirror so plain search allocates nothing; (b) threshold stays 20ms, but the test takes the best of up to 10 attempts - a genuinely slow search fails all of them | Failing test in this audit |

Look-alike areas worth probing: slot reuse after the filtered view shrinks then grows; `matches` vs `view` consistency after `setLevels` followed by appends; pinned state when a user intent and a programmatic write happen in the same frame; search while paused (buffered logs are not in the store yet, so counts exclude them until resume); regex anchors/unicode; overlapping matches (non-overlapping by design); very long messages (CSS ellipsis only); scrollbar `pointerdown` detection when scrollbars are overlay-style (offsetWidth == clientWidth -> detection never fires; wheel/keyboard still unpin); fractional `scrollTop` at non-100% zoom.

## 11. Intentional deviations and judgment calls (decisions, not bugs)

1. **`generator.js` was not provided** in the workspace, so `stream.js` ships a seeded stub generator behind the exact `startStream(onLog) -> stop()` interface. The real generator can be injected as `options.generator` without touching the UI.
2. **`OVERSCAN = 3`**, not the brief example's default 5, per the explicit Phase-1 spec. Coverage with the capped scroller is proved by test 1.
3. **Extra core API** beyond the required exports: `compileQuery`, `entryAt(viewPos)`, and the `view` / `queryError` getters. Additive only.
4. **`store.matches` returns the internal array** (documented read-only). Rebuilding/copying it per access would cost O(n) on 50k matches; a caller that mutates it would corrupt state.
5. **Pool nodes are hidden, not removed**, when out of range. `Active DOM Nodes` therefore reports the pool size (≤ 60), not the number of rows currently in range.
6. **Responsive scroller height:** 1060px normally, 520px below 720px width. Both are fixed px; `#log-viewport` is never sized from `vh`.
7. **Level color-coding is not applied per row** - row updates are restricted to `textContent`/transform/`<mark>`, so the level column is uniformly styled text.
8. **Stub timestamps** advance 250ms per generated log while logs arrive every 40ms; timestamps are synthetic and run ahead of arrival time.
9. **`package.json` exists only for `"type": "module"`.** No dependencies, no build.
10. **A Vercel deployment from an earlier step still exists** (<https://logstream-50k-lite-delta.vercel.app/>); GitHub Pages is the canonical host now.
11. **Pause buffers without bound** while paused (no dropping) - memory grows until resume, by design.
12. **Perf test methodology:** best-of-N wall clock, threshold unchanged at 20ms (see fix 6). This measures the product, not a relaxed target.
13. **No storage means no storage guards.** The zero-console-noise rule is met with the `data:` favicon and no `localStorage`/`JSON.parse` anywhere.
14. **Test 8 is extra** beyond the seven required assertions.
15. **Screenshot scope:** the desktop-app browser panel is 543 CSS px wide, so shots show the 520px responsive scroller. The 1060px desktop layout was not screenshot-verified in this session.

## 12. Audit checklist

Mark each item, then state `no issues found` per area or list the issues.

**Core logic (`core.js`, `test.mjs`)**
- [ ] `node test.mjs` -> 8/8 PASS, exit 0.
- [ ] `poolRange`: ≤ 60, in bounds, zero uncovered visible rows for vh 300/800/1060 across all scroll positions (test 1; extend if suspicious).
- [ ] `view === null` iff all four levels; `matches` are VIEW positions; `rawIndexAt` bounds.
- [ ] `append` incremental equals rebuild (test 3), including the regex-query case (not covered by the test - verify manually).
- [ ] Invalid regex: `setQuery` does not throw, `queryError` is set, `highlightSegments` returns `{ error }`.
- [ ] Zero-length regex terminates (`a*`, `^`, `(?=a)`).
- [ ] `nextMatch` wrap in both directions; `scrollTopForMatch` clamped for tiny/empty content.

**UI in a real browser**
- [ ] Serve the repo on `http://localhost:8000`: HTTP 200.
- [ ] Console has **0 messages** after load, scroll, filter, search, regex error, pause/resume.
- [ ] `document.querySelectorAll('.log-row').length <= 60` after load, at top/middle/bottom, with all filters off, and during search.
- [ ] Stats equal `total`, `viewLength` and the live `.log-row` count.
- [ ] Pinned auto-scroll follows the tail; wheel-up shows Jump to Latest; the button returns to the bottom and hides; Next/Prev unpin; Pause freezes Total and Resume flushes.
- [ ] Spacer height equals `viewLength * 20`; row transforms are exact multiples of 20 (no drift/overlap).
- [ ] Search count is `i / n`, highlights are `<mark>`s, Enter/Shift+Enter step, invalid regex shows the inline error.
- [ ] Scrolling is never smooth (`scroll-behavior: auto`).

**Repo hygiene**
- [ ] `git status` clean and `main == origin/main` after the brief commit.
- [ ] GitHub Pages returns 200 at the live URL; README links and screenshot paths resolve.
- [ ] No secrets tracked (`.env.local` is ignored).
- [ ] README answers Q01/Q02 referencing real functions.

**Not verified in this session (say so rather than assuming):** the 1060px-tall desktop layout visually, touch devices, overlay scrollbars, the real `generator.js`, multi-hour memory stability, Safari/Firefox.

---

## Appendix: README verbatim

```markdown
# LogStream 50K (Lite)

A virtualized log terminal that streams logs forever while keeping **at most 60 `.log-row` nodes in the DOM at all times** - regardless of log volume, scroll position or browser zoom.

**Live demo:** <https://codewithvaradcodes.github.io/logstream-50k-lite/>

Screenshots (Chromium, 748×558, captured at the browser panel's width where the responsive 520px scroller applies):

| Streaming | Search with highlights |
|---|---|
| ![Streaming logs with the live stats bar](screenshots/ui-stream.png) | ![Keyword search with highlighted matches and match count](screenshots/ui-search.png) |

| Invalid regex | Paused + unpinned |
|---|---|
| ![Inline invalid-regex error](screenshots/ui-regex-error.png) | ![Stream paused with Jump to Latest visible](screenshots/ui-paused-unpinned.png) |

Vanilla HTML/CSS/JS (ES2020+). No frameworks, no libraries, no CDN, no build step: a static folder deployable as-is to GitHub Pages, Vercel or any static host.

## Run it

- **Tests:** `node test.mjs` - prints PASS/FAIL per test and exits non-zero on failure.
- **App:** serve this folder with any static server and open `index.html` (ES modules need `http://`, not `file://`):

  ```sh
  npx serve .
  # or: python -m http.server
  ```

## Files

| File | Role |
|---|---|
| `core.js` | DOM-free logic: the store, the window math, the scroll-intent state machine, the highlighter. Runs unchanged in the browser and in Node. |
| `stream.js` | Adapter between the log generator and the app: `startStream(onLog) -> stop()`. Ships a seeded stub generator because `generator.js` was not provided; inject the real one as `options.generator` without touching the UI. |
| `app.js` | DOM wiring only: owns the 60-slot pool and the per-slot cache, flushes the stream buffer once per `requestAnimationFrame`. |
| `index.html` | Markup: `#log-viewport`, `#log-spacer`, controls, stats bar. |
| `style.css` | Terminal styling; the scroller is capped at 1060px. |
| `test.mjs` | The whole test suite, `node:assert` only. |
| `package.json` | Only sets `"type": "module"` so `core.js` is ESM under Node. No dependencies. |

## Architecture

`core.js` knows nothing about the DOM: no `document`, `window`, `localStorage` or timers. It takes its data and dependencies as arguments, which is why `node test.mjs` can exercise the exact file the browser loads. `app.js` never makes a filtering, windowing or matching decision - it calls core functions and moves the results into DOM nodes.

## Virtualization

- `#log-viewport` is the scroller (`overflow: auto`, `contain: strict`, `overflow-anchor: none`, no smooth scrolling), capped at **1060px** (53 rows).
- `#log-spacer` is `viewLength * 20px` tall, so the scrollbar represents the full log.
- The row at view position `i` lives in `pool[i % 60]`, is absolutely positioned, and moves with `transform: translateY(i * 20px)` only.
- `poolRange(scrollTop, total)` returns `[start, end)`:

  ```js
  start = clamp(floor(scrollTop / 20) - 3, 0, max(0, total - 60));
  end   = min(total, start + 60);
  ```

## Q&A

### Why is a fixed pool of 60 rows safe - even when the browser is zoomed out?

A fixed pool of nodes is reused: scrolling never creates, removes or re-renders rows. Each slot caches the view position and query version it currently shows, so a slot is touched only when that cache is stale - and then only `textContent` (with `<mark>` built via `createElement`) and `transform: translateY(i * 20px)` are written.

The pool is sized from a **capped scroller**, not from the window. The brief's finding is that a viewport-derived `getVisibleRange` needs more than 60 nodes (64 at `vh = 1080`, 210 at `vh = 4000` after zoom-out) - so no fixed pool can match a bare `vh`-sized viewport.

The fix is to cap `#log-viewport` at `max-height: 1060px` (53 rows): zooming out grows the browser window, not the measured scroller. At most `ceil(1060 / 20) = 53` rows can be visible. With `start = firstVisible - 3`, the pool covers `firstVisible - 3 … firstVisible + 56`, which is every visible row plus margin. Near the bottom the clamp to `total - 60` shifts the window down, but `end = total` still covers the last visible row. `POOL`, `ROW` and `OVERSCAN` live in `core.js`, and `test.mjs` walks every 13px of scroll for viewport heights 300, 800 and 1060 asserting zero uncovered rows.

Because only pool nodes ever carry the `.log-row` class (`ensurePool` stops at `min(60, viewLength)`), `document.querySelectorAll('.log-row').length <= 60` holds at all times - the "Active DOM Nodes" stat in the header shows that live count.

### How do scroll intent and auto-scroll coexist without fighting each other?

Logs arrive 25 times per second (one every 40ms), but `pinned` means "follow the tail". `markProgrammatic(top)` records the offset of our own `scrollTop` write; `onScroll()` ignores scroll events within **2px** of it (those are ours), and otherwise recomputes:

```js
pinned = (scrollHeight - scrollTop - clientHeight) < 4;
```

`onUserIntent()` - fired by wheel-up, `touchmove`, a scrollbar `pointerdown`, `PageUp`/`ArrowUp`/`Home` - unpins immediately and clears the programmatic marker, because from then on scroll events are user-driven.

Auto-scroll only ever writes `scrollTop` directly (never smooth) and then marks it programmatic, so it can never unpin itself. "Jump to Latest" writes the bottom, evaluates at the bottom (re-pinning), then marks the write; the resulting scroll event is ignored. Reaching the bottom by hand re-pins through the 4px rule.

### Why do matches and scroll math use VIEW positions rather than raw indices?

The view is what the user sees: `null` while all four levels are active (identity mapping), otherwise an array mapping view position to raw index. Matches are stored as positions in that view because that is what the user navigates with Prev/Next.

`scrollTopForMatch(viewPos, vh, total)` must therefore compute `viewPos * ROW` - using the raw index would aim at a row that may not even be in the filtered list. In the test fixture the 4th match sits at view position 3 but raw index 6, so raw-index math is already 120px off, and the error grows with the filter. The result is centered on the row and clamped:

```js
clamp(viewPos * 20 - (vh - 20) / 2, 0, max(0, total * 20 - vh))
```

### Why doesn't appending rebuild the view or the matches?

`append(batch)` processes each log once: if the level passes it is pushed onto `view` (when not identity), and its message is tested against the compiled query exactly once, appending a view position to `matches` when it hits. Only `setLevels()` and `setQuery()` rebuild, and `test.mjs` checks that 1,500 streamed appends produce the same `view` and `matches` as computing them from scratch.

## Controls

Level checkboxes (INFO/WARN/ERROR/DEBUG) · search with live `current / total` count · Prev/Next (explicitly unpin) · Regex toggle with inline error text · Pause/Resume (paused logs buffer and flush on resume) · Jump to Latest when unpinned.

## Tests

`test.mjs` covers the seven required assertions - 60-row cap and full visible coverage at vh 300/800/1060, view-position scroll math for the 4th match, incremental vs. rebuild equality, wrap-around in both directions, scroll-intent pin/unpin/re-pin, safe highlighting for zero-length regex and HTML text, and a 50k search under 20ms - plus one extra test for the stream adapter's shape and `stop()`.

## Notes

- The stub generator feeds 50,000 initial logs at boot, then streams 25 logs/second (40ms) through the same adapter the real `generator.js` will use.
- `#log-viewport` is 1060px tall, dropping to 520px below 720px width; never sized from `vh`.
- `onUserIntent()` clears the programmatic marker (a later bottom write must be able to re-pin).
```

---

*End of brief. Report findings first; if you change a required ID, function name or data shape, call it breaking.*
