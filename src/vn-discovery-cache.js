// Short-lived, bounded discovery data shared by For You and Similar. No errors or
// aborted requests are cached; callers with different abort owners never share a flight.
export function createDiscoveryCache({ ttl = 300000, max = 96, now = Date.now } = {}) {
  const ready = new Map(), pending = new Map();
  return function cached(key, load, signal) {
    if (signal?.aborted) {
      const error = new Error('Discovery aborted'); error.name = 'AbortError';
      return Promise.reject(error);
    }
    const hit = ready.get(key);
    if (hit && now() - hit.at < ttl) return Promise.resolve(hit.value);
    ready.delete(key);
    const flight = pending.get(key);
    if (flight && flight.signal === signal) return flight.promise;
    const entry = { signal };
    entry.promise = Promise.resolve().then(load).then(value => {
      if (!signal?.aborted) {
        ready.delete(key);
        ready.set(key, { value, at: now() });
        while (ready.size > max) ready.delete(ready.keys().next().value);
      }
      return value;
    }).finally(() => { if (pending.get(key) === entry) pending.delete(key); });
    pending.set(key, entry);
    return entry.promise;
  };
}
export const cachedDiscovery = createDiscoveryCache();
