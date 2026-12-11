// Server-only: a small in-memory cache, one per app instance, for reads many people make at once
// (the executive demo in a room of 150). Per key: a value is fresh for its TTL; after that it is still
// served straight away while one background reload replaces it (stale-while-revalidate), for up to
// staleMs (default 10 TTLs). While a key is first being loaded every caller shares the one request.
// Failures are never cached.
type Entry = { value?: unknown; at: number; loading?: Promise<unknown> }

const MAX_ENTRIES = 500
// on globalThis: Next.js bundles instrumentation.ts (the start-up warm-up) apart from the routes,
// so a module-level Map would be a different cache in each
const g = globalThis as typeof globalThis & { __holServerCache?: Map<string, Entry> }
const store: Map<string, Entry> = (g.__holServerCache ??= new Map())

export async function cached<T>(key: string, ttlMs: number, load: () => Promise<T>, now: () => number = Date.now, staleMs = ttlMs * 10): Promise<T> {
  const hit = store.get(key)
  const has = hit !== undefined && "value" in hit
  const age = has ? now() - hit.at : Infinity
  if (has && age < ttlMs) return hit.value as T
  if (hit?.loading) return (has && age < staleMs ? hit.value : hit.loading) as Promise<T> | T
  const loading = load().then(
    (value) => {
      store.set(key, { value, at: now() })
      return value
    },
    (e) => {
      // keep a stale value if there is one; a first load that fails leaves nothing behind
      const cur = store.get(key)
      if (cur && "value" in cur) store.set(key, { value: cur.value, at: cur.at })
      else store.delete(key)
      throw e
    },
  )
  store.set(key, { ...hit, at: hit?.at ?? 0, loading })
  // oldest first: Map keeps insertion order, so drop from the front
  while (store.size > MAX_ENTRIES) store.delete(store.keys().next().value as string)
  if (has && age < staleMs) {
    loading.catch(() => {})  // a failed background reload is logged by whoever reads it next; the stale value stands
    return hit.value as T
  }
  return loading
}

/** For tests, and after a demo rebuild if ever needed. */
export function clearCache(prefix = "") {
  for (const k of [...store.keys()]) if (k.startsWith(prefix)) store.delete(k)
}
