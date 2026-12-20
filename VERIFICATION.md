# Verification Record

- **Date:** 2026-12-20
- **Tested code commit:** `e80798a` (`e80798a6b277e50decc6ccc4cc41326afccab5e8`) on `main`
- **This record:** committed on top of the tested commit; the final commit is tagged `audit-verified`
- **Environment:** Windows, Node v26.13.1, Chromium in the OpenCode desktop app
- **Live site:** <https://codewithvaradcodes.github.io/logstream-50k-lite/> (GitHub Pages rebuilds from `main` on push)

## Test run

`node test.mjs` against `e80798a`:

```
      50k load: 53.5ms
PASS boot: 50k initial load stays under 250ms
PASS poolRange: <= 60 rows and every visible row covered
PASS scrollTopForMatch: uses the 4th match VIEW position, row stays visible
PASS incremental append equals full rebuild (1,500 logs, filter + query)
PASS incremental append with a REGEX query equals full rebuild
PASS retention: memory is bounded, newest logs kept, derived state rebuilt
PASS row cache: retention bumps the generation so cached rows refresh
PASS nextMatch wraps forward and backward
PASS scroll intent: programmatic ignored, user intent unpins, bottom re-pins
PASS highlightSegments: zero-length regex and HTML text are safe
      50k search: best 1.3ms, median 1.9ms, p95 4.6ms, cpu/search 1.6ms
PASS 50k full search completes in under 20ms
      50k regex search: 3.5ms
PASS regex search over 50k stays under 100ms
PASS stream adapter: emits {ts, level, msg} and stop() clears the timer

13/13 tests passed
```

Exit code: **0**. Timing numbers vary per run; assertions are on fixed thresholds.

## Screenshot revision (unchanged since commit `5843231`)

| File | Dimensions | SHA-256 |
|---|---|---|
| `screenshots/ui-stream.png` | 748×558 | `0eb82eb93402736d6fc86a7279f0c54dd1947cb1d260cf0ffef1ac5e49afcb1f` |
| `screenshots/ui-search.png` | 748×558 | `70432f2e2fe4ebf8104b4055106cde90867e310607dcc526bd4181e848064382` |
| `screenshots/ui-regex-error.png` | 748×558 | `53eda10e50c5681af2eda2f872bf3a967b4fab03120ea5ed13589e3d41b4bb2f` |
| `screenshots/ui-paused-unpinned.png` | 748×558 | `5fc8d9923d5f88f738aad313691baebe92facec7c00ecea22cc7a30ef9581ae2` |

## Browser checks (same code state)

- **Every control state** (load, scroll top/middle/bottom, each level off, all off/on, plain search, Next, Prev, valid regex, invalid regex, clear, pause, resume): `document.querySelectorAll('.log-row').length` was 60 at every step, the Active DOM Nodes stat equalled it, `retained <= total`, `filtered <= retained`, pause froze Total (50,049 → 50,049 over 700ms), resume flushed, the regex error text was shown, and the console had **0 messages**.
- **1060px scroller height forced in the page:** 53 visible rows needed and 53 covered at scroll fractions 0 / 0.5 / 1, with 60 nodes total.
- **Retention (`?retain=100`):** Total 50,035 → 50,160 over 5s (25 logs/s) while Retained stayed exactly 100; heap 9,804 KB → 9,940 KB after 5s streaming and 9,969 KB after 5s paused; search over retained logs showed `1 / 23`; 60 rows; console 0 messages.
- **Stale-row regression after eviction (`?retain=100`):** the bottom row at position 99 showed 4 distinct, advancing timestamps over 4s (19:59:20.908, 19:59:27.158, 19:59:33.408, 19:59:39.908) while Retained stayed 100 and Total grew; 60 rows; console 0 messages. Before the fix this row text was frozen by the row cache.
- **Frame cadence while streaming, 3s:** 179 frames; median 16.7ms; p95 16.8ms; max 49.9ms; 4 frames over 32ms; 0 over 50ms.

## Limits

- Memory observations are a short 10-second window, not a multi-hour soak; the retention bound itself is asserted structurally by the retention unit test.
- The 1060px layout was verified numerically in the browser; a visual capture tiled (element-capture artifact) and was discarded. The committed screenshots show the 520px responsive layout because the browser panel is 543 CSS px wide.
- The stale-row check verifies advancing DOM text in the pinned view; the committed Node test covers the store `generation` contract that the row cache keys on.
- The real `generator.js` was not available in this workspace; the stub adapter stands in behind the same interface.
