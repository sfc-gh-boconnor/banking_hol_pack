/** POST /api/presence - { path, module, step, title }: where the caller is in the Lab Companion now. */
import { currentUser } from "@/lib/lab"
import { recordPresence } from "@/lib/helpdesk"

export const dynamic = "force-dynamic"

export async function POST(req: Request) {
  const b = (await req.json().catch(() => ({}))) as { path?: unknown; module?: unknown; step?: unknown; title?: unknown }
  if (typeof b.path !== "string") return Response.json({ error: "path is required" }, { status: 400 })
  const module = typeof b.module === "string" && /^[A-Z0-9]{2,8}$/.test(b.module) ? b.module : null
  const step = Number.isInteger(b.step) && (b.step as number) > 0 && (b.step as number) < 200 ? (b.step as number) : null
  try {
    await recordPresence(await currentUser(), { path: b.path, module, step, title: typeof b.title === "string" ? b.title : null })
    return Response.json({ ok: true })
  } catch (e) {
    // the console is a nice-to-have: never break the page for it
    console.warn(new Date().toISOString(), "[presence] failed", e instanceof Error ? e.message : e)
    return Response.json({ ok: false })
  }
}
