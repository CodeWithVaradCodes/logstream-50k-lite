// test.mjs - plain Node test runner for LogStream 50K (Lite).
// Run: node test.mjs
// Each test prints PASS or FAIL; any failure exits with code 1.

import assert from 'node:assert';
import { performance } from 'node:perf_hooks';
import {
  POOL, ROW, DEFAULT_RETAIN_LIMIT,
  createStore, poolRange, scrollTopForMatch, nextMatch, createScrollIntent, highlightSegments, reconcileMatch,
} from './core.js';
import { startStream } from './stream.js';

const tests = [];
const test = (name, fn) => tests.push({ name, fn });

const CYCLE = ['INFO', 'WARN', 'ERROR', 'DEBUG'];

function makeLogs(count, msgFor = (i) => `event ${i}`) {
  const logs = [];
  for (let i = 0; i < count; i += 1) {
    logs.push({ ts: 1700000000000 + i, level: CYCLE[i % CYCLE.length], msg: msgFor(i) });
  }
  return logs;
}

// 0 -----------------------------------------------------------------------
test('boot: 50k initial load stays under 250ms', () => {
  const started = performance.now();
  const logs = makeLogs(50000);
  const store = createStore();
  store.append(logs);
  const loadMs = performance.now() - started;
  console.log(`      50k load: ${loadMs.toFixed(1)}ms`);
  assert.equal(store.total, 50000);
  assert.equal(store.retained, 50000);
  assert.ok(loadMs < 250, `50k load took ${loadMs.toFixed(1)}ms`);
});

// 1 -----------------------------------------------------------------------
test('poolRange: <= 60 rows and every visible row covered', () => {
  const TOTAL = 50000;
  for (const vh of [300, 800, 1060]) {
    const maxTop = TOTAL * ROW - vh;
    for (let scrollTop = 0; scrollTop <= maxTop; scrollTop += 13) {
      const { start, end } = poolRange(scrollTop, TOTAL);
      if (end - start > POOL) assert.fail(`pool has ${end - start} rows at top=${scrollTop} vh=${vh}`);
      if (start < 0 || end > TOTAL) assert.fail(`pool [${start}, ${end}) out of range at top=${scrollTop}`);
      const firstVisible = Math.floor(scrollTop / ROW);
      const lastVisible = Math.floor((scrollTop + vh - 1) / ROW);
      if (firstVisible < start) assert.fail(`row ${firstVisible} above pool start ${start} (top=${scrollTop} vh=${vh})`);
      if (lastVisible >= end) assert.fail(`row ${lastVisible} below pool end ${end} (top=${scrollTop} vh=${vh})`);
    }
  }
});

// 2 -----------------------------------------------------------------------
test('scrollTopForMatch: uses the 4th match VIEW position, row stays visible', () => {
  const store = createStore();
  store.append(makeLogs(50000));
  store.setLevels(new Set(['ERROR', 'WARN']));
  store.setQuery('event');
  assert.ok(store.matchCount >= 4, 'need at least four matches');

  const fourthMatch = store.matches[3]; // VIEW position
  const rawIndex = store.rawIndexAt(fourthMatch);
  assert.notEqual(rawIndex, fourthMatch, 'view and raw positions must differ for this fixture');

  const vh = 800;
  const top = scrollTopForMatch(fourthMatch, vh, store.viewLength);
  const naive = rawIndex * ROW; // the wrong "raw index * ROW" math
  assert.notEqual(top, naive, `scrollTopForMatch must not equal raw*ROW (${top} vs ${naive})`);

  const firstVisible = Math.floor(top / ROW);
  const lastVisible = Math.floor((top + vh - 1) / ROW);
  assert.ok(fourthMatch >= firstVisible && fourthMatch <= lastVisible,
    `match row ${fourthMatch} not inside visible rows ${firstVisible}-${lastVisible}`);
});

// 3 -----------------------------------------------------------------------
test('incremental append equals full rebuild (1,500 logs, filter + query)', () => {
  const store = createStore();
  store.setLevels(new Set(['WARN', 'ERROR', 'DEBUG']));
  store.setQuery('timeout');

  const logs = makeLogs(1500, (i) => (i % 7 === 0 ? `Request timeout #${i}` : `Request ok #${i}`));
  for (const log of logs) store.append([log]);

  const expectedView = [];
  logs.forEach((log, raw) => { if (log.level !== 'INFO') expectedView.push(raw); });
  const expectedMatches = [];
  expectedView.forEach((raw, pos) => {
    if (logs[raw].msg.toLowerCase().includes('timeout')) expectedMatches.push(pos);
  });

  assert.deepEqual(store.view, expectedView);
  assert.deepEqual(store.matches, expectedMatches);
  assert.equal(store.total, 1500);
  assert.equal(store.viewLength, expectedView.length);
  assert.equal(store.matchCount, expectedMatches.length);
});

// 3b ----------------------------------------------------------------------
test('incremental append with a REGEX query equals full rebuild', () => {
  const store = createStore();
  store.setLevels(new Set(['ERROR', 'WARN']));
  store.setQuery('(timeout|failed) #\\d+', { regex: true });

  const logs = makeLogs(1200, (i) => (
    i % 5 === 0 ? `Request timeout #${i}` : i % 7 === 0 ? `Request failed #${i}` : `Request ok #${i}`
  ));
  for (const log of logs) store.append([log]);

  const re = /(timeout|failed) #\d+/i;
  const expectedView = [];
  logs.forEach((log, raw) => { if (log.level === 'ERROR' || log.level === 'WARN') expectedView.push(raw); });
  const expectedMatches = [];
  expectedView.forEach((raw, pos) => { if (re.test(logs[raw].msg)) expectedMatches.push(pos); });

  assert.deepEqual(store.view, expectedView);
  assert.deepEqual(store.matches, expectedMatches);
});

// 3c ----------------------------------------------------------------------
test('retention: memory is bounded, newest logs kept, derived state rebuilt', () => {
  const store = createStore({ retainLimit: 100 });
  const logs = makeLogs(1000);
  store.append(logs);

  assert.equal(store.total, 1000, 'total counts everything received');
  assert.equal(store.retained, 100, 'only the newest logs are kept');
  assert.equal(store.dropped, 900);
  assert.equal(store.viewLength, 100);
  assert.equal(store.rawIndexAt(0), 900, 'raw indices stay absolute across eviction');
  assert.equal(store.entryAt(0).msg, logs[900].msg);
  assert.equal(store.rawIndexAt(99), 999);

  store.setLevels(new Set(['WARN', 'ERROR']));
  store.setQuery('event');
  const expectedView = [];
  for (let raw = 900; raw < 1000; raw += 1) {
    if (logs[raw].level === 'WARN' || logs[raw].level === 'ERROR') expectedView.push(raw);
  }
  assert.deepEqual(store.view, expectedView);
  assert.equal(store.matchCount, expectedView.length);

  for (let i = 0; i < 50; i += 1) store.append([logs[i]]);
  assert.equal(store.retained, 100);
  assert.equal(store.total, 1050);
  assert.ok(store.viewLength <= 100);
});

// 3d ----------------------------------------------------------------------
test('row cache: retention bumps the generation so cached rows refresh', () => {
  const store = createStore({ retainLimit: 10 });
  for (let i = 0; i < 10; i += 1) store.append([{ level: 'INFO', msg: `old ${i}` }]);

  // What a rendered slot caches: its view position + the store generation.
  const cached = { pos: 5, version: store.generation, text: store.entryAt(5).msg };
  assert.equal(cached.text, 'old 5');

  store.append([{ level: 'INFO', msg: 'newest' }]); // evicts "old 0"
  assert.notEqual(store.generation, cached.version, 'eviction must invalidate cached rows');
  assert.notEqual(store.entryAt(cached.pos).msg, cached.text, 'position 5 now shows a different log');
  assert.equal(store.entryAt(9).msg, 'newest');

  // Appends that do not evict leave cached rows valid.
  const store2 = createStore({ retainLimit: 10 });
  store2.append([{ level: 'INFO', msg: 'a' }]);
  const version = store2.generation;
  store2.append([{ level: 'INFO', msg: 'b' }]);
  assert.equal(store2.generation, version, 'appends without eviction keep the cache valid');

  // Filter and query changes invalidate too.
  store2.setLevels(new Set(['ERROR']));
  assert.notEqual(store2.generation, version);
  const afterLevels = store2.generation;
  store2.setQuery('x');
  assert.notEqual(store2.generation, afterLevels);
});

// 3e ----------------------------------------------------------------------
test('retention config: invalid limits fall back, minimum is 1, boundary exact', () => {
  assert.equal(createStore({ retainLimit: NaN }).retainLimit, DEFAULT_RETAIN_LIMIT);
  assert.equal(createStore({ retainLimit: Infinity }).retainLimit, DEFAULT_RETAIN_LIMIT);
  assert.equal(createStore({ retainLimit: -Infinity }).retainLimit, DEFAULT_RETAIN_LIMIT);
  assert.equal(createStore({ retainLimit: null }).retainLimit, DEFAULT_RETAIN_LIMIT);
  assert.equal(createStore({ retainLimit: 0 }).retainLimit, 1);
  assert.equal(createStore({ retainLimit: 1 }).retainLimit, 1);

  const minimal = createStore({ retainLimit: 1 });
  minimal.append([{ level: 'INFO', msg: 'a' }, { level: 'INFO', msg: 'b' }]);
  assert.equal(minimal.retained, 1);
  assert.equal(minimal.total, 2);
  assert.equal(minimal.entryAt(0).msg, 'b');

  // A batch larger than the limit is trimmed once, keeping the newest.
  const batch = createStore({ retainLimit: 5 });
  batch.append(makeLogs(20));
  assert.equal(batch.retained, 5);
  assert.equal(batch.dropped, 15);
  assert.equal(batch.rawIndexAt(0), 15);
  assert.equal(batch.entryAt(4).msg, 'event 19');

  // Exactly at the boundary nothing is evicted; the next append evicts one.
  const edge = createStore({ retainLimit: 5 });
  edge.append(makeLogs(5));
  assert.equal(edge.retained, 5);
  assert.equal(edge.dropped, 0);
  const generationAtBoundary = edge.generation;
  edge.append([{ level: 'INFO', msg: 'sixth' }]);
  assert.equal(edge.retained, 5);
  assert.equal(edge.dropped, 1);
  assert.notEqual(edge.generation, generationAtBoundary);
});

// 3f ----------------------------------------------------------------------
test('match selection survives retention by absolute raw index', () => {
  const store = createStore({ retainLimit: 100 });
  // Even messages are hits; after the first trim logs 100..199 are retained.
  store.append(makeLogs(200, (i) => (i % 2 === 0 ? `hit ${i}` : `miss ${i}`)));
  store.setQuery('hit');

  const selectedView = 10;
  const selectedRaw = store.rawIndexAt(store.matches[selectedView]);
  assert.equal(selectedRaw, 120); // the 10th hit sits at view position 20 -> raw 120

  // 20 more logs evict raw 100..119, including 10 hits before the selection.
  store.append(makeLogs(20));
  const reconciled = reconcileMatch(store, selectedRaw);
  assert.equal(reconciled, 0);
  assert.equal(store.rawIndexAt(store.matches[reconciled]), selectedRaw);

  // Once the selected record itself is evicted, reconciliation resets it.
  store.append(makeLogs(200));
  assert.equal(reconcileMatch(store, selectedRaw), -1);
});

// 4 -----------------------------------------------------------------------
test('nextMatch wraps forward and backward', () => {
  assert.equal(nextMatch(4, 1, 5), 0);
  assert.equal(nextMatch(0, -1, 5), 4);
  assert.equal(nextMatch(2, 1, 5), 3);
  assert.equal(nextMatch(2, -1, 5), 1);
  assert.equal(nextMatch(-1, 1, 5), 0); // no selection -> first
  assert.equal(nextMatch(-1, -1, 5), 4); // no selection -> last
  assert.equal(nextMatch(0, 1, 0), -1); // no matches
});

// 5 -----------------------------------------------------------------------
test('scroll intent: programmatic ignored, user intent unpins, bottom re-pins', () => {
  const intent = createScrollIntent();
  assert.equal(intent.pinned, true, 'starts pinned');

  intent.markProgrammatic(500);
  assert.deepEqual(
    intent.onScroll({ scrollTop: 501, scrollHeight: 5000, clientHeight: 800 }),
    { pinned: true },
  );
  assert.equal(intent.pinned, true, 'programmatic scroll must not unpin');

  intent.onScroll({ scrollTop: 900, scrollHeight: 5000, clientHeight: 800 });
  assert.equal(intent.pinned, false, 'scrolling away from the bottom unpins');

  intent.onScroll({ scrollTop: 4198, scrollHeight: 5000, clientHeight: 800 });
  assert.equal(intent.pinned, true, 'within 4px of the bottom re-pins');

  intent.onUserIntent();
  assert.equal(intent.pinned, false, 'onUserIntent unpins immediately');

  intent.pin();
  assert.equal(intent.pinned, true, 'pin() re-attaches to the tail');
  intent.markProgrammatic(4198);
  intent.onScroll({ scrollTop: 4198, scrollHeight: 5000, clientHeight: 800 });
  assert.equal(intent.pinned, true, 'a programmatic write after pin() does not unpin');
});

// 6 -----------------------------------------------------------------------
test('highlightSegments: zero-length regex and HTML text are safe', () => {
  const zero = highlightSegments('banana', 'a*', { regex: true });
  assert.ok(Array.isArray(zero), 'a* must not loop or throw');
  assert.equal(zero.map((s) => s.text).join(''), 'banana');
  assert.ok(zero.every((s) => typeof s.text === 'string' && typeof s.match === 'boolean'));
  assert.ok(zero.every((s) => s.text.length > 0), 'no empty segments');
  assert.ok(zero.some((s) => s.match), 'at least one "a" segment is marked');

  const html = highlightSegments('<script>', 'script');
  assert.deepEqual(html, [
    { text: '<', match: false },
    { text: 'script', match: true },
    { text: '>', match: false },
  ]);

  const plain = highlightSegments('abcABC', 'bc');
  assert.deepEqual(plain, [
    { text: 'a', match: false }, { text: 'bc', match: true },
    { text: 'A', match: false }, { text: 'BC', match: true },
  ]);

  const broken = highlightSegments('x', '(', { regex: true });
  assert.ok(broken && typeof broken.error === 'string', 'invalid regex returns { error }');

  const caret = highlightSegments('abc', '^', { regex: true });
  assert.deepEqual(caret, [{ text: 'abc', match: false }], 'anchor-only regex terminates');
  const lookahead = highlightSegments('aaa', '(?=a)', { regex: true });
  assert.equal(lookahead.map((s) => s.text).join(''), 'aaa', 'lookahead-only regex terminates');
});

// 7 -----------------------------------------------------------------------
test('50k full search completes in under 20ms', () => {
  const store = createStore();
  store.append(makeLogs(50000, (i) => (i % 100 === 0 ? `ERROR timeout in module ${i}` : `request handled in ${i % 40}ms`)));
  store.setQuery('warmup'); // warm the JIT on a different query first

  // Wall-clock samples on a shared machine get descheduled, so report the
  // distribution and also assert on CPU time (immune to scheduler noise).
  const samples = [];
  const cpuStart = process.cpuUsage();
  for (let attempt = 0; attempt < 30; attempt += 1) {
    const started = performance.now();
    store.setQuery(attempt % 2 === 0 ? 'timeout' : 'module');
    samples.push(performance.now() - started);
  }
  const cpu = process.cpuUsage(cpuStart);
  const cpuPerSearch = (cpu.user + cpu.system) / 1000 / samples.length;

  const sorted = [...samples].sort((a, b) => a - b);
  const best = sorted[0];
  const median = sorted[Math.floor(sorted.length / 2)];
  const p95 = sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95))];
  console.log(`      50k search: best ${best.toFixed(1)}ms, median ${median.toFixed(1)}ms, p95 ${p95.toFixed(1)}ms, cpu/search ${cpuPerSearch.toFixed(1)}ms`);

  assert.equal(store.matchCount, 500);
  assert.ok(best < 20, `best full search took ${best.toFixed(2)}ms`);
  assert.ok(cpuPerSearch < 20, `average CPU per search was ${cpuPerSearch.toFixed(2)}ms`);
});

// 7b ----------------------------------------------------------------------
test('regex search over 50k stays under 100ms', () => {
  const store = createStore();
  store.append(makeLogs(50000, (i) => (i % 100 === 0 ? `ERROR timeout in module ${i}` : `request handled in ${i % 40}ms`)));
  store.setQuery('timeout'); // warm the regexp machinery
  const started = performance.now();
  store.setQuery('timeout', { regex: true });
  const elapsed = performance.now() - started;
  console.log(`      50k regex search: ${elapsed.toFixed(1)}ms`);
  assert.equal(store.matchCount, 500);
  assert.ok(elapsed < 100, `regex search took ${elapsed.toFixed(1)}ms`);
});

// 8 -----------------------------------------------------------------------
test('stream adapter: emits {ts, level, msg} and stop() clears the timer', () => {
  const timers = [];
  const scheduler = {
    setInterval(fn, ms) { timers.push({ fn, ms, cleared: false }); return timers.length - 1; },
    clearInterval(id) { timers[id].cleared = true; },
  };
  const received = [];
  const stop = startStream((log) => received.push(log), { scheduler, intervalMs: 100 });

  assert.equal(timers.length, 1, 'one interval scheduled');
  timers[0].fn();
  timers[0].fn();
  assert.equal(received.length, 2);
  for (const log of received) {
    assert.equal(typeof log.ts, 'number');
    assert.equal(typeof log.level, 'string');
    assert.equal(typeof log.msg, 'string');
  }

  stop();
  assert.equal(timers[0].cleared, true, 'stop() clears the interval');
  timers[0].fn(); // a queued tick after stop must not emit
  assert.equal(received.length, 2);
  stop(); // idempotent

  // The real generator plugs in here: its payload must pass through untouched.
  const injected = { ts: 42, level: 'ERROR', msg: 'injected payload' };
  const receivedInjected = [];
  const stopInjected = startStream((log) => receivedInjected.push(log), {
    scheduler, intervalMs: 10, generator: () => injected,
  });
  timers[1].fn();
  assert.deepEqual(receivedInjected, [injected], 'generator payload is passed through untouched');
  stopInjected();
  assert.equal(timers[1].cleared, true);
});

// -------------------------------------------------------------------------
let failed = 0;
for (const { name, fn } of tests) {
  try {
    fn();
    console.log(`PASS ${name}`);
  } catch (err) {
    failed += 1;
    console.log(`FAIL ${name}`);
    console.log(`     ${err instanceof Error ? err.message : String(err)}`);
  }
}
console.log('');
console.log(`${tests.length - failed}/${tests.length} tests passed`);
if (failed > 0) process.exitCode = 1;
