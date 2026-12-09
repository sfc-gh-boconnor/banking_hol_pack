/**
 * GET /api/slides/images/[id] - a picture or video for a slide, with Range requests so a video starts and seeks.
 * A file never changes (a new one gets a new id), so it is cached for a year. Helpers and facilitators only,
 * like the deck itself.
 */
import { isLabHelper } from "@/lib/lab-mode"
import { IMAGE_ID, readMedia } from "@/lib/slide-images"

export const dynamic = "force-dynamic"
const NO_STORE = { "Cache-Control": "no-store" }

export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params
  if (!IMAGE_ID.test(id)) return new Response(null, { status: 404 })
  if (!(await isLabHelper())) return new Response(null, { status: 403, headers: NO_STORE })
  let m
  try {
    m = await readMedia(id)
  } catch {
    return new Response(null, { status: 500, headers: NO_STORE })
  }
  if (!m) return new Response(null, { status: 404, headers: NO_STORE })

  const etag = `"${m.sha}"`
  const base = { "Content-Type": m.contentType, "Accept-Ranges": "bytes", ETag: etag, "Cache-Control": "private, max-age=31536000, immutable", "X-Content-Type-Options": "nosniff" }
  if (req.headers.get("if-none-match") === etag) return new Response(null, { status: 304, headers: base })

  const size = m.bytes.length
  const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.get("range") ?? "")
  if (range && (range[1] || range[2])) {
    const start = range[1] ? Number(range[1]) : size - Number(range[2])
    const end = Math.min(range[1] && range[2] ? Number(range[2]) : size - 1, size - 1)
    if (start < 0 || start >= size || end < start) return new Response(null, { status: 416, headers: { ...base, "Content-Range": `bytes */${size}` } })
    return new Response(new Uint8Array(m.bytes.subarray(start, end + 1)), {
      status: 206,
      headers: { ...base, "Content-Range": `bytes ${start}-${end}/${size}`, "Content-Length": String(end - start + 1) },
    })
  }
  return new Response(new Uint8Array(m.bytes), { headers: { ...base, "Content-Length": String(size) } })
}
