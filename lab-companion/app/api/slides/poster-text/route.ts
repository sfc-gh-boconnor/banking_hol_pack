/**
 * POST /api/slides/poster-text { theme, people: [userName] } - the poster's captions, written by the slides model.
 * Names, job titles and roles come from LAB.PEOPLE on the server, never from the browser, and only people who ticked
 * Show on slides are used. Photos are never sent to a model. Facilitators only.
 */
import { isLabAdmin } from "@/lib/lab-mode"
import { listPeople } from "@/lib/people"
import { askSlidesModel } from "@/lib/slides-edit"
import { MAX_POSTER_PEOPLE, POSTER_THEMES, defaultPosterText, parsePosterReply, posterPrompt, type PosterPerson, type PosterTheme } from "@/lib/team-poster-text"

export const dynamic = "force-dynamic"
const NO_STORE = { "Cache-Control": "no-store" }

export async function POST(req: Request) {
  if (!(await isLabAdmin())) return Response.json({ error: "Facilitators only" }, { status: 403, headers: NO_STORE })
  const { theme, people: wanted } = (await req.json().catch(() => ({}))) as { theme?: unknown; people?: unknown }
  if (!POSTER_THEMES.includes(theme as PosterTheme)) return Response.json({ error: "Unknown theme" }, { status: 400, headers: NO_STORE })
  const want = Array.isArray(wanted) ? wanted.filter((x): x is string => typeof x === "string").map((x) => x.toUpperCase()) : []
  const all = await listPeople()
  // the order the facilitator sees, and only people who agreed to be on the slides
  const people: PosterPerson[] = want
    .map((u) => all.find((p) => p.USER_NAME === u && p.SHOW_ON_SLIDES && (p.ROLE_LABEL === "FACILITATOR" || p.ROLE_LABEL === "HELPER")))
    .filter((p): p is NonNullable<typeof p> => !!p)
    .slice(0, MAX_POSTER_PEOPLE)
    .map((p) => ({ userName: p.USER_NAME, name: [p.FIRST_NAME, p.LAST_NAME].filter(Boolean).join(" ") || p.USER_NAME, jobTitle: p.JOB_TITLE, role: p.ROLE_LABEL }))
  if (!people.length) return Response.json({ error: "Tick Show on slides for at least one person first" }, { status: 400, headers: NO_STORE })
  try {
    const reply = await askSlidesModel(posterPrompt(theme as PosterTheme, people))
    return Response.json({ text: parsePosterReply(reply, theme as PosterTheme, people), written: "ai" }, { headers: NO_STORE })
  } catch (e) {
    console.warn(new Date().toISOString(), "[slides] poster text failed", e instanceof Error ? e.message : e)
    return Response.json({ text: defaultPosterText(theme as PosterTheme, people), written: "default" }, { headers: NO_STORE })
  }
}
