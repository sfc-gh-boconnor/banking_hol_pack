"use client"

import { useState } from "react"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { DoorOpen, FolderGit2, KeyRound, Mail, RotateCcw, ShieldCheck, Trash2, UserMinus, UserPlus } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Skeleton } from "@/components/ui/skeleton"
import { Progress } from "@/components/ui/progress"
import { batches, runBatches } from "@/lib/spare-seats"
import { AttendeeImport } from "@/components/lab/attendee-import"
import { ComputeCard } from "@/components/lab/compute-card"
import { ShortLinkCard } from "@/components/lab/short-link-card"
import { TeamCard } from "@/components/lab/team-card"
import { ModeWizard } from "@/components/lab/lab-mode-gate"
import { ProjectorQr, SeatCards, SpareSeats, WalkInDesk } from "@/components/lab/walk-in-desk"
import { postJson, useLabMode } from "@/components/lab/use-lab-mode"
import { PrintAllCards, RoomPasswordCard, useRoomPassword } from "@/components/lab/room-password"
import { cn } from "@/lib/utils"
import { welcomeMailto } from "@/lib/welcome-email"

type Attendee = { USER_NAME: string; FIRST_NAME: string; LAST_NAME: string; EMAIL: string; TEAM: string; LAB_DB: string; STATUS: string; IS_HELPER: boolean; IS_SPARE?: boolean; NOTEBOOK_POOL?: string | null }
type Confirm = { title: string; body: string; action: string; user: string; danger?: boolean; preview?: string[]; users?: string[] }

export function AdminPanel() {
  const qc = useQueryClient()
  const mode = useLabMode()
  const roomPw = useRoomPassword()
  // a background attendee job (onboarding step 4) still going: the same facts the wizard reads
  const onboarding = useQuery<{ facts?: { openJob?: { background?: boolean; done: number; total: number; failed: number } | null } }>({
    queryKey: ["onboarding"],
    queryFn: async () => (await fetch("/api/onboarding", { cache: "no-store" })).json(),
    refetchInterval: 15_000,
  })
  const bgJob = onboarding.data?.facts?.openJob?.background ? onboarding.data.facts.openJob : null
  const [changing, setChanging] = useState(false)
  const [adding, setAdding] = useState(false)
  const [confirm, setConfirm] = useState<Confirm | null>(null)
  const [secret, setSecret] = useState<{ user: string; password: string } | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [deleteAll, setDeleteAll] = useState(false)
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [deleting, setDeleting] = useState<{ done: number; total: number; verb: string } | null>(null)
  const [cards, setCards] = useState<{ username: string; password: string; status: string; message: string }[] | null>(null)
  const [easyHours, setEasyHours] = useState(24)

  const list = useQuery<{ attendees: Attendee[] }>({
    queryKey: ["attendees"],
    queryFn: async () => {
      const r = await fetch("/api/attendees")
      if (!r.ok) throw new Error((await r.json()).error ?? "Failed")
      return r.json()
    },
  })
  const attendees = list.data?.attendees ?? []
  const activeCount = attendees.filter((a) => a.STATUS === "ACTIVE" && !a.IS_HELPER).length
  const refresh = () => { qc.invalidateQueries({ queryKey: ["attendees"] }); qc.invalidateQueries({ queryKey: ["lab-mode"] }); qc.invalidateQueries({ queryKey: ["capacity"] }) }
  const unusedSpares = attendees.filter((a) => a.IS_SPARE && !a.IS_HELPER).map((a) => a.USER_NAME)
  const toggle = (users: string[], on: boolean) => setSelected((s) => {
    const n = new Set(s)
    users.forEach((u) => (on ? n.add(u) : n.delete(u)))
    return n
  })

  function confirmDelete(users: string[], title: string) {
    setConfirm({
      title,
      body: `Removes ${users.length === 1 ? "their" : `these ${users.length}`} sign-in${users.length === 1 ? "" : "s"}, role${users.length === 1 ? "" : "s"}, lab database${users.length === 1 ? "" : "s"}, CoWork agents and progress. This can't be undone.`,
      action: "DELETE_MANY", user: users[0], users, danger: true,
      preview: users.length > 1 ? users : undefined,
    })
  }

  function confirmEasy(users: string[]) {
    setEasyHours(24)
    setConfirm({
      title: `Easy sign-in for ${users.length}?`,
      body: "They sign in with the password on their card and no MFA for the time you choose (Snowflake allows 24 hours at most: run it again each lab day). Choose None to turn it off and ask for MFA again.",
      action: "EASY_MANY", user: users[0], users,
      preview: users.length > 1 ? users : undefined,
    })
  }

  /** LAB.EASY_SIGN_IN in batches of 100 */
  async function easyMany(users: string[]) {
    setBusy(true); setMessage(null)
    let done = 0
    const failed: string[] = []
    setDeleting({ done: 0, total: users.length, verb: "updated" })
    try {
      await runBatches(
        batches(users, 100),
        (group) => postJson<any>("/api/attendees", { users: group, action: "EASY_SIGN_IN", minutes: easyHours * 60, skipPasswordChange: true }, "PATCH")
          .then((r) => {
            for (const x of r?.results ?? []) (x.status === "done" ? done++ : failed.push(x.username))
          })
          .catch(() => { failed.push(...group) }),
        (group) => setDeleting((d) => d && { ...d, done: d.done + group.length }),
      )
      const until = new Date(Date.now() + easyHours * 3600_000).toLocaleString(undefined, { weekday: "short", hour: "2-digit", minute: "2-digit" })
      setMessage(easyHours
        ? `Easy sign-in on for ${done} until about ${until}: password only, no MFA.${failed.length ? ` Not changed: ${failed.join(", ")}.` : ""}`
        : `Easy sign-in off for ${done}: they need MFA at their next sign-in.${failed.length ? ` Not changed: ${failed.join(", ")}.` : ""}`)
    } finally {
      setBusy(false); setDeleting(null); setConfirm(null)
    }
  }

  function confirmResetMany(users: string[]) {
    setConfirm({
      title: `New one-time passwords for ${users.length}?`,
      body: roomPw.data?.enabled
        ? "The room password is on: attendee seats go back to it, so their printed cards keep working (helpers get a new password of their own). Use this to unlock a seat."
        : "Their current passwords stop working, including anyone who has already signed in. Each signs in with the new password from their card; their MFA and their work stay. The new passwords are shown once, as seat cards (PDF or CSV).",
      action: "RESET_MANY", user: users[0], users, danger: true,
      preview: users.length > 1 ? users : undefined,
    })
  }

  /** LAB.RESET_PASSWORDS in batches of 25, four at a time; the new passwords open as seat cards */
  async function resetMany(users: string[]) {
    setBusy(true); setMessage(null)
    const made: { username: string; password: string; status: string; message: string }[] = []
    const failed: string[] = []
    setDeleting({ done: 0, total: users.length, verb: "reset" })
    try {
      await runBatches(
        batches(users, 25),
        (group) => postJson<any>("/api/attendees", { users: group, action: "RESET_PASSWORDS" }, "PATCH")
          .then((r) => {
            const got = new Map<string, string>((r?.results ?? []).filter((x: any) => x.password).map((x: any) => [x.username, x.password]))
            for (const u of group) {
              const pw = got.get(u.toUpperCase())
              if (pw) made.push({ username: u.toUpperCase(), password: pw, status: "created", message: "" }); else failed.push(u)
            }
          })
          .catch(() => { failed.push(...group) }),
        (group) => setDeleting((d) => d && { ...d, done: d.done + group.length }),
      )
      made.sort((a, b) => a.username.localeCompare(b.username))
      setMessage(`New passwords for ${made.length} of ${users.length}.${failed.length ? ` Not reset: ${failed.join(", ")}. Try again.` : ""}`)
      if (made.length) setCards(made)
    } finally {
      setBusy(false); setDeleting(null); setConfirm(null)
    }
  }

  /** one REMOVE_ATTENDEE call each (a few seconds apiece), four at a time, with a progress bar */
  async function deleteMany(users: string[]) {
    setBusy(true); setMessage(null)
    const failed: string[] = []
    setDeleting({ done: 0, total: users.length, verb: "deleted" })
    try {
      await runBatches(
        users.map((u) => [u]),
        ([u]) => postJson("/api/attendees", { user: u, action: "DELETE" }, "PATCH").catch(() => { failed.push(u) }),
        () => setDeleting((d) => d && { ...d, done: d.done + 1 }),
      )
      setMessage(`Deleted ${users.length - failed.length} of ${users.length}.${failed.length ? ` Not deleted: ${failed.join(", ")}. Try again.` : ""}`)
      setSelected((s) => { const n = new Set(s); users.forEach((u) => !failed.includes(u) && n.delete(u)); return n })
    } finally {
      setBusy(false); setDeleting(null); setConfirm(null); refresh()
    }
  }

  async function run(user: string, action: string) {
    setBusy(true); setMessage(null)
    try {
      const r = await postJson<any>("/api/attendees", { user, action }, "PATCH")
      if (action === "RESET_PASSWORD" && r.password) setSecret({ user: r.username, password: r.password })
      else if (action === "RESET_WORK") setMessage(`Reset ${r.attendees?.length ?? 0} attendee${r.attendees?.length === 1 ? "" : "s"}: their lab database is empty again.`)
      refresh()
    } catch (e) {
      setMessage(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false); setConfirm(null)
    }
  }

  async function previewReset(user: string) {
    setBusy(true)
    try {
      const r = await postJson<any>("/api/attendees", { user, action: "PREVIEW_RESET" }, "PATCH")
      const steps = (r.attendees ?? []).flatMap((a: any) => a.steps.filter((s: string) => s.startsWith("DROP")))
      setConfirm({
        title: user === "*" ? "Reset every attendee's work?" : `Reset ${user}'s work?`,
        body: "Drops everything they built and gives them an empty lab database. Their Check my work results and Fast-forward history are cleared. Their sign-in and USER$ personal database stay.",
        action: "RESET_WORK", user, danger: true, preview: steps,
      })
    } catch (e) {
      setMessage(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  async function resize() {
    setBusy(true); setMessage(null)
    try {
      const r = await postJson<any>("/api/lab-mode", { mode: "MULTI", attendees: activeCount })
      const failed = (r.capacity?.changes ?? []).filter((c: any) => !c.ok)
      setMessage(`Sized for ${activeCount} attendees.${failed.length ? ` Not changed: ${failed.map((c: any) => `${c.item} (${c.error})`).join("; ")}` : ""}`)
      qc.invalidateQueries({ queryKey: ["capacity"] })
    } catch (e) {
      setMessage(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  if (changing) return <ModeWizard current={mode.data?.mode} onDone={() => { setChanging(false); refresh() }} />

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3">
          <div>
            <CardTitle>Lab mode</CardTitle>
            <CardDescription>
              {mode.data?.mode === "MULTI" ? `Multi-user: ${activeCount} active attendee${activeCount === 1 ? "" : "s"}, each building in their own LAB_ database.`
                : mode.data?.mode === "SINGLE" ? "Standalone: one person builds in BANKING_HOL."
                : "Not chosen yet."}
              {bgJob && <span className="mt-1 block font-medium text-foreground">Creating attendees in the background: {bgJob.done} of {bgJob.total} batches done{bgJob.failed ? `, ${bgJob.failed} failed (retry in Get ready for your lab)` : ""}.</span>}
            </CardDescription>
          </div>
          <div className="flex flex-wrap gap-2">
            {mode.data?.mode === "MULTI" ? (
              <>
                <Button variant="outline" size="sm" disabled={busy} onClick={resize}>Resize compute for {activeCount}</Button>
                <Button variant="outline" size="sm" onClick={() => { setDeleteAll(false); setConfirm({
                  title: "Switch back to standalone?",
                  body: "One person builds in BANKING_HOL again and the shared compute goes back to its standalone size. Choose what happens to the attendees and helpers.",
                  action: "SWITCH_SINGLE", user: "*", danger: true,
                }) }}>Switch to standalone</Button>
              </>
            ) : (
              <Button size="sm" onClick={() => setChanging(true)}><UserPlus className="h-4 w-4" />Switch to multi-user</Button>
            )}
          </div>
        </CardHeader>
      </Card>

      {message && <p className="rounded-md border bg-muted/40 p-3 text-sm">{message}</p>}

      {mode.data?.mode === "MULTI" && <ComputeCard />}

      <TeamCard />

      <ShortLinkCard />

      {mode.data?.mode === "MULTI" && (
        <div className="space-y-2">
          <RoomPasswordCard />
          <PrintAllCards />
        </div>
      )}

      {mode.data?.mode !== "MULTI" && attendees.some((a) => a.STATUS === "ACTIVE") && (
        <div className="flex flex-wrap items-center gap-3 rounded-md border border-warning/40 bg-warning/10 p-3 text-sm">
          <span className="flex-1">
            <span className="font-semibold">You have {attendees.filter((a) => a.STATUS === "ACTIVE").length} active attendees, but the lab is standalone.</span>{" "}
            Their steps and checks point at BANKING_HOL until you switch, not at their own databases.
          </span>
          <Button size="sm" disabled={busy} onClick={async () => {
            setBusy(true)
            try { await postJson("/api/lab-mode", { mode: "MULTI" }); setMessage("The lab is now multi-user.") }
            catch (e) { setMessage(e instanceof Error ? e.message : String(e)) }
            finally { setBusy(false); refresh() }
          }}>Switch to multi-user now</Button>
        </div>
      )}

      <Card>
        <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3">
          <div>
            <CardTitle>Attendees</CardTitle>
            <CardDescription>Helpers see the helper console and can message attendees. Only you can add, reset or disable attendees.</CardDescription>
          </div>
          <div className="flex flex-wrap gap-2">
            {selected.size > 0 && <Button variant="outline" size="sm" disabled={busy} onClick={() => confirmEasy([...selected])}><DoorOpen className="h-4 w-4" />Easy sign-in for selected ({selected.size})</Button>}
            {selected.size > 0 && <Button variant="outline" size="sm" disabled={busy} onClick={() => confirmResetMany([...selected])}><KeyRound className="h-4 w-4" />New passwords for selected ({selected.size})</Button>}
            {selected.size > 0 && <Button variant="destructive" size="sm" disabled={busy} onClick={() => confirmDelete([...selected], `Delete ${selected.size} selected?`)}><Trash2 className="h-4 w-4" />Delete selected ({selected.size})</Button>}
            {unusedSpares.length > 0 && <Button variant="outline" size="sm" disabled={busy} onClick={() => confirmDelete(unusedSpares, `Delete ${unusedSpares.length} unused spare seat${unusedSpares.length === 1 ? "" : "s"}?`)}><Trash2 className="h-4 w-4" />Delete unused spare seats ({unusedSpares.length})</Button>}
            {attendees.length > 0 && <Button variant="outline" size="sm" disabled={busy} onClick={() => previewReset("*")}><RotateCcw className="h-4 w-4" />Reset everyone</Button>}
            {attendees.length > 0 && <Button variant="outline" size="sm" disabled={busy} title="Seats added before this existed share one Workspace: this gives each its own banking-hol-pack. Seats that have one keep it." onClick={async () => {
              setBusy(true); setMessage("Giving everyone their own banking-hol-pack Workspace: about a minute for every 50 seats...")
              try {
                const r = await postJson<any>("/api/attendees", { action: "WORKSPACES_ALL" }, "PATCH")
                const missed: string[] = r?.without_workspace ?? []
                setMessage(r?.error ? `Not done: ${r.error}` : missed.length
                  ? `Done for ${r.seats - missed.length} of ${r.seats} seats. Still without one: ${missed.join(", ")}. Run it again to retry.`
                  : `Every seat (${r?.seats ?? 0}) has its own banking-hol-pack Workspace.`)
              } catch (e) { setMessage(e instanceof Error ? e.message : "Failed") } finally { setBusy(false) }
            }}><FolderGit2 className="h-4 w-4" />Give everyone their own Workspace</Button>}
            <ProjectorQr />
            <WalkInDesk onAdded={refresh} />
            <SpareSeats existing={attendees.map((a) => a.USER_NAME)} onAdded={refresh} />
            <Button size="sm" onClick={() => setAdding((a) => !a)}><UserPlus className="h-4 w-4" />{adding ? "Close" : "Add from CSV"}</Button>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          {adding && (
            <div className="rounded-lg border p-4">
              <AttendeeImport onDone={async (n) => {
                // adding attendees to a standalone lab makes it multi-user, as the first-run wizard does
                if (n > 0 && mode.data?.mode !== "MULTI") {
                  await postJson("/api/lab-mode", { mode: "MULTI" }).catch((e) => setMessage(e instanceof Error ? e.message : String(e)))
                  setMessage("The lab is now multi-user: each attendee builds in their own database.")
                }
                refresh()
              }} />
              {mode.data?.mode !== "MULTI" && (
                <p className="mt-3 text-xs text-muted-foreground">The lab is standalone now: adding attendees switches it to multi-user.</p>
              )}
            </div>
          )}
          {list.isPending ? <Skeleton className="h-32" /> : attendees.length === 0 ? (
            <p className="text-sm text-muted-foreground">No attendees added yet.</p>
          ) : (
            [{ title: "Helpers", rows: attendees.filter((a) => a.IS_HELPER), note: "They see the helper console and can message attendees." },
             { title: "Attendees", rows: attendees.filter((a) => !a.IS_HELPER), note: "" }]
              .filter((g) => g.rows.length > 0)
              .map((g) => (
            <div key={g.title} className="space-y-2">
            <h3 className="text-sm font-semibold">{g.title} ({g.rows.length}){g.note && <span className="ml-2 font-normal text-muted-foreground">{g.note}</span>}</h3>
            <Table bordered>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-8">
                    <input type="checkbox" aria-label={`Select all ${g.title.toLowerCase()}`} checked={g.rows.every((a) => selected.has(a.USER_NAME))}
                      onChange={(e) => toggle(g.rows.map((a) => a.USER_NAME), e.target.checked)} />
                  </TableHead>
                  <TableHead>User name</TableHead><TableHead>Name</TableHead><TableHead>Team</TableHead><TableHead>Lab database</TableHead><TableHead>Status</TableHead><TableHead className="text-right">Actions</TableHead></TableRow>
              </TableHeader>
              <TableBody>
                {g.rows.map((a) => (
                  <TableRow key={a.USER_NAME}>
                    <TableCell><input type="checkbox" aria-label={`Select ${a.USER_NAME}`} checked={selected.has(a.USER_NAME)} onChange={(e) => toggle([a.USER_NAME], e.target.checked)} /></TableCell>
                    <TableCell className="font-mono text-xs">{a.USER_NAME}</TableCell>
                    <TableCell className="text-xs">{a.FIRST_NAME} {a.LAST_NAME}<div className="text-muted-foreground">{a.EMAIL}</div></TableCell>
                    <TableCell className="text-xs">{a.TEAM || "-"}</TableCell>
                    <TableCell className="font-mono text-xs">{a.LAB_DB}{a.NOTEBOOK_POOL && <div className="text-muted-foreground" title="Their notebook pool">{a.NOTEBOOK_POOL}</div>}</TableCell>
                    <TableCell className="space-x-1">
                      <Badge variant={a.STATUS === "ACTIVE" ? "success" : "secondary"}>{a.STATUS === "ACTIVE" ? "Active" : "Disabled"}</Badge>
                      {a.IS_HELPER && <Badge variant="outline">Helper</Badge>}
                      {a.IS_SPARE && <Badge variant="outline">Spare, unclaimed</Badge>}
                    </TableCell>
                    <TableCell>
                      <div className="flex flex-wrap justify-end gap-1">
                        <Button size="sm" variant="ghost" disabled={busy} title="New one-time password" aria-label={`New one-time password for ${a.USER_NAME}`} onClick={() => setConfirm({ title: `New password for ${a.USER_NAME}?`, body: "Their current password stops working. You'll see the new password once.", action: "RESET_PASSWORD", user: a.USER_NAME })}><KeyRound className="h-4 w-4" /></Button>
                        <Button size="sm" variant="ghost" disabled={busy} title={a.IS_HELPER ? "Remove helper" : "Make helper"} aria-label={`${a.IS_HELPER ? "Remove helper" : "Make helper"}: ${a.USER_NAME}`} onClick={() => run(a.USER_NAME, a.IS_HELPER ? "HELPER_OFF" : "HELPER_ON")}><ShieldCheck className="h-4 w-4" /></Button>
                        <Button size="sm" variant="ghost" disabled={busy} title="Reset their work" aria-label={`Reset ${a.USER_NAME}'s work`} onClick={() => previewReset(a.USER_NAME)}><RotateCcw className="h-4 w-4" /></Button>
                        <Button size="sm" variant="ghost" disabled={busy} title={a.STATUS === "ACTIVE" ? "Disable sign-in" : "Enable sign-in"} aria-label={`${a.STATUS === "ACTIVE" ? "Disable" : "Enable"} sign-in for ${a.USER_NAME}`} onClick={() => a.STATUS === "ACTIVE"
                          ? setConfirm({ title: `Disable ${a.USER_NAME}'s sign-in?`, body: "They are signed out and can't sign in until you enable them again. Their database and work stay.", action: "DISABLE", user: a.USER_NAME, danger: true })
                          : run(a.USER_NAME, "ENABLE")}><UserMinus className="h-4 w-4" /></Button>
                        <Button size="sm" variant="ghost" disabled={busy} title="Delete" aria-label={`Delete ${a.USER_NAME}`} onClick={() => confirmDelete([a.USER_NAME], `Delete ${a.USER_NAME}?`)}><Trash2 className="h-4 w-4 text-destructive" /></Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            </div>
              ))
          )}
        </CardContent>
      </Card>

      <Dialog open={!!confirm} onOpenChange={(o) => !o && !deleting && setConfirm(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{confirm?.title}</DialogTitle>
            <DialogDescription>{confirm?.body}</DialogDescription>
          </DialogHeader>
          {confirm?.preview && confirm.preview.length > 0 && (
            <ul className="max-h-48 overflow-auto rounded border bg-muted/40 p-2 font-mono text-[11px]">{confirm.preview.map((s) => <li key={s}>{s}</li>)}</ul>
          )}
          {confirm?.action === "EASY_MANY" && (
            <div className="space-y-3 text-sm">
              <label className="flex items-center gap-2">
                <span className="w-40 text-muted-foreground">Skip MFA for</span>
                <select className="h-9 rounded-md border bg-background px-2" value={easyHours} onChange={(e) => setEasyHours(Number(e.target.value))}>
                  <option value={24}>24 hours (the most Snowflake allows)</option>
                  <option value={12}>12 hours</option>
                  <option value={8}>8 hours</option>
                  <option value={4}>4 hours</option>
                  <option value={1}>1 hour</option>
                  <option value={0}>None: turn easy sign-in off</option>
                </select>
              </label>
              <p className="text-xs text-muted-foreground">Only for a test or a short, supervised session: anyone holding a card can sign in as that seat while this is on.</p>
            </div>
          )}
          {confirm?.action === "SWITCH_SINGLE" && attendees.length > 0 && (
            <div className="space-y-2 text-sm">
              <label className="flex cursor-pointer gap-2 rounded-md border p-3">
                <input type="radio" checked={!deleteAll} onChange={() => setDeleteAll(false)} />
                <span><span className="font-semibold">Keep them, signed out.</span> Their {attendees.length} sign-ins are disabled. Their databases and work stay, so switching back to multi-user brings them back.</span>
              </label>
              <label className={cn("flex cursor-pointer gap-2 rounded-md border p-3", deleteAll && "border-destructive bg-destructive/5")}>
                <input type="radio" checked={deleteAll} onChange={() => setDeleteAll(true)} />
                <span><span className="font-semibold text-destructive">Delete them and everything they built.</span> Removes all {attendees.length} users (helpers too), their lab databases, CoWork agents and progress. This can&apos;t be undone.</span>
              </label>
            </div>
          )}
          {deleting && <Progress value={deleting.done} max={deleting.total} label={`${deleting.done} of ${deleting.total} ${deleting.verb}. Keep this page open.`} />}
          <DialogFooter>
            <Button variant="ghost" disabled={!!deleting} onClick={() => setConfirm(null)}>Cancel</Button>
            <Button
              variant={confirm?.danger ? "destructive" : "default"}
              disabled={busy}
              onClick={async () => {
                if (!confirm) return
                if (confirm.action === "DELETE_MANY" && confirm.users) deleteMany(confirm.users)
                else if (confirm.action === "RESET_MANY" && confirm.users) resetMany(confirm.users)
                else if (confirm.action === "EASY_MANY" && confirm.users) easyMany(confirm.users)
                else if (confirm.action === "SWITCH_SINGLE") {
                  setBusy(true)
                  try {
                    await postJson("/api/lab-mode", { mode: "SINGLE", deleteAttendees: deleteAll })
                    setMessage(deleteAll ? "Switched to standalone. The attendees and their work are deleted." : "Switched to standalone. Attendee sign-ins are disabled; switch back to multi-user to restore them.")
                  }
                  catch (e) { setMessage(e instanceof Error ? e.message : String(e)) }
                  finally { setBusy(false); setConfirm(null); refresh() }
                } else run(confirm.user, confirm.action)
              }}
            >{confirm?.action === "SWITCH_SINGLE" && deleteAll ? "Delete and switch" : confirm?.action === "DELETE_MANY" ? (deleting ? "Deleting..." : "Delete") : confirm?.action === "RESET_MANY" ? (deleting ? "Resetting..." : "Reset passwords") : confirm?.action === "EASY_MANY" ? (deleting ? "Updating..." : easyHours ? "Turn on" : "Turn off") : "Confirm"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {cards && <SeatCards cards={cards} onClose={() => setCards(null)} />}

      <Dialog open={!!secret} onOpenChange={(o) => !o && setSecret(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>New one-time password for {secret?.user}</DialogTitle>
            <DialogDescription>Shown once. They keep it: no change at first sign-in. Share it privately.</DialogDescription>
          </DialogHeader>
          <p className="rounded border bg-muted/40 p-3 text-center font-mono text-base">{secret?.password}</p>
          <DialogFooter>
            <Button variant="outline" onClick={() => secret && navigator.clipboard.writeText(secret.password)}>Copy</Button>
            {(() => {
              const a = secret && attendees.find((x) => x.USER_NAME === secret.user)
              return a?.EMAIL && secret ? (
                <Button variant="outline" asChild><a href={welcomeMailto(a.EMAIL, { firstName: a.FIRST_NAME, username: secret.user, password: secret.password, snowsight: mode.data?.snowsightUrl ?? "", app: mode.data?.shortUrl ?? mode.data?.appUrl ?? "" })}><Mail className="h-4 w-4" />Email details</a></Button>
              ) : null
            })()}
            <Button onClick={() => setSecret(null)}>Done</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
