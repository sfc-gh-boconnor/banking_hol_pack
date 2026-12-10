"use client"

import { useEffect, useRef, useState } from "react"
import Link from "next/link"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { AlertTriangle, CheckCircle2, Circle, ExternalLink, Loader2, MonitorUp, Presentation, ShieldAlert } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Progress } from "@/components/ui/progress"
import { ProfileForm } from "@/components/lab/profile-form"
import { ShortLinkCard } from "@/components/lab/short-link-card"
import { TeamCard } from "@/components/lab/team-card"
import { AttendeeImport } from "@/components/lab/attendee-import"
import { ProjectorQr, SeatCards, type Result } from "@/components/lab/walk-in-desk"
import { postJson } from "@/components/lab/use-lab-mode"
import { PrintAllCards, RoomPasswordCard, useRoomPassword } from "@/components/lab/room-password"
import { batches, MAX_SEATS, runBatches, SEAT_PARALLEL } from "@/lib/spare-seats"
import { batchesToRun, TINYURL_SIGNUP, TINYURL_TOKENS, type JobBatch, type OnboardingFacts, type StepId, type StepState } from "@/lib/onboarding"
import { cn } from "@/lib/utils"

type Onboarding = { facts: OnboardingFacts; steps: StepState[]; current: StepId }
type Attendee = { USER_NAME: string; STATUS: string; IS_HELPER: boolean; IS_SPARE?: boolean }

const WELCOME_KEY = "hol-onboarding-welcomed"

export function useOnboarding() {
  return useQuery<Onboarding>({
    queryKey: ["onboarding"],
    queryFn: async () => {
      const r = await fetch("/api/onboarding", { cache: "no-store" })
      if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error ?? "Failed")
      return r.json()
    },
  })
}

function useRefresh() {
  const qc = useQueryClient()
  return () => ["onboarding", "attendees", "lab-mode", "capacity", "short-link"].forEach((k) => qc.invalidateQueries({ queryKey: [k] }))
}

const setStep = (step: StepId, status: string, detail?: Record<string, unknown>) => postJson("/api/onboarding", { action: "SET_STEP", step, status, detail })

/** Facilitator > home: how far set-up has got, and the way back into the wizard where it was left. */
export function OnboardingEntry() {
  const q = useOnboarding()
  if (!q.data) return null
  const done = q.data.steps.filter((s) => s.status === "DONE" || s.status === "SKIPPED").length
  const ready = q.data.steps.find((s) => s.id === "ready")?.status === "DONE"
  return (
    <Card>
      <CardContent className="flex flex-wrap items-center gap-4 py-4">
        <div className="flex-1 space-y-1">
          <p className="font-semibold">{ready ? "Your lab is ready to welcome attendees" : "Get ready for your lab"}</p>
          <Progress value={done} max={q.data.steps.length} label={`${done} of ${q.data.steps.length} set-up steps done`} />
        </div>
        <Button asChild variant={ready ? "outline" : "default"}><Link href="/facilitator/onboarding">{ready ? "Set-up checklist" : done ? "Continue set-up" : "Start set-up"}</Link></Button>
      </CardContent>
    </Card>
  )
}

/** Shown once, straight after the facilitator's lab is made: what the rest of set-up involves. */
function WelcomeDialog({ steps, user, onClose }: { steps: StepState[]; user: string; onClose: () => void }) {
  const [open, setOpen] = useState(() => typeof window !== "undefined" && !localStorage.getItem(`${WELCOME_KEY}:${user}`))
  const close = () => { localStorage.setItem(`${WELCOME_KEY}:${user}`, "1"); setOpen(false); onClose() }
  return (
    <Dialog open={open} onOpenChange={(o) => !o && close()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Welcome to your lab onboarding</DialogTitle>
          <DialogDescription>Your own lab is ready. Getting ready for your lab takes about half an hour, most of it waiting while attendee sign-ins are made. Select Next on each screen. You can close this page at any time and carry on later: nothing is lost.</DialogDescription>
        </DialogHeader>
        <ol className="space-y-2 text-sm">
          {steps.filter((s) => s.id !== "register").map((s, i) => (
            <li key={s.id} className="flex gap-3">
              <span className="w-5 shrink-0 text-right font-semibold">{i + 1}.</span>
              <span><b>{s.title}</b>{s.optional ? " (optional)" : ""}: {s.summary}</span>
            </li>
          ))}
        </ol>
        <DialogFooter><Button onClick={close}>Let&apos;s go</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function StatusIcon({ s }: { s: StepState["status"] }) {
  if (s === "DONE") return <CheckCircle2 className="h-4 w-4 text-success" />
  if (s === "SKIPPED") return <Circle className="h-4 w-4 text-muted-foreground" />
  if (s === "ERROR" || s === "EXPIRED") return <AlertTriangle className="h-4 w-4 text-destructive" />
  if (s === "IN_PROGRESS" || s === "PARTIAL") return <Loader2 className="h-4 w-4 text-primary" />
  return <Circle className="h-4 w-4" />
}

/** /facilitator/onboarding: the wizard. Opens at the first step not done; any step can be revisited. */
export function OnboardingWizard() {
  const q = useOnboarding()
  const [step, setStepId] = useState<StepId | null>(null)
  // passwords made in this visit only: never stored, gone with the tab
  const [cards, setCards] = useState<Result[]>([])
  const [locked, setLocked] = useState(false)
  useEffect(() => { if (q.data && !step) setStepId(q.data.current) }, [q.data, step])
  if (q.error) return <p className="text-sm text-destructive">{(q.error as Error).message}</p>
  if (!q.data || !step) return <p className="text-sm text-muted-foreground">Loading your set-up...</p>
  const { steps, facts } = q.data
  const idx = steps.findIndex((s) => s.id === step)
  const here = steps[idx]
  const go = (d: number) => setStepId(steps[Math.max(0, Math.min(steps.length - 1, idx + d))].id)

  return (
    <div className="grid gap-6 lg:grid-cols-[260px_minmax(0,1fr)]">
      {facts.registered && <WelcomeDialog steps={steps} user={facts.user} onClose={() => step === "register" && setStepId(q.data!.current)} />}
      <nav aria-label="Set-up steps">
        <ol className="space-y-1">
          {steps.map((s, i) => (
            <li key={s.id}>
              <button disabled={locked} onClick={() => setStepId(s.id)}
                className={cn("flex w-full items-start gap-2 rounded-md px-3 py-2 text-left text-sm hover:bg-accent disabled:opacity-60", s.id === step && "bg-accent font-semibold")}>
                <span className="mt-0.5"><StatusIcon s={s.status} /></span>
                <span>{i + 1}. {s.title}{s.optional && <span className="block text-xs font-normal text-muted-foreground">Optional</span>}</span>
              </button>
            </li>
          ))}
        </ol>
      </nav>
      <Card className="min-w-0">
        <CardHeader>
          <p className="text-xs font-medium uppercase tracking-wider text-primary">Step {idx + 1} of {steps.length}{here.optional ? " - optional" : ""}</p>
          <CardTitle className="flex items-center gap-2">{here.title}</CardTitle>
          <CardDescription>{here.summary}</CardDescription>
          {here.note && <p className="text-sm"><Badge variant={here.status === "DONE" ? "success" : "secondary"}>{label(here.status)}</Badge> {here.note}</p>}
        </CardHeader>
        <CardContent className="space-y-4 overflow-x-auto text-sm">
          {step === "register" && <RegisterStep facts={facts} />}
          {step === "mode" && <ModeStep facts={facts} />}
          {step === "short_link" && <ShortLinkStep />}
          {step === "attendees" && <AttendeesStep facts={facts} onCards={(c) => setCards((p) => [...p, ...c])} onBusy={setLocked} />}
          {step === "cards" && <CardsStep facts={facts} cards={cards} onCards={setCards} onBusy={setLocked} />}
          {step === "mfa" && <MfaStep facts={facts} onBusy={setLocked} />}
          {step === "helpers" && <HelpersStep />}
          {step === "snowday" && <SnowdayStep />}
          {step === "ready" && <ReadyStep steps={steps} onOpen={setStepId} />}
          <div className="flex flex-wrap gap-2 border-t pt-4">
            <Button variant="ghost" disabled={locked || idx === 0} onClick={() => go(-1)}>Back</Button>
            <span className="flex-1" />
            {here.optional && here.status !== "DONE" && SKIPPABLE.includes(step) && (
              <Button variant="outline" disabled={locked} onClick={async () => { await setStep(step, "SKIPPED"); await q.refetch(); go(1) }}>Skip this step</Button>
            )}
            {idx < steps.length - 1 && <Button disabled={locked} onClick={() => { q.refetch(); go(1) }}>Next</Button>}
          </div>
        </CardContent>
      </Card>
    </div>
  )
}

const SKIPPABLE: StepId[] = ["short_link", "mfa", "helpers", "snowday"]
const label = (s: StepState["status"]) =>
  ({ DONE: "Done", SKIPPED: "Skipped", ERROR: "Needs attention", EXPIRED: "Expired", IN_PROGRESS: "In progress", PARTIAL: "Part done", NOT_STARTED: "To do" })[s]

function Err({ text }: { text: string | null }) {
  return text ? <p role="alert" className="rounded-md bg-destructive/10 p-2 text-destructive">{text}</p> : null
}

/** 1. Profile, then the facilitator's own LAB_<USER> database. */
function RegisterStep({ facts }: { facts: OnboardingFacts }) {
  const refresh = useRefresh()
  const [profiled, setProfiled] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [made, setMade] = useState<{ made?: string[]; warnings?: string[] } | null>(null)
  async function create() {
    setBusy(true); setError(null)
    try { setMade(await postJson("/api/onboarding", { action: "REGISTER" })); refresh() }
    catch (e) { setError(e instanceof Error ? e.message : String(e)) }
    finally { setBusy(false) }
  }
  return (
    <>
      <p>You are signed in as <span className="font-mono">{facts.user}</span>. Add your name, job title and photo: attendees see them on the opening slides and beside your messages.</p>
      {!profiled ? <ProfileForm roleLabel="FACILITATOR" onDone={() => setProfiled(true)} onSkip={() => setProfiled(true)} /> : <p className="text-success">Profile saved.</p>}
      <div className="space-y-2 rounded-md border p-3">
        <p className="font-medium">Your own lab</p>
        <p className="text-muted-foreground">A lab database just like each attendee&apos;s (<span className="font-mono">LAB_{facts.user.replace(/[^A-Z0-9_]/g, "_")}</span>), so you can try every module, its checks and Fast-forward exactly as they will. Your own sign-in and role are not changed.</p>
        {facts.registered ? <p className="text-success">Ready: {facts.labDb}</p> : <Button disabled={busy} onClick={create}>{busy ? "Creating your lab (about a minute)..." : "Create my lab"}</Button>}
        {made?.made && <p className="text-xs text-muted-foreground">Made: {made.made.join(", ")}.</p>}
        {made?.warnings?.map((w) => <p key={w} className="text-xs text-muted-foreground">{w}</p>)}
        <Err text={error} />
      </div>
    </>
  )
}

/** 2. Standalone or multi-user. Switching back to standalone once attendees exist stays in Admin. */
function ModeStep({ facts }: { facts: OnboardingFacts }) {
  const refresh = useRefresh()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  async function choose(mode: "SINGLE" | "MULTI") {
    setBusy(true); setError(null)
    try { await postJson("/api/lab-mode", { mode }); refresh() }
    catch (e) { setError(e instanceof Error ? e.message : String(e)) }
    finally { setBusy(false) }
  }
  if (facts.mode) {
    return <p>This lab is <b>{facts.mode === "MULTI" ? "multi-user" : "standalone"}</b>. To change it later, use <Link className="underline" href="/facilitator/admin">Admin</Link>: changing it once attendees exist disables or re-enables their sign-ins.</p>
  }
  return (
    <>
      <div className="grid gap-3 sm:grid-cols-2">
        <button disabled={busy} onClick={() => choose("MULTI")} className="rounded-md border p-4 text-left hover:bg-accent">
          <p className="font-semibold">Multi-user</p>
          <p className="text-muted-foreground">A room of attendees, each with their own sign-in and lab database. Choose this for an event.</p>
        </button>
        <button disabled={busy} onClick={() => choose("SINGLE")} className="rounded-md border p-4 text-left hover:bg-accent">
          <p className="font-semibold">Standalone</p>
          <p className="text-muted-foreground">One person in this account, building in the shared lab. No attendee sign-ins.</p>
        </button>
      </div>
      {busy && <p className="text-muted-foreground">Setting the lab type and sizing compute...</p>}
      <Err text={error} />
    </>
  )
}

/** 3. TinyURL: sign up, make a token, paste it (straight into a Snowflake secret), make the link. */
function ShortLinkStep() {
  return (
    <>
      <ol className="list-decimal space-y-1 pl-5">
        <li>Open <a className="underline" href={TINYURL_SIGNUP} target="_blank" rel="noreferrer">tinyurl.com/app<ExternalLink className="ml-1 inline h-3 w-3" /></a> and sign up or sign in. A free account is enough.</li>
        <li>Go to <a className="underline" href={TINYURL_TOKENS} target="_blank" rel="noreferrer">Settings, then API<ExternalLink className="ml-1 inline h-3 w-3" /></a> and create a token that can create TinyURLs.</li>
        <li>Paste the token below and select <b>Save token</b>, then <b>Make the link</b>.</li>
      </ol>
      <p className="text-muted-foreground">The token goes straight into a Snowflake secret that only facilitators (HOL_ADMIN) can use. It is never shown again, logged or stored in the app.</p>
      <ShortLinkCard />
      <p className="text-muted-foreground">Make the link before you add attendees, so their cards print the short link instead of the long address.</p>
    </>
  )
}

const WHAT_IS_MADE = [
  "A Snowflake user with a one-time password",
  "Their own role, plus a restricted role for the governance modules",
  "Their own lab database with eight schemas (ANALYTICS, AGENTS, APPS, GOVERNANCE, ML, REALTIME, SEARCH_LAB, SPARK_LAB)",
  "A place on a notebook compute pool (a new pool every 100 attendees)",
  "Their own copy of the dbt project for the data engineering modules",
  "Their own banking-hol-pack Workspace with the lab notebooks and files (yours stays the facilitator's copy)",
  "At the end, compute and the Lab Companion are sized for the whole room",
]

/** 4. Numbered seats in recorded batches: a closed tab or a failed batch resumes from the record. */
function AttendeesStep({ facts, onCards, onBusy }: { facts: OnboardingFacts; onCards: (c: Result[]) => void; onBusy: (b: boolean) => void }) {
  const refresh = useRefresh()
  const [target, setTarget] = useState(String(Math.max(facts.attendees, 150)))
  const [method, setMethod] = useState<"number" | "csv">("number")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [prog, setProg] = useState<{ done: number; total: number; seats: number; failed: number; totalSeats: number; before: number } | null>(null)
  const [background, setBackground] = useState(true)
  const [bgJob, setBgJob] = useState<string | null>(null)
  const started = useRef(0)
  const n = Number(target)
  const valid = Number.isInteger(n) && n >= 1 && n <= MAX_SEATS
  const toMake = valid ? Math.max(0, n - facts.attendees) : 0
  // batches run four at a time and finish together, so the bar follows seats made, counted every 5 seconds,
  // and the clock ticks on its own
  const [live, setLive] = useState(0)
  const [, tick] = useState(0)
  useEffect(() => {
    if (!busy || !prog) return
    const clock = setInterval(() => tick((t) => t + 1), 1000)
    const poll = setInterval(async () => {
      const r = await fetch("/api/attendees", { cache: "no-store" }).then((x) => x.json()).catch(() => null)
      const count = (r?.attendees ?? []).filter((a: { IS_HELPER: boolean }) => !a.IS_HELPER).length
      if (r?.attendees) setLive(Math.max(0, count - prog.before))
    }, 5000)
    return () => { clearInterval(clock); clearInterval(poll) }
  }, [busy, prog?.before])  // eslint-disable-line react-hooks/exhaustive-deps

  if (facts.mode !== "MULTI") return <p>This lab is standalone, so there are no attendee sign-ins to make. Choose <b>Multi-user</b> in step 2 for an event.</p>

  /** A batch whose request was cut off (or is still busy on the server): wait for its real outcome. */
  async function settle(jobId: string, batchNo: number): Promise<{ failed: boolean; lost: number }> {
    for (let i = 0; i < 60; i++) {
      await new Promise((r) => setTimeout(r, 10_000))
      const job = await postJson<{ batches: JobBatch[] }>("/api/onboarding", { action: "JOB", jobId }).catch(() => null)
      const b = job?.batches.find((x) => x.batchNo === batchNo)
      if (b && b.status === "DONE") return { failed: false, lost: b.made ?? b.usernames.length }
      if (b && (b.status === "FAILED" || (b.status === "RUNNING" && !b.busy))) return { failed: true, lost: 0 }
    }
    return { failed: true, lost: 0 }
  }

  async function run(jobId: string, todo: JobBatch[]) {
    setBusy(true); onBusy(true); setError(null)
    started.current = Date.now()
    let failed = 0
    let lost = 0
    setLive(0)
    setProg({ done: 0, total: todo.length, seats: 0, failed: 0, totalSeats: todo.reduce((k, b) => k + b.usernames.length, 0), before: facts.attendees })
    try {
      await runBatches(
        todo.map((b) => [b]),
        async ([b]): Promise<{ results?: Result[]; failed?: boolean }> => {
          const r = await postJson<{ results?: Result[]; failed?: boolean; running?: boolean; error?: string }>("/api/onboarding", { action: "RUN_BATCH", jobId, batchNo: b.batchNo })
            .catch(() => ({ results: [] as Result[], running: true }))
          // a dropped request isn't a failed batch: Snowflake carries on, so check what it did
          if (r.running) {
            const s = await settle(jobId, b.batchNo)
            lost += s.lost
            return { results: [] as Result[], failed: s.failed }
          }
          return r
        },
        (_g, r) => {
          const made = (r.results ?? []).filter((x) => x.password)
          if (made.length) onCards(made)
          if (r.failed) failed++
          setProg((p) => p && { ...p, done: p.done + 1, seats: p.seats + made.length, failed })
        },
        SEAT_PARALLEL,
      )
      // size compute once for the whole room (what Admin's spare seats do)
      await postJson("/api/lab-mode", { mode: "MULTI" }).catch(() => {})
      const notes = [
        failed ? `${failed} batch${failed === 1 ? "" : "es"} didn't finish. Select Retry: seats already made are kept and never made twice.` : "",
        lost ? `${lost} seat${lost === 1 ? " was" : "s were"} made while this page lost touch, so their passwords didn't reach it: re-issue them in the next step.` : "",
      ].filter(Boolean)
      if (notes.length) setError(notes.join(" "))
    } finally {
      setBusy(false); onBusy(false); refresh()
    }
  }

  async function start() {
    if (background) {
      const r = await postJson<{ jobId: string }>("/api/onboarding", { action: "START_JOB", count: toMake, target: n, background: true })
      setBgJob(r.jobId)
      return
    }
    const r = await postJson<{ jobId: string; batches: JobBatch[] }>("/api/onboarding", { action: "START_JOB", count: toMake, target: n })
    await run(r.jobId, r.batches)
  }

  async function resume() {
    if (!facts.openJob) return
    const r = await postJson<{ batches: JobBatch[] }>("/api/onboarding", { action: "JOB", jobId: facts.openJob.jobId })
    await run(facts.openJob.jobId, batchesToRun(r.batches))
  }

  const secs = prog && started.current ? Math.floor((Date.now() - started.current) / 1000) : 0
  const elapsed = `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, "0")}`
  const made = prog ? Math.min(prog.totalSeats, Math.max(live, prog.seats)) : 0
  return (
    <>
      {!busy && <RoomPasswordCard compact />}
      <div className="flex gap-2">
        <Button size="sm" variant={method === "number" ? "default" : "outline"} disabled={busy} onClick={() => setMethod("number")}>By number</Button>
        <Button size="sm" variant={method === "csv" ? "default" : "outline"} disabled={busy} onClick={() => setMethod("csv")}>Upload a CSV</Button>
      </div>
      {method === "csv" ? (
        <>
          <p className="text-muted-foreground">Have a named list? Upload it here. Their cards open when it finishes: save them before you leave this step.</p>
          <AttendeeImport switchMode={false} onBusyChange={onBusy} onDone={() => refresh()} />
        </>
      ) : (
        <>
          <p>Each attendee gets a numbered seat (ATTENDEE_001, ATTENDEE_002, ...). They sign in with the card, then enter their own name and email.</p>
          {facts.attendees > 0 && <p>The lab already has <b>{facts.attendees}</b> attendee{facts.attendees === 1 ? "" : "s"}. The numbers carry on, nobody is made twice.</p>}
          {(bgJob || (facts.openJob?.background && !busy)) ? (
            <BackgroundJob jobId={bgJob ?? facts.openJob!.jobId} onFinished={() => { setBgJob(null); refresh() }} />
          ) : facts.openJob && !busy && (
            <div className="space-y-2 rounded-md border border-primary p-3">
              <p className="font-medium">An earlier run didn&apos;t finish: {facts.openJob.done} of {facts.openJob.total} batches done{facts.openJob.failed ? `, ${facts.openJob.failed} failed` : ""}.</p>
              <Button onClick={resume}>{facts.openJob.failed ? "Retry the unfinished batches" : "Resume"}</Button>
            </div>
          )}
          {!facts.openJob && !bgJob && (
            <label className="block space-y-1">
              <span className="text-xs text-muted-foreground">How many attendees in total (1 to {MAX_SEATS})</span>
              <input type="number" min={1} max={MAX_SEATS} disabled={busy} value={target} onChange={(e) => setTarget(e.target.value)}
                className="h-9 w-40 rounded-md border bg-background px-3 text-sm" />
            </label>
          )}
          {!facts.openJob && !busy && !bgJob && (
            <>
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={background} onChange={(e) => setBackground(e.target.checked)} />
                <span>Create in the background (you can close this tab)</span>
              </label>
              <Button disabled={!valid || !toMake} onClick={() => start().catch((e) => setError(e instanceof Error ? e.message : String(e)))}>
                {toMake ? `Create ${toMake} attendee${toMake === 1 ? "" : "s"}` : "Already enough attendees"}
              </Button>
            </>
          )}
          {valid && toMake > 5 && !prog && !bgJob && <p className="text-muted-foreground">Allow about {Math.ceil((toMake * (background ? 4 : 7)) / 60)} minutes.</p>}
          {prog && (
            <div className="space-y-3 rounded-md bg-muted/40 p-3">
              <Progress value={made} max={prog.totalSeats} label={`${made} of ${prog.totalSeats} seats made - ${prog.done} of ${prog.total} batches finished - ${elapsed}${busy ? "" : " - finished"}`} />
              {busy && <p className="flex items-center gap-2 text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />Working: about 2 minutes per batch, four batches at a time. Each batch's dbt projects and Workspaces are made at its end, so seats can arrive in bursts.</p>}
              <p className="font-medium">What is being made for each attendee</p>
              <ul className="list-disc space-y-1 pl-5 text-muted-foreground">{WHAT_IS_MADE.map((w) => <li key={w}>{w}</li>)}</ul>
              <p className="text-muted-foreground">You can close this tab: what is finished is kept, and you can resume here. The passwords of seats made while the tab was closed are re-issued in the next step.</p>
            </div>
          )}
        </>
      )}
      <Err text={error} />
    </>
  )
}

/** A job Snowflake runs on its own (task PROVISION_RUNNER): this only shows progress, read from PROVISION_JOBS. */
function BackgroundJob({ jobId, onFinished }: { jobId: string; onFinished: () => void }) {
  const roomPw = useRoomPassword()
  const [error, setError] = useState<string | null>(null)
  const job = useQuery<{ batches: JobBatch[] }>({
    queryKey: ["onboarding-job", jobId],
    queryFn: () => postJson("/api/onboarding", { action: "JOB", jobId }),
    refetchInterval: 10_000,
  })
  const b = job.data?.batches ?? []
  const total = b.reduce((k, x) => k + x.usernames.length, 0)
  const made = b.reduce((k, x) => k + (x.status === "DONE" ? x.usernames.length : x.made ?? 0), 0)
  const done = b.filter((x) => x.status === "DONE").length
  const failed = b.filter((x) => x.status === "FAILED").length
  const finished = b.length > 0 && b.every((x) => x.status === "DONE" || x.status === "FAILED")
  const sized = useRef(false)
  useEffect(() => {
    if (!finished || sized.current) return
    sized.current = true
    // size compute and the app's instances for the whole room (what the browser run does at its end)
    postJson("/api/lab-mode", { mode: "MULTI" }).catch(() => {}).finally(() => { if (!failed) onFinished() })
  }, [finished])  // eslint-disable-line react-hooks/exhaustive-deps

  async function retry() {
    setError(null); sized.current = false
    try { await postJson("/api/onboarding", { action: "RETRY_BACKGROUND", jobId }); job.refetch() } catch (e) { setError(e instanceof Error ? e.message : String(e)) }
  }

  return (
    <div className="space-y-3 rounded-md bg-muted/40 p-3">
      <Progress value={made} max={Math.max(1, total)} label={`${made} of ${total} seats made - ${done} of ${b.length} batches finished${finished ? " - finished" : ""}`} />
      {!finished && <p className="flex items-center gap-2 text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />Snowflake is creating them in the background, 25 seats a batch, four batches at a time. You can close this tab: progress shows here and in Admin.</p>}
      {finished && failed > 0 && (
        <div className="space-y-2">
          <p className="font-medium">{failed} batch{failed === 1 ? "" : "es"} didn&apos;t finish. Seats already made are kept and never made twice.</p>
          <Button onClick={retry}>Retry the unfinished batches</Button>
        </div>
      )}
      {finished && !failed && <p className="font-medium">{roomPw.data?.enabled
        ? "Every seat uses the room password: print the cards in the next step."
        : "Seats are ready. The next step issues their one-time passwords for the cards."}</p>}
      <p className="font-medium">What is being made for each attendee</p>
      <ul className="list-disc space-y-1 pl-5 text-muted-foreground">{WHAT_IS_MADE.map((w) => <li key={w}>{w}</li>)}</ul>
      <Err text={error} />
    </div>
  )
}

/** 5. The cards: from this visit's passwords, or by re-issuing passwords for seats whose cards weren't saved. */
function CardsStep({ facts, cards, onCards, onBusy }: { facts: OnboardingFacts; cards: Result[]; onCards: (c: Result[]) => void; onBusy: (b: boolean) => void }) {
  const refresh = useRefresh()
  const [show, setShow] = useState(false)
  const [confirm, setConfirm] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const list = useQuery<{ attendees: Attendee[] }>({ queryKey: ["attendees"], queryFn: async () => (await fetch("/api/attendees")).json() })
  const roomPw = useRoomPassword()
  const room = roomPw.data?.enabled === true
  const have = new Set(cards.map((c) => c.username))
  const missing = (list.data?.attendees ?? []).filter((a) => a.STATUS === "ACTIVE" && !a.IS_HELPER && a.IS_SPARE && !have.has(a.USER_NAME)).map((a) => a.USER_NAME)

  async function saved() { await setStep("cards", "DONE", { count: cards.length }).catch(() => {}); refresh() }

  async function reissue() {
    setBusy(true); onBusy(true); setError(null); setConfirm(false)
    const made: Result[] = []
    try {
      await runBatches(batches(missing, 25), (g) => postJson<any>("/api/attendees", { users: g, action: "RESET_PASSWORDS" }, "PATCH")
        .then((r) => { for (const x of r?.results ?? []) if (x.password) made.push({ username: x.username, password: x.password, status: "created", message: "" }) })
        .catch(() => {}))
      if (made.length < missing.length) setError(`${missing.length - made.length} couldn't be re-issued. Try again.`)
      onCards(made.sort((a, b) => a.username.localeCompare(b.username)))
      setShow(true)
    } finally { setBusy(false); onBusy(false) }
  }

  if (facts.mode !== "MULTI") return <p>Standalone lab: there are no attendee cards.</p>
  return (
    <>
      <p>Each card has a QR code, the short link, the user name and the password. {room
        ? <>The <b>room password</b> is on, so every attendee card has the same password and you can print them again at any time.</>
        : <><b>The passwords are shown once and never stored</b>, so download the PDF (eight cards to an A4 page) or print them now.</>}</p>
      {cards.length > 0 && <Button onClick={() => setShow(true)}>Open {cards.length} card{cards.length === 1 ? "" : "s"}</Button>}
      <PrintAllCards />
      {!room && missing.length > 0 && (
        <div className="space-y-2 rounded-md border p-3">
          <p className="font-medium">{missing.length} unclaimed seat{missing.length === 1 ? " has" : "s have"} no card in this browser</p>
          <p className="text-muted-foreground">Seats made in the background, or while the tab was closed, need their one-time passwords issued here. Any earlier card for these seats stops working.</p>
          <Button variant="outline" disabled={busy} onClick={() => setConfirm(true)}>{busy ? "Issuing..." : cards.length ? `Re-issue ${missing.length} password${missing.length === 1 ? "" : "s"}` : `Issue passwords for ${missing.length} new seat${missing.length === 1 ? "" : "s"}`}</Button>
        </div>
      )}
      {facts.shortUrl ? null : <p className="text-muted-foreground">No short link yet: cards print the full address. Make one in step 3 first if you can.</p>}
      <Err text={error} />
      {show && cards.length > 0 && <SeatCards cards={cards} onSaved={saved} onClose={() => setShow(false)} />}
      <Dialog open={confirm} onOpenChange={setConfirm}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Re-issue {missing.length} passwords?</DialogTitle>
            <DialogDescription>Any printed cards for these seats stop working. Only unclaimed seats are included, so nobody who has already signed in is affected.</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setConfirm(false)}>Cancel</Button>
            <Button onClick={reissue}>Re-issue and open cards</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}

/** 6. MFA bypass for attendees and helpers, at most 24 hours. Never for the facilitator. */
function MfaStep({ facts, onBusy }: { facts: OnboardingFacts; onBusy: (b: boolean) => void }) {
  const refresh = useRefresh()
  const [hours, setHours] = useState(8)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)
  const list = useQuery<{ attendees: Attendee[] }>({ queryKey: ["attendees"], queryFn: async () => (await fetch("/api/attendees")).json() })
  const users = (list.data?.attendees ?? []).filter((a) => a.STATUS === "ACTIVE").map((a) => a.USER_NAME)

  async function apply() {
    setBusy(true); onBusy(true); setMsg(null)
    let done = 0, skipped = 0
    try {
      await runBatches(batches(users, 100), (g) => postJson<any>("/api/attendees", { users: g, action: "EASY_SIGN_IN", minutes: hours * 60, skipPasswordChange: true }, "PATCH")
        .then((r) => { for (const x of r?.results ?? []) x.status === "done" ? done++ : skipped++ })
        .catch(() => { skipped += g.length }))
      const until = new Date(Date.now() + hours * 3600_000).toISOString()
      if (done) await setStep("mfa", "DONE", { until, hours, users: done })
      setMsg(`MFA skipped for ${done} until ${new Date(until).toLocaleString("en-GB", { weekday: "short", hour: "2-digit", minute: "2-digit" })}.${skipped ? ` ${skipped} not changed.` : ""}`)
      refresh()
    } finally { setBusy(false); onBusy(false) }
  }

  if (facts.mode !== "MULTI") return <p>Standalone lab: nothing to change.</p>
  return (
    <>
      <p>Snowflake asks everyone who signs in with a password to set up MFA. In a busy room that takes several minutes each. You can let attendees and helpers sign in with the password on their card alone for the lab day.</p>
      <div className="flex gap-2 rounded-md border border-destructive/40 bg-destructive/5 p-3">
        <ShieldAlert className="h-5 w-5 shrink-0 text-destructive" />
        <div className="space-y-1">
          <p className="font-medium">Keep MFA on for yourself</p>
          <p>You hold ACCOUNTADMIN on this account, so your own sign-in must keep MFA. This step only changes attendees and helpers: anyone holding ACCOUNTADMIN is always left out, whatever the list says.</p>
        </div>
      </div>
      <ul className="list-disc space-y-1 pl-5 text-muted-foreground">
        <li>It lasts <b>24 hours at most</b> (a Snowflake limit), then attendees are asked for MFA again. Run this step again on each lab day.</li>
        <li>Do it on the morning of the lab, not days before.</li>
      </ul>
      <label className="flex items-center gap-2">
        <span>Skip MFA for</span>
        <select value={hours} disabled={busy} onChange={(e) => setHours(Number(e.target.value))} className="h-9 rounded-md border bg-background px-2">
          {[2, 4, 6, 8, 10, 12, 24].map((h) => <option key={h} value={h}>{h} hours</option>)}
        </select>
      </label>
      <Button disabled={busy || !users.length} onClick={apply}>{busy ? "Updating..." : `Apply to ${users.length} attendees and helpers`}</Button>
      {msg && <p className="text-success">{msg}</p>}
    </>
  )
}

/** 7. Helpers, with a photo and a login; how helping works. */
function HelpersStep() {
  return (
    <>
      <p>Helpers walk the room, answer raised hands and message attendees. Choose people who know the lab: ask them to sign in and try a module or two before the day, so they are familiar with the environment.</p>
      <ol className="list-decimal space-y-1 pl-5">
        <li>Below, type their Snowflake user name (for example <span className="font-mono">JANE_SMITH</span>), choose <b>Helper (creates a login and lab)</b> and select <b>Add person</b>.</li>
        <li>Fill in their first name, last name and photo, then <b>Save</b>. This creates their Snowflake sign-in, their own lab and the helper role (about a minute).</li>
        <li>Their card opens: select <b>Download PDF</b>. Share it privately, for example in a direct message in your internal Slack or Teams, never in a public channel.</li>
        <li>Already made a seat for someone who will help? Select <b>Make helper</b> beside them in <Link className="underline" href="/facilitator/admin">Admin</Link>.</li>
      </ol>
      <TeamCard />
      <div className="space-y-2 rounded-md bg-muted/40 p-3">
        <p className="font-medium">How helping works on the day</p>
        <ul className="list-disc space-y-1 pl-5">
          <li><b>Raise hand</b>: an attendee selects it in the Lab Companion. Helpers see who, and which step, under <b>Hands up</b> on the Helper console, select <b>I&apos;ll take it</b>, go over, then <b>Mark resolved</b>.</li>
          <li><b>Messages</b>: send a tip to one attendee or an announcement to the whole room from the Helper console. Attendees can reply.</li>
          <li><b>Who is stuck</b>: the console shows anyone who has been on the same step for a long time, so a helper can check in before they ask.</li>
        </ul>
      </div>
    </>
  )
}

/** Optional: the day's agenda, built and published on its own page. */
function SnowdayStep() {
  return (
    <>
      <p>Turn the labs into a timed agenda for your event: one day or several. Attendees then get an <b>Agenda</b> tab, with the block running now and a link to its lab.</p>
      <ol className="list-decimal space-y-1 pl-5">
        <li>Start from a pathway or use case, set each day&apos;s start, finish and lunch time, and select <b>Generate timings</b>.</li>
        <li>Move blocks, change their minutes, and add breaks, lunch, talks and quizzes. Warnings show a day that overruns or a lab before one it builds on.</li>
        <li>For each quiz, select <b>Write questions</b>, check every answer and select <b>Approve quiz</b>.</li>
        <li>Select <b>Ready for testing</b> so helpers can walk each block from the Helper console, then <b>Publish</b>. Publishing can also update the agenda slide, the compute wake and sleep times, and send the agenda to attendees.</li>
      </ol>
      <Button asChild><Link href="/facilitator/snowday">Open the Snowday builder</Link></Button>
    </>
  )
}

/** 8. Everything required in place; links to fix the rest and to start the event. */
function ReadyStep({ steps, onOpen }: { steps: StepState[]; onOpen: (s: StepId) => void }) {
  const rest = steps.filter((s) => s.id !== "ready")
  const ready = steps.find((s) => s.id === "ready")!
  return (
    <>
      <ul className="divide-y rounded-md border">
        {rest.map((s) => (
          <li key={s.id} className="flex items-center gap-3 px-3 py-2">
            <StatusIcon s={s.status} />
            <span className="flex-1"><b>{s.title}</b>{s.note ? <span className="text-muted-foreground"> - {s.note}</span> : null}</span>
            {s.status !== "DONE" && <Button size="sm" variant="ghost" onClick={() => onOpen(s.id)}>Open</Button>}
          </li>
        ))}
      </ul>
      <p className={ready.status === "DONE" ? "font-semibold text-success" : "text-muted-foreground"}>{ready.status === "DONE" ? "You are ready to welcome attendees." : ready.note}</p>
      <div className="space-y-2">
        <p className="font-medium">Before the day (optional)</p>
        <ul className="list-disc space-y-1 pl-5">
          <li>Sign in as one attendee in a private browser window with a spare card, to see exactly what they see.</li>
          <li>Edit the opening slides: your agenda, your name and your helpers&apos; photos. <Link className="underline" href="/facilitator/slides/edit">Edit slides</Link></li>
          <li>Schedule compute to wake before each session and sleep after it in <Link className="underline" href="/facilitator/admin">Admin</Link>, under Compute.</li>
        </ul>
      </div>
      <div className="flex flex-wrap gap-2">
        <ProjectorQr />
        <Button asChild variant="outline" size="sm"><Link href="/facilitator/slides"><Presentation className="h-4 w-4" />Start presenting</Link></Button>
        <Button asChild variant="outline" size="sm"><Link href="/facilitator"><MonitorUp className="h-4 w-4" />Helper console</Link></Button>
      </div>
    </>
  )
}
