import { readFileSync } from "node:fs"
import { join } from "node:path"
import { describe, expect, it } from "vitest"
import type { Module } from "@/lib/content"
import { cleanModule } from "@/lib/live-content"
import { CHECKS } from "@/lib/checks"

// The bundle sync-content writes (content/lab-content.json at the repo root): the app doesn't ship it
const content = JSON.parse(readFileSync(join(__dirname, "../../../content/lab-content.json"), "utf8"))
const MODULES = content.modules as Module[]

describe("lab content", () => {
  it("every step's Check refers to a real check for its module", () => {
    for (const m of MODULES) {
      const ids = (CHECKS[m.code] ?? []).map((c) => c.id)
      for (const s of m.steps) if (s.checkId) expect(ids, `${m.code}: ${s.title}`).toContain(s.checkId)
    }
  })

  it("every module is led by Cortex Code prompts", () => {
    for (const m of MODULES) expect(m.steps.filter((s) => s.prompt).length, m.code).toBeGreaterThan(0)
  })

  it("the bundle carries the checks the app runs", () => {
    expect(content.checks).toEqual(JSON.parse(JSON.stringify(CHECKS)))
  })

  it("cleanModule keeps a module intact and drops unknown checks", () => {
    const m = MODULES.find((x) => x.code === "APP2")!
    const clean = cleanModule(m, new Set())
    expect(clean?.steps.length).toBe(m.steps.length)
    expect(clean?.steps.every((s) => s.checkId === "")).toBe(true)
  })
})
