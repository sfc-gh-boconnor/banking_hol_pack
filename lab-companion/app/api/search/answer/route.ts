/**
 * POST /api/search/answer - { q, type?, module?, pathway?, useCase? }: an AI answer about the lab, grounded in
 * the module catalogue and the lab search's best matches, with those matches as numbered sources.
 * Facilitators' answers can draw on answer keys and catch-up scripts; attendees' can't.
 */
import { isLabAdmin } from "@/lib/data-load"
import { SOURCE_TYPES, type SourceType } from "@/lib/content-search"
import { answerQuestion } from "@/lib/content-answer"

export const dynamic = "force-dynamic"

export async function POST(req: Request) {
  const b = (await req.json().catch(() => ({}))) as Record<string, unknown>
  const str = (k: string) => (typeof b[k] === "string" ? (b[k] as string).trim() : "")
  const query = str("q").slice(0, 400)
  if (query.length < 3) return Response.json({ error: "Ask a question" }, { status: 400 })
  const type = str("type") as SourceType
  const module = str("module")
  const pathway = str("pathway")
  const useCase = str("useCase")
  if (type && !SOURCE_TYPES.includes(type)) return Response.json({ error: "unknown type" }, { status: 400 })
  if (module && !/^[A-Z]+\d*$/.test(module)) return Response.json({ error: "unknown module" }, { status: 400 })
  if (pathway && !/^[A-Za-z /&-]{1,60}$/.test(pathway)) return Response.json({ error: "unknown pathway" }, { status: 400 })
  if (useCase && !/^[a-z0-9-]{1,60}$/.test(useCase)) return Response.json({ error: "unknown use case" }, { status: 400 })
  try {
    const facilitator = await isLabAdmin()
    const answer = await answerQuestion({
      query, facilitator, type: type || undefined, module: module || undefined, pathway: pathway || undefined, useCase: useCase || undefined,
    })
    return Response.json({ ...answer, facilitator })
  } catch (e) {
    console.error(new Date().toISOString(), "[answer] failed", e)
    return Response.json({ error: e instanceof Error ? e.message : "Couldn't answer that" }, { status: 500 })
  }
}
