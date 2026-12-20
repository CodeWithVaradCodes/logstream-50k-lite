# Verification Record

- **Date:** 2026-12-20
- **Tested code commit:** `db6fd64` (`db6fd648d5bbc59f29255807848a28bc7852fa09`) on `main`
- **This record:** committed on top of the tested commit; the final commit is tagged `audit-verified`
- **Environment:** Windows, Node v26.13.1, Chromium in the OpenCode desktop app
- **Live site:** <https://codewithvaradcodes.github.io/logstream-50k-lite/> (GitHub Pages rebuilds from `main` on push)

## Test run

`node test.mjs` against `db6fd64`:

```
      50k load: 25.3ms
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
      50k search: best 0.9ms, median 1.7ms, p95 31.4ms, cpu/search 1.6ms
PASS 50k full search completes in under 20ms
      50k regex search: 1.9ms
PASS regex search over 50k stays under 100ms
PASS stream adapter: emits {ts, level, msg} and stop() clears the timer

15/15 tests passed
```

Exit code: **0**. Timing numbers vary per run; assertions are on fixed thresholds.

## Screenshot revision (unchanged since `f644c4f`)

All 748×558 PNG.

| File | SHA-256 |
|---|---|
| `screenshots/ui-stream.png` | `6d7f48978b06d7c28a38f906bca3368b43345ee7ffcc63177bf2d6f98afc4fb7` |
| `screenshots/ui-search.png` | `ca21b1ef30bddbda0339416fe43945088220c33559bba5888a86636da7deb161` |
| `screenshots/ui-regex-error.png` | `4e133cf8cd4ebff1eca3066adee388134bbc1238b3f1aa5e1a385ba910e6fc95` |
| `screenshots/ui-paused-unpinned.png` | `3d9d0569981250e2ad929c03bce6cf95c4109831b8516b8c666abb42f1afb716` |
| `screenshots/ui-desktop.png` | `72cf46cf4e522cf2f34da6d91ad8dfb9a1511e7a55760a5fb27bbba623e3b185` |

The desktop-layout image is captured at 0.5 page zoom with a forced three-column stats grid (disclosed in the README); it is not a native wide-window capture.

## Browser checks

Run on `f644c4f`, the last commit that changed application code (`db6fd64` changes documentation and one test assertion only):

- **Timestamp sequence:** the six newest store entries are strictly ascending 250ms apart, `lastTs > prevTs`, and the tail advanced over 300ms - the initial burst and the live stream share one generator instance.
- **Retention regression (`?retain=100&debug=1`):** 60 rows max across every step; every match counter valid (`0/0`, `0/19`, `1/19`, `0/12`, `12/14`, `2/13`); a selected record (raw `49955`) was evicted and the counter reset to `0 / 12`; a surviving selection (raw `50145`) re-anchored (`2 / 13`, same raw index); visible row text matched `store.entryAt()` with 0 mismatches; Jump to Latest sat at the bottom with the button hidden.
- **Console:** 0 messages across all of the above.

Earlier checks on the same UI/rendering code (previous commit `14e4c85`):

- Full control matrix (each level off, all off/on, search, Next/Prev, valid/invalid regex, clear, pause/resume): 60 rows at every step, stats consistent, pause froze Total over 700ms, resume flushed, regex error shown, console 0 messages.
- 1060px scroller height forced: 53 visible rows needed and 53 covered at scroll fractions 0 / 0.5 / 1, 60 nodes.
- Frame cadence while streaming, 3s: 179 frames; median 16.7ms; p95 16.8ms; 7 frames over 32ms; max 83.3ms. Long frames exist in this desktop-app browser; the app's own work is not proven to cause them.

## Limits

- Memory observations are short windows (seconds), not a multi-hour soak; the retention bound itself is asserted structurally by the retention and reconciliation unit tests.
- The 1060px layout was verified numerically in the browser; a visual capture tiled (element-capture artifact) and was discarded.
- The real `generator.js` was not available in this workspace; the stub adapter stands in behind the same interface.
- Touch devices, overlay scrollbars, and Safari/Firefox were not tested.
