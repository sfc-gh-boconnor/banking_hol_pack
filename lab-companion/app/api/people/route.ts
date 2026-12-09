/**
 * GET    /api/people                - everyone's profile (names, job titles, photo versions; never image bytes)
 * PUT    /api/people                - save a profile: your own, or (facilitators) anyone's with { user }
 * DELETE /api/people?user=NAME      - facilitators only: remove a profile and its photo
 */
import { currentUser } from "@/lib/lab"
import { isLabAdmin, isLabHelper } from "@/lib/lab-mode"
import { deletePerson, listPeople, ROLE_LABELS, saveProfile, type ProfileInput, type RoleLabel } from "@/lib/people"

export const dynamic = "force-dynamic"
const USER = /^[A-Za-z0-9_.@$-]{1,255}$/

export async function GET() {
  try {
    const [user, admin, helper, people] = await Promise.all([currentUser(), isLabAdmin(), isLabHelper(), listPeople()])
    return Response.json({ user, isAdmin: admin, isHelper: helper, people }, { headers: { "Cache-Control": "no-store" } })
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : "Failed to load people" }, { status: 500 })
  }
}

export async function PUT(req: Request) {
  const body = (await req.json().catch(() => ({}))) as ProfileInput & { user?: unknown }
  try {
    const me = await currentUser()
    const admin = await isLabAdmin()
    const target = typeof body.user === "string" && body.user ? body.user.toUpperCase() : me.toUpperCase()
    if (!USER.test(target)) return Response.json({ error: "Not a user name" }, { status: 400 })
    const other = target !== me.toUpperCase()
    if (other && !admin) return Response.json({ error: "You can only change your own profile" }, { status: 403 })
    let label: RoleLabel
    if (other) label = ROLE_LABELS.includes(body.role_label as RoleLabel) ? (body.role_label as RoleLabel) : "HELPER"
    else label = admin ? "FACILITATOR" : (await isLabHelper()) ? "HELPER" : "ATTENDEE"
    const error = await saveProfile(me, target, body, { label })
    if (error) return Response.json({ error }, { status: 400 })
    return Response.json({ saved: true })
  } catch (e) {
    console.error(new Date().toISOString(), "[people] save failed", e instanceof Error ? e.message : e)
    return Response.json({ error: "Couldn't save the profile" }, { status: 500 })
  }
}

export async function DELETE(req: Request) {
  if (!(await isLabAdmin())) return Response.json({ error: "Facilitators only" }, { status: 403 })
  const user = new URL(req.url).searchParams.get("user") ?? ""
  if (!USER.test(user)) return Response.json({ error: "user is required" }, { status: 400 })
  try {
    await deletePerson(user)
    return Response.json({ removed: true })
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : "Failed" }, { status: 500 })
  }
}
