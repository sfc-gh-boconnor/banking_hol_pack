"use client"

import { useState } from "react"
import Link from "next/link"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { Download, ExternalLink, RefreshCw, Trash2 } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { postJson } from "@/components/lab/use-lab-mode"
import { Area, Field, Label, Notice, Status, errorText } from "@/components/lab/hack-ui"

type State = {
  flavour: "LAB" | "HACKATHON"
  mode: "SINGLE" | "MULTI" | null
  settings: Record<string, string>
  criteria: { CRITERION: string; LABEL: string; DESCRIPTION: string | null; MAX_SCORE: number; WEIGHT: number; ACTIVE: boolean; ORDER_NO: number }[]
  briefs: { BRIEF_ID: string; TITLE: string; TRACK: string | null; DIFFICULTY: string | null; ACTIVE: boolean }[]
  teams: { TEAM_KEY: string; TEAM_NAME: string; TEAM_DB: string; BRIEF_TITLE: string | null; MENTOR_AGENT: string | null; MEMBERS: number; LEADER: string | null; SUBMITTED: boolean; OBJECTS: number }[]
  judges: { USER_NAME: string; FIRST_NAME: string | null; LAST_NAME: string | null; TEAMS_SCORED: number }[]
  assignments: { JUDGE: string; TEAM_KEY: string }[]
  notes: { NOTE_ID: string; BRIEF_ID: string | null; TOPIC: string; NOTE: string }[]
  leaderboard: { POSITION: number; TEAM_NAME: string; SCORE_OUT_OF_100: number; CRITERIA_SCORED: number; CRITERIA_TOTAL: number }[]
}

type Person = { username?: string; password?: string | null; status: string; message: string; team?: string; leader?: boolean; judge?: boolean }

const ROLE_HELP = "first name, last name, email, team, role (leader, judge or blank)"

function parsePeople(text: string) {
  return text.split("\n").map((l) => l.trim()).filter(Boolean).map((l) => {
    const [first_name = "", last_name = "", email = "", team = "", role = ""] = l.split(",").map((x) => x.trim())
    const r = role.toLowerCase()
    return { first_name, last_name, email, team, leader: r === "leader", judge: r === "judge" }
  })
}

/** Facilitator > Hackathon: switch the lab into hackathon mode, add teams and judges, and configure judging, briefs and the mentors. */
export function HackAdmin() {
  const qc = useQueryClient()
  const q = useQuery<State>({
    queryKey: ["hack-admin"],
    queryFn: async () => {
      const r = await fetch("/api/hackathon/config")
      if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error ?? "Failed to load")
      return r.json()
    },
    refetchInterval: 30_000,
  })
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [note, setNote] = useState<string | null>(null)
  const [people, setPeople] = useState("")
  const [added, setAdded] = useState<Person[]>([])
  const [crit, setCrit] = useState({ criterion: "", label: "", description: "", maxScore: "10", weight: "1" })
  const [brief, setBrief] = useState({ briefId: "", title: "", pitch: "", track: "", persona: "", suggestedModules: "" })
  const [newNote, setNewNote] = useState({ topic: "", note: "" })
  const [resetList, setResetList] = useState<string[] | null>(null)

  async function act(action: string, body: object = {}, label = action) {
    setBusy(label); setError(null); setNote(null)
    try {
      const r = await postJson<any>("/api/hackathon/config", { action, ...body })
      await qc.invalidateQueries({ queryKey: ["hack-admin"] })
      return r
    } catch (e) {
      setError(errorText(e))
      return null
    } finally {
      setBusy(null)
    }
  }

  async function exportTeam(teamKey: string) {
    setBusy(`export-${teamKey}`); setError(null)
    try {
      const r = await postJson<{ export_id: string }>("/api/hackathon/export", { team: teamKey, targetDb: `${teamKey.slice(0, 30)}_HACK`, sourceDb: "BANKING_HOL", includeData: true })
      window.location.assign(`/api/hackathon/export?id=${encodeURIComponent(r.export_id)}`)
    } catch (e) {
      setError(errorText(e))
    } finally {
      setBusy(null)
    }
  }

  if (q.isLoading) return <p className="text-sm text-muted-foreground">Loading...</p>
  if (q.error) return <Notice tone="error">{errorText(q.error)}</Notice>
  const s = q.data!
  const on = s.flavour === "HACKATHON"
  const setting = (k: string) => s.settings[k] ?? ""
  const toggle = (k: string, label: string, help?: string) => (
    <label key={k} className="flex items-start gap-3 rounded-md border p-3 text-sm">
      <input type="checkbox" className="mt-1" checked={setting(k) === "TRUE"} disabled={!!busy} onChange={(e) => act("setting", { key: k, value: e.target.checked ? "TRUE" : "FALSE" }, k)} />
      <span><span className="font-semibold">{label}</span>{help && <span className="block text-xs text-muted-foreground">{help}</span>}</span>
    </label>
  )

  return (
    <div className="space-y-6">
      {error && <Notice tone="error">{error}</Notice>}
      {note && <Notice tone="info">{note}</Notice>}

      <Card>
        <CardHeader>
          <CardTitle>Hackathon mode {on ? <Badge variant="success">On</Badge> : <Badge variant="outline">Off</Badge>}</CardTitle>
          <CardDescription>
            The same lab and banking data, run as a team event: teams with shared databases and their own AI mentor, a library of briefs, judges and a leaderboard.
            It needs the multi-user lab{s.mode === "MULTI" ? " (on)" : ", which is not on yet: choose multi-user in Facilitator > Admin first"}.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Button disabled={!!busy || (!on && s.mode !== "MULTI")} variant={on ? "outline" : "default"} onClick={() => act("flavour", { flavour: on ? "LAB" : "HACKATHON" })}>
            {on ? "Switch back to the standard lab" : "Switch to hackathon mode"}
          </Button>
          <p className="mt-2 text-xs text-muted-foreground">Switching off keeps teams, scores and submissions; it only hides the Hackathon area. The reset below clears them.</p>
        </CardContent>
      </Card>

      {on && (
        <>
          <Card>
            <CardHeader>
              <CardTitle>Teams and judges</CardTitle>
              <CardDescription>One person per line: {ROLE_HELP}. A team is made the first time its name appears, with a shared database, a role and a mentor agent. Judges need no team.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <Area value={people} onChange={(e) => setPeople(e.target.value)} placeholder={"Hana,Lead,hana@example.com,Blue Herons,leader\nOmar,Member,omar@example.com,Blue Herons\nJoan,Judge,joan@example.com,,judge"} className="min-h-32 font-mono text-xs" />
              <Button disabled={!!busy || !people.trim()} onClick={async () => { const r = await act("teams", { rows: parsePeople(people) }, "teams"); if (r) { setAdded(r.results ?? []); setPeople(""); setNote("Done. Copy each one-time password now: it is never shown again.") } }}>
                {busy === "teams" ? "Creating teams, users and mentors..." : "Create"}
              </Button>
              {added.length > 0 && (
                <div className="overflow-x-auto rounded-md border">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-muted/50"><tr><th className="p-2">User</th><th className="p-2">Team</th><th className="p-2">One-time password</th><th className="p-2">Result</th></tr></thead>
                    <tbody>{added.map((a, i) => <tr key={i} className="border-t"><td className="p-2 font-mono">{a.username}</td><td className="p-2">{a.judge ? "Judge" : a.team}{a.leader ? " (leader)" : ""}</td><td className="p-2 font-mono">{a.password ?? "unchanged"}</td><td className="p-2">{a.message}</td></tr>)}</tbody>
                  </table>
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Teams</CardTitle>
              <CardDescription>Each team has its own mentor agent. Refresh a mentor after changing the notes or briefs. Export gives a team (or you) a zip of what it built.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="flex flex-wrap gap-2">
                <Button size="sm" variant="outline" disabled={!!busy} onClick={() => act("refreshObjects", {}, "refreshObjects")}><RefreshCw className="h-4 w-4" aria-hidden />Refresh what teams built</Button>
                <Button size="sm" variant="outline" disabled={!!busy} onClick={async () => { const r = await act("syncJudges", {}, "sync"); if (r) setNote(`Judges can read ${r.databases?.length ?? 0} team databases.`) }}>Give judges access to every team</Button>
              </div>
              {s.teams.length === 0 ? <p className="text-sm text-muted-foreground">No teams yet.</p> : (
                <div className="overflow-x-auto rounded-md border">
                  <table className="w-full text-left text-sm">
                    <thead className="bg-muted/50 text-xs"><tr><th className="p-2">Team</th><th className="p-2">Leader</th><th className="p-2">People</th><th className="p-2">Brief</th><th className="p-2">Built</th><th className="p-2">Submitted</th><th className="p-2" /></tr></thead>
                    <tbody>
                      {s.teams.map((t) => (
                        <tr key={t.TEAM_KEY} className="border-t align-top">
                          <td className="p-2 font-semibold">{t.TEAM_NAME}<span className="block font-mono text-[11px] font-normal text-muted-foreground">{t.TEAM_DB}</span></td>
                          <td className="p-2 font-mono text-xs">{t.LEADER ?? "none"}</td>
                          <td className="p-2">{t.MEMBERS}</td>
                          <td className="p-2">{t.BRIEF_TITLE ?? <span className="text-muted-foreground">not chosen</span>}</td>
                          <td className="p-2">{t.OBJECTS} objects</td>
                          <td className="p-2">{t.SUBMITTED ? <Badge variant="success">Yes</Badge> : <Badge variant="outline">No</Badge>}</td>
                          <td className="space-x-1 whitespace-nowrap p-2">
                            <Button size="sm" variant="outline" disabled={!!busy} onClick={() => act("mentor", { team: t.TEAM_KEY }, `mentor-${t.TEAM_KEY}`)}>Refresh mentor</Button>
                            <Button size="sm" variant="outline" disabled={!!busy} onClick={() => exportTeam(t.TEAM_KEY)}><Download className="h-4 w-4" aria-hidden />{busy === `export-${t.TEAM_KEY}` ? "Building..." : "Export"}</Button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle>Judging</CardTitle><CardDescription>What judges score, how it counts, and what teams see. Changes apply straight away.</CardDescription></CardHeader>
            <CardContent className="space-y-5">
              <div className="grid gap-2 md:grid-cols-2">
                {toggle("SUBMISSIONS_OPEN", "Submissions are open", "Switch off to close submissions for everyone.")}
                {toggle("LEADERBOARD_VISIBLE", "Show the leaderboard to teams", "Judges, helpers and you always see it.")}
                {toggle("BLIND_JUDGING", "Blind judging", "Judges see team names but not who is on each team.")}
                {toggle("SHOW_JUDGE_COMMENTS", "Show judges' comments to teams", "Only once the leaderboard is released.")}
                {toggle("MENTOR_SEES_OTHER_TEAMS", "Mentors know what other teams chose", "Brief and track only. Never code, scores or members.")}
                <label className="rounded-md border p-3 text-sm"><span className="font-semibold">Judges see</span>
                  <select className="mt-1 block h-9 w-full rounded-md border bg-background px-2 text-sm" value={setting("SCORES_VISIBLE_TO_JUDGES") || "OWN"} disabled={!!busy} onChange={(e) => act("setting", { key: "SCORES_VISIBLE_TO_JUDGES", value: e.target.value }, "scoresVisible")}>
                    <option value="OWN">only their own scores</option><option value="ALL">every judge's scores</option>
                  </select></label>
                <div className="rounded-md border p-3 text-sm"><Label hint="(UTC, for example 2026-12-10 16:00; empty for none)">Submission deadline</Label>
                  <Field defaultValue={setting("SUBMISSION_DEADLINE")} key={setting("SUBMISSION_DEADLINE")} placeholder="2026-12-10 16:00" onBlur={(e) => { if (e.target.value !== setting("SUBMISSION_DEADLINE")) void act("setting", { key: "SUBMISSION_DEADLINE", value: e.target.value }, "deadline") }} /></div>
                <div className="rounded-md border p-3 text-sm"><Label hint="(most people on a team)">Team size limit</Label>
                  <Field type="number" min={1} max={50} defaultValue={setting("TEAM_MAX_SIZE")} key={setting("TEAM_MAX_SIZE")} onBlur={(e) => { if (e.target.value !== setting("TEAM_MAX_SIZE")) void act("setting", { key: "TEAM_MAX_SIZE", value: e.target.value }, "size") }} /></div>
              </div>

              <div>
                <p className="mb-2 text-sm font-semibold">Criteria</p>
                <div className="overflow-x-auto rounded-md border">
                  <table className="w-full text-left text-sm">
                    <thead className="bg-muted/50 text-xs"><tr><th className="p-2">Criterion</th><th className="p-2">Out of</th><th className="p-2">Weight</th><th className="p-2">In use</th></tr></thead>
                    <tbody>
                      {s.criteria.map((c) => (
                        <tr key={c.CRITERION} className="border-t align-top">
                          <td className="p-2"><span className="font-semibold">{c.LABEL}</span><span className="block text-xs text-muted-foreground">{c.DESCRIPTION}</span></td>
                          <td className="p-2">{c.MAX_SCORE}</td><td className="p-2">{c.WEIGHT}</td>
                          <td className="p-2"><input type="checkbox" aria-label={`${c.LABEL} in use`} checked={c.ACTIVE} disabled={!!busy} onChange={(e) => act("criterion", { criterion: c.CRITERION, label: c.LABEL, description: c.DESCRIPTION ?? "", maxScore: c.MAX_SCORE, weight: c.WEIGHT, active: e.target.checked, orderNo: c.ORDER_NO }, "crit")} /></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <form className="mt-3 grid gap-2 md:grid-cols-6" onSubmit={async (e) => { e.preventDefault(); const r = await act("criterion", { ...crit, maxScore: Number(crit.maxScore), weight: Number(crit.weight), orderNo: s.criteria.length + 1 }, "crit"); if (r) setCrit({ criterion: "", label: "", description: "", maxScore: "10", weight: "1" }) }}>
                  <Field required placeholder="CODE" pattern="[A-Za-z0-9_]{2,40}" value={crit.criterion} onChange={(e) => setCrit({ ...crit, criterion: e.target.value })} aria-label="Criterion code" />
                  <Field required placeholder="Name" value={crit.label} onChange={(e) => setCrit({ ...crit, label: e.target.value })} aria-label="Criterion name" className="md:col-span-2" />
                  <Field placeholder="What judges look for" value={crit.description} onChange={(e) => setCrit({ ...crit, description: e.target.value })} aria-label="Description" className="md:col-span-2" />
                  <div className="flex gap-2"><Field type="number" min={1} max={100} value={crit.maxScore} onChange={(e) => setCrit({ ...crit, maxScore: e.target.value })} aria-label="Out of" title="Out of" /><Field type="number" min={0} max={10} step="0.5" value={crit.weight} onChange={(e) => setCrit({ ...crit, weight: e.target.value })} aria-label="Weight" title="Weight" /></div>
                  <div className="md:col-span-6"><Button type="submit" size="sm" disabled={!!busy}>Add or update a criterion</Button> <span className="text-xs text-muted-foreground">An existing code is updated. Criteria are switched off, not deleted, so past scores stay.</span></div>
                </form>
              </div>

              {s.judges.length > 0 && (
                <div>
                  <p className="mb-1 text-sm font-semibold">Judges</p>
                  <p className="mb-2 text-xs text-muted-foreground">Tick the teams a judge should score. A judge with no ticks scores every team.</p>
                  <div className="space-y-2">
                    {s.judges.map((j) => (
                      <div key={j.USER_NAME} className="rounded-md border p-3 text-sm">
                        <p className="font-semibold">{[j.FIRST_NAME, j.LAST_NAME].filter(Boolean).join(" ") || j.USER_NAME} <span className="text-xs font-normal text-muted-foreground">scored {j.TEAMS_SCORED} team{j.TEAMS_SCORED === 1 ? "" : "s"}</span></p>
                        <div className="mt-1 flex flex-wrap gap-3">
                          {s.teams.map((t) => (
                            <label key={t.TEAM_KEY} className="flex items-center gap-1 text-xs"><input type="checkbox" checked={s.assignments.some((a) => a.JUDGE === j.USER_NAME && a.TEAM_KEY === t.TEAM_KEY)} disabled={!!busy} onChange={(e) => act("assign", { judge: j.USER_NAME, teamKey: t.TEAM_KEY, on: e.target.checked }, "assign")} />{t.TEAM_NAME}</label>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {s.leaderboard.length > 0 && (
                <div>
                  <p className="mb-2 text-sm font-semibold">Leaderboard (you always see it)</p>
                  <ol className="space-y-1 text-sm">{s.leaderboard.map((l) => <li key={l.TEAM_NAME} className="flex gap-3"><span className="w-6 text-right font-semibold">{l.POSITION}</span><span>{l.TEAM_NAME}</span><span className="text-xs text-muted-foreground">{l.CRITERIA_SCORED} of {l.CRITERIA_TOTAL} criteria</span><span className="ml-auto font-mono">{l.SCORE_OUT_OF_100}</span></li>)}</ol>
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle>Briefs</CardTitle><CardDescription>The library teams choose from or browse for ideas. <Link href="/hackathon/ideas" className="inline-flex items-center gap-1 font-semibold text-primary hover:underline">See how teams see it <ExternalLink className="h-3 w-3" aria-hidden /></Link></CardDescription></CardHeader>
            <CardContent className="space-y-4">
              <ul className="divide-y rounded-md border text-sm">
                {s.briefs.map((b) => (
                  <li key={b.BRIEF_ID} className="flex items-center gap-3 p-2">
                    <input type="checkbox" aria-label={`${b.TITLE} is offered`} checked={b.ACTIVE} disabled={!!busy} onChange={(e) => act("briefActive", { briefId: b.BRIEF_ID, active: e.target.checked }, "briefActive")} />
                    <span className="font-semibold">{b.TITLE}</span><span className="text-xs text-muted-foreground">{b.TRACK} {b.DIFFICULTY ? `| ${b.DIFFICULTY}` : ""}</span>
                  </li>
                ))}
              </ul>
              <form className="grid gap-2 md:grid-cols-2" onSubmit={async (e) => { e.preventDefault(); const r = await act("brief", brief, "brief"); if (r) setBrief({ briefId: "", title: "", pitch: "", track: "", persona: "", suggestedModules: "" }) }}>
                <Field required placeholder="CODE, for example CARDS" pattern="[A-Za-z0-9_]{2,40}" value={brief.briefId} onChange={(e) => setBrief({ ...brief, briefId: e.target.value })} aria-label="Brief code" />
                <Field required placeholder="Title" value={brief.title} onChange={(e) => setBrief({ ...brief, title: e.target.value })} aria-label="Brief title" />
                <Field placeholder="Track (for example Retail)" value={brief.track} onChange={(e) => setBrief({ ...brief, track: e.target.value })} aria-label="Track" />
                <Field placeholder="Who has the problem" value={brief.persona} onChange={(e) => setBrief({ ...brief, persona: e.target.value })} aria-label="Persona" />
                <Area required placeholder="The problem and what a team could build" value={brief.pitch} onChange={(e) => setBrief({ ...brief, pitch: e.target.value })} className="md:col-span-2" aria-label="Pitch" />
                <Field placeholder="Starter modules, for example DA2,AI1" value={brief.suggestedModules} onChange={(e) => setBrief({ ...brief, suggestedModules: e.target.value })} aria-label="Starter modules" className="md:col-span-2" />
                <div className="md:col-span-2"><Button type="submit" size="sm" disabled={!!busy}>Add or update a brief</Button></div>
              </form>
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle>Mentor notes</CardTitle><CardDescription>House rules and hints every team's mentor knows. Mentors read these when asked, so there is nothing to refresh.</CardDescription></CardHeader>
            <CardContent className="space-y-3">
              <ul className="divide-y rounded-md border text-sm">
                {s.notes.map((n) => (
                  <li key={n.NOTE_ID} className="flex items-start gap-3 p-2"><span className="flex-1"><span className="font-semibold">{n.TOPIC}</span> <span className="text-muted-foreground">{n.NOTE}</span></span>
                    <Button size="sm" variant="ghost" aria-label={`Delete note ${n.TOPIC}`} disabled={!!busy} onClick={() => act("deleteNote", { noteId: n.NOTE_ID }, "note")}><Trash2 className="h-4 w-4" aria-hidden /></Button></li>
                ))}
              </ul>
              <form className="grid gap-2 md:grid-cols-[12rem_1fr_auto]" onSubmit={async (e) => { e.preventDefault(); const r = await act("note", newNote, "note"); if (r) setNewNote({ topic: "", note: "" }) }}>
                <Field required placeholder="Topic" value={newNote.topic} onChange={(e) => setNewNote({ ...newNote, topic: e.target.value })} aria-label="Note topic" />
                <Field required placeholder="What mentors should tell teams" value={newNote.note} onChange={(e) => setNewNote({ ...newNote, note: e.target.value })} aria-label="Note" />
                <Button type="submit" size="sm" disabled={!!busy}>Add note</Button>
              </form>
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle>Start again</CardTitle><CardDescription>Clears teams, team databases, mentor agents, scores, submissions and exports. People and their personal databases stay (reset those in Facilitator &gt; Admin).</CardDescription></CardHeader>
            <CardContent className="space-y-3">
              <Button variant="outline" disabled={!!busy} onClick={async () => { const r = await act("reset", { dryRun: true }, "reset"); if (r) setResetList(r.steps ?? []) }}>List what would be removed</Button>
              {resetList && (
                <div className="space-y-2">
                  <pre className="max-h-48 overflow-auto rounded-md border bg-muted/30 p-2 text-xs">{resetList.join("\n") || "Nothing to remove"}</pre>
                  <Button variant="destructive" disabled={!!busy || !resetList.length} onClick={async () => { if (window.confirm("Remove all hackathon teams, scores and submissions? This cannot be undone.")) { const r = await act("reset", { dryRun: false }, "reset"); if (r) { setResetList(null); setNote("Cleared.") } } }}>Remove them for good</Button>
                </div>
              )}
            </CardContent>
          </Card>
        </>
      )}
      <Status busy={!!busy} />
    </div>
  )
}
