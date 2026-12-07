/** POST /api/hackathon/members - { people: [{ first_name, last_name, email, username? }] }: a team leader adds people to their own team.
 *  The answer holds each new person's one-time password (shown once, never stored). */
import { callAsCaller, unwrap } from "@/lib/hackathon"
import { fail, json, needHackathon, readBody, str } from "@/lib/hackathon-api"

export const dynamic = "force-dynamic"
export const maxDuration = 300

export async function POST(req: Request) {
  const off = await needHackathon()
  if (off) return off
  const b = await readBody(req)
  const people = Array.isArray(b.people) ? b.people.slice(0, 10) : []
  if (!people.length) return json({ error: "Add at least one person" }, 400)
  const rows = people.map((p: any) => ({ first_name: str(p?.first_name, 80), last_name: str(p?.last_name, 80), email: str(p?.email, 200), username: str(p?.username, 120) }))
  try {
    return json(unwrap(await callAsCaller("CALL BANKING_HOL.LAB.ADD_TEAM_MEMBERS(?)", [JSON.stringify(rows)])))
  } catch (e) {
    return fail(e, "Could not add them", 400)
  }
}
