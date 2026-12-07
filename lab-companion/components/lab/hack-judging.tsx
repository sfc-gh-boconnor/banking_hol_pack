"use client"

import { useEffect, useMemo, useState } from "react"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { Check, ChevronDown, ExternalLink } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { postJson } from "@/components/lab/use-lab-mode"
import { Area, Notice, Status, errorText } from "@/components/lab/hack-ui"
import { weightedScore, type Criterion } from "@/lib/hackathon-score"
import { cn } from "@/lib/utils"

type Data = {
  me: { USER_NAME: string; IS_JUDGE: boolean } | null
  canScore: boolean
  teams: { TEAM_KEY: string; TEAM_NAME: string; BRIEF_TITLE: string | null; BRIEF_SUMMARY: string | null; MEMBERS: number }[]
  submissions: { TEAM_KEY: string; TITLE: string; SUMMARY: string; DEMO_URL: string | null; LINK: string | null }[]
  criteria: Criterion[]
  scores: { TEAM_KEY: string; CRITERION: string; SCORE: number; COMMENT: string | null; JUDGE: string }[]
  leaderboard: { POSITION: number; TEAM_NAME: string; SCORE_OUT_OF_100: number; CRITERIA_SCORED: number; CRITERIA_TOTAL: number; JUDGES: number }[]
  objects: { TEAM_KEY: string; OBJECT_TYPE: string; SCHEMA_NAME: string; OBJECT_NAME: string }[]
  settings: Record<string, string>
}

/** Tap a number: one row of buttons per criterion, 0 to the criterion's maximum. */
function ScoreButtons({ max, value, onPick, label }: { max: number; value: number | undefined; onPick: (n: number) => void; label: string }) {
  const steps = Array.from({ length: Math.floor(max) + 1 }, (_, i) => i)
  return (
    <div role="radiogroup" aria-label={label} className="flex flex-wrap gap-1.5">
      {steps.map((n) => (
        <button
          key={n}
          type="button"
          role="radio"
          aria-checked={value === n}
          onClick={() => onPick(n)}
          className={cn(
            "h-10 w-10 rounded-full border text-sm font-semibold transition-colors",
            value === n ? "border-primary bg-primary text-primary-foreground" : "bg-background hover:bg-muted",
          )}
        >
          {n}
        </button>
      ))}
    </div>
  )
}

function Scorecard({ data, teamKey, onSaved }: { data: Data; teamKey: string; onSaved: () => void }) {
  const mine = useMemo(() => data.scores.filter((s) => s.TEAM_KEY === teamKey && s.JUDGE === data.me?.USER_NAME), [data, teamKey])
  const [vals, setVals] = useState<Record<string, number>>({})
  const [comments, setComments] = useState<Record<string, string>>({})
  const [open, setOpen] = useState<Record<string, boolean>>({})
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState<string | null>(null)

  // load this team's saved scores whenever the judge moves to another team
  useEffect(() => {
    setVals(Object.fromEntries(mine.map((s) => [s.CRITERION, s.SCORE])))
    setComments(Object.fromEntries(mine.map((s) => [s.CRITERION, s.COMMENT ?? ""])))
    setOpen({})
    setError(null)
    setDone(null)
  }, [teamKey, mine])

  const total = weightedScore(data.criteria, Object.entries(vals).map(([CRITERION, SCORE]) => ({ CRITERION, SCORE })))
  const complete = data.criteria.every((c) => vals[c.CRITERION] != null)

  async function save() {
    setBusy(true); setError(null); setDone(null)
    try {
      const scores = data.criteria.filter((c) => vals[c.CRITERION] != null).map((c) => ({ criterion: c.CRITERION, score: vals[c.CRITERION], comment: comments[c.CRITERION] ?? "" }))
      await postJson("/api/hackathon/score", { team: teamKey, scores })
      setDone(complete ? "Saved." : "Saved. Some criteria still need a score.")
      onSaved()
    } catch (e) {
      setError(errorText(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-3">
      {data.criteria.map((c) => (
        <div key={c.CRITERION} className="rounded-lg border p-4">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <p className="font-semibold">{c.LABEL}</p>
            <p className="text-xs text-muted-foreground">out of {c.MAX_SCORE}{c.WEIGHT !== 1 ? `, counts ${c.WEIGHT}x` : ""}</p>
          </div>
          <p className="mb-3 text-sm text-muted-foreground">{c.DESCRIPTION}</p>
          <ScoreButtons max={c.MAX_SCORE} value={vals[c.CRITERION]} label={`${c.LABEL} score`} onPick={(n) => setVals({ ...vals, [c.CRITERION]: n })} />
          {open[c.CRITERION] || comments[c.CRITERION] ? (
            <Area className="mt-3 min-h-16" placeholder="Comment (optional)" maxLength={1000} value={comments[c.CRITERION] ?? ""}
              onChange={(e) => setComments({ ...comments, [c.CRITERION]: e.target.value })} aria-label={`${c.LABEL} comment`} />
          ) : (
            <button type="button" className="mt-2 text-xs font-semibold text-primary hover:underline" onClick={() => setOpen({ ...open, [c.CRITERION]: true })}>Add a comment</button>
          )}
        </div>
      ))}
      <div className="sticky bottom-16 z-10 flex flex-wrap items-center gap-3 rounded-lg border bg-background/95 p-3 shadow-sm backdrop-blur">
        <p className="text-sm">Your score: <strong className="text-lg">{total}</strong> <span className="text-muted-foreground">/ 100</span></p>
        <Button className="ml-auto" onClick={save} disabled={busy || !Object.keys(vals).length}>{busy ? "Saving..." : "Save scores"}</Button>
        <div className="w-full"><Status error={error} done={done} /></div>
      </div>
    </div>
  )
}

/** The judges' area, made for a phone: pick a team, read what they built, tap a score for each criterion, save. */
export function HackJudging() {
  const qc = useQueryClient()
  const q = useQuery<Data>({
    queryKey: ["hack-judging"],
    queryFn: async () => {
      const r = await fetch("/api/hackathon/judging")
      if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error ?? "Failed to load")
      return r.json()
    },
    refetchInterval: 60_000,
  })
  const [teamKey, setTeamKey] = useState<string | null>(null)
  const [showBuilt, setShowBuilt] = useState(false)

  if (q.isLoading) return <p className="text-sm text-muted-foreground">Loading the judging area...</p>
  if (q.error) return <Notice tone="error">{errorText(q.error)}</Notice>
  const data = q.data!
  if (!data.teams.length) return <Notice tone="info">No teams yet. They appear here as soon as the facilitator adds them.</Notice>

  const refresh = () => qc.invalidateQueries({ queryKey: ["hack-judging"] })
  const scoredBy = (k: string) => new Set(data.scores.filter((s) => s.TEAM_KEY === k && s.JUDGE === data.me?.USER_NAME).map((s) => s.CRITERION)).size
  const done = data.teams.filter((t) => scoredBy(t.TEAM_KEY) >= data.criteria.length).length
  // start on the first team the judge has not finished
  const current = teamKey ?? (data.teams.find((t) => scoredBy(t.TEAM_KEY) < data.criteria.length) ?? data.teams[0]).TEAM_KEY
  const team = data.teams.find((t) => t.TEAM_KEY === current)!
  const sub = data.submissions.find((s) => s.TEAM_KEY === current)
  const built = data.objects.filter((o) => o.TEAM_KEY === current)
  const index = data.teams.findIndex((t) => t.TEAM_KEY === current)
  const next = data.teams[(index + 1) % data.teams.length]

  return (
    <div className="space-y-5">
      {data.canScore ? (
        <div className="space-y-2">
          <p className="text-sm"><strong>{done} of {data.teams.length}</strong> teams fully scored</p>
          <div className="h-2 overflow-hidden rounded-full bg-muted"><div className="h-full bg-primary transition-all" style={{ width: `${(100 * done) / data.teams.length}%` }} /></div>
        </div>
      ) : (
        <Notice tone="warn">You can look at every team, but only judges can score.</Notice>
      )}

      <div className="flex flex-wrap gap-2" role="tablist" aria-label="Teams">
        {data.teams.map((t) => {
          const full = scoredBy(t.TEAM_KEY) >= data.criteria.length
          return (
            <button key={t.TEAM_KEY} type="button" role="tab" aria-selected={t.TEAM_KEY === current} onClick={() => { setTeamKey(t.TEAM_KEY); setShowBuilt(false) }}
              className={cn("inline-flex items-center gap-1.5 rounded-full border px-4 py-2 text-sm font-semibold", t.TEAM_KEY === current ? "border-primary bg-primary text-primary-foreground" : "bg-background hover:bg-muted")}>
              {full && <Check className="h-4 w-4" aria-label="scored" />}{t.TEAM_NAME}
            </button>
          )
        })}
      </div>

      <Card>
        <CardContent className="space-y-3 pt-6">
          <p className="text-xs font-semibold uppercase tracking-wide text-primary">{team.BRIEF_TITLE ?? "Own brief"}</p>
          <h2 className="text-2xl">{sub?.TITLE ?? team.TEAM_NAME}</h2>
          {sub ? <p className="leading-relaxed">{sub.SUMMARY}</p> : <Notice tone="warn">{team.TEAM_NAME} has not submitted yet.</Notice>}
          {sub && (sub.DEMO_URL || sub.LINK) && (
            <p className="flex flex-wrap gap-4 text-sm">
              {sub.DEMO_URL && <a className="inline-flex items-center gap-1 font-semibold text-primary hover:underline" href={sub.DEMO_URL} target="_blank" rel="noreferrer noopener">Open the demo <ExternalLink className="h-3.5 w-3.5" aria-hidden /></a>}
              {sub.LINK && <a className="inline-flex items-center gap-1 font-semibold text-primary hover:underline" href={sub.LINK} target="_blank" rel="noreferrer noopener">Code or app <ExternalLink className="h-3.5 w-3.5" aria-hidden /></a>}
            </p>
          )}
          {built.length > 0 && (
            <div>
              <button type="button" className="inline-flex items-center gap-1 text-sm font-semibold text-primary" onClick={() => setShowBuilt(!showBuilt)} aria-expanded={showBuilt}>
                What they built ({built.length}) <ChevronDown className={cn("h-4 w-4 transition-transform", showBuilt && "rotate-180")} aria-hidden />
              </button>
              {showBuilt && (
                <ul className="mt-2 grid gap-1 text-sm sm:grid-cols-2">
                  {built.map((o) => <li key={`${o.SCHEMA_NAME}.${o.OBJECT_NAME}`}><span className="text-muted-foreground">{o.OBJECT_TYPE.toLowerCase()}</span> <span className="font-mono text-xs">{o.OBJECT_NAME}</span></li>)}
                </ul>
              )}
            </div>
          )}
        </CardContent>
      </Card>

      {data.canScore && <Scorecard data={data} teamKey={current} onSaved={refresh} />}

      {data.teams.length > 1 && (
        <Button variant="outline" className="w-full" onClick={() => { setTeamKey(next.TEAM_KEY); setShowBuilt(false); window.scrollTo({ top: 0, behavior: "smooth" }) }}>Next team: {next.TEAM_NAME}</Button>
      )}

      {!data.canScore && data.leaderboard.length > 0 && (
        <Card>
          <CardContent className="pt-6">
            <p className="mb-2 font-semibold">Leaderboard so far</p>
            <ol className="space-y-1 text-sm">
              {data.leaderboard.map((l) => (
                <li key={l.TEAM_NAME} className="flex items-center gap-3"><span className="w-6 text-right font-semibold">{l.POSITION}</span><span>{l.TEAM_NAME}</span>
                  <span className="text-xs text-muted-foreground">{l.CRITERIA_SCORED} of {l.CRITERIA_TOTAL} criteria, {l.JUDGES} judge{l.JUDGES === 1 ? "" : "s"}</span>
                  <span className="ml-auto font-mono">{l.SCORE_OUT_OF_100}</span></li>
              ))}
            </ol>
          </CardContent>
        </Card>
      )}
    </div>
  )
}
