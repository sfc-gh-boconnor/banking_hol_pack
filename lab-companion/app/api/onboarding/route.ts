/**
 * GET  /api/onboarding - the wizard's steps, each with its status, and the open provisioning job (facilitators only)
 * POST /api/onboarding - { action, ... }
 *   REGISTER                          the facilitator's own lab (LAB.REGISTER_FACILITATOR)
 *   SET_STEP   { step, status, detail? }  what only the wizard knows: skipped, cards saved, MFA until when
 *   START_JOB  { count, target }      plans the next `count` seats (ATTENDEE_nnn) as batches; returns the job
 *   RUN_BATCH  { jobId, batchNo }     makes one batch. The response carries one-time passwords: never cached
 *   JOB        { jobId }              the job's batches, to resume after a closed tab
 *
 * Retrying is safe: ADD_ATTENDEES never makes a user twice (an existing seat keeps its password and returns none),
 * so a batch run again only fills in what a failure left out.
 */
import { currentUser } from "@/lib/lab"
import { callVariant, isLabAdmin } from "@/lib/lab-mode"
import { querySnowflake } from "@/lib/snowflake"
import { batches, MAX_SEATS, nextSeatNames } from "@/lib/spare-seats"
import { deriveSteps, currentStep, SETTABLE, STEP_IDS, type StepId, type StepStatus } from "@/lib/onboarding"
import { jobBatches, loadFacts, loadStored, markBatch, register, retryFailed, setStep, startBackground, startJob } from "@/lib/onboarding-store"

const BACKGROUND_BATCH = 25

export const dynamic = "force-dynamic"
const NO_STORE = { "Cache-Control": "no-store" }
const JOB_ID = /^[0-9a-f-]{36}$/i

export async function GET() {
  if (!(await isLabAdmin())) return Response.json({ error: "Facilitators only" }, { status: 403 })
  try {
    const user = await currentUser()
    const [facts, stored] = await Promise.all([loadFacts(user), loadStored()])
    const steps = deriveSteps(facts, stored)
    return Response.json({ facts, steps, current: currentStep(steps) }, { headers: NO_STORE })
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : "Failed" }, { status: 500, headers: NO_STORE })
  }
}

export async function POST(req: Request) {
  if (!(await isLabAdmin())) return Response.json({ error: "Facilitators only" }, { status: 403 })
  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>
  const user = await currentUser()
  try {
    switch (body.action) {
      case "REGISTER": {
        const r = await register(user)
        if (r?.error) {
          await setStep("register", "ERROR", { error: String(r.error).slice(0, 300) }, user).catch(() => {})
          return Response.json(r, { status: 400 })
        }
        return Response.json(r)
      }
      case "SET_STEP": {
        const step = body.step as StepId
        const status = body.status as StepStatus
        if (!STEP_IDS.includes(step) || !SETTABLE[step]?.includes(status)) return Response.json({ error: "That step can't be set to that" }, { status: 400 })
        const detail = body.detail && typeof body.detail === "object" ? cleanDetail(body.detail as Record<string, unknown>) : null
        await setStep(step, status, detail, user)
        return Response.json({ saved: true })
      }
      case "START_JOB": {
        const count = Number(body.count)
        if (!Number.isInteger(count) || count < 1 || count > MAX_SEATS) return Response.json({ error: `Choose 1 to ${MAX_SEATS} attendees` }, { status: 400 })
        const existing = await querySnowflake("SELECT USER_NAME FROM BANKING_HOL.LAB.ATTENDEES")
        const background = body.background === true
        // in the browser, two seats a batch: each request finishes in about a minute, inside the app's request limit
        // even with four batches at once. In the background (a Snowflake task) there is no request limit: 25 a batch.
        const groups = batches(nextSeatNames(existing.map((r) => String(r.USER_NAME)), count), background ? BACKGROUND_BATCH : 2)
        const jobId = await startJob(groups, user, background)
        const target = Number(body.target)
        await setStep("attendees", "IN_PROGRESS", { target: Number.isInteger(target) && target > 0 ? target : count, jobId, background }, user)
        if (background) await startBackground()
        return Response.json({ jobId, background, batches: await jobBatches(jobId) })
      }
      case "RETRY_BACKGROUND": {
        if (typeof body.jobId !== "string" || !JOB_ID.test(body.jobId)) return Response.json({ error: "jobId is required" }, { status: 400 })
        await retryFailed(body.jobId)
        await startBackground()
        return Response.json({ jobId: body.jobId, background: true, batches: await jobBatches(body.jobId) })
      }
      case "JOB": {
        if (typeof body.jobId !== "string" || !JOB_ID.test(body.jobId)) return Response.json({ error: "jobId is required" }, { status: 400 })
        return Response.json({ jobId: body.jobId, batches: await jobBatches(body.jobId) })
      }
      case "RUN_BATCH": {
        if (typeof body.jobId !== "string" || !JOB_ID.test(body.jobId)) return Response.json({ error: "jobId is required" }, { status: 400 })
        const batchNo = Number(body.batchNo)
        const batch = (await jobBatches(body.jobId)).find((b) => b.batchNo === batchNo)
        if (!batch) return Response.json({ error: "No such batch" }, { status: 404 })
        if (batch.status === "DONE") return Response.json({ results: [], alreadyDone: true }, { headers: NO_STORE })
        // still running from a request the browser lost: don't start the same seats twice, let the page wait
        if (batch.busy) return Response.json({ results: [], running: true }, { headers: NO_STORE })
        await markBatch(body.jobId, batchNo, "RUNNING", 0, null)
        try {
          const r = await callVariant("CALL BANKING_HOL.LAB.ADD_ATTENDEES(?)", [
            JSON.stringify(batch.usernames.map((username) => ({ username, first_name: "Spare", last_name: "seat", spare: true }))),
          ])
          const results = (r?.results ?? []) as { username: string; status: string; message?: string }[]
          const bad = results.filter((x) => x.status === "failed" || x.status === "skipped")
          const ok = results.length - bad.length
          const failed = !results.length || bad.length > 0
          await markBatch(body.jobId, batchNo, failed ? "FAILED" : "DONE", ok, failed ? (bad[0]?.message ?? r?.error ?? "Nothing was made") : null)
          return Response.json({ ...r, failed }, { headers: NO_STORE })
        } catch (e) {
          const msg = e instanceof Error ? e.message : String(e)
          await markBatch(body.jobId, batchNo, "FAILED", 0, msg).catch(() => {})
          console.error(new Date().toISOString(), "[onboarding] batch failed", batchNo)
          return Response.json({ error: msg, failed: true }, { status: 500, headers: NO_STORE })
        }
      }
      default:
        return Response.json({ error: "Unknown action" }, { status: 400 })
    }
  } catch (e) {
    console.error(new Date().toISOString(), "[onboarding] failed", typeof body.action === "string" ? body.action : "")
    return Response.json({ error: e instanceof Error ? e.message : "Failed" }, { status: 500, headers: NO_STORE })
  }
}

/** Only short plain values: the record never holds passwords, tokens or names of people. */
function cleanDetail(d: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(d).slice(0, 10)) {
    if (!/^[a-z_]{1,30}$/i.test(k) || /pass|token|secret/i.test(k)) continue
    if (typeof v === "number" || typeof v === "boolean") out[k] = v
    else if (typeof v === "string") out[k] = v.slice(0, 100)
  }
  return out
}
