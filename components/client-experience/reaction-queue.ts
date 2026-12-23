// Serialize independent reactions so an older feed response cannot undo a newer one.
export function createReactionQueue() {
  const pending = new Map<string, Promise<boolean>>();
  let tail = Promise.resolve();
  let closed = false;
  let sequence = 0;
  type Job = { send: () => Promise<boolean>; promise?: Promise<boolean> };
  const latest = new Map<string, Job>();
  return {
    close() {
      closed = true;
    },
    // Keep at most one waiting reaction per target/type. Repeated taps
    // replace the desired state, rather than flooding the server.
    enqueueLatest(key: string, send: () => Promise<boolean>) {
      if (closed) return Promise.resolve(false);
      const existing = latest.get(key);
      if (existing?.promise) {
        existing.send = send;
        return existing.promise;
      }
      const job: Job = { send };
      const pendingKey = "latest:" + key + ":" + (++sequence);
      const result = tail.then(() => {
        latest.delete(key);
        return closed ? false : job.send();
      }).finally(() => pending.delete(pendingKey));
      job.promise = result;
      latest.set(key, job);
      pending.set(pendingKey, result);
      tail = result.then(() => undefined, () => undefined);
      return result;
    },
    hasPending() {
      return pending.size > 0;
    },
    enqueue(op: string, target: string, send: () => Promise<boolean>, distinct = false) {
      const key = op + ":" + target + (distinct ? ":" + (++sequence) : "");
      const existing = pending.get(key);
      if (existing) return existing;
      const result = tail.then(() => closed ? false : send()).finally(() => {
        pending.delete(key);
      });
      pending.set(key, result);
      tail = result.then(() => undefined, () => undefined);
      return result;
    },
  };
}
