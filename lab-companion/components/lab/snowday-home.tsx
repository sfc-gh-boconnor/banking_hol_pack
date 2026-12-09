"use client"

import { useState } from "react"
import Link from "next/link"
import { useQuery } from "@tanstack/react-query"
import { Coffee, FlaskConical, Mic, Sparkles, Utensils } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { useLabMode } from "@/components/lab/use-lab-mode"
import { cn } from "@/lib/utils"

type Block = { key: string; kind: "module" | "break" | "lunch" | "quiz" | "talk"; start: string; end: string; minutes: number; code: string | null; note: string | null; title: string; fastForward: boolean }
export type AgendaData = {
  snowday: null | {
    id: string; title: string; timezone: string; status: string; preview: boolean
    dayIndex: number; isToday: boolean; nowKey: string | null; nextKey: string | null; nextBreakIn: number | null
    days: { date: string; blocks: Block[] }[]
  }
}
const ICON = { module: FlaskConical, break: Coffee, lunch: Utensils, quiz: Sparkles, talk: Mic }

/** The published Snowday (or a preview): drives the Agenda tab in the header and the Agenda page. */
export function useAgenda(preview?: string) {
  const slow = (useLabMode().data?.pollSeconds ?? 15) / 15
  return useQuery<AgendaData>({
    queryKey: ["snowday-today", preview ?? null],
    queryFn: async () => {
      const r = await fetch(`/api/snowday/today${preview ? `?preview=${preview}` : ""}`, { cache: "no-store" })
      return r.ok ? r.json() : { snowday: null }
    },
    refetchInterval: 60_000 * slow,
    staleTime: 30_000,
  })
}

const longDate = (date: string) => new Date(`${date}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" })

/**
 * Agenda tab: the facilitator's Snowday, one day at a time. On an event day it highlights the block running now,
 * links its lab and counts down to the next break.
 */
export function SnowdayAgenda({ preview }: { preview?: string }) {
  const q = useAgenda(preview)
  const [picked, setPicked] = useState<number | null>(null)
  if (q.isLoading) return <p className="text-sm text-muted-foreground">Loading the agenda...</p>
  const s = q.data?.snowday
  if (!s) return <Card><CardContent className="py-8 text-center text-sm text-muted-foreground">There&apos;s no agenda yet. It appears here when your facilitator publishes it.</CardContent></Card>
  const di = picked ?? s.dayIndex
  const day = s.days[di]
  const live = s.isToday && di === s.dayIndex
  const now = live ? day.blocks.find((b) => b.key === s.nowKey) : undefined
  const next = live ? day.blocks.find((b) => b.key === s.nextKey) : undefined
  const nowLab = now?.kind === "module" ? now : !now && next?.kind === "module" ? next : null
  return (
    <div className="space-y-4">
      {s.preview && <p className="rounded-md bg-primary/10 p-2 text-sm">Preview: this is how attendees will see {s.status === "PUBLISHED" ? "the published" : "this draft"} Snowday in the Agenda tab.</p>}
      {s.days.length > 1 && (
        <div className="flex flex-wrap gap-2" role="tablist" aria-label="Days">
          {s.days.map((d, i) => (
            <Button key={d.date} size="sm" role="tab" aria-selected={i === di} variant={i === di ? "default" : "outline"} onClick={() => setPicked(i)}>
              Day {i + 1}{s.isToday && i === s.dayIndex ? " (today)" : ""}
            </Button>
          ))}
        </div>
      )}
      <Card>
        <CardHeader>
          <p className="text-xs font-medium uppercase tracking-wider text-primary">{live ? "Today" : longDate(day.date)}</p>
          <CardTitle className="text-2xl">{s.title}</CardTitle>
          <CardDescription>
            {live
              ? <>{now ? <>Now: <b>{now.title}</b> until {now.end}.</> : next ? <>Next: <b>{next.title}</b> at {next.start}.</> : "That's the end of today's agenda."}{s.nextBreakIn !== null && s.nextBreakIn > 0 ? ` Next break in ${s.nextBreakIn} minutes.` : ""}</>
              : `${longDate(day.date)}, ${day.blocks[0]?.start ?? ""} to ${day.blocks[day.blocks.length - 1]?.end ?? ""}.`}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {nowLab?.code && (
            <div className="flex flex-wrap items-center gap-3 rounded-md border border-primary p-3">
              <FlaskConical className="h-5 w-5 text-primary" />
              <span className="flex-1 font-medium">{nowLab.title}</span>
              {nowLab.fastForward && <Badge variant="outline">Fast-forward available</Badge>}
              <Button asChild><Link href={`/module/${nowLab.code}`}>Start the lab</Link></Button>
            </div>
          )}
          <ol className="divide-y rounded-md border">
            {day.blocks.map((b) => {
              const Icon = ICON[b.kind]
              const isNow = live && b.key === s.nowKey
              return (
                <li key={b.key} className={cn("flex flex-wrap items-center gap-3 px-3 py-2 text-sm", isNow && "bg-primary/10 font-semibold", b.kind !== "module" && !isNow && "text-muted-foreground")}>
                  <span className="w-24 font-mono text-xs">{b.start}-{b.end}</span>
                  <Icon className="h-4 w-4 shrink-0 text-primary" />
                  <span className="flex-1">{b.title}{b.note ? <span className="block text-xs font-normal text-muted-foreground">{b.note}</span> : null}</span>
                  {isNow && <Badge>Now</Badge>}
                  {b.kind === "module" && b.code && <Button asChild size="sm" variant="ghost"><Link href={`/module/${b.code}`}>Open</Link></Button>}
                </li>
              )
            })}
          </ol>
          <p className="text-xs text-muted-foreground">Times are {s.timezone.replace(/_/g, " ")} time. Fell behind? Each lab&apos;s <b>Fast-forward</b> builds what earlier labs left behind, so you can join the next one.</p>
        </CardContent>
      </Card>
    </div>
  )
}
