export class ReadQueueError extends Error {}
type ReadQueue = <T>(work: () => PromiseLike<T>) => Promise<T>;
export function createReadQueue(limit?: number, capacity?: number, maxWait?: number, slowMs?: number): ReadQueue;
export const runFeedRead: ReadQueue;
export const runWindowRead: ReadQueue;
