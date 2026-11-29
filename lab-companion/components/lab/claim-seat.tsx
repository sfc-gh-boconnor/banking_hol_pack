"use client"

import { useState } from "react"
import { useQueryClient } from "@tanstack/react-query"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { postJson, useLabMode } from "@/components/lab/use-lab-mode"
import { cn } from "@/lib/utils"

function Field({ className, ...p }: React.InputHTMLAttributes<HTMLInputElement>) {
  return <input {...p} className={cn("h-10 w-full rounded-md border bg-background px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring", className)} />
}

/**
 * A walk-in signed in with a spare seat card: they say who they are, then the lab opens. Shown on every
 * page until they do, so helpers and the attendee list know who is on that seat.
 */
export function ClaimSeat() {
  const qc = useQueryClient()
  const info = useLabMode().data
  const [form, setForm] = useState({ first_name: "", last_name: "", email: "", team: "" })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => setForm({ ...form, [k]: e.target.value })

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true); setError(null)
    try {
      await postJson("/api/claim", form)
      await qc.invalidateQueries({ queryKey: ["lab-mode"] })
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
      setBusy(false)
    }
  }

  return (
    <main className="mx-auto max-w-md px-4 py-10">
      <Card>
        <CardHeader>
          <CardTitle>Welcome to the lab</CardTitle>
          <CardDescription>
            You&apos;re signed in as <span className="font-mono">{info?.user}</span>, a walk-in seat with its own lab database. Tell us who
            you are so your helpers can find you.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form className="space-y-2" onSubmit={submit}>
            <div className="grid grid-cols-2 gap-2">
              <Field required placeholder="First name" autoComplete="given-name" value={form.first_name} onChange={set("first_name")} />
              <Field placeholder="Last name" autoComplete="family-name" value={form.last_name} onChange={set("last_name")} />
            </div>
            <Field required type="email" placeholder="Work email" autoComplete="email" value={form.email} onChange={set("email")} />
            <Field placeholder="Team (optional)" value={form.team} onChange={set("team")} />
            {error && <p className="text-sm text-destructive">{error}</p>}
            <Button type="submit" className="w-full" disabled={busy}>{busy ? "Saving..." : "Start the lab"}</Button>
          </form>
        </CardContent>
      </Card>
    </main>
  )
}
