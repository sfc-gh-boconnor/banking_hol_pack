"use client"

import { useEffect, useMemo, useState } from "react"
import Link from "next/link"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { AlertTriangle, ArrowDown, ArrowUp, CheckCircle2, Coffee, Eye, FlaskConical, GripVertical, Mic, Plus, Sparkles, Trash2, Undo2, Utensils } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { postJson } from "@/components/lab/use-lab-mode"
import {
  blockTitle, generateDays, newKey, timeline, toMinutes, warnings as warn, type Block, type BlockKind, type ModuleInfo,
  type QuizSpec, type SnowdaySpec, type Warning,
} from "@/lib/snowday"
import { cn } from "@/lib/utils"

type Summary = { id: string; version: number; status: string; title: string; days: number; createdAt: string }
type Data = {
  snowdays: Summary[]; modules: ModuleInfo[]; needs: Record<string, string[]>
  pathways: Record<string, { blurb: string; modules: string[] }>; useCases: { id: string; title: string; modules: string[] }[]
  snowday?: { id: string; version: number; status: string; spec: SnowdaySpec }
  history?: { version: number; status: string; note: string | null; createdBy: string | null; createdAt: string }[]
  tests?: { blockKey: string; user: string; result: "OK" | "ISSUE"; note: string | null }[]
  quizzes?: Record<string, { approved: boolean; title: string; questions: number }>
}

const field = "h-9 rounded-md border bg-background px-2 text-sm"
const ZONES = ["Europe/London", "Europe/Dublin", "Europe/Paris", "Europe/Berlin", "America/New_York", "America/Chicago", "America/Los_Angeles", "Asia/Singapore", "Asia/Tokyo", "Australia/Sydney", "UTC"]
const ICON: Record<BlockKind, typeof Coffee> = { module: FlaskConical, break: Coffee, lunch: Utensils, quiz: Sparkles, talk: Mic }
const isoDay = (d = new Date()) => d.toISOString().slice(0, 10)
const addDays = (date: string, n: number) => isoDay(new Date(Date.parse(`${date}T12:00:00Z`) + n * 86400_000))

function useSnowday(id: string | null) {
  return useQuery<Data>({
    queryKey: ["snowday", id],
    queryFn: async () => {
      const r = await fetch(`/api/snowday${id ? `?id=${id}` : ""}`, { cache: "no-store" })
      if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error ?? "Failed")
      return r.json()
    },
  })
}

/** Facilitator > Plan your Snowday: build, test and publish the agenda for one or more lab days. */
export function SnowdayBuilder() {
  const [id, setId] = useState<string | null>(null)
  const q = useSnowday(id)
  if (q.error) return <p className="text-sm text-destructive">{(q.error as Error).message}</p>
  if (!q.data) return <p className="text-sm text-muted-foreground">Loading...</p>
  if (!id || !q.data.snowday) return <StartScreen data={q.data} onOpen={setId} />
  return <Editor key={`${id}-${q.data.snowday.version}`} data={q.data} onClose={() => setId(null)} reload={() => q.refetch()} />
}

/** 1-3: pick an existing Snowday, or start one from a pathway, a use case or blank, with its days and labs. */
function StartScreen({ data, onOpen }: { data: Data; onOpen: (id: string) => void }) {
  const [from, setFrom] = useState<string>(Object.keys(data.pathways)[0] ? `p:${Object.keys(data.pathways)[0]}` : "blank")
  const [title, setTitle] = useState("Banking Snowday")
  const [tz, setTz] = useState(Intl.DateTimeFormat().resolvedOptions().timeZone || "Europe/London")
  const [days, setDays] = useState([{ date: addDays(isoDay(), 7), start: "09:30", end: "16:30", lunchAt: "12:30" }])
  const [picked, setPicked] = useState<string[]>([])
  const [quizEvery, setQuizEvery] = useState(2)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const byCode = useMemo(() => new Map(data.modules.map((m) => [m.code, m])), [data.modules])

  useEffect(() => {
    if (from.startsWith("p:")) setPicked(data.pathways[from.slice(2)]?.modules ?? [])
    else if (from.startsWith("u:")) setPicked(data.useCases.find((u) => u.id === from.slice(2))?.modules ?? [])
    else setPicked([])
  }, [from, data])

  const minutes = picked.reduce((n, c) => n + (byCode.get(c)?.minutes ?? 45), 0)
  const available = days.reduce((n, d) => n + toMinutes(d.end) - toMinutes(d.start) - 60, 0)

  async function create() {
    setBusy(true); setError(null)
    try {
      const { days: built, leftOver } = generateDays({ modules: picked.map((c) => byCode.get(c)!).filter(Boolean), days, quizEvery })
      const spec: SnowdaySpec = { title, timezone: tz, days: built }
      const r = await postJson<{ id: string }>("/api/snowday", { action: "SAVE", spec, note: leftOver.length ? `Generated; ${leftOver.join(", ")} didn't fit` : "Generated" })
      onOpen(r.id)
    } catch (e) { setError(e instanceof Error ? e.message : String(e)) } finally { setBusy(false) }
  }

  return (
    <div className="space-y-6">
      {data.snowdays.length > 0 && (
        <Card>
          <CardHeader><CardTitle>Your Snowdays</CardTitle></CardHeader>
          <CardContent className="divide-y text-sm">
            {data.snowdays.map((s) => (
              <div key={s.id} className="flex flex-wrap items-center gap-3 py-2">
                <span className="flex-1 font-medium">{s.title}</span>
                <span className="text-muted-foreground">{s.days} day{s.days === 1 ? "" : "s"}</span>
                <StatusBadge status={s.status} />
                <Button size="sm" variant="outline" onClick={() => onOpen(s.id)}>Open</Button>
              </div>
            ))}
          </CardContent>
        </Card>
      )}
      <Card>
        <CardHeader>
          <CardTitle>Plan a new Snowday</CardTitle>
          <CardDescription>Choose the labs, set the days and select Generate timings. Breaks, lunch and short quizzes are added for you, and you can change everything afterwards.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-5 text-sm">
          <div className="grid gap-3 sm:grid-cols-3">
            <label className="space-y-1 sm:col-span-2"><span className="text-xs text-muted-foreground">Title</span><input className={cn(field, "w-full")} value={title} maxLength={80} onChange={(e) => setTitle(e.target.value)} /></label>
            <label className="space-y-1"><span className="text-xs text-muted-foreground">Time zone</span>
              <select className={cn(field, "w-full")} value={tz} onChange={(e) => setTz(e.target.value)}>{[...new Set([tz, ...ZONES])].map((z) => <option key={z}>{z}</option>)}</select>
            </label>
          </div>
          <div className="space-y-2">
            <p className="font-medium">Days</p>
            {days.map((d, i) => (
              <div key={i} className="flex flex-wrap items-end gap-2">
                <span className="w-14 pb-2 text-muted-foreground">Day {i + 1}</span>
                <label className="space-y-1"><span className="text-xs text-muted-foreground">Date</span><input type="date" className={field} value={d.date} onChange={(e) => setDays(days.map((x, j) => (j === i ? { ...x, date: e.target.value } : x)))} /></label>
                <label className="space-y-1"><span className="text-xs text-muted-foreground">Start</span><input type="time" className={field} value={d.start} onChange={(e) => setDays(days.map((x, j) => (j === i ? { ...x, start: e.target.value } : x)))} /></label>
                <label className="space-y-1"><span className="text-xs text-muted-foreground">Finish</span><input type="time" className={field} value={d.end} onChange={(e) => setDays(days.map((x, j) => (j === i ? { ...x, end: e.target.value } : x)))} /></label>
                <label className="space-y-1"><span className="text-xs text-muted-foreground">Lunch at</span><input type="time" className={field} value={d.lunchAt} onChange={(e) => setDays(days.map((x, j) => (j === i ? { ...x, lunchAt: e.target.value } : x)))} /></label>
                {days.length > 1 && <Button size="sm" variant="ghost" aria-label={`Remove day ${i + 1}`} onClick={() => setDays(days.filter((_, j) => j !== i))}><Trash2 className="h-4 w-4" /></Button>}
              </div>
            ))}
            {days.length < 8 && <Button size="sm" variant="outline" onClick={() => setDays([...days, { ...days[days.length - 1], date: addDays(days[days.length - 1].date, 1) }])}><Plus className="h-4 w-4" />Add day</Button>}
          </div>
          <div className="space-y-2">
            <p className="font-medium">Start from</p>
            <select className={cn(field, "w-full max-w-md")} value={from} onChange={(e) => setFrom(e.target.value)}>
              <optgroup label="Pathways">{Object.keys(data.pathways).map((p) => <option key={p} value={`p:${p}`}>{p}</option>)}</optgroup>
              <optgroup label="Use cases">{data.useCases.map((u) => <option key={u.id} value={`u:${u.id}`}>{u.title}</option>)}</optgroup>
              <option value="blank">Blank: choose labs yourself</option>
            </select>
          </div>
          <div className="space-y-2">
            <p className="font-medium">Labs <span className="font-normal text-muted-foreground">({picked.length} chosen, about {Math.round(minutes / 60 * 10) / 10} hours of {Math.round(available / 60 * 10) / 10} available)</span></p>
            <div className="grid max-h-72 gap-1 overflow-y-auto rounded-md border p-2 sm:grid-cols-2">
              {data.modules.map((m) => (
                <label key={m.code} className="flex items-center gap-2 rounded px-1 py-0.5 hover:bg-accent">
                  <input type="checkbox" checked={picked.includes(m.code)} onChange={(e) => setPicked(e.target.checked ? [...picked, m.code] : picked.filter((c) => c !== m.code))} />
                  <span className="font-mono text-xs">{m.code}</span>
                  <span className="flex-1 truncate">{m.title}</span>
                  <span className="text-xs text-muted-foreground">{m.minutes ? `${m.minutes} min` : "no estimate"}</span>
                  {m.fastForward && <Badge variant="outline" className="text-[10px]">Fast-forward</Badge>}
                </label>
              ))}
            </div>
            <p className="text-xs text-muted-foreground">Labs run in the order of the pathway, then the order you tick them.</p>
          </div>
          <label className="flex items-center gap-2"><span>A quiz after every</span>
            <select className={field} value={quizEvery} onChange={(e) => setQuizEvery(Number(e.target.value))}>{[0, 2, 3, 4].map((n) => <option key={n} value={n}>{n ? `${n} labs` : "never"}</option>)}</select>
          </label>
          {error && <p role="alert" className="text-destructive">{error}</p>}
          <Button disabled={busy || !title.trim()} onClick={create}>{busy ? "Generating..." : "Generate timings"}</Button>
        </CardContent>
      </Card>
    </div>
  )
}

function StatusBadge({ status }: { status: string }) {
  const label = { DRAFT: "Draft", TESTING: "Testing", PUBLISHED: "Published", RETIRED: "Retired" }[status] ?? status
  return <Badge variant={status === "PUBLISHED" ? "success" : status === "TESTING" ? "default" : "secondary"}>{label}</Badge>
}

/** 4-7: arrange the days, write quizzes, send for testing, publish. */
function Editor({ data, onClose, reload }: { data: Data; onClose: () => void; reload: () => void }) {
  const qc = useQueryClient()
  const s = data.snowday!
  const [spec, setSpec] = useState<SnowdaySpec>(s.spec)
  const [dirty, setDirty] = useState(false)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const [quiz, setQuiz] = useState<{ day: number; key: string } | null>(null)
  const [publishing, setPublishing] = useState(false)
  const byCode = useMemo(() => new Map(data.modules.map((m) => [m.code, m])), [data.modules])
  const needs = useMemo(() => new Map(Object.entries(data.needs)), [data.needs])
  const w = useMemo(() => warn(spec, byCode, needs), [spec, byCode, needs])
  const issues = (data.tests ?? []).filter((t) => t.result === "ISSUE")

  const update = (fn: (x: SnowdaySpec) => void) => { const c = structuredClone(spec); fn(c); setSpec(c); setDirty(true) }
  // drag and drop: a block moves to the slot it's dropped on, in its own day or another
  const [drag, setDrag] = useState<{ day: number; i: number } | null>(null)
  const [over, setOver] = useState<{ day: number; i: number } | null>(null)
  const drop = (day: number, i: number) => {
    if (drag) update((x) => {
      const [blk] = x.days[drag.day].blocks.splice(drag.i, 1)
      // dropping further down the same day: the slot moved up by one when the block left it
      const at = drag.day === day && drag.i < i ? i - 1 : i
      x.days[day].blocks.splice(Math.min(at, x.days[day].blocks.length), 0, blk)
    })
    setDrag(null); setOver(null)
  }
  const dnd = { drag, over, setDrag, setOver, drop }
  const act = async (body: Record<string, unknown>, done: string) => {
    setBusy(true); setMsg(null)
    try {
      const r = await postJson<any>("/api/snowday", { id: s.id, ...body })
      setMsg({ ok: true, text: r?.unpublished ? `${done}. Attendees see the normal home until you publish again.` : done })
      setDirty(false)
      qc.invalidateQueries({ queryKey: ["onboarding"] })
      reload()
    } catch (e) { setMsg({ ok: false, text: e instanceof Error ? e.message : String(e) }) } finally { setBusy(false) }
  }
  const save = () => act({ action: "SAVE", spec, note: "Edited" }, "Saved")
  const add = (day: number, kind: BlockKind, at: number) => update((x) => {
    const blk: Block = { key: newKey(kind), kind, minutes: kind === "lunch" ? 45 : kind === "quiz" ? 10 : 15, ...(kind === "break" ? { title: "Break" } : kind === "talk" ? { title: "Talk" } : {}) }
    if (kind === "quiz") blk.covers = x.days[day].blocks.slice(0, at).filter((b) => b.kind === "module").slice(-2).map((b) => b.code!)
    x.days[day].blocks.splice(at, 0, blk)
  })

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="ghost" size="sm" onClick={onClose}>All Snowdays</Button>
        <input className={cn(field, "min-w-64 flex-1 font-semibold")} value={spec.title} maxLength={80} onChange={(e) => update((x) => { x.title = e.target.value })} aria-label="Title" />
        <StatusBadge status={s.status} />
        <Button size="sm" variant="outline" disabled={busy} onClick={() => act({ action: "UNDO" }, "Went back one version")}><Undo2 className="h-4 w-4" />Undo</Button>
        <Button size="sm" disabled={busy || !dirty} onClick={save}>{dirty ? "Save" : "Saved"}</Button>
      </div>
      {msg && <p role={msg.ok ? undefined : "alert"} className={cn("rounded-md p-2 text-sm", msg.ok ? "bg-success/10" : "bg-destructive/10 text-destructive")}>{msg.text}</p>}

      {spec.days.map((day, di) => (
        <DayCard key={day.date + di} di={di} spec={spec} byCode={byCode} warnings={w.filter((x) => x.day === di)} tests={data.tests ?? []} quizzes={data.quizzes ?? {}}
          update={update} add={add} onQuiz={(key) => setQuiz({ day: di, key })} dnd={dnd} />
      ))}
      {spec.days.length < 8 && (
        <Button size="sm" variant="outline" onClick={() => update((x) => { const last = x.days[x.days.length - 1]; x.days.push({ date: addDays(last.date, 1), start: last.start, end: last.end, blocks: [] }) })}><Plus className="h-4 w-4" />Add day</Button>
      )}

      <Card>
        <CardHeader><CardTitle>Test and publish</CardTitle></CardHeader>
        <CardContent className="space-y-3 text-sm">
          <ol className="list-decimal space-y-1 pl-5">
            <li><b>Ready for testing</b> lets helpers walk every block from the Helper console and mark it <b>Works</b> or <b>Problem</b>. Ask them to follow the labs in a private window signed in as an attendee.</li>
            <li><b>Preview as attendees see it</b> opens the home page with this agenda.</li>
            <li><b>Publish</b> adds an <b>Agenda</b> tab for attendees, and can update the slides, compute times and send the agenda.</li>
          </ol>
          {(data.tests?.length ?? 0) > 0 && <p>{data.tests!.filter((t) => t.result === "OK").length} blocks marked working, <span className={issues.length ? "font-semibold text-destructive" : ""}>{issues.length} with a problem</span>.</p>}
          {issues.map((t, i) => <p key={i} className="text-destructive">{t.user}: {t.note || "Problem"} ({blockTitle(spec.days.flatMap((d) => d.blocks).find((b) => b.key === t.blockKey) ?? { key: "", kind: "talk", minutes: 0 }, byCode)})</p>)}
          <div className="flex flex-wrap gap-2">
            {s.status !== "TESTING" && s.status !== "PUBLISHED" && <Button variant="outline" disabled={busy || dirty} onClick={() => act({ action: "SET_STATUS", status: "TESTING" }, "Helpers can test it now from the Helper console")}>Ready for testing</Button>}
            {s.status === "TESTING" && <Button variant="outline" disabled={busy || dirty} onClick={() => act({ action: "SET_STATUS", status: "DRAFT" }, "Back to draft")}>Stop testing</Button>}
            <Button asChild variant="outline"><Link href={`/agenda?snowday=${s.id}`} target="_blank"><Eye className="h-4 w-4" />Preview as attendees see it</Link></Button>
            {s.status === "PUBLISHED"
              ? <Button variant="outline" disabled={busy} onClick={() => act({ action: "UNPUBLISH" }, "Unpublished: attendees see the normal home. Slides and compute times are unchanged")}>Unpublish</Button>
              : <Button disabled={busy || dirty} onClick={() => setPublishing(true)}>Publish</Button>}
          </div>
          {dirty && <p className="text-xs text-muted-foreground">Save your changes before testing or publishing.</p>}
        </CardContent>
      </Card>

      {quiz && <QuizEditor spec={spec} at={quiz} byCode={byCode} onClose={() => setQuiz(null)} onSaved={(quizId) => { update((x) => { const b = x.days[quiz.day].blocks.find((y) => y.key === quiz.key)!; b.quizId = quizId }); }} />}
      <PublishDialog open={publishing} issues={issues.length} days={spec.days.length} onClose={() => setPublishing(false)}
        onPublish={(apply) => { setPublishing(false); act({ action: "PUBLISH", apply }, `Published${[apply.slides && "agenda slides updated", apply.sessions && "compute times set", apply.broadcast && "agenda sent to attendees"].filter(Boolean).map((x) => `, ${x}`).join("")}`) }} />
    </div>
  )
}

type Dnd = { drag: { day: number; i: number } | null; over: { day: number; i: number } | null; setDrag: (d: { day: number; i: number } | null) => void; setOver: (d: { day: number; i: number } | null) => void; drop: (day: number, i: number) => void }

function DayCard({ di, spec, byCode, warnings, tests, quizzes, update, add, onQuiz, dnd }: {
  di: number; spec: SnowdaySpec; byCode: Map<string, ModuleInfo>; warnings: Warning[]; tests: NonNullable<Data["tests"]>
  quizzes: NonNullable<Data["quizzes"]>; update: (fn: (x: SnowdaySpec) => void) => void; add: (day: number, kind: BlockKind, at: number) => void; onQuiz: (key: string) => void
  dnd: Dnd
}) {
  const day = spec.days[di]
  const timed = timeline(day)
  const over = timed.length > 0 && timed[timed.length - 1].endMin > toMinutes(day.end)
  const [labCode, setLabCode] = useState("")
  const move = (i: number, d: number) => update((x) => { const b = x.days[di].blocks; const j = i + d; if (j < 0 || j >= b.length) return; [b[i], b[j]] = [b[j], b[i]] })
  return (
    <Card>
      <CardHeader className="pb-2">
        <div className="flex flex-wrap items-end gap-2 text-sm">
          <CardTitle className="mr-2 text-base">Day {di + 1}</CardTitle>
          <input type="date" className={field} value={day.date} onChange={(e) => update((x) => { x.days[di].date = e.target.value })} aria-label={`Day ${di + 1} date`} />
          <input type="time" className={field} value={day.start} onChange={(e) => update((x) => { x.days[di].start = e.target.value })} aria-label="Start" />
          <span className="pb-2">to</span>
          <input type="time" className={field} value={day.end} onChange={(e) => update((x) => { x.days[di].end = e.target.value })} aria-label="Finish" />
          <span className={cn("pb-2", over ? "font-semibold text-destructive" : "text-muted-foreground")}>{timed.length ? `ends ${timed[timed.length - 1].end}` : "empty"}</span>
          {spec.days.length > 1 && <Button size="sm" variant="ghost" className="ml-auto" onClick={() => update((x) => { x.days.splice(di, 1) })}><Trash2 className="h-4 w-4" />Remove day</Button>}
        </div>
      </CardHeader>
      <CardContent className="space-y-1 text-sm">
        {warnings.filter((x) => !x.key).map((x, i) => <p key={i} className="flex items-center gap-1 text-amber-700"><AlertTriangle className="h-4 w-4" />{x.text}</p>)}
        <ol className="divide-y rounded-md border">
          {timed.map((b, i) => {
            const Icon = ICON[b.kind]
            const ws = warnings.filter((x) => x.key === b.key)
            const t = tests.filter((x) => x.blockKey === b.key)
            const qz = b.quizId ? quizzes[b.quizId] : undefined
            return (
              <li key={b.key}
                draggable
                onDragStart={(e) => { e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", b.key); dnd.setDrag({ day: di, i }) }}
                onDragEnd={() => { dnd.setDrag(null); dnd.setOver(null) }}
                onDragOver={(e) => { if (!dnd.drag) return; e.preventDefault(); const r = e.currentTarget.getBoundingClientRect(); const at = e.clientY > r.top + r.height / 2 ? i + 1 : i; if (dnd.over?.day !== di || dnd.over?.i !== at) dnd.setOver({ day: di, i: at }) }}
                onDrop={(e) => { e.preventDefault(); if (dnd.over) dnd.drop(dnd.over.day, dnd.over.i) }}
                className={cn("flex flex-wrap items-center gap-2 px-3 py-2", b.kind !== "module" && "bg-muted/40",
                  dnd.drag?.day === di && dnd.drag.i === i && "opacity-40",
                  dnd.over?.day === di && dnd.over.i === i && "border-t-2 border-t-primary",
                  dnd.over?.day === di && dnd.over.i === i + 1 && i === timed.length - 1 && "border-b-2 border-b-primary")}>
                <GripVertical className="h-4 w-4 shrink-0 cursor-grab text-muted-foreground active:cursor-grabbing" aria-hidden />
                <span className="w-24 font-mono text-xs">{b.start}-{b.end}</span>
                <Icon className="h-4 w-4 shrink-0 text-primary" />
                {b.kind === "module" ? <span className="min-w-48 flex-1">{blockTitle(b, byCode)}</span>
                  : <input className={cn(field, "h-8 min-w-48 flex-1")} value={b.title ?? ""} placeholder={blockTitle(b, byCode)} maxLength={60}
                      onChange={(e) => update((x) => { x.days[di].blocks[i].title = e.target.value })} aria-label="Block title" />}
                <input type="number" min={5} max={240} step={5} className={cn(field, "h-8 w-20")} value={b.minutes} aria-label="Minutes"
                  onChange={(e) => update((x) => { x.days[di].blocks[i].minutes = Math.max(5, Math.min(240, Number(e.target.value) || 5)) })} />
                <span className="text-xs text-muted-foreground">min</span>
                {b.kind === "quiz" && (
                  <Button size="sm" variant={qz?.approved ? "outline" : "default"} onClick={() => onQuiz(b.key)}>
                    {qz ? (qz.approved ? <><CheckCircle2 className="h-4 w-4" />{qz.questions} questions approved</> : "Review and approve") : "Write questions"}
                  </Button>
                )}
                {t.length > 0 && <Badge variant={t.some((x) => x.result === "ISSUE") ? "destructive" : "success"}>{t.some((x) => x.result === "ISSUE") ? "Problem reported" : "Tested"}</Badge>}
                <span className="ml-auto flex gap-1">
                  <Button size="sm" variant="ghost" aria-label="Move up" disabled={i === 0} onClick={() => move(i, -1)}><ArrowUp className="h-4 w-4" /></Button>
                  <Button size="sm" variant="ghost" aria-label="Move down" disabled={i === timed.length - 1} onClick={() => move(i, 1)}><ArrowDown className="h-4 w-4" /></Button>
                  {di + 1 < spec.days.length && <Button size="sm" variant="ghost" onClick={() => update((x) => { const [blk] = x.days[di].blocks.splice(i, 1); x.days[di + 1].blocks.unshift(blk) })}>To day {di + 2}</Button>}
                  <Button size="sm" variant="ghost" aria-label="Remove" onClick={() => update((x) => { x.days[di].blocks.splice(i, 1) })}><Trash2 className="h-4 w-4" /></Button>
                </span>
                {ws.map((x, k) => <p key={k} className="flex w-full items-center gap-1 pl-24 text-xs text-amber-700"><AlertTriangle className="h-3 w-3" />{x.text}</p>)}
              </li>
            )
          })}
          {timed.length === 0 && (
            <li className={cn("px-3 py-4 text-muted-foreground", dnd.over?.day === di && "bg-primary/10")}
              onDragOver={(e) => { if (!dnd.drag) return; e.preventDefault(); dnd.setOver({ day: di, i: 0 }) }}
              onDrop={(e) => { e.preventDefault(); dnd.drop(di, 0) }}>
              No blocks yet: drag one here, or add a lab, a break or a talk below.
            </li>
          )}
        </ol>
        <div className="flex flex-wrap items-center gap-2 pt-2">
          <select className={field} value={labCode} onChange={(e) => setLabCode(e.target.value)} aria-label="Lab to add">
            <option value="">Add a lab...</option>
            {[...byCode.values()].map((m) => <option key={m.code} value={m.code}>{m.code}: {m.title}</option>)}
          </select>
          <Button size="sm" variant="outline" disabled={!labCode} onClick={() => { update((x) => { x.days[di].blocks.push({ key: newKey("module"), kind: "module", code: labCode, minutes: byCode.get(labCode)?.minutes ?? 45 }) }); setLabCode("") }}><Plus className="h-4 w-4" />Add lab</Button>
          <Button size="sm" variant="outline" onClick={() => add(di, "break", day.blocks.length)}><Coffee className="h-4 w-4" />Add break</Button>
          {!day.blocks.some((b) => b.kind === "lunch") && <Button size="sm" variant="outline" onClick={() => add(di, "lunch", day.blocks.length)}><Utensils className="h-4 w-4" />Add lunch</Button>}
          <Button size="sm" variant="outline" onClick={() => add(di, "quiz", day.blocks.length)}><Sparkles className="h-4 w-4" />Add quiz</Button>
          <Button size="sm" variant="outline" onClick={() => add(di, "talk", day.blocks.length)}><Mic className="h-4 w-4" />Add talk</Button>
        </div>
      </CardContent>
    </Card>
  )
}

/** Write the questions with AI from the labs the quiz covers, edit them, approve. */
function QuizEditor({ spec, at, byCode, onClose, onSaved }: { spec: SnowdaySpec; at: { day: number; key: string }; byCode: Map<string, ModuleInfo>; onClose: () => void; onSaved: (quizId: string) => void }) {
  const block = spec.days[at.day].blocks.find((b) => b.key === at.key)!
  const before = spec.days.slice(0, at.day + 1).flatMap((d, i) => (i < at.day ? d.blocks : d.blocks.slice(0, d.blocks.findIndex((b) => b.key === at.key)))).filter((b) => b.kind === "module").map((b) => b.code!)
  const [covers, setCovers] = useState<string[]>(block.covers?.length ? block.covers : before.slice(-2))
  const [id, setId] = useState<string | null>(block.quizId ?? null)
  const [quiz, setQuiz] = useState<QuizSpec | null>(null)
  const [approved, setApproved] = useState(false)
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!block.quizId) return
    fetch(`/api/quiz?id=${block.quizId}`, { cache: "no-store" }).then((r) => r.json()).then((r) => { if (r?.quiz) { setQuiz(r.quiz); setApproved(!!r.approved) } })
  }, [block.quizId])

  async function call(action: string, body: Record<string, unknown>, label: string) {
    setBusy(label); setError(null)
    try {
      const r = await postJson<any>("/api/quiz", { action, id, ...body })
      if (r.id) { setId(r.id); onSaved(r.id) }
      if (r.quiz) setQuiz(r.quiz)
      setApproved(!!r.approved)
    } catch (e) { setError(e instanceof Error ? e.message : String(e)) } finally { setBusy(null) }
  }
  const edit = (fn: (q: QuizSpec) => void) => { const c = structuredClone(quiz!); fn(c); setQuiz(c); setApproved(false) }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] max-w-3xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Quiz questions</DialogTitle>
          <DialogDescription>Written with AI from the steps of the labs below: only the lab text is used, never attendee data. Check every question and its right answer, then select Approve quiz. Attendees only ever see approved quizzes.</DialogDescription>
        </DialogHeader>
        <div className="space-y-3 text-sm">
          <div className="flex flex-wrap gap-2">
            <span className="text-muted-foreground">Covers:</span>
            {[...new Set([...before, ...covers])].map((c) => (
              <label key={c} className="flex items-center gap-1"><input type="checkbox" checked={covers.includes(c)} onChange={(e) => setCovers(e.target.checked ? [...covers, c] : covers.filter((x) => x !== c))} /><span title={byCode.get(c)?.title}>{c}</span></label>
            ))}
          </div>
          <Button disabled={!!busy || !covers.length} onClick={() => call("GENERATE", { covers }, "Writing questions (about 20 seconds)...")}><Sparkles className="h-4 w-4" />{quiz ? "Write new questions" : "Write questions with AI"}</Button>
          {busy && <p className="text-muted-foreground">{busy}</p>}
          {error && <p role="alert" className="text-destructive">{error}</p>}
          {quiz && (
            <>
              <input className={cn(field, "w-full font-semibold")} value={quiz.title} maxLength={60} onChange={(e) => edit((q) => { q.title = e.target.value })} aria-label="Quiz title" />
              {quiz.questions.map((x, i) => (
                <div key={i} className="space-y-2 rounded-md border p-3">
                  <div className="flex gap-2">
                    <span className="pt-2 font-semibold">{i + 1}.</span>
                    <textarea className="min-h-12 flex-1 rounded-md border bg-background p-2" value={x.q} maxLength={200} onChange={(e) => edit((q) => { q.questions[i].q = e.target.value })} aria-label={`Question ${i + 1}`} />
                    <Button size="sm" variant="ghost" aria-label={`Delete question ${i + 1}`} disabled={quiz.questions.length < 2} onClick={() => edit((q) => { q.questions.splice(i, 1) })}><Trash2 className="h-4 w-4" /></Button>
                  </div>
                  {x.options.map((o, j) => (
                    <label key={j} className="flex items-center gap-2 pl-6">
                      <input type="radio" name={`q${i}`} checked={x.answer === j} onChange={() => edit((q) => { q.questions[i].answer = j })} aria-label={`Right answer ${j + 1}`} />
                      <input className={cn(field, "h-8 flex-1", x.answer === j && "border-success")} value={o} maxLength={100} onChange={(e) => edit((q) => { q.questions[i].options[j] = e.target.value })} />
                    </label>
                  ))}
                  <input className={cn(field, "ml-6 h-8 w-[calc(100%-1.5rem)] text-xs")} value={x.explain} maxLength={300} placeholder="Why that answer is right" onChange={(e) => edit((q) => { q.questions[i].explain = e.target.value })} />
                </div>
              ))}
            </>
          )}
        </div>
        <DialogFooter>
          {quiz && <span className="mr-auto self-center text-sm">{approved ? <span className="text-success">Approved</span> : "Not approved yet"}</span>}
          <Button variant="ghost" onClick={onClose}>Close</Button>
          {quiz && !approved && <Button variant="outline" disabled={!!busy} onClick={() => call("SAVE", { quiz }, "Saving...")}>Save edits</Button>}
          {quiz && !approved && <Button disabled={!!busy || !id} onClick={async () => { await call("SAVE", { quiz }, "Saving..."); await call("APPROVE", {}, "Approving...") }}>Approve quiz</Button>}
        </DialogFooter>
        <p className="text-xs text-muted-foreground">After closing, select Save on the Snowday so the quiz stays attached to this block.</p>
      </DialogContent>
    </Dialog>
  )
}

function PublishDialog({ open, issues, days, onClose, onPublish }: { open: boolean; issues: number; days: number; onClose: () => void; onPublish: (apply: { slides: boolean; sessions: boolean; broadcast: boolean }) => void }) {
  const [apply, setApply] = useState({ slides: true, sessions: true, broadcast: true })
  const [ack, setAck] = useState(false)
  const tick = (k: keyof typeof apply) => (e: React.ChangeEvent<HTMLInputElement>) => setApply({ ...apply, [k]: e.target.checked })
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Publish this Snowday?</DialogTitle>
          <DialogDescription>Attendees get an Agenda tab with this agenda. Choose what else to update:</DialogDescription>
        </DialogHeader>
        <div className="space-y-3 text-sm">
          <label className="flex gap-2"><input type="checkbox" checked={apply.slides} onChange={tick("slides")} /><span><b>Opening slides agenda</b>: replaces earlier Snowday agenda slides, before the sign-in slide. Undo in the slide editor reverts it.</span></label>
          <label className="flex gap-2"><input type="checkbox" checked={apply.sessions} onChange={tick("sessions")} /><span><b>Compute wake and sleep</b>: replaces the sessions in Admin with {days} session{days === 1 ? "" : "s"}, one per day, so compute wakes 20 minutes before the first block and sleeps after the last.</span></label>
          <label className="flex gap-2"><input type="checkbox" checked={apply.broadcast} onChange={tick("broadcast")} /><span><b>Send the agenda</b>: one message to every attendee with the times and the lab link.</span></label>
          {issues > 0 && <label className="flex gap-2 rounded-md bg-destructive/10 p-2 text-destructive"><input type="checkbox" checked={ack} onChange={(e) => setAck(e.target.checked)} /><span>Helpers reported {issues} problem{issues === 1 ? "" : "s"}. Publish anyway.</span></label>}
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button disabled={issues > 0 && !ack} onClick={() => onPublish(apply)}>Publish</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
