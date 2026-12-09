/**
 * GET  /api/lab-mode - the lab mode (SINGLE, MULTI or null before the facilitator chooses), who you are,
 *                      whether you are the facilitator or a helper, and where you build
 * POST /api/lab-mode - { mode: "SINGLE" | "MULTI", attendees?: number } (facilitators only). MULTI sizes
 *                      the shared compute for the attendees; SINGLE puts it back and disables attendees.
 */
import { currentUser } from "@/lib/lab"
import { callVariant, isUnclaimedSpare, getLabMode, isLabAdmin, isLabHelper, namespaceOf, setLabMode } from "@/lib/lab-mode"
import { querySnowflake } from "@/lib/snowflake"
import { applyCapacity } from "@/lib/capacity"
import { removeAttendee } from "@/lib/remove-attendee"
import { getLabFlavour } from "@/lib/hackathon"

export const dynamic = "force-dynamic"

/** Where attendees sign in (Snowsight for this account), the Lab Companion's own URL and its short link. */
async function signInLinks(): Promise<{ snowsightUrl: string | null; appUrl: string | null; shortUrl: string | null }> {
  try {
    const [row] = await querySnowflake(
      `SELECT LOWER(CURRENT_ORGANIZATION_NAME()) AS ORG, LOWER(CURRENT_ACCOUNT_NAME()) AS ACCT,
              (SELECT MAX(VALUE) FROM BANKING_HOL.LAB.SETUP_CONFIG WHERE KEY = 'APP_URL') AS APP_URL,
              (SELECT MAX(VALUE) FROM BANKING_HOL.LAB.SETUP_CONFIG WHERE KEY = 'SHORT_URL') AS SHORT_URL`,
    )
    const app = row?.APP_URL ? String(row.APP_URL) : null
    const short = row?.SHORT_URL && /^https:\/\/tinyurl\.com\/[A-Za-z0-9_-]+$/.test(String(row.SHORT_URL)) ? String(row.SHORT_URL) : null
    return { snowsightUrl: row?.ORG ? `https://app.snowflake.com/${row.ORG}/${row.ACCT}/` : null, appUrl: app && !app.startsWith("http") ? `https://${app}` : app, shortUrl: short }
  } catch {
    return { snowsightUrl: null, appUrl: null, shortUrl: null }
  }
}
/** Active attendees (0 when the table isn't there yet). */
async function roomSize(): Promise<number> {
  try {
    const [row] = await querySnowflake("SELECT COUNT(*) AS N FROM BANKING_HOL.LAB.ATTENDEES WHERE STATUS = 'ACTIVE'")
    return Number(row?.N) || 0
  } catch {
    return 0
  }
}

/** A hackathon judge (LAB.HACK_MEMBERS): the app takes them straight to judging. */
async function isJudge(user: string): Promise<boolean> {
  try {
    const [row] = await querySnowflake("SELECT 1 AS Y FROM BANKING_HOL.LAB.HACK_MEMBERS WHERE USER_NAME = ? AND IS_JUDGE", { binds: [user.toUpperCase()] })
    return !!row
  } catch {
    return false // an account set up before hackathon mode
  }
}

export async function GET() {
  try {
    const user = await currentUser()
    const [mode, admin, helper, ns, links, spare, room, flavour] = await Promise.all([getLabMode(), isLabAdmin(), isLabHelper(), namespaceOf(user), signInLinks(), isUnclaimedSpare(user), roomSize(), getLabFlavour()])
    const judge = flavour === "HACKATHON" ? await isJudge(user) : false
    // a big room checks in half as often: 300 browsers every 15 s would be ~45 requests a second
    const pollSeconds = mode === "MULTI" && room >= 100 ? 30 : 15
    return Response.json({ mode, flavour, judge, user, admin, helper, unclaimedSpare: spare, namespace: ns, pollSeconds, ...links })
  } catch (e) {
    console.error(new Date().toISOString(), "[lab-mode] status failed", e)
    return Response.json({ error: e instanceof Error ? e.message : "Failed to read the lab mode" }, { status: 500 })
  }
}

export async function POST(req: Request) {
  const { mode, attendees, deleteAttendees } = (await req.json().catch(() => ({}))) as { mode?: string; attendees?: unknown; deleteAttendees?: unknown }
  if (mode !== "SINGLE" && mode !== "MULTI") return Response.json({ error: "mode must be SINGLE or MULTI" }, { status: 400 })
  if (!(await isLabAdmin())) return Response.json({ error: "Only facilitators (HOL_ADMIN) can change the lab mode" }, { status: 403 })
  try {
    const user = await currentUser()
    let disabled: string[] = []
    let enabled: string[] = []
    if (mode === "SINGLE" && deleteAttendees === true) {
      // delete for good: users, roles, lab databases, agents and their progress
      const r = await removeAttendee("*").catch(() => ({ removed: [] }))
      disabled = Array.isArray(r?.removed) ? r.removed : []
      await querySnowflake("DELETE FROM BANKING_HOL.LAB.SETUP_CONFIG WHERE KEY = 'DISABLED_BY_MODE'")
    } else if (mode === "SINGLE") {
      // attendees can't sign in to a standalone lab; their databases stay, so switching back restores them
      const rows = await querySnowflake("SELECT USER_NAME FROM BANKING_HOL.LAB.ATTENDEES WHERE STATUS = 'ACTIVE'")
      for (const r of rows) await callVariant("CALL BANKING_HOL.LAB.MANAGE_ATTENDEE(?, 'DISABLE')", [r.USER_NAME])
      disabled = rows.map((r) => String(r.USER_NAME))
      await querySnowflake("DELETE FROM BANKING_HOL.LAB.SETUP_CONFIG WHERE KEY = 'DISABLED_BY_MODE'")
      await querySnowflake("INSERT INTO BANKING_HOL.LAB.SETUP_CONFIG (KEY, VALUE) VALUES ('DISABLED_BY_MODE', ?)", { binds: [JSON.stringify(disabled)] })
    } else {
      // back to multi-user: re-enable exactly the attendees the switch to standalone disabled
      const [row] = await querySnowflake("SELECT MAX(VALUE) AS V FROM BANKING_HOL.LAB.SETUP_CONFIG WHERE KEY = 'DISABLED_BY_MODE'")
      const names: unknown = row?.V ? JSON.parse(String(row.V)) : []
      enabled = Array.isArray(names) ? names.filter((n): n is string => typeof n === "string") : []
      for (const n of enabled) await callVariant("CALL BANKING_HOL.LAB.MANAGE_ATTENDEE(?, 'ENABLE')", [n])
      await querySnowflake("DELETE FROM BANKING_HOL.LAB.SETUP_CONFIG WHERE KEY = 'DISABLED_BY_MODE'")
    }
    await setLabMode(mode, user)
    const [active] = await querySnowflake("SELECT COUNT(*) AS N FROM BANKING_HOL.LAB.ATTENDEES WHERE STATUS = 'ACTIVE'").catch(() => [{ N: 0 }])
    const n = mode === "SINGLE" ? 1 : Math.max(1, Math.min(500, Number(attendees) || Number(active?.N) || 1))
    const capacity = await applyCapacity(n, { allowDown: mode === "SINGLE" }).catch((e) => ({ error: String(e?.message ?? e) }))
    return Response.json({ mode, disabled, enabled, capacity })
  } catch (e) {
    console.error(new Date().toISOString(), "[lab-mode] change failed", e)
    return Response.json({ error: e instanceof Error ? e.message : "Failed to change the lab mode" }, { status: 500 })
  }
}
