/** GET /api/slides/images/[id] - the PNG, cached for a year: a picture is never edited, a new one gets a new id. */
import { isLabHelper } from "@/lib/lab-mode"
import { IMAGE_ID, readImage } from "@/lib/slide-images"

export const dynamic = "force-dynamic"

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params
  if (!IMAGE_ID.test(id)) return new Response(null, { status: 404 })
  // the deck is shown by helpers and facilitators, so pictures are theirs too
  if (!(await isLabHelper())) return new Response(null, { status: 403, headers: { "Cache-Control": "no-store" } })
  try {
    const png = await readImage(id)
    if (!png) return new Response(null, { status: 404, headers: { "Cache-Control": "no-store" } })
    return new Response(new Uint8Array(png), {
      headers: { "Content-Type": "image/png", "Content-Length": String(png.length), "Cache-Control": "private, max-age=31536000, immutable" },
    })
  } catch {
    return new Response(null, { status: 500, headers: { "Cache-Control": "no-store" } })
  }
}
