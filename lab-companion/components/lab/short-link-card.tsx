"use client"

import { useState } from "react"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { Copy, Link2, Trash2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { postJson } from "@/components/lab/use-lab-mode"
import { cn } from "@/lib/utils"

type Status = { ready?: boolean; missing?: boolean; message?: string | null; short_url?: string | null; app_url?: string | null }

function Input({ className, ...p }: React.InputHTMLAttributes<HTMLInputElement>) {
  return <input {...p} className={cn("h-9 rounded-md border bg-background px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring", className)} />
}

/**
 * Admin > Short link: turn the Lab Companion's long address into tinyurl.com/<alias> for the seat cards,
 * projector and welcome email (QR codes keep the direct address). The facilitator pastes their TinyURL API
 * token once; it goes straight into a Snowflake secret (setup/19_short_link.sql) and is never shown again.
 */
export function ShortLinkCard() {
  const qc = useQueryClient()
  const [token, setToken] = useState("")
  const [alias, setAlias] = useState("banking-lab")
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null)
  const status = useQuery<Status>({
    queryKey: ["short-link"],
    queryFn: async () => (await fetch("/api/short-link")).json(),
  })
  const s = status.data
  const refresh = () => { qc.invalidateQueries({ queryKey: ["short-link"] }); qc.invalidateQueries({ queryKey: ["lab-mode"] }) }

  async function act(body: Record<string, unknown>, done: string) {
    setBusy(true); setNote(null)
    try {
      const r = await postJson<any>("/api/short-link", body)
      setNote({ ok: true, text: r?.short_url ? `${done}: ${r.short_url}` : done })
      refresh()
    } catch (e) {
      setNote({ ok: false, text: e instanceof Error ? e.message : String(e) })
    } finally {
      setBusy(false)
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2"><Link2 className="h-4 w-4" />Short link</CardTitle>
        <CardDescription>
          A tinyurl.com link to the Lab Companion for the seat cards, the projector and welcome emails, so attendees type
          less. The QR codes still go straight to the lab. Make the link before you print the cards.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4 text-sm">
        {s?.missing ? (
          <p className="text-muted-foreground">{s.message}</p>
        ) : (
          <>
            {s?.short_url && (
              <div className="flex flex-wrap items-center gap-2 rounded-md border bg-muted/40 p-3">
                <span className="text-xs text-muted-foreground">In use</span>
                <span className="font-mono text-base font-semibold">{s.short_url.replace(/^https:\/\//, "")}</span>
                <Button size="sm" variant="ghost" onClick={() => navigator.clipboard.writeText(s.short_url!)}><Copy className="h-4 w-4" />Copy</Button>
                <Button size="sm" variant="ghost" disabled={busy} onClick={() => act({ action: "CLEAR" }, "Back to the full address")}><Trash2 className="h-4 w-4" />Stop using it</Button>
              </div>
            )}

            <div className="space-y-1">
              <p className="font-medium">1. TinyURL API token {s?.ready ? <span className="font-normal text-success">saved</span> : null}</p>
              <p className="text-xs text-muted-foreground">
                From your TinyURL account: tinyurl.com/app/settings/api. It&apos;s stored in a Snowflake secret and never shown again.
                {s?.ready ? " Paste a new one to replace it." : ""}
              </p>
              <div className="flex flex-wrap gap-2">
                <Input type="password" autoComplete="off" spellCheck={false} className="min-w-64 flex-1 font-mono" placeholder="Paste the token"
                  value={token} onChange={(e) => setToken(e.target.value)} aria-label="TinyURL API token" />
                <Button size="sm" disabled={busy || !token.trim()} onClick={async () => { const t = token; setToken(""); await act({ action: "SAVE_TOKEN", token: t }, "Token saved") }}>Save token</Button>
              </div>
            </div>

            <div className="space-y-1">
              <p className="font-medium">2. Make the link</p>
              <p className="text-xs text-muted-foreground">5 to 30 letters, digits, - or _. Leave it empty for a random one. Names are first come, first served across all of TinyURL.</p>
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-muted-foreground">tinyurl.com/</span>
                <Input className="w-56 font-mono" value={alias} onChange={(e) => setAlias(e.target.value)} aria-label="Short name" />
                <Button size="sm" disabled={busy || !s?.ready} onClick={() => act({ action: "CREATE", alias }, "Short link ready")}>
                  {busy ? "Working..." : s?.short_url ? "Make a new link" : "Make the link"}
                </Button>
              </div>
              {!s?.ready && s?.message && <p className="text-xs text-muted-foreground">{s.message}</p>}
            </div>
          </>
        )}
        {note && <p className={cn("rounded-md p-2 text-xs", note.ok ? "bg-success/10" : "bg-destructive/10 text-destructive")}>{note.text}</p>}
      </CardContent>
    </Card>
  )
}
