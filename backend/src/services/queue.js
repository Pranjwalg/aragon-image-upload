/**
 * Minimal in-process job queue with bounded concurrency.
 *
 * Why not BullMQ/SQS here: it would add Redis/AWS setup for a 2-hour build.
 * The API only depends on `enqueue(jobId)`, so swapping this for a durable
 * queue later doesn't touch the routes. Images left in PROCESSING after a crash
 * are re-queued on boot (see server.js), so nothing gets stuck forever.
 */
export function createQueue(worker, { concurrency = 2 } = {}) {
  const pending = [];
  const queued = new Set();
  let running = 0;

  function next() {
    while (running < concurrency && pending.length) {
      const jobId = pending.shift();
      running++;
      Promise.resolve()
        .then(() => worker(jobId))
        .catch((err) => console.error(`[queue] job ${jobId} failed`, err))
        .finally(() => {
          running--;
          queued.delete(jobId);
          next();
        });
    }
  }

  return {
    enqueue(jobId) {
      if (queued.has(jobId)) return; // de-dupe
      queued.add(jobId);
      pending.push(jobId);
      next();
    },
    stats: () => ({ pending: pending.length, running }),
  };
}

/** Serialises async work per key (used so two near-duplicate uploads can't both pass the similarity check). */
export function createKeyedLock() {
  const tails = new Map();
  return async function withLock(key, fn) {
    const prev = tails.get(key) || Promise.resolve();
    let release;
    const current = new Promise((r) => (release = r));
    const tail = prev.then(() => current);
    tails.set(key, tail);
    await prev;
    try {
      return await fn();
    } finally {
      release();
      if (tails.get(key) === tail) tails.delete(key);
    }
  };
}
