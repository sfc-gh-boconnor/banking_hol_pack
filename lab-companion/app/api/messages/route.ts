/**
 * GET   /api/messages          - your messages (helpers: ?all=1 for every message)
 * POST  /api/messages          - { to, body }. Helpers send to an attendee or to everyone (to: null);
 *                                attendees can only reply to the helpers.
 * PATCH /api/messages          - { read: [ids] } marks your messages as seen
 */
import { currentUser } from "@/lib/lab"
import { isLabHelper } from "@/lib/lab-mode"
import { allMessages, HELPERS, markRead, messagesFor, sendMessage } from "@/lib/helpdesk"

export const dynamic = "force-dynamic"

export async function GET(req: Request) {
  try {
    const user = await currentUser()
    const all = new URL(req.url).searchParams.get("all") === "1"
    if (all) {
      if (!(await isLabHelper())) return Response.json({ error: "Helpers only" }, { status: 403 })
      return Response.json({ user, messages: await allMessages() })
    }
    return Response.json({ user, messages: await messagesFor(user) })
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : "Failed to load messages" }, { status: 500 })
  }
}

export async function POST(req: Request) {
  const { to, body } = (await req.json().catch(() => ({}))) as { to?: unknown; body?: unknown }
  if (typeof body !== "string" || !body.trim()) return Response.json({ error: "body is required" }, { status: 400 })
  try {
    const user = await currentUser()
    const helper = await isLabHelper()
    let target: string | null
    if (!helper) target = HELPERS
    else if (to === null || to === undefined || to === "") target = null
    else if (typeof to === "string" && /^[A-Za-z0-9_.@-]{1,120}$/.test(to)) target = to.toUpperCase()
    else if (to === HELPERS) target = HELPERS
    else return Response.json({ error: "to must be a user name or null for everyone" }, { status: 400 })
    await sendMessage(user, target, body.trim())
    return Response.json({ sent: true })
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : "Failed to send" }, { status: 500 })
  }
}

export async function PATCH(req: Request) {
  const { read } = (await req.json().catch(() => ({}))) as { read?: unknown }
  if (!Array.isArray(read) || !read.every((x) => typeof x === "string")) return Response.json({ error: "read must be a list of ids" }, { status: 400 })
  try {
    await markRead(await currentUser(), read as string[])
    return Response.json({ ok: true })
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : "Failed" }, { status: 500 })
  }
}
