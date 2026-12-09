import { describe, expect, it } from "vitest"
import {
  agendaText, dependencies, generateDays, mergeAgendaIntoDeck, rankScores, timeline, toAgendaSlides, today, toSessions, validateQuiz,
  validateSnowday, warnings, zonedInstant, type ModuleInfo, type SnowdaySpec,
} from "@/lib/snowday"
import { lintDeck } from "@/lib/slide-layout"
import { validateDeck, defaultDeck } from "@/lib/slides"

const MODS: ModuleInfo[] = [
  { code: "DE1", title: "Build the payments pipeline", minutes: 60, fastForward: true },
  { code: "DA1", title: "Find the clients at risk", minutes: 45, fastForward: true },
  { code: "AI1", title: "Ask the data in plain English", minutes: 50 },
  { code: "GOV1", title: "Protect sensitive client data", minutes: null },
]
const byCode = new Map(MODS.map((m) => [m.code, m]))
const codes = new Set(MODS.map((m) => m.code))

function oneDay(): SnowdaySpec {
  const { days } = generateDays({ modules: MODS, days: [{ date: "2027-03-10", start: "09:00", end: "17:00", lunchAt: "12:30" }] })
  return { title: "Banking Snowday", timezone: "Europe/London", days }
}

describe("snowday: validate", () => {
  it("accepts a generated day", () => {
    expect(validateSnowday(oneDay(), codes).ok).toBe(true)
  })
  it("refuses an unknown lab, a block too long and two lunches", () => {
    const s = oneDay()
    const bad = (mut: (x: SnowdaySpec) => void) => { const c = structuredClone(s); mut(c); return validateSnowday(c, codes) }
    expect(bad((c) => { c.days[0].blocks[1] = { ...c.days[0].blocks[1], kind: "module", code: "ZZ9" } }).ok).toBe(false)
    expect(bad((c) => { c.days[0].blocks[0].minutes = 500 }).ok).toBe(false)
    expect(bad((c) => { c.days[0].blocks.push({ key: "l2", kind: "lunch", minutes: 30 }, { key: "l3", kind: "lunch", minutes: 30 }) }).ok).toBe(false)
    expect(bad((c) => { c.timezone = "Mars/Olympus" }).ok).toBe(false)
    expect(bad((c) => { c.days = Array.from({ length: 9 }, (_, i) => ({ ...c.days[0], date: `2027-03-${10 + i}`, blocks: [] })) }).ok).toBe(false)
  })
})

describe("snowday: generate", () => {
  it("adds a welcome, lunch near 12:30, breaks, quizzes and a wrap-up", () => {
    const s = oneDay()
    const t = timeline(s.days[0])
    expect(t[0].kind).toBe("talk")
    const lunch = t.find((b) => b.kind === "lunch")!
    expect(Math.abs(lunch.startMin - (12 * 60 + 30))).toBeLessThanOrEqual(60)
    expect(t.filter((b) => b.kind === "quiz").length).toBeGreaterThanOrEqual(1)
    expect(t.filter((b) => b.kind === "module").map((b) => b.code)).toEqual(["DE1", "DA1", "AI1", "GOV1"])
    expect(t[t.length - 1].title).toMatch(/Wrap-up/)
    expect(t[t.length - 1].endMin).toBeLessThanOrEqual(17 * 60)
  })
  it("carries labs that don't fit to the next day, and reports what fits nowhere", () => {
    const two = generateDays({ modules: MODS, days: [{ date: "2027-03-10", start: "09:00", end: "11:30" }, { date: "2027-03-11", start: "09:00", end: "11:00" }] })
    const d1 = two.days[0].blocks.filter((b) => b.kind === "module").map((b) => b.code)
    const d2 = two.days[1].blocks.filter((b) => b.kind === "module").map((b) => b.code)
    expect(d1.length).toBeGreaterThan(0)
    expect(d2[0]).toBe(MODS[d1.length].code)
    expect([...d1, ...d2, ...two.leftOver]).toEqual(MODS.map((m) => m.code))
  })
})

describe("snowday: warnings", () => {
  it("notes a missing estimate, a lab before what it builds on and an overrun", () => {
    const s = oneDay()
    s.days[0].end = "10:00"
    const w = warnings(s, byCode, new Map([["DA1", ["DE1"]], ["DE1", ["DA1"]]])).map((x) => x.text).join(" | ")
    expect(w).toMatch(/GOV1 has no time estimate/)
    expect(w).toMatch(/DE1 builds on DA1.*Fast-forward covers it/)
    expect(w).toMatch(/runs to .* after its 10:00 finish/)
  })
})

describe("snowday: outputs", () => {
  it("makes agenda slides that pass the slide rules and continue after eight rows", () => {
    const s = oneDay()
    const slides = toAgendaSlides(s, byCode)
    expect(slides.length).toBe(Math.ceil(timeline(s.days[0]).length / 8))
    expect(slides.every((x) => x.items!.length <= 8 && x.items!.every((i) => /^\d\d:\d\d$/.test(i.body!)))).toBe(true)
    const deck = mergeAgendaIntoDeck(defaultDeck(), slides)
    const v = validateDeck(deck)
    expect(v.ok).toBe(true)
    expect(lintDeck(deck.slides)).toEqual([])
    expect(deck.slides[deck.slides.length - 1].layout).toBe("signin")
    // publishing again replaces, never duplicates
    expect(mergeAgendaIntoDeck(deck, slides).slides.length).toBe(deck.slides.length)
  })
  it("gives one compute session per day in the event's time zone", () => {
    const s = oneDay()
    const [only] = toSessions(s)
    expect(only.start).toBe("2027-03-10T09:00:00.000Z") // London is on GMT in March before the clocks change
    expect(new Date(only.end).getTime()).toBeGreaterThan(new Date(only.start).getTime())
    expect(zonedInstant("2027-07-01", "09:00", "Europe/London").toISOString()).toBe("2027-07-01T08:00:00.000Z")
    expect(zonedInstant("2027-07-01", "09:00", "America/New_York").toISOString()).toBe("2027-07-01T13:00:00.000Z")
  })
  it("writes the agenda as plain text with the link", () => {
    expect(agendaText(oneDay(), byCode, "https://tinyurl.com/x")).toMatch(/^Banking Snowday[\s\S]*09:00  Welcome[\s\S]*tinyurl\.com\/x$/)
  })
})

describe("snowday: today", () => {
  const s = oneDay()
  it("finds the block running now and the next break", () => {
    const t = today(s, new Date("2027-03-10T09:20:00Z"))!
    expect(t.dayIndex).toBe(0)
    expect(t.blocks.find((b) => b.key === t.nowKey)!.code).toBe("DE1")
    expect(t.nextBreakIn).toBeGreaterThan(0)
  })
  it("is empty on a day outside the Snowday", () => {
    expect(today(s, new Date("2027-03-12T10:00:00Z"))).toBeNull()
  })
  it("has no current block before the start", () => {
    expect(today(s, new Date("2027-03-10T07:00:00Z"))!.nowKey).toBeNull()
  })
})

describe("snowday: dependencies", () => {
  it("reads module codes and Fast-forward scripts from Prerequisites, ignoring the core setup modules", () => {
    const { needs, fastForward } = dependencies(
      [
        { code: "C1", prerequisites: "C0" },
        { code: "DE1", prerequisites: "Core C1 only" },
        { code: "DA1", prerequisites: "`setup/catchup/core_analytics.sql` (or DE1)" },
        { code: "OPS1", prerequisites: "DA2 (`SV_CLIENT_360`), or run `client_360.sql` if you skipped it" },
        { code: "DA2", prerequisites: "DA1" },
      ],
      [{ id: "core_analytics", modules: ["DE1", "DA1"] }, { id: "client_360", modules: ["DA2", "GOV6"] }],
    )
    expect(needs.get("DE1")).toBeUndefined()
    expect(needs.get("DA1")).toEqual(["DE1"])
    expect(needs.get("OPS1")?.sort()).toEqual(["DA2", "GOV6"])
    expect(fastForward.has("DA1") && fastForward.has("OPS1")).toBe(true)
    expect(fastForward.has("DA2")).toBe(false)
  })
})

describe("snowday: quizzes", () => {
  const q = { q: "Where does each attendee build?", options: ["Their own database", "BANKING_HOL", "A stage", "Nowhere"], answer: 0, explain: "LAB_<USER>" }
  it("accepts four distinct options with one answer", () => {
    expect(validateQuiz({ title: "Morning", questions: [q] }).ok).toBe(true)
  })
  it("refuses three options, repeated options and no answer", () => {
    expect(validateQuiz({ questions: [{ ...q, options: q.options.slice(0, 3) }] }).ok).toBe(false)
    expect(validateQuiz({ questions: [{ ...q, options: ["a", "A", "b", "c"] }] }).ok).toBe(false)
    expect(validateQuiz({ questions: [{ ...q, answer: 7 }] }).ok).toBe(false)
  })
  it("ranks by correct answers, then speed", () => {
    const r = rankScores([{ user: "A", name: "Ann", correct: 3, ms: 9000 }, { user: "B", name: "Bo", correct: 4, ms: 20000 }, { user: "C", name: "Cy", correct: 3, ms: 5000 }])
    expect(r.map((x) => x.user)).toEqual(["B", "C", "A"])
  })
})
