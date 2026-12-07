/** GET /api/hackathon/judging - what a judge sees: teams, submissions, criteria, their scores, what each team built, the leaderboard.
 *  Judges, helpers and the facilitator only (the views show nothing to anyone else). */
import { getJudging } from "@/lib/hackathon"
import { isLabAdmin, isLabHelper } from "@/lib/lab-mode"
import { fail, json, needHackathon } from "@/lib/hackathon-api"

export const dynamic = "force-dynamic"

export async function GET() {
  const off = await needHackathon()
  if (off) return off
  try {
    const [data, admin, helper] = await Promise.all([getJudging(), isLabAdmin(), isLabHelper()])
    if (!data.me?.IS_JUDGE && !admin && !helper) return json({ error: "Judges only" }, 403)
    return json({ ...data, canScore: !!data.me?.IS_JUDGE })
  } catch (e) {
    return fail(e, "Failed to load the judging area")
  }
}
