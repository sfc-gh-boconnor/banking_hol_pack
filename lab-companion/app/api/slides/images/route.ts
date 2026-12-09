/**
 * POST /api/slides/images { png (base64), name } - save a picture for a picture slide (facilitators only). Returns { id }.
 */
import { currentUser } from "@/lib/lab"
import { isLabAdmin } from "@/lib/lab-mode"
import { checkPng, saveImage } from "@/lib/slide-images"

export const dynamic = "force-dynamic"
const NO_STORE = { "Cache-Control": "no-store" }

export async function POST(req: Request) {
  if (!(await isLabAdmin())) return Response.json({ error: "Facilitators only" }, { status: 403, headers: NO_STORE })
  const { png, name } = (await req.json().catch(() => ({}))) as { png?: unknown; name?: unknown }
  const problem = checkPng(png)
  if (problem) return Response.json({ error: problem }, { status: 400, headers: NO_STORE })
  try {
    const id = await saveImage(png as string, typeof name === "string" && name.trim() ? name.trim() : "Picture", await currentUser())
    return Response.json({ id }, { headers: NO_STORE })
  } catch (e) {
    console.error(new Date().toISOString(), "[slides] save image failed", e instanceof Error ? e.message : e)
    return Response.json({ error: "Couldn't save the picture" }, { status: 500, headers: NO_STORE })
  }
}
