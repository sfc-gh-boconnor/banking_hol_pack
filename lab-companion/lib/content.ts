// Types for the lab content. The content itself isn't bundled into the app: it comes from
// BANKING_HOL.CONTENT (setup/16_content.sql, loaded from content/lab-content.json in Git).
// Server code reads it with lib/live-content.ts.

/** One step of a module. prompt is pasted into Cortex Code; sql is a small snippet to run. */
export type Step = {
  title: string
  body: string
  where: string
  prompt: string
  sql: string
  expect: string
  checkId: string
  /** Where the prompt is pasted when it isn't the Cortex Code sidebar */
  pasteInto: string
  /** Optional short clip of the UI clicks, a file in media/clips (e.g. "de1_dbt_build.mp4") */
  media?: string
  /** Caption for the clip */
  mediaCaption?: string
  /** Interactive explainers shown in the step, ids from components/lab/explainers.tsx */
  explainers?: string[]
}

export type Module = {
  code: string
  title: string
  persona: string
  minutes: number | null
  prerequisites: string
  /** Non-empty when the module can be skipped: the reason shown to attendees */
  optional: string
  /** The quickstart this module was ported from, with its authors (markdown link), or empty */
  basedOn?: string
  question: string
  build: string[]
  steps: Step[]
  check: string
  note: string
  kind: "core" | "vignette"
  track?: string
  sqlPath: string
  sql: string
}

/** A Fast-forward catch-up script, with what the card says about it (setup/catchup/catchups.json) */
export type CatchUp = {
  /** Script name without .sql: the only names that reach the runner */
  id: string
  name: string
  sqlPath: string
  sql: string
  label?: string
  detail?: string
  /** Modules the catch-up completes */
  modules?: string[]
  /** Catch-ups it runs first */
  needs?: string[]
}

/** A Check my work (or prerequisite) check: one read-only statement returning OK and DETAIL */
export type Check = {
  id: string
  label: string
  sql: string
  hint: string
  /** Run with the attendee's own rights, for objects in their personal USER$ database. */
  asCaller?: boolean
  /** The SQL has one ? for the attendee's user name (query-history checks, run as the app). */
  byUser?: boolean
}

// Architecture: lanes from core/architecture.json, talking points from core/C2_data_product_tour.md
export type ArchItem = { name: string; detail: string; modules: string[] }
export type ArchLane = { lane: string; icon: string; summary: string; items: ArchItem[] }
export type Architecture = {
  lanes: ArchLane[]
  governance: { name: string; icon: string; detail: string; modules: string[] }
  intro: string
  points: { title: string; body: string }[]
}

/** Persona pathways (core/pathways.json): the order attendees work through vignettes. */
export type Pathways = Record<string, { blurb: string; modules: string[] }>

/** One step of a use case: a module, and what it contributes to the outcome. */
export type UseCaseStep = { code: string; why: string }

/**
 * Use-case pathways: one business outcome end to end, across roles. Senior attendees
 * follow the whole story; a team can split the steps by role. demoStop deep-links to
 * the finished result in the executive demo (/demo?tour=...&stop=...).
 */
export type UseCase = {
  id: string
  title: string
  business: "Retail" | "Corporate" | "Investment Banking" | "Every business"
  question: string
  outcome: string
  roles: string[]
  steps: UseCaseStep[]
  /** The finished result in the executive demo; none for a business the demo has no tour for */
  demo?: { tour: "retail" | "corporate" | "ib"; stop: string }
  /** ISO date the use case was added: recent ones show a New badge */
  addedOn: string
  /** Sourced reasons it matters now, from the hol-banking-usecases research */
  whyNow?: { text: string; source: { label: string; url: string }; published: string; read: string }[]
}

/** Everything the app shows, from one source */
export type LabContent = {
  modules: Module[]
  catchups: CatchUp[]
  checks: Record<string, Check[]>
  prereqs: Record<string, Check[]>
  pathways: Pathways
  architecture: Architecture
  useCases: UseCase[]
}

export const EMPTY_ARCHITECTURE: Architecture = { lanes: [], governance: { name: "", icon: "ShieldCheck", detail: "", modules: [] }, intro: "", points: [] }
