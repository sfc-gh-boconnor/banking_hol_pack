// Server-only: standalone or multi-user lab (setup/17_multi_user.sql), and where each attendee builds.
import { querySnowflake } from "@/lib/snowflake"
import { callersRightsActive } from "@/lib/run-as"
import { isLabAdmin } from "@/lib/data-load"
import { SHARED_MODULES, SHARED_NAMESPACE, type LabNamespace } from "@/lib/lab-scope"

export type LabMode = "SINGLE" | "MULTI"
const CONFIG = "BANKING_HOL.LAB.SETUP_CONFIG"

/** The mode the facilitator chose, or null before they have (the app asks them first). */
export async function getLabMode(): Promise<LabMode | null> {
  try {
    const [row] = await querySnowflake(`SELECT MAX(VALUE) AS V FROM ${CONFIG} WHERE KEY = 'LAB_MODE'`)
    return row?.V === "MULTI" || row?.V === "SINGLE" ? row.V : null
  } catch {
    return "SINGLE" // an account set up before multi-user mode existed
  }
}

export async function setLabMode(mode: LabMode, by: string): Promise<void> {
  await querySnowflake(`DELETE FROM ${CONFIG} WHERE KEY IN ('LAB_MODE', 'MODE_SET_BY', 'MODE_SET_AT')`)
  await querySnowflake(
    `INSERT INTO ${CONFIG} (KEY, VALUE) SELECT 'LAB_MODE', ? UNION ALL SELECT 'MODE_SET_BY', ? UNION ALL SELECT 'MODE_SET_AT', CURRENT_TIMESTAMP()::VARCHAR`,
    { binds: [mode, by] },
  )
}

/** Where this user builds. Every standalone user: BANKING_HOL. A facilitator who registered in the onboarding
 *  wizard builds in their own lab (LAB.FACILITATOR_LABS, setup/21); one who didn't, in BANKING_HOL. */
export async function namespaceOf(user: string): Promise<LabNamespace> {
  if ((await getLabMode()) !== "MULTI") return SHARED_NAMESPACE
  const sql = (pool: boolean) =>
    `SELECT LAB_DB, LAB_ROLE${pool ? ", NOTEBOOK_POOL" : ""} FROM BANKING_HOL.LAB.ATTENDEES WHERE USER_NAME = ? AND STATUS = 'ACTIVE'`
  const binds = [user.toUpperCase()]
  // NOTEBOOK_POOL arrived later: an account set up before it has no such column
  const [row] = await querySnowflake(sql(true), { binds }).catch(() => querySnowflake(sql(false), { binds }))
  if (!row?.LAB_DB) {
    const [own] = await querySnowflake("SELECT LAB_DB, LAB_ROLE FROM BANKING_HOL.LAB.FACILITATOR_LABS WHERE USER_NAME = ?", { binds })
      .catch(() => []) // setup/21 not run on this account yet
    return own?.LAB_DB ? { db: String(own.LAB_DB), role: String(own.LAB_ROLE), notebookPool: "NOTEBOOK_POOL" } : SHARED_NAMESPACE
  }
  const db = String(row.LAB_DB)
  return { db, role: String(row.LAB_ROLE), notebookPool: row.NOTEBOOK_POOL ? String(row.NOTEBOOK_POOL) : undefined }
}

/** Where a module's steps and checks point for this user: a shared module (DE3) always uses BANKING_HOL. */
export async function namespaceFor(user: string, code: string): Promise<LabNamespace> {
  return SHARED_MODULES[code.toUpperCase()] ? SHARED_NAMESPACE : namespaceOf(user)
}

/** A walk-in signed in with a spare seat card nobody has claimed: the app asks their name first. */
export async function isUnclaimedSpare(user: string): Promise<boolean> {
  try {
    const [row] = await querySnowflake("SELECT 1 AS Y FROM BANKING_HOL.LAB.ATTENDEES WHERE USER_NAME = ? AND IS_SPARE", { binds: [user.toUpperCase()] })
    return !!row
  } catch {
    return false // an account set up before spare seats existed
  }
}

/** Helpers see the console and send messages: HOL_HELPER or HOL_ADMIN (which holds it). */
export async function isLabHelper(): Promise<boolean> {
  if (!callersRightsActive()) return true
  try {
    const [row] = await querySnowflake(
      "SELECT ARRAY_CONTAINS('HOL_HELPER'::VARIANT, PARSE_JSON(CURRENT_AVAILABLE_ROLES())) OR ARRAY_CONTAINS('HOL_ADMIN'::VARIANT, PARSE_JSON(CURRENT_AVAILABLE_ROLES())) AS OK",
      { callersRights: true },
    )
    return row?.OK === true
  } catch (e) {
    console.warn(new Date().toISOString(), "[lab-mode] could not check caller roles", e)
    return false
  }
}

export { isLabAdmin }

/** A CALL that returns one VARIANT: the parsed value. */
export async function callVariant(sql: string, binds: unknown[]): Promise<any> {
  const [row] = await querySnowflake(sql, { binds: binds as any[] })
  const value = row ? Object.values(row)[0] : null
  return typeof value === "string" ? JSON.parse(value) : value
}
