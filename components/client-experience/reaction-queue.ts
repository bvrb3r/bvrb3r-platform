// Serialize independent reactions so an older feed response cannot undo a newer one.
export function createReactionQueue() {
  const pending = new Map<string, Promise<boolean>>();
  let tail = Promise.resolve();
  let closed = false;
  return {
    close() {
      closed = true;
    },
    hasPending() {
      return pending.size > 0;
    },
    enqueue(op: string, target: string, send: () => Promise<boolean>) {
      const key = op + ":" + target;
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
