/** POST /api/hackathon/submission - { title, summary, demoUrl?, link? }: any team member submits (or updates) the team's project. */
import { callAsCaller, unwrap } from "@/lib/hackathon"
import { fail, json, needHackathon, readBody, str } from "@/lib/hackathon-api"

export const dynamic = "force-dynamic"

export async function POST(req: Request) {
  const off = await needHackathon()
  if (off) return off
  const b = await readBody(req)
  try {
    const r = unwrap(await callAsCaller("CALL BANKING_HOL.LAB.SUBMIT_PROJECT(?, ?, ?, ?)", [str(b.title, 120), str(b.summary, 2000), str(b.demoUrl, 500), str(b.link, 500)]))
    return json(r)
  } catch (e) {
    return fail(e, "Could not submit", 400)
  }
}
