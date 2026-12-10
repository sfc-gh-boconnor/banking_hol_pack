"use client"
// The room password (LAB.ROOM_PASSWORD, setup/17): one password for every attendee seat, so printed cards
// survive a re-issue and can be printed again at any time. Helpers and facilitators keep their own.
// The password only reaches this browser when the facilitator asks to see it, set it or print cards.
import { useState } from "react"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { KeyRound, Loader2 } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { SeatCards, type Result } from "@/components/lab/walk-in-desk"
import { postJson } from "@/components/lab/use-lab-mode"

type Status = { enabled: boolean; set_by?: string | null; set_at?: string | null }
type Attendee = { USER_NAME: string; STATUS: string; IS_HELPER: boolean }

const KEY = ["room-password"]
const room = (action: string, value?: string) => postJson<any>("/api/attendees", { action, value }, "PATCH")

/** Is the room password on? (never the password itself) */
export function useRoomPassword() {
  return useQuery<Status>({ queryKey: KEY, queryFn: () => room("ROOM_PASSWORD_STATUS"), staleTime: 30_000 })
}

/** Set, change, show or turn off the room password. `compact` for the onboarding wizard. */
export function RoomPasswordCard({ compact = false }: { compact?: boolean }) {
  const qc = useQueryClient()
  const status = useRoomPassword()
  const on = status.data?.enabled === true
  const [value, setValue] = useState("")
  const [shown, setShown] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [confirm, setConfirm] = useState<"change" | "off" | null>(null)

  async function save() {
    setBusy(true); setError(null); setMsg(null); setConfirm(null)
    try {
      const r = await room("ROOM_PASSWORD_SET", value.trim())
      setShown(r.password); setValue("")
      setMsg(`Room password set${r.applied ? ` on ${r.applied} attendee seat${r.applied === 1 ? "" : "s"}` : ""}.${r.failed?.length ? ` ${r.failed.length} couldn't be changed: try again.` : ""}`)
      qc.invalidateQueries({ queryKey: KEY })
    } catch (e) { setError(e instanceof Error ? e.message : String(e)) } finally { setBusy(false) }
  }
  async function show() {
    setBusy(true); setError(null)
    try { setShown((await room("ROOM_PASSWORD_GET")).password ?? null) } catch (e) { setError(e instanceof Error ? e.message : String(e)) } finally { setBusy(false) }
  }
  async function off() {
    setBusy(true); setError(null); setConfirm(null)
    try { await room("ROOM_PASSWORD_OFF"); setShown(null); setMsg("Room password off: new seats and re-issues get their own passwords again. Seats keep the room password until re-issued."); qc.invalidateQueries({ queryKey: KEY }) }
    catch (e) { setError(e instanceof Error ? e.message : String(e)) } finally { setBusy(false) }
  }

  const body = (
    <div className="space-y-3 text-sm">
      <p className="text-muted-foreground">
        One password for every attendee seat, so printed cards keep working after a re-issue and you can print them again at any time.
        Anyone with it can sign in as any seat, so keep it to the cards. Helpers and you keep your own passwords.
      </p>
      {on ? (
        <div className="flex flex-wrap items-center gap-2">
          <Badge>On</Badge>
          <span className="text-muted-foreground">set by {status.data?.set_by ?? "a facilitator"}</span>
          <Button size="sm" variant="outline" disabled={busy} onClick={show}>Show it</Button>
          <Button size="sm" variant="outline" disabled={busy} onClick={() => setConfirm("change")}>Change room password</Button>
          <Button size="sm" variant="ghost" disabled={busy} onClick={() => setConfirm("off")}>Turn off</Button>
        </div>
      ) : (
        <div className="flex flex-wrap items-end gap-2">
          <label className="space-y-1">
            <span className="block text-xs text-muted-foreground">Type one (14+ characters, upper and lower case and a digit), or leave empty to generate</span>
            <input value={value} onChange={(e) => setValue(e.target.value)} placeholder="e.g. Barclays-Lab-Dec-26" autoComplete="off"
              className="h-9 w-72 rounded-md border bg-background px-3 font-mono text-sm" />
          </label>
          <Button size="sm" disabled={busy || status.isLoading} onClick={save}>{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <KeyRound className="h-4 w-4" />}{value.trim() ? "Save" : "Generate and save"}</Button>
        </div>
      )}
      {shown && <p>Room password: <span className="font-mono text-base">{shown}</span></p>}
      {msg && <p className="text-muted-foreground">{msg}</p>}
      {error && <p className="text-destructive">{error}</p>}
      <Dialog open={confirm !== null} onOpenChange={(o) => !o && setConfirm(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{confirm === "off" ? "Turn off the room password?" : "Change the room password?"}</DialogTitle>
            <DialogDescription>
              {confirm === "off"
                ? "Seats keep the room password until they're re-issued; new seats get their own. Printed cards keep working until then."
                : "Every attendee seat gets the new password now, so printed cards stop working. Print cards for every seat again afterwards (step 5, or Attendees here)."}
            </DialogDescription>
          </DialogHeader>
          {confirm === "change" && (
            <input value={value} onChange={(e) => setValue(e.target.value)} placeholder="new password, or empty to generate" autoComplete="off"
              className="h-9 w-full rounded-md border bg-background px-3 font-mono text-sm" />
          )}
          <DialogFooter>
            <Button variant="ghost" onClick={() => setConfirm(null)}>Cancel</Button>
            <Button onClick={confirm === "off" ? off : save}>{confirm === "off" ? "Turn off" : "Change it"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
  if (compact) return <div className="space-y-2 rounded-md border p-3"><p className="font-medium">Room password (optional)</p>{body}</div>
  return (
    <Card>
      <CardHeader><CardTitle>Room password</CardTitle><CardDescription>Optional: the same password on every attendee card.</CardDescription></CardHeader>
      <CardContent>{body}</CardContent>
    </Card>
  )
}

/** With the room password on: cards for every active attendee seat, as often as you like (no re-issue). */
export function PrintAllCards() {
  const status = useRoomPassword()
  const [cards, setCards] = useState<Result[] | null>(null)
  const [onScreen, setOnScreen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  if (status.data?.enabled !== true) return null
  async function open() {
    setBusy(true); setError(null)
    try {
      const [pw, list] = await Promise.all([room("ROOM_PASSWORD_GET"), fetch("/api/attendees", { cache: "no-store" }).then((r) => r.json())])
      const seats = ((list?.attendees ?? []) as Attendee[]).filter((a) => a.STATUS === "ACTIVE" && !a.IS_HELPER).map((a) => a.USER_NAME).sort()
      if (!pw?.password || !seats.length) throw new Error(seats.length ? "The room password isn't set" : "No attendee seats yet")
      setCards(seats.map((u) => ({ username: u, password: onScreen ? "on the screen" : pw.password, status: "room", message: "" })))
    } catch (e) { setError(e instanceof Error ? e.message : String(e)) } finally { setBusy(false) }
  }
  return (
    <div className="space-y-2">
      <Button variant="outline" disabled={busy} onClick={open}>{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null}Print cards for every seat (room password)</Button>
      <label className="flex items-center gap-2 text-sm text-muted-foreground">
        <input type="checkbox" checked={onScreen} onChange={(e) => setOnScreen(e.target.checked)} />
        Print &quot;on the screen&quot; instead of the password: cards never go out of date, and the projector (Show on projector) shows the current one
      </label>
      {error && <p className="text-sm text-destructive">{error}</p>}
      {cards && <SeatCards cards={cards} onClose={() => setCards(null)} />}
    </div>
  )
}
