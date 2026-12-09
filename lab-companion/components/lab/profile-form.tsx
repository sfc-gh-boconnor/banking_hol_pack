"use client"

import { useEffect, useState } from "react"
import { UserRound } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { PhotoPicker, type PhotoPair } from "@/components/lab/photo-picker"
import { Avatar, loadPeople, photoUrl, usePeople, type PersonLite } from "@/components/lab/avatar"

const SKIP_KEY = "hol-profile-skipped"
const field = "w-full rounded-md border bg-background px-3 py-2 text-sm"

/** First name, surname, email, job title, photo and whether to appear on the slides. Saves to /api/people. */
type SavedProfile = { first_name: string; last_name: string; email: string; job_title: string; show_on_slides: boolean }

type ProfileDone = (profile: SavedProfile) => void | Promise<void>

export function ProfileForm({ target, roleLabel, onDone, onSkip }: { target?: string; roleLabel?: PersonLite["ROLE_LABEL"]; onDone: ProfileDone; onSkip?: () => void }) {
  const data = usePeople()
  const who = (target ?? data?.user ?? "").toUpperCase()
  const existing = data?.people.find((p) => p.USER_NAME === who)
  const [f, setF] = useState({ first_name: "", last_name: "", email: "", job_title: "", show_on_slides: false })
  const [pair, setPair] = useState<PhotoPair | null | undefined>(undefined) // undefined: unchanged, null: removed
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const [loaded, setLoaded] = useState(false)

  useEffect(() => {
    if (!data || loaded) return
    setLoaded(true)
    if (existing) setF({ first_name: existing.FIRST_NAME ?? "", last_name: existing.LAST_NAME ?? "", email: existing.EMAIL ?? "", job_title: existing.JOB_TITLE ?? "", show_on_slides: existing.SHOW_ON_SLIDES })
  }, [data, existing, loaded])

  async function save() {
    setBusy(true); setProblem(null)
    try {
      const body: Record<string, unknown> = { ...f, ...(target ? { user: target, role_label: roleLabel ?? existing?.ROLE_LABEL ?? "HELPER" } : {}) }
      if (pair) { body.photo = pair.photo; body.thumb = pair.thumb } else if (pair === null) body.remove_photo = true
      const r = await fetch("/api/people", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) })
      const j = await r.json().catch(() => ({}))
      if (!r.ok) throw new Error(j.error ?? "Couldn't save")
      await loadPeople(true)
      await onDone(f)
    } catch (e) {
      setProblem(e instanceof Error ? e.message : "Couldn't save")
    } finally {
      setBusy(false)
    }
  }

  const input = (k: keyof typeof f, label: string, type = "text") => (
    <label className="space-y-1 text-sm">
      <span className="font-medium">{label}</span>
      <input type={type} value={String(f[k])} maxLength={k === "email" ? 255 : 150} onChange={(e) => setF({ ...f, [k]: e.target.value })} className={field} />
    </label>
  )

  return (
    <div className="space-y-4">
      <PhotoPicker
        currentUrl={existing?.HAS_PHOTO ? photoUrl(who, existing.PHOTO_VERSION, "full") : null}
        onChange={setPair} fileName={who.toLowerCase() || "my-photo"}
      />
      <div className="grid gap-3 sm:grid-cols-2">
        {input("first_name", "First name")}
        {input("last_name", "Surname")}
        {input("email", "Email", "email")}
        {input("job_title", "Job title")}
      </div>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={f.show_on_slides} onChange={(e) => setF({ ...f, show_on_slides: e.target.checked })} />
        Show me on the slides
      </label>
      {problem && <p role="alert" className="rounded-md border border-destructive/40 bg-destructive/5 p-2 text-xs text-destructive">{problem}</p>}
      <div className="flex gap-2">
        <Button onClick={save} disabled={busy}>{busy ? "Saving" : "Save"}</Button>
        {onSkip && <Button variant="ghost" onClick={onSkip}>Skip for now</Button>}
      </div>
    </div>
  )
}

export function ProfileDialog({ open, onClose, target, roleLabel, title = "Your profile", description = "Your photo and job title show beside your messages. Everyone in the lab can see them.", onSaved }: {
  open: boolean; onClose: () => void; target?: string; roleLabel?: PersonLite["ROLE_LABEL"]; title?: string; description?: string; onSaved?: ProfileDone
}) {
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-auto sm:max-w-lg">
        <DialogHeader><DialogTitle>{title}</DialogTitle><DialogDescription>{description}</DialogDescription></DialogHeader>
        {open && <ProfileForm target={target} roleLabel={roleLabel} onDone={async (profile) => { await onSaved?.(profile); onClose() }} />}
      </DialogContent>
    </Dialog>
  )
}

/** A button that opens your own profile: your photo (or initials) and "My profile" or "Add a photo". */
export function MyProfileButton({ label }: { label?: string }) {
  const data = usePeople()
  const [open, setOpen] = useState(false)
  const mine = data?.people.find((p) => p.USER_NAME === data.user.toUpperCase())
  return (
    <>
      <Button size="sm" variant="outline" onClick={() => setOpen(true)}>
        {data ? <Avatar user={data.user} size={20} /> : <UserRound className="h-4 w-4" />}
        {label ?? (mine?.HAS_PHOTO ? "My profile" : "Add a photo")}
      </Button>
      <ProfileDialog open={open} onClose={() => setOpen(false)} />
    </>
  )
}

/** Asks a facilitator or helper without a profile, once. Skip for now remembers the choice on this browser. */
export function FirstRunProfilePrompt() {
  const data = usePeople()
  const [open, setOpen] = useState(false)
  useEffect(() => {
    if (!data || !data.isHelper) return
    const has = data.people.some((p) => p.USER_NAME === data.user.toUpperCase() && (p.HAS_PHOTO || p.FIRST_NAME))
    if (!has && !localStorage.getItem(SKIP_KEY)) setOpen(true)
  }, [data])
  if (!open) return null
  const skip = () => { localStorage.setItem(SKIP_KEY, "1"); setOpen(false) }
  return (
    <Dialog open onOpenChange={(o) => !o && skip()}>
      <DialogContent className="max-h-[90vh] overflow-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Add your photo and job title</DialogTitle>
          <DialogDescription>Attendees see them on the opening slides and beside your messages, so they know who is helping.</DialogDescription>
        </DialogHeader>
        <ProfileForm onDone={() => setOpen(false)} onSkip={skip} />
      </DialogContent>
    </Dialog>
  )
}
