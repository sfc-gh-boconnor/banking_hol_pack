/**
 * GET  /api/snowday            - facilitators and helpers: every Snowday (newest version), the lab modules with their
 *                                times and dependencies, pathways and use cases to start from.  ?id= adds one
 *                                Snowday's history, warnings and helpers' test results.
 * POST /api/snowday            - facilitators only. { action, ... }
 *   SAVE        { id?, spec, note? }           a new version (DRAFT, or the current status if TESTING)
 *   UNDO        { id }                          removes the newest version
 *   SET_STATUS  { id, status: DRAFT|TESTING }   ready for helpers to test, or back to draft
 *   PUBLISH     { id, apply: { slides, sessions, broadcast } }  attendees see it; optional outputs below
 *   UNPUBLISH   { id }                          attendees see the normal home again (slides and sessions stay)
 *
 * PUBLISH applies only the outputs ticked, in order (slides, sessions, broadcast), and marks the Snowday PUBLISHED
 * only when they all worked; anything that failed is reported and nothing after it runs.
 */
import { currentUser } from "@/lib/lab"
import { callVariant, isLabAdmin, isLabHelper } from "@/lib/lab-mode"
import { querySnowflake } from "@/lib/snowflake"
import { loadDeck, saveDeck } from "@/lib/slides-store"
import { validateDeck } from "@/lib/slides"
import { lintDeck } from "@/lib/slide-layout"
import { sendMessage } from "@/lib/helpdesk"
import { agendaText, mergeAgendaIntoDeck, toAgendaSlides, toSessions, validateSnowday, warnings } from "@/lib/snowday"
import { getQuizzes, getSnowday, history, listSnowdays, retireOthers, saveSnowday, testResults, undoSnowday } from "@/lib/snowday-store"
import { snowdayContext } from "@/lib/snowday-context"
import { getUseCases } from "@/lib/use-cases"

export const dynamic = "force-dynamic"
const ID = /^[0-9a-f-]{36}$/i

export async function GET(req: Request) {
  if (!(await isLabHelper())) return Response.json({ error: "Facilitators and helpers only" }, { status: 403 })
  try {
    const id = new URL(req.url).searchParams.get("id")
    const [ctx, snowdays, useCases] = await Promise.all([snowdayContext(), listSnowdays(), getUseCases()])
    const out: Record<string, unknown> = {
      snowdays: snowdays.map((s) => ({ id: s.id, version: s.version, status: s.status, title: s.spec.title, days: s.spec.days.length, createdBy: s.createdBy, createdAt: s.createdAt })),
      modules: ctx.modules,
      needs: Object.fromEntries(ctx.needs),
      pathways: ctx.content.pathways,
      useCases: useCases.map((u) => ({ id: u.id, title: u.title, modules: u.steps.map((s) => s.code) })),
    }
    if (id && ID.test(id)) {
      const s = await getSnowday(id)
      if (!s) return Response.json({ error: "No such Snowday" }, { status: 404 })
      const quizIds = s.spec.days.flatMap((d) => d.blocks.filter((b) => b.kind === "quiz" && b.quizId).map((b) => b.quizId!))
      const [hist, tests, quizzes] = await Promise.all([history(id), testResults(id), getQuizzes(quizIds)])
      out.snowday = s
      out.history = hist
      out.tests = tests
      out.quizzes = Object.fromEntries(quizzes.map((q) => [q.id, { approved: q.approved, title: q.quiz.title, questions: q.quiz.questions.length }]))
      out.warnings = warnings(s.spec, ctx.byCode, ctx.needs)
    }
    return Response.json(out, { headers: { "Cache-Control": "no-store" } })
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : "Failed" }, { status: 500 })
  }
}

export async function POST(req: Request) {
  if (!(await isLabAdmin())) return Response.json({ error: "Facilitators only" }, { status: 403 })
  const body = (await req.json().catch(() => ({}))) as Record<string, any>
  const user = await currentUser()
  const id = typeof body.id === "string" && ID.test(body.id) ? body.id : null
  try {
    const ctx = await snowdayContext()
    switch (body.action) {
      case "SAVE": {
        const v = validateSnowday(body.spec, ctx.codes)
        if (!v.ok) return Response.json({ error: v.error }, { status: 400 })
        const current = id ? await getSnowday(id) : null
        // editing a published Snowday saves a draft: attendees see the normal home until it's published again,
        // and the response says so (`unpublished`)
        const status = current?.status === "TESTING" ? "TESTING" : "DRAFT"
        const saved = await saveSnowday(id, v.spec, status, typeof body.note === "string" ? body.note : "Saved", user)
        return Response.json({ ...saved, status, warnings: warnings(v.spec, ctx.byCode, ctx.needs), unpublished: current?.status === "PUBLISHED" })
      }
      case "UNDO": {
        if (!id) return Response.json({ error: "id is required" }, { status: 400 })
        return Response.json({ undone: await undoSnowday(id) })
      }
      case "SET_STATUS": {
        const s = id ? await getSnowday(id) : null
        if (!s) return Response.json({ error: "No such Snowday" }, { status: 404 })
        if (body.status !== "DRAFT" && body.status !== "TESTING") return Response.json({ error: "status must be DRAFT or TESTING" }, { status: 400 })
        return Response.json(await saveSnowday(s.id, s.spec, body.status, body.status === "TESTING" ? "Ready for testing" : "Back to draft", user))
      }
      case "UNPUBLISH": {
        const s = id ? await getSnowday(id) : null
        if (!s) return Response.json({ error: "No such Snowday" }, { status: 404 })
        return Response.json(await saveSnowday(s.id, s.spec, "DRAFT", "Unpublished", user))
      }
      case "PUBLISH": {
        const s = id ? await getSnowday(id) : null
        if (!s) return Response.json({ error: "No such Snowday" }, { status: 404 })
        const v = validateSnowday(s.spec, ctx.codes)
        if (!v.ok) return Response.json({ error: v.error }, { status: 400 })
        const quizIds = v.spec.days.flatMap((d) => d.blocks.filter((b) => b.kind === "quiz").map((b) => b.quizId))
        if (quizIds.some((q) => !q)) return Response.json({ error: "Every quiz needs its questions written and approved, or remove the quiz block" }, { status: 400 })
        const quizzes = await getQuizzes(quizIds as string[])
        if (quizzes.length < new Set(quizIds).size || quizzes.some((q) => !q.approved)) return Response.json({ error: "Approve every quiz before publishing" }, { status: 400 })
        const apply = body.apply ?? {}
        const done: string[] = []
        const fail = (what: string, e: unknown) => Response.json({ error: `${what} failed: ${e instanceof Error ? e.message : String(e)}. Not published.`, done }, { status: 500 })
        if (apply.slides) {
          try {
            const { deck } = await loadDeck()
            const next = mergeAgendaIntoDeck(deck, toAgendaSlides(v.spec, ctx.byCode))
            const dv = validateDeck(next)
            if (!dv.ok) throw new Error(dv.error)
            const lint = lintDeck(dv.deck.slides)
            if (lint.length) throw new Error(lint[0])
            await saveDeck(dv.deck, `Snowday agenda: ${v.spec.title}`, user)
            done.push("slides")
          } catch (e) { return fail("Updating the agenda slides", e) }
        }
        if (apply.sessions) {
          try {
            await querySnowflake("DELETE FROM BANKING_HOL.LAB.LAB_SESSIONS")
            for (const r of toSessions(v.spec)) {
              await querySnowflake("INSERT INTO BANKING_HOL.LAB.LAB_SESSIONS (START_AT, END_AT, WARM_FRACTION) SELECT TO_TIMESTAMP_TZ(?), TO_TIMESTAMP_TZ(?), 0.33", { binds: [r.start, r.end] })
            }
            await callVariant("CALL BANKING_HOL.LAB.SCHEDULE_SESSIONS(20)", [])
            done.push("sessions")
          } catch (e) { return fail("Setting the compute sessions", e) }
        }
        if (apply.broadcast) {
          try {
            const [cfg] = await querySnowflake("SELECT (SELECT MAX(VALUE) FROM BANKING_HOL.LAB.SETUP_CONFIG WHERE KEY = 'SHORT_URL') AS S, (SELECT MAX(VALUE) FROM BANKING_HOL.LAB.SETUP_CONFIG WHERE KEY = 'APP_URL') AS A")
            const link = cfg?.S ? String(cfg.S) : cfg?.A ? String(cfg.A).replace(/^(?!https?:\/\/)/, "https://") : null
            await sendMessage(user, null, agendaText(v.spec, ctx.byCode, link))
            done.push("broadcast")
          } catch (e) { return fail("Sending the agenda", e) }
        }
        await retireOthers(s.id, user)
        const saved = await saveSnowday(s.id, v.spec, "PUBLISHED", `Published${done.length ? ` (${done.join(", ")})` : ""}`, user)
        return Response.json({ ...saved, done })
      }
      default:
        return Response.json({ error: "Unknown action" }, { status: 400 })
    }
  } catch (e) {
    console.error(new Date().toISOString(), "[snowday] failed", typeof body.action === "string" ? body.action : "")
    return Response.json({ error: e instanceof Error ? e.message : "Failed" }, { status: 500 })
  }
}
