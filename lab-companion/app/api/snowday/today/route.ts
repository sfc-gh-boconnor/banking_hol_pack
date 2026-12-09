/**
 * GET /api/snowday/today - the published Snowday for the Agenda tab (any signed-in user): every day with its timed
 * blocks, which day to show first (today in the event's time zone, else the next day to come, else the first),
 * and on an event day the block running now. { snowday: null } when nothing is published: no Agenda tab.
 * ?preview=<id> lets facilitators and helpers see a draft or testing Snowday as attendees will.
 */
import { isLabHelper } from "@/lib/lab-mode"
import { blockTitle, timeline, today } from "@/lib/snowday"
import { getSnowday, publishedSnowday } from "@/lib/snowday-store"
import { snowdayContext } from "@/lib/snowday-context"

export const dynamic = "force-dynamic"

export async function GET(req: Request) {
  try {
    const preview = new URL(req.url).searchParams.get("preview")
    const s = preview && /^[0-9a-f-]{36}$/i.test(preview) && (await isLabHelper()) ? await getSnowday(preview) : await publishedSnowday()
    if (!s || !s.spec.days.length) return Response.json({ snowday: null })
    const ctx = await snowdayContext()
    const t = today(s.spec)
    const todayDate = new Intl.DateTimeFormat("en-CA", { timeZone: s.spec.timezone }).format(new Date())
    const upcoming = s.spec.days.findIndex((d) => d.date >= todayDate)
    const dayIndex = t ? t.dayIndex : upcoming >= 0 ? upcoming : 0
    return Response.json({
      snowday: {
        id: s.id, version: s.version, title: s.spec.title, timezone: s.spec.timezone, status: s.status, preview: !!preview,
        dayIndex, isToday: !!t, nowKey: t?.nowKey ?? null, nextKey: t?.nextKey ?? null, nextBreakIn: t?.nextBreakIn ?? null,
        days: s.spec.days.map((d) => ({
          date: d.date,
          blocks: timeline(d).map((b) => ({
            key: b.key, kind: b.kind, start: b.start, end: b.end, minutes: b.minutes, code: b.code ?? null, note: b.note ?? null,
            title: blockTitle(b, ctx.byCode), fastForward: b.code ? !!ctx.byCode.get(b.code)?.fastForward : false,
          })),
        })),
      },
    }, { headers: { "Cache-Control": "no-store" } })
  } catch {
    return Response.json({ snowday: null }) // setup/22 not run yet: no Agenda tab
  }
}
