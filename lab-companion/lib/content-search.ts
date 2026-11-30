// Server-only: search the lab content (steps, module overviews, clips, answer keys).
// Cortex Search on BANKING_HOL.CONTENT.LAB_CONTENT_SEARCH (setup/16_content.sql) when the account has
// it, otherwise a keyword match on the same rows (CONTENT.SEARCH_CHUNKS). Answer keys and catch-up
// scripts (AUDIENCE facilitator) are only returned to facilitators.
import { querySnowflake } from "@/lib/snowflake"
import { mediaSrc } from "@/lib/live-content"

const SERVICE = "BANKING_HOL.CONTENT.LAB_CONTENT_SEARCH"
const COLUMNS = ["CHUNK_ID", "SOURCE_TYPE", "AUDIENCE", "MODULE_CODE", "MODULE_TITLE", "MODULE_DESCRIPTION", "PERSONA", "PATHWAYS", "USE_CASES", "STEP_NO", "TITLE", "MEDIA_FILE", "TEXT"]
// an index built before module descriptions, pathways and use cases (setup/16 re-run adds them)
const OLD_COLUMNS = ["CHUNK_ID", "SOURCE_TYPE", "AUDIENCE", "MODULE_CODE", "MODULE_TITLE", "PERSONA", "STEP_NO", "TITLE", "MEDIA_FILE", "TEXT"]

export const SOURCE_TYPES = ["step", "module", "use_case", "clip", "image", "answer_key", "catchup"] as const
export type SourceType = (typeof SOURCE_TYPES)[number]

export type SearchHit = {
  id: string
  type: SourceType
  module: string | null
  moduleTitle: string | null
  /** The module's business question (or the use case's) */
  moduleDescription: string | null
  persona: string | null
  /** Pathways (personas) and use cases this hit belongs to */
  pathways: string[]
  useCases: string[]
  step: number | null
  title: string
  media: string | null
  /** Where the browser loads the media from */
  mediaSrc: string | null
  snippet: string
  /** The chunk's text (server-side only: the answer step reads it; /api/search drops it) */
  text?: string
  /** Where the hit opens in the app */
  href: string
}

export type SearchOptions = {
  query: string
  facilitator: boolean
  type?: SourceType
  module?: string
  /** A pathway name (Data Engineer, AI Builder, ...) */
  pathway?: string
  /** A use case id (app-scams, attrition, ...) */
  useCase?: string
  limit?: number
}

const hrefOf = (type: string, module: string | null, step: number | null, useCase: string | null) =>
  type === "use_case" && useCase ? `/usecase/${useCase}` : !module ? "/facilitator" : step ? `/module/${module}#step-${step}` : `/module/${module}`

const list = (v: unknown): string[] => {
  const a = typeof v === "string" ? (() => { try { return JSON.parse(v) } catch { return [] } })() : v
  return Array.isArray(a) ? a.map(String) : []
}

function snippet(text: string, query: string) {
  const t = text.replace(/\*\*|`/g, "").replace(/\s+/g, " ").trim()
  const word = query.toLowerCase().split(/\s+/).find((w) => w.length > 3 && t.toLowerCase().includes(w))
  const at = word ? Math.max(0, t.toLowerCase().indexOf(word) - 60) : 0
  return (at > 0 ? "..." : "") + t.slice(at, at + 220) + (t.length > at + 220 ? "..." : "")
}

function toHit(r: Record<string, any>, query: string): SearchHit {
  const step = r.STEP_NO === null || r.STEP_NO === undefined || r.STEP_NO === "" ? null : Number(r.STEP_NO)
  const module = r.MODULE_CODE || null
  const useCases = list(r.USE_CASES)
  return {
    id: r.CHUNK_ID, type: r.SOURCE_TYPE, module, moduleTitle: r.MODULE_TITLE || null, moduleDescription: r.MODULE_DESCRIPTION || null,
    persona: r.PERSONA || null, pathways: list(r.PATHWAYS), useCases,
    step, title: r.TITLE ?? "", media: r.MEDIA_FILE || null, mediaSrc: r.MEDIA_FILE ? mediaSrc(r.MEDIA_FILE) : null, snippet: snippet(String(r.TEXT ?? ""), query),
    text: String(r.TEXT ?? "").slice(0, 2000),
    href: hrefOf(r.SOURCE_TYPE, module, step, useCases[0] ?? null),
  }
}

async function cortexSearch(o: Required<Pick<SearchOptions, "query" | "facilitator" | "limit">> & SearchOptions) {
  const filters: object[] = []
  if (!o.facilitator) filters.push({ "@eq": { AUDIENCE: "attendee" } })
  if (o.type) filters.push({ "@eq": { SOURCE_TYPE: o.type } })
  if (o.module) filters.push({ "@eq": { MODULE_CODE: o.module } })
  if (o.pathway) filters.push({ "@contains": { PATHWAYS: o.pathway } })
  if (o.useCase) filters.push({ "@contains": { USE_CASES: o.useCase } })
  const ask = async (columns: string[]) => {
    const request = {
      query: o.query, columns, limit: o.limit,
      ...(filters.length ? { filter: filters.length === 1 ? filters[0] : { "@and": filters } } : {}),
    }
    const [row] = await querySnowflake(`SELECT SNOWFLAKE.CORTEX.SEARCH_PREVIEW('${SERVICE}', ?) AS R`, { binds: [JSON.stringify(request)] })
    const parsed = typeof row?.R === "string" ? JSON.parse(row.R) : row?.R
    return ((parsed?.results ?? []) as Record<string, any>[]).map((r) => toHit(r, o.query))
  }
  try {
    return await ask(COLUMNS)
  } catch (e) {
    // an index from before the new attributes: search it the old way (its filters on pathway or use case can't work)
    if (o.pathway || o.useCase) throw e
    return await ask(OLD_COLUMNS)
  }
}

async function keywordSearch(o: Required<Pick<SearchOptions, "query" | "facilitator" | "limit">> & SearchOptions) {
  const words = o.query.split(/\s+/).filter((w) => w.length > 2).slice(0, 6)
  if (!words.length) return []
  const where = [
    ...words.map(() => "TEXT ILIKE ?"),
    ...(o.facilitator ? [] : ["AUDIENCE = 'attendee'"]),
    ...(o.type ? ["SOURCE_TYPE = ?"] : []),
    ...(o.module ? ["MODULE_CODE = ?"] : []),
    ...(o.pathway ? ["ARRAY_CONTAINS(?::VARIANT, PATHWAYS)"] : []),
    ...(o.useCase ? ["ARRAY_CONTAINS(?::VARIANT, USE_CASES)"] : []),
  ].join(" AND ")
  const binds = [...words.map((w) => `%${w}%`), ...(o.type ? [o.type] : []), ...(o.module ? [o.module] : []),
    ...(o.pathway ? [o.pathway] : []), ...(o.useCase ? [o.useCase] : [])]
  const rows = await querySnowflake(
    `SELECT ${COLUMNS.join(", ")} FROM BANKING_HOL.CONTENT.SEARCH_CHUNKS WHERE ${where}
      ORDER BY IFF(SOURCE_TYPE = 'step', 0, 1), MODULE_CODE, STEP_NO LIMIT ${o.limit}`,
    { binds },
  )
  return rows.map((r) => toHit(r, o.query))
}

export type SearchFacets = {
  modules: { code: string; title: string }[]
  pathways: string[]
  useCases: { id: string; title: string }[]
}

/** What the search box can filter on: every module, pathway (persona) and use case in this account. */
export async function searchFacets(): Promise<SearchFacets> {
  const [modules, docs] = await Promise.all([
    querySnowflake("SELECT CODE, TITLE FROM BANKING_HOL.CONTENT.MODULES ORDER BY CODE").catch(() => []),
    querySnowflake(
      `SELECT 'pathway' AS K, p.key AS ID, p.key AS TITLE FROM BANKING_HOL.CONTENT.DOCUMENTS d, LATERAL FLATTEN(d.DOC) p WHERE d.DOC_KEY = 'pathways'
       UNION ALL
       SELECT 'useCase', u.value:id::VARCHAR, u.value:title::VARCHAR FROM BANKING_HOL.CONTENT.DOCUMENTS d, LATERAL FLATTEN(d.DOC) u WHERE d.DOC_KEY = 'useCases'`,
    ).catch(() => []),
  ])
  return {
    modules: modules.map((m) => ({ code: String(m.CODE), title: String(m.TITLE) })),
    pathways: docs.filter((d) => d.K === "pathway").map((d) => String(d.ID)),
    useCases: docs.filter((d) => d.K === "useCase").map((d) => ({ id: String(d.ID), title: String(d.TITLE) })),
  }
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
