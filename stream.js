// stream.js - adapter between the log generator and the app.
// Interface: startStream(onLog) -> stop()
//
// generator.js was not provided, so a deterministic stub generator stands in.
// When the real generator lands, pass it as options.generator (or swap
// createStubGenerator) - startStream's interface stays the same.

const LEVELS = ['INFO', 'WARN', 'ERROR', 'DEBUG'];
const TEMPLATES = [
  (n) => `GET /api/items/${n} 200 ${(n * 7) % 120}ms`,
  (n) => `POST /api/orders/${n} 201 ${(n * 3) % 90}ms`,
  (n) => `cache miss for key user:${n}`,
  (n) => `db pool wait ${(n % 13) * 10}ms`,
  (n) => `timeout calling payments-gateway (attempt ${(n % 3) + 1})`,
  (n) => `worker ${n % 8} finished job ${n}`,
];

// Produces { ts, level, msg } forever; seeded so runs are reproducible.
export function createStubGenerator({ startTs = Date.now(), stepMs = 250 } = {}) {
  let n = 0;
  let seed = 1337;
  const random = () => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return seed / 2147483648;
  };
  return function next() {
    n += 1;
    const level = LEVELS[Math.floor(random() * LEVELS.length)];
    const template = TEMPLATES[Math.floor(random() * TEMPLATES.length)];
    return { ts: startTs + n * stepMs, level, msg: template(n) };
  };
}

// Starts the stream and returns stop(). Dependencies are injectable so tests
// can drive it synchronously; in the browser the defaults (real timers) apply.
export function startStream(onLog, options = {}) {
  const generator = options.generator || createStubGenerator();
  const intervalMs = options.intervalMs == null ? 250 : options.intervalMs;
  const scheduler = options.scheduler || {
    setInterval: (fn, ms) => globalThis.setInterval(fn, ms),
    clearInterval: (id) => globalThis.clearInterval(id),
  };

  let running = true;
  const timer = scheduler.setInterval(() => {
    if (running) onLog(generator());
  }, intervalMs);

  return function stop() {
    if (!running) return;
    running = false;
    scheduler.clearInterval(timer);
  };
}
