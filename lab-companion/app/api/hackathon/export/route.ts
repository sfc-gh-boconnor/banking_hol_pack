/**
 * POST /api/hackathon/export - { team?, targetDb, sourceDb?, includeData? }: build the bundle of a team's work (LAB.EXPORT_TEAM_WORK).
 *                              A member exports their own team; the facilitator names any team.
 * GET  /api/hackathon/export?id=<export id> - download that bundle as one zip (README, deploy.sql, data, manifest).
 */
import { buildExport, exportFiles } from "@/lib/hackathon"
import { isLabAdmin } from "@/lib/lab-mode"
import { zipText } from "@/lib/zip"
import { fail, json, needHackathon, readBody, str } from "@/lib/hackathon-api"

export const dynamic = "force-dynamic"
export const maxDuration = 600

export async function POST(req: Request) {
  const off = await needHackathon()
  if (off) return off
  const b = await readBody(req)
  try {
    const admin = await isLabAdmin()
    // a team member's own team is worked out from who they are; only the facilitator names a team
    const team = admin ? str(b.team, 80) : ""
    return json(await buildExport(team, str(b.targetDb, 100), str(b.sourceDb, 100) || "BANKING_HOL", b.includeData !== false, admin && !!team))
  } catch (e) {
    return fail(e, "Could not build the export", 400)
  }
}

export async function GET(req: Request) {
  const off = await needHackathon()
  if (off) return off
  const id = new URL(req.url).searchParams.get("id") ?? ""
  try {
    const files = await exportFiles(id, await isLabAdmin())
    if (!files.length) return json({ error: "No such export, or it is not your team's" }, 404)
    const zip = zipText(files)
    return new Response(zip as BodyInit, {
      headers: {
        "Content-Type": "application/zip",
        "Content-Disposition": `attachment; filename="hackathon-export-${id.slice(0, 8)}.zip"`,
        "Cache-Control": "no-store",
      },
    })
  } catch (e) {
    return fail(e, "Could not download the export", 400)
  }
}
