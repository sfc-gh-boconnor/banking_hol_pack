import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it, vi } from "vitest"
import { SpareSeats } from "@/components/lab/walk-in-desk"
import { batches, nextSeatNames, runBatches, seatsCsv } from "@/lib/spare-seats"

vi.mock("@/components/lab/use-lab-mode", () => ({ useLabMode: () => ({}), postJson: vi.fn() }))

describe("numbered attendee setup", () => {
  it("shows the count field and create action directly in the wizard", () => {
    const html = renderToStaticMarkup(createElement(SpareSeats, { inline: true, existing: [], onAdded: vi.fn() }))
    expect(html).toContain('type="number"')
    expect(html).toContain('max="500"')
    expect(html).toContain("Create 10 attendees")
  })

  it("keeps the quick-add dialog trigger in the admin panel", () => {
    const html = renderToStaticMarkup(createElement(SpareSeats, { existing: [], onAdded: vi.fn() }))
    expect(html).toContain("Quick add by number")
    expect(html).not.toContain('type="number"')
  })
})

describe("runBatches", () => {
  it("keeps at most `parallel` in flight and returns results in batch order", async () => {
    let live = 0, peak = 0
    const done: number[] = []
    const out = await runBatches([[1], [2], [3], [4], [5], [6]], async (g) => {
      live++; peak = Math.max(peak, live)
      await new Promise((r) => setTimeout(r, 10 * (7 - g[0])))
      live--
      return g[0] * 10
    }, (g) => done.push(g[0]), 4)
    expect(peak).toBe(4)
    expect(out).toEqual([10, 20, 30, 40, 50, 60])
    expect(done.sort()).toEqual([1, 2, 3, 4, 5, 6])
  })
})

describe("nextSeatNames", () => {
  it("starts at ATTENDEE_001", () => {
    expect(nextSeatNames([], 3)).toEqual(["ATTENDEE_001", "ATTENDEE_002", "ATTENDEE_003"])
  })
  it("carries on after the highest seat, so adding more on the day never clashes", () => {
    expect(nextSeatNames(["attendee_001", "ATTENDEE_150", "ADA.LOVELACE", "WALKIN_07"], 2)).toEqual(["ATTENDEE_151", "ATTENDEE_152"])
  })
  it("goes past 999 without clashing", () => {
    expect(nextSeatNames(["ATTENDEE_999"], 1)).toEqual(["ATTENDEE_1000"])
  })
})

describe("batches", () => {
  it("splits 150 into 30 batches of 5", () => {
    const b = batches(Array.from({ length: 150 }, (_, i) => i))
    expect(b.length).toBe(30)
    expect(b.every((x) => x.length === 5)).toBe(true)
  })
})

describe("seatsCsv", () => {
  it("quotes every field", () => {
    expect(seatsCsv([{ username: "ATTENDEE_001", password: 'a"b' }], "https://s", "https://a").split("\n")).toEqual([
      "username,one_time_password,sign_in,lab_companion",
      '"ATTENDEE_001","a""b","https://s","https://a"',
    ])
  })
})

describe("seatCardsPdf", () => {
  it("puts eight cards on each A4 page", async () => {
    const { seatCardsPdf } = await import("@/lib/seat-cards-pdf")
    const seats = Array.from({ length: 9 }, (_, i) => ({ username: `ATTENDEE_${String(i + 1).padStart(3, "0")}`, password: "Example1Password2x" }))
    const text = await (await seatCardsPdf(seats, "https://example.snowflakecomputing.app", null)).text()
    expect(text.startsWith("%PDF")).toBe(true)
    expect(text.match(/\/Type \/Page\b/g)?.length).toBe(2)
  })
})
