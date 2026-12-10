/** POST /api/demo/live - send the room's stuck CHAPS payment, or join the one sent in the last 5 minutes (12f).
 *  GET /api/demo/live?pid=LIVE-... - that payment's journey: dynamic table, alert, email. */
import { LIVE_PID, livePipeline, sendLivePayment } from "@/lib/demo"

export const dynamic = "force-dynamic"

export async function POST() {
  try {
    // an owner's-rights procedure adds one fixed stuck CHAPS payment, or returns the one in flight
    const { paymentId, joined, ageMs } = await sendLivePayment()
    return Response.json({ ok: true, paymentId, joined, ageMs, sentAt: new Date(Date.now() - ageMs).toISOString() })
  } catch (e) {
    console.error(new Date().toISOString(), "[demo] live payment failed", e)
    return Response.json({ error: "Couldn't add the payment" }, { status: 500 })
  }
}

export async function GET(req: Request) {
  const pid = new URL(req.url).searchParams.get("pid") ?? ""
  if (!LIVE_PID.test(pid)) return Response.json({ error: "Unknown payment" }, { status: 400 })
  try {
    return Response.json({ pipeline: await livePipeline(pid) })
  } catch (e) {
    console.error(new Date().toISOString(), "[demo] live pipeline failed", e)
    return Response.json({ error: "Couldn't follow the payment" }, { status: 500 })
  }
}
