"use client"

import { useCallback, useEffect, useState } from "react"
import { KeyRound, Pencil, Plus, Trash2, Users } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Avatar, loadPeople, usePeople, type PersonLite } from "@/components/lab/avatar"
import { ProfileDialog } from "@/components/lab/profile-form"
import { postJson } from "@/components/lab/use-lab-mode"
import { SeatCards, type Result } from "@/components/lab/walk-in-desk"
import { TeamPosterButton } from "@/components/lab/team-poster"

const USER = /^[A-Za-z0-9_.@-]{1,120}$/

type Login = { USER_NAME: string; FIRST_NAME: string | null; LAST_NAME: string | null; EMAIL: string | null; LAB_DB: string | null; IS_HELPER: boolean | null; STATUS: string | null }

/** Facilitator > Admin > Team: who appears on the slides, and whether each helper has a Snowflake login and lab database. */
export function TeamCard() {
  const data = usePeople()
  const [logins, setLogins] = useState<Login[] | null>(null)
  const [editing, setEditing] = useState<{ user: string; label: PersonLite["ROLE_LABEL"]; createLogin?: boolean } | null>(null)
  const [cards, setCards] = useState<Result[] | null>(null)
  const [adding, setAdding] = useState("")
  const [addLabel, setAddLabel] = useState<"FACILITATOR" | "HELPER">("HELPER")
  const [busy, setBusy] = useState<string | null>(null)
  const [problem, setProblem] = useState<string | null>(null)
  const [note, setNote] = useState<string | null>(null)
  // everyone on the team: the facilitators and helpers with a profile, plus every helper flagged in the Attendees table
  // (made a helper there, or by an import) who has no profile yet
  const team: PersonLite[] = (() => {
    const people = data?.people ?? []
    const listed = new Map(people.filter((p) => p.ROLE_LABEL === "FACILITATOR" || p.ROLE_LABEL === "HELPER").map((p) => [p.USER_NAME, p]))
    for (const l of logins ?? []) {
      if (!l.IS_HELPER || listed.has(l.USER_NAME) || l.STATUS === "DISABLED") continue
      const own = people.find((p) => p.USER_NAME === l.USER_NAME)
      listed.set(l.USER_NAME, own ? { ...own, ROLE_LABEL: "HELPER" } : {
        USER_NAME: l.USER_NAME, FIRST_NAME: l.FIRST_NAME || null, LAST_NAME: l.LAST_NAME || null, EMAIL: l.EMAIL || null, JOB_TITLE: null,
        ROLE_LABEL: "HELPER", SHOW_ON_SLIDES: false, HAS_PHOTO: false, PHOTO_VERSION: 0,
      })
    }
    return [...listed.values()].sort((a, b) => (a.ROLE_LABEL === b.ROLE_LABEL ? 0 : a.ROLE_LABEL === "FACILITATOR" ? -1 : 1))
  })()
  const noProfile = (u: string) => !data?.people.some((p) => p.USER_NAME === u)

  const loadLogins = useCallback(async () => {
    try {
      const r = await fetch("/api/attendees", { cache: "no-store" })
      setLogins(r.ok ? ((await r.json()).attendees as Login[]) : [])
    } catch {
      setLogins([])
    }
  }, [])
  useEffect(() => { loadLogins() }, [loadLogins])

  const loginOf = (user: string) => logins?.find((l) => l.USER_NAME === user.toUpperCase()) ?? null

  /** Makes the Snowflake user, its one-time password, its LAB_<USER> database and the helper role. Returns true when it worked. */
  async function createLogin(user: string, p?: PersonLite | null): Promise<boolean> {
    setBusy(user); setProblem(null); setNote(null)
    try {
      const r = await postJson<{ results?: Result[]; error?: string }>("/api/attendees", {
        rows: [{ username: user, first_name: p?.FIRST_NAME ?? "", last_name: p?.LAST_NAME ?? "", email: p?.EMAIL ?? "", helper: "true" }], // the API reads text, so a boolean would be ignored
      })
      const res = r.results?.[0]
      if (!res || res.status === "skipped" || res.status === "failed") throw new Error(res?.message || r.error || "The login wasn't created")
      // helpers build in their own database, so the lab must be multi-user
      await postJson("/api/lab-mode", { mode: "MULTI" }).catch(() => {})
      await loadLogins()
      if (res.password) setCards([res])
      else setNote(`${user} already had a Snowflake user: they now have a lab database and the helper role. Their password is unchanged.`)
      return true
    } catch (e) {
      setProblem(e instanceof Error ? e.message : String(e))
      return false
    } finally {
      setBusy(null)
    }
  }

  async function toggle(p: PersonLite) {
    setProblem(null)
    const r = await fetch("/api/people", {
      method: "PUT", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ user: p.USER_NAME, role_label: p.ROLE_LABEL, first_name: p.FIRST_NAME, last_name: p.LAST_NAME, email: p.EMAIL, job_title: p.JOB_TITLE, show_on_slides: !p.SHOW_ON_SLIDES }),
    })
    if (!r.ok) setProblem((await r.json().catch(() => ({}))).error ?? "Couldn't save")
    await loadPeople(true)
  }
  async function remove(p: PersonLite) {
    if (!confirm(`Remove ${p.USER_NAME} and their photo from the team? Their Snowflake login and lab database are not touched.`)) return
    await fetch(`/api/people?user=${encodeURIComponent(p.USER_NAME)}`, { method: "DELETE" })
    await loadPeople(true)
  }
  function add() {
    const user = adding.trim().toUpperCase()
    setAdding("")
    // Save the profile first. For a helper, the same Save action then creates the login, lab and helper role.
    setEditing({ user, label: addLabel, createLogin: addLabel === "HELPER" })
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2"><Users className="h-5 w-5" />Team<span className="ml-auto"><TeamPosterButton /></span></CardTitle>
        <CardDescription>The facilitator and helpers shown on the opening slides and beside messages. Every helper also needs a Snowflake login and a lab database: adding a helper creates both. Tick Show on slides for each person you want attendees to see.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {!data && <p className="text-sm text-muted-foreground">Loading the team</p>}
        {data && logins !== null && team.length === 0 && <p className="text-sm text-muted-foreground">Nobody yet. Add yourself first, then your helpers.</p>}
        {team.map((p) => {
          const login = loginOf(p.USER_NAME)
          const needsLogin = p.ROLE_LABEL === "HELPER" && logins !== null && !login
          return (
            <div key={p.USER_NAME} className="flex flex-wrap items-center gap-3 rounded-md border p-2">
              <Avatar user={p.USER_NAME} size={40} />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{[p.FIRST_NAME, p.LAST_NAME].filter(Boolean).join(" ") || p.USER_NAME} <Badge variant="secondary" className="ml-1">{p.ROLE_LABEL === "FACILITATOR" ? "Facilitator" : "Helper"}</Badge></p>
                <p className="truncate text-xs text-muted-foreground">{p.JOB_TITLE ?? "No job title"} · {p.USER_NAME}{noProfile(p.USER_NAME) ? " · no profile yet" : ""}</p>
                {p.ROLE_LABEL === "HELPER" && logins !== null && (
                  <p className={needsLogin ? "text-xs font-medium text-destructive" : "text-xs text-muted-foreground"}>
                    {login ? `Login and lab ready: ${login.LAB_DB ?? "lab database"}${login.IS_HELPER ? "" : " (not a helper yet)"}` : "No Snowflake login or lab database yet"}
                  </p>
                )}
              </div>
              {needsLogin && (
                <Button size="sm" disabled={busy === p.USER_NAME || !USER.test(p.USER_NAME)} onClick={() => createLogin(p.USER_NAME, p)}>
                  <KeyRound className="h-4 w-4" />{busy === p.USER_NAME ? "Creating" : "Create login and lab"}
                </Button>
              )}
              <label className="flex items-center gap-1.5 text-xs"><input type="checkbox" checked={p.SHOW_ON_SLIDES} onChange={() => toggle(p)} />Show on slides</label>
              <Button size="sm" variant="outline" onClick={() => setEditing({ user: p.USER_NAME, label: p.ROLE_LABEL })}><Pencil className="h-4 w-4" />Edit</Button>
              <Button size="icon" variant="ghost" aria-label={`Remove ${p.USER_NAME}`} onClick={() => remove(p)}><Trash2 className="h-4 w-4" /></Button>
            </div>
          )
        })}
        <div className="flex flex-wrap items-end gap-2 border-t pt-3">
          <label className="space-y-1 text-xs">
            <span className="font-medium">Snowflake user name</span>
            <input value={adding} onChange={(e) => setAdding(e.target.value)} placeholder={data?.user ?? "USER_NAME"} className="block rounded-md border bg-background px-3 py-2 text-sm" />
          </label>
          <select value={addLabel} onChange={(e) => setAddLabel(e.target.value as "FACILITATOR" | "HELPER")} aria-label="Role" className="rounded-md border bg-background px-2 py-2 text-sm">
            <option value="HELPER">Helper (creates a login and lab)</option>
            <option value="FACILITATOR">Co-facilitator (existing account user)</option>
          </select>
          <Button size="sm" disabled={!USER.test(adding.trim()) || busy !== null} onClick={add}><Plus className="h-4 w-4" />Add person</Button>
        </div>
        {busy && <p className="text-xs text-muted-foreground">Setting up {busy}: the user, their lab database and the helper role. This takes about a minute.</p>}
        {note && <p className="text-xs text-muted-foreground">{note}</p>}
        {problem && <p role="alert" className="text-xs text-destructive">{problem}</p>}
      </CardContent>
      {cards && <SeatCards cards={cards} onClose={() => setCards(null)} />}
      {editing && !cards && (
        <ProfileDialog
          open onClose={() => setEditing(null)} target={editing.user} roleLabel={editing.label}
          onSaved={editing.createLogin ? async (profile) => {
            const ok = await createLogin(editing.user, {
              USER_NAME: editing.user, FIRST_NAME: profile.first_name || null, LAST_NAME: profile.last_name || null,
              EMAIL: profile.email || null, JOB_TITLE: profile.job_title || null, ROLE_LABEL: "HELPER",
              SHOW_ON_SLIDES: profile.show_on_slides, HAS_PHOTO: false, PHOTO_VERSION: 0,
            })
            if (!ok) throw new Error("The profile was saved, but the login and lab were not created")
          } : undefined}
          title={`Profile for ${editing.user}`} description={editing.createLogin ? "Complete this profile, then Save will create the Snowflake login, lab database and helper role in one go." : "Photo, name and job title. Tick Show me on the slides to put them on the opening slides."}
        />
      )}
    </Card>
  )
}
