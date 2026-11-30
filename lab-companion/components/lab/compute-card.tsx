"use client"

import { useQuery } from "@tanstack/react-query"
import { Badge } from "@/components/ui/badge"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"

type Pool = { name: string; family: string; state: string; maxNodes: number; activeNodes: number; attendees: number }
type Estimate = { attendees: number; peak_nodes: number; node_limit: number; warnings: string[] }

/** Facilitator > Admin: the notebook pools (one per 100 attendees) and the peak-node estimate. */
export function ComputeCard() {
  const q = useQuery<{ pools: Pool[]; estimate: Estimate | null }>({
    queryKey: ["capacity"],
    queryFn: async () => {
      const r = await fetch("/api/capacity")
      if (!r.ok) throw new Error((await r.json()).error ?? "Failed")
      return r.json()
    },
    refetchInterval: 60_000,
  })
  const pools = q.data?.pools ?? []
  const est = q.data?.estimate
  if (!pools.length && !est) return null
  return (
    <Card>
      <CardHeader>
        <CardTitle>Compute</CardTitle>
        <CardDescription>
          Each Workspace notebook takes a whole node, so every 100 attendees get their own notebook pool, made when the 101st is added.
          An attendee keeps their pool: their notebook service lives there.
          {est && ` At peak the lab could use ${est.peak_nodes} of the ${est.node_limit} compute pool nodes Snowflake allows per account.`}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {(est?.warnings ?? []).map((w) => (
          <p key={w} role="alert" className="rounded-md border border-warning/40 bg-warning/10 p-3 text-sm">{w}</p>
        ))}
        {pools.length > 0 && (
          <Table bordered>
            <TableHeader>
              <TableRow><TableHead>Notebook pool</TableHead><TableHead>Instance family</TableHead><TableHead className="text-right">Attendees</TableHead><TableHead className="text-right">Max nodes</TableHead><TableHead className="text-right">Running nodes</TableHead><TableHead>State</TableHead></TableRow>
            </TableHeader>
            <TableBody>
              {pools.map((p) => (
                <TableRow key={p.name}>
                  <TableCell className="font-mono text-xs">{p.name}</TableCell>
                  <TableCell className="font-mono text-xs">{p.family}</TableCell>
                  <TableCell className="text-right text-xs">{p.attendees}</TableCell>
                  <TableCell className="text-right text-xs">{p.maxNodes}</TableCell>
                  <TableCell className="text-right text-xs">{p.activeNodes}</TableCell>
                  <TableCell><Badge variant={p.state === "SUSPENDED" ? "secondary" : "success"}>{p.state.toLowerCase()}</Badge></TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </CardContent>
    </Card>
  )
}
