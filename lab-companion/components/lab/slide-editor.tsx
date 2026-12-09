"use client"

import { useRef, useState } from "react"
import Link from "next/link"
import { ArrowDown, ArrowLeft, ArrowUp, Eye, EyeOff, Presentation, RotateCcw, Send, Undo2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { SlideThumb, pagesOf, type DeckData } from "@/components/lab/slide-deck"
import { TeamPosterButton } from "@/components/lab/team-poster"
import type { DeckState } from "@/lib/slides-store"
import type { DeckSpec } from "@/lib/slides"
import { cn } from "@/lib/utils"

type Turn = { role: "you" | "editor" | "problem"; text: string }

const EXAMPLES = [
  "Make the title slide say Payments data products",
  "Add an agenda slide after the outcomes with four sessions",
  "Hide the use cases slide",
]

export function SlideEditor({ initial, data }: { initial: DeckState; data: DeckData }) {
  const [state, setState] = useState(initial)
  const [sel, setSel] = useState(0)
  const [text, setText] = useState("")
  const [busy, setBusy] = useState(false)
  const [turns, setTurns] = useState<Turn[]>([{ role: "editor", text: "Tell me what to change. I can reword slides, add or remove them, and hide ones you don't want today. The sign-in slide always stays last." }])
  const log = useRef<HTMLDivElement>(null)
  const deck = state.deck
  // the slides as they will be drawn: a slide with more than fits continues on the next page
  const pages = pagesOf(deck.slides, data)
  const page = pages[Math.min(sel, pages.length - 1)]
  const srcIndex = (id: string) => deck.slides.findIndex((s) => s.id === id)

  const say = (t: Turn) => {
    setTurns((x) => [...x, t])
    setTimeout(() => log.current?.scrollTo({ top: log.current.scrollHeight }), 50)
  }

  async function call(url: string, body: unknown): Promise<{ ok: boolean; json: any }> {
    const r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) })
    return { ok: r.ok, json: await r.json().catch(() => ({})) }
  }

  async function send(instruction = text) {
    if (!instruction.trim() || busy) return
    setBusy(true); say({ role: "you", text: instruction }); setText("")
    try {
      const { ok, json } = await call("/api/slides/edit", { instruction })
      if (!ok) { say({ role: "problem", text: json.error ?? "That didn't work. The deck is unchanged." }); return }
      setState(json)
      say({ role: "editor", text: json.summary })
    } catch {
      say({ role: "problem", text: "Couldn't reach the editor. The deck is unchanged." })
    } finally {
      setBusy(false)
    }
  }

  async function act(action: "UNDO" | "RESET" | "SET", next?: DeckSpec, note?: string) {
    if (busy) return
    setBusy(true)
    try {
      const { ok, json } = await call("/api/slides", { action, deck: next })
      if (!ok) { say({ role: "problem", text: json.error ?? "That didn't work" }); return }
      setState(json)
      if (note) say({ role: "editor", text: note })
    } finally {
      setBusy(false)
    }
  }

  const isSignin = (i: number) => deck.slides[i].layout === "signin"
  const move = (i: number, d: -1 | 1) => {
    const j = i + d
    if (j < 0 || j >= deck.slides.length - 1 || isSignin(i)) return
    const slides = [...deck.slides]
    ;[slides[i], slides[j]] = [slides[j], slides[i]]
    setSel(pagesOf(slides.slice(0, j), data).length)
    act("SET", { slides }, "Moved the slide.")
  }
  const toggle = (i: number) => {
    if (isSignin(i)) return
    const slides = deck.slides.map((s, k) => (k === i ? { ...s, hidden: !s.hidden } : s))
    act("SET", { slides }, deck.slides[i].hidden ? "Slide shown." : "Slide hidden.")
  }

  return (
    <main className="mx-auto flex h-[calc(100vh-4rem)] max-w-[1500px] flex-col gap-4 px-4 py-4">
      <header className="flex flex-wrap items-center gap-3">
        <Button asChild variant="ghost" size="sm"><Link href="/facilitator"><ArrowLeft className="h-4 w-4" />Facilitator</Link></Button>
        <h1 className="text-xl font-semibold">Edit the opening slides</h1>
        <div className="ml-auto flex gap-2">
          <TeamPosterButton onAdded={() => window.location.reload()} />
          <Button size="sm" variant="outline" disabled={busy || !state.history.length} onClick={() => act("UNDO", undefined, "Undone.")}><Undo2 className="h-4 w-4" />Undo</Button>
          <Button size="sm" variant="outline" disabled={busy || state.isDefault} onClick={() => confirm("Go back to the built-in slides? You can still Undo.") && act("RESET", undefined, "Back to the default deck.")}><RotateCcw className="h-4 w-4" />Reset to default</Button>
          <Button asChild size="sm"><Link href="/facilitator/slides"><Presentation className="h-4 w-4" />Present</Link></Button>
        </div>
      </header>

      <div className="grid min-h-0 flex-1 gap-4 lg:grid-cols-[minmax(320px,420px)_1fr]">
        <section className="flex min-h-0 flex-col rounded-lg border">
          <div ref={log} className="min-h-0 flex-1 space-y-3 overflow-auto p-3" aria-live="polite">
            {turns.map((t, k) => (
              <div key={k} className={cn("rounded-lg px-3 py-2 text-sm", t.role === "you" ? "ml-8 bg-primary text-primary-foreground" : t.role === "problem" ? "mr-8 border border-destructive/40 bg-destructive/5 text-destructive" : "mr-8 bg-muted")}>
                <p className="whitespace-pre-wrap">{t.text}</p>
              </div>
            ))}
            {busy && <p className="text-xs text-muted-foreground">Working on it</p>}
          </div>
          {turns.length < 2 && (
            <div className="flex flex-wrap gap-2 px-3 pb-2">
              {EXAMPLES.map((e) => <button key={e} className="rounded-full border px-3 py-1 text-xs hover:bg-muted" onClick={() => send(e)}>{e}</button>)}
            </div>
          )}
          <div className="flex gap-2 border-t p-3">
            <textarea value={text} rows={2} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send() } }}
              placeholder="What should change?" aria-label="What should change?" className="flex-1 resize-none rounded-md border bg-background px-3 py-2 text-sm" />
            <Button size="icon" aria-label="Send" disabled={busy || !text.trim()} onClick={() => send()}><Send className="h-4 w-4" /></Button>
          </div>
        </section>

        <section className="flex min-h-0 flex-col gap-3">
          <div className="overflow-hidden rounded-lg border shadow-sm"><SlideThumb slide={page} data={data} /></div>
          <p className="text-xs text-muted-foreground">Slide {Math.min(sel, pages.length - 1) + 1} of {pages.length}{page.hidden ? " (hidden)" : ""}{page.part && page.part.of > 1 ? `. This slide continues over ${page.part.of} pages because it has more than fits one` : ""}. {state.isDefault ? "Showing the built-in deck." : `Saved as version ${state.version}.`}</p>
          <ol className="grid min-h-0 flex-1 grid-cols-2 content-start gap-3 overflow-auto pr-1 md:grid-cols-3 xl:grid-cols-4">
            {pages.map((pg, n) => {
              const i = srcIndex(pg.sourceId)
              return (
                <li key={pg.id} className={cn("rounded-md border p-1.5", n === sel && "border-[var(--sf-blue)] ring-1 ring-[var(--sf-blue)]")}>
                  <button className={cn("block w-full overflow-hidden rounded", pg.hidden && "opacity-40")} onClick={() => setSel(n)} aria-label={`Show slide ${n + 1}`}><SlideThumb slide={pg} data={data} /></button>
                  <div className="mt-1 flex items-center justify-between text-xs">
                    <span className="truncate text-muted-foreground">{n + 1}. {pg.layout}{pg.part && pg.part.of > 1 ? ` (${pg.part.n}/${pg.part.of})` : ""}</span>
                    {(!pg.part || pg.part.n === 1) && (
                      <span className="flex shrink-0">
                        <Button size="icon" variant="ghost" className="h-6 w-6" aria-label="Move up" disabled={busy || i === 0 || isSignin(i)} onClick={() => move(i, -1)}><ArrowUp className="h-3.5 w-3.5" /></Button>
                        <Button size="icon" variant="ghost" className="h-6 w-6" aria-label="Move down" disabled={busy || i >= deck.slides.length - 2 || isSignin(i)} onClick={() => move(i, 1)}><ArrowDown className="h-3.5 w-3.5" /></Button>
                        <Button size="icon" variant="ghost" className="h-6 w-6" aria-label={pg.hidden ? "Show" : "Hide"} disabled={busy || isSignin(i)} onClick={() => toggle(i)}>{pg.hidden ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}</Button>
                      </span>
                    )}
                  </div>
                </li>
              )
            })}
          </ol>
        </section>
      </div>
    </main>
  )
}
