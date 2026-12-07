/** POST /api/hackathon/mentor - { question, history? }: ask the team's mentor agent. It runs with the asker's rights. */
import { askMentor, type MentorTurn } from "@/lib/hackathon"
import { fail, json, needHackathon, readBody, str } from "@/lib/hackathon-api"

export const dynamic = "force-dynamic"
export const maxDuration = 180

export async function POST(req: Request) {
  const off = await needHackathon()
  if (off) return off
  const b = await readBody(req)
  const question = str(b.question, 500)
  if (!question) return json({ error: "Ask a question" }, 400)
  const history: MentorTurn[] = Array.isArray(b.history)
    ? b.history
        .filter((t: any) => (t?.role === "user" || t?.role === "assistant") && typeof t?.text === "string")
        .map((t: any) => ({ role: t.role, text: String(t.text).slice(0, 2000) }))
    : []
  try {
    return json(await askMentor(question, history))
  } catch (e) {
    return fail(e, "The mentor could not answer", 502)
  }
}
