"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
import { LABS_HREF } from "@/lib/constants"
import { cn } from "@/lib/utils"
import { useLabMode } from "@/components/lab/use-lab-mode"
import { useHelperInbox } from "@/components/lab/use-helper-inbox"
import { useAgenda } from "@/components/lab/snowday-home"

// Top-level sections, in the order attendees need them: the labs first, then the big picture,
// then the detail behind it, then the facilitator's demo.
const SECTIONS = [
  { href: LABS_HREF, label: "Labs", match: (p: string) => p === "/" || p.startsWith("/module") || p.startsWith("/usecase") },
  { href: "/architecture", label: "Architecture", match: (p: string) => p.startsWith("/architecture") },
  { href: "/data", label: "Data map", match: (p: string) => p.startsWith("/data") },
  { href: "/demo", label: "Executive demo", match: (p: string) => p.startsWith("/demo") },
]

/** HeaderNav: the section tabs in the top bar; the current section is highlighted. */
export function HeaderNav() {
  const path = usePathname() ?? "/"
  const info = useLabMode().data
  // attendee replies a helper hasn't seen: a count on the Facilitator tab, on every page
  const unread = useHelperInbox(!!(info?.admin || info?.helper)).unread.length
  // the Agenda tab, once the facilitator has published a Snowday
  const agenda = !!useAgenda().data?.snowday
  // facilitators and helpers also get their console (lab mode, attendees, helper view)
  const base = info?.flavour === "HACKATHON"
    ? [SECTIONS[0], info.judge
        ? { href: "/hackathon/judging", label: "Judging", match: (p: string) => p.startsWith("/hackathon") }
        : { href: "/hackathon", label: "Hackathon", match: (p: string) => p.startsWith("/hackathon") }, ...SECTIONS.slice(1)]
    : SECTIONS
  const withAgenda = agenda ? [base[0], { href: "/agenda", label: "Agenda", match: (p: string) => p.startsWith("/agenda") }, ...base.slice(1)] : base
  const facilitator = { href: "/facilitator", label: "Facilitator", match: (p: string) => p.startsWith("/facilitator") }
  const sections = info?.admin ? [facilitator, ...withAgenda] : info?.helper ? [...withAgenda, facilitator] : withAgenda
  return (
    <nav aria-label="Sections" className="flex w-full flex-wrap items-center gap-1">
      {sections.map((s) => {
        const active = s.match(path)
        return (
          <Link
            key={s.href}
            href={s.href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "rounded-full px-3 py-1.5 font-heading text-xs font-extrabold uppercase tracking-wide text-white hover:bg-white/15",
              active && "bg-white text-[var(--sf-mid-blue)] hover:bg-white",
            )}
          >
            {s.label}
            {s.href === "/facilitator" && unread > 0 && (
              <span className="ml-1.5 rounded-full bg-[var(--sf-orange,#ff9f36)] px-1.5 py-0.5 text-[10px] text-white" aria-label={`${unread} new messages`}>{unread}</span>
            )}
          </Link>
        )
      })}
    </nav>
  )
}
