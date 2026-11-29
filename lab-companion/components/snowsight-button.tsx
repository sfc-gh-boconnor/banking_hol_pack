"use client"

import { ExternalLink } from "lucide-react"
import { useLabMode } from "@/components/lab/use-lab-mode"

/** Every page's way into Snowsight for this account (a new tab, so the steps stay open beside it). */
export function SnowsightButton() {
  const url = useLabMode().data?.snowsightUrl
  if (!url) return null
  return (
    <a
      href={url}
      target="_blank"
      rel="noreferrer"
      className="inline-flex items-center gap-1.5 rounded-full bg-white px-3 py-1.5 font-heading text-xs font-extrabold uppercase tracking-wide text-[var(--sf-mid-blue)] hover:bg-white/90"
    >
      <ExternalLink className="h-3.5 w-3.5" />
      <span className="hidden sm:inline">Open Snowsight</span>
      <span className="sm:hidden">Snowsight</span>
    </a>
  )
}
