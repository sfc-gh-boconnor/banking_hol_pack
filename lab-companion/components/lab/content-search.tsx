"use client"

// Search the lab: steps, module overviews and clips (what each clip shows, written by AI from the
// video), plus answer keys and catch-up scripts for facilitators. Press "/" or Cmd/Ctrl+K anywhere to open it.
import { useEffect, useState } from "react"
import Link from "next/link"
import { useQuery } from "@tanstack/react-query"
import { BookOpen, Briefcase, Code2, Film, Image as ImageIcon, ListChecks, Loader2, Search, FastForward, Sparkles, X } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { mediaUrl, isClip } from "@/components/lab/step-media"
import { StepBody } from "@/components/lab/step-body"
import type { SearchFacets, SearchHit, SourceType } from "@/lib/content-search"
import { cn } from "@/lib/utils"

type Result = { hits: SearchHit[]; mode: "cortex" | "keyword" | null; facilitator: boolean }
type AnswerResult = { answer: string; sources: SearchHit[]; model: string; mode: "cortex" | "keyword"; facilitator: boolean }

const TYPES: Record<SourceType, { label: string; icon: typeof Search }> = {
  step: { label: "Step", icon: ListChecks },
  module: { label: "Module", icon: BookOpen },
  use_case: { label: "Use case", icon: Briefcase },
  clip: { label: "Clip", icon: Film },
  image: { label: "Diagram", icon: ImageIcon },
  answer_key: { label: "Answer key", icon: Code2 },
  catchup: { label: "Fast-forward", icon: FastForward },
}
const FILTERS = { all: "Everything", step: "Steps", clip: "Clips", module: "Modules", use_case: "Use cases", answer_key: "Answer keys", catchup: "Fast-forwards" } as const
const FACILITATOR_ONLY = new Set(["answer_key", "catchup"])
const SELECT = "h-8 max-w-[14rem] rounded-md border bg-background px-2 text-xs outline-none focus-visible:ring-2 focus-visible:ring-ring"

const EXAMPLES = ["Where do I switch a map to H3 hexagons?", "Build an agent with a search tool", "Who left the bank and why"]
const QUESTIONS = ["How many modules are there?", "Which modules should a Data Scientist do, and how long do they take?", "Which modules use Cortex Search?"]

function useDebounced<T>(value: T, ms: number) {
  const [v, setV] = useState(value)
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms)
    return () => clearTimeout(t)
  }, [value, ms])
  return v
}

export function ContentSearch() {
  const [open, setOpen] = useState(false)
  const [text, setText] = useState("")
  const [type, setType] = useState<SourceType | "all">("all")
  const [module, setModule] = useState("")
  const [pathway, setPathway] = useState("")
  const [useCase, setUseCase] = useState("")
  // the question sent to Ask (an AI answer from the lab content), separate from the live search text
  const [asked, setAsked] = useState("")
  const [shortcut, setShortcut] = useState("Ctrl K")
  const q = useDebounced(text.trim(), 350)

  useEffect(() => {
    if (/Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent)) setShortcut("⌘K")
  }, [])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement
      if (e.key.toLowerCase() === "k" && (e.metaKey || e.ctrlKey)) {
        e.preventDefault()
        setOpen((o) => !o)
      } else if (e.key === "/" && !open && !/INPUT|TEXTAREA/.test(el.tagName) && !el.isContentEditable) {
        e.preventDefault()
        setOpen(true)
      }
    }
    document.addEventListener("keydown", onKey)
    return () => document.removeEventListener("keydown", onKey)
  }, [open])

  const search = useQuery<Result>({
    queryKey: ["content-search", q, type, module, pathway, useCase],
    enabled: open && q.length >= 2,
    staleTime: 60_000,
    queryFn: async () => {
      const params = new URLSearchParams({ q })
      if (type !== "all") params.set("type", type)
      if (module) params.set("module", module)
      if (pathway) params.set("pathway", pathway)
      if (useCase) params.set("useCase", useCase)
      const r = await fetch(`/api/search?${params}`)
      if (!r.ok) throw new Error((await r.json()).error ?? "Search failed")
      return r.json()
    },
  })
  const facilitator = search.data?.facilitator ?? false
  const facets = useQuery<SearchFacets>({
    queryKey: ["search-facets"],
    enabled: open,
    staleTime: 10 * 60_000,
    queryFn: async () => (await fetch("/api/search?facets=1")).json(),
  })
  const f = facets.data
  const answer = useQuery<AnswerResult>({
    queryKey: ["content-answer", asked, type, module, pathway, useCase],
    enabled: open && asked.length >= 3,
    staleTime: 5 * 60_000,
    retry: false,
    queryFn: async () => {
      const r = await fetch("/api/search/answer", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ q: asked, type: type === "all" ? undefined : type, module, pathway, useCase }),
      })
      const ct = r.headers.get("content-type") ?? ""
      if (!ct.includes("application/json")) throw new Error("No answer: you may be signed out. Reload the page.")
      const body = await r.json()
      if (!r.ok) throw new Error(body.error ?? "Couldn't answer that")
      return body
    },
  })
  const ask = (question = text) => {
    const v = question.trim()
    if (v.length < 3) return
    setText(v)
    setAsked(v)
  }
  const narrowed = !!(module || pathway || useCase)
  const useCaseTitle = (id: string) => f?.useCases?.find((u) => u.id === id)?.title ?? id

  return (
    <>
      <Button
        variant="outline"
        onClick={() => setOpen(true)}
        className="h-9 gap-2 px-2.5 text-muted-foreground sm:w-56 sm:justify-start sm:px-3"
        aria-label="Search the lab"
      >
        <Search className="h-4 w-4" />
        <span className="hidden text-sm font-normal sm:inline">Search the lab</span>
        <kbd className="pointer-events-none ml-auto hidden rounded border bg-muted px-1.5 font-mono text-[10px] font-medium sm:inline">{shortcut}</kbd>
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-2xl gap-3 p-4 sm:p-5">
          <DialogHeader>
            <DialogTitle>Search the lab</DialogTitle>
            <DialogDescription>
              Every module, step, prompt, clip and use case, in plain English. Narrow it to a module, a persona or a use case, or press Ask for an answer written from the lab.
            </DialogDescription>
          </DialogHeader>
          <div className="flex gap-2">
            <input
              autoFocus
              value={text}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); ask() } }}
              placeholder="Search, or ask a question and press Enter"
              className="h-10 w-full rounded-md border bg-background px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
              aria-label="Search the lab"
            />
            <Button className="h-10 shrink-0 gap-1.5" disabled={text.trim().length < 3 || answer.isFetching} onClick={() => ask()} aria-label="Ask AI about the lab">
              {answer.isFetching ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4" />}Ask
            </Button>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {(Object.keys(FILTERS) as (keyof typeof FILTERS)[]).filter((f) => facilitator || !FACILITATOR_ONLY.has(f)).map((f) => (
              <button
                key={f}
                onClick={() => setType(f)}
                className={cn("rounded-full border px-2.5 py-0.5 text-xs", type === f ? "border-primary bg-primary text-primary-foreground" : "hover:bg-muted")}
              >
                {FILTERS[f]}
              </button>
            ))}
          </div>
          {f && (
            <div className="flex flex-wrap items-center gap-1.5">
              <select value={module} onChange={(e) => setModule(e.target.value)} aria-label="Filter by module" className={SELECT}>
                <option value="">Any module</option>
                {(f.modules ?? []).map((m) => <option key={m.code} value={m.code}>{m.code}: {m.title}</option>)}
              </select>
              <select value={pathway} onChange={(e) => setPathway(e.target.value)} aria-label="Filter by persona" className={SELECT}>
                <option value="">Any persona</option>
                {(f.pathways ?? []).map((p) => <option key={p} value={p}>{p}</option>)}
              </select>
              <select value={useCase} onChange={(e) => setUseCase(e.target.value)} aria-label="Filter by use case" className={SELECT}>
                <option value="">Any use case</option>
                {(f.useCases ?? []).map((u) => <option key={u.id} value={u.id}>{u.title}</option>)}
              </select>
              {narrowed && (
                <button onClick={() => { setModule(""); setPathway(""); setUseCase("") }} className="flex items-center gap-1 rounded-md px-1.5 py-1 text-xs text-muted-foreground hover:bg-muted">
                  <X className="size-3" />Clear
                </button>
              )}
            </div>
          )}

          <div className="max-h-[55vh] space-y-2 overflow-y-auto pr-1">
            {asked && (
              <section className="space-y-2 rounded-md border border-primary/30 bg-primary/5 p-3 text-sm" aria-live="polite" aria-label="AI answer">
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5 text-xs font-semibold text-primary"><Sparkles className="size-3.5" />Answer: {asked}</span>
                  <button onClick={() => setAsked("")} aria-label="Close the answer" className="rounded p-0.5 text-muted-foreground hover:bg-muted"><X className="size-3.5" /></button>
                </div>
                {answer.isFetching && <p className="flex items-center gap-2 text-muted-foreground"><Loader2 className="size-4 animate-spin" />Reading the lab</p>}
                {answer.isError && <p role="alert" className="text-destructive">{answer.error.message}</p>}
                {answer.data && !answer.isFetching && (
                  <>
                    <div className="text-sm"><StepBody text={answer.data.answer} /></div>
                    {answer.data.sources.length > 0 && (
                      <ol className="flex flex-wrap gap-1.5 text-[11px]">
                        {answer.data.sources.map((s, i) => (
                          <li key={s.id}>
                            <Link href={s.href} onClick={() => setOpen(false)} className="inline-flex rounded border bg-background px-1.5 py-0.5 hover:bg-muted">
                              [{i + 1}] {s.module ? `${s.module}${s.step ? ` · ${s.step}` : ""}: ` : ""}{s.title}
                            </Link>
                          </li>
                        ))}
                      </ol>
                    )}
                    <p className="text-[10px] text-muted-foreground">Written by AI ({answer.data.model}) from the lab&apos;s own content. Check the steps it cites.</p>
                  </>
                )}
              </section>
            )}
            {q.length < 2 && (
              <div className="space-y-2 py-2 text-sm text-muted-foreground">
                <p>Try:</p>
                <div className="flex flex-wrap gap-1.5">
                  {EXAMPLES.map((e) => (
                    <button key={e} onClick={() => setText(e)} className="rounded-md border px-2 py-1 text-xs hover:bg-muted">{e}</button>
                  ))}
                </div>
                <p>Or ask:</p>
                <div className="flex flex-wrap gap-1.5">
                  {QUESTIONS.map((e) => (
                    <button key={e} onClick={() => ask(e)} className="flex items-center gap-1 rounded-md border px-2 py-1 text-xs hover:bg-muted"><Sparkles className="size-3" />{e}</button>
                  ))}
                </div>
              </div>
            )}
            {search.isFetching && <p className="flex items-center gap-2 py-2 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" />Searching</p>}
            {search.isError && <p className="py-2 text-sm text-destructive">{search.error.message}</p>}
            {search.data && !search.isFetching && search.data.hits.length === 0 && q.length >= 2 && (
              <p className="py-2 text-sm text-muted-foreground">Nothing found. Try other words.</p>
            )}
            {search.data?.hits.map((h) => {
              const T = TYPES[h.type] ?? TYPES.step
              return (
                <Link
                  key={h.id}
                  href={h.href}
                  onClick={() => setOpen(false)}
                  className="flex gap-3 rounded-md border p-3 text-sm hover:bg-muted/60"
                >
                  {h.media && isClip(h.media) ? (
                    <video src={h.mediaSrc ?? mediaUrl(h.media)} muted preload="metadata" className="hidden h-16 w-28 shrink-0 rounded border bg-muted object-cover sm:block" />
                  ) : h.media ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={h.mediaSrc ?? mediaUrl(h.media)} alt="" className="hidden h-16 w-28 shrink-0 rounded border bg-muted object-cover sm:block" />
                  ) : null}
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge variant="outline" className="gap-1 text-[10px]"><T.icon className="size-3" />{T.label}</Badge>
                      {h.module && <span className="text-xs font-semibold text-muted-foreground">{h.module}{h.step ? ` · step ${h.step}` : ""}</span>}
                      {h.pathways.slice(0, 2).map((p) => <span key={p} className="rounded bg-muted px-1.5 text-[10px] text-muted-foreground">{p}</span>)}
                    </div>
                    <div className="font-medium">{h.title}</div>
                    {h.moduleDescription && h.type !== "use_case" && h.type !== "module" && (
                      <p className="line-clamp-1 text-[11px] italic text-muted-foreground">{h.moduleTitle}: {h.moduleDescription}</p>
                    )}
                    <p className="line-clamp-2 text-xs text-muted-foreground">{h.snippet}</p>
                    {h.useCases.length > 0 && h.type !== "use_case" && (
                      <p className="text-[10px] text-muted-foreground">Use case{h.useCases.length === 1 ? "" : "s"}: {h.useCases.slice(0, 3).map(useCaseTitle).join(" · ")}</p>
                    )}
                  </div>
                </Link>
              )
            })}
          </div>
          {search.data?.mode && (
            <p className="text-[11px] text-muted-foreground">
              {search.data.mode === "cortex" ? "Cortex Search over BANKING_HOL.CONTENT" : "Keyword search (Cortex Search isn't set up in this account)"}
              {facilitator ? ", including answer keys (facilitator view)" : ""}
            </p>
          )}
        </DialogContent>
      </Dialog>
    </>
  )
}
