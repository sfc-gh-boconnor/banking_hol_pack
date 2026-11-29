/**
 * POST /api/checks/<CODE> - run "Check my work" for one module and record the results.
 * GET  /api/checks/<CODE> - the current user's latest results for that module.
 * The checks come from the lab content (BANKING_HOL.CONTENT.CHECKS).
 */
import { currentUser, runChecks, userProgress } from "@/lib/lab"
import { getChecks } from "@/lib/live-content"
import { namespaceFor } from "@/lib/lab-mode"
import { scopeText } from "@/lib/lab-scope"

export const dynamic = "force-dynamic"

type Ctx = { params: Promise<{ code: string }> }

export async function POST(_req: Request, { params }: Ctx) {
  const { code } = await params
  if (!(await getChecks(code)).length) return Response.json({ error: `Unknown module ${code}` }, { status: 404 })
  try {
    const user = await currentUser()
    const results = await runChecks(code, user)
    return Response.json({ user, results })
  } catch (e) {
    console.error(new Date().toISOString(), "[checks] run failed", e)
    return Response.json({ error: e instanceof Error ? e.message : "Check failed" }, { status: 500 })
  }
}

export async function GET(_req: Request, { params }: Ctx) {
  const { code } = await params
  const checks = await getChecks(code)
  if (!checks.length) return Response.json({ error: `Unknown module ${code}` }, { status: 404 })
  try {
    const user = await currentUser()
    const [progress, ns] = await Promise.all([userProgress(user), namespaceFor(user, code)])
    const results = checks.map((c) => ({ id: c.id, label: scopeText(c.label, ns), hint: scopeText(c.hint, ns), ...(progress[c.id] ?? null) }))
    return Response.json({ user, results })
  } catch (e) {
    console.error(new Date().toISOString(), "[checks] read failed", e)
    return Response.json({ error: e instanceof Error ? e.message : "Failed to load progress" }, { status: 500 })
  }
}
