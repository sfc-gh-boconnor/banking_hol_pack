/**
 * GET /api/search?q=...&type=step|module|use_case|clip|image|answer_key|catchup&module=DA3&pathway=Data%20Scientist&useCase=app-scams
 * Search the lab content. Facilitators (HOL_ADMIN) also see answer keys and catch-up scripts.
 * GET /api/search?facets=1 - the modules, pathways (personas) and use cases the search box can filter on.
 */
import { isLabAdmin } from "@/lib/data-load"
import { SOURCE_TYPES, searchContent, searchFacets, type SourceType } from "@/lib/content-search"

export const dynamic = "force-dynamic"

export async function GET(req: Request) {
  const url = new URL(req.url)
  if (url.searchParams.get("facets")) {
    try {
      return Response.json(await searchFacets())
    } catch (e) {
      return Response.json({ error: e instanceof Error ? e.message : "Failed" }, { status: 500 })
    }
  }
  const query = (url.searchParams.get("q") ?? "").trim().slice(0, 300)
  if (query.length < 2) return Response.json({ hits: [], mode: null, facilitator: false })
  const type = url.searchParams.get("type") as SourceType | null
  const module = url.searchParams.get("module")
  const pathway = url.searchParams.get("pathway")
  const useCase = url.searchParams.get("useCase")
  if (type && !SOURCE_TYPES.includes(type)) return Response.json({ error: "unknown type" }, { status: 400 })
  if (module && !/^[A-Z]+\d*$/.test(module)) return Response.json({ error: "unknown module" }, { status: 400 })
  if (pathway && !/^[A-Za-z /&-]{1,60}$/.test(pathway)) return Response.json({ error: "unknown pathway" }, { status: 400 })
  if (useCase && !/^[a-z0-9-]{1,60}$/.test(useCase)) return Response.json({ error: "unknown use case" }, { status: 400 })
  try {
    const facilitator = await isLabAdmin()
    const { hits, mode } = await searchContent({
      query, facilitator, type: type ?? undefined, module: module ?? undefined, pathway: pathway ?? undefined, useCase: useCase ?? undefined,
    })
    return Response.json({ hits: hits.map(({ text: _text, ...h }) => h), mode, facilitator })
  } catch (e) {
    console.error(new Date().toISOString(), "[search] failed", e)
    return Response.json({ error: e instanceof Error ? e.message : "Search failed" }, { status: 500 })
  }
}
