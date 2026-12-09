"use client"

import type React from "react"
import { useEffect, useState } from "react"
import { usePathname, useRouter } from "next/navigation"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { User, Users } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { AttendeeImport } from "@/components/lab/attendee-import"
import { ClaimSeat } from "@/components/lab/claim-seat"
import { SpareSeats } from "@/components/lab/walk-in-desk"
import { postJson, useLabMode } from "@/components/lab/use-lab-mode"
import { cn } from "@/lib/utils"

/**
 * The first question the facilitator answers: is this lab for one person or a room? Until they answer,
 * attendees see a holding page. Fails open (the lab) if the mode can't be read, as SetupGate does.
 */
export function LabModeGate({ children }: { children: React.ReactNode }) {
  const path = usePathname() ?? "/"
  const q = useLabMode()
  const [settingUp, setSettingUp] = useState(false)
  // a walk-in on a spare seat card says who they are before anything else, on every path
  if (q.data?.unclaimedSpare) return <ClaimSeat />
  // Mode changes before the facilitator finishes saving the newly created sign-ins.
  if (settingUp && q.data?.admin) return <ModeWizard onStart={() => setSettingUp(true)} onDone={() => setSettingUp(false)} />
  if (!q.data || q.data.mode) return <>{children}</>
  // the facilitator's other pages stay open; their first stop (/ or /facilitator) opens the onboarding wizard
  if (path.startsWith("/facilitator") && (path !== "/facilitator" || !q.data.admin)) return <>{children}</>
  if (!q.data.admin) {
    return (
      <main className="mx-auto max-w-2xl px-6 py-12">
        <Card>
          <CardHeader>
            <CardTitle>Your facilitator is still setting up the lab</CardTitle>
            <CardDescription>This page opens as soon as they have. You don&apos;t need to do anything; it checks every minute.</CardDescription>
          </CardHeader>
        </Card>
      </main>
    )
  }
  return <FirstRunRedirect />
}

/** A facilitator's first visit, before the lab type is chosen: the onboarding wizard (/facilitator/onboarding). */
function FirstRunRedirect() {
  const router = useRouter()
  useEffect(() => { router.replace("/facilitator/onboarding") }, [router])
  return <main className="mx-auto max-w-2xl px-6 py-12 text-sm text-muted-foreground">Opening your lab set-up...</main>
}

export function ModeWizard({ current, onStart, onDone }: { current?: "SINGLE" | "MULTI" | null; onStart?: () => void; onDone?: () => void }) {
  const qc = useQueryClient()
  const [choice, setChoice] = useState<"SINGLE" | "MULTI" | null>(null)
  const [method, setMethod] = useState<"number" | "csv">("number")
  const [added, setAdded] = useState(false)
  const [adding, setAdding] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // attendees added before (e.g. switching back from standalone): they count too
  const roster = useQuery<{ attendees: { USER_NAME: string }[] }>({
    queryKey: ["attendees"],
    queryFn: async () => {
      const response = await fetch("/api/attendees")
      if (!response.ok) throw new Error("Could not load the attendee list")
      return response.json()
    },
  })
  const names = roster.data?.attendees?.map((attendee) => attendee.USER_NAME) ?? []
  // multi-user switches on as soon as attendees exist, so leaving the page can't lose the switch;
  // the lab-mode cache is refreshed on Done, so the passwords stay on screen until then
  const [switched, setSwitched] = useState(false)

  function attendeeProvisioning(active: boolean) {
    if (active) onStart?.()
    setAdding(active)
  }

  async function switchOn() {
    onStart?.()
    setSwitched(false)
    setBusy(true); setError(null)
    try {
      const result = await postJson<{ capacity?: { error?: string } }>("/api/lab-mode", { mode: "MULTI" })
      if (result.capacity?.error) throw new Error(`Multi-user is on, but compute could not be sized: ${result.capacity.error}`)
      setSwitched(true)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }
  function attendeesAdded(count: number) {
    if (!count) return
    setAdded(true)
    void qc.invalidateQueries({ queryKey: ["attendees"] })
    void switchOn()
  }

  async function done() {
    await qc.invalidateQueries({ queryKey: ["lab-mode"] })
    await qc.invalidateQueries({ queryKey: ["attendees"] })
    onDone?.()
  }

  async function finish(mode: "SINGLE" | "MULTI", attendees = 1) {
    onStart?.()
    setBusy(true); setError(null)
    try {
      await postJson("/api/lab-mode", { mode, attendees })
      await qc.invalidateQueries({ queryKey: ["lab-mode"] })
      onDone?.()
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  const option = (mode: "SINGLE" | "MULTI", icon: React.ReactNode, title: string, body: string) => (
    <button
      type="button"
      disabled={busy || adding || added || switched}
      onClick={() => setChoice(mode)}
      className={cn("flex-1 rounded-lg border p-4 text-left transition hover:border-primary", choice === mode && "border-primary bg-primary/5 ring-1 ring-primary")}
    >
      <div className="mb-2 flex items-center gap-2 font-semibold">{icon}{title}{current === mode && <span className="text-xs font-normal text-muted-foreground">(now)</span>}</div>
      <p className="text-sm text-muted-foreground">{body}</p>
    </button>
  )

  return (
    <main className="mx-auto max-w-4xl space-y-6 px-6 py-10">
      <Card>
        <CardHeader>
          <CardTitle>How will this lab be run?</CardTitle>
          <CardDescription>You can change this later from Facilitator &gt; Admin.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          <div className="flex flex-col gap-3 sm:flex-row">
            {option("SINGLE", <User className="h-4 w-4" />, "Just me (standalone)",
              "One person works through the lab in this account: a DataOps event seat, a trial or your own rehearsal. Everything builds in BANKING_HOL.")}
            {option("MULTI", <Users className="h-4 w-4" />, "Several attendees (multi-user)",
              "A room or a hackathon shares this account. Create numbered sign-ins or upload a CSV. Each attendee gets their own lab database, and you get a live helper console.")}
          </div>

          {choice === "SINGLE" && (
            <Button disabled={busy} onClick={() => finish("SINGLE")}>{busy ? "Saving..." : "Start the lab"}</Button>
          )}

          {choice === "MULTI" && (
            <div className="space-y-4 border-t pt-4">
              <h3 className="font-heading text-sm font-extrabold uppercase tracking-wide">Add your attendees</h3>
              <fieldset className="flex flex-wrap gap-4 text-sm" disabled={adding || busy || added || switched}>
                <legend className="sr-only">How to add attendees</legend>
                <label className="flex items-center gap-2"><input type="radio" name="attendee-method" checked={method === "number"} onChange={() => setMethod("number")} /> Add by number</label>
                <label className="flex items-center gap-2"><input type="radio" name="attendee-method" checked={method === "csv"} onChange={() => setMethod("csv")} /> Upload a CSV</label>
              </fieldset>
              {method === "csv" ? (
                <AttendeeImport switchMode={false} onDone={attendeesAdded} onBusyChange={attendeeProvisioning} />
              ) : roster.isError && !roster.data ? (
                <p role="alert" className="text-sm text-destructive">Could not load the attendee list. <Button variant="outline" size="sm" onClick={() => roster.refetch()}>Retry</Button></p>
              ) : roster.isPending ? (
                <p role="status" className="text-sm text-muted-foreground">Loading the attendee list...</p>
              ) : (
                <SpareSeats inline existing={names} onAdded={attendeesAdded} onBusyChange={attendeeProvisioning} />
              )}
              <div className="flex flex-wrap items-center gap-3 border-t pt-4">
                {switched ? (
                  <>
                    <span className="text-sm font-medium text-success">Multi-user is on, and compute is sized for the room.</span>
                    <Button disabled={busy || adding} onClick={done}>Done</Button>
                    {added && <span className="text-xs text-muted-foreground">Save the sign-in details before you finish. They aren&apos;t shown again.</span>}
                  </>
                ) : added || names.length > 0 ? (
                  <Button variant={added ? "default" : "outline"} disabled={busy || adding} onClick={switchOn}>
                    {busy ? "Switching..." : added ? "Retry multi-user setup" : "Use existing attendees"}
                  </Button>
                ) : (
                  <span className="text-xs text-muted-foreground">
                    {busy ? "Switching to multi-user and sizing compute..." : "The lab switches to multi-user as soon as you create the attendees, and the shared warehouse and notebook compute are sized for the room."}
                  </span>
                )}
              </div>
            </div>
          )}
          {error && <p className="rounded-md bg-destructive/10 p-3 text-xs text-destructive">{error}</p>}
        </CardContent>
      </Card>
    </main>
  )
}
