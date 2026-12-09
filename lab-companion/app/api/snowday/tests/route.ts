/**
 * POST /api/snowday/tests - { id, blockKey, result: OK|ISSUE, note? } a helper or facilitator's test of one block
 * GET  /api/snowday/tests?id= - each tester's latest result per block
 */
import { currentUser } from "@/lib/lab"
import { isLabHelper } from "@/lib/lab-mode"
import { getSnowday, recordTest, testResults } from "@/lib/snowday-store"

export const dynamic = "force-dynamic"
const ID = /^[0-9a-f-]{36}$/i

export async function GET(req: Request) {
  if (!(await isLabHelper())) return Response.json({ error: "Helpers only" }, { status: 403 })
  const id = new URL(req.url).searchParams.get("id") ?? ""
  if (!ID.test(id)) return Response.json({ error: "id is required" }, { status: 400 })
  return Response.json({ tests: await testResults(id) }, { headers: { "Cache-Control": "no-store" } })
}

export async function POST(req: Request) {
  if (!(await isLabHelper())) return Response.json({ error: "Helpers only" }, { status: 403 })
  const b = (await req.json().catch(() => ({}))) as Record<string, any>
  if (typeof b.id !== "string" || !ID.test(b.id) || typeof b.blockKey !== "string" || !/^[a-z0-9-]{1,40}$/.test(b.blockKey)) return Response.json({ error: "id and blockKey are required" }, { status: 400 })
  if (b.result !== "OK" && b.result !== "ISSUE") return Response.json({ error: "result must be OK or ISSUE" }, { status: 400 })
  try {
    const s = await getSnowday(b.id)
    if (!s || !s.spec.days.some((d) => d.blocks.some((x) => x.key === b.blockKey))) return Response.json({ error: "No such block" }, { status: 404 })
    await recordTest(s.id, s.version, b.blockKey, await currentUser(), b.result, typeof b.note === "string" ? b.note.trim() : "")
    return Response.json({ saved: true })
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : "Failed" }, { status: 500 })
  }
}
