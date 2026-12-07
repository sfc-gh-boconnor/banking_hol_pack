/** GET /api/hackathon/team - the signed-in person's team: brief, roster, submission, progress, what's built, leaderboard (when released). */
import { getHome } from "@/lib/hackathon"
import { isLabAdmin, isLabHelper } from "@/lib/lab-mode"
import { fail, json, needHackathon } from "@/lib/hackathon-api"

export const dynamic = "force-dynamic"

export async function GET() {
  const off = await needHackathon()
  if (off) return off
  try {
    const [home, admin, helper] = await Promise.all([getHome(), isLabAdmin(), isLabHelper()])
    return json({ ...home, admin, helper })
  } catch (e) {
    return fail(e, "Failed to load your team")
  }
}
