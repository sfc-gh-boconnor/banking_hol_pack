"use client"

import type React from "react"
import { useState } from "react"
import { usePathname } from "next/navigation"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { User, Users } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { AttendeeImport } from "@/components/lab/attendee-import"
import { ClaimSeat } from "@/components/lab/claim-seat"
import { postJson, useLabMode } from "@/components/lab/use-lab-mode"
import { cn } from "@/lib/utils"

/**
 * The first question the facilitator answers: is this lab for one person or a room? Until they answer,
 * attendees see a holding page. Fails open (the lab) if the mode can't be read, as SetupGate does.
 */
export function LabModeGate({ children }: { children: React.ReactNode }) {
  const path = usePathname() ?? "/"
  const q = useLabMode()
  // a walk-in on a spare seat card says who they are before anything else, on every path
  if (q.data?.unclaimedSpare) return <ClaimSeat />
  if (path.startsWith("/facilitator") || !q.data || q.data.mode) return <>{children}</>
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
  return <ModeWizard />
}

export function ModeWizard({ current, onDone }: { current?: "SINGLE" | "MULTI" | null; onDone?: () => void }) {
  const qc = useQueryClient()
  const [choice, setChoice] = useState<"SINGLE" | "MULTI" | null>(null)
  const [created, setCreated] = useState(0)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // attendees added before (e.g. switching back from standalone): they count too
  const existing = useQuery<{ attendees: { STATUS: string }[] }>({
    queryKey: ["attendees"],
    queryFn: async () => (await fetch("/api/attendees")).json(),
  }).data?.attendees?.length ?? 0
  const total = created + existing
  // multi-user switches on as soon as attendees exist, so leaving the page can't lose the switch;
  // the lab-mode cache is refreshed on Done, so the passwords stay on screen until then
  const [switched, setSwitched] = useState(false)

  async function switchOn(attendees: number) {
    setBusy(true); setError(null)
    try {
      await postJson("/api/lab-mode", { mode: "MULTI", attendees })
      setSwitched(true)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }
  async function done() {
    await qc.invalidateQueries({ queryKey: ["lab-mode"] })
    await qc.invalidateQueries({ queryKey: ["attendees"] })
    onDone?.()
  }

  async function finish(mode: "SINGLE" | "MULTI", attendees = 1) {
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
              "A room or a hackathon shares this account. You upload the attendee list; each gets a sign-in with a one-time password and their own lab database, and you get a live helper console.")}
          </div>

          {choice === "SINGLE" && (
            <Button disabled={busy} onClick={() => finish("SINGLE")}>{busy ? "Saving..." : "Start the lab"}</Button>
          )}

          {choice === "MULTI" && (
            <div className="space-y-4 border-t pt-4">
              <h3 className="font-heading text-sm font-extrabold uppercase tracking-wide">Add your attendees</h3>
              <AttendeeImport onDone={(n) => { const t = created + n; setCreated(t); if (n > 0) switchOn(t + existing) }} />
              <div className="flex flex-wrap items-center gap-3 border-t pt-4">
                {switched ? (
                  <>
                    <span className="text-sm font-medium text-success">Multi-user is on for {total} attendee{total === 1 ? "" : "s"}, and compute is sized for them.</span>
                    <Button onClick={done}>Done</Button>
                    <span className="text-xs text-muted-foreground">Save the passwords above first: they aren&apos;t shown again.</span>
                  </>
                ) : existing > 0 && created === 0 ? (
                  <>
                    <Button disabled={busy} onClick={() => switchOn(existing)}>
                      {busy ? "Switching..." : `Switch to multi-user for the ${existing} attendee${existing === 1 ? "" : "s"} already added`}
                    </Button>
                    <span className="text-xs text-muted-foreground">Or add more above first.</span>
                  </>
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
