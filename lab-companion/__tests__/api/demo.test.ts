import { describe, it, expect, vi, beforeEach } from "vitest"
import { GET as liveGET, POST as livePOST } from "../../app/api/demo/live/route"
import { POST as askPOST } from "../../app/api/demo/ask/route"
import { GET as stopGET } from "../../app/api/demo/[stop]/route"
import { clearCache } from "../../lib/server-cache"
import { splitMarkdownTable } from "../../lib/demo"

vi.mock("../../lib/snowflake", () => ({ querySnowflake: vi.fn() }))
import { querySnowflake } from "../../lib/snowflake"

const req = (url: string, body?: unknown) =>
  new Request(`http://app${url}`, body === undefined ? undefined : { method: "POST", body: JSON.stringify(body), headers: { "Content-Type": "application/json" } })
const agentReply = (text: string) => [{ R: JSON.stringify({ content: [{ type: "text", text }] }) }]

describe("demo live payment: one for the room", () => {
  beforeEach(() => { vi.clearAllMocks(); clearCache() })

  it("returns a new payment, or the one it joined with how long ago it was sent", async () => {
    vi.mocked(querySnowflake)
      .mockResolvedValueOnce([{ DEMO_SEND_LIVE_PAYMENT: { paymentId: "LIVE-ABC123", joined: false, ageMs: 0 } }])
      .mockResolvedValueOnce([{ DEMO_SEND_LIVE_PAYMENT: JSON.stringify({ paymentId: "LIVE-ABC123", joined: true, ageMs: 40_000 }) }])
    const first = await (await livePOST()).json()
    const second = await (await livePOST()).json()
    expect(first).toMatchObject({ paymentId: "LIVE-ABC123", joined: false, ageMs: 0 })
    expect(second).toMatchObject({ paymentId: "LIVE-ABC123", joined: true, ageMs: 40_000 })
    expect(Date.now() - Date.parse(second.sentAt)).toBeGreaterThanOrEqual(40_000)
  })

  it("refuses a pipeline id that isn't a LIVE- payment, without querying", async () => {
    for (const pid of ["", "LIVE-", "live-abc", "LIVE-ABC'; DROP TABLE X; --", "PAY-123"]) {
      const r = await liveGET(req(`/api/demo/live?pid=${encodeURIComponent(pid)}`))
      expect(r.status, pid).toBe(400)
    }
    expect(querySnowflake).not.toHaveBeenCalled()
  })

  it("binds the payment id, and shares one query across the room", async () => {
    vi.mocked(querySnowflake).mockResolvedValue([{ PAYMENT_ID: "LIVE-ABC123", IN_DYNAMIC_TABLE: true, ALERT_ID: null, MESSAGE_ID: null }])
    const rs = await Promise.all(Array.from({ length: 50 }, () => liveGET(req("/api/demo/live?pid=LIVE-ABC123"))))
    expect(rs.every((r) => r.status === 200)).toBe(true)
    expect(querySnowflake).toHaveBeenCalledTimes(1)
    const [sql, opts] = vi.mocked(querySnowflake).mock.calls[0]
    expect(sql).not.toContain("LIVE-ABC123")
    expect(opts).toEqual({ binds: ["LIVE-ABC123"] })
  })
})

describe("demo stops are shared per instance", () => {
  beforeEach(() => { vi.clearAllMocks(); clearCache() })

  it("50 people opening an IB stop make one set of queries", async () => {
    vi.mocked(querySnowflake).mockResolvedValue([{ X: 1 }])
    const rs = await Promise.all(Array.from({ length: 50 }, () => stopGET(req("/api/demo/ib-picks"), { params: Promise.resolve({ stop: "ib-picks" }) })))
    expect(rs.every((r) => r.status === 200)).toBe(true)
    expect(querySnowflake).toHaveBeenCalledTimes(2)  // top and bottom
    expect(await rs[49].json()).toEqual({ top: [{ X: 1 }], bottom: [{ X: 1 }] })
  })

  it("serves a stop gzipped once, with an ETag a browser can revalidate", async () => {
    vi.mocked(querySnowflake).mockResolvedValue([{ GEOJSON: "x".repeat(10_000) }])
    const ctx = () => ({ params: Promise.resolve({ stop: "ib-model" }) })
    const zipped = await stopGET(new Request("http://app/api/demo/ib-model", { headers: { "Accept-Encoding": "gzip, br" } }), ctx())
    expect(zipped.headers.get("content-encoding")).toBe("gzip")
    const body = Buffer.from(await zipped.arrayBuffer())
    expect(body.length).toBeLessThan(1000)
    const { gunzipSync } = await import("node:zlib")
    expect(Object.keys(JSON.parse(gunzipSync(body).toString()))).toEqual(["backtest", "versions", "kpis"])
    const etag = zipped.headers.get("etag")!
    const again = await stopGET(new Request("http://app/api/demo/ib-model", { headers: { "If-None-Match": etag } }), ctx())
    expect(again.status).toBe(304)
    expect(querySnowflake).toHaveBeenCalledTimes(3)  // one load for both requests
  })

  it("an unknown stop is a 404 and queries nothing", async () => {
    const r = await stopGET(req("/api/demo/nope"), { params: Promise.resolve({ stop: "nope" }) })
    expect(r.status).toBe(404)
    expect(querySnowflake).not.toHaveBeenCalled()
  })
})

describe("demo assistant", () => {
  beforeEach(() => { vi.clearAllMocks(); clearCache() })

  it("answers a suggested question once for everyone asking it", async () => {
    vi.mocked(querySnowflake).mockResolvedValue(agentReply("Visa leads."))
    const q = { question: "Which Dow stocks have the most positive analyst sentiment this quarter?", suggested: true }
    const rs = await Promise.all(Array.from({ length: 20 }, () => askPOST(req("/api/demo/ask", q))))
    expect(rs.every((r) => r.status === 200)).toBe(true)
    expect(querySnowflake).toHaveBeenCalledTimes(1)
    expect((await rs[0].json()).text).toBe("Visa leads.")
  })

  it("asks again for typed questions", async () => {
    vi.mocked(querySnowflake).mockResolvedValue(agentReply("ok"))
    await askPOST(req("/api/demo/ask", { question: "How many alerts?" }))
    await askPOST(req("/api/demo/ask", { question: "How many alerts?" }))
    expect(querySnowflake).toHaveBeenCalledTimes(2)
  })

  it("asks Holly only when asked for Holly, and shares her answers separately", async () => {
    vi.mocked(querySnowflake).mockResolvedValue(agentReply("Alphabet leads."))
    const q = { question: "Compare the 12-month return of NVIDIA, Microsoft, Amazon and Google", suggested: true }
    await askPOST(req("/api/demo/ask", { ...q, agent: "holly" }))
    await askPOST(req("/api/demo/ask", { ...q, agent: "holly" }))  // shared: one call
    await askPOST(req("/api/demo/ask", q))                           // the executive assistant: its own answer
    await askPOST(req("/api/demo/ask", { ...q, agent: "BANKING_HOL.AGENTS.HOLLY" }))  // anything else is the executive assistant
    const sql = vi.mocked(querySnowflake).mock.calls.map((c) => String(c[0]))
    expect(sql).toHaveLength(2)
    expect(sql[0]).toContain("BANKING_DEMO.EXEC.DEMO_HOLLY")
    expect(sql[1]).toContain("BANKING_DEMO.EXEC.DEMO_EXEC_ASSISTANT")
  })

  it("lifts a markdown table out of the answer text", () => {
    const { text, table } = splitMarkdownTable("Two stocks.\n\n| Rank | Stock | Return |\n|---|---|---|\n| 1 | **Nike** | 0.3% |\n| 2 | IBM | \u22120.1% |\n\nSource: markets.")
    expect(table).toEqual({ columns: ["Rank", "Stock", "Return"], rows: [["1", "Nike", "0.3%"], ["2", "IBM", "\u22120.1%"]] })
    expect(text).toBe("Two stocks.\n\n\nSource: markets.")
    expect(splitMarkdownTable("No table here | at all").table).toBeUndefined()
  })
})
