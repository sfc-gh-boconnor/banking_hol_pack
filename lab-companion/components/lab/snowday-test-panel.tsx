"use client"

import { useState } from "react"
import Link from "next/link"
import { useQuery } from "@tanstack/react-query"
import { CheckCircle2, ExternalLink, FlaskConical, TriangleAlert } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { postJson } from "@/components/lab/use-lab-mode"
import { StartQuizButton } from "@/components/lab/quiz-play"
import { blockTitle, timeline, type ModuleInfo, type SnowdaySpec } from "@/lib/snowday"

type Data = {
  snowdays: { id: string; status: string; title: string }[]
  modules: ModuleInfo[]
  snowday?: { id: string; version: number; status: string; spec: SnowdaySpec }
  tests?: { blockKey: string; user: string; result: "OK" | "ISSUE"; note: string | null }[]
  quizzes?: Record<string, { approved: boolean }>
}

/**
 * Helper console: the Snowday being tested (or the published one) block by block. Each helper opens the lab, runs
 * through it as an attendee would (a private window signed in with a spare card), and marks Works or Problem.
 */
export function SnowdayTestPanel() {
  const list = useQuery<Data>({ queryKey: ["snowday-test-list"], queryFn: async () => (await fetch("/api/snowday", { cache: "no-store" })).json() })
  const target = list.data?.snowdays?.find((s) => s.status === "TESTING") ?? list.data?.snowdays?.find((s) => s.status === "PUBLISHED")
  const q = useQuery<Data>({
    queryKey: ["snowday", target?.id],
    enabled: !!target,
    queryFn: async () => (await fetch(`/api/snowday?id=${target!.id}`, { cache: "no-store" })).json(),
  })
  const [notes, setNotes] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState<string | null>(null)
  if (!target || !q.data?.snowday) return null
  const s = q.data.snowday
  const byCode = new Map((q.data.modules ?? []).map((m) => [m.code, m]))
  const testing = s.status === "TESTING"

  async function mark(blockKey: string, result: "OK" | "ISSUE") {
    setBusy(blockKey)
    try { await postJson("/api/snowday/tests", { id: s.id, blockKey, result, note: notes[blockKey] ?? "" }); q.refetch() } finally { setBusy(null) }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2"><FlaskConical className="h-4 w-4" />{testing ? "Test this Snowday" : "Today's Snowday"}: {s.spec.title}</CardTitle>
        <CardDescription>
          {testing
            ? "Walk each lab as an attendee would: open it in a private window signed in with a spare card, follow the steps and run Check my work. Then mark it Works or Problem with a note for the facilitator."
            : "The published agenda. Start each quiz when its block comes round; the board opens for the projector."}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4 text-sm">
        <Button asChild size="sm" variant="outline"><Link href={`/agenda?snowday=${s.id}`} target="_blank"><ExternalLink className="h-4 w-4" />Preview as attendees see it</Link></Button>
        {s.spec.days.map((day, di) => (
          <div key={day.date} className="space-y-1">
            {s.spec.days.length > 1 && <p className="font-medium">Day {di + 1} ({day.date})</p>}
            <ol className="divide-y rounded-md border">
              {timeline(day).filter((b) => b.kind === "module" || b.kind === "quiz").map((b) => {
                const mine = (q.data!.tests ?? []).filter((t) => t.blockKey === b.key)
                const issue = mine.find((t) => t.result === "ISSUE")
                const approved = b.quizId ? q.data!.quizzes?.[b.quizId]?.approved : false
                return (
                  <li key={b.key} className="flex flex-wrap items-center gap-2 px-3 py-2">
                    <span className="w-12 font-mono text-xs">{b.start}</span>
                    <span className="min-w-48 flex-1">{blockTitle(b, byCode)}</span>
                    {mine.length > 0 && (issue ? <Badge variant="destructive"><TriangleAlert className="mr-1 h-3 w-3" />{issue.user}: {issue.note || "Problem"}</Badge> : <Badge variant="success"><CheckCircle2 className="mr-1 h-3 w-3" />Works ({mine.length})</Badge>)}
                    {b.kind === "module" && b.code && <Button asChild size="sm" variant="ghost"><Link href={`/module/${b.code}`} target="_blank">Open lab</Link></Button>}
                    {b.kind === "quiz" && b.quizId && approved && <StartQuizButton quizId={b.quizId} label={testing ? "Try the quiz" : "Start the quiz"} />}
                    {b.kind === "quiz" && !approved && <span className="text-xs text-muted-foreground">Questions not approved yet</span>}
                    {testing && (
                      <span className="flex w-full flex-wrap gap-2 pl-14">
                        <input className="h-8 min-w-48 flex-1 rounded-md border bg-background px-2 text-xs" placeholder="Note for the facilitator (what went wrong, which step)" maxLength={500}
                          value={notes[b.key] ?? ""} onChange={(e) => setNotes({ ...notes, [b.key]: e.target.value })} aria-label={`Note for ${b.code ?? "quiz"}`} />
                        <Button size="sm" variant="outline" disabled={busy === b.key} onClick={() => mark(b.key, "OK")}>Works</Button>
                        <Button size="sm" variant="outline" disabled={busy === b.key} onClick={() => mark(b.key, "ISSUE")}>Problem</Button>
                      </span>
                    )}
                  </li>
                )
              })}
            </ol>
          </div>
        ))}
      </CardContent>
    </Card>
  )
}
