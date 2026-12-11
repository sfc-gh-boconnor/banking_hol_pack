import { describe, expect, it } from "vitest"
import { batchesToRun, currentStep, deriveSteps, type OnboardingFacts } from "@/lib/onboarding"

const fresh: OnboardingFacts = { user: "FAC", registered: false, labDb: null, mode: null, shortUrl: null, attendees: 0, helpers: 0, openJob: null }
const status = (f: OnboardingFacts, stored = {}, now?: number) => Object.fromEntries(deriveSteps(f, stored, now).map((s) => [s.id, s.status]))

describe("onboarding: first-time facilitator", () => {
  it("starts at registering their own lab, with nothing done", () => {
    const steps = deriveSteps(fresh, {})
    expect(currentStep(steps)).toBe("register")
    expect(steps.every((s) => s.status === "NOT_STARTED")).toBe(true)
  })

  it("moves on to the lab type once their lab exists", () => {
    expect(currentStep(deriveSteps({ ...fresh, registered: true, labDb: "LAB_FAC" }, {}))).toBe("mode")
  })

  it("is ready when every required step is done and the optional ones skipped", () => {
    const f = { ...fresh, registered: true, mode: "MULTI" as const, attendees: 150 }
    const stored = { attendees: { status: "IN_PROGRESS", detail: { target: 150 } }, cards: { status: "DONE" }, short_link: { status: "SKIPPED" }, mfa: { status: "SKIPPED" }, helpers: { status: "SKIPPED" } }
    expect(status(f, stored).ready).toBe("DONE")
  })

  it("a standalone lab needs no attendees, cards or MFA", () => {
    const s = status({ ...fresh, registered: true, mode: "SINGLE" })
    expect([s.attendees, s.cards, s.mfa]).toEqual(["SKIPPED", "SKIPPED", "SKIPPED"])
    expect(s.ready).toBe("DONE")
  })
})

describe("onboarding: returning facilitator", () => {
  const base = { ...fresh, registered: true, mode: "MULTI" as const }

  it("resumes an unfinished provisioning job instead of starting again", () => {
    const steps = deriveSteps({ ...base, attendees: 60, openJob: { jobId: "j", total: 30, done: 12, failed: 0, pending: 18 } }, {})
    expect(steps.find((s) => s.id === "attendees")?.status).toBe("IN_PROGRESS")
    expect(currentStep(steps)).toBe("short_link")
  })

  it("says a background job is running rather than asking to resume it", () => {
    const s = deriveSteps({ ...base, attendees: 50, openJob: { jobId: "j", total: 6, done: 2, failed: 0, pending: 4, background: true } }, {}).find((x) => x.id === "attendees")!
    expect(s.status).toBe("IN_PROGRESS")
    expect(s.note).toContain("in the background")
  })

  it("flags failed batches so they can be retried", () => {
    const s = deriveSteps({ ...base, attendees: 140, openJob: { jobId: "j", total: 30, done: 28, failed: 2, pending: 0 } }, {}).find((x) => x.id === "attendees")!
    expect(s.status).toBe("ERROR")
    expect(s.note).toContain("2 batches failed")
  })

  it("asks for cards again when they were never saved (passwords are not stored)", () => {
    const s = deriveSteps({ ...base, attendees: 150 }, {}).find((x) => x.id === "cards")!
    expect(s.status).toBe("NOT_STARTED")
    expect(s.note).toContain("re-issue")
  })

  it("counts the cards as done when a room password is on: they can be printed at any time", () => {
    const withPw = deriveSteps({ ...base, attendees: 150, roomPassword: true }, {}).find((x) => x.id === "cards")!
    expect(withPw.status).toBe("DONE")
    expect(withPw.note).toContain("Room password")
    // no seats yet, or no room password: still to do
    expect(deriveSteps({ ...base, attendees: 0, roomPassword: true }, {}).find((x) => x.id === "cards")!.status).toBe("NOT_STARTED")
    expect(deriveSteps({ ...base, attendees: 150, roomPassword: false }, {}).find((x) => x.id === "cards")!.status).toBe("NOT_STARTED")
  })

  it("treats an MFA bypass that has run out as expired, not done", () => {
    const stored = { mfa: { status: "DONE", detail: { until: "2026-12-09T10:00:00Z" } } }
    expect(status(base, stored, Date.parse("2026-12-09T09:00:00Z")).mfa).toBe("DONE")
    expect(status(base, stored, Date.parse("2026-12-10T11:00:00Z")).mfa).toBe("EXPIRED")
  })

  it("re-runs only the batches that did not finish, in order", () => {
    const todo = batchesToRun([
      { batchNo: 3, usernames: ["C"], status: "FAILED" },
      { batchNo: 1, usernames: ["A"], status: "DONE" },
      { batchNo: 2, usernames: ["B"], status: "RUNNING" },
      { batchNo: 4, usernames: ["D"], status: "PENDING" },
    ])
    expect(todo.map((b) => b.batchNo)).toEqual([2, 3, 4])
  })
})

describe("onboarding: event partly set up in Admin", () => {
  it("credits what Admin already did and asks only for the rest", () => {
    const f = { ...fresh, registered: true, mode: "MULTI" as const, attendees: 40, helpers: 2 }
    const steps = deriveSteps(f, { attendees: { status: "IN_PROGRESS", detail: { target: 150 } } })
    const by = Object.fromEntries(steps.map((s) => [s.id, s]))
    expect(by.mode.status).toBe("DONE")
    expect(by.helpers.status).toBe("DONE")
    expect(by.short_link.status).toBe("NOT_STARTED")
    expect(by.attendees.status).toBe("PARTIAL")
    expect(by.attendees.note).toContain("add 110 more")
    expect(by.ready.status).toBe("NOT_STARTED")
  })

  it("counts a short link made in Admin as done", () => {
    expect(status({ ...fresh, shortUrl: "https://tinyurl.com/banking-lab" }).short_link).toBe("DONE")
  })
})
