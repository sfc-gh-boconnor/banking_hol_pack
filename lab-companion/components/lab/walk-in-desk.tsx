"use client"

import { useEffect, useRef, useState } from "react"
import { QRCodeCanvas, QRCodeSVG } from "qrcode.react"
import { Download, FileText, Mail, MonitorUp, Printer, QrCode, UserPlus, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { postJson, useLabMode } from "@/components/lab/use-lab-mode"
import { cn } from "@/lib/utils"
import { Progress } from "@/components/ui/progress"
import { welcomeMailto } from "@/lib/welcome-email"
import { CARD_STEPS, seatCardsPdf } from "@/lib/seat-cards-pdf"
import { MAX_SEATS, SEAT_BATCH, batches, downloadFile, nextSeatNames, runBatches, seatsCsv } from "@/lib/spare-seats"

function Input({ className, ...p }: React.InputHTMLAttributes<HTMLInputElement>) {
  return <input {...p} className={cn("h-9 rounded-md border bg-background px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring", className)} />
}

export type Result = { username: string; password?: string | null; lab_db?: string; status: string; message: string }
const EMPTY = { first_name: "", last_name: "", email: "", team: "" }

/**
 * Walk-in desk: the facilitator signs up someone who wasn't on the list. Creates the user,
 * makes the lab multi-user if it isn't, then shows a card with a QR code to the account's
 * Snowsight sign-in, their user name and one-time password (shown once, never stored).
 * The QR code is drawn in the browser; nothing is sent to an outside service.
 */
export function WalkInDesk({ onAdded }: { onAdded: () => void }) {
  const info = useLabMode().data
  const [open, setOpen] = useState(false)
  const [form, setForm] = useState(EMPTY)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [card, setCard] = useState<Result | null>(null)
  const snowsight = info?.snowsightUrl ?? ""
  // the printed and typed link: the short link when there is one (Admin > Short link)
  const app = info?.shortUrl ?? info?.appUrl ?? (typeof window !== "undefined" ? window.location.origin : "")

  function close() { setOpen(false); setForm(EMPTY); setCard(null); setError(null) }

  async function add() {
    setBusy(true); setError(null)
    try {
      const r = await postJson<{ results?: Result[]; error?: string }>("/api/attendees", { rows: [form] })
      const res = r.results?.[0]
      if (!res?.password) throw new Error(res?.message || r.error || "The user wasn't created")
      // a walk-in on a standalone lab makes it multi-user; this also resizes the shared compute
      if (info?.mode !== "MULTI") await postJson("/api/lab-mode", { mode: "MULTI" })
      setCard(res)
      onAdded()
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  const set = (k: keyof typeof EMPTY) => (e: React.ChangeEvent<HTMLInputElement>) => setForm({ ...form, [k]: e.target.value })
  const valid = form.first_name.trim() && form.email.includes("@")

  return (
    <>
      <Button variant="outline" size="sm" onClick={() => setOpen(true)}><UserPlus className="h-4 w-4" />Add walk-in</Button>
      <Dialog open={open} onOpenChange={(o) => !o && close()}>
        <DialogContent className="print:shadow-none">
          {!card ? (
            <>
              <DialogHeader>
                <DialogTitle>Add a walk-in attendee</DialogTitle>
                <DialogDescription>For someone who wasn&apos;t on the list. They get their own lab database and a one-time password.</DialogDescription>
              </DialogHeader>
              <div className="grid grid-cols-2 gap-2">
                <Input placeholder="First name" value={form.first_name} onChange={set("first_name")} />
                <Input placeholder="Last name" value={form.last_name} onChange={set("last_name")} />
                <Input className="col-span-2" type="email" placeholder="Email" value={form.email} onChange={set("email")} />
                <Input className="col-span-2" placeholder="Team (optional)" value={form.team} onChange={set("team")} />
              </div>
              {info?.mode !== "MULTI" && <p className="text-xs text-muted-foreground">The lab is standalone now: adding a walk-in switches it to multi-user.</p>}
              {error && <p className="text-sm text-destructive">{error}</p>}
              <DialogFooter>
                <Button variant="ghost" onClick={close}>Cancel</Button>
                <Button disabled={!valid || busy} onClick={add}>{busy ? "Creating..." : "Create sign-in"}</Button>
              </DialogFooter>
            </>
          ) : (
            <>
              <DialogHeader>
                <DialogTitle>Welcome, {form.first_name}</DialogTitle>
                <DialogDescription>Sign in on the laptop you&apos;ll use for the lab (scan with its camera or type the link). For MFA pick <b>Authenticator app</b>, not a passkey on your phone.</DialogDescription>
              </DialogHeader>
              <div className="flex flex-col items-center gap-4">
                {snowsight && <div className="rounded-lg bg-white p-3"><QRCodeSVG value={snowsight} size={200} marginSize={1} /></div>}
                <dl className="w-full space-y-2 text-sm">
                  <div><dt className="text-xs text-muted-foreground">User name</dt><dd className="font-mono text-base">{card.username}</dd></div>
                  <div><dt className="text-xs text-muted-foreground">Password</dt><dd className="font-mono text-base">{card.password}</dd></div>
                  <div><dt className="text-xs text-muted-foreground">Sign in at</dt><dd className="break-all font-mono text-xs">{snowsight}</dd></div>
                  <div><dt className="text-xs text-muted-foreground">Then open the Lab Companion</dt><dd className="break-all font-mono text-xs">{app}</dd></div>
                </dl>
                <p className="text-xs text-muted-foreground print:hidden">Shown once and not stored. Close this when they&apos;ve signed in.</p>
              </div>
              <DialogFooter className="print:hidden">
                <Button variant="outline" onClick={() => navigator.clipboard.writeText(`User name: ${card.username}\nOne-time password: ${card.password}\nSign in: ${snowsight}\nLab Companion: ${app}`)}>Copy</Button>
                {form.email && card.password && <Button variant="outline" asChild><a href={welcomeMailto(form.email, { firstName: form.first_name, username: card.username, password: card.password, snowsight, app })}><Mail className="h-4 w-4" />Email details</a></Button>}
                <Button variant="outline" onClick={() => window.print()}><Printer className="h-4 w-4" />Print</Button>
                <Button onClick={() => { setForm(EMPTY); setCard(null) }}>Next walk-in</Button>
                <Button variant="ghost" onClick={close}>Done</Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
    </>
  )
}

/**
 * Spare seats: made before the event for people who turn up unannounced. Each prints as a card with a
 * QR code to the Lab Companion, the seat's user name and a one-time password. The walk-in signs in,
 * enrols their own MFA (Snowflake requires it for password sign-ins) and gives their name in the app.
 * The passwords are only in this dialog: print before closing it.
 */
export function SpareSeats({ existing, onAdded, inline = false, onBusyChange }: {
  existing: string[]
  onAdded: (created: number) => void
  inline?: boolean
  onBusyChange?: (busy: boolean) => void
}) {
  const info = useLabMode().data
  const [open, setOpen] = useState(false)
  const [count, setCount] = useState("10")
  const seats = Number(count)
  const validCount = Number.isInteger(seats) && seats >= 1 && seats <= MAX_SEATS
  const [busy, setBusy] = useState(false)
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [cards, setCards] = useState<Result[] | null>(null)

  async function create() {
    if (busy || !validCount) return
    setBusy(true); setError(null); onBusyChange?.(true)
    const made: Result[] = []
    try {
      const names = nextSeatNames(existing, seats)
      const groups = batches(names)
      let first: string | undefined
      let failedSeats = 0
      setProgress({ done: 0, total: names.length })
      await runBatches(
        groups,
        // compute is sized once at the end; a failed batch doesn't stop the rest
        (group) => postJson<{ results?: Result[]; error?: string }>("/api/attendees", {
          rows: group.map((username) => ({ username, first_name: "Spare", last_name: "seat", spare: true })),
          skipCapacity: true,
        }).catch((e) => ({ results: [] as Result[], error: e instanceof Error ? e.message : String(e) })),
        (group, r) => {
          const ok = (r.results ?? []).filter((x) => x.password)
          made.push(...ok)
          failedSeats += group.length - ok.length
          first ??= r.results?.find((x) => !x.password)?.message || r.error
          setProgress((p) => ({ done: (p?.done ?? 0) + group.length, total: names.length }))
        },
      )
      made.sort((a, b) => a.username.localeCompare(b.username))
      if (!made.length) throw new Error(first || "No seats were created")
      // spare seats build in their own databases: the lab must be multi-user, and sized for them
      if (!inline) await postJson("/api/lab-mode", { mode: "MULTI" }).catch(() => {})
      if (failedSeats) setError(`${failedSeats} seat${failedSeats === 1 ? "" : "s"} weren't made (${first ?? "request failed"}). Make more afterwards: the numbers carry on`)
      setCards(made)
      onAdded(made.length)
    } catch (e) {
      // a later batch failing must not lose the passwords of the seats already made
      if (made.length) { setCards(made); onAdded(made.length) }
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false); setProgress(null); onBusyChange?.(false)
    }
  }

  function close() { setOpen(false); setCards(null); setError(null) }

  const countForm = (
    <>
      <label className="block space-y-1 text-sm"><span className="text-xs text-muted-foreground">Number of attendees (1 to {MAX_SEATS})</span>
        <Input type="number" min={1} max={MAX_SEATS} step={1} className="w-full" disabled={busy} value={count} onChange={(e) => setCount(e.target.value)} /></label>
      {validCount && seats > SEAT_BATCH && !progress && <p className="text-xs text-muted-foreground">Allow about {Math.ceil((seats * 7) / 60)} minutes. Keep this page open until it finishes.</p>}
      {progress && <Progress value={progress.done} max={progress.total} label={`${progress.done} of ${progress.total} seats set up. Keep this page open.`} />}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    </>
  )
  const createButton = <Button disabled={!validCount || busy} onClick={create}>{busy ? "Creating attendees..." : validCount ? `Create ${seats} attendee${seats === 1 ? "" : "s"}` : "Create attendees"}</Button>
  const seatCards = cards && <SeatCards cards={cards} error={error} onClose={close} />

  if (inline) return (
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground">Create numbered sign-ins and download or print QR cards. Attendees enter their names when they join.</p>
      {countForm}
      {createButton}
      {seatCards}
    </div>
  )

  return (
    <>
      <Button variant="outline" size="sm" onClick={() => setOpen(true)}><QrCode className="h-4 w-4" />Quick add by number</Button>
      <Dialog open={open && !cards} onOpenChange={(o) => !o && !busy && close()}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Quick add attendees</DialogTitle>
            <DialogDescription>
              Choose how many attendees (1 to 500) and select Create: no CSV needed. Each is a sign-in (ATTENDEE_001, ATTENDEE_002, ...) with its own lab database, printed as a card with a QR code.
              Hand a card to each attendee: they sign in, set up MFA and enter their name. Run out on the day? Make more: the numbers
              carry on. Afterwards, <b>Delete unused spare seats</b> removes the ones nobody claimed.
            </DialogDescription>
          </DialogHeader>
          {countForm}
          {info?.mode !== "MULTI" && <p className="text-xs text-muted-foreground">The lab is standalone now: making spare seats switches it to multi-user.</p>}
          <DialogFooter>
            <Button variant="ghost" disabled={busy} onClick={close}>Cancel</Button>
            {createButton}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {seatCards}
    </>
  )
}

/**
 * The seat cards, shown once: print them, or download them as a PDF (eight to an A4 page) or a CSV.
 * The passwords are in this browser only and gone when it closes.
 */
export function SeatCards({ cards, error, onClose, onSaved }: { cards: Result[]; error?: string | null; onClose: () => void; onSaved?: () => void }) {
  const info = useLabMode().data
  // the QR code goes straight to the app; the printed link is the short one when there is one
  const target = info?.appUrl ?? info?.snowsightUrl ?? ""
  const printed = info?.shortUrl ?? target
  const qr = useRef<HTMLDivElement>(null)
  const [pdfBusy, setPdfBusy] = useState(false)
  const stamp = new Date().toISOString().slice(0, 10)

  async function pdf() {
    setPdfBusy(true)
    try {
      const png = qr.current?.querySelector("canvas")?.toDataURL("image/png") ?? null
      downloadFile(`lab-seat-cards-${stamp}.pdf`, await seatCardsPdf(cards, printed, png), "application/pdf")
      onSaved?.()
    } finally {
      setPdfBusy(false)
    }
  }

  return (
    <div className="spare-cards fixed inset-0 z-50 overflow-auto bg-background p-6">
      {/* print the cards only, not the page behind them */}
      <style>{"@media print { body * { visibility: hidden } .spare-cards, .spare-cards * { visibility: visible } .spare-cards { position: absolute; inset: 0; overflow: visible; padding: 0 } .spare-card { break-inside: avoid } }"}</style>
      {/* the PDF's QR image, drawn here in the browser */}
      {target && <div ref={qr} className="hidden"><QRCodeCanvas value={target} size={480} marginSize={1} /></div>}
      <div className="mb-4 flex flex-wrap items-center gap-3 print:hidden">
        <p className="flex-1 text-sm"><span className="font-semibold">Save these now: {cards.length} seat{cards.length === 1 ? "" : "s"}.</span> The passwords are shown once and not stored anywhere.</p>
        <Button onClick={pdf} disabled={pdfBusy}><FileText className="h-4 w-4" />{pdfBusy ? "Making PDF..." : "Download PDF"}</Button>
        <Button variant="outline" onClick={() => { downloadFile(`lab-seats-${stamp}.csv`, seatsCsv(cards, info?.snowsightUrl ?? "", printed), "text/csv"); onSaved?.() }}><Download className="h-4 w-4" />Download CSV</Button>
        <Button variant="outline" onClick={() => { window.print(); onSaved?.() }}><Printer className="h-4 w-4" />Print cards</Button>
        <Button variant="ghost" onClick={onClose}>Done</Button>
      </div>
      {error && <p className="mb-4 text-sm text-destructive print:hidden">Some seats weren&apos;t made: {error}. The ones below were: save them, then make the rest.</p>}
      <div className="grid grid-cols-1 border-l border-t border-dashed border-muted-foreground/60 sm:grid-cols-2 print:grid-cols-2">
        {cards.map((c) => (
          <div key={c.username} className="spare-card flex gap-4 border-b border-r border-dashed border-muted-foreground/60 p-4">
            {target && <div className="shrink-0 rounded bg-white p-2"><QRCodeSVG value={target} size={120} marginSize={1} /></div>}
            <div className="min-w-0 space-y-1 text-sm">
              <div className="font-semibold">Banking lab: your seat</div>
              <div><span className="text-xs text-muted-foreground">User name </span><span className="font-mono">{c.username}</span></div>
              <div><span className="text-xs text-muted-foreground">Password </span><span className="font-mono">{c.password}</span></div>
              {CARD_STEPS.map((s) => <p key={s} className="text-xs text-muted-foreground">{s}</p>)}
              <p className="break-all pt-1 font-mono text-base font-bold text-foreground">{printed.replace(/^https?:\/\//, "")}</p>
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}

/**
 * Full-screen QR code to the Lab Companion for the projector. No passwords: everyone still signs in with
 * their own user name and one-time password (from their card or the facilitator's list).
 */
export function ProjectorQr() {
  const info = useLabMode().data
  const [open, setOpen] = useState(false)
  // the room password (setup/17), if on: fetched fresh each time the screen opens, never stored in the deck
  const [roomPw, setRoomPw] = useState<string | null>(null)
  const target = info?.appUrl ?? info?.snowsightUrl ?? ""
  const printed = info?.shortUrl ?? target
  useEffect(() => {
    if (!open) { setRoomPw(null); return }
    postJson<{ enabled?: boolean; password?: string }>("/api/attendees", { action: "ROOM_PASSWORD_GET" }, "PATCH")
      .then((r) => setRoomPw(r?.enabled && r.password ? r.password : null)).catch(() => setRoomPw(null))
  }, [open])
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false)
    window.addEventListener("keydown", onKey)
    document.documentElement.requestFullscreen?.().catch(() => {})
    return () => { window.removeEventListener("keydown", onKey); if (document.fullscreenElement) document.exitFullscreen().catch(() => {}) }
  }, [open])
  if (!target) return null
  return (
    <>
      <Button variant="outline" size="sm" onClick={() => setOpen(true)}><MonitorUp className="h-4 w-4" />Show on projector</Button>
      {open && (
        <div className="fixed inset-0 z-50 flex flex-col items-center justify-center gap-8 bg-background p-8 lg:flex-row lg:gap-16">
          <Button variant="ghost" size="sm" className="absolute right-4 top-4" onClick={() => setOpen(false)}><X className="h-4 w-4" />Close</Button>
          <div className="rounded-2xl bg-white p-6 shadow-lg"><QRCodeSVG value={target} size={440} marginSize={1} /></div>
          <div className="max-w-xl space-y-6">
            <h1 className="text-5xl font-bold tracking-tight">Join the lab</h1>
            <ol className="list-decimal space-y-3 pl-8 text-2xl">
              <li>On your <b>laptop</b>, open the link below (or scan the code with the laptop camera)</li>
              <li>{roomPw ? <>Sign in with the user name on your card and the password below</> : <>Sign in with the user name and password on your card</>}</li>
              <li>For MFA, choose <b>Authenticator app</b> and scan its code with your phone</li>
            </ol>
            <p className="text-lg text-muted-foreground">No card? Ask a helper for a spare seat.</p>
            <p className="break-all font-mono text-xl font-semibold">{printed.replace(/^https:\/\//, "")}</p>
            {roomPw && <p className="text-3xl">Password: <span className="font-mono font-bold">{roomPw}</span></p>}
            <p className="text-base text-muted-foreground">Sign in on the laptop, not your phone. Skip passkeys: a passkey saved on your phone is awkward to use from the laptop.</p>
          </div>
        </div>
      )}
    </>
  )
}
