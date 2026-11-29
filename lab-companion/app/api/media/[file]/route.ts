/**
 * GET /api/media/<file>  - a lab clip or image, streamed from the app's own URL.
 *
 * The bytes come from BANKING_HOL.CONTENT.MEDIA_STAGE through CONTENT.READ_MEDIA (setup/16_content.sql):
 * the deployed app's pages don't load video from presigned S3 links, and a redirect inside the
 * container goes to its internal address. Clips are held in memory (lib/media-cache.ts, warmed when
 * the app loads its content) and Range requests are answered, so video streams and seeks.
 */
import { getMedia, type MediaEntry } from "@/lib/media-cache"

export const dynamic = "force-dynamic"

const FILE = /^[\w.-]+\.(mp4|png|jpe?g|webp|gif|html)$/i
const TYPES: Record<string, string> = { mp4: "video/mp4", png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp", gif: "image/gif", html: "text/html; charset=utf-8" }
// HTML diagrams (media/clips/*.html) are static pages: no scripts, no forms, no network beyond this
// app's own fonts and images. The frame in the step is sandboxed too.
const PAGE_HEADERS = {
  "Content-Security-Policy": "sandbox; default-src 'none'; style-src 'unsafe-inline'; img-src 'self' data:; font-src 'self'",
  "X-Content-Type-Options": "nosniff",
}

export async function GET(req: Request, { params }: { params: Promise<{ file: string }> }) {
  const { file } = await params
  if (!FILE.test(file)) return new Response("Not a lab media file", { status: 400 })
  let e: MediaEntry | null
  try {
    e = await getMedia(file)
  } catch (err) {
    console.warn(new Date().toISOString(), `[media] ${file} could not be read`, err instanceof Error ? err.message : err)
    return new Response("Media not available", { status: 503 })
  }
  if (!e) return new Response("Not found", { status: 404 })

  const type = TYPES[file.split(".").pop()!.toLowerCase()] ?? "application/octet-stream"
  const base = {
    "Content-Type": type, "Accept-Ranges": "bytes", ETag: e.etag, "Cache-Control": "private, max-age=3600",
    ...(file.toLowerCase().endsWith(".html") ? PAGE_HEADERS : {}),
  }
  if (req.headers.get("if-none-match") === e.etag) return new Response(null, { status: 304, headers: base })

  const size = e.bytes.length
  const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.get("range") ?? "")
  if (range) {
    let start = range[1] ? Number(range[1]) : size - Number(range[2])
    let end = range[1] && range[2] ? Number(range[2]) : size - 1
    if (!range[1] && !range[2]) { start = 0; end = size - 1 }
    if (start >= size || start < 0 || end < start) {
      return new Response(null, { status: 416, headers: { ...base, "Content-Range": `bytes */${size}` } })
    }
    end = Math.min(end, size - 1)
    return new Response(new Uint8Array(e.bytes.subarray(start, end + 1)), {
      status: 206,
      headers: { ...base, "Content-Range": `bytes ${start}-${end}/${size}`, "Content-Length": String(end - start + 1) },
    })
  }
  return new Response(new Uint8Array(e.bytes), { headers: { ...base, "Content-Length": String(size) } })
}
