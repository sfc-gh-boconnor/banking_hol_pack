// Server-only: imported by route handlers and Server Components, never by client components.
import { headers } from "next/headers"
import { querySnowflake } from "@/lib/snowflake"
import { callersRightsActive } from "@/lib/run-as"
import type { Check } from "@/lib/content"
import { getChecks } from "@/lib/live-content"
import { scopeText, SHARED_NAMESPACE, type LabNamespace } from "@/lib/lab-scope"
import { namespaceFor } from "@/lib/lab-mode"

export type CheckResult = { id: string; label: string; ok: boolean; detail: string; hint: string }

const PROGRESS = "BANKING_HOL.LAB.LAB_PROGRESS"

/**
 * The attendee viewing the app. Snowflake App Runtime adds the caller's user
 * name to every ingress request; fall back to a caller's-rights CURRENT_USER()
 * and finally to a local-dev placeholder.
 */
export async function currentUser(): Promise<string> {
  const h = await headers()
  const fromHeader = h.get("sf-context-current-user")
  if (fromHeader) return fromHeader.toUpperCase()
  if (callersRightsActive()) {
    try {
      const [row] = await querySnowflake("SELECT CURRENT_USER() AS U", { callersRights: true })
      if (row?.U) return String(row.U)
    } catch (e) {
      console.warn(new Date().toISOString(), "[lab] could not resolve caller identity", e)
    }
  }
  const [row] = await querySnowflake("SELECT CURRENT_USER() AS U")
  return String(row?.U ?? "LOCAL_DEV")
}

/**
 * What a failed check shows. Snowflake errors start "002003 (42S02): <id>: SQL compilation error:" with the useful
 * part on the next line, so drop that prefix; and a missing object just means it isn't built yet.
 */
function checkErrorDetail(msg: string): string {
  const text = msg.replace(/\d{6} \([0-9A-Z]{5}\): [0-9a-f-]+: /gi, "").replace(/^Query failed:\s*/i, "").replace(/SQL compilation error:\s*/i, "").replace(/\s+/g, " ").trim()
  const missing = /^(?:Object|Table|Semantic View|View) '([^']+)' does not exist or not authorized/i.exec(text)
  if (missing) return `${missing[1].split(".").pop()} not found yet`
  const udf = /^Unknown user-defined function ([^\s,.]+(?:\.[^\s,.]+)*)/i.exec(text)
  if (udf) return `${udf[1].split(".").pop()} not found yet`
  return text.slice(0, 240) || "The check couldn't run"
}

/** Run every check for a module (owner's rights) and record the results for `user`. */
/** Run checks live and return the results, without recording anything. In a multi-user lab each check
 *  reads the attendee's own LAB_<USER> database (lib/lab-scope.ts). */
export async function evaluateChecks(checks: Check[], user?: string, ns: LabNamespace = SHARED_NAMESPACE): Promise<CheckResult[]> {
  const results: CheckResult[] = []
  for (const c of checks) {
    try {
      const opts = c.byUser ? { binds: [user ?? ""] } : c.asCaller && callersRightsActive() ? { callersRights: true } : {}
      const [raw] = await querySnowflake(scopeText(c.sql, ns), opts)
      // read OK and DETAIL whatever case the driver hands the column names back in
      const row = Object.fromEntries(Object.entries(raw ?? {}).map(([k, v]) => [k.toUpperCase(), v]))
      if (!("OK" in row)) console.warn(new Date().toISOString(), "[checks]", c.id, "unexpected row", JSON.stringify(raw ?? null).slice(0, 300))
      const ok = row.OK === true || row.OK === "true" || row.OK === 1
      results.push({ id: c.id, label: scopeText(c.label, ns), ok, detail: String(row.DETAIL ?? (raw ? "" : "The check returned no result")), hint: scopeText(c.hint, ns) })
    } catch (e) {
      // A missing object is the usual reason - report it as a failed check, not an app error.
      const msg = e instanceof Error ? e.message : String(e)
      console.warn(new Date().toISOString(), "[checks]", c.id, msg)
      results.push({ id: c.id, label: scopeText(c.label, ns), ok: false, detail: checkErrorDetail(msg), hint: scopeText(c.hint, ns) })
    }
  }
  return results
}

export async function runChecks(code: string, user: string): Promise<CheckResult[]> {
  const results = await evaluateChecks(await getChecks(code), user, await namespaceFor(user, code))
  for (const r of results) {
    await querySnowflake(
      `INSERT INTO ${PROGRESS} (USER_NAME, CHECK_ID, MODULE_CODE, PASSED, DETAIL) VALUES (?, ?, ?, ?, ?)`,
      { binds: [user, r.id, code, r.ok, r.detail] },
    )
  }
  return results
}

/** Latest result per check for one user. */
export async function userProgress(user: string): Promise<Record<string, { ok: boolean; detail: string; at: string }>> {
  const rows = await querySnowflake(
    `SELECT CHECK_ID, PASSED, DETAIL, CHECKED_AT FROM ${PROGRESS}
     WHERE USER_NAME = ?
     QUALIFY ROW_NUMBER() OVER (PARTITION BY CHECK_ID ORDER BY CHECKED_AT DESC) = 1`,
    { binds: [user] },
  )
  return Object.fromEntries(rows.map((r) => [r.CHECK_ID, { ok: r.PASSED === true, detail: r.DETAIL ?? "", at: String(r.CHECKED_AT) }]))
}

/** Every user's latest result per check - for the facilitator view. */
export async function allProgress() {
  return querySnowflake(
    `SELECT USER_NAME, MODULE_CODE, CHECK_ID, PASSED, CHECKED_AT FROM ${PROGRESS}
     QUALIFY ROW_NUMBER() OVER (PARTITION BY USER_NAME, CHECK_ID ORDER BY CHECKED_AT DESC) = 1
     ORDER BY USER_NAME, MODULE_CODE`,
  )
}
