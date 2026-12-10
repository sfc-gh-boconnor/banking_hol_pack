/**
 * GET   /api/attendees - the attendees the facilitator added (helpers and facilitators)
 * POST  /api/attendees - { rows: [{first_name, last_name, email, team, username?, helper?}] } creates them with
 *                        one-time passwords (facilitators only). The passwords are in this response only.
 * PATCH /api/attendees - { user, action: RESET_PASSWORD | DISABLE | ENABLE | HELPER_ON | HELPER_OFF | RESET_WORK | PREVIEW_RESET }
 *                        { action: ROOM_PASSWORD_STATUS | ROOM_PASSWORD_GET | ROOM_PASSWORD_OFF }, { action: ROOM_PASSWORD_SET, value? }:
 *                        one password for every attendee seat (LAB.ROOM_PASSWORD); STATUS never returns it
 */
import { callVariant, isLabAdmin, isLabHelper } from "@/lib/lab-mode"
import { querySnowflake } from "@/lib/snowflake"
import { applyCapacity } from "@/lib/capacity"
import { removeAttendee } from "@/lib/remove-attendee"

export const dynamic = "force-dynamic"
// the response carries one-time passwords: never cache it anywhere
const NO_STORE = { "Cache-Control": "no-store" }

const ACTIONS = ["RESET_PASSWORD", "DISABLE", "ENABLE", "HELPER_ON", "HELPER_OFF", "RESET_WORK", "PREVIEW_RESET", "DELETE"] as const
const ROOM_ACTIONS: Record<string, string> = {
  ROOM_PASSWORD_STATUS: "STATUS", ROOM_PASSWORD_GET: "GET", ROOM_PASSWORD_SET: "SET", ROOM_PASSWORD_OFF: "OFF",
}

export async function GET() {
  if (!(await isLabHelper())) return Response.json({ error: "Helpers and facilitators only" }, { status: 403 })
  const sql = (pool: boolean) =>
    `SELECT USER_NAME, FIRST_NAME, LAST_NAME, EMAIL, TEAM, LAB_DB, STATUS, IS_HELPER, IS_SPARE,${pool ? " NOTEBOOK_POOL," : ""} CREATED_AT::VARCHAR AS CREATED_AT
     FROM BANKING_HOL.LAB.ATTENDEES ORDER BY TEAM NULLS LAST, USER_NAME`
  try {
    // NOTEBOOK_POOL arrived later: an account whose setup/17 predates it has no such column
    const rows = await querySnowflake(sql(true)).catch(() => querySnowflake(sql(false)))
    return Response.json({ attendees: rows })
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : "Failed to list attendees" }, { status: 500 })
  }
}

export async function POST(req: Request) {
  if (!(await isLabAdmin())) return Response.json({ error: "Only facilitators (HOL_ADMIN) can add attendees" }, { status: 403 })
  const { rows, skipCapacity } = (await req.json().catch(() => ({}))) as { rows?: unknown; skipCapacity?: unknown }
  if (!Array.isArray(rows) || !rows.length || rows.length > 500) return Response.json({ error: "rows must be a list of 1 to 500 attendees" }, { status: 400 })
  const clean = rows.map((r) => {
    const o = (r ?? {}) as Record<string, unknown>
    const pick = (k: string) => (typeof o[k] === "string" ? (o[k] as string).trim().slice(0, 200) : "")
    return { first_name: pick("first_name"), last_name: pick("last_name"), email: pick("email"), team: pick("team"), username: pick("username"),
      helper: /^(y|yes|true|1|helper)$/i.test(pick("helper")), spare: o.spare === true }
  })
  try {
    const result = await callVariant("CALL BANKING_HOL.LAB.ADD_ATTENDEES(?)", [JSON.stringify(clean)])
    // a big list goes up as several batches at once: the page sizes compute once at the end (POST /api/lab-mode)
    if (skipCapacity === true) return Response.json({ ...result, capacityWarnings: [] }, { headers: NO_STORE })
    // resize for the new count: a new notebook pool's nodes, walk-ins and spare seats included
    const [active] = await querySnowflake("SELECT COUNT(*) AS N FROM BANKING_HOL.LAB.ATTENDEES WHERE STATUS = 'ACTIVE'").catch(() => [{ N: 0 }])
    const capacity = await applyCapacity(Number(active?.N) || 1).catch(() => null)
    return Response.json({ ...result, capacityWarnings: capacity?.warnings ?? [] }, { headers: NO_STORE })
  } catch (e) {
    console.error(new Date().toISOString(), "[attendees] add failed") // no details: the input names people
    return Response.json({ error: e instanceof Error ? e.message : "Failed to add attendees" }, { status: 500, headers: NO_STORE })
  }
}

export async function PATCH(req: Request) {
  if (!(await isLabAdmin())) return Response.json({ error: "Only facilitators (HOL_ADMIN) can manage attendees" }, { status: 403 })
  const { user, users, action, minutes, skipPasswordChange, value } = (await req.json().catch(() => ({}))) as {
    user?: unknown; users?: unknown; action?: unknown; minutes?: unknown; skipPasswordChange?: unknown; value?: unknown
  }
  // the room password: one password for every attendee seat, so printed cards survive a re-issue
  if (typeof action === "string" && ROOM_ACTIONS[action]) {
    const v = action === "ROOM_PASSWORD_SET" && typeof value === "string" ? value.trim().slice(0, 64) : ""
    try {
      const result = await callVariant("CALL BANKING_HOL.LAB.ROOM_PASSWORD(?, ?)", [ROOM_ACTIONS[action], v])
      if (result?.error) return Response.json(result, { status: 400, headers: NO_STORE })
      // STATUS and OFF never carry the password, whatever the procedure returns
      if (action === "ROOM_PASSWORD_STATUS" || action === "ROOM_PASSWORD_OFF") delete result?.password
      return Response.json(result, { headers: NO_STORE })
    } catch (e) {
      console.error(new Date().toISOString(), "[attendees] room password failed", action) // never the value
      return Response.json({ error: "The room password couldn't be changed" }, { status: 500, headers: NO_STORE })
    }
  }
  const validUsers = Array.isArray(users) && users.length > 0 && users.length <= 500 &&
    users.every((u) => typeof u === "string" && /^[A-Za-z0-9_.@-]{1,120}$/.test(u))
  // skip MFA (up to 24 hours) and optionally the password change for many attendees (Admin > Easy sign-in)
  if (action === "EASY_SIGN_IN") {
    if (!validUsers) return Response.json({ error: "users must be a list of 1 to 500 user names" }, { status: 400 })
    const mins = Math.max(0, Math.min(1440, Math.round(Number(minutes) || 0)))
    try {
      return Response.json(await callVariant("CALL BANKING_HOL.LAB.EASY_SIGN_IN(?, ?, ?)", [JSON.stringify(users), mins, skipPasswordChange === true]))
    } catch (e) {
      console.error(new Date().toISOString(), "[attendees] easy sign-in failed")
      return Response.json({ error: e instanceof Error ? e.message : "Failed" }, { status: 500 })
    }
  }
  // every seat without a banking-hol-pack Workspace of its own gets one (Admin > Give everyone their own Workspace)
  if (action === "WORKSPACES_ALL") {
    try {
      return Response.json(await callVariant("CALL BANKING_HOL.LAB.ADD_ATTENDEES(?)", [JSON.stringify({ workspaces: "ALL" })]))
    } catch (e) {
      console.error(new Date().toISOString(), "[attendees] workspace backfill failed")
      return Response.json({ error: e instanceof Error ? e.message : "Failed" }, { status: 500 })
    }
  }
  // many new one-time passwords in one procedure call (Admin > New passwords for selected)
  if (action === "RESET_PASSWORDS") {
    if (!validUsers) {
      return Response.json({ error: "users must be a list of 1 to 500 user names" }, { status: 400 })
    }
    try {
      return Response.json(await callVariant("CALL BANKING_HOL.LAB.RESET_PASSWORDS(?)", [JSON.stringify(users)]), { headers: NO_STORE })
    } catch (e) {
      console.error(new Date().toISOString(), "[attendees] bulk password reset failed")
      return Response.json({ error: e instanceof Error ? e.message : "Failed" }, { status: 500, headers: NO_STORE })
    }
  }
  if (typeof user !== "string" || !/^[A-Za-z0-9_.@*-]{1,120}$/.test(user)) return Response.json({ error: "user is required" }, { status: 400 })
  if (!ACTIONS.includes(action as (typeof ACTIONS)[number])) return Response.json({ error: `action must be one of ${ACTIONS.join(", ")}` }, { status: 400 })
  try {
    const result =
      action === "DELETE"
        ? await removeAttendee(user)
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
