// core.js - DOM-free logic for LogStream 50K (Lite).
// This module never touches the DOM, timers or storage, so the same file runs
// in the browser and under Node (`node test.mjs`).

export const POOL = 60; // hard cap of rendered rows
export const ROW = 20; // row height in px
export const OVERSCAN = 3;
export const LEVELS = ['INFO', 'WARN', 'ERROR', 'DEBUG'];
export const DEFAULT_RETAIN_LIMIT = 250000; // max logs kept in memory (~a few hours at 25/s)

const clamp = (value, lo, hi) => Math.min(hi, Math.max(lo, value));

// Invalid explicit limits (NaN, Infinity, null) fall back to the default rather
// than silently disabling retention; valid numbers keep a minimum of one log.
function normalizeRetainLimit(value) {
  if (value == null) return DEFAULT_RETAIN_LIMIT;
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return DEFAULT_RETAIN_LIMIT;
  return Math.max(1, Math.floor(numeric));
}

// Compile a search query once. Plain queries are case-insensitive substrings;
// regex queries never throw here - an invalid pattern yields { error }.
export function compileQuery(query, regex = false) {
  const text = query == null ? '' : String(query);
  if (text === '') return { empty: true, test: () => false, error: null, needle: null };
  if (regex) {
    try {
      const re = new RegExp(text, 'i');
      return { empty: false, test: (value) => re.test(String(value)), error: null, needle: null };
    } catch (err) {
      return {
        empty: false,
        test: () => false,
        error: err instanceof Error ? err.message : String(err),
        needle: null,
      };
    }
  }
  const needle = text.toLowerCase();
  return {
    empty: false,
    test: (value) => String(value).toLowerCase().includes(needle),
    error: null,
    needle,
  };
}

// The store owns raw logs, the level-filtered view and the query matches.
// `view` is null while all four levels are active (identity mapping); otherwise
// it is an array of raw indices (absolute: retained index + dropped). `matches`
// always holds VIEW positions. Appends update both structures incrementally;
// only setLevels/setQuery/trim rebuild. Retention drops the oldest logs once
// the limit is exceeded, so memory stays bounded while `total` keeps counting.
export function createStore({ retainLimit = DEFAULT_RETAIN_LIMIT } = {}) {
  const limit = normalizeRetainLimit(retainLimit);
  const logs = [];
  const lowerMsgs = []; // pre-lowered messages: plain-text search without per-search allocations
  let dropped = 0; // logs evicted from the front by the retention limit
  let received = 0; // every log ever appended
  let generation = 0; // bumps whenever a view position may show different content
  let levels = new Set(LEVELS);
  let view = null;
  let matches = [];
  let query = compileQuery('', false);

  const isIdentity = (set) => LEVELS.every((level) => set.has(level));

  function rebuildMatches() {
    matches = [];
    if (query.empty) return;
    if (query.needle !== null) {
      const needle = query.needle;
      if (view === null) {
        for (let raw = 0; raw < logs.length; raw += 1) {
          if (lowerMsgs[raw].includes(needle)) matches.push(raw);
        }
      } else {
        for (let pos = 0; pos < view.length; pos += 1) {
          if (lowerMsgs[view[pos] - dropped].includes(needle)) matches.push(pos);
        }
      }
      return;
    }
    if (view === null) {
      for (let raw = 0; raw < logs.length; raw += 1) {
        if (query.test(logs[raw].msg)) matches.push(raw);
      }
    } else {
      for (let pos = 0; pos < view.length; pos += 1) {
        if (query.test(logs[view[pos] - dropped].msg)) matches.push(pos);
      }
    }
  }

  function rebuildView() {
    if (isIdentity(levels)) {
      view = null;
      return;
    }
    view = [];
    for (let i = 0; i < logs.length; i += 1) {
      if (levels.has(logs[i].level)) view.push(dropped + i);
    }
  }

  function append(batch) {
    const items = Array.isArray(batch) ? batch : [batch];
    for (const item of items) {
      if (item == null) continue;
      const log = {
        ts: item.ts == null ? null : item.ts,
        level: item.level == null ? 'INFO' : String(item.level).toUpperCase(),
        msg: item.msg == null ? '' : String(item.msg),
      };
      const raw = logs.length;
      const abs = dropped + raw;
      logs.push(log);
      lowerMsgs.push(log.msg.toLowerCase());
      received += 1;

      let pos = -1;
      if (view === null) {
        pos = raw;
      } else if (levels.has(log.level)) {
        view.push(abs);
        pos = view.length - 1;
      }
      if (pos >= 0 && !query.empty && query.test(log.msg)) matches.push(pos);
    }
    trim();
  }

  // Evict the oldest logs past the retention limit, then rebuild the derived
  // structures once (rare: only every `limit - previous` appends).
  function trim() {
    const excess = logs.length - limit;
    if (!(excess > 0)) return;
    logs.splice(0, excess);
    lowerMsgs.splice(0, excess);
    dropped += excess;
    generation += 1; // cached rows keyed on view positions must refresh
    rebuildView();
    rebuildMatches();
  }

  function setLevels(next) {
    levels = new Set(next || []);
    generation += 1;
    rebuildView();
    rebuildMatches();
  }

  function setQuery(next, options = {}) {
    query = compileQuery(next == null ? '' : String(next), Boolean(options && options.regex));
    generation += 1;
    rebuildMatches();
  }

  function rawIndexAt(viewPos) {
    if (!Number.isInteger(viewPos) || viewPos < 0) return undefined;
    if (view === null) return viewPos < logs.length ? dropped + viewPos : undefined;
    return viewPos < view.length ? view[viewPos] : undefined;
  }

  function entryAt(viewPos) {
    const abs = rawIndexAt(viewPos);
    if (abs === undefined) return undefined;
    const index = abs - dropped;
    return index >= 0 && index < logs.length ? logs[index] : undefined;
  }

  return {
    append,
    setLevels,
    setQuery,
    rawIndexAt,
    entryAt,
    get total() { return received; },
    get retained() { return logs.length; },
    get dropped() { return dropped; },
    get retainLimit() { return limit; },
    get generation() { return generation; },
    get viewLength() { return view === null ? logs.length : view.length; },
    get view() { return view; }, // read-only: null means identity
    get matches() { return matches; }, // read-only: VIEW positions
    get matchCount() { return matches.length; },
    get queryError() { return query.error; },
  };
}

// Map a previously selected record (by absolute raw index) back to its new
// VIEW position after retention rebuilt the match list; -1 when it is gone.
export function reconcileMatch(store, selectedRaw) {
  if (selectedRaw === undefined || selectedRaw === null) return -1;
  for (let pos = 0; pos < store.matchCount; pos += 1) {
    if (store.rawIndexAt(store.matches[pos]) === selectedRaw) return pos;
  }
  return -1;
}

// Fixed 60-row pool window for a given scrollTop. `total` is the number of rows
// in the scroller (viewLength), not raw logs.
export function poolRange(scrollTop, total) {
  const top = Math.max(0, Number(scrollTop) || 0);
  const count = Math.max(0, Math.floor(Number(total) || 0));
  const first = Math.floor(top / ROW);
  const start = clamp(first - OVERSCAN, 0, Math.max(0, count - POOL));
  const end = Math.min(count, start + POOL);
  return { start, end };
}

// Scroll offset that centers a VIEW position (never a raw index) in the
// viewport, clamped to the scrollable range.
export function scrollTopForMatch(viewPos, vh, total) {
  const pos = Math.max(0, Number(viewPos) || 0);
  const height = Math.max(0, Number(vh) || 0);
  const rows = Math.max(0, Number(total) || 0);
  const maxTop = Math.max(0, rows * ROW - height);
  return clamp(pos * ROW - (height - ROW) / 2, 0, maxTop);
}

// Wrap-around step through `len` matches; dir = 1 forward, -1 backward.
export function nextMatch(index, dir, len) {
  const count = Math.max(0, Math.floor(Number(len) || 0));
  if (count === 0) return -1;
  const step = dir < 0 ? -1 : 1;
  const current = Number.isInteger(index) ? index : -1;
  if (current < 0 || current >= count) return step > 0 ? 0 : count - 1;
  return (current + step + count) % count;
}

// Pinned-to-bottom state machine. Programmatic scrolls (our own writes) must
// not unpin; user intent unpins at once; being within 4px of the bottom re-pins.
export function createScrollIntent() {
  let pinned = true;
  let programmaticTop = null;
  return {
    get pinned() { return pinned; },
    markProgrammatic(top) { programmaticTop = Number(top) || 0; },
    onUserIntent() {
      pinned = false;
      programmaticTop = null; // from here on, scroll events are user-driven
      return { pinned };
    },
    pin() {
      pinned = true;
      programmaticTop = null;
      return { pinned };
    },
    onScroll({ scrollTop, scrollHeight, clientHeight } = {}) {
      const top = Number(scrollTop) || 0;
      if (programmaticTop !== null && Math.abs(top - programmaticTop) <= 2) {
        return { pinned };
      }
      programmaticTop = null;
      pinned = (Number(scrollHeight) || 0) - top - (Number(clientHeight) || 0) < 4;
      return { pinned };
    },
  };
}

// Split text into [{ text, match }] segments. Never returns HTML: callers
// build text nodes (and <mark>) themselves. Zero-length regex matches are
// skipped, and an invalid regex returns { error } instead of throwing.
export function highlightSegments(text, query, options = {}) {
  const source = text == null ? '' : String(text);
  const needle = query == null ? '' : String(query);
  if (needle === '') return [{ text: source, match: false }];

  if (options && options.regex) {
    let re;
    try {
      re = new RegExp(needle, 'gi');
    } catch (err) {
      return { error: err instanceof Error ? err.message : String(err) };
    }
    const segments = [];
    let last = 0;
    let match;
    while ((match = re.exec(source)) !== null) {
      if (match[0].length === 0) {
        re.lastIndex = match.index + 1; // guarantee progress on zero-length matches
        continue;
      }
      if (match.index > last) segments.push({ text: source.slice(last, match.index), match: false });
      segments.push({ text: match[0], match: true });
      last = match.index + match[0].length;
    }
    if (last < source.length) segments.push({ text: source.slice(last), match: false });
    return segments.length > 0 ? segments : [{ text: source, match: false }];
  }

  const haystack = source.toLowerCase();
  const lower = needle.toLowerCase();
  const segments = [];
  let from = 0;
  let at;
  while ((at = haystack.indexOf(lower, from)) !== -1) {
    if (at > from) segments.push({ text: source.slice(from, at), match: false });
    segments.push({ text: source.slice(at, at + lower.length), match: true });
    from = at + lower.length;
  }
  if (from < source.length) segments.push({ text: source.slice(from), match: false });
  return segments.length > 0 ? segments : [{ text: source, match: false }];
}
