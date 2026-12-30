// Cache only public responses, sharing in-flight work on this server.
export function publicCache<T>(
  ttl: number,
  load: (key: string) => Promise<T>,
  allowStale = false,
) {
  const cache = new Map<string, { value: T; fetched: number }>();
  const pending = new Map<
    string,
    Promise<{ value: T; fetched: number; stale: boolean }>
  >();
  return async (key: string) => {
    const hit = cache.get(key);
    if (hit && Date.now() - hit.fetched < ttl) return { ...hit, stale: false };
    const running = pending.get(key);
    if (running) return running;
    const task = load(key)
      .then((value) => {
        const entry = { value, fetched: Date.now() };
        if (cache.size >= 100) cache.delete(cache.keys().next().value!);
        cache.set(key, entry);
        return { ...entry, stale: false };
      })
      .catch((error) => {
        if (allowStale && hit && Date.now() - hit.fetched < 3600000)
          return { ...hit, stale: true };
        throw error;
      })
      .finally(() => pending.delete(key));
    pending.set(key, task);
    return task;
  };
}
