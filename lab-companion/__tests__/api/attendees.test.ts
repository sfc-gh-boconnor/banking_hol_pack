import { describe, it, expect, vi, beforeEach } from "vitest"

const callVariant = vi.fn()
let admin = true
vi.mock("@/lib/lab-mode", () => ({
  callVariant: (...a: unknown[]) => callVariant(...a),
  isLabAdmin: async () => admin,
  isLabHelper: async () => admin,
}))
vi.mock("@/lib/snowflake", () => ({ querySnowflake: vi.fn(async () => []) }))
vi.mock("@/lib/capacity", () => ({ applyCapacity: vi.fn(async () => ({ warnings: [] })) }))
vi.mock("@/lib/remove-attendee", () => ({ removeAttendee: vi.fn() }))

import { PATCH } from "@/app/api/attendees/route"

const patch = (body: unknown) =>
  PATCH(new Request("http://x/api/attendees", { method: "PATCH", body: JSON.stringify(body), headers: { "Content-Type": "application/json" } }))

describe("PATCH /api/attendees room password", () => {
  beforeEach(() => {
    callVariant.mockReset()
    admin = true
  })

  it("refuses anyone who isn't a facilitator", async () => {
    admin = false
    const r = await patch({ action: "ROOM_PASSWORD_GET" })
    expect(r.status).toBe(403)
    expect(callVariant).not.toHaveBeenCalled()
  })

  it("STATUS never returns the password, even if the procedure did", async () => {
    callVariant.mockResolvedValue({ enabled: true, set_by: "FACILITATOR", password: "FAKE_fixture_leak" })
    const r = await patch({ action: "ROOM_PASSWORD_STATUS" })
    const body = await r.json()
    expect(callVariant).toHaveBeenCalledWith("CALL BANKING_HOL.LAB.ROOM_PASSWORD(?, ?)", ["STATUS", ""])
    expect(body).toEqual({ enabled: true, set_by: "FACILITATOR" })
    expect(r.headers.get("Cache-Control")).toBe("no-store")
  })

  it("GET returns it for reprinting cards, uncached", async () => {
    callVariant.mockResolvedValue({ enabled: true, password: "FAKE_fixture_get" })
    const r = await patch({ action: "ROOM_PASSWORD_GET" })
    expect((await r.json()).password).toBe("FAKE_fixture_get")
    expect(r.headers.get("Cache-Control")).toBe("no-store")
  })

  it("SET passes a typed value through, trimmed and capped, and bubbles policy errors as 400", async () => {
    callVariant.mockResolvedValue({ error: "The room password needs 14 to 64 characters" })
    const r = await patch({ action: "ROOM_PASSWORD_SET", value: "  short  " })
    expect(callVariant).toHaveBeenCalledWith("CALL BANKING_HOL.LAB.ROOM_PASSWORD(?, ?)", ["SET", "short"])
    expect(r.status).toBe(400)
  })

  it("SET with no value asks the procedure to generate one", async () => {
    callVariant.mockResolvedValue({ enabled: true, password: "FAKE_fixture_gen", applied: 150, failed: [] })
    const r = await patch({ action: "ROOM_PASSWORD_SET" })
    expect(callVariant).toHaveBeenCalledWith("CALL BANKING_HOL.LAB.ROOM_PASSWORD(?, ?)", ["SET", ""])
    expect((await r.json()).applied).toBe(150)
  })

  it("OFF never returns a password and a failure never echoes the value", async () => {
    callVariant.mockRejectedValueOnce(new Error("setting FAKE_fixture_typed failed"))
    const r = await patch({ action: "ROOM_PASSWORD_SET", value: "FAKE_fixture_typed" })
    const body = await r.json()
    expect(r.status).toBe(500)
    expect(JSON.stringify(body)).not.toContain("FAKE_fixture_typed")
    callVariant.mockResolvedValue({ enabled: false, password: "x" })
    expect(await (await patch({ action: "ROOM_PASSWORD_OFF" })).json()).toEqual({ enabled: false })
  })
})
