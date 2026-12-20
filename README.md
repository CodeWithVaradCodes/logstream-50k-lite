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

`node test.mjs` runs 15 tests. The seven required assertions: 60-row cap and full visible coverage at vh 300/800/1060; view-position scroll math for the 4th match; incremental vs. rebuild equality; wrap-around in both directions; scroll-intent pin/unpin/re-pin; safe highlighting for zero-length regex and HTML text; a 50k search under 20ms (reported as best/median/p95 plus CPU time per search, since wall-clock samples on a shared machine get descheduled). Plus: boot timing for the 50k initial load, regex-query incremental equality, retention invariants, row-cache invalidation when retention evicts, retention-limit validation (`NaN`/`Infinity`/`null`/boundary), match re-anchoring across eviction, 50k regex-search timing, and the stream adapter's payload shape, `stop()` and generator pass-through.

## Notes

- The stub generator feeds 50,000 initial logs at boot, then streams 25 logs/second (40ms) through the same adapter the real `generator.js` will use. The real generator was not provided in this workspace; connecting it is pending and needs only `options.generator` (or swapping `createStubGenerator`).
- `#log-viewport` is 1060px tall, dropping to 520px below 720px width; never sized from `vh`.
- `onUserIntent()` clears the programmatic marker (a later bottom write must be able to re-pin).
