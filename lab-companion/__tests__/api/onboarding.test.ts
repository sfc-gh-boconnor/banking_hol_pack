import { beforeEach, describe, expect, it, vi } from "vitest"

const store = vi.hoisted(() => ({
  jobBatches: vi.fn(), markBatch: vi.fn(), setStep: vi.fn(), register: vi.fn(), startJob: vi.fn(), loadFacts: vi.fn(), loadStored: vi.fn(),
  startBackground: vi.fn(), retryFailed: vi.fn(),
}))
const mode = vi.hoisted(() => ({ isLabAdmin: vi.fn(), callVariant: vi.fn() }))
vi.mock("@/lib/onboarding-store", () => store)
vi.mock("@/lib/lab-mode", () => mode)
vi.mock("@/lib/lab", () => ({ currentUser: async () => "FAC_USER" }))
vi.mock("@/lib/snowflake", () => ({ querySnowflake: vi.fn(async () => [{ USER_NAME: "ATTENDEE_001" }]) }))

import { GET, POST } from "@/app/api/onboarding/route"

const JOB = "0b9d1e2a-1111-2222-3333-444455556666"
const post = (body: unknown) => POST(new Request("http://x/api/onboarding", { method: "POST", body: JSON.stringify(body) }))

beforeEach(() => {
  Object.values(store).forEach((f) => f.mockReset())
  store.setStep.mockResolvedValue(undefined)
  store.markBatch.mockResolvedValue(undefined)
  mode.isLabAdmin.mockResolvedValue(true)
  mode.callVariant.mockReset()
})

describe("/api/onboarding", () => {
  it("is for facilitators only", async () => {
    mode.isLabAdmin.mockResolvedValue(false)
    expect((await GET()).status).toBe(403)
    expect((await post({ action: "REGISTER" })).status).toBe(403)
  })

  it("registers the signed-in facilitator, never a name from the request", async () => {
    store.register.mockResolvedValue({ lab_db: "LAB_FAC_USER" })
    await post({ action: "REGISTER", user: "SOMEONE_ELSE" })
    expect(store.register).toHaveBeenCalledWith("FAC_USER")
  })

  it("records a failed registration so the step shows it", async () => {
    store.register.mockResolvedValue({ error: "isn't a facilitator" })
    expect((await post({ action: "REGISTER" })).status).toBe(400)
    expect(store.setStep).toHaveBeenCalledWith("register", "ERROR", expect.anything(), "FAC_USER")
  })

  it("never starts a batch that is still busy on the server", async () => {
    store.jobBatches.mockResolvedValue([{ batchNo: 5, usernames: ["ATTENDEE_009"], status: "RUNNING", busy: true }])
    const r = await (await post({ action: "RUN_BATCH", jobId: JOB, batchNo: 5 })).json()
    expect(r.running).toBe(true)
    expect(mode.callVariant).not.toHaveBeenCalled()
    expect(store.markBatch).not.toHaveBeenCalled()
  })

  it("plans new seats two to a batch", async () => {
    store.startJob.mockResolvedValue(JOB)
    store.jobBatches.mockResolvedValue([])
    await post({ action: "START_JOB", count: 5, target: 6 })
    expect((store.startJob.mock.calls[0][0] as string[][]).map((g) => g.length)).toEqual([2, 2, 1])
  })

  it("never runs a finished batch again", async () => {
    store.jobBatches.mockResolvedValue([{ batchNo: 1, usernames: ["ATTENDEE_002"], status: "DONE" }])
    const r = await (await post({ action: "RUN_BATCH", jobId: JOB, batchNo: 1 })).json()
    expect(r.alreadyDone).toBe(true)
    expect(mode.callVariant).not.toHaveBeenCalled()
  })

  it("marks a batch failed when any seat in it fails, so Retry picks it up", async () => {
    store.jobBatches.mockResolvedValue([{ batchNo: 2, usernames: ["ATTENDEE_006", "ATTENDEE_007"], status: "FAILED" }])
    mode.callVariant.mockResolvedValue({ results: [{ username: "ATTENDEE_006", status: "existing" }, { username: "ATTENDEE_007", status: "failed", message: "boom" }] })
    const res = await post({ action: "RUN_BATCH", jobId: JOB, batchNo: 2 })
    expect(res.headers.get("Cache-Control")).toBe("no-store")
    expect(store.markBatch).toHaveBeenLastCalledWith(JOB, 2, "FAILED", 1, "boom")
  })

  it("marks a batch done when every seat is made or already existed", async () => {
    store.jobBatches.mockResolvedValue([{ batchNo: 3, usernames: ["ATTENDEE_011"], status: "PENDING" }])
    mode.callVariant.mockResolvedValue({ results: [{ username: "ATTENDEE_011", status: "created", password: "Pw-1" }] })
    await post({ action: "RUN_BATCH", jobId: JOB, batchNo: 3 })
    expect(store.markBatch).toHaveBeenLastCalledWith(JOB, 3, "DONE", 1, null)
  })

  it("plans new seats after the highest one already in the lab", async () => {
    store.startJob.mockResolvedValue(JOB)
    store.jobBatches.mockResolvedValue([])
    await post({ action: "START_JOB", count: 7, target: 8 })
    const groups = store.startJob.mock.calls[0][0] as string[][]
    expect(groups.flat()[0]).toBe("ATTENDEE_002")
    expect(groups.flat()).toHaveLength(7)
    expect(store.setStep).toHaveBeenCalledWith("attendees", "IN_PROGRESS", { target: 8, jobId: JOB, background: false }, "FAC_USER")
    expect(store.startBackground).not.toHaveBeenCalled()
  })

  it("hands a background job to Snowflake in batches of 25, with no passwords in the response", async () => {
    store.startJob.mockResolvedValue(JOB)
    store.jobBatches.mockResolvedValue([])
    const r = await (await post({ action: "START_JOB", count: 60, target: 61, background: true })).json()
    expect((store.startJob.mock.calls[0][0] as string[][]).map((g) => g.length)).toEqual([25, 25, 10])
    expect(store.startJob.mock.calls[0][2]).toBe(true)   // flagged, so the runner never takes a browser run's batches
    expect(store.startBackground).toHaveBeenCalledTimes(1)
    expect(store.setStep).toHaveBeenCalledWith("attendees", "IN_PROGRESS", { target: 61, jobId: JOB, background: true }, "FAC_USER")
    expect(r.background).toBe(true)
    expect(JSON.stringify(r)).not.toMatch(/password/i)
    expect(mode.callVariant).not.toHaveBeenCalled()
  })

  it("retries a background job's failed batches and starts the runner again", async () => {
    store.jobBatches.mockResolvedValue([])
    await post({ action: "RETRY_BACKGROUND", jobId: JOB })
    expect(store.retryFailed).toHaveBeenCalledWith(JOB)
    expect(store.startBackground).toHaveBeenCalledTimes(1)
    expect((await post({ action: "RETRY_BACKGROUND", jobId: "nope" })).status).toBe(400)
  })

  it("refuses steps the wizard can't set, and keeps secrets out of the record", async () => {
    expect((await post({ action: "SET_STEP", step: "ready", status: "DONE" })).status).toBe(400)
    await post({ action: "SET_STEP", step: "mfa", status: "DONE", detail: { until: "2026-12-10T09:00:00Z", password: "x", token: "y" } })
    expect(store.setStep).toHaveBeenCalledWith("mfa", "DONE", { until: "2026-12-10T09:00:00Z" }, "FAC_USER")
  })

  it("rejects a malformed job id", async () => {
    expect((await post({ action: "RUN_BATCH", jobId: "x' OR 1=1", batchNo: 1 })).status).toBe(400)
  })
})
