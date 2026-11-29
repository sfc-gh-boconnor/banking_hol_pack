/**
 * GET  /api/data-load  - the latest lab data load and its steps, plus whether the caller may start one
 * POST /api/data-load  - { scope: "TEXT" | "ALL" | "DEMO" | "RESET" } starts a load (facilitators only)
 */
import { inProgress, isLabAdmin, latestRun, LOAD_TASKS, startLoad, type LoadScope } from "@/lib/data-load"
import { contentSource, noteContentLoad } from "@/lib/live-content"

export const dynamic = "force-dynamic"

export async function GET() {
  try {
    const [run, admin] = await Promise.all([latestRun(), isLabAdmin()])
    const running = inProgress(run)
    // a finished content reload: show the new modules from the next page view
    if (run && !running && run.scope.startsWith("CONTENT") && run.steps.every((s) => s.STATUS === "DONE")) {
      noteContentLoad(run.steps.map((s) => s.FINISHED_AT).filter(Boolean).sort().at(-1))
    }
    return Response.json({ run, running, admin, content: await contentSource() })
  } catch (e) {
    console.error(new Date().toISOString(), "[data-load] status failed", e)
    return Response.json({ error: e instanceof Error ? e.message : "Failed to load status" }, { status: 500 })
  }
}

export async function POST(req: Request) {
  const { scope } = (await req.json().catch(() => ({}))) as { scope?: string }
  if (!scope || !(scope in LOAD_TASKS)) return Response.json({ error: "scope must be CONTENT, TEXT, ALL, DEMO or RESET" }, { status: 400 })
  if (!(await isLabAdmin())) return Response.json({ error: "Only facilitators (HOL_ADMIN) can refresh lab data" }, { status: 403 })
  try {
    if (!(await startLoad(scope as LoadScope))) return Response.json({ error: "A load is already running" }, { status: 409 })
    return Response.json({ started: true })
  } catch (e) {
    console.error(new Date().toISOString(), "[data-load] start failed", e)
    return Response.json({ error: e instanceof Error ? e.message : "Failed to start the load" }, { status: 500 })
  }
}
