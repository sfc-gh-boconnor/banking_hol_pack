/**
 * POST /api/prereqs/<CODE> - check what a module needs before you start it.
 * Results are not recorded, so prerequisites never count as progress.
 */
import { currentUser, evaluateChecks } from "@/lib/lab"
import { namespaceFor } from "@/lib/lab-mode"
import { getChecks } from "@/lib/live-content"

export const dynamic = "force-dynamic"

export async function POST(_req: Request, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params
  const prereqs = await getChecks(code, "prereq")
  if (!prereqs.length) return Response.json({ error: `No prerequisites for ${code}` }, { status: 404 })
  try {
    const user = await currentUser()
    return Response.json({ results: await evaluateChecks(prereqs, user, await namespaceFor(user, code)) })
  } catch (e) {
    console.error(new Date().toISOString(), "[prereqs] run failed", e)
    return Response.json({ error: e instanceof Error ? e.message : "Prerequisite check failed" }, { status: 500 })
  }
}
