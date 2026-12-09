import { beforeEach, describe, expect, it, vi } from "vitest"

const store = vi.hoisted(() => ({
  getSnowday: vi.fn(), saveSnowday: vi.fn(), retireOthers: vi.fn(), getQuizzes: vi.fn(), listSnowdays: vi.fn(), history: vi.fn(),
  testResults: vi.fn(), undoSnowday: vi.fn(),
  getRun: vi.fn(), getQuiz: vi.fn(), answer: vi.fn(), openRun: vi.fn(), myAnswers: vi.fn(), scores: vi.fn(), startRun: vi.fn(), closeRun: vi.fn(), saveQuiz: vi.fn(),
}))
const mode = vi.hoisted(() => ({ isLabAdmin: vi.fn(), isLabHelper: vi.fn(), callVariant: vi.fn() }))
const sf = vi.hoisted(() => ({ querySnowflake: vi.fn() }))
const decks = vi.hoisted(() => ({ loadDeck: vi.fn(), saveDeck: vi.fn() }))
const help = vi.hoisted(() => ({ sendMessage: vi.fn() }))
vi.mock("@/lib/snowday-store", () => store)
vi.mock("@/lib/lab-mode", () => mode)
vi.mock("@/lib/snowflake", () => sf)
vi.mock("@/lib/slides-store", () => decks)
vi.mock("@/lib/helpdesk", () => help)
vi.mock("@/lib/lab", () => ({ currentUser: async () => "FAC" }))
vi.mock("@/lib/use-cases", () => ({ getUseCases: async () => [] }))
vi.mock("@/lib/quiz-generate", () => ({ generateQuiz: vi.fn() }))
vi.mock("@/lib/live-content", () => ({ getModule: vi.fn() }))
vi.mock("@/lib/snowday-context", () => {
  const modules = [{ code: "DE1", title: "Pipeline", minutes: 60 }, { code: "DA1", title: "Clients at risk", minutes: 45 }]
  return { snowdayContext: async () => ({ content: { pathways: {} }, modules, byCode: new Map(modules.map((m) => [m.code, m])), needs: new Map(), codes: new Set(["DE1", "DA1"]) }) }
})

import { POST as snowday } from "@/app/api/snowday/route"
import { POST as quiz } from "@/app/api/quiz/route"
import { defaultDeck } from "@/lib/slides"

const SID = "11111111-2222-3333-4444-555555555555"
const QID = "aaaaaaaa-2222-3333-4444-555555555555"
const RUN = "bbbbbbbb-2222-3333-4444-555555555555"
const spec = (withQuiz = true) => ({
  title: "Banking Snowday", timezone: "Europe/London",
  days: [{ date: "2027-03-10", start: "09:00", end: "17:00", blocks: [
    { key: "m1", kind: "module", code: "DE1", minutes: 60 },
    ...(withQuiz ? [{ key: "q1", kind: "quiz", minutes: 10, quizId: QID }] : []),
    { key: "l1", kind: "lunch", minutes: 45 },
  ] }],
})
const post = (fn: typeof snowday, body: unknown) => fn(new Request("http://x", { method: "POST", body: JSON.stringify(body) }))

beforeEach(() => {
  Object.values({ ...store, ...mode, ...sf, ...decks, ...help }).forEach((f) => f.mockReset())
  mode.isLabAdmin.mockResolvedValue(true)
  mode.isLabHelper.mockResolvedValue(true)
  sf.querySnowflake.mockResolvedValue([])
  store.saveSnowday.mockResolvedValue({ id: SID, version: 3 })
  store.getQuizzes.mockResolvedValue([{ id: QID, approved: true, quiz: { title: "Q", questions: [] } }])
  decks.loadDeck.mockResolvedValue({ deck: defaultDeck() })
})

describe("/api/snowday PUBLISH", () => {
  it("is for facilitators only", async () => {
    mode.isLabAdmin.mockResolvedValue(false)
    expect((await post(snowday, { action: "PUBLISH", id: SID })).status).toBe(403)
  })

  it("refuses while a quiz is unapproved", async () => {
    store.getSnowday.mockResolvedValue({ id: SID, version: 2, status: "TESTING", spec: spec() })
    store.getQuizzes.mockResolvedValue([{ id: QID, approved: false, quiz: { title: "Q", questions: [] } }])
    const r = await post(snowday, { action: "PUBLISH", id: SID, apply: {} })
    expect(r.status).toBe(400)
    expect(store.saveSnowday).not.toHaveBeenCalled()
  })

  it("applies only the outputs ticked", async () => {
    store.getSnowday.mockResolvedValue({ id: SID, version: 2, status: "TESTING", spec: spec(false) })
    const r = await (await post(snowday, { action: "PUBLISH", id: SID, apply: { slides: true } })).json()
    expect(r.done).toEqual(["slides"])
    expect(decks.saveDeck).toHaveBeenCalledOnce()
    expect(decks.saveDeck.mock.calls[0][0].slides.some((s: { id: string }) => s.id.startsWith("snowday-"))).toBe(true)
    expect(mode.callVariant).not.toHaveBeenCalled()
    expect(help.sendMessage).not.toHaveBeenCalled()
    expect(store.saveSnowday).toHaveBeenLastCalledWith(SID, expect.anything(), "PUBLISHED", expect.stringContaining("slides"), "FAC")
  })

  it("sets one session per day and broadcasts once", async () => {
    store.getSnowday.mockResolvedValue({ id: SID, version: 2, status: "DRAFT", spec: spec(false) })
    sf.querySnowflake.mockImplementation(async (sql: string) => (sql.includes("SHORT_URL") ? [{ S: "https://tinyurl.com/lab" }] : []))
    const r = await (await post(snowday, { action: "PUBLISH", id: SID, apply: { sessions: true, broadcast: true } })).json()
    expect(r.done).toEqual(["sessions", "broadcast"])
    expect(sf.querySnowflake.mock.calls.filter(([sql]) => String(sql).startsWith("INSERT INTO BANKING_HOL.LAB.LAB_SESSIONS"))).toHaveLength(1)
    expect(mode.callVariant).toHaveBeenCalledWith("CALL BANKING_HOL.LAB.SCHEDULE_SESSIONS(20)", [])
    expect(help.sendMessage).toHaveBeenCalledOnce()
    expect(help.sendMessage.mock.calls[0][1]).toBeNull()
    expect(help.sendMessage.mock.calls[0][2]).toContain("tinyurl.com/lab")
  })

  it("stops and does not publish when an output fails", async () => {
    store.getSnowday.mockResolvedValue({ id: SID, version: 2, status: "DRAFT", spec: spec(false) })
    mode.callVariant.mockRejectedValue(new Error("no EXECUTE TASK"))
    const r = await post(snowday, { action: "PUBLISH", id: SID, apply: { sessions: true, broadcast: true } })
    expect(r.status).toBe(500)
    expect(help.sendMessage).not.toHaveBeenCalled()
    expect(store.saveSnowday).not.toHaveBeenCalled()
  })
})

describe("/api/quiz ANSWER", () => {
  const q = { id: QID, approved: true, quiz: { title: "Q", questions: [{ q: "?", options: ["a", "b", "c", "d"], answer: 2, explain: "because" }] } }

  it("scores the attendee's own answer and refuses a closed quiz", async () => {
    store.getRun.mockResolvedValue({ runId: RUN, quizId: QID, status: "OPEN" })
    store.getQuiz.mockResolvedValue(q)
    store.answer.mockResolvedValue(true)
    const r = await (await post(quiz, { action: "ANSWER", run: RUN, question: 0, choice: 2, ms: 4000 })).json()
    expect(r.correct).toBe(true)
    expect(store.answer).toHaveBeenCalledWith(RUN, "FAC", 0, 2, true, 4000)
    store.getRun.mockResolvedValue({ runId: RUN, quizId: QID, status: "CLOSED" })
    expect((await post(quiz, { action: "ANSWER", run: RUN, question: 0, choice: 1 })).status).toBe(400)
  })

  it("won't start an unapproved quiz, and only facilitators write questions", async () => {
    store.getQuiz.mockResolvedValue({ ...q, approved: false })
    expect((await post(quiz, { action: "START", id: QID })).status).toBe(400)
    mode.isLabAdmin.mockResolvedValue(false)
    expect((await post(quiz, { action: "GENERATE", covers: ["DE1"] })).status).toBe(403)
  })
})
