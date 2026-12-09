/**
 * GET  /api/short-link - is a TinyURL token saved, and the current short link (facilitators only)
 * POST /api/short-link - { action: "SAVE_TOKEN", token } | { action: "CREATE", alias? } | { action: "CLEAR" }
 *
 * setup/19_short_link.sql LAB.SHORT_LINK does the work: the token goes straight into a Snowflake secret and
 * TinyURL is called from Snowflake, through an external access integration. The token is passed as a bind
 * value only, so it never appears in a SQL text, this app's log or query history.
 */
import { callVariant, isLabAdmin } from "@/lib/lab-mode"
import { querySnowflake } from "@/lib/snowflake"

export const dynamic = "force-dynamic"
const NO_STORE = { "Cache-Control": "no-store" }

export async function GET() {
  if (!(await isLabAdmin())) return Response.json({ error: "Facilitators only" }, { status: 403 })
  try {
    return Response.json(await callVariant("CALL BANKING_HOL.LAB.SHORT_LINK(?, ?)", ["STATUS", null]), { headers: NO_STORE })
  } catch {
    // setup/19 not run on this account yet
    return Response.json({ ready: false, missing: true, message: "Short links aren't set up on this account (setup/19_short_link.sql)." }, { headers: NO_STORE })
  }
}

export async function POST(req: Request) {
  if (!(await isLabAdmin())) return Response.json({ error: "Facilitators only" }, { status: 403 })
  const { action, token, alias } = (await req.json().catch(() => ({}))) as { action?: unknown; token?: unknown; alias?: unknown }
  try {
    if (action === "SAVE_TOKEN") {
      if (typeof token !== "string" || !token.trim()) return Response.json({ error: "Paste the token" }, { status: 400, headers: NO_STORE })
      const r = await callVariant("CALL BANKING_HOL.LAB.SHORT_LINK(?, ?)", ["SAVE_TOKEN", token.trim()])
      return Response.json(r, { status: r?.error ? 400 : 200, headers: NO_STORE })
    }
    if (action === "CREATE") {
      const a = typeof alias === "string" ? alias.trim() : ""
      const r = await callVariant("CALL BANKING_HOL.LAB.SHORT_LINK(?, ?)", ["CREATE", a || null])
      return Response.json(r, { status: r?.error ? 400 : 200, headers: NO_STORE })
    }
    if (action === "CLEAR") {
      await querySnowflake("DELETE FROM BANKING_HOL.LAB.SETUP_CONFIG WHERE KEY = 'SHORT_URL'")
      return Response.json({ cleared: true }, { headers: NO_STORE })
    }
    return Response.json({ error: "action must be SAVE_TOKEN, CREATE or CLEAR" }, { status: 400, headers: NO_STORE })
  } catch (e) {
    // never log the request body: it can hold the token
    console.error(new Date().toISOString(), "[short-link] failed", typeof action === "string" ? action : "")
    return Response.json({ error: e instanceof Error ? e.message : "Failed" }, { status: 500, headers: NO_STORE })
  }
}
