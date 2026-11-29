"use client"

import { useMemo, useState } from "react"
import { Copy, Download, Mail, Upload, UserPlus } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { postJson, useLabMode } from "@/components/lab/use-lab-mode"
import { MERGE_TEMPLATE, welcomeMailto } from "@/lib/welcome-email"

type Row = { first_name: string; last_name: string; email: string; team: string; username: string; helper: string }
type Result = Omit<Row, "helper"> & { helper?: boolean; username: string; password?: string | null; lab_db?: string; status: string; message: string }

const HEADERS: Record<string, keyof Row> = {
  first_name: "first_name", firstname: "first_name", first: "first_name", "first name": "first_name",
  last_name: "last_name", lastname: "last_name", last: "last_name", surname: "last_name", "last name": "last_name",
  email: "email", "email address": "email", mail: "email",
  team: "team", group: "team", table: "team",
  username: "username", user: "username", user_name: "username", login: "username",
  helper: "helper", is_helper: "helper", role: "helper",
}

/** A small CSV reader: commas or tabs (pasted from a spreadsheet), quoted fields, a header row. */
export function parseAttendees(text: string): { rows: Row[]; problems: string[] } {
  const lines = text.replace(/\r\n?/g, "\n").split("\n").filter((l) => l.trim())
  if (!lines.length) return { rows: [], problems: [] }
  const sep = lines[0].includes("\t") ? "\t" : ","
  const split = (line: string) => {
    const out: string[] = []
    let cur = "", q = false
    for (let i = 0; i < line.length; i++) {
      const ch = line[i]
      if (q) {
        if (ch === '"' && line[i + 1] === '"') { cur += '"'; i++ }
        else if (ch === '"') q = false
        else cur += ch
      } else if (ch === '"') q = true
      else if (ch === sep) { out.push(cur); cur = "" }
      else cur += ch
    }
    out.push(cur)
    return out.map((s) => s.trim())
  }
  const head = split(lines[0]).map((h) => HEADERS[h.toLowerCase()])
  const problems: string[] = []
  if (!head.includes("email") && !head.includes("username")) problems.push("The first row must name the columns, with an email or username column.")
  const rows = lines.slice(1).map((l) => {
    const cells = split(l)
    const r: Row = { first_name: "", last_name: "", email: "", team: "", username: "", helper: "" }
    head.forEach((k, i) => { if (k) r[k] = cells[i] ?? "" })
    return r
  })
  const seen = new Set<string>()
  rows.forEach((r, i) => {
    const id = (r.username || r.email.split("@")[0]).toUpperCase()
    if (!id) problems.push(`Row ${i + 2}: no email or username`)
    else if (seen.has(id)) problems.push(`Row ${i + 2}: ${id} appears twice`)
    seen.add(id)
    if (r.email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(r.email)) problems.push(`Row ${i + 2}: ${r.email} isn't an email address`)
  })
  if (rows.length > 500) problems.push("At most 500 attendees at a time.")
  return { rows, problems }
}

export const isHelper = (v: string) => /^(y|yes|true|1|helper)$/i.test((v ?? "").trim())

function toCsv(results: Result[], snowsight: string, app: string) {
  const esc = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`
  const head = ["first_name", "last_name", "email", "team", "helper", "username", "one_time_password", "lab_database", "sign_in", "lab_companion", "status"]
  const lines = results.map((r) => [r.first_name, r.last_name, r.email, r.team, r.helper ? "yes" : "", r.username, r.password ?? "", r.lab_db ?? "", snowsight, app, r.message].map(esc).join(","))
  return [head.join(","), ...lines].join("\n")
}

const SAMPLE = "first_name,last_name,email,team,helper\nAda,Lovelace,ada.lovelace@examplebank.co.uk,Blue,\nAlan,Turing,alan.turing@examplebank.co.uk,Green,\nGrace,Hopper,grace.hopper@snowflake.com,,yes"

/**
 * Add attendees to a multi-user lab: paste or upload a list, check it, create the users. The one-time
 * passwords come back once, in this browser only: download or copy them before leaving the page.
 */
export function AttendeeImport({ onDone }: { onDone?: (created: number) => void }) {
  const [text, setText] = useState("")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [results, setResults] = useState<Result[] | null>(null)
  const parsed = useMemo(() => parseAttendees(text), [text])
  const info = useLabMode().data
  const snowsight = info?.snowsightUrl ?? ""
  const app = info?.appUrl ?? (typeof window !== "undefined" ? window.location.origin : "")

  async function create() {
    setBusy(true); setError(null)
    try {
      const r = await postJson<{ results?: Result[]; error?: string }>("/api/attendees", { rows: parsed.rows })
      if (r.error) throw new Error(r.error)
      setResults(r.results ?? [])
      setText("")
      onDone?.((r.results ?? []).filter((x) => x.status === "created" || x.status === "existing").length)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  function download() {
    if (!results) return
    const blob = new Blob([toCsv(results, snowsight, app)], { type: "text/csv" })
    const a = document.createElement("a")
    a.href = URL.createObjectURL(blob)
    a.download = `lab-attendees-${new Date().toISOString().slice(0, 10)}.csv`
    a.click()
    URL.revokeObjectURL(a.href)
  }

  if (results) {
    const ok = results.filter((r) => r.status === "created" || r.status === "existing").length
    return (
      <div className="space-y-4">
        <p className="rounded-md border border-warning/40 bg-warning/10 p-3 text-sm">
          <span className="font-semibold">Save these passwords now.</span> They are shown once and are not stored anywhere.
          Each attendee changes theirs the first time they sign in. Share them privately, not in a group chat.
        </p>
        <div className="flex flex-wrap gap-2">
          <Button onClick={download}><Download className="h-4 w-4" />Download CSV</Button>
          <Button variant="outline" onClick={() => navigator.clipboard.writeText(toCsv(results, snowsight, app))}><Copy className="h-4 w-4" />Copy</Button>
          <Button variant="outline" onClick={() => navigator.clipboard.writeText(MERGE_TEMPLATE)} title="An email with {{fields}} named after the CSV columns, for Outlook or Gmail mail merge"><Mail className="h-4 w-4" />Copy email template</Button>
          <Button variant="ghost" onClick={() => setResults(null)}><UserPlus className="h-4 w-4" />Add more</Button>
        </div>
        <p className="text-xs text-muted-foreground">{ok} of {results.length} ready. Attendees sign in at {snowsight || "this account's Snowsight URL"} with their user name and this password, then open the Lab Companion ({app}). Both links are in the CSV. To email everyone from your own mailbox, use the CSV with the email template in a mail merge, or the Email link on each row.</p>
        <Table bordered>
          <TableHeader>
            <TableRow><TableHead>User name</TableHead><TableHead>Name</TableHead><TableHead>One-time password</TableHead><TableHead>Lab database</TableHead><TableHead>Result</TableHead><TableHead /></TableRow>
          </TableHeader>
          <TableBody>
            {results.map((r) => (
              <TableRow key={r.username + r.email}>
                <TableCell className="font-mono text-xs">{r.username}</TableCell>
                <TableCell className="text-xs">{[r.first_name, r.last_name].filter(Boolean).join(" ")}{r.helper ? " (helper)" : ""}</TableCell>
                <TableCell className="font-mono text-xs">{r.password ?? "-"}</TableCell>
                <TableCell className="font-mono text-xs">{r.lab_db ?? "-"}</TableCell>
                <TableCell><Badge variant={r.status === "created" ? "success" : r.status === "existing" ? "secondary" : "warning"}>{r.message}</Badge></TableCell>
                <TableCell>{r.email && r.password && (
                  <a className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline" href={welcomeMailto(r.email, { firstName: r.first_name, username: r.username, password: r.password, snowsight, app })}><Mail className="h-3.5 w-3.5" />Email</a>
                )}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    )
  }

  return (
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground">
        Paste from a spreadsheet or upload a CSV. Columns: <span className="font-mono">first_name, last_name, email, team</span> (team,
        <span className="font-mono"> username</span> and <span className="font-mono">helper</span> are optional; the user name is the part of the email before the @ otherwise). Put <span className="font-mono">yes</span> in the helper column for anyone helping run the lab: they get the helper console.
      </p>
      <div className="flex flex-wrap gap-2">
        <label className="inline-flex cursor-pointer items-center gap-2 rounded-md border px-3 py-1.5 text-xs font-semibold hover:bg-accent">
          <Upload className="h-4 w-4" />Upload CSV
          <input type="file" accept=".csv,.tsv,.txt,text/csv" className="hidden" onChange={async (e) => { const f = e.target.files?.[0]; if (f) setText(await f.text()) }} />
        </label>
        <Button size="sm" variant="ghost" onClick={() => setText(SAMPLE)}>Use an example</Button>
      </div>
      <textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        rows={8}
        placeholder={SAMPLE}
        className="w-full rounded-md border bg-background p-3 font-mono text-xs"
        aria-label="Attendee list"
      />
      {parsed.problems.length > 0 && (
        <ul className="list-disc space-y-0.5 pl-5 text-xs text-destructive">{parsed.problems.slice(0, 8).map((p) => <li key={p}>{p}</li>)}</ul>
      )}
      {parsed.rows.length > 0 && parsed.problems.length === 0 && (
        <div className="max-h-56 overflow-auto rounded-md border">
          <Table>
            <TableHeader><TableRow><TableHead>User name</TableHead><TableHead>Name</TableHead><TableHead>Email</TableHead><TableHead>Team</TableHead><TableHead>Helper</TableHead></TableRow></TableHeader>
            <TableBody>
              {parsed.rows.map((r, i) => (
                <TableRow key={i}>
                  <TableCell className="font-mono text-xs">{(r.username || r.email.split("@")[0]).toUpperCase()}</TableCell>
                  <TableCell className="text-xs">{r.first_name} {r.last_name}</TableCell>
                  <TableCell className="text-xs">{r.email}</TableCell>
                  <TableCell className="text-xs">{r.team}</TableCell>
                  <TableCell className="text-xs">{isHelper(r.helper) ? "Helper" : ""}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
      {error && <p className="rounded-md bg-destructive/10 p-3 text-xs text-destructive">{error}</p>}
      <Button disabled={busy || !parsed.rows.length || parsed.problems.length > 0} onClick={create}>
        <UserPlus className="h-4 w-4" />{busy ? "Creating..." : `Create ${parsed.rows.length || ""} attendee${parsed.rows.length === 1 ? "" : "s"}`}
      </Button>
    </div>
  )
}
