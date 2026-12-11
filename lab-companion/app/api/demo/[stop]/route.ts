/** GET /api/demo/<stop> - the data for one executive demo tour stop (fixed queries on BANKING_DEMO).
 *  Served from the instance's shared copy, already serialised and gzipped, with an ETag. */
import { stopPayload } from "@/lib/demo"

export const dynamic = "force-dynamic"

export async function GET(req: Request, { params }: { params: Promise<{ stop: string }> }) {
  const { stop } = await params
  try {
    const p = await stopPayload(stop)
    if (!p) return Response.json({ error: "Unknown tour stop" }, { status: 404 })
    const headers: Record<string, string> = { "Content-Type": "application/json", ETag: p.etag, "Cache-Control": "private, no-cache", Vary: "Accept-Encoding" }
    if (req.headers.get("if-none-match") === p.etag) return new Response(null, { status: 304, headers })
    if (/\bgzip\b/.test(req.headers.get("accept-encoding") ?? "")) {
      return new Response(new Uint8Array(p.gzip), { headers: { ...headers, "Content-Encoding": "gzip" } })
    }
    return new Response(new Uint8Array(p.json), { headers })
  } catch (e) {
    console.error(new Date().toISOString(), "[demo] stop failed", stop, e)
    const msg = e instanceof Error ? e.message : "Failed"
    const missing = /does not exist or not authorized/i.test(msg)
    return Response.json(
      { error: missing ? "The demo data isn't built yet. A facilitator can build it from the Facilitator page (Rebuild the demo)." : msg },
      { status: missing ? 503 : 500 },
    )
  }
}
