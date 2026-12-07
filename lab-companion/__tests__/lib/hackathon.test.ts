import { describe, expect, it } from "vitest"
import { execFileSync } from "node:child_process"
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { crc32, zipText } from "@/lib/zip"
import { deadlinePassed, weightedScore } from "@/lib/hackathon-score"

const criteria = [
  { CRITERION: "IMPACT", MAX_SCORE: 10, WEIGHT: 1.5 },
  { CRITERION: "AI", MAX_SCORE: 10, WEIGHT: 1.5 },
  { CRITERION: "GOVERNANCE", MAX_SCORE: 10, WEIGHT: 1 },
  { CRITERION: "TECHNICAL", MAX_SCORE: 10, WEIGHT: 1 },
  { CRITERION: "EXPERIENCE", MAX_SCORE: 10, WEIGHT: 1 },
  { CRITERION: "PRESENTATION", MAX_SCORE: 10, WEIGHT: 0.5 },
]

describe("weightedScore", () => {
  it("matches LAB.HACK_LEADERBOARD: unscored criteria count as zero", () => {
    // checked on the ylflhs account: Blue Herons 8 and 9 -> 39.2, Red Kites 5 -> 11.5
    expect(weightedScore(criteria, [{ CRITERION: "IMPACT", SCORE: 8 }, { CRITERION: "AI", SCORE: 9 }])).toBe(39.2)
    expect(weightedScore(criteria, [{ CRITERION: "IMPACT", SCORE: 5 }])).toBe(11.5)
  })

  it("averages the judges' scores for a criterion", () => {
    expect(weightedScore(criteria, [{ CRITERION: "IMPACT", SCORE: 10 }, { CRITERION: "IMPACT", SCORE: 6 }])).toBe(18.5)
  })

  it("is 100 when everything is full marks, and 0 with nothing or no criteria", () => {
    expect(weightedScore(criteria, criteria.map((c) => ({ CRITERION: c.CRITERION, SCORE: 10 })))).toBe(100)
    expect(weightedScore(criteria, [])).toBe(0)
    expect(weightedScore([], [{ CRITERION: "IMPACT", SCORE: 10 }])).toBe(0)
  })
})

describe("deadlinePassed", () => {
  const now = new Date("2026-12-10T16:00:30Z")
  it("never passes without a deadline", () => {
    expect(deadlinePassed("", now)).toBe(false)
    expect(deadlinePassed(null, now)).toBe(false)
  })
  it("reads a typed deadline as UTC", () => {
    expect(deadlinePassed("2026-12-10 16:00", now)).toBe(true)
    expect(deadlinePassed("2026-12-10 17:00", now)).toBe(false)
    expect(deadlinePassed("2026-12-10T18:00:00+02:00", now)).toBe(true)
  })
})

describe("zipText", () => {
  it("computes the standard CRC32", () => {
    expect(crc32(new TextEncoder().encode("123456789"))).toBe(0xcbf43926)
  })

  it("makes a zip that unzip accepts, with the same contents", () => {
    const files = [
      { path: "README.md", content: "# Blue Herons\n£ café\n" },
      { path: "data/ANALYTICS.WATCHLIST.sql", content: "INSERT INTO t VALUES (1);\n" },
    ]
    const dir = mkdtempSync(join(tmpdir(), "hackzip-"))
    const zip = join(dir, "x.zip")
    writeFileSync(zip, zipText(files, new Date("2026-12-07T10:00:00Z")))
    expect(execFileSync("unzip", ["-tq", zip]).toString()).toContain("No errors detected")
    expect(execFileSync("unzip", ["-p", zip, "data/ANALYTICS.WATCHLIST.sql"]).toString()).toBe(files[1].content)
    expect(execFileSync("unzip", ["-p", zip, "README.md"]).toString()).toBe(files[0].content)
    expect(readFileSync(zip).length).toBeGreaterThan(100)
  })

  it("refuses a path that climbs out of the archive", () => {
    expect(() => zipText([{ path: "../evil.sql", content: "x" }])).toThrow()
    expect(() => zipText([{ path: "a//b.sql", content: "x" }])).toThrow()
  })
})
