// Server-only: search the lab content (steps, module overviews, clips, answer keys).
// Cortex Search on BANKING_HOL.CONTENT.LAB_CONTENT_SEARCH (setup/16_content.sql) when the account has
// it, otherwise a keyword match on the same rows (CONTENT.SEARCH_CHUNKS). Answer keys and catch-up
// scripts (AUDIENCE facilitator) are only returned to facilitators.
import { querySnowflake } from "@/lib/snowflake"
import { mediaSrc } from "@/lib/live-content"

const SERVICE = "BANKING_HOL.CONTENT.LAB_CONTENT_SEARCH"
const COLUMNS = ["CHUNK_ID", "SOURCE_TYPE", "AUDIENCE", "MODULE_CODE", "MODULE_TITLE", "PERSONA", "STEP_NO", "TITLE", "MEDIA_FILE", "TEXT"]

export const SOURCE_TYPES = ["step", "module", "clip", "image", "answer_key", "catchup"] as const
export type SourceType = (typeof SOURCE_TYPES)[number]

export type SearchHit = {
  id: string
  type: SourceType
  module: string | null
  moduleTitle: string | null
  persona: string | null
  step: number | null
  title: string
  media: string | null
  /** Where the browser loads the media from */
  mediaSrc: string | null
  snippet: string
  /** Where the hit opens in the app */
  href: string
}

export type SearchOptions = { query: string; facilitator: boolean; type?: SourceType; module?: string; limit?: number }

const hrefOf = (module: string | null, step: number | null) =>
  !module ? "/facilitator" : step ? `/module/${module}#step-${step}` : `/module/${module}`

function snippet(text: string, query: string) {
  const t = text.replace(/\*\*|`/g, "").replace(/\s+/g, " ").trim()
  const word = query.toLowerCase().split(/\s+/).find((w) => w.length > 3 && t.toLowerCase().includes(w))
  const at = word ? Math.max(0, t.toLowerCase().indexOf(word) - 60) : 0
  return (at > 0 ? "..." : "") + t.slice(at, at + 220) + (t.length > at + 220 ? "..." : "")
}

function toHit(r: Record<string, any>, query: string): SearchHit {
  const step = r.STEP_NO === null || r.STEP_NO === undefined || r.STEP_NO === "" ? null : Number(r.STEP_NO)
  const module = r.MODULE_CODE || null
  return {
    id: r.CHUNK_ID, type: r.SOURCE_TYPE, module, moduleTitle: r.MODULE_TITLE || null, persona: r.PERSONA || null,
    step, title: r.TITLE ?? "", media: r.MEDIA_FILE || null, mediaSrc: r.MEDIA_FILE ? mediaSrc(r.MEDIA_FILE) : null, snippet: snippet(String(r.TEXT ?? ""), query),
    href: hrefOf(module, step),
  }
}

async function cortexSearch(o: Required<Omit<SearchOptions, "type" | "module">> & SearchOptions) {
  const filters: object[] = []
  if (!o.facilitator) filters.push({ "@eq": { AUDIENCE: "attendee" } })
  if (o.type) filters.push({ "@eq": { SOURCE_TYPE: o.type } })
  if (o.module) filters.push({ "@eq": { MODULE_CODE: o.module } })
  const request = {
    query: o.query, columns: COLUMNS, limit: o.limit,
    ...(filters.length ? { filter: filters.length === 1 ? filters[0] : { "@and": filters } } : {}),
  }
  const [row] = await querySnowflake(`SELECT SNOWFLAKE.CORTEX.SEARCH_PREVIEW('${SERVICE}', ?) AS R`, { binds: [JSON.stringify(request)] })
  const parsed = typeof row?.R === "string" ? JSON.parse(row.R) : row?.R
  return ((parsed?.results ?? []) as Record<string, any>[]).map((r) => toHit(r, o.query))
}

async function keywordSearch(o: Required<Omit<SearchOptions, "type" | "module">> & SearchOptions) {
  const words = o.query.split(/\s+/).filter((w) => w.length > 2).slice(0, 6)
  if (!words.length) return []
  const where = [
    ...words.map(() => "TEXT ILIKE ?"),
    ...(o.facilitator ? [] : ["AUDIENCE = 'attendee'"]),
    ...(o.type ? ["SOURCE_TYPE = ?"] : []),
    ...(o.module ? ["MODULE_CODE = ?"] : []),
  ].join(" AND ")
  const binds = [...words.map((w) => `%${w}%`), ...(o.type ? [o.type] : []), ...(o.module ? [o.module] : [])]
  const rows = await querySnowflake(
    `SELECT ${COLUMNS.join(", ")} FROM BANKING_HOL.CONTENT.SEARCH_CHUNKS WHERE ${where}
      ORDER BY IFF(SOURCE_TYPE = 'step', 0, 1), MODULE_CODE, STEP_NO LIMIT ${o.limit}`,
    { binds },
  )
  return rows.map((r) => toHit(r, o.query))
}

/** Search the lab. `mode` says which engine answered: Cortex Search, or the keyword fallback. */
export async function searchContent(opts: SearchOptions): Promise<{ hits: SearchHit[]; mode: "cortex" | "keyword" }> {
  const o = { ...opts, limit: Math.min(Math.max(opts.limit ?? 12, 1), 30) }
  try {
    return { hits: await cortexSearch(o), mode: "cortex" }
  } catch (e) {
    console.warn(new Date().toISOString(), "[search] Cortex Search unavailable, using keywords", e instanceof Error ? e.message : e)
    return { hits: await keywordSearch(o), mode: "keyword" }
  }
}
