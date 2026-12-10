/** POST /api/demo/ask { question, suggested? } - one answer from DEMO_EXEC_ASSISTANT (semantic views and search).
 *  At most 6 at once per instance; past a 20 s wait the caller gets a polite 429. Suggested questions are shared. */
import { askForRoom } from "@/lib/demo"
import { BusyError } from "@/lib/ask-guard"

export const dynamic = "force-dynamic"
export const maxDuration = 120

export async function POST(req: Request) {
  const { question, suggested } = (await req.json().catch(() => ({}))) as { question?: unknown; suggested?: unknown }
  const q = typeof question === "string" ? question.trim().slice(0, 500) : ""
  if (!q) return Response.json({ error: "Ask a question" }, { status: 400 })
  try {
    return Response.json(await askForRoom(q, suggested === true))
  } catch (e) {
    if (e instanceof BusyError) return Response.json({ error: e.message, busy: true }, { status: 429, headers: { "Retry-After": "30" } })
    console.error(new Date().toISOString(), "[demo] ask failed", e)
    return Response.json({ error: e instanceof Error ? e.message : "The assistant didn't answer" }, { status: 500 })
  }
}
