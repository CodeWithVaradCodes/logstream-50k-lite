// app.js - DOM wiring for LogStream 50K (Lite).
// All decisions come from core.js; this file only moves data between the DOM
// and the core functions.

import {
  POOL, ROW,
  createStore, poolRange, scrollTopForMatch, nextMatch,
  createScrollIntent, highlightSegments, reconcileMatch,
} from './core.js';
import { startStream, createStubGenerator } from './stream.js';

const byId = (id) => document.getElementById(id);

const viewport = byId('log-viewport');
const spacer = byId('log-spacer');
const searchInput = byId('search-input');
const matchCountEl = byId('match-count');
const prevButton = byId('prev-match');
const nextButton = byId('next-match');
const regexToggle = byId('regex-toggle');
const regexError = byId('regex-error');
const pauseButton = byId('pause-resume');
const jumpButton = byId('jump-to-latest');
const statTotal = byId('stat-total');
const statFiltered = byId('stat-filtered');
const statNodes = byId('stat-nodes');

const LEVEL_NAMES = ['INFO', 'WARN', 'ERROR', 'DEBUG'];
const levelBoxes = LEVEL_NAMES.map((level) => [level, byId(`level-${level}`)]);

// Optional ?retain=N caps in-memory history (used by the retention checks).
const retainParam = Number(new URLSearchParams(window.location.search).get('retain'));
const store = createStore(Number.isFinite(retainParam) && retainParam > 0 ? { retainLimit: retainParam } : undefined);
const pendingLimit = store.retainLimit; // paused logs buffer under the same bound
const intent = createScrollIntent();
const pool = []; // .log-row nodes, never more than POOL
const slotState = []; // per-slot cache: { pos, version, visible, parts }

let currentMatch = -1;
let queryText = '';
let queryRegex = false;
let pending = [];
let paused = false;
let frameId = 0;
let spacerHeight = -1;

// --- rendering -----------------------------------------------------------

function formatTime(ts) {
  if (!Number.isFinite(ts)) return '--:--:--.---';
  const date = new Date(ts);
  const pad = (value, width = 2) => String(value).padStart(width, '0');
  return `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}.${pad(date.getMilliseconds(), 3)}`;
}

function createRow() {
  const row = document.createElement('div');
  row.className = 'log-row';
  const time = document.createElement('span');
  time.className = 'log-time';
  const level = document.createElement('span');
  level.className = 'log-level';
  const msg = document.createElement('span');
  msg.className = 'log-msg';
  row.append(time, level, msg);
  return { row, parts: { time, level, msg } };
}

// Pool nodes are created lazily, up to min(POOL, viewLength).
function ensurePool(size) {
  while (pool.length < size && pool.length < POOL) {
    const { row, parts } = createRow();
    spacer.append(row);
    pool.push(row);
    slotState.push({ pos: -1, version: -1, visible: false, parts });
  }
}

function updateRow(slot, pos) {
  const state = slotState[slot];
  const entry = store.entryAt(pos);
  if (!entry) return;

  state.parts.time.textContent = formatTime(entry.ts);
  state.parts.level.textContent = entry.level;
  state.parts.level.className = `log-level lvl-${entry.level}`;

  const segments = highlightSegments(entry.msg, queryText, { regex: queryRegex });
  const msg = state.parts.msg;
  msg.textContent = '';
  if (Array.isArray(segments)) {
    for (const segment of segments) {
      if (segment.match) {
        const mark = document.createElement('mark');
        mark.textContent = segment.text;
        msg.append(mark);
      } else {
        msg.append(document.createTextNode(segment.text));
      }
    }
  } else {
    msg.textContent = entry.msg;
  }

  pool[slot].style.transform = `translateY(${pos * ROW}px)`;
}

function renderPool() {
  const viewLength = store.viewLength;
  const clientHeight = viewport.clientHeight;
  const contentHeight = viewLength * ROW;
  const version = store.generation; // cache key: changes when positions remap
  let top = viewport.scrollTop; // the single scrollTop read before writing

  // Resize the spacer before any scrollTop write so the browser can't clamp it.
  if (spacerHeight !== contentHeight) {
    spacerHeight = contentHeight;
    spacer.style.height = `${contentHeight}px`;
  }

  // Auto-scroll: direct scrollTop write + markProgrammatic, never smooth.
  if (intent.pinned) {
    const bottom = Math.max(0, contentHeight - clientHeight);
    if (top !== bottom) {
      top = bottom;
      viewport.scrollTop = bottom;
      intent.markProgrammatic(bottom);
    }
  }

  const { start, end } = poolRange(top, viewLength);

  ensurePool(Math.min(POOL, viewLength));

  const assigned = new Array(pool.length).fill(-1);
  for (let pos = start; pos < end; pos += 1) assigned[pos % POOL] = pos;

  for (let slot = 0; slot < pool.length; slot += 1) {
    const state = slotState[slot];
    const pos = assigned[slot];
    if (pos === -1) {
      if (state.visible) {
        pool[slot].style.display = 'none';
        state.visible = false;
      }
      continue;
    }
    if (!state.visible) {
      pool[slot].style.display = '';
      state.visible = true;
    }
    if (state.pos !== pos || state.version !== version) {
      updateRow(slot, pos);
      state.pos = pos;
      state.version = version;
    }
  }
}

function updateCounts() {
  const shown = currentMatch >= 0 && currentMatch < store.matchCount ? currentMatch + 1 : 0;
  matchCountEl.textContent = `${shown} / ${store.matchCount}`;
  statTotal.textContent = String(store.total);
  statFiltered.textContent = String(store.viewLength);
  statNodes.textContent = String(document.querySelectorAll('.log-row').length);
  prevButton.disabled = store.matchCount === 0;
  nextButton.disabled = store.matchCount === 0;
}

// --- frame loop ----------------------------------------------------------

function scheduleFrame() {
  if (frameId) return;
  frameId = requestAnimationFrame(frame);
}

function frame() {
  frameId = 0;
  // Remember the selection by ABSOLUTE raw index: retention can rebuild matches.
  const selectedRaw = currentMatch >= 0 && currentMatch < store.matchCount
    ? store.rawIndexAt(store.matches[currentMatch])
    : undefined;

  const generationBefore = store.generation;
  if (!paused && pending.length > 0) store.append(pending.splice(0));

  if (store.generation !== generationBefore) {
    // View or match list rebuilt: re-anchor the selection, or drop it when the
    // selected record was evicted.
    currentMatch = reconcileMatch(store, selectedRaw);
  }
  renderPool();
  updateCounts();
}

// --- actions -------------------------------------------------------------

function jumpToMatch(matchIndex) {
  if (matchIndex < 0 || matchIndex >= store.matchCount) return;
  if (intent.pinned) intent.onUserIntent();
  jumpButton.hidden = false;
  const top = scrollTopForMatch(store.matches[matchIndex], viewport.clientHeight, store.viewLength);
  viewport.scrollTop = top;
  intent.markProgrammatic(top);
  scheduleFrame();
}

function stepMatch(dir) {
  if (store.matchCount === 0) return;
  if (intent.pinned) intent.onUserIntent();
  currentMatch = nextMatch(currentMatch, dir, store.matchCount);
  jumpToMatch(currentMatch);
  updateCounts();
}

function applyQuery() {
  queryText = searchInput.value;
  queryRegex = regexToggle.checked;
  store.setQuery(queryText, { regex: queryRegex });
  currentMatch = store.matchCount > 0 ? 0 : -1;
  regexError.hidden = !store.queryError;
  regexError.textContent = store.queryError || '';
  scheduleFrame();
  if (queryText !== '' && currentMatch >= 0) jumpToMatch(currentMatch);
}

function applyLevels() {
  const levels = new Set();
  for (const [level, box] of levelBoxes) if (box.checked) levels.add(level);
  store.setLevels(levels);
  currentMatch = -1;
  scheduleFrame();
}

function setPaused(next) {
  paused = next;
  pauseButton.textContent = paused ? 'Resume' : 'Pause';
  pauseButton.setAttribute('aria-pressed', String(paused));
  if (!paused) scheduleFrame();
}

function jumpToLatest() {
  const clientHeight = viewport.clientHeight;
  const bottom = Math.max(0, store.viewLength * ROW - clientHeight);
  viewport.scrollTop = bottom;
  intent.pin(); // explicit tail request: ignore any earlier programmatic marker
  intent.markProgrammatic(bottom);
  jumpButton.hidden = true;
  scheduleFrame();
}

// --- wiring --------------------------------------------------------------

searchInput.addEventListener('input', applyQuery);
searchInput.addEventListener('keydown', (event) => {
  if (event.key === 'Enter') {
    event.preventDefault();
    stepMatch(event.shiftKey ? -1 : 1);
  }
});
regexToggle.addEventListener('change', applyQuery);
prevButton.addEventListener('click', () => stepMatch(-1));
nextButton.addEventListener('click', () => stepMatch(1));
pauseButton.addEventListener('click', () => setPaused(!paused));
jumpButton.addEventListener('click', jumpToLatest);
for (const [, box] of levelBoxes) box.addEventListener('change', applyLevels);

viewport.addEventListener('scroll', () => {
  const { pinned } = intent.onScroll({
    scrollTop: viewport.scrollTop,
    scrollHeight: viewport.scrollHeight,
    clientHeight: viewport.clientHeight,
  });
  jumpButton.hidden = pinned;
  scheduleFrame();
}, { passive: true });

// Unpin immediately on upward wheel, touch scroll, scrollbar drag or nav keys.
viewport.addEventListener('wheel', (event) => {
  if (event.deltaY < 0) {
    intent.onUserIntent();
    jumpButton.hidden = false;
  }
}, { passive: true });

viewport.addEventListener('touchmove', () => {
  intent.onUserIntent();
  jumpButton.hidden = false;
}, { passive: true });

viewport.addEventListener('pointerdown', (event) => {
  const rect = viewport.getBoundingClientRect();
  const onScrollbar = event.clientX >= rect.left + viewport.clientWidth;
  if (onScrollbar) {
    intent.onUserIntent();
    jumpButton.hidden = false;
  }
});

viewport.addEventListener('keydown', (event) => {
  if (event.key === 'PageUp' || event.key === 'ArrowUp' || event.key === 'Home') {
    intent.onUserIntent();
    jumpButton.hidden = false;
  }
});

// --- boot ----------------------------------------------------------------

// 50,000 initial logs, then 25 live logs per second (one every 40ms).
const INITIAL_LOGS = 50000;
const STREAM_INTERVAL_MS = 40; // 1000 / 25

const generator = createStubGenerator();
for (let i = 0; i < INITIAL_LOGS; i += 1) pending.push(generator());

startStream((log) => {
  pending.push(log);
  // Same retention bound as the store: a long pause cannot grow without limit.
  if (pending.length > pendingLimit) pending.splice(0, pending.length - pendingLimit);
  if (!paused) scheduleFrame();
}, { generator, intervalMs: STREAM_INTERVAL_MS }); // one generator: timestamps stay monotonic

scheduleFrame();

// Read-only debug hook for the browser regression checks (?debug=1).
if (new URLSearchParams(window.location.search).has('debug')) {
  window.__logstream = { store, pool, viewport };
}
