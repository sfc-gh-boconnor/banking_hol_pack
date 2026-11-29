/**
 * POST /api/claim - { first_name, last_name, email, team }: a walk-in signed in with a spare seat card
 * (setup/17_multi_user.sql) names it. Only the signed-in seat itself can be claimed.
 */
import { currentUser } from "@/lib/lab"
import { callVariant } from "@/lib/lab-mode"

export const dynamic = "force-dynamic"

export async function POST(req: Request) {
  const b = (await req.json().catch(() => ({}))) as Record<string, unknown>
  const pick = (k: string) => (typeof b[k] === "string" ? (b[k] as string).trim().slice(0, 100) : "")
  try {
    const user = await currentUser()
    const r = await callVariant("CALL BANKING_HOL.LAB.CLAIM_SPARE(?, ?, ?, ?, ?)", [user, pick("first_name"), pick("last_name"), pick("email"), pick("team")])
    if (r?.error) return Response.json({ error: r.error }, { status: 409 })
    return Response.json(r)
  } catch (e) {
    console.error(new Date().toISOString(), "[claim] claim failed", e)
    return Response.json({ error: "Couldn't save your details. Ask your facilitator." }, { status: 500 })
  }
}
