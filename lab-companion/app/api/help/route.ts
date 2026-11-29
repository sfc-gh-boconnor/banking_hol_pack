/**
 * GET   /api/help - your open raise-hand request; helpers: ?queue=1 for everyone's
 * POST  /api/help - { module, step, note } raises your hand (one open request each)
 * PATCH /api/help - attendees: { cancel: true }. Helpers: { id, action: CLAIM | RESOLVE }
 */
import { currentUser } from "@/lib/lab"
import { isLabHelper } from "@/lib/lab-mode"
import { cancelHelp, helpQueue, myHelp, raiseHand, updateHelp } from "@/lib/helpdesk"

export const dynamic = "force-dynamic"

export async function GET(req: Request) {
  try {
    if (new URL(req.url).searchParams.get("queue") === "1") {
      if (!(await isLabHelper())) return Response.json({ error: "Helpers only" }, { status: 403 })
      return Response.json({ queue: await helpQueue() })
    }
    return Response.json({ request: await myHelp(await currentUser()) })
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : "Failed" }, { status: 500 })
  }
}

export async function POST(req: Request) {
  const b = (await req.json().catch(() => ({}))) as { module?: unknown; step?: unknown; note?: unknown }
  const module = typeof b.module === "string" && /^[A-Z0-9]{2,8}$/.test(b.module) ? b.module : null
  const step = Number.isInteger(b.step) && (b.step as number) > 0 && (b.step as number) < 200 ? (b.step as number) : null
  try {
    await raiseHand(await currentUser(), module, step, typeof b.note === "string" ? b.note.trim() : "")
    return Response.json({ raised: true })
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : "Failed" }, { status: 500 })
  }
}

export async function PATCH(req: Request) {
  const b = (await req.json().catch(() => ({}))) as { id?: unknown; action?: unknown; cancel?: unknown }
  try {
    const user = await currentUser()
    if (b.cancel === true) {
      await cancelHelp(user)
      return Response.json({ ok: true })
    }
    if (!(await isLabHelper())) return Response.json({ error: "Helpers only" }, { status: 403 })
    if (typeof b.id !== "string" || (b.action !== "CLAIM" && b.action !== "RESOLVE")) return Response.json({ error: "id and action CLAIM or RESOLVE" }, { status: 400 })
    await updateHelp(b.id, b.action, user)
    return Response.json({ ok: true })
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : "Failed" }, { status: 500 })
  }
}
