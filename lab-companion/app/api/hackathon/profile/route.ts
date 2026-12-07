/** POST /api/hackathon/profile - { skills, superpower, rolePref, about }: what a member shares with their team and its mentor. */
import { callAsCaller, unwrap } from "@/lib/hackathon"
import { fail, json, needHackathon, readBody, str } from "@/lib/hackathon-api"

export const dynamic = "force-dynamic"

export async function POST(req: Request) {
  const off = await needHackathon()
  if (off) return off
  const b = await readBody(req)
  try {
    const r = unwrap(await callAsCaller("CALL BANKING_HOL.LAB.SAVE_MEMBER_PROFILE(?, ?, ?, ?)", [str(b.skills, 300), str(b.superpower, 300), str(b.rolePref, 100), str(b.about, 500)]))
    return json(r)
  } catch (e) {
    return fail(e, "Could not save your profile", 400)
  }
}
