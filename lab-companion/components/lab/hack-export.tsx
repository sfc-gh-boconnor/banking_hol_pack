"use client"

import { useState } from "react"
import { Download, PackageOpen } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { postJson } from "@/components/lab/use-lab-mode"
import { Field, Label, Status, errorText } from "@/components/lab/hack-ui"

type Exp = { EXPORT_ID: string; STATUS: string; MESSAGE: string | null; TARGET_DB: string; REQUESTED_AT: string }

/** Take your team's work home: a zip with a deploy script, a sample of your data, a README and a manifest. */
export function HackExport({ teamKey, exports, onDone }: { teamKey: string; exports: Exp[]; onDone: () => void }) {
  const [target, setTarget] = useState(`${teamKey.slice(0, 30)}_HACK`)
  const [source, setSource] = useState("BANKING_HOL")
  const [data, setData] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState<string | null>(null)

  async function build(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    setDone(null)
    try {
      const r = await postJson<{ export_id: string; message: string }>("/api/hackathon/export", { targetDb: target, sourceDb: source, includeData: data })
      setDone(r.message)
      onDone()
      window.location.assign(`/api/hackathon/export?id=${encodeURIComponent(r.export_id)}`)
    } catch (err) {
      setError(errorText(err))
    } finally {
      setBusy(false)
    }
  }

  const ready = exports.filter((x) => x.STATUS === "READY")
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2"><PackageOpen className="h-5 w-5 text-primary" aria-hidden />Take your work home</CardTitle>
        <CardDescription>
          Export what your team built as one zip: a script that recreates it in your own Snowflake account, a sample of your data, a README and a list of anything to do by hand.
          Users, roles, passwords and your mentor are never included.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <form className="grid gap-3 sm:grid-cols-2" onSubmit={build}>
          <div className="space-y-1">
            <Label hint="(created in your account)">Database name</Label>
            <Field value={target} onChange={(e) => setTarget(e.target.value.toUpperCase())} pattern="[A-Za-z][A-Za-z0-9_]{0,100}" required />
          </div>
          <div className="space-y-1">
            <Label hint="(where your objects read their data)">Source database</Label>
            <Field value={source} onChange={(e) => setSource(e.target.value.toUpperCase())} pattern="[A-Za-z][A-Za-z0-9_]{0,100}" required />
          </div>
          <label className="flex items-center gap-2 text-sm sm:col-span-2">
            <input type="checkbox" checked={data} onChange={(e) => setData(e.target.checked)} /> Include a sample of the data my team created
          </label>
          <div className="sm:col-span-2">
            <Button type="submit" disabled={busy}>{busy ? "Building your export..." : "Export my team's work"}</Button>
          </div>
        </form>
        <Status busy={false} error={error} done={done} />
        {ready.length > 0 && (
          <ul className="divide-y rounded-md border text-sm">
            {ready.map((x) => (
              <li key={x.EXPORT_ID} className="flex items-center justify-between gap-3 p-2">
                <span>{x.TARGET_DB} <span className="text-muted-foreground">{x.MESSAGE}</span></span>
                <Button asChild size="sm" variant="outline"><a href={`/api/hackathon/export?id=${encodeURIComponent(x.EXPORT_ID)}`}><Download className="h-4 w-4" aria-hidden />Download</a></Button>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  )
}
