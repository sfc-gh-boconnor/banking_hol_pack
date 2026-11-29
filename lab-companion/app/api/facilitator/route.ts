/**
 * GET /api/facilitator - every attendee's latest check results, plus the live roster (where each one
 * is, how long on that step, open help requests), for the helper console. Helpers and facilitators only.
 */
import { allProgress } from "@/lib/lab"
import { isLabHelper } from "@/lib/lab-mode"
import { roster } from "@/lib/helpdesk"

export const dynamic = "force-dynamic"

export async function GET() {
  if (!(await isLabHelper())) return Response.json({ error: "Helpers and facilitators only (HOL_HELPER or HOL_ADMIN)" }, { status: 403 })
  try {
    const [rows, people] = await Promise.all([allProgress(), roster().catch(() => [])])
    return Response.json({ rows, roster: people })
  } catch (e) {
    console.error(new Date().toISOString(), "[facilitator] failed", e)
    return Response.json({ error: e instanceof Error ? e.message : "Failed to load progress" }, { status: 500 })
  }
}
