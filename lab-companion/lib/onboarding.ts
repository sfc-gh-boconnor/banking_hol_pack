// The facilitator onboarding wizard's steps and how far each has got. No server imports: the wizard, the API
// route and the tests share it. A step's status comes from what the account holds (attendees, the short link,
// the lab mode) first and the wizard's own record (LAB.ONBOARDING_STATE, setup/21) second, so an event set up
// partly through Admin shows correctly.

export const STEP_IDS = ["register", "mode", "short_link", "attendees", "cards", "mfa", "helpers", "snowday", "ready"] as const
export type StepId = (typeof STEP_IDS)[number]
export type StepStatus = "NOT_STARTED" | "IN_PROGRESS" | "PARTIAL" | "DONE" | "SKIPPED" | "ERROR" | "EXPIRED"
export type StoredStep = { status: string; detail?: Record<string, unknown> | null; updatedAt?: string | null }

export type StepDef = { id: StepId; title: string; summary: string; optional: boolean; minutes: number }

export const STEPS: StepDef[] = [
  { id: "register", title: "Create your own lab", summary: "Your profile and your own lab database, so you can try every module.", optional: false, minutes: 2 },
  { id: "mode", title: "Choose the lab type", summary: "Standalone for one person, or multi-user for a room of attendees.", optional: false, minutes: 1 },
  { id: "short_link", title: "Make a short link", summary: "A TinyURL link that is easy to type from a card or the projector.", optional: true, minutes: 3 },
  { id: "attendees", title: "Add your attendees", summary: "A sign-in and a lab database for each attendee.", optional: false, minutes: 20 },
  { id: "cards", title: "Save the sign-in cards", summary: "Print or download the cards: the passwords are shown once.", optional: false, minutes: 2 },
  { id: "mfa", title: "Make sign-in easier", summary: "Let attendees skip MFA for the lab day (24 hours at most).", optional: true, minutes: 1 },
  { id: "helpers", title: "Add your helpers", summary: "Helpers with a photo, and their sign-in details to share privately.", optional: true, minutes: 5 },
  { id: "snowday", title: "Plan your Snowday", summary: "Build the agenda from labs, breaks, lunch and quizzes, test it with helpers and publish it.", optional: true, minutes: 15 },
  { id: "ready", title: "Ready to welcome attendees", summary: "Check everything is in place and open the projector screen.", optional: false, minutes: 1 },
]

/** What the account holds, read by the API route. */
export type OnboardingFacts = {
  user: string
  registered: boolean
  labDb: string | null
  mode: "SINGLE" | "MULTI" | null
  shortUrl: string | null
  attendees: number
  helpers: number
  /** a room password is on: every seat shares it, so the cards can be printed at any time */
  roomPassword?: boolean
  /** the furthest any Snowday has got (setup/22): attendees see it once PUBLISHED */
  snowday?: "DRAFT" | "TESTING" | "PUBLISHED" | null
  /** the latest provisioning job, if any batch is not done */
  openJob: { jobId: string; total: number; done: number; failed: number; pending: number; background?: boolean } | null
}

export type StepState = StepDef & { status: StepStatus; note: string }

/** For steps that only the wizard can know (cards saved, MFA), what it recorded. */
export function deriveSteps(facts: OnboardingFacts, stored: Partial<Record<StepId, StoredStep>>, now = Date.now()): StepState[] {
  const rec = (id: StepId) => stored[id]?.status as StepStatus | undefined
  const multi = facts.mode === "MULTI"
  const single = facts.mode === "SINGLE"
  const target = Number(stored.attendees?.detail?.target ?? 0)
  const out: Record<StepId, { status: StepStatus; note: string }> = {
    register: facts.registered
      ? { status: "DONE", note: `Your lab is ${facts.labDb ?? "ready"}` }
      : { status: rec("register") === "ERROR" ? "ERROR" : "NOT_STARTED", note: "" },
    mode: facts.mode ? { status: "DONE", note: multi ? "Multi-user" : "Standalone" } : { status: "NOT_STARTED", note: "" },
    short_link: facts.shortUrl
      ? { status: "DONE", note: facts.shortUrl }
      : { status: rec("short_link") === "SKIPPED" ? "SKIPPED" : "NOT_STARTED", note: "Cards use the full link" },
    attendees: attendeesStatus(facts, target),
    cards: single
      ? { status: "SKIPPED", note: "Standalone: no attendee cards" }
      : rec("cards") === "DONE"
      ? { status: "DONE", note: "Saved" }
      : facts.roomPassword && facts.attendees > 0
      ? { status: "DONE", note: "Room password is on: print the cards for every seat at any time" }
      : { status: "NOT_STARTED", note: facts.attendees ? "Not saved yet: re-issue passwords to print them" : "" },
    mfa: mfaStatus(stored.mfa, single, now),
    helpers: facts.helpers
      ? { status: "DONE", note: `${facts.helpers} helper${facts.helpers === 1 ? "" : "s"}` }
      : { status: rec("helpers") === "SKIPPED" ? "SKIPPED" : "NOT_STARTED", note: "" },
    snowday: facts.snowday === "PUBLISHED"
      ? { status: "DONE", note: "Published: attendees see it on the event days" }
      : facts.snowday
      ? { status: "IN_PROGRESS", note: facts.snowday === "TESTING" ? "Helpers are testing it" : "Draft: publish it when ready" }
      : { status: rec("snowday") === "SKIPPED" ? "SKIPPED" : "NOT_STARTED", note: "" },
    ready: { status: "NOT_STARTED", note: "" },
  }
  const required = STEPS.filter((s) => !s.optional && s.id !== "ready")
  const blocking = required.filter((s) => out[s.id].status !== "DONE" && out[s.id].status !== "SKIPPED")
  out.ready = blocking.length
    ? { status: "NOT_STARTED", note: `Still to do: ${blocking.map((s) => s.title.toLowerCase()).join(", ")}` }
    : { status: "DONE", note: "Everything required is in place" }
  return STEPS.map((s) => ({ ...s, ...out[s.id] }))
}

function attendeesStatus(f: OnboardingFacts, target: number): { status: StepStatus; note: string } {
  if (f.mode === "SINGLE") return { status: "SKIPPED", note: "Standalone: no attendees to add" }
  if (f.openJob?.failed) return { status: "ERROR", note: `${f.openJob.failed} batch${f.openJob.failed === 1 ? "" : "es"} failed: retry them` }
  if (f.openJob?.pending) return { status: "IN_PROGRESS", note: f.openJob.background
    ? `${f.openJob.done} of ${f.openJob.total} batches done: running in the background`
    : `${f.openJob.done} of ${f.openJob.total} batches done: resume to finish` }
  if (!f.attendees) return { status: "NOT_STARTED", note: "" }
  if (target && f.attendees < target) return { status: "PARTIAL", note: `${f.attendees} of ${target} attendees: add ${target - f.attendees} more` }
  return { status: "DONE", note: `${f.attendees} attendee${f.attendees === 1 ? "" : "s"}` }
}

function mfaStatus(s: StoredStep | undefined, single: boolean, now: number): { status: StepStatus; note: string } {
  if (single) return { status: "SKIPPED", note: "Standalone" }
  if (s?.status === "SKIPPED") return { status: "SKIPPED", note: "Attendees set up MFA when they sign in" }
  const until = typeof s?.detail?.until === "string" ? Date.parse(s.detail.until) : NaN
  if (s?.status === "DONE" && until > now) return { status: "DONE", note: `Until ${new Date(until).toLocaleString("en-GB", { weekday: "short", hour: "2-digit", minute: "2-digit" })}` }
  if (s?.status === "DONE") return { status: "EXPIRED", note: "Ended: run it again on each lab day" }
  return { status: "NOT_STARTED", note: "" }
}

/** The step to open: the first that is neither done nor skipped. */
export function currentStep(steps: StepState[]): StepId {
  return steps.find((s) => s.status !== "DONE" && s.status !== "SKIPPED")?.id ?? "ready"
}

export type JobBatch = { batchNo: number; usernames: string[]; status: "PENDING" | "RUNNING" | "DONE" | "FAILED"; error?: string | null; made?: number; busy?: boolean }

/** The batches still to run when a job is resumed: pending, failed, and running ones left by a closed tab.
 *  A batch still busy on the server is included so the page waits for it: RUN_BATCH never starts it twice. */
export function batchesToRun(job: JobBatch[]): JobBatch[] {
  return job.filter((b) => b.status !== "DONE").sort((a, b) => a.batchNo - b.batchNo)
}

/** Steps whose stored status the wizard may set, and the values it may set them to. */
export const SETTABLE: Partial<Record<StepId, StepStatus[]>> = {
  short_link: ["SKIPPED", "NOT_STARTED"],
  attendees: ["IN_PROGRESS", "NOT_STARTED"],
  cards: ["DONE", "NOT_STARTED"],
  mfa: ["DONE", "SKIPPED", "NOT_STARTED"],
  helpers: ["SKIPPED", "NOT_STARTED"],
  snowday: ["SKIPPED", "NOT_STARTED"],
  register: ["ERROR"],
}

/** TinyURL's sign-in and sign-up page, and where its API tokens are made (the path Admin > Short link names). */
export const TINYURL_SIGNUP = "https://tinyurl.com/app"
export const TINYURL_TOKENS = "https://tinyurl.com/app/settings/api"
