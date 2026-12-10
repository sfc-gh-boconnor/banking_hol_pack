// Server-only: the live list of use cases for the home and use case pages.
//
// Installed labs get new use cases without a redeploy: lib/use-cases.json is part of the lab
// content (content/lab-content.json), which LOAD_CONTENT loads into BANKING_HOL.CONTENT each morning
// or on Reload lab content. Each entry is checked against the modules and demo stops this app can
// show; anything else is skipped and logged.
import { getContent } from "@/lib/live-content"
import type { UseCase } from "@/lib/content"
import { isDemoStop } from "@/lib/demo-stops"

const BUSINESS = new Set(["Retail", "Corporate", "Investment Banking", "Every business"])


const isText = (v: unknown): v is string => typeof v === "string" && v.trim().length > 0
const isDate = (v: unknown) => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v)

/** Why an entry from the repo can't be shown by this app, or null when it can. */
export function invalidReason(u: any, moduleCodes: Set<string>): string | null {
  if (!u || typeof u !== "object") return "not an object"
  for (const f of ["id", "title", "question", "outcome"]) if (!isText(u[f])) return `missing ${f}`
  if (!/^[a-z0-9-]+$/.test(u.id)) return "id must be kebab-case"
  if (!BUSINESS.has(u.business)) return `unknown business ${u.business}`
  if (!isDate(u.addedOn)) return "addedOn must be YYYY-MM-DD"
  if (!Array.isArray(u.roles) || !u.roles.every(isText)) return "roles must be text"
  if (!Array.isArray(u.steps) || u.steps.length === 0) return "no steps"
  for (const s of u.steps) {
    if (!s || !moduleCodes.has(s.code)) return `unknown module ${s?.code}`
    if (!isText(s.why)) return `step ${s.code} has no why`
  }
  // the executive demo has retail, corporate and investment banking tours (lib/demo-stops.ts): a demo link must name one of their stops
  if (u.demo !== undefined && !isDemoStop(u.demo?.tour, u.demo?.stop)) return `unknown demo stop ${u.demo?.tour}/${u.demo?.stop}`
  if (u.whyNow !== undefined) {
    if (!Array.isArray(u.whyNow)) return "whyNow must be a list"
    for (const w of u.whyNow) {
      if (!isText(w?.text) || !isText(w?.source?.label) || !/^https:\/\//.test(w?.source?.url ?? "")) return "whyNow entry needs text and an https source"
      if (!isDate(w.published) || !isDate(w.read)) return "whyNow dates must be YYYY-MM-DD"
    }
  }
  return null
}

/** The valid use cases from the lab content, in the order they were published. */
export async function getUseCases(): Promise<UseCase[]> {
  const { useCases, modules } = await getContent()
  const codes = new Set(modules.map((m) => m.code))
  return useCases.filter((u: any) => {
    const why = invalidReason(u, codes)
    if (why) console.warn(new Date().toISOString(), `[use-cases] skipped ${u?.id ?? "?"}: ${why}`)
    return !why
  })
}

export async function getUseCase(id: string) {
  return (await getUseCases()).find((u) => u.id === id)
}

/** Use cases added after the first full catalogue (25 Nov 2026) show New for 60 days. */
const CATALOGUE_START = "2026-11-25"
export function isNew(u: UseCase, now = new Date()) {
  if (u.addedOn <= CATALOGUE_START) return false
  return now.getTime() - new Date(u.addedOn + "T00:00:00Z").getTime() < 60 * 24 * 3600 * 1000
}
