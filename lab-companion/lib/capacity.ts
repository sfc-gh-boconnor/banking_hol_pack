// Server-only: size the lab's compute for the attendees (setup/17 LAB.APPLY_CAPACITY), then set the Lab
// Companion's own instance count. That service belongs to HOL_ADMIN, which the procedure's role can't alter
// (application services take no such grant), so the app, running as HOL_ADMIN, makes that change itself.
import { callVariant } from "@/lib/lab-mode"
import { querySnowflake } from "@/lib/snowflake"

export async function applyCapacity(attendees: number): Promise<any> {
  const result = await callVariant("CALL BANKING_HOL.LAB.APPLY_CAPACITY(?)", [Math.max(1, Math.round(attendees) || 1)])
  const lo = Number(result?.app_instances?.min)
  const hi = Number(result?.app_instances?.max)
  const change = (result?.changes ?? []).find((c: any) => c.item === "LAB_COMPANION instances")
  if (change && !change.ok && Number.isInteger(lo) && Number.isInteger(hi) && lo >= 1 && hi >= lo && hi <= 10) {
    try {
      await querySnowflake(`ALTER APPLICATION SERVICE BANKING_HOL.LAB.LAB_COMPANION SET MIN_INSTANCES = ${lo} MAX_INSTANCES = ${hi}`)
      Object.assign(change, { ok: true, error: undefined, by: "app" })
    } catch (e) {
      change.error = e instanceof Error ? e.message : String(e)
    }
  }
  return result
}
