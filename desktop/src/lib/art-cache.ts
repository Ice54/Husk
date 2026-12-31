// Small bounded renderer cache for cover-art URLs. The main process already
// caches art on disk; this avoids re-requesting the same art every time a card
// scrolls back into view or a modal reopens. Cleared when the user clears the
// art cache or saves a new art key.
const MAX_ENTRIES = 400;
const cache = new Map<string, string>();
const pending = new Map<string, Promise<string | null>>();
let generation = 0;

export function artRequestKey(request: HuskArtRequest | null) {
  return request ? JSON.stringify(request) : '';
}

export function peekArtCache(key: string) {
  const value = cache.get(key);
  if (value === undefined) return undefined;
  // Refresh insertion order for simple LRU eviction.
  cache.delete(key);
  cache.set(key, value);
  return value;
}

export function loadArt(request: HuskArtRequest | null, key = artRequestKey(request)) {
  if (!request || !key) return Promise.resolve<string | null>(null);
  const cached = peekArtCache(key);
  if (cached !== undefined) return Promise.resolve(cached);
  const inFlight = pending.get(key);
  if (inFlight) return inFlight;
  const startGeneration = generation;
  const requestPromise: Promise<string | null> = window.husk.getArt(request)
    .then((value) => {
      // Drop responses that started before a Clear art cache / new key action.
      if (value && startGeneration === generation) {
        cache.set(key, value);
        while (cache.size > MAX_ENTRIES) {
          const oldest = cache.keys().next().value;
          if (oldest === undefined) break;
          cache.delete(oldest);
        }
      }
      return value || null;
    })
    .catch(() => null)
    .finally(() => {
      if (pending.get(key) === requestPromise) pending.delete(key);
    });
  pending.set(key, requestPromise);
  return requestPromise;
}

export function clearArtCache() {
  generation += 1;
  cache.clear();
  pending.clear();
}
