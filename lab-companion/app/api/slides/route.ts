/**
 * GET  /api/slides                          - the current deck and its history (helpers and facilitators)
 * POST /api/slides { action: "UNDO" | "RESET" | "SET", deck? } - facilitators only
 */
import { currentUser } from "@/lib/lab"
import { isLabAdmin, isLabHelper } from "@/lib/lab-mode"
import { validateDeck } from "@/lib/slides"
import { loadDeck, resetDeck, saveDeck, undoDeck } from "@/lib/slides-store"

export const dynamic = "force-dynamic"
const NO_STORE = { "Cache-Control": "no-store" }

export async function GET() {
  if (!(await isLabHelper())) return Response.json({ error: "Helpers only" }, { status: 403 })
  return Response.json(await loadDeck(), { headers: NO_STORE })
}

export async function POST(req: Request) {
  if (!(await isLabAdmin())) return Response.json({ error: "Facilitators only" }, { status: 403 })
  const { action, deck } = (await req.json().catch(() => ({}))) as { action?: unknown; deck?: unknown }
  try {
    const by = await currentUser()
    if (action === "UNDO") {
      if (!(await undoDeck())) return Response.json({ error: "Nothing to undo" }, { status: 409, headers: NO_STORE })
    } else if (action === "RESET") {
      await resetDeck(by)
    } else if (action === "SET") {
      const v = validateDeck(deck)
      if (!v.ok) return Response.json({ error: v.error }, { status: 400, headers: NO_STORE })
      await saveDeck(v.deck, "Edited by hand", by)
    } else {
      return Response.json({ error: "action must be UNDO, RESET or SET" }, { status: 400, headers: NO_STORE })
    }
    return Response.json(await loadDeck(), { headers: NO_STORE })
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : "Failed" }, { status: 500, headers: NO_STORE })
  }
}
