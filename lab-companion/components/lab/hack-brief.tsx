import Link from "next/link"
import { Badge } from "@/components/ui/badge"

export type Brief = {
  BRIEF_ID: string
  TITLE: string
  PERSONA: string | null
  TRACK: string | null
  PITCH: string | null
  DATA_TO_USE: string | null
  SUGGESTED_MODULES: string | null
  STRETCH: string | null
  REGULATORY_ANGLE: string | null
  DIFFICULTY: string | null
}

export const modulesOf = (b: { SUGGESTED_MODULES?: string | null }): string[] => (b.SUGGESTED_MODULES ?? "").split(",").map((m) => m.trim()).filter(Boolean)

/** A brief as a card: the problem, who has it, the data to use, the modules that help and the regulatory angle. */
export function BriefCard({ brief, footer, selected }: { brief: Brief; footer?: React.ReactNode; selected?: boolean }) {
  return (
    <div className={`flex flex-col rounded-lg border border-t-4 p-4 ${selected ? "border-primary border-t-primary bg-primary/5" : "border-t-primary"}`}>
      <div className="flex flex-wrap items-center gap-2">
        {brief.TRACK && <Badge variant="secondary">{brief.TRACK}</Badge>}
        {brief.DIFFICULTY && <Badge variant="outline">{brief.DIFFICULTY}</Badge>}
      </div>
      <h3 className="mt-2 text-base font-semibold">{brief.TITLE}</h3>
      {brief.PERSONA && <p className="text-[11px] text-muted-foreground">For: {brief.PERSONA}</p>}
      {brief.PITCH && <p className="mt-2 text-sm leading-relaxed">{brief.PITCH}</p>}
      <dl className="mt-3 space-y-1.5 text-xs leading-relaxed">
        {brief.DATA_TO_USE && <div><dt className="inline font-semibold">Data: </dt><dd className="inline">{brief.DATA_TO_USE}</dd></div>}
        {brief.STRETCH && <div><dt className="inline font-semibold">Stretch: </dt><dd className="inline">{brief.STRETCH}</dd></div>}
        {brief.REGULATORY_ANGLE && <div><dt className="inline font-semibold">Why it matters: </dt><dd className="inline">{brief.REGULATORY_ANGLE}</dd></div>}
      </dl>
      {modulesOf(brief).length > 0 && (
        <p className="mt-3 flex flex-wrap items-center gap-1.5 text-xs">
          <span className="font-semibold">Start with:</span>
          {modulesOf(brief).map((m) => (
            <Link key={m} href={`/module/${m}`} className="rounded-full border px-2 py-0.5 font-mono text-[11px] hover:bg-muted">{m}</Link>
          ))}
        </p>
      )}
      {footer && <div className="mt-3">{footer}</div>}
    </div>
  )
}
