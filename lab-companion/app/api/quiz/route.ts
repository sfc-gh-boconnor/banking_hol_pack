/**
 * GET  /api/quiz?run=<id>     the run: questions without answers (attendees), your answers, scores (any signed-in user)
 * GET  /api/quiz?id=<quizId>  the full quiz with answers (facilitators)
 * GET  /api/quiz              the open run, if any (any signed-in user: drives the Join the quiz banner)
 * POST /api/quiz  { action, ... }
 *   GENERATE { covers: [codes], count? }       facilitators: write questions with AI (saved unapproved)
 *   SAVE     { id?, quiz }                      facilitators: edits clear approval
 *   APPROVE  { id }                             facilitators
 *   START    { id }  / CLOSE { run }            facilitators and helpers
 *   ANSWER   { run, question, choice, ms }      anyone signed in, as themselves; one answer per question
 */
import { currentUser } from "@/lib/lab"
import { isLabAdmin, isLabHelper } from "@/lib/lab-mode"
import { getModule } from "@/lib/live-content"
import { generateQuiz } from "@/lib/quiz-generate"
import { rankScores, validateQuiz } from "@/lib/snowday"
import { answer, closeRun, getQuiz, getRun, myAnswers, openRun, saveQuiz, scores, startRun } from "@/lib/snowday-store"

export const dynamic = "force-dynamic"
const ID = /^[0-9a-f-]{36}$/i
const NO_STORE = { "Cache-Control": "no-store" }

export async function GET(req: Request) {
  const q = new URL(req.url).searchParams
  try {
    const user = await currentUser()
    const quizId = q.get("id")
    if (quizId) {
      if (!(await isLabAdmin())) return Response.json({ error: "Facilitators only" }, { status: 403 })
      if (!ID.test(quizId)) return Response.json({ error: "Bad id" }, { status: 400 })
      return Response.json(await getQuiz(quizId), { headers: NO_STORE })
    }
    const runId = q.get("run")
    const run = runId && ID.test(runId) ? await getRun(runId) : await openRun()
    if (!run) return Response.json({ run: null }, { headers: NO_STORE })
    const quiz = await getQuiz(run.quizId)
    if (!quiz?.approved) return Response.json({ run: null }, { headers: NO_STORE })
    const [mine, board] = await Promise.all([myAnswers(run.runId, user), scores(run.runId)])
    const answeredQ = new Set(mine.map((m) => m.question))
    return Response.json({
      run, title: quiz.quiz.title, user,
      // the right answer and explanation only for questions this person has answered
      questions: quiz.quiz.questions.map((x, i) => ({ q: x.q, options: x.options, ...(answeredQ.has(i) ? { answer: x.answer, explain: x.explain } : {}) })),
      mine,
      answered: board.answered,
      leaderboard: rankScores(board.scores).slice(0, 10).map((s, i) => ({ rank: i + 1, name: s.name, correct: s.correct, you: s.user === user })),
    }, { headers: NO_STORE })
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : "Failed" }, { status: 500 })
  }
}

export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as Record<string, any>
  try {
    const user = await currentUser()
    switch (body.action) {
      case "ANSWER": {
        if (typeof body.run !== "string" || !ID.test(body.run)) return Response.json({ error: "run is required" }, { status: 400 })
        const run = await getRun(body.run)
        if (!run || run.status !== "OPEN") return Response.json({ error: "This quiz has finished" }, { status: 400 })
        const quiz = await getQuiz(run.quizId)
        const qn = Number(body.question), choice = Number(body.choice)
        const question = quiz?.quiz.questions[qn]
        if (!question || !Number.isInteger(choice) || choice < 0 || choice > 3) return Response.json({ error: "Not a question or answer" }, { status: 400 })
        const correct = question.answer === choice
        const counted = await answer(run.runId, user, qn, choice, correct, Number(body.ms) || 0)
        return Response.json({ counted, correct, answer: question.answer, explain: question.explain }, { headers: NO_STORE })
      }
      case "START":
      case "CLOSE": {
        if (!(await isLabHelper())) return Response.json({ error: "Facilitators and helpers only" }, { status: 403 })
        if (body.action === "CLOSE") {
          if (typeof body.run !== "string" || !ID.test(body.run)) return Response.json({ error: "run is required" }, { status: 400 })
          await closeRun(body.run)
          return Response.json({ closed: true })
        }
        if (typeof body.id !== "string" || !ID.test(body.id)) return Response.json({ error: "id is required" }, { status: 400 })
        const quiz = await getQuiz(body.id)
        if (!quiz?.approved) return Response.json({ error: "Approve the quiz before starting it" }, { status: 400 })
        return Response.json({ run: await startRun(body.id, user) })
      }
    }
    if (!(await isLabAdmin())) return Response.json({ error: "Facilitators only" }, { status: 403 })
    switch (body.action) {
      case "GENERATE": {
        const covers = Array.isArray(body.covers) ? body.covers.filter((c: unknown) => typeof c === "string").slice(0, 6) : []
        const mods = (await Promise.all(covers.map((c: string) => getModule(c)))).filter(Boolean)
        const r = await generateQuiz(mods as any, Math.min(10, Math.max(3, Number(body.count) || 5)))
        if ("error" in r) return Response.json(r, { status: 422 })
        const id = await saveQuiz(typeof body.id === "string" && ID.test(body.id) ? body.id : null, r.quiz, false, user)
        return Response.json({ id, quiz: r.quiz, approved: false })
      }
      case "SAVE": {
        const v = validateQuiz(body.quiz)
        if (!v.ok) return Response.json({ error: v.error }, { status: 400 })
        const id = await saveQuiz(typeof body.id === "string" && ID.test(body.id) ? body.id : null, v.quiz, false, user)
        return Response.json({ id, quiz: v.quiz, approved: false })
      }
      case "APPROVE": {
        if (typeof body.id !== "string" || !ID.test(body.id)) return Response.json({ error: "id is required" }, { status: 400 })
        const quiz = await getQuiz(body.id)
        if (!quiz) return Response.json({ error: "No such quiz" }, { status: 404 })
        const v = validateQuiz(quiz.quiz)
        if (!v.ok) return Response.json({ error: v.error }, { status: 400 })
        await saveQuiz(body.id, v.quiz, true, user)
        return Response.json({ id: body.id, approved: true })
      }
      default:
        return Response.json({ error: "Unknown action" }, { status: 400 })
    }
  } catch (e) {
    console.error(new Date().toISOString(), "[quiz] failed", typeof body.action === "string" ? body.action : "")
    return Response.json({ error: e instanceof Error ? e.message : "Failed" }, { status: 500 })
  }
}
