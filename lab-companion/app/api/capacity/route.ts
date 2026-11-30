/**
 * GET  /api/capacity - the lab's compute for the facilitator: the notebook pools (one per 100 attendees in a
 *                      multi-user lab) and the training pool, the Lab Companion's instances, attendees' APP1 apps,
 *                      the warehouse, the last peak-node estimate (LAB.APPLY_CAPACITY) and the lab sessions with
 *                      their scheduled warm-up, settle and sleep tasks (setup/05)
 * POST /api/capacity - { sessions: [{ start, end, warm }] } saves the sessions and schedules their tasks;
 *                      { apps: "SUSPEND" | "RESUME" } suspends or resumes every attendee app (facilitators only)
 */
import { callVariant, isLabAdmin } from "@/lib/lab-mode"
import { querySnowflake } from "@/lib/snowflake"

export const dynamic = "force-dynamic"

const POOL = /^(NOTEBOOK_POOL(_\d+)?|DS_TRAINING_POOL)$/
const TASK = /^LAB_(WAKE|SETTLE|SLEEP)_TASK(_\d{8})?$/

function parse(v: unknown): any {
  try {
    return typeof v === "string" ? JSON.parse(v) : v ?? null
  } catch {
    return null
  }
}

export async function GET() {
  if (!(await isLabAdmin())) return Response.json({ error: "Facilitators only" }, { status: 403 })
  try {
    const [pools, counts, peak, app, wh, sessions, tasks, apps] = await Promise.all([
      querySnowflake("SHOW COMPUTE POOLS").catch(() => []),
      querySnowflake(
        "SELECT COALESCE(NOTEBOOK_POOL, 'NOTEBOOK_POOL') AS POOL, COUNT(*) AS N FROM BANKING_HOL.LAB.ATTENDEES WHERE STATUS = 'ACTIVE' GROUP BY 1",
      ).catch(() => []),
      querySnowflake("SELECT MAX(VALUE) AS V FROM BANKING_HOL.LAB.SETUP_CONFIG WHERE KEY = 'CAPACITY_PEAK'").catch(() => []),
      querySnowflake("SHOW APPLICATION SERVICES LIKE 'LAB_COMPANION' IN SCHEMA BANKING_HOL.LAB").catch(() => []),
      querySnowflake("SHOW WAREHOUSES LIKE 'BANKING_WH'").catch(() => []),
      querySnowflake(
        "SELECT TO_CHAR(START_AT, 'YYYY-MM-DD\"T\"HH24:MI:SSTZH:TZM') AS START_AT, TO_CHAR(END_AT, 'YYYY-MM-DD\"T\"HH24:MI:SSTZH:TZM') AS END_AT, WARM_FRACTION FROM BANKING_HOL.LAB.LAB_SESSIONS ORDER BY START_AT",
      ).catch(() => []),
      querySnowflake("SHOW TASKS LIKE 'LAB_%' IN SCHEMA BANKING_HOL.LAB").catch(() => []),
      callVariant("CALL BANKING_HOL.LAB.ATTENDEE_APPS('STATUS')", []).catch(() => null),
    ])
    const attendees = Object.fromEntries(counts.map((r) => [String(r.POOL), Number(r.N)]))
    const list = pools
      .filter((p) => POOL.test(String(p.name)))
      .map((p) => ({
        name: String(p.name),
        family: String(p.instance_family),
        state: String(p.state),
        minNodes: Number(p.min_nodes),
        maxNodes: Number(p.max_nodes),
        activeNodes: Number(p.active_nodes ?? 0),
        autoSuspendSecs: Number(p.auto_suspend_secs ?? 0),
        attendees: String(p.name).startsWith("NOTEBOOK_POOL") ? attendees[String(p.name)] ?? 0 : null,
      }))
      .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }))
    const a = app[0]
    const w = wh[0]
    return Response.json({
      pools: list,
      estimate: parse(peak[0]?.V),
      labCompanion: a ? { status: String(a.status), min: Number(a.min_instances), max: Number(a.max_instances), current: Number(a.current_instances) } : null,
      warehouse: w ? { min: Number(w.min_cluster_count ?? 1), max: Number(w.max_cluster_count ?? 1), running: Number(w.started_clusters ?? 0), state: String(w.state) } : null,
      attendeeApps: apps?.counts ?? null,
      sessions: sessions.map((s) => ({ start: String(s.START_AT), end: String(s.END_AT), warm: Number(s.WARM_FRACTION) })),
      tasks: tasks
        .filter((t) => TASK.test(String(t.name)))
        .map((t) => ({ name: String(t.name), state: String(t.state), schedule: String(t.schedule ?? "") }))
        .sort((x, y) => x.name.localeCompare(y.name)),
    })
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : "Failed to read compute" }, { status: 500 })
  }
}

export async function POST(req: Request) {
  if (!(await isLabAdmin())) return Response.json({ error: "Facilitators only" }, { status: 403 })
  const body = (await req.json().catch(() => ({}))) as { sessions?: unknown; apps?: unknown }
  try {
    if (body.apps === "SUSPEND" || body.apps === "RESUME") {
      return Response.json(await callVariant("CALL BANKING_HOL.LAB.ATTENDEE_APPS(?)", [body.apps]))
    }
    if (!Array.isArray(body.sessions) || body.sessions.length > 31) {
      return Response.json({ error: "sessions must be a list of up to 31 days" }, { status: 400 })
    }
    const rows: { start: string; end: string; warm: number }[] = []
    for (const s of body.sessions as any[]) {
      const start = new Date(String(s?.start ?? ""))
      const end = new Date(String(s?.end ?? ""))
      const warm = Number(s?.warm ?? 0.33)
      if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end <= start) {
        return Response.json({ error: "Each session needs a start before its end" }, { status: 400 })
      }
      if (!(warm >= 0 && warm <= 1)) return Response.json({ error: "Warm-up must be between 0% and 100%" }, { status: 400 })
      rows.push({ start: start.toISOString(), end: end.toISOString(), warm })
    }
    await querySnowflake("DELETE FROM BANKING_HOL.LAB.LAB_SESSIONS")
    for (const r of rows) {
      await querySnowflake(
        "INSERT INTO BANKING_HOL.LAB.LAB_SESSIONS (START_AT, END_AT, WARM_FRACTION) SELECT TO_TIMESTAMP_TZ(?), TO_TIMESTAMP_TZ(?), ?",
        { binds: [r.start, r.end, r.warm] },
      )
    }
    return Response.json(await callVariant("CALL BANKING_HOL.LAB.SCHEDULE_SESSIONS(20)", []))
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : "Failed" }, { status: 500 })
  }
}
