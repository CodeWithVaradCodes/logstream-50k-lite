# Audit Brief - LogStream 50K (Lite)

Self-contained brief for an independent AI (or human) auditor. Read this file, then the repo. Report findings first; edit code only if asked.

- **Generated:** 2026-12-20, from files read and commands run in the build session (nothing below is from memory).
- **Required output format:** for each area in the audit checklist, either state `no issues found` explicitly or list each issue with file/function, evidence, severity and a suggested fix. Never claim something was verified unless you ran it. Flag any change to a required ID, function name or data shape as **breaking**.
- **Tested code state:** recorded in `VERIFICATION.md` with the exact commit hash, test output and screenshot hashes (the final commit is tagged `audit-verified`). The state described here includes the fixes from the review rounds: bounded retention, row-cache invalidation on eviction, match re-anchoring across eviction, retention-limit validation, richer performance measurements, the final three-card UI and the extra regex/retention tests.
- **Status of the real generator:** still not integrated - `generator.js` is not present in this workspace. Treat that requirement as **pending**, not complete (section 12).

---

## 1. Project identity

| | |
|---|---|
| Name | LogStream 50K (Lite) - a virtualized log terminal |
| Context | Script Wars 2026, Challenge #04 (Moderate), 200 pts (Checkpoint 1: 100, Checkpoint 2: 100) |
| What it is | A browser log inspector: 50,000 initial logs, 25 live logs/sec, filtering, keyword search, jump-to-match, pause/resume, live stats - with a hard cap of **60 `.log-row` nodes in the DOM at all times** and a bounded in-memory history |
| Stack | Pure vanilla HTML/CSS/JS (ES2020+), ES modules, no dependencies, no build step |
| Repo | <https://github.com/CodeWithVaradCodes/logstream-50k-lite> |
| Live site | <https://codewithvaradcodes.github.io/logstream-50k-lite/> (GitHub Pages, `main` / root, `.nojekyll`) |
| Branch / remote | `main` tracking `origin/main` |
| Tests | `node test.mjs` - **15/15 passed, exit 0** (section 9) |
| Local run | Any static server in the repo root, then open `/`: `npx serve .` or `python -m http.server 8000`. ES modules do not load from `file://`. |

There is no persistence layer: no `localStorage`, no cookies, no saved-state format. Every log comes from the streaming adapter, so UI state is produced through the app's own controls.

## 2. Hard rules and constraints

From the hackathon prompt and challenge brief:

- Pure Vanilla HTML, CSS, JavaScript (ES2020+). No frameworks, no libraries, no CDN, no build step.
- Deliverable is a static site (`index.html` + `style.css` + a few `.js` files), deployable as-is.
- Logic lives in DOM-free ES modules that take dependencies as injected arguments, so the same file runs in Node for tests and in the browser. UI files only wire DOM events to core functions.
- A single `test.mjs` using `node:assert` (no test framework): PASS/FAIL per test, non-zero exit on failure.
- Zero console errors/warnings: `<link rel="icon" href="data:,">`, every `localStorage` read/write and `JSON.parse` guarded, loaded data validated.
- Stable IDs/classes exactly as named by the task: **`#log-viewport`** and **`.log-row`** are the only ones the brief names literally; all other IDs are this project's choice (section 8).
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

All five are real captures of the app running from the local static server (Chromium in the OpenCode desktop app), saved as PNG 748×558 in `screenshots/` (SHA-256 hashes are in `VERIFICATION.md`). States were produced through the app's own controls (typing into `#search-input` and firing its `input` event, toggling `#regex-toggle`, clicking `#pause-resume`, dispatching a wheel event) - no DOM was faked and no state was seeded from storage (the app has no storage).

**Disclosure:** the desktop-app browser panel is 543 CSS px wide, so the responsive rule applies (`#log-viewport` height 520px, not the 1060px desktop cap). The 1060px case was verified in the browser by forcing the height: 53 visible rows, 53 covered, 60 nodes, at top/middle/bottom. A visual 1060px capture was attempted but tiled (a known element-capture artifact) and was discarded - the numeric check stands, the visual check does not. The desktop reference shot is captured at 0.5 page zoom with a forced three-column stats grid (the panel is narrower than the 900px breakpoint); it represents the wide layout but is not a native wide-window capture.

| File | State shown |
|---|---|
| `screenshots/ui-stream.png` | Streaming, pinned to bottom; the page is scrolled to the toolbar so controls and rows are visible; 60 DOM nodes |
| `screenshots/ui-search.png` | Search `timeout`: `1 / 7913`, yellow `<mark>` highlights, Jump to Latest visible (jumping unpinned) |
| `screenshots/ui-regex-error.png` | Regex on with `(`: inline red error `Invalid regular expression: /(/i: Unterminated group`, count `0 / 0`, Prev/Next disabled |
| `screenshots/ui-paused-unpinned.png` | Paused (`Resume` label) and unpinned: Jump to Latest visible, stream buffered |
| `screenshots/ui-desktop.png` | Full layout at 0.5 zoom with the stats grid forced to three columns: three stat cards, Live Tail badge, grouped toolbar, Log Output panel |

## 5. Repository layout

| File | Size / lines | Role |
|---|---|---|
| `core.js` | 11,087 B / 306 | DOM-free logic: store with retention, pool window math, scroll-intent state machine, query compiler, highlighter, match reconciliation. No DOM, no timers, no storage. |
| `app.js` | 10,892 B / 328 | DOM wiring only: 60-slot pool + per-slot cache, rAF frame loop, stream flush, bounded pause buffer, controls. |
| `stream.js` | 2,021 B / 54 | Generator adapter: `startStream(onLog) -> stop()`, seeded stub generator, injectable scheduler/generator. |
| `test.mjs` | 17,573 B / 401 | Entire suite with `node:assert`; PASS/FAIL lines; `process.exitCode = 1` on failure. |
| `index.html` | 4,093 B / 91 | Shell: header with Live Tail badge, three stat cards, grouped toolbar, `#log-viewport` > `#log-spacer`, module script, `data:` favicon. |
| `style.css` | 8,385 B / 358 | Dark terminal theme; scroller 1060px capped, `contain: strict`, `overflow-anchor: none`, `scroll-behavior: auto`. |
| `README.md` | 9,352 B / 119 | Docs: architecture, virtualization Q&A, retention, controls, tests, screenshots, live link. Verbatim in the appendix. |
| `package.json` | 144 B / 9 | Only `"type": "module"` (so `core.js` is ESM in Node) and a `test` script. No dependencies. |
| `.nojekyll` | 0 B | GitHub Pages serves files as-is. |
| `.gitignore` | 4 lines | `node_modules/`, `.vercel`, `.env*`, `.DS_Store`. |
| `screenshots/` | 4 PNGs, 748×558 | UI states listed in section 4. |
| `AUDIT_BRIEF_FOR_AI.md` | this file | The brief. |
| `VERIFICATION.md` | record | Final tested commit hash, full test output, screenshot hashes, browser check results. |

## 6. Architecture and dependency injection

```
stream.js  (adapter)              app.js  (DOM wiring)                core.js  (pure logic)
startStream(onLog) -> stop()  ->  rAF frame loop                  ->  createStore({ retainLimit })
  createStubGenerator()           60-slot pool + slot cache           trim() / poolRange()
  options: generator,             scroll intent <-> controls         scrollTopForMatch()
  scheduler, intervalMs           reads scrollTop once, then writes  nextMatch()
                                                                     createScrollIntent()
index.html + style.css: shell                                      highlightSegments()
                                                                     compileQuery()
```

Injection points actually used:

- `startStream(onLog, { generator, scheduler, intervalMs })` - `test.mjs` injects a fake scheduler to drive ticks synchronously, and a fake generator to prove payload pass-through. The browser uses real timers.
- `createStore({ retainLimit })` - default 250,000; the browser override is `?retain=N`.
- Every other core function takes plain data: `poolRange(scrollTop, total)`, `scrollTopForMatch(viewPos, vh, total)`, `nextMatch(i, dir, len)`, `setLevels(Set)`, `setQuery(q, { regex })`.

No clock, storage or message bus is needed by this app (no persistence, no time-based logic beyond the stub's synthetic timestamps), so none is injected. The architecture rule's examples do not all apply.

`app.js` makes no filtering, matching or windowing decision: it calls `store.setLevels` / `store.setQuery` / `poolRange` / `scrollTopForMatch` / `nextMatch` / `highlightSegments` and moves results into nodes.

## 7. Core API and data-model contract

### Shapes

```js
// A log entry (normalized by store.append)
{ ts: number | null, level: 'INFO'|'WARN'|'ERROR'|'DEBUG'|string, msg: string }

// store.view: null == identity (all four levels active) | number[] absolute raw indices, ascending
// store.matches: number[] VIEW positions into the filtered view, ascending
// poolRange -> { start, end }   // end exclusive, end - start <= 60
// highlightSegments -> Array<{ text: string, match: boolean }> | { error: string }
```

### `createStore({ retainLimit = DEFAULT_RETAIN_LIMIT } = {})`

- `append(batch)` - accepts an array (or a single entry). Normalizes `level` to uppercase (default `INFO`), `msg` to string (default `''`). Incrementally pushes to `view` when the level passes (only if `view !== null`), tests the query once per log and pushes a VIEW position to `matches` on a hit, then calls `trim()`. **Never rebuilds except on trim.**
- `setLevels(Set)` - rebuilds `view` (or `null` when all four levels are present); rebuilds `matches`.
- `setQuery(q, { regex })` - compiles the query (invalid regex never throws), rebuilds `matches`.
- Getters: `total` (**every log received**), `retained` (logs still in memory), `dropped`, `retainLimit`, `generation` (bumps when a view position may show different content: retention trim, level change, query change), `viewLength`, `view`, `matches`, `matchCount`, `queryError`.
- `rawIndexAt(viewPos)` -> **absolute** raw index or `undefined`; `entryAt(viewPos)` -> log entry or `undefined`.
- `reconcileMatch(store, selectedRaw)` (exported helper) -> the VIEW position of the record with that absolute raw index after a rebuild, or `-1` when it was evicted. `app.js` uses it to re-anchor the current match.

`retainLimit` normalization: `null`, `NaN`, `Infinity` and `-Infinity` fall back to `DEFAULT_RETAIN_LIMIT`; finite numbers are floored with a minimum of 1 (so `0` means one retained log).

Retention: once `logs.length > retainLimit`, `trim()` splices the oldest entries, advances `dropped`, then rebuilds `view` and `matches` once. Raw indices are absolute (`dropped + array position`), so they stay stable across eviction. Trimming is rare (every `retainLimit - previous` appends), so the rebuild cost is amortized. Default limit: 250,000 logs.

Invariants: `view === null` iff all four levels are active; `matches` are indices in `[0, viewLength)`; `view` is ascending; `matches` is ascending; `retained <= total`; `viewLength <= retained`.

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

// core.js - trim: bounded memory, absolute indices
function trim() {
  const excess = logs.length - limit;
  if (!(excess > 0)) return;
  logs.splice(0, excess);
  lowerMsgs.splice(0, excess);
  dropped += excess;
  rebuildView();
  rebuildMatches();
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
- `pin()` sets `pinned = true` and clears the marker (explicit tail request from Jump to Latest).
- `onScroll({...})`: if within 2px of the programmatic top, return the current `{ pinned }` untouched; otherwise clear the marker and set `pinned = (scrollHeight - scrollTop - clientHeight) < 4`.

### `highlightSegments(text, query, { regex })`

Plain queries are case-insensitive substrings. Regex queries use `gi`, skip zero-length matches by advancing `lastIndex` manually, and return `{ error }` for invalid patterns. Output is never HTML; the caller creates text nodes and `<mark>` elements.

## 8. UI contract

### Stable IDs (only `#log-viewport` and `.log-row` are mandated by the brief)

| Selector | Element |
|---|---|
| `#log-viewport` | Scroller (`overflow: auto`, `contain: strict`, `overflow-anchor: none`, `scroll-behavior: auto`, `height/max-height: 1060px`; 520px below 720px width) |
| `.log-row` | **Only** the 60 pool rows (lazy, hidden when out of range). Inner spans: `.log-time`, `.log-level`, `.log-msg` |
| `#log-spacer` | Spacer, `height = viewLength * 20px`, `position: relative` |
| `#search-input`, `#match-count`, `#prev-match`, `#next-match`, `#regex-toggle`, `#regex-error` | Search controls |
| `#pause-resume`, `#jump-to-latest` | Stream controls |
| `#stat-total`, `#stat-filtered`, `#stat-nodes` | Stat cards (Total, Filtered, DOM Rows). `#stat-nodes` is the live `.log-row` count, displayed as `60 / 60`. The store's `retained` value stays in the API (and `?debug=1`), but is not one of the three cards - Filtered's sub-label clarifies it counts retained history. |
| `window.__logstream` | Only with `?debug=1`: read-only `{ store, pool, viewport }` for the browser regression checks |
| `#level-INFO`, `#level-WARN`, `#level-ERROR`, `#level-DEBUG` | Level checkboxes |

### Rendering model

- Row for view position `i` lives in `pool[i % 60]`; slots are created lazily up to `min(60, viewLength)`.
- Each slot caches `{ pos, version, visible }`, where `version` is `store.generation`. Only stale slots are updated; updates are `textContent`, `<mark>`/text nodes created with `createElement`/`createTextNode`, a `lvl-<LEVEL>` class on the level span (the final UI colors levels by severity), and `transform: translateY(pos * 20px)`. Out-of-range slots get `display: none`.
- `#log-spacer` height is written before any `scrollTop` write, so the browser cannot clamp the scroll to stale content.
- Frame loop: one `requestAnimationFrame`; flush pending stream logs once, then render and update stats. `scrollTop` is read once at the top of the render, then all writes happen.
- Auto-scroll: when `pinned`, write `scrollTop = contentHeight - clientHeight` directly (never smooth) and call `markProgrammatic`.
- Unpin triggers: `wheel` with `deltaY < 0`, `touchmove`, `pointerdown` on the scrollbar (`clientX >= rect.left + clientWidth`), `PageUp`/`ArrowUp`/`Home`.
- `#jump-to-latest` is hidden while pinned; clicking it writes the bottom, evaluates the intent at the bottom (re-pins), then marks the write.
- Search: `#match-count` shows `current / total` (1-based, `0 / n` when none). Query changes jump to the first match. Prev/Next call `nextMatch` and explicitly unpin. Enter/Shift+Enter in the search box step forward/back.
- Pause: buffered logs are kept and flushed on resume; the Total counter does not move while paused. The pause buffer is bounded by `store.retainLimit`.
- No persistence: reload starts a fresh stream.

## 9. Tests

Run `node test.mjs` (Node with ESM support; developed on Node v26). Sample output from the final run - the timing numbers vary per run:

```
      50k load: 49.3ms
PASS boot: 50k initial load stays under 250ms
PASS poolRange: <= 60 rows and every visible row covered
PASS scrollTopForMatch: uses the 4th match VIEW position, row stays visible
PASS incremental append equals full rebuild (1,500 logs, filter + query)
PASS incremental append with a REGEX query equals full rebuild
PASS retention: memory is bounded, newest logs kept, derived state rebuilt
PASS row cache: retention bumps the generation so cached rows refresh
PASS retention config: invalid limits fall back, minimum is 1, boundary exact
PASS match selection survives retention by absolute raw index
PASS nextMatch wraps forward and backward
PASS scroll intent: programmatic ignored, user intent unpins, bottom re-pins
PASS highlightSegments: zero-length regex and HTML text are safe
      50k search: best 0.8ms, median 1.1ms, p95 2.4ms, cpu/search 1.0ms
PASS 50k full search completes in under 20ms
      50k regex search: 3.4ms
PASS regex search over 50k stays under 100ms
PASS stream adapter: emits {ts, level, msg} and stop() clears the timer

15/15 tests passed
```

What each asserts:

1. **boot load** - generating and appending 50k logs takes < 250ms (measured ~27-131ms), `total === retained === 50000`.
2. **poolRange cap and coverage** - for vh 300/800/1060 at 50k rows, every scrollTop in 13px steps: pool size ≤ 60, bounds valid, rows firstVisible..lastVisible all inside `[start, end)`.
3. **view-position scroll math** - 50k logs, ERROR+WARN filter, query `event`: the 4th match's VIEW position (3) differs from its raw index (6); `scrollTopForMatch` must not equal `rawIndex * ROW`; the match row must be inside the visible rows.
4. **incremental equality (plain)** - 1,500 logs appended one at a time with an active filter and query equal a from-scratch computation of `view` and `matches`.
5. **incremental equality (regex)** - the same, with query `(timeout|failed) #\d+` and regex on.
6. **retention** - with `retainLimit: 100` and 1,000 logs: `total` 1000, `retained` 100, `dropped` 900, `rawIndexAt(0)` 900 (absolute), `entryAt` matches the retained log, view/matches equal a from-scratch computation, and further appends keep the bound.
7. **row cache invalidation** - a slot's cached `(pos, generation)` must be invalidated by eviction: after a trim, the generation changes and the log at the cached position is a different one; appends without eviction and level/query changes are also covered.
8. **retention config** - `NaN`, `Infinity` and `-Infinity` fall back to `DEFAULT_RETAIN_LIMIT` (never silently disabling retention); `0` clamps to 1; `retainLimit: 1` keeps one log; a batch larger than the limit keeps the newest; exactly at the boundary nothing is evicted and the next append evicts one.
9. **match selection across eviction** - a selection is preserved by absolute raw index (reconciled to its new VIEW position) and resets to `-1` when the selected record itself is evicted.
10. **nextMatch** - wraps forward (4->0) and backward (0->4), `-1` means no selection (forward->first, backward->last), empty list -> `-1`.
11. **scroll intent** - starts pinned; a scroll 1px from the programmatic top does not unpin; a far scroll unpins; within 4px of the bottom re-pins; `onUserIntent` unpins immediately; `pin()` re-attaches and ignores the marker.
12. **highlightSegments** - `a*` terminates, segments rejoin to the original text with no empty segments; `^` and `(?=a)` terminate; `<script>` yields plain text segments; plain search is case-insensitive; invalid regex returns `{ error }`.
13. **50k search speed** - 30 wall-clock samples reported as best/median/p95, asserting best < 20ms and average **CPU** time per search < 20ms (CPU time is immune to scheduler noise; wall-clock medians on a shared machine are reported, not asserted).
14. **regex search** - 50k regex search < 100ms (measured 2.4-21ms), 500 matches.
15. **stream adapter** - emits `{ts, level, msg}`, `stop()` clears the timer and is idempotent, no emission after stop, and an injected generator's payload passes through untouched.

## 10. Recent fixes (regression classes to re-check)

Some were caught by reasoning before shipping; two by failing checks during the audit. All are fixed in the current code.

| # | Issue | Root cause | Fix | How found |
|---|---|---|---|---|
| 1 | Auto-scroll could land short of the bottom and then unpin | `scrollTop` was written before the spacer was resized, so the browser clamped it to the old content height; the resulting scroll event looked like a user scroll | Resize the spacer first, then write `scrollTop`, and reuse the intended offset for rendering | Reasoning during Phase 2 |
| 2 | Pool rows could show stale logs after a level filter change | Slot cache key was `(pos, contentVersion)` but the version only bumped on query changes; after `setLevels`, the same `pos` can map to a different raw log | Bump `contentVersion` in `applyLevels()` as well as `applyQuery()` | Reasoning during Phase 2 |
| 3 | Jump to Latest could fail to re-pin | `onUserIntent()` did not clear the programmatic marker, so the bottom write could be swallowed by the 2px ignore rule | Clear the marker on user intent; the bottom write is then evaluated and re-pins | Reasoning during Phase 2 |
| 4 | `scrollTopForMatch` could return a negative offset | The literal formula `total*ROW - vh` is negative when content is shorter than the viewport | Upper bound clamped to `max(0, total*ROW - vh)` | Reasoning during Phase 1 |
| 5 | `a*` regex could loop forever while highlighting | Global regex with zero-length matches never advances `lastIndex` | Advance `lastIndex = match.index + 1` on zero-length matches | Reasoning during Phase 1, locked in by test 9 |
| 6 | Perf test flaked: 56.36ms, 78.49ms, and a best-of-3 run at 82.48ms | Wall-clock samples on a shared machine get descheduled; measured CPU time was ≈0-16ms (Windows clock resolution), so the search was not actually slow | Lowercase mirror so plain search allocates nothing; report best/median/p95; assert on best wall time and average CPU time; threshold stays 20ms | Failing test in this audit |
| 7 | Memory grew without bound while the DOM stayed at 60 rows | Store kept every log plus a lowercased copy; the paused buffer grew without limit | `retainLimit` (default 250k) evicts the oldest logs with absolute indices and a one-time rebuild; pause buffer shares the bound; stats split `Total` (received) from `Retained` | Review finding in this audit |
| 8 | Cached rows kept showing stale logs after retention evicted entries | The slot cache key was `(pos, contentVersion)`, with the version owned by `app.js`; `trim()` removed old logs without bumping it, so unchanged positions skipped updates and the pinned viewport froze on old rows | The store owns a `generation` counter bumped by `trim()`, `setLevels()` and `setQuery()`; the row cache keys on it, and `currentMatch` is re-anchored by absolute raw index and reset to `-1` when the selected record was evicted | Review finding in this audit |
| 9 | Jump to Latest stayed visible at the bottom after jumping to the last match | The last match clamps `scrollTop` to max, `markProgrammatic` recorded that same offset, and the button's own `onScroll` evaluation was swallowed by the 2px ignore rule | `pin()` re-attaches to the tail and clears the marker; the button hides unconditionally | Browser regression in this audit |
| 10 | `retainLimit: Infinity`/`NaN` silently disabled retention | The old `Number.isFinite` check mapped non-finite values to `Infinity` | `normalizeRetainLimit` falls back to `DEFAULT_RETAIN_LIMIT`, floors finite values, minimum 1 | Review finding in this audit |

Look-alike areas worth probing: slot reuse after the filtered view shrinks then grows; `matches` vs `view` consistency after `setLevels` followed by appends; pinned state when user intent and a programmatic write happen in one frame; search while paused (buffered logs are not in the store yet, so counts exclude them until resume); regex anchors/unicode; overlapping matches (non-overlapping by design); very long messages (CSS ellipsis only); scrollbar `pointerdown` detection with overlay scrollbars (offsetWidth == clientWidth -> detection never fires; wheel/keyboard still unpin); fractional `scrollTop` at non-100% zoom; retention boundary (`logs.length === limit`, batch larger than the limit, `retainLimit: 1`).

## 11. Intentional deviations and judgment calls (decisions, not bugs)

1. **`generator.js` is not integrated** - the file is not in the workspace. `stream.js` ships a seeded stub behind the exact `startStream(onLog) -> stop()` interface; the real generator plugs in as `options.generator`. The requirement is **pending**, not complete.
2. **`OVERSCAN = 3`**, not the brief example's default 5, per the explicit Phase-1 spec. Coverage with the capped scroller is proved by test 2.
3. **Extra core API** beyond the required exports: `compileQuery`, `DEFAULT_RETAIN_LIMIT`, `entryAt(viewPos)`, and the `view` / `queryError` / `retained` / `dropped` / `retainLimit` getters. Additive only.
4. **`store.matches` returns the internal array** (documented read-only). Copying it per access would cost O(n); a caller that mutates it would corrupt state.
5. **Pool nodes are hidden, not removed**, when out of range. `Active DOM Nodes` reports the pool size (≤ 60), not the in-range count.
6. **Responsive scroller height:** 1060px normally, 520px below 720px width. Both fixed px; never sized from `vh`.
7. **Severity colors are applied per row** through a `lvl-<LEVEL>` class on the level span (required by the final UI); that class write is the one row update beyond `textContent` and `transform` (see item 18).
8. **Stub timestamps** advance 250ms per generated log while logs arrive every 40ms; they are synthetic and run ahead of arrival time.
9. **`package.json` exists only for `"type": "module"`.** No dependencies, no build.
10. **A Vercel deployment from an earlier step still exists** (<https://logstream-50k-lite-delta.vercel.app/>); GitHub Pages is canonical.
11. **Retention is a deliberate policy, not full history:** the newest 250,000 logs are kept; older logs are dropped (not archived). `?retain=N` overrides it for testing. `Total` therefore counts received logs, `Retained` counts in-memory logs - a semantic split that changes the meaning of the `total` getter versus earlier revisions (**potentially breaking for external consumers**; no in-repo consumer assumes `total === retained`).
12. **Perf methodology:** best/median/p95 wall clock plus an asserted CPU-time average (section 9).
13. **Pause buffers up to `retainLimit` logs**, dropping the oldest beyond that - bounded by policy.
14. **No storage means no storage guards.** The zero-console-noise rule is met with the `data:` favicon and no `localStorage`/`JSON.parse` anywhere.
15. **Test 15 covers the adapter extras** beyond the seven required assertions.
16. **Screenshot scope:** the browser panel is 543 CSS px wide, so shots show the 520px responsive scroller. The 1060px layout was verified numerically in-browser only.
17. **The desktop-layout screenshot is zoomed and grid-forced**, as disclosed in section 4.
18. **The final UI round adds level colors, `pin()`, the `?debug` hook and hides the `Retained` card:** `lvl-<LEVEL>` classes are written per dirty row (beyond the earlier textContent/transform rule) because the final design colors severities; `pin()` is an extra scroll-intent method; `?retain=N` and `?debug=1` are test hooks; the three required stat cards stay while the store keeps `retained` in its API.

## 12. Audit checklist

**Verified in this session (2026-12-20)** - results, not claims:

- [x] `node test.mjs` -> 15/15 PASS, exit 0 (section 9).
- [x] Real browser, every control state (initial load, scroll top/middle/bottom, each level off, all levels off/on, plain search, Next, Prev, valid regex, invalid regex, clear, pause, resume): `document.querySelectorAll('.log-row').length` was 60 at every step, `#stat-nodes` equals it, `retained <= total`, `filtered <= retained`, pause froze Total, resume flushed, regex error text shown, **0 console messages**.
- [x] 1060px scroller height forced in the page: 53 visible rows needed, 53 covered, 60 nodes, at scrollFraction 0 / 0.5 / 1.
- [x] Retention live (`?retain=100`): Total 50,035 -> 50,160 while Retained stayed 100; heap 9.8 -> 9.9 MB over 5s streaming and 5s paused (short window only); search over retained logs `1 / 23`; 60 rows; 0 console messages.
- [x] Stale-row regression after eviction (`?retain=100`): the bottom row at position 99 showed 4 distinct, advancing timestamps over 4s while Retained stayed 100 and Total grew; 60 rows; 0 console messages.
- [x] Final retention regression (`?retain=100&debug=1`): 60 rows max across every step; every match counter valid; an evicted selection reset (`1 / 11` -> `0 / 17` after raw 51343 was dropped); a surviving selection re-anchored (`4 / 16`, same absolute raw index); visible row text matched `store.entryAt()` with 0 mismatches (twice); Jump to Latest hid the button at the bottom.
- [x] New three-card UI states captured and checked in the real browser (Live Tail badge, stat cards, grouped toolbar, Log Output panel, colored levels); 0 console messages.
- [x] Frame cadence while streaming, 3s runs: 179 frames; median 16.7ms; p95 16.8ms. Long-frame outliers vary per run (max 49.9ms with 4 frames > 32ms in one run; max 83.3ms with 7 frames > 32ms in the final run) - the authoritative final run is recorded in `VERIFICATION.md`.

**Open for the auditor to check:**

- [ ] `append` incremental vs rebuild for edge queries (unicode, anchors, overlapping).
- [ ] Long-duration memory (hours) and a pause long enough to hit the buffer cap.
- [ ] Touch devices and overlay scrollbars.
- [ ] The real `generator.js` once provided (payload shape, rate, stop).
- [ ] Safari/Firefox behavior.
- [ ] Repo hygiene: `git status` clean, `main == origin/main`, GitHub Pages 200, README links and screenshot paths resolve, no secrets tracked.

**Not verified in this session (say so rather than assuming):** the 1060px-tall desktop layout *visually*, touch devices, overlay scrollbars, the real `generator.js`, multi-hour memory stability, Safari/Firefox.

---

## Appendix: README verbatim

```markdown
# LogStream 50K (Lite)

A virtualized log terminal for an endless log stream, keeping **at most 60 `.log-row` nodes in the DOM at all times** - regardless of log volume, scroll position or browser zoom - and a bounded in-memory history.

**Live demo:** <https://codewithvaradcodes.github.io/logstream-50k-lite/>

Screenshots (Chromium, 748×558; the browser panel is 543 CSS px wide, so the responsive 520px scroller applies):

| Streaming | Search with highlights |
|---|---|
| ![Streaming logs with the live stats bar](screenshots/ui-stream.png) | ![Keyword search with highlighted matches and match count](screenshots/ui-search.png) |

| Invalid regex | Paused + unpinned |
|---|---|
| ![Inline invalid-regex error](screenshots/ui-regex-error.png) | ![Stream paused with Jump to Latest visible](screenshots/ui-paused-unpinned.png) |

Desktop layout reference - captured at 0.5 page zoom with the stats grid forced to three columns, because the browser panel is narrower than the layout's 900px breakpoint:

![Three-card desktop layout with Live Tail badge, toolbar and Log Output panel](screenshots/ui-desktop.png)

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

## Memory & retention

The DOM is capped at 60 rows and the in-memory history is capped too: the store keeps the newest 250,000 logs (`DEFAULT_RETAIN_LIMIT` in `core.js`) and drops the oldest once the limit is exceeded, so an indefinitely running session cannot grow without bound. Raw indices stay absolute across eviction, and the view/matches are rebuilt once per trim (a rare event).

- `Total` = every log received, `Retained` = logs still in memory, `Filtered` = retained logs passing the level filter.
- The paused-stream buffer uses the same bound (`store.retainLimit`), so a long pause cannot grow without limit either.
- `?retain=N` overrides the limit (used by the browser retention check, e.g. `?retain=100`).

## Q&A

### Why is a fixed pool of 60 rows safe - even when the browser is zoomed out?

A fixed pool of nodes is reused: scrolling never creates, removes or re-renders rows. Each slot caches the view position and store generation it currently shows, so a slot is touched only when that cache is stale - and then only `textContent` (with `<mark>` built via `createElement`) and `transform: translateY(i * 20px)` are written.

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

`node test.mjs` runs 15 tests. The seven required assertions: 60-row cap and full visible coverage at vh 300/800/1060; view-position scroll math for the 4th match; incremental vs. rebuild equality; wrap-around in both directions; scroll-intent pin/unpin/re-pin; safe highlighting for zero-length regex and HTML text; a 50k search under 20ms (reported as best/median/p95 plus CPU time per search, since wall-clock samples on a shared machine get descheduled). Plus: boot timing for the 50k initial load, regex-query incremental equality, retention invariants, row-cache invalidation when retention evicts, retention-limit validation (`NaN`/`Infinity`/boundary), match re-anchoring across eviction, 50k regex-search timing, and the stream adapter's payload shape, `stop()` and generator pass-through.

## Notes

- The stub generator feeds 50,000 initial logs at boot, then streams 25 logs/second (40ms) through the same adapter the real `generator.js` will use. The real generator was not provided in this workspace; connecting it is pending and needs only `options.generator` (or swapping `createStubGenerator`).
- `#log-viewport` is 1060px tall, dropping to 520px below 720px width; never sized from `vh`.
- `onUserIntent()` clears the programmatic marker (a later bottom write must be able to re-pin).
```

---

*End of brief. Report findings first; if you change a required ID, function name or data shape, call it breaking.*
