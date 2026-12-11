import { readFileSync } from "node:fs"
import { join } from "node:path"
import { describe, expect, it } from "vitest"
import { DEMO_STOPS, isDemoStop } from "@/lib/demo-stops"
import { DEMO_AGENTS, STOP_QUERIES } from "@/lib/demo"
import { invalidReason } from "@/lib/use-cases"

const content = JSON.parse(readFileSync(join(__dirname, "../../../content/lab-content.json"), "utf8"))
const MODULE_CODES = new Set<string>(content.modules.map((m: { code: string }) => m.code))
const USE_CASES = JSON.parse(readFileSync(join(__dirname, "../../lib/use-cases.json"), "utf8")) as any[]

describe("executive demo stops", () => {
  it("knows the investment banking tour", () => {
    for (const s of ["sentiment", "signal", "model", "picks", "holly"]) expect(isDemoStop("ib", s), s).toBe(true)
    expect(isDemoStop("ib", "live")).toBe(false)
    expect(isDemoStop("corporate", "live")).toBe(true)
  })

  it("rejects unknown tours, including inherited object keys", () => {
    expect(isDemoStop("markets", "sentiment")).toBe(false)
    expect(isDemoStop("toString", "length")).toBe(false)
    expect(isDemoStop("__proto__", "sentiment")).toBe(false)
  })

  it("every use case's demo link names a real stop, and earnings calls open the IB tour", () => {
    for (const u of USE_CASES) expect(invalidReason(u, MODULE_CODES), u.id).toBeNull()
    expect(USE_CASES.find((u) => u.id === "earnings-call-signals")?.demo).toEqual({ tour: "ib", stop: "sentiment" })
    expect(USE_CASES.find((u) => u.id === "equity-research-assistant")?.demo).toEqual({ tour: "ib", stop: "holly" })
    expect(Object.keys(DEMO_STOPS)).toEqual(["retail", "corporate", "ib"])
  })

  it("Holly's stop has its own queries, and only the demo's own data", () => {
    const q = STOP_QUERIES["ib-holly"]
    expect(Object.keys(q)).toEqual(["counts", "prices"])
    for (const sql of Object.values(q)) { expect(sql).toContain("BANKING_DEMO.RESEARCH"); expect(sql).not.toContain("BANKING_HOL") }
    expect(DEMO_AGENTS).toEqual({ exec: "DEMO_EXEC_ASSISTANT", holly: "DEMO_HOLLY" })
  })
})
