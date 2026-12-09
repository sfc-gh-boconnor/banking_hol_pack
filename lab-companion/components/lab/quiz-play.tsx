"use client"

import { useEffect, useRef, useState } from "react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import { useQuery } from "@tanstack/react-query"
import { CheckCircle2, Sparkles, Trophy, XCircle } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { postJson, useLabMode } from "@/components/lab/use-lab-mode"
import { cn } from "@/lib/utils"

type RunState = {
  run: { runId: string; quizId: string; status: "OPEN" | "CLOSED" } | null
  title?: string
  questions?: { q: string; options: string[]; answer?: number; explain?: string }[]
  mine?: { question: number; choice: number; correct: boolean }[]
  answered?: number
  leaderboard?: { rank: number; name: string; correct: number; you: boolean }[]
}

function useRun(runId: string | null, every: number) {
  return useQuery<RunState>({
    queryKey: ["quiz-run", runId],
    queryFn: async () => (await fetch(`/api/quiz${runId ? `?run=${runId}` : ""}`, { cache: "no-store" })).json(),
    refetchInterval: every,
  })
}

/** On every page: when a quiz is live, a banner to join it (hidden on the quiz pages themselves). */
export function QuizBanner() {
  const path = usePathname() ?? ""
  const info = useLabMode().data
  const slow = (info?.pollSeconds ?? 15) / 15
  const q = useRun(null, 20_000 * slow)
  const run = q.data?.run
  if (!run || run.status !== "OPEN" || path.startsWith("/quiz") || path.startsWith("/facilitator/quiz")) return null
  const done = (q.data?.mine?.length ?? 0) >= (q.data?.questions?.length ?? 1)
  if (done) return null
  return (
    <div className="sticky top-0 z-40 flex flex-wrap items-center justify-center gap-3 bg-primary px-4 py-2 text-sm text-primary-foreground">
      <Sparkles className="h-4 w-4" />
      <span><b>{q.data?.title ?? "Quiz"}</b> has started.</span>
      <Button asChild size="sm" variant="secondary"><Link href="/quiz">Join the quiz</Link></Button>
    </div>
  )
}

/** /quiz: answer the live quiz, one question at a time, with the explanation after each answer. */
export function QuizPlay() {
  const q = useRun(null, 5_000)
  const [current, setCurrent] = useState<number | null>(null)
  const [feedback, setFeedback] = useState<{ correct: boolean; answer: number; explain: string; choice: number } | null>(null)
  const [busy, setBusy] = useState(false)
  const shownAt = useRef(Date.now())
  const data = q.data
  const questions = data?.questions ?? []
  const answered = new Set((data?.mine ?? []).map((m) => m.question))
  const next = questions.findIndex((_, i) => !answered.has(i))
  const idx = current ?? (next >= 0 ? next : null)
  useEffect(() => { shownAt.current = Date.now() }, [idx])

  if (!data) return <p className="text-sm text-muted-foreground">Loading...</p>
  if (!data.run) return <Card><CardContent className="py-8 text-center text-sm text-muted-foreground">No quiz is running right now. It appears here when your facilitator starts one.</CardContent></Card>

  async function choose(i: number, choice: number) {
    setBusy(true)
    try {
      const r = await postJson<{ correct: boolean; answer: number; explain: string }>("/api/quiz", { action: "ANSWER", run: data!.run!.runId, question: i, choice, ms: Date.now() - shownAt.current })
      setFeedback({ ...r, choice })
      q.refetch()
    } catch (e) {
      setFeedback({ correct: false, answer: -1, explain: e instanceof Error ? e.message : String(e), choice })
    } finally { setBusy(false) }
  }

  const score = (data.mine ?? []).filter((m) => m.correct).length
  if (idx === null || data.run.status === "CLOSED") {
    return (
      <Card>
        <CardHeader><CardTitle>{data.title}: {data.run.status === "CLOSED" ? "finished" : "all answered"}</CardTitle></CardHeader>
        <CardContent className="space-y-3 text-sm">
          <p className="text-lg">You scored <b>{score} of {questions.length}</b>.</p>
          <Leaderboard rows={data.leaderboard ?? []} />
          <Button asChild variant="outline"><Link href="/">Back to the agenda</Link></Button>
        </CardContent>
      </Card>
    )
  }
  const question = questions[idx]
  return (
    <Card>
      <CardHeader>
        <p className="text-xs font-medium uppercase tracking-wider text-primary">{data.title}: question {idx + 1} of {questions.length}</p>
        <CardTitle className="text-xl">{question.q}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-2">
        {question.options.map((o, j) => {
          const picked = feedback?.choice === j
          const right = feedback && feedback.answer === j
          return (
            <button key={j} disabled={busy || !!feedback} onClick={() => choose(idx, j)}
              className={cn("flex w-full items-center gap-3 rounded-md border p-3 text-left text-base hover:bg-accent disabled:cursor-default",
                right && "border-success bg-success/10", picked && !feedback?.correct && "border-destructive bg-destructive/10")}>
              <span className="font-mono font-semibold">{String.fromCharCode(65 + j)}</span>{o}
              {right && <CheckCircle2 className="ml-auto h-5 w-5 text-success" />}
              {picked && !feedback?.correct && <XCircle className="ml-auto h-5 w-5 text-destructive" />}
            </button>
          )
        })}
        {feedback && (
          <div className="space-y-2 pt-2 text-sm">
            <p className={feedback.correct ? "font-semibold text-success" : "font-semibold text-destructive"}>{feedback.correct ? "Right" : "Not this time"}</p>
            {feedback.explain && <p>{feedback.explain}</p>}
            <Button onClick={() => { setFeedback(null); setCurrent(null) }}>{answered.size >= questions.length ? "See the scores" : "Next question"}</Button>
          </div>
        )}
      </CardContent>
    </Card>
  )
}

function Leaderboard({ rows, big = false }: { rows: NonNullable<RunState["leaderboard"]>; big?: boolean }) {
  if (!rows.length) return <p className="text-muted-foreground">No answers yet.</p>
  return (
    <ol className={cn("space-y-1", big && "space-y-3")}>
      {rows.map((r) => (
        <li key={r.rank} className={cn("flex items-center gap-3 rounded-md px-3 py-1", r.you && "bg-primary/10 font-semibold", big && "py-2 text-3xl")}>
          <span className="w-8 font-mono">{r.rank}</span>
          {r.rank === 1 && <Trophy className={cn("h-4 w-4 text-primary", big && "h-8 w-8")} />}
          <span className="flex-1">{r.name}</span>
          <span>{r.correct}</span>
        </li>
      ))}
    </ol>
  )
}

/** /facilitator/quiz/<run>: the projector board with the live count and top ten, and Close. */
export function QuizProjector({ runId }: { runId: string }) {
  const q = useRun(runId, 3_000)
  const d = q.data
  if (!d?.run) return <p className="p-8 text-muted-foreground">This quiz isn&apos;t running.</p>
  return (
    <div className="mx-auto max-w-5xl space-y-8 p-8">
      <div className="flex flex-wrap items-center gap-4">
        <h1 className="flex-1 font-heading text-5xl font-black uppercase">{d.title}</h1>
        {d.run.status === "OPEN"
          ? <Button variant="outline" onClick={async () => { await postJson("/api/quiz", { action: "CLOSE", run: runId }); q.refetch() }}>Close the quiz</Button>
          : <span className="text-xl text-muted-foreground">Closed</span>}
      </div>
      {d.run.status === "OPEN" && <p className="text-3xl">Open the Lab Companion and select <b>Join the quiz</b>. {d.answered ?? 0} playing.</p>}
      <Leaderboard rows={d.leaderboard ?? []} big />
    </div>
  )
}

/** Start a quiz from the agenda or the Helper console, then open the projector board. */
export function StartQuizButton({ quizId, label = "Start the quiz" }: { quizId: string; label?: string }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  return (
    <>
      <Button size="sm" disabled={busy} onClick={async () => {
        setBusy(true); setError(null)
        try {
          const r = await postJson<{ run: string }>("/api/quiz", { action: "START", id: quizId })
          window.open(`/facilitator/quiz/${r.run}`, "_blank")
        } catch (e) { setError(e instanceof Error ? e.message : String(e)) } finally { setBusy(false) }
      }}><Sparkles className="h-4 w-4" />{busy ? "Starting..." : label}</Button>
      {error && <span className="text-xs text-destructive">{error}</span>}
    </>
  )
}
