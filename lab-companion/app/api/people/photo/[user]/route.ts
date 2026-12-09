/**
 * GET /api/people/photo/[user]?size=thumb|full&v=<PHOTO_VERSION>
 * The JPEG, cached by the browser for a year. The version is in the address, so a new photo is a new address and
 * an old one is never served stale.
 */
import { readPhoto } from "@/lib/people"

export const dynamic = "force-dynamic"

export async function GET(req: Request, ctx: { params: Promise<{ user: string }> }) {
  const { user } = await ctx.params
  const size = new URL(req.url).searchParams.get("size") === "full" ? "full" : "thumb"
  try {
    const jpeg = await readPhoto(decodeURIComponent(user), size)
    if (!jpeg) return new Response(null, { status: 404, headers: { "Cache-Control": "no-store" } })
    return new Response(new Uint8Array(jpeg), {
      headers: { "Content-Type": "image/jpeg", "Content-Length": String(jpeg.length), "Cache-Control": "public, max-age=31536000, immutable" },
    })
  } catch {
    return new Response(null, { status: 500, headers: { "Cache-Control": "no-store" } })
  }
}
