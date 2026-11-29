// Server-only: lab clips and images held in memory, read from BANKING_HOL.CONTENT.MEDIA_STAGE through
// CONTENT.READ_MEDIA (setup/16_content.sql). Reading one file from Snowflake takes a few seconds, so
// warmMedia() reads them all in one query as soon as the app has its content: attendees then get
// every clip straight from memory, and /api/media answers Range requests so video streams and seeks.
import { querySnowflake } from "@/lib/snowflake"

export type MediaEntry = { bytes: Buffer; etag: string; at: number }

const TTL_MS = 6 * 60 * 60 * 1000
const MAX_BYTES = 150 * 1024 * 1024

// One cache per server process: Next.js loads this module separately for pages and for API routes,
// so module-level state would leave the page's warm-up invisible to /api/media
type State = { cache: Map<string, MediaEntry>; pending: Map<string, Promise<MediaEntry | null>>; warming: Promise<void> | null; warmedAt: number }
const g = globalThis as typeof globalThis & { __labMedia?: State }
const state: State = (g.__labMedia ??= { cache: new Map(), pending: new Map(), warming: null, warmedAt: 0 })
const { cache, pending } = state

function remember(file: string, e: MediaEntry) {
  cache.set(file, e)
  let total = [...cache.values()].reduce((t, x) => t + x.bytes.length, 0)
  for (const [k, v] of cache) {
    if (total <= MAX_BYTES) break
    cache.delete(k)
    total -= v.bytes.length
  }
}

const entry = (b64: unknown, md5: unknown, file: string): MediaEntry =>
  ({ bytes: Buffer.from(String(b64), "base64"), etag: `"${md5 ?? file}"`, at: Date.now() })

/** Read every clip into memory in one query (once per TTL; later calls return the same promise). */
export function warmMedia(): Promise<void> {
  if (state.warming) return state.warming
  if (Date.now() - state.warmedAt < TTL_MS && cache.size) return Promise.resolve()
  const t0 = Date.now()
  state.warming = querySnowflake(
    "SELECT FILE_NAME, BANKING_HOL.CONTENT.READ_MEDIA(FILE_NAME) AS B64, MD5 FROM BANKING_HOL.CONTENT.MEDIA",
  )
    .then((rows) => {
      for (const r of rows) if (r.B64) remember(String(r.FILE_NAME), entry(r.B64, r.MD5, String(r.FILE_NAME)))
      state.warmedAt = Date.now()
      console.log(new Date().toISOString(), `[media] ${cache.size} clips in memory in ${Date.now() - t0} ms`)
    })
    .catch((e) => console.warn(new Date().toISOString(), "[media] warm-up failed", e instanceof Error ? e.message : e))
    .finally(() => { state.warming = null })
  return state.warming
}

/** One clip or image: from memory, else the warm-up in progress, else its own read. */
export async function getMedia(file: string): Promise<MediaEntry | null> {
  const hit = cache.get(file)
  if (hit && Date.now() - hit.at < TTL_MS) return hit
  if (state.warming) {
    await state.warming
    const warm = cache.get(file)
    if (warm) return warm
  }
  if (!pending.has(file)) {
    pending.set(file, (async () => {
      // READ_MEDIA only runs for a file the content load recorded, so unknown names are a plain 404
      const [row] = await querySnowflake(
        `SELECT BANKING_HOL.CONTENT.READ_MEDIA(FILE_NAME) AS B64, MD5
           FROM BANKING_HOL.CONTENT.MEDIA WHERE FILE_NAME = ?`,
        { binds: [file] },
      )
      if (!row?.B64) return null
      const e = entry(row.B64, row.MD5, file)
      remember(file, e)
      return e
    })().finally(() => pending.delete(file)))
  }
  return pending.get(file)!
}

/** After a content reload: read the clips again (new or changed ones included). */
export function clearMedia() {
  cache.clear()
  state.warmedAt = 0
}
