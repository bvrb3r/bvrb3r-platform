// Local to a server instance. Never cache or share responses between accounts.
export class ReadQueueError extends Error {}

export function createReadQueue(limit = 4, capacity = 64, maxWait = 4000, slowMs = 0) {
  let active = 0;
  // One optional extra slot prevents a long response from blocking unrelated
  // reads. The same operation never runs twice. The cap falls back to the
  // original limit when the last slow operation finishes.
  let slow = 0;
  const ceiling = () => limit + (slow > 0 ? 1 : 0);
  const waiting = new Set();
  function wakeNext() {
    if (!waiting.size || active >= ceiling()) return;
    const next = waiting.values().next().value;
    waiting.delete(next);
    active++;
    next();
  }
  function acquire() {
    if (active < ceiling()) {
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
    let delayed = false;
    const timer = slowMs > 0 ? setTimeout(() => {
      delayed = true;
      slow++;
      wakeNext();
    }, slowMs) : undefined;
    try {
      return await run();
    } finally {
      clearTimeout(timer);
      if (delayed) slow--;
      active--;
      wakeNext();
    }
  };
}

export const runFeedRead = createReadQueue();

// The four shared slots bound the total work per instance. Only secondary
// feed slices acquire a window slot first, so they cannot occupy all four.
const windowQueue = createReadQueue(2, 16, 4000);
export const runWindowRead = work => windowQueue(() => runFeedRead(work));
