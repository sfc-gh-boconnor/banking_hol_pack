/**
 * GET /api/search?q=...&type=step|module|clip|image|answer_key|catchup&module=DA3
 * Search the lab content. Facilitators (HOL_ADMIN) also see answer keys and catch-up scripts.
 */
import { isLabAdmin } from "@/lib/data-load"
import { SOURCE_TYPES, searchContent, type SourceType } from "@/lib/content-search"

export const dynamic = "force-dynamic"

export async function GET(req: Request) {
  const url = new URL(req.url)
  const query = (url.searchParams.get("q") ?? "").trim().slice(0, 300)
  if (query.length < 2) return Response.json({ hits: [], mode: null, facilitator: false })
  const type = url.searchParams.get("type") as SourceType | null
  const module = url.searchParams.get("module")
  if (type && !SOURCE_TYPES.includes(type)) return Response.json({ error: "unknown type" }, { status: 400 })
  if (module && !/^[A-Z]+\d*$/.test(module)) return Response.json({ error: "unknown module" }, { status: 400 })
  try {
    const facilitator = await isLabAdmin()
    const { hits, mode } = await searchContent({ query, facilitator, type: type ?? undefined, module: module ?? undefined })
    return Response.json({ hits, mode, facilitator })
  } catch (e) {
    console.error(new Date().toISOString(), "[search] failed", e)
    return Response.json({ error: e instanceof Error ? e.message : "Search failed" }, { status: 500 })
  }
}
