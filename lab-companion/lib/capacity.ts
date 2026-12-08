// Server-only: size the lab's compute for the attendees (setup/17 LAB.APPLY_CAPACITY), then set the Lab
// Companion's own instance count. That service belongs to HOL_ADMIN, which the procedure's role can't alter
// (application services take no such grant), so the app, running as HOL_ADMIN, makes that change itself.
import { callVariant } from "@/lib/lab-mode"
import { querySnowflake } from "@/lib/snowflake"

/** allowDown: switching to standalone goes back to one instance; a multi-user lab only ever scales up */
export async function applyCapacity(attendees: number, { allowDown = false } = {}): Promise<any> {
  const result = await callVariant("CALL BANKING_HOL.LAB.APPLY_CAPACITY(?)", [Math.max(1, Math.round(attendees) || 1)])
  const lo = Number(result?.app_instances?.min)
  const hi = Number(result?.app_instances?.max)
  const change = (result?.changes ?? []).find((c: any) => c.item === "LAB_COMPANION instances")
  if (change && !change.ok && Number.isInteger(lo) && Number.isInteger(hi) && lo >= 1 && hi >= lo && hi <= 10) {
    try {
      // only when it changes: altering the service can restart instances and drop requests in flight
      const [now] = await querySnowflake("SHOW APPLICATION SERVICES LIKE 'LAB_COMPANION' IN SCHEMA BANKING_HOL.LAB").catch(() => [])
      const curLo = Number((now as any)?.min_instances), curHi = Number((now as any)?.max_instances)
      const want = allowDown ? { lo, hi } : { lo: Math.max(lo, curLo || 0), hi: Math.max(hi, curHi || 0) }
      if (want.lo !== curLo || want.hi !== curHi) {
        await querySnowflake(`ALTER APPLICATION SERVICE BANKING_HOL.LAB.LAB_COMPANION SET MIN_INSTANCES = ${want.lo} MAX_INSTANCES = ${Math.min(10, want.hi)}`)
      }
      Object.assign(change, { ok: true, error: undefined, by: "app" })
    } catch (e) {
      change.error = e instanceof Error ? e.message : String(e)
    }
  }
  return result
}
