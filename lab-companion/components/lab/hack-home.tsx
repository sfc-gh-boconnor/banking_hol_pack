"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { ArrowRight, Crown, Lightbulb, Rocket, Trophy, UserPlus, Users } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { postJson } from "@/components/lab/use-lab-mode"
import { Area, Field, Label, Notice, Status, errorText } from "@/components/lab/hack-ui"
import { BriefCard, modulesOf, type Brief } from "@/components/lab/hack-brief"
import { HackMentor } from "@/components/lab/hack-mentor"
import { HackExport } from "@/components/lab/hack-export"

type Home = {
  me: { USER_NAME: string; TEAM_KEY: string | null; TEAM_NAME: string | null; TEAM_DB: string | null; TEAM_ROLE: string | null; IS_LEADER: boolean; IS_JUDGE: boolean } | null
  settings: Record<string, string>
  briefs: Brief[]
  leaderboard: { POSITION: number; TEAM_NAME: string; SCORE_OUT_OF_100: number }[]
  team: { TEAM_NAME: string; BRIEF_ID: string | null; BRIEF_TITLE: string | null; BRIEF_SUMMARY: string | null; SUGGESTED_MODULES: string | null; TEAM_DB: string; TEAM_ROLE: string; MENTOR_AGENT: string | null } | null
  roster: { USER_NAME: string; FULL_NAME: string; IS_LEADER: boolean; SKILLS: string | null; SUPERPOWER: string | null; ROLE_PREF: string | null }[]
  submission: { TITLE: string; SUMMARY: string; DEMO_URL: string | null; LINK: string | null; SUBMITTED_AT: string } | null
  progress: { USER_NAME: string; CHECKS_PASSED: number }[]
  objects: { OBJECT_TYPE: string; SCHEMA_NAME: string; OBJECT_NAME: string; ROW_COUNT: number | null }[]
  exports: { EXPORT_ID: string; STATUS: string; MESSAGE: string | null; TARGET_DB: string; REQUESTED_AT: string }[]
  admin: boolean
  helper: boolean
}

function SectionTitle({ icon: Icon, children }: { icon: React.ElementType; children: React.ReactNode }) {
  return <CardTitle className="flex items-center gap-2"><Icon className="h-5 w-5 text-primary" aria-hidden />{children}</CardTitle>
}

function BriefPicker({ home, onDone }: { home: Home; onDone: () => void }) {
  const [own, setOwn] = useState({ title: "", summary: "" })
  const [pick, setPick] = useState<string | null>(home.team?.BRIEF_ID ?? null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState<string | null>(null)

  async function save(body: object) {
    setBusy(true); setError(null); setDone(null)
    try {
      await postJson("/api/hackathon/brief", body)
      setDone("Brief saved. Your mentor now knows it.")
      onDone()
    } catch (e) {
      setError(errorText(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-4">
      <div className="grid gap-3 md:grid-cols-2">
        {home.briefs.map((b) => (
          <BriefCard
            key={b.BRIEF_ID}
            brief={b}
            selected={pick === b.BRIEF_ID}
            footer={<Button size="sm" variant={pick === b.BRIEF_ID ? "default" : "outline"} disabled={busy} onClick={() => { setPick(b.BRIEF_ID); void save({ briefId: b.BRIEF_ID }) }}>{pick === b.BRIEF_ID ? "Our brief" : "Choose this brief"}</Button>}
          />
        ))}
      </div>
      <form className="space-y-2 rounded-lg border p-4" onSubmit={(e) => { e.preventDefault(); void save({ title: own.title, summary: own.summary }) }}>
        <p className="text-sm font-semibold">Or write your own</p>
        <div className="space-y-1"><Label>Title</Label><Field value={own.title} onChange={(e) => setOwn({ ...own, title: e.target.value })} maxLength={120} required /></div>
        <div className="space-y-1"><Label hint="(who has the problem, and what you will build)">Summary</Label><Area value={own.summary} onChange={(e) => setOwn({ ...own, summary: e.target.value })} maxLength={1500} required /></div>
        <Button type="submit" disabled={busy}>Use our own brief</Button>
      </form>
      <Status busy={busy} error={error} done={done} />
    </div>
  )
}

function Profile({ me, onDone }: { me: Home["roster"][number] | undefined; onDone: () => void }) {
  const [f, setF] = useState({ skills: me?.SKILLS ?? "", superpower: me?.SUPERPOWER ?? "", rolePref: me?.ROLE_PREF ?? "", about: "" })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState<string | null>(null)
  async function save(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true); setError(null); setDone(null)
    try {
      await postJson("/api/hackathon/profile", f)
      setDone("Saved. Your mentor can use this to suggest who takes what.")
      onDone()
    } catch (err) {
      setError(errorText(err))
    } finally {
      setBusy(false)
    }
  }
  return (
    <form className="grid gap-2 sm:grid-cols-2" onSubmit={save}>
      <div className="space-y-1"><Label hint="(SQL, Python, fraud rules, design...)">What you bring</Label><Field value={f.skills} onChange={(e) => setF({ ...f, skills: e.target.value })} maxLength={300} /></div>
      <div className="space-y-1"><Label>Your superpower</Label><Field value={f.superpower} onChange={(e) => setF({ ...f, superpower: e.target.value })} maxLength={300} /></div>
      <div className="space-y-1"><Label hint="(planner, data wrangler, agent builder, app builder, presenter)">Role you would like</Label><Field value={f.rolePref} onChange={(e) => setF({ ...f, rolePref: e.target.value })} maxLength={100} /></div>
      <div className="space-y-1"><Label hint="(optional)">Anything else</Label><Field value={f.about} onChange={(e) => setF({ ...f, about: e.target.value })} maxLength={500} /></div>
      <div className="sm:col-span-2"><Button type="submit" disabled={busy}>Share with my team</Button></div>
      <div className="sm:col-span-2"><Status busy={busy} error={error} done={done} /></div>
    </form>
  )
}

type Added = { username: string; password: string | null; status: string; message: string }

function AddMembers({ onDone }: { onDone: () => void }) {
  const [p, setP] = useState({ first_name: "", last_name: "", email: "" })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [added, setAdded] = useState<Added[]>([])
  async function add(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true); setError(null)
    try {
      const r = await postJson<{ results: Added[] }>("/api/hackathon/members", { people: [p] })
      setAdded(r.results ?? [])
      setP({ first_name: "", last_name: "", email: "" })
      onDone()
    } catch (err) {
      setError(errorText(err))
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="space-y-2">
      <form className="grid gap-2 sm:grid-cols-4" onSubmit={add}>
        <Field required placeholder="First name" value={p.first_name} onChange={(e) => setP({ ...p, first_name: e.target.value })} />
        <Field placeholder="Last name" value={p.last_name} onChange={(e) => setP({ ...p, last_name: e.target.value })} />
        <Field required type="email" placeholder="Work email" value={p.email} onChange={(e) => setP({ ...p, email: e.target.value })} />
        <Button type="submit" disabled={busy}><UserPlus className="h-4 w-4" aria-hidden />Add to my team</Button>
      </form>
      <Status busy={busy} error={error} />
      {added.map((a) => (
        <Notice key={a.username} tone={a.status === "failed" || a.status === "skipped" ? "error" : "info"}>
          <span className="font-mono">{a.username}</span>: {a.message}
          {a.password && <> One-time password <span className="rounded bg-muted px-1 font-mono">{a.password}</span>. Copy it now: it is never shown again, and they must change it at first sign-in.</>}
        </Notice>
      ))}
    </div>
  )
}

function Submission({ home, closed, onDone }: { home: Home; closed: boolean; onDone: () => void }) {
  const s = home.submission
  const [f, setF] = useState({ title: s?.TITLE ?? "", summary: s?.SUMMARY ?? "", demoUrl: s?.DEMO_URL ?? "", link: s?.LINK ?? "" })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState<string | null>(null)
  async function save(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true); setError(null); setDone(null)
    try {
      await postJson("/api/hackathon/submission", f)
      setDone("Submitted. You can change it until the deadline.")
      onDone()
    } catch (err) {
      setError(errorText(err))
    } finally {
      setBusy(false)
    }
  }
  return (
    <form className="space-y-2" onSubmit={save}>
      <div className="space-y-1"><Label>Project name</Label><Field required value={f.title} maxLength={120} onChange={(e) => setF({ ...f, title: e.target.value })} /></div>
      <div className="space-y-1"><Label hint="(what it does, who it is for, what it proves)">Summary</Label><Area required value={f.summary} maxLength={2000} onChange={(e) => setF({ ...f, summary: e.target.value })} /></div>
      <div className="grid gap-2 sm:grid-cols-2">
        <div className="space-y-1"><Label hint="(optional, https://)">Demo link</Label><Field value={f.demoUrl} onChange={(e) => setF({ ...f, demoUrl: e.target.value })} placeholder="https://" /></div>
        <div className="space-y-1"><Label hint="(optional, https://)">Code or app link</Label><Field value={f.link} onChange={(e) => setF({ ...f, link: e.target.value })} placeholder="https://" /></div>
      </div>
      <Button type="submit" disabled={busy || closed}>{s ? "Update our submission" : "Submit our project"}</Button>
      {closed && <p className="text-sm text-muted-foreground">Submissions are closed.</p>}
      <Status busy={busy} error={error} done={done} />
    </form>
  )
}

/** The hackathon team home: brief, team and skills, mentor, submission, export and (when released) the leaderboard. */
export function HackHome() {
  const qc = useQueryClient()
  const q = useQuery<Home>({
    queryKey: ["hack-team"],
    queryFn: async () => {
      const r = await fetch("/api/hackathon/team")
      if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error ?? "Failed to load your team")
      return r.json()
    },
    refetchInterval: 60_000,
  })
  const refresh = () => qc.invalidateQueries({ queryKey: ["hack-team"] })
  const router = useRouter()
  // a judge has no team: take them straight to their score sheet
  const judgeOnly = !!q.data?.me?.IS_JUDGE && !q.data.me.TEAM_KEY
  useEffect(() => { if (judgeOnly) router.replace("/hackathon/judging") }, [judgeOnly, router])
  if (q.isLoading || judgeOnly) return <p className="text-sm text-muted-foreground">Loading your team...</p>
  if (q.error) return <Notice tone="error">{errorText(q.error)}</Notice>
  const home = q.data!
  const { me, team } = home

  if (!me?.TEAM_KEY || !team) {
    return (
      <div className="space-y-4">
        <Notice tone="info">
          {me?.IS_JUDGE ? <>You are a judge. <Link href="/hackathon/judging" className="font-semibold text-primary hover:underline">Go to the judging area</Link>.</> : home.admin || home.helper
            ? <>You are not on a team. As a facilitator, set up teams and judging in <Link href="/facilitator/hackathon" className="font-semibold text-primary hover:underline">Facilitator &gt; Hackathon</Link>.</>
            : "You are not on a team yet. Ask your facilitator to add you to one."}
        </Notice>
        <Link href="/hackathon/ideas" className="inline-flex items-center gap-1 text-sm font-semibold text-primary hover:underline">Browse the briefs for ideas <ArrowRight className="h-4 w-4" aria-hidden /></Link>
      </div>
    )
  }

  const deadline = home.settings.SUBMISSION_DEADLINE
  const closed = home.settings.SUBMISSIONS_OPEN === "FALSE"
  const modules = modulesOf({ SUGGESTED_MODULES: team.SUGGESTED_MODULES })
  const mine = home.roster.find((r) => r.USER_NAME === me.USER_NAME)
  const passes = Object.fromEntries(home.progress.map((p) => [p.USER_NAME, p.CHECKS_PASSED]))

  return (
    <div className="space-y-6">
      <Card className="overflow-hidden">
        <div className="bg-[var(--sf-mid-blue)] px-6 py-6 text-white sm:px-8">
          <p className="font-heading text-xs font-extrabold uppercase tracking-widest text-[var(--sf-star-blue)]">Your team</p>
          <h2 className="mt-1 text-2xl">{team.TEAM_NAME}</h2>
          <p className="mt-2 max-w-3xl text-sm text-white/90">{team.BRIEF_TITLE ? <>Your brief: <strong>{team.BRIEF_TITLE}</strong></> : "You have not chosen a brief yet. Pick one below, or write your own."}</p>
          <p className="mt-2 max-w-3xl text-xs text-white/80">
            Build together in <span className="font-mono">{team.TEAM_DB}</span>: run <span className="font-mono">USE ROLE {team.TEAM_ROLE};</span> so teammates can use what you create.
            {deadline && <> Submissions close {deadline} UTC.</>}
          </p>
        </div>
      </Card>

      <Card>
        <CardHeader>
          <SectionTitle icon={Lightbulb}>Your brief</SectionTitle>
          <CardDescription>
            {me.IS_LEADER ? "As team leader you choose the brief. Your mentor is updated straight away." : "Your team leader chooses the brief."}{" "}
            <Link href="/hackathon/ideas" className="font-semibold text-primary hover:underline">Browse all briefs</Link>
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {team.BRIEF_SUMMARY && <p className="text-sm leading-relaxed">{team.BRIEF_SUMMARY}</p>}
          {modules.length > 0 && (
            <div className="rounded-lg border border-primary/30 bg-primary/5 p-4">
              <p className="flex items-center gap-2 text-sm font-semibold"><Rocket className="h-4 w-4 text-primary" aria-hidden />Starter kit</p>
              <p className="mt-1 text-sm">These modules give you the foundations for this brief. Open one and press <strong>Fast-forward</strong> to get what it builds without doing it by hand.</p>
              <p className="mt-2 flex flex-wrap gap-2">{modules.map((m) => <Link key={m} href={`/module/${m}`} className="rounded-full border bg-background px-3 py-1 font-mono text-xs hover:bg-muted">{m}</Link>)}</p>
            </div>
          )}
          {me.IS_LEADER && (team.BRIEF_TITLE ? (
            <details className="group rounded-lg border p-4">
              <summary className="cursor-pointer text-sm font-semibold text-primary">Change our brief</summary>
              <div className="mt-4"><BriefPicker home={home} onDone={refresh} /></div>
            </details>
          ) : <BriefPicker home={home} onDone={refresh} />)}
        </CardContent>
      </Card>

      <HackMentor teamName={team.TEAM_NAME} />

      <Card>
        <CardHeader>
          <SectionTitle icon={Users}>Your team</SectionTitle>
          <CardDescription>What each of you shared with your mentor, and how far each has got in the lab.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <ul className="divide-y rounded-md border text-sm">
            {home.roster.map((r) => (
              <li key={r.USER_NAME} className="flex flex-wrap items-center gap-x-3 gap-y-1 p-3">
                <span className="font-semibold">{r.FULL_NAME || r.USER_NAME}</span>
                {r.IS_LEADER && <Badge variant="secondary"><Crown className="mr-1 h-3 w-3" aria-hidden />Leader</Badge>}
                <span className="text-muted-foreground">{[r.SKILLS, r.ROLE_PREF].filter(Boolean).join(" | ") || "Nothing shared yet"}</span>
                <span className="ml-auto text-xs text-muted-foreground">{passes[r.USER_NAME] ?? 0} lab checks passed</span>
              </li>
            ))}
          </ul>
          <div>
            <p className="mb-2 text-sm font-semibold">About you</p>
            <Profile me={mine} onDone={refresh} />
          </div>
          {me.IS_LEADER && (
            <div>
              <p className="mb-2 text-sm font-semibold">Add someone to your team</p>
              <AddMembers onDone={refresh} />
            </div>
          )}
        </CardContent>
      </Card>

      {home.objects.length > 0 && (
        <Card>
          <CardHeader>
            <SectionTitle icon={Rocket}>What you have built</SectionTitle>
            <CardDescription>Everything in {team.TEAM_DB} as at your last question to the mentor. It is also what judges can look at.</CardDescription>
          </CardHeader>
          <CardContent>
            <ul className="grid gap-1 text-sm sm:grid-cols-2">
              {home.objects.map((o) => (
                <li key={`${o.SCHEMA_NAME}.${o.OBJECT_NAME}`} className="flex items-center gap-2"><Badge variant="outline">{o.OBJECT_TYPE}</Badge><span className="font-mono text-xs">{o.SCHEMA_NAME}.{o.OBJECT_NAME}</span></li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <SectionTitle icon={Trophy}>Submit your project</SectionTitle>
          <CardDescription>Any team member can submit. Judges score what you submit and what they can see in {team.TEAM_DB}.</CardDescription>
        </CardHeader>
        <CardContent><Submission home={home} closed={closed} onDone={refresh} /></CardContent>
      </Card>

      <HackExport teamKey={me.TEAM_KEY} exports={home.exports} onDone={refresh} />

      {home.leaderboard.length > 0 && (
        <Card>
          <CardHeader><SectionTitle icon={Trophy}>Leaderboard</SectionTitle></CardHeader>
          <CardContent>
            <ol className="space-y-1 text-sm">
              {home.leaderboard.map((l) => (
                <li key={l.TEAM_NAME} className="flex items-center gap-3"><span className="w-6 text-right font-semibold">{l.POSITION}</span><span>{l.TEAM_NAME}</span><span className="ml-auto font-mono">{l.SCORE_OUT_OF_100}</span></li>
              ))}
            </ol>
          </CardContent>
        </Card>
      )}
    </div>
  )
}
