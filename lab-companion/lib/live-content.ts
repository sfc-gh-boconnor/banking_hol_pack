// Server-only: everything the Lab Companion shows - modules, checks, pathways, architecture, use
// cases and Fast-forward details. Nothing is bundled into the app.
//
// Git is the master copy (content/lab-content.json, written by scripts/sync-content.mjs).
// LOAD_CONTENT (setup/16_content.sql) loads it into BANKING_HOL.CONTENT, from the facilitator's
// Reload lab content button or the 5am refresh, so installed labs change without a redeploy.
// Sources, in order: the CONTENT tables; the account's copy of the repo (accounts set up before
// setup/16); in local dev, the file on disk. Anything this app version can't show (an explainer it
// doesn't have) is dropped, and anything malformed is skipped.
import { querySnowflake } from "@/lib/snowflake"
import type { Architecture, CatchUp, Check, LabContent, Module, Pathways, Step, UseCase } from "@/lib/content"
import { EMPTY_ARCHITECTURE } from "@/lib/content"
import { clearMedia, warmMedia } from "@/lib/media-cache"

const CACHE_MS = 5 * 60 * 1000
const REPO = "@BANKING_HOL_SETUP.PUBLIC.HOL_REPO/branches/main/"

export type ContentSource = "snowflake" | "repo" | "local" | "none"
type Live = LabContent & { at: number; source: ContentSource; loadedAt: string | null; media: Set<string> }
let cache: Live | null = null

const text = (v: unknown) => (typeof v === "string" ? v : "")
const parse = (v: unknown) => (typeof v === "string" ? JSON.parse(v) : v)

/** Where the browser loads a clip or image: streamed by the app from the content stage. */
export const mediaSrc = (file: string) => `/api/media/${encodeURIComponent(file)}`

/** A module from the content, made safe to render; null when it isn't a module. */
export function cleanModule(raw: any, checkIds: Set<string>): Module | null {
  if (!raw || typeof raw !== "object" || !/^[A-Z]+\d*$/.test(text(raw.code)) || !text(raw.title)) return null
  if (!Array.isArray(raw.steps) || raw.steps.length === 0) return null
  const steps: Step[] = raw.steps.map((s: any) => {
    const step: Step = {
      title: text(s?.title), body: text(s?.body), where: text(s?.where), prompt: text(s?.prompt), sql: text(s?.sql),
      expect: text(s?.expect), checkId: checkIds.has(text(s?.checkId)) ? text(s?.checkId) : "", pasteInto: text(s?.pasteInto),
    }
    if (/^[\w.-]+\.(mp4|png|jpe?g|webp|gif|html)$/i.test(text(s?.media))) { step.media = s.media; step.mediaCaption = text(s?.mediaCaption) }
    const explainers = Array.isArray(s?.explainers) ? s.explainers.filter((e: unknown) => typeof e === "string") : []
    if (explainers.length) step.explainers = explainers
    return step
  }).filter((s: Step) => s.title)
  return {
    code: raw.code, title: raw.title, persona: text(raw.persona),
    minutes: typeof raw.minutes === "number" ? raw.minutes : null,
    prerequisites: text(raw.prerequisites), optional: text(raw.optional), basedOn: text(raw.basedOn), question: text(raw.question),
    build: Array.isArray(raw.build) ? raw.build.filter((b: unknown) => typeof b === "string") : [],
    steps, check: text(raw.check), note: text(raw.note),
    kind: raw.kind === "core" ? "core" : "vignette", track: raw.track,
    sqlPath: text(raw.sqlPath), sql: text(raw.sql),
  }
}

function cleanCheck(c: any): Check | null {
  if (!c || !text(c.id) || !text(c.label) || !text(c.sql)) return null
  return { id: c.id, label: c.label, sql: c.sql, hint: text(c.hint), asCaller: c.asCaller === true, byUser: c.byUser === true }
}

function cleanChecks(raw: any): Record<string, Check[]> {
  const out: Record<string, Check[]> = {}
  for (const [code, list] of Object.entries(raw ?? {})) {
    const checks = (Array.isArray(list) ? list : []).map(cleanCheck).filter((c): c is Check => !!c)
    if (checks.length) out[code] = checks
  }
  return out
}

function cleanCatchups(raw: any): CatchUp[] {
  return (Array.isArray(raw) ? raw : []).flatMap((c: any) => {
    const id = text(c?.id) || text(c?.sqlPath).split("/").pop()!.replace(/\.sql$/, "")
    if (!/^[a-z0-9_]+$/.test(id)) return []
    return [{
      id, name: text(c.name) || id, sqlPath: text(c.sqlPath), sql: text(c.sql), label: text(c.label) || undefined,
      detail: text(c.detail) || undefined,
      modules: Array.isArray(c.modules) ? c.modules.filter((m: unknown) => typeof m === "string") : [],
      needs: Array.isArray(c.needs) ? c.needs.filter((m: unknown) => typeof m === "string") : [],
    }]
  })
}

/** One whole content document (content/lab-content.json shape) made safe for this app */
function fromDocument(doc: any): LabContent {
  const checks = cleanChecks(doc?.checks)
  const checkIds = new Set(Object.values(checks).flat().map((c) => c.id))
  const modules = (Array.isArray(doc?.modules) ? doc.modules : []).map((m: any) => cleanModule(m, checkIds)).filter((m: Module | null): m is Module => !!m)
  return {
    modules, checks, prereqs: cleanChecks(doc?.prereqs), catchups: cleanCatchups(doc?.catchups),
    pathways: (doc?.pathways && typeof doc.pathways === "object" ? doc.pathways : {}) as Pathways,
    architecture: (doc?.architecture?.lanes ? doc.architecture : EMPTY_ARCHITECTURE) as Architecture,
    useCases: (Array.isArray(doc?.useCases) ? doc.useCases : []) as UseCase[],
  }
}

async function fromTables(): Promise<Omit<Live, "at">> {
  const [modules, checks, docs, catchups, media] = await Promise.all([
    querySnowflake("SELECT CONTENT, LOADED_AT::VARCHAR AS LOADED_AT FROM BANKING_HOL.CONTENT.MODULES ORDER BY SORT_ORDER"),
    querySnowflake("SELECT MODULE_CODE, KIND, CHECK_ID, LABEL, SQL_TEXT, HINT, AS_CALLER, BY_USER FROM BANKING_HOL.CONTENT.CHECKS ORDER BY MODULE_CODE, KIND, SORT_ORDER"),
    querySnowflake("SELECT DOC_KEY, DOC FROM BANKING_HOL.CONTENT.DOCUMENTS"),
    querySnowflake("SELECT NAME, SQL_PATH, SQL_TEXT FROM BANKING_HOL.CONTENT.CATCHUPS"),
    querySnowflake("SELECT FILE_NAME FROM BANKING_HOL.CONTENT.MEDIA"),
  ])
  if (!modules.length) throw new Error("BANKING_HOL.CONTENT.MODULES is empty")
  const doc: Record<string, any> = Object.fromEntries(docs.map((d) => [d.DOC_KEY, parse(d.DOC)]))
  const group = (kind: string) => {
    const out: Record<string, any[]> = {}
    for (const c of checks.filter((r) => r.KIND === kind)) {
      (out[c.MODULE_CODE] ??= []).push({ id: c.CHECK_ID, label: c.LABEL, sql: c.SQL_TEXT, hint: c.HINT, asCaller: c.AS_CALLER === true, byUser: c.BY_USER === true })
    }
    return out
  }
  // Fast-forward details come with the scripts in the catchups document; older loads only have the scripts
  const scripts = new Map(catchups.map((c) => [String(c.SQL_PATH), c]))
  const catchupDoc = Array.isArray(doc.catchups) ? doc.catchups
    : catchups.map((c) => ({ name: c.NAME, sqlPath: c.SQL_PATH, sql: c.SQL_TEXT }))
  const content = fromDocument({
    modules: modules.map((r) => parse(r.CONTENT)),
    checks: group("check"), prereqs: group("prereq"),
    catchups: catchupDoc.map((c: any) => ({ ...c, sql: scripts.get(c.sqlPath)?.SQL_TEXT ?? c.sql })),
    pathways: doc.pathways, architecture: doc.architecture, useCases: doc.useCases,
  })
  const loadedAt = modules.map((r) => r.LOADED_AT as string | null).filter(Boolean).sort().at(-1) ?? null
  return { ...content, source: "snowflake", loadedAt, media: new Set(media.map((m) => String(m.FILE_NAME))) }
}

async function fromRepo(): Promise<Omit<Live, "at">> {
  const [row] = await querySnowflake(`SELECT $1 AS DOC FROM ${REPO}content/lab-content.json (FILE_FORMAT => 'BANKING_HOL.LAB.JSON_FILE')`)
  const content = fromDocument(parse(row?.DOC))
  if (!content.modules.length) throw new Error("no content/lab-content.json in the account's copy of the repo")
  return { ...content, source: "repo", loadedAt: null, media: new Set() }
}

async function fromLocalFile(): Promise<Omit<Live, "at">> {
  // local dev only: the file sync-content just wrote
  const { readFile } = await import("node:fs/promises")
  const { join } = await import("node:path")
  const content = fromDocument(JSON.parse(await readFile(join(process.cwd(), "..", "content", "lab-content.json"), "utf8")))
  return { ...content, source: "local", loadedAt: null, media: new Set() }
}

const EMPTY: Omit<Live, "at"> = {
  modules: [], catchups: [], checks: {}, prereqs: {}, pathways: {}, architecture: EMPTY_ARCHITECTURE, useCases: [],
  source: "none", loadedAt: null, media: new Set(),
}

async function live(): Promise<Live> {
  if (cache && Date.now() - cache.at < CACHE_MS) return cache
  const sources = [fromTables, fromRepo, ...(process.env.NODE_ENV === "development" ? [fromLocalFile] : [])]
  for (const load of sources) {
    try {
      cache = { at: Date.now(), ...(await load()) }
      // read every clip into memory now, so attendees never wait for one
      if (cache.source === "snowflake") void warmMedia()
      return cache
    } catch (e) {
      console.warn(new Date().toISOString(), `[content] ${load.name} unavailable:`, e instanceof Error ? e.message : e)
    }
  }
  // nothing loaded yet: the pages say so; try again sooner
  cache = { at: Date.now() - CACHE_MS + 30_000, ...EMPTY }
  return cache
}

/** Everything, from the best source available */
export async function getContent(): Promise<LabContent> {
  return live()
}

/** Every module, in lab order */
export async function getModules(): Promise<Module[]> {
  return (await live()).modules
}

export async function getModule(code: string): Promise<Module | undefined> {
  return (await getModules()).find((m) => m.code === code)
}

export async function getCatchups(): Promise<CatchUp[]> {
  return (await live()).catchups
}

/** A module's Check my work checks (kind "check") or prerequisite checks ("prereq") */
export async function getChecks(code: string, kind: "check" | "prereq" = "check"): Promise<Check[]> {
  const l = await live()
  return (kind === "check" ? l.checks : l.prereqs)[code] ?? []
}

/** Where the content came from, for the facilitator page */
export async function contentSource(): Promise<{ source: ContentSource; loadedAt: string | null; modules: number }> {
  const l = await live()
  return { source: l.source, loadedAt: l.loadedAt, modules: l.modules.length }
}

/** After a reload, read the tables again on the next request */
export function clearContentCache() {
  cache = null
}

/** A content load finished at `finishedAt`: drop content cached before it */
export function noteContentLoad(finishedAt: string | null | undefined) {
  if (cache && finishedAt && new Date(finishedAt).getTime() > cache.at) {
    cache = null
    clearMedia()
  }
}
