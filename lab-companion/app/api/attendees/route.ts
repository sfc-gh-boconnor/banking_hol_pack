/**
 * GET   /api/attendees - the attendees the facilitator added (helpers and facilitators)
 * POST  /api/attendees - { rows: [{first_name, last_name, email, team, username?, helper?}] } creates them with
 *                        one-time passwords (facilitators only). The passwords are in this response only.
 * PATCH /api/attendees - { user, action: RESET_PASSWORD | DISABLE | ENABLE | HELPER_ON | HELPER_OFF | RESET_WORK | PREVIEW_RESET }
 */
import { callVariant, isLabAdmin, isLabHelper } from "@/lib/lab-mode"
import { querySnowflake } from "@/lib/snowflake"

export const dynamic = "force-dynamic"
// the response carries one-time passwords: never cache it anywhere
const NO_STORE = { "Cache-Control": "no-store" }

const ACTIONS = ["RESET_PASSWORD", "DISABLE", "ENABLE", "HELPER_ON", "HELPER_OFF", "RESET_WORK", "PREVIEW_RESET", "DELETE"] as const

export async function GET() {
  if (!(await isLabHelper())) return Response.json({ error: "Helpers and facilitators only" }, { status: 403 })
  try {
    const rows = await querySnowflake(
      `SELECT USER_NAME, FIRST_NAME, LAST_NAME, EMAIL, TEAM, LAB_DB, STATUS, IS_HELPER, IS_SPARE, CREATED_AT::VARCHAR AS CREATED_AT
       FROM BANKING_HOL.LAB.ATTENDEES ORDER BY TEAM NULLS LAST, USER_NAME`,
    )
    return Response.json({ attendees: rows })
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : "Failed to list attendees" }, { status: 500 })
  }
}

export async function POST(req: Request) {
  if (!(await isLabAdmin())) return Response.json({ error: "Only facilitators (HOL_ADMIN) can add attendees" }, { status: 403 })
  const { rows } = (await req.json().catch(() => ({}))) as { rows?: unknown }
  if (!Array.isArray(rows) || !rows.length || rows.length > 500) return Response.json({ error: "rows must be a list of 1 to 500 attendees" }, { status: 400 })
  const clean = rows.map((r) => {
    const o = (r ?? {}) as Record<string, unknown>
    const pick = (k: string) => (typeof o[k] === "string" ? (o[k] as string).trim().slice(0, 200) : "")
    return { first_name: pick("first_name"), last_name: pick("last_name"), email: pick("email"), team: pick("team"), username: pick("username"),
      helper: /^(y|yes|true|1|helper)$/i.test(pick("helper")), spare: o.spare === true }
  })
  try {
    const result = await callVariant("CALL BANKING_HOL.LAB.ADD_ATTENDEES(?)", [JSON.stringify(clean)])
    return Response.json(result, { headers: NO_STORE })
  } catch (e) {
    console.error(new Date().toISOString(), "[attendees] add failed") // no details: the input names people
    return Response.json({ error: e instanceof Error ? e.message : "Failed to add attendees" }, { status: 500, headers: NO_STORE })
  }
}

export async function PATCH(req: Request) {
  if (!(await isLabAdmin())) return Response.json({ error: "Only facilitators (HOL_ADMIN) can manage attendees" }, { status: 403 })
  const { user, action } = (await req.json().catch(() => ({}))) as { user?: unknown; action?: unknown }
  if (typeof user !== "string" || !/^[A-Za-z0-9_.@*-]{1,120}$/.test(user)) return Response.json({ error: "user is required" }, { status: 400 })
  if (!ACTIONS.includes(action as (typeof ACTIONS)[number])) return Response.json({ error: `action must be one of ${ACTIONS.join(", ")}` }, { status: 400 })
  try {
    const result =
      action === "DELETE"
        ? await callVariant("CALL BANKING_HOL.LAB.REMOVE_ATTENDEE(?)", [user])
        : action === "RESET_WORK" || action === "PREVIEW_RESET"
        ? await callVariant("CALL BANKING_HOL.LAB.RESET_ATTENDEE(?, ?)", [user, action === "PREVIEW_RESET"])
        : await callVariant("CALL BANKING_HOL.LAB.MANAGE_ATTENDEE(?, ?)", [user, action])
    if (result?.error) return Response.json(result, { status: 400, headers: NO_STORE })
    return Response.json(result, { headers: NO_STORE })
  } catch (e) {
    console.error(new Date().toISOString(), "[attendees] action failed", action)
    return Response.json({ error: e instanceof Error ? e.message : "Failed" }, { status: 500, headers: NO_STORE })
  }
}
