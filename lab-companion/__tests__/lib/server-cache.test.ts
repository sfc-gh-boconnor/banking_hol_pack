import { afterEach, describe, expect, it, vi } from "vitest"
import { cached, clearCache } from "@/lib/server-cache"
import { BusyError, createGate } from "@/lib/ask-guard"

describe("server cache", () => {
  afterEach(() => { clearCache(); vi.useRealTimers() })

  it("50 parallel calls make one load", async () => {
    const load = vi.fn(async () => { await new Promise((r) => setTimeout(r, 10)); return 42 })
    const out = await Promise.all(Array.from({ length: 50 }, () => cached("k", 1000, load)))
    expect(out.every((v) => v === 42)).toBe(true)
    expect(load).toHaveBeenCalledTimes(1)
  })

  it("serves the value while fresh, then the stale value while one reload runs", async () => {
    let t = 0
    const now = () => t
    const load = vi.fn(async () => t)
    expect(await cached("k", 1000, load, now)).toBe(0)
    t = 999
    expect(await cached("k", 1000, load, now)).toBe(0)
    t = 1001
    // expired: served stale at once, and one reload starts (not one per caller)
    expect(await Promise.all([cached("k", 1000, load, now), cached("k", 1000, load, now)])).toEqual([0, 0])
    expect(load).toHaveBeenCalledTimes(2)
    await new Promise((r) => setTimeout(r, 0))
    expect(await cached("k", 1000, load, now)).toBe(1001)
  })

  it("waits for a fresh value once the stale one is more than 10 TTLs old", async () => {
    let t = 0
    const load = vi.fn(async () => t)
    await cached("k", 1000, load, () => t)
    t = 10_001
    expect(await cached("k", 1000, load, () => t)).toBe(10_001)
  })

  it("keeps the stale value when a background reload fails", async () => {
    let t = 0
    const load = vi.fn().mockResolvedValueOnce("good").mockRejectedValueOnce(new Error("blip")).mockResolvedValueOnce("better")
    expect(await cached("k", 1000, load, () => t)).toBe("good")
    t = 1500
    expect(await cached("k", 1000, load, () => t)).toBe("good")
    await new Promise((r) => setTimeout(r, 0))
    expect(await cached("k", 1000, load, () => t)).toBe("good")  // the failed reload left it; this call reloads again
    await new Promise((r) => setTimeout(r, 0))
    expect(await cached("k", 1000, load, () => t)).toBe("better")
  })

  it("never caches a failure", async () => {
    const load = vi.fn().mockRejectedValueOnce(new Error("boom")).mockResolvedValueOnce("ok")
    await expect(cached("k", 1000, load)).rejects.toThrow("boom")
    expect(await cached("k", 1000, load)).toBe("ok")
  })

  it("keeps keys apart", async () => {
    expect(await cached("a", 1000, async () => "a")).toBe("a")
    expect(await cached("b", 1000, async () => "b")).toBe("b")
  })
})

describe("assistant concurrency guard", () => {
  it("runs at most the limit at once and queues the rest", async () => {
    const gate = createGate(6, 20_000)
    let running = 0
    let peak = 0
    const work = async () => { running++; peak = Math.max(peak, running); await new Promise((r) => setTimeout(r, 5)); running--; return 1 }
    const out = await Promise.all(Array.from({ length: 20 }, () => gate.run(work)))
    expect(out).toHaveLength(20)
    expect(peak).toBe(6)
    expect(gate.stats()).toEqual({ active: 0, waiting: 0 })
  })

  it("turns a caller away politely after the wait", async () => {
    vi.useFakeTimers()
    const gate = createGate(1, 20_000)
    let finish!: () => void
    const first = gate.run(() => new Promise<void>((r) => { finish = r }))
    const second = gate.run(async () => "never")
    const rejected = expect(second).rejects.toBeInstanceOf(BusyError)
    await vi.advanceTimersByTimeAsync(20_001)
    await rejected
    expect(gate.stats()).toEqual({ active: 1, waiting: 0 })
    finish()
    await first
    expect(gate.stats()).toEqual({ active: 0, waiting: 0 })
  })

  it("frees the place when the work fails", async () => {
    const gate = createGate(1, 1000)
    await expect(gate.run(async () => { throw new Error("agent down") })).rejects.toThrow("agent down")
    expect(await gate.run(async () => "next")).toBe("next")
  })
})
