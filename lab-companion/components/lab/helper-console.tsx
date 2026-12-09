"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { AlertTriangle, ExternalLink, Hand, Megaphone, Send, Users } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { StatCard } from "@/components/stat-card"
import { Skeleton } from "@/components/ui/skeleton"
import { EmptyState } from "@/components/empty-state"
import { postJson } from "@/components/lab/use-lab-mode"
import { Avatar } from "@/components/lab/avatar"
import { FirstRunProfilePrompt, MyProfileButton } from "@/components/lab/profile-form"
import { type LabMessage, useHelperInbox } from "@/components/lab/use-helper-inbox"
import { formatRelative } from "@/lib/format"
import { cn } from "@/lib/utils"
import type { RosterRow } from "@/lib/helpdesk"

/** Stuck: the same step for this long, still active, with a failing check or no progress. */
const STUCK_MINUTES = 12
const IDLE_MINUTES = 10

type HelpRow = { REQUEST_ID: string; USER_NAME: string; MODULE_CODE: string | null; STEP_INDEX: number | null; NOTE: string | null; STATUS: string; CLAIMED_BY: string | null; WAITING_MINUTES: number }

function flags(r: RosterRow) {
  const out: { label: string; tone: "warning" | "destructive" | "secondary" }[] = []
  if (r.OPEN_HELP > 0) out.push({ label: "Hand up", tone: "destructive" })
  if (r.IDLE_MINUTES != null && r.IDLE_MINUTES < IDLE_MINUTES && (r.STEP_MINUTES ?? 0) >= STUCK_MINUTES) out.push({ label: `${r.STEP_MINUTES} min on this step`, tone: "warning" })
  if (r.CHECKS_FAILED > 0) out.push({ label: `${r.CHECKS_FAILED} failing`, tone: "warning" })
  if (r.IDLE_MINUTES == null) out.push({ label: "Not signed in yet", tone: "secondary" })
  else if (r.IDLE_MINUTES >= IDLE_MINUTES) out.push({ label: `Idle ${r.IDLE_MINUTES} min`, tone: "secondary" })
  return out
}

const where = (r: { MODULE_CODE: string | null; STEP_INDEX: number | null }) =>
  r.MODULE_CODE ? `/module/${r.MODULE_CODE}${r.STEP_INDEX ? `#step-${r.STEP_INDEX}` : ""}` : null

/** The helper console: who's where, who's stuck, who has their hand up, and a line to each of them. */
export function HelperConsole() {
  const qc = useQueryClient()
  const [selected, setSelected] = useState<string | null>(null)
  const [broadcast, setBroadcast] = useState("")
  const [filter, setFilter] = useState<"all" | "attention">("attention")

  const board = useQuery<{ roster: RosterRow[] }>({
    queryKey: ["facilitator"],
    queryFn: async () => {
      const r = await fetch("/api/facilitator")
      if (!r.ok) throw new Error((await r.json()).error ?? "Failed")
      return r.json()
    },
    refetchInterval: 15_000,
  })
  const queue = useQuery<{ queue: HelpRow[] }>({
    queryKey: ["help-queue"],
    queryFn: async () => (await fetch("/api/help?queue=1")).json(),
    refetchInterval: 10_000,
  })
  const inbox = useHelperInbox()
  const replies = inbox.replies.slice(0, 8)
  const unreadIds = new Set(inbox.unread.map((m) => m.MESSAGE_ID))
  // on the console the replies are in view: clear the tab badge after a moment (they stay highlighted until then)
  const { markSeen } = inbox
  useEffect(() => { if (!unreadIds.size) return; const t = setTimeout(markSeen, 8000); return () => clearTimeout(t) }, [unreadIds.size, markSeen])

  if (board.isPending) return <Skeleton className="h-64" />
  if (board.isError) return <EmptyState variant="error" title="Could not load the console" description={board.error.message} />

  const roster = board.data.roster ?? []
  const open = (queue.data?.queue ?? []).filter((h) => h.STATUS !== "RESOLVED")
  const active = roster.filter((r) => r.IDLE_MINUTES != null && r.IDLE_MINUTES < IDLE_MINUTES)
  const attention = roster.filter((r) => flags(r).some((f) => f.tone !== "secondary"))
  const shown = filter === "attention" && attention.length ? attention : roster

  async function act(id: string, action: "CLAIM" | "RESOLVE") {
    await postJson("/api/help", { id, action }, "PATCH")
    qc.invalidateQueries({ queryKey: ["help-queue"] })
    qc.invalidateQueries({ queryKey: ["facilitator"] })
  }
  async function sendAll() {
    if (!broadcast.trim()) return
    await postJson("/api/messages", { to: null, body: broadcast })
    setBroadcast("")
  }

  return (
    <div className="space-y-6">
      <FirstRunProfilePrompt />
      {replies.length > 0 && (
        <Card>
          <CardHeader><CardTitle className="flex items-center gap-2">Messages from attendees{unreadIds.size > 0 && <Badge variant="destructive">{unreadIds.size} new</Badge>}</CardTitle><CardDescription>Replies to the helpers, newest first. Select a name to see the conversation and answer.</CardDescription></CardHeader>
          <CardContent className="space-y-2">
            {replies.map((m) => (
              <div key={m.MESSAGE_ID} className={cn("rounded-md border p-2 text-sm", unreadIds.has(m.MESSAGE_ID) && "border-destructive/50 bg-destructive/5")}>
                <button className="inline-flex items-center gap-1.5 text-xs font-semibold hover:underline" onClick={() => setSelected(m.FROM_USER)}><Avatar user={m.FROM_USER} size={22} />{m.FROM_USER}</button>
                <span className="text-xs text-muted-foreground"> · {formatRelative(m.SENT_AT)}</span>
                <p className="whitespace-pre-wrap">{m.BODY}</p>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="In the lab" value={roster.length} icon={Users} />
        <StatCard label="Active now" value={active.length} hint={`Seen in the last ${IDLE_MINUTES} minutes`} />
        <StatCard label="Hands up" value={open.length} icon={Hand} />
        <StatCard label="Need attention" value={attention.length} icon={AlertTriangle} hint={`Stuck ${STUCK_MINUTES}+ min, or failing checks`} />
      </div>

      {open.length > 0 && (
        <Card className="border-destructive/40">
          <CardHeader><CardTitle>Hands up</CardTitle><CardDescription>Oldest first. Claim one so other helpers know you&apos;ve got it.</CardDescription></CardHeader>
          <CardContent className="space-y-2">
            {open.map((h) => (
              <div key={h.REQUEST_ID} className="flex flex-wrap items-center gap-3 rounded-md border p-3 text-sm">
                <button className="font-semibold hover:underline" onClick={() => setSelected(h.USER_NAME)}>{h.USER_NAME}</button>
                <span className="text-muted-foreground">{h.MODULE_CODE ? `${h.MODULE_CODE}${h.STEP_INDEX ? ` step ${h.STEP_INDEX}` : ""}` : "no module"} · waiting {h.WAITING_MINUTES} min</span>
                {h.NOTE && <span className="w-full text-xs sm:w-auto">&ldquo;{h.NOTE}&rdquo;</span>}
                <span className="ml-auto flex gap-2">
                  {where(h) && <Button asChild size="sm" variant="ghost"><Link href={where(h)!} target="_blank"><ExternalLink className="h-4 w-4" />Their step</Link></Button>}
                  {h.STATUS === "OPEN" ? <Button size="sm" onClick={() => act(h.REQUEST_ID, "CLAIM")}>I&apos;ll take it</Button>
                    : <Badge variant="secondary">{h.CLAIMED_BY} has it</Badge>}
                  <Button size="sm" variant="outline" onClick={() => act(h.REQUEST_ID, "RESOLVE")}>Mark resolved</Button>
                </span>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3">
          <div>
            <CardTitle>Where everyone is</CardTitle>
            <CardDescription>Live from the Lab Companion: refreshes every 15 seconds. Select someone to see their checks and recent queries, or message them.</CardDescription>
          </div>
          <div className="flex gap-1 text-xs">
            {(["attention", "all"] as const).map((f) => (
              <button key={f} onClick={() => setFilter(f)} className={cn("rounded-full border px-3 py-1", filter === f && "bg-primary text-primary-foreground")}>
                {f === "attention" ? `Needs attention (${attention.length})` : `Everyone (${roster.length})`}
              </button>
            ))}
          </div>
        </CardHeader>
        <CardContent className="p-0">
          {roster.length === 0 ? (
            <div className="p-6"><EmptyState title="Nobody here yet" description="Attendees appear as soon as they open the Lab Companion." /></div>
          ) : (
            <Table bordered>
              <TableHeader>
                <TableRow><TableHead>Attendee</TableHead><TableHead>Team</TableHead><TableHead>Where</TableHead><TableHead>Checks</TableHead><TableHead>Flags</TableHead><TableHead>Last seen</TableHead></TableRow>
              </TableHeader>
              <TableBody>
                {shown.map((r) => (
                  <TableRow key={r.USER_NAME} className="cursor-pointer" onClick={() => setSelected(r.USER_NAME)}>
                    <TableCell className="font-medium"><div className="flex items-center gap-2"><Avatar user={r.USER_NAME} size={28} /><div>{[r.FIRST_NAME, r.LAST_NAME].filter(Boolean).join(" ") || r.USER_NAME}<div className="text-[11px] text-muted-foreground">{r.USER_NAME}</div></div></div></TableCell>
                    <TableCell className="text-xs">{r.TEAM ?? "-"}</TableCell>
                    <TableCell className="text-xs">{r.MODULE_CODE ? <>{r.MODULE_CODE}{r.STEP_INDEX ? ` · step ${r.STEP_INDEX}` : ""}<div className="max-w-56 truncate text-muted-foreground">{r.STEP_TITLE}</div></> : r.PATH ?? "-"}</TableCell>
                    <TableCell className="text-xs tabular-nums">{r.CHECKS_PASSED} passed{r.CHECKS_FAILED ? `, ${r.CHECKS_FAILED} failing` : ""}</TableCell>
                    <TableCell><div className="flex flex-wrap gap-1">{flags(r).map((f) => <Badge key={f.label} variant={f.tone === "destructive" ? "destructive" : f.tone === "warning" ? "warning" : "secondary"}>{f.label}</Badge>)}</div></TableCell>
                    <TableCell className="text-xs text-muted-foreground">{r.LAST_ACTIVE ? formatRelative(r.LAST_ACTIVE) : "-"}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle className="flex items-center gap-2"><Megaphone className="h-4 w-4" />Message everyone<span className="ml-auto"><MyProfileButton label="My profile" /></span></CardTitle><CardDescription>Pops up for every attendee within about 15 seconds.</CardDescription></CardHeader>
        <CardContent className="flex gap-2">
          <input value={broadcast} onChange={(e) => setBroadcast(e.target.value)} onKeyDown={(e) => e.key === "Enter" && sendAll()} placeholder="e.g. Ten minutes left on this module, then we regroup" className="flex-1 rounded-md border bg-background px-3 py-2 text-sm" />
          <Button onClick={sendAll}><Send className="h-4 w-4" />Send</Button>
        </CardContent>
      </Card>


      <AttendeeSheet user={selected} row={roster.find((r) => r.USER_NAME === selected)} thread={inbox.messages.filter((m) => m.FROM_USER === selected || m.TO_USER === selected)} onClose={() => setSelected(null)} onSent={() => inbox.refetch()} />
    </div>
  )
}

type Detail = {
  checks: { MODULE_CODE: string; CHECK_ID: string; PASSED: boolean; DETAIL: string; CHECKED_AT: string }[]
  catchups: { CATCHUP: string; STATUS: string; STEP_NAME: string | null; ERROR_MESSAGE: string | null; STARTED_AT: string }[]
  queries: { START_TIME: string; EXECUTION_STATUS: string; ERROR_MESSAGE: string | null; QUERY_TEXT: string }[]
}

function AttendeeSheet({ user, row, thread, onClose, onSent }: { user: string | null; row?: RosterRow; thread: LabMessage[]; onClose: () => void; onSent: () => void }) {
  const [text, setText] = useState("")
  const [sent, setSent] = useState(false)
  const d = useQuery<Detail>({
    queryKey: ["attendee", user],
    enabled: !!user,
    queryFn: async () => {
      const r = await fetch(`/api/facilitator/user/${encodeURIComponent(user!)}`)
      if (!r.ok) throw new Error((await r.json()).error ?? "Failed")
      return r.json()
    },
    refetchInterval: 20_000,
  })
  async function send() {
    if (!text.trim() || !user) return
    await postJson("/api/messages", { to: user, body: text })
    setText(""); setSent(true); setTimeout(() => setSent(false), 2500)
    onSent()
  }
  const href = row ? where(row) : null

  return (
    <Sheet open={!!user} onOpenChange={(o) => !o && onClose()}>
      <SheetContent className="w-full overflow-auto sm:max-w-xl">
        <SheetHeader>
          <SheetTitle>{[row?.FIRST_NAME, row?.LAST_NAME].filter(Boolean).join(" ") || user}</SheetTitle>
          <SheetDescription>
            {user}{row?.TEAM ? ` · team ${row.TEAM}` : ""}{row?.LAB_DB ? ` · builds in ${row.LAB_DB}` : ""}
          </SheetDescription>
        </SheetHeader>
        <div className="mt-4 space-y-5 text-sm">
          <div className="rounded-md border p-3">
            <div className="font-medium">{row?.MODULE_CODE ? `${row.MODULE_CODE}${row.STEP_INDEX ? `, step ${row.STEP_INDEX}` : ""}` : row?.PATH ?? "Not in a module"}</div>
            {row?.STEP_TITLE && <div className="text-xs text-muted-foreground">{row.STEP_TITLE}{row.STEP_MINUTES != null ? ` · ${row.STEP_MINUTES} min here` : ""}</div>}
            {href && <Button asChild size="sm" variant="outline" className="mt-2"><Link href={href} target="_blank"><ExternalLink className="h-4 w-4" />Open their step</Link></Button>}
          </div>

          <div className="space-y-2">
            <h3 className="font-semibold">Conversation</h3>
            {thread.length === 0 ? <p className="text-xs text-muted-foreground">No messages yet.</p> : (
              <ul className="max-h-72 space-y-2 overflow-auto rounded-md border bg-muted/30 p-2">
                {[...thread].reverse().map((m) => {
                  const fromThem = m.FROM_USER === user
                  return (
                    <li key={m.MESSAGE_ID} className={cn("max-w-[85%] rounded-lg px-3 py-2", fromThem ? "bg-background border" : "ml-auto bg-primary text-primary-foreground")}>
                      <div className={cn("flex items-center gap-1.5 text-[10px]", fromThem ? "text-muted-foreground" : "text-primary-foreground/80")}><Avatar user={fromThem ? user : m.FROM_USER} size={18} />{fromThem ? user : m.FROM_USER} · {formatRelative(m.SENT_AT)}</div>
                      <p className="whitespace-pre-wrap">{m.BODY}</p>
                    </li>
                  )
                })}
              </ul>
            )}
            <div className="flex gap-2">
              <input value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === "Enter" && send()} placeholder={`Message ${user}`} className="flex-1 rounded-md border bg-background px-3 py-2 text-sm" />
              <Button onClick={send}><Send className="h-4 w-4" />{sent ? "Sent" : "Send"}</Button>
            </div>
          </div>

          {d.isPending ? <Skeleton className="h-40" /> : d.isError ? <p className="text-xs text-destructive">{d.error.message}</p> : (
            <>
              <section>
                <h3 className="mb-1 font-semibold">Latest checks</h3>
                {d.data.checks.length === 0 ? <p className="text-xs text-muted-foreground">No checks run yet.</p> : (
                  <ul className="space-y-1 text-xs">
                    {d.data.checks.slice(0, 15).map((c) => (
                      <li key={c.CHECK_ID} className="flex gap-2"><Badge variant={c.PASSED ? "success" : "warning"}>{c.MODULE_CODE}</Badge><span className="flex-1">{c.CHECK_ID}: {c.DETAIL}</span><span className="text-muted-foreground">{formatRelative(c.CHECKED_AT)}</span></li>
                    ))}
                  </ul>
                )}
              </section>
              {d.data.catchups.length > 0 && (
                <section>
                  <h3 className="mb-1 font-semibold">Fast-forwards</h3>
                  <ul className="space-y-1 text-xs">
                    {d.data.catchups.map((c) => <li key={c.CATCHUP + c.STARTED_AT}><Badge variant={c.STATUS === "FAILED" ? "destructive" : "secondary"}>{c.STATUS}</Badge> {c.CATCHUP}{c.ERROR_MESSAGE ? `: ${c.ERROR_MESSAGE}` : ""}</li>)}
                  </ul>
                </section>
              )}
              <section>
                <h3 className="mb-1 font-semibold">Recent queries (last 4 hours)</h3>
                {d.data.queries.length === 0 ? <p className="text-xs text-muted-foreground">None visible.</p> : (
                  <ul className="space-y-2">
                    {d.data.queries.map((q, i) => (
                      <li key={i} className={cn("rounded border p-2 text-xs", q.EXECUTION_STATUS !== "SUCCESS" && "border-destructive/50 bg-destructive/5")}>
                        <div className="mb-1 text-[11px] text-muted-foreground">{formatRelative(q.START_TIME)} · {q.EXECUTION_STATUS}</div>
                        <pre className="whitespace-pre-wrap break-all font-mono text-[11px]">{q.QUERY_TEXT}</pre>
                        {q.ERROR_MESSAGE && <p className="mt-1 text-destructive">{q.ERROR_MESSAGE}</p>}
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </>
          )}
        </div>
      </SheetContent>
    </Sheet>
  )
}
