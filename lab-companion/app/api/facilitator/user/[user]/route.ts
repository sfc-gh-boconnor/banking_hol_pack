/** GET /api/facilitator/user/<USER> - one attendee in detail, for the helper console. Helpers only. */
import { isLabHelper } from "@/lib/lab-mode"
import { attendeeDetail } from "@/lib/helpdesk"

export const dynamic = "force-dynamic"

export async function GET(_req: Request, { params }: { params: Promise<{ user: string }> }) {
  const { user } = await params
  const name = decodeURIComponent(user).toUpperCase()
  if (!/^[A-Z0-9_.@-]{1,120}$/.test(name)) return Response.json({ error: "Bad user name" }, { status: 400 })
  if (!(await isLabHelper())) return Response.json({ error: "Helpers and facilitators only" }, { status: 403 })
  try {
    return Response.json({ user: name, ...(await attendeeDetail(name)) })
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : "Failed" }, { status: 500 })
  }
}
