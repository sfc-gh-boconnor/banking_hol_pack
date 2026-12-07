"use client"

import { useState } from "react"
import { Bot, Send } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { postJson } from "@/components/lab/use-lab-mode"
import { Field, Status, errorText } from "@/components/lab/hack-ui"

type Turn = { role: "user" | "assistant"; text: string; tools?: string[] }

const STARTERS = ["What should we build first?", "Who on our team should take which part?", "What are the other teams working on?", "What is still missing before we submit?"]

/** The team's AI mentor: a Cortex Agent made for this team that knows its brief, its members and what it has built. */
export function HackMentor({ teamName }: { teamName: string }) {
  const [turns, setTurns] = useState<Turn[]>([])
  const [q, setQ] = useState("")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function ask(question: string) {
    const text = question.trim()
    if (!text || busy) return
    setBusy(true)
    setError(null)
    const history = turns.map((t) => ({ role: t.role, text: t.text }))
    setTurns((t) => [...t, { role: "user", text }])
    setQ("")
    try {
      const r = await postJson<{ text: string; tools: string[] }>("/api/hackathon/mentor", { question: text, history })
      setTurns((t) => [...t, { role: "assistant", text: r.text, tools: r.tools }])
    } catch (e) {
      setError(errorText(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2"><Bot className="h-5 w-5 text-primary" aria-hidden />Your AI mentor</CardTitle>
        <CardDescription>
          A Cortex Agent made for {teamName}. It knows your brief, who is on the team, what you have built and which lab module to look at. It gives tips, not answers.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {turns.length === 0 && (
          <div className="flex flex-wrap gap-2">
            {STARTERS.map((s) => (
              <button key={s} type="button" onClick={() => ask(s)} className="rounded-full border px-3 py-1 text-xs hover:bg-muted">{s}</button>
            ))}
          </div>
        )}
        <div className="space-y-3" aria-live="polite">
          {turns.map((t, i) => (
            <div key={i} className={t.role === "user" ? "ml-8 rounded-lg bg-primary/10 p-3 text-sm" : "mr-8 whitespace-pre-wrap rounded-lg border p-3 text-sm leading-relaxed"}>
              {t.text}
              {t.tools && t.tools.length > 0 && <p className="mt-2 text-[11px] text-muted-foreground">Used: {t.tools.join(", ")}</p>}
            </div>
          ))}
          {busy && <p className="text-sm text-muted-foreground">Your mentor is thinking...</p>}
        </div>
        <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); void ask(q) }}>
          <Field value={q} onChange={(e) => setQ(e.target.value)} maxLength={500} placeholder="Ask your mentor" aria-label="Ask your mentor" />
          <Button type="submit" disabled={busy || !q.trim()}><Send className="h-4 w-4" aria-hidden /><span className="sr-only">Ask</span></Button>
        </form>
        <Status error={error} />
      </CardContent>
    </Card>
  )
}
