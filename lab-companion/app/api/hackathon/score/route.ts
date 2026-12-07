/** POST /api/hackathon/score - { team, scores: [{ criterion, score, comment? }] }: a judge scores a team. Only judges can (LAB.SCORE_TEAM checks). */
import { callAsCaller, unwrap } from "@/lib/hackathon"
import { fail, json, needHackathon, readBody, str } from "@/lib/hackathon-api"

export const dynamic = "force-dynamic"

export async function POST(req: Request) {
  const off = await needHackathon()
  if (off) return off
  const b = await readBody(req)
  const team = str(b.team, 80)
  const scores: any[] = Array.isArray(b.scores) ? b.scores.slice(0, 30) : []
  if (!team || !scores.length) return json({ error: "Say which team and give at least one score" }, 400)
  try {
    const saved: unknown[] = []
    for (const s of scores) {
      const score = Number(s?.score)
      if (!Number.isFinite(score)) return json({ error: "Each score must be a number" }, 400)
      saved.push(unwrap(await callAsCaller("CALL BANKING_HOL.LAB.SCORE_TEAM(?, ?, ?, ?)", [team, str(s?.criterion, 40), score, str(s?.comment, 1000)])))
    }
    return json({ saved })
  } catch (e) {
    return fail(e, "Could not save the scores", 400)
  }
}
