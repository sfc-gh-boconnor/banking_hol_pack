/** POST /api/slides/edit { instruction } - the chat editor: one AI_COMPLETE call, validated, then saved as a new version. */
import { currentUser } from "@/lib/lab"
import { isLabAdmin } from "@/lib/lab-mode"
import { editDeck } from "@/lib/slides-edit"
import { loadDeck, saveDeck } from "@/lib/slides-store"

export const dynamic = "force-dynamic"
const NO_STORE = { "Cache-Control": "no-store" }

export async function POST(req: Request) {
  if (!(await isLabAdmin())) return Response.json({ error: "Facilitators only" }, { status: 403 })
  const { instruction } = (await req.json().catch(() => ({}))) as { instruction?: unknown }
  if (typeof instruction !== "string" || !instruction.trim() || instruction.length > 1500) return Response.json({ error: "Tell me what to change, in under 1,500 characters" }, { status: 400 })
  try {
    const current = await loadDeck()
    const r = await editDeck(instruction.trim(), current.deck)
    if ("error" in r) return Response.json({ error: r.error }, { status: 422, headers: NO_STORE })
    await saveDeck(r.deck, instruction.trim(), await currentUser())
    return Response.json({ summary: r.summary, ...(await loadDeck()) }, { headers: NO_STORE })
  } catch (e) {
    console.error(new Date().toISOString(), "[slides] edit failed", e instanceof Error ? e.message : e)
    return Response.json({ error: "The editor couldn't reach the model. Try again." }, { status: 500, headers: NO_STORE })
  }
}
