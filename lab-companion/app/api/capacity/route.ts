/**
 * GET /api/capacity - the notebook pools (one per 100 attendees in a multi-user lab), how many attendees each
 *                     has, and the last peak-node estimate from LAB.APPLY_CAPACITY against Snowflake's limits
 *                     (facilitators only)
 */
import { isLabAdmin } from "@/lib/lab-mode"
import { querySnowflake } from "@/lib/snowflake"

export const dynamic = "force-dynamic"

export async function GET() {
  if (!(await isLabAdmin())) return Response.json({ error: "Facilitators only" }, { status: 403 })
  try {
    const [pools, counts, peak] = await Promise.all([
      querySnowflake("SHOW COMPUTE POOLS LIKE 'NOTEBOOK_POOL%'").catch(() => []),
      querySnowflake(
        "SELECT COALESCE(NOTEBOOK_POOL, 'NOTEBOOK_POOL') AS POOL, COUNT(*) AS N FROM BANKING_HOL.LAB.ATTENDEES WHERE STATUS = 'ACTIVE' GROUP BY 1",
      ).catch(() => []),
      querySnowflake("SELECT MAX(VALUE) AS V FROM BANKING_HOL.LAB.SETUP_CONFIG WHERE KEY = 'CAPACITY_PEAK'").catch(() => []),
    ])
    const attendees = Object.fromEntries(counts.map((r) => [String(r.POOL), Number(r.N)]))
    const list = pools
      .map((p) => ({
        name: String(p.name),
        family: String(p.instance_family),
        state: String(p.state),
        maxNodes: Number(p.max_nodes),
        activeNodes: Number(p.active_nodes ?? 0),
        attendees: attendees[String(p.name)] ?? 0,
      }))
      .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }))
    let estimate: unknown = null
    try {
      estimate = peak[0]?.V ? JSON.parse(String(peak[0].V)) : null
    } catch {
      estimate = null
    }
    return Response.json({ pools: list, estimate })
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : "Failed to read compute" }, { status: 500 })
  }
}
