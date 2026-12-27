// Local to a server instance. Never cache or share responses between accounts.
export class ReadQueueError extends Error {}

export function createReadQueue(limit = 4, capacity = 64, maxWait = 4000) {
  let active = 0;
  const waiting = new Set();
  function acquire() {
    if (active < limit) {
      active++;
      return Promise.resolve();
    }
    if (waiting.size >= capacity) return Promise.reject(new ReadQueueError("Feed busy. Try again."));
    return new Promise((resolve, reject) => {
      const resume = () => {
        clearTimeout(timer);
        resolve();
      };
      const timer = setTimeout(() => {
        waiting.delete(resume);
        reject(new ReadQueueError("Feed wait expired. Try again."));
      }, maxWait);
      waiting.add(resume);
    });
  }
  return async function read(run) {
    await acquire();
    try {
      return await run();
    } finally {
      const next = waiting.values().next().value;
      if (next) {
        waiting.delete(next);
        next();
      } else {
        active--;
      }
    }
  };
}

export const runFeedRead = createReadQueue();

// The four shared slots bound the total work per instance. Only secondary
// feed slices acquire a window slot first, so they cannot occupy all four.
const windowQueue = createReadQueue(2, 16, 4000);
export const runWindowRead = work => windowQueue(() => runFeedRead(work));
