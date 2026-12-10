// Server-only: a small in-memory cache, one per app instance, for reads many people make at once
// (the executive demo in a room of 150). Per key: a value lives for its TTL, and while it is
// being loaded every caller shares the one request. Failures are never cached.
type Entry = { value?: unknown; expires: number; loading?: Promise<unknown> }

const MAX_ENTRIES = 500
const store = new Map<string, Entry>()

export async function cached<T>(key: string, ttlMs: number, load: () => Promise<T>, now: () => number = Date.now): Promise<T> {
  const hit = store.get(key)
  if (hit?.loading) return hit.loading as Promise<T>
  if (hit && "value" in hit && hit.expires > now()) return hit.value as T
  const loading = load().then(
    (value) => {
      store.set(key, { value, expires: now() + ttlMs })
      return value
    },
    (e) => {
      store.delete(key)
      throw e
    },
  )
  store.set(key, { ...hit, expires: hit?.expires ?? 0, loading })
  // oldest first: Map keeps insertion order, so drop from the front
  while (store.size > MAX_ENTRIES) store.delete(store.keys().next().value as string)
  return loading
}

/** For tests, and after a demo rebuild if ever needed. */
export function clearCache(prefix = "") {
  for (const k of [...store.keys()]) if (k.startsWith(prefix)) store.delete(k)
}
