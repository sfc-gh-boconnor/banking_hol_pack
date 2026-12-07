/** POST /api/hackathon/brief - the team leader picks a library brief ({ briefId }) or writes their own ({ title, summary }). */
import { callAsCaller, unwrap } from "@/lib/hackathon"
import { fail, json, needHackathon, readBody, str } from "@/lib/hackathon-api"

export const dynamic = "force-dynamic"
export const maxDuration = 120

export async function POST(req: Request) {
  const off = await needHackathon()
  if (off) return off
  const b = await readBody(req)
  const briefId = str(b.briefId, 40)
  if (briefId && !/^[A-Z0-9_]{2,40}$/.test(briefId)) return json({ error: "That is not a brief" }, 400)
  try {
    const r = unwrap(await callAsCaller("CALL BANKING_HOL.LAB.PICK_BRIEF(?, ?, ?)", [briefId, str(b.title, 200), str(b.summary, 2000)]))
    return json(r)
  } catch (e) {
    return fail(e, "Could not save the brief", 400)
  }
}
