const globalForAsyncLocks = globalThis as typeof globalThis & {
  __vibeKeyedAsyncLocks?: Map<string, Map<string, Promise<unknown>>>;
};

function getLockMap(namespace: string): Map<string, Promise<unknown>> {
  if (!globalForAsyncLocks.__vibeKeyedAsyncLocks) {
    globalForAsyncLocks.__vibeKeyedAsyncLocks = new Map();
  }
  let map = globalForAsyncLocks.__vibeKeyedAsyncLocks.get(namespace);
  if (!map) {
    map = new Map<string, Promise<unknown>>();
    globalForAsyncLocks.__vibeKeyedAsyncLocks.set(namespace, map);
  }
  return map;
}

/**
 * Creates a per-key FIFO async mutex backed by a `globalThis` registry (safe across HMR)
 * when a namespace is provided, or an isolated in-memory registry otherwise.
 */
export function createKeyedAsyncLock(namespace?: string) {
  const locks = namespace ? getLockMap(namespace) : new Map<string, Promise<unknown>>();

  return async function withLock<T>(key: string, fn: () => Promise<T>): Promise<T> {
    const previous = locks.get(key) ?? Promise.resolve();
    const { promise: gate, resolve: release } = Promise.withResolvers<void>();
    const chained = previous.then(() => gate);
    locks.set(key, chained);
    await previous;
    try {
      return await fn();
    } finally {
      release();
      if (locks.get(key) === chained) {
        locks.delete(key);
      }
    }
  };
}
