"use client"

import { useState } from "react"
import { Pencil, Plus, Trash2, Users } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Avatar, loadPeople, usePeople, type PersonLite } from "@/components/lab/avatar"
import { ProfileDialog } from "@/components/lab/profile-form"

const USER = /^[A-Za-z0-9_.@$-]{1,255}$/

/** Facilitator > Admin > Team: who appears on the Your facilitator and Your helpers slides. */
export function TeamCard() {
  const data = usePeople()
  const [editing, setEditing] = useState<{ user: string; label: PersonLite["ROLE_LABEL"] } | null>(null)
  const [adding, setAdding] = useState("")
  const [addLabel, setAddLabel] = useState<"FACILITATOR" | "HELPER">("HELPER")
  const [problem, setProblem] = useState<string | null>(null)
  const team = (data?.people ?? []).filter((p) => p.ROLE_LABEL === "FACILITATOR" || p.ROLE_LABEL === "HELPER")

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
    if (!confirm(`Remove ${p.USER_NAME} and their photo from the team?`)) return
    await fetch(`/api/people?user=${encodeURIComponent(p.USER_NAME)}`, { method: "DELETE" })
    await loadPeople(true)
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2"><Users className="h-5 w-5" />Team</CardTitle>
        <CardDescription>The facilitator and helpers shown on the opening slides and beside messages. Tick Show on slides for each person you want attendees to see.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {!data && <p className="text-sm text-muted-foreground">Loading the team</p>}
        {data && team.length === 0 && <p className="text-sm text-muted-foreground">Nobody yet. Add yourself first, then your helpers.</p>}
        {team.map((p) => (
          <div key={p.USER_NAME} className="flex flex-wrap items-center gap-3 rounded-md border p-2">
            <Avatar user={p.USER_NAME} size={40} />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium">{[p.FIRST_NAME, p.LAST_NAME].filter(Boolean).join(" ") || p.USER_NAME} <Badge variant="secondary" className="ml-1">{p.ROLE_LABEL === "FACILITATOR" ? "Facilitator" : "Helper"}</Badge></p>
              <p className="truncate text-xs text-muted-foreground">{p.JOB_TITLE ?? "No job title"} · {p.USER_NAME}</p>
            </div>
            <label className="flex items-center gap-1.5 text-xs"><input type="checkbox" checked={p.SHOW_ON_SLIDES} onChange={() => toggle(p)} />Show on slides</label>
            <Button size="sm" variant="outline" onClick={() => setEditing({ user: p.USER_NAME, label: p.ROLE_LABEL })}><Pencil className="h-4 w-4" />Edit</Button>
            <Button size="icon" variant="ghost" aria-label={`Remove ${p.USER_NAME}`} onClick={() => remove(p)}><Trash2 className="h-4 w-4" /></Button>
          </div>
        ))}
        <div className="flex flex-wrap items-end gap-2 border-t pt-3">
          <label className="space-y-1 text-xs">
            <span className="font-medium">Snowflake user name</span>
            <input value={adding} onChange={(e) => setAdding(e.target.value)} placeholder={data?.user ?? "USER_NAME"} className="block rounded-md border bg-background px-3 py-2 text-sm" />
          </label>
          <select value={addLabel} onChange={(e) => setAddLabel(e.target.value as "FACILITATOR" | "HELPER")} aria-label="Role" className="rounded-md border bg-background px-2 py-2 text-sm">
            <option value="HELPER">Helper</option>
            <option value="FACILITATOR">Co-facilitator</option>
          </select>
          <Button size="sm" disabled={!USER.test(adding.trim())} onClick={() => { setEditing({ user: adding.trim().toUpperCase(), label: addLabel }); setAdding("") }}><Plus className="h-4 w-4" />Add person</Button>
        </div>
        {problem && <p role="alert" className="text-xs text-destructive">{problem}</p>}
      </CardContent>
      {editing && (
        <ProfileDialog
          open onClose={() => setEditing(null)} target={editing.user} roleLabel={editing.label}
          title={`Profile for ${editing.user}`} description="Photo, name and job title. Tick Show me on the slides to put them on the opening slides."
        />
      )}
    </Card>
  )
}
