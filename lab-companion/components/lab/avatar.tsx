"use client"

import { useEffect, useState } from "react"
import { cn } from "@/lib/utils"

export type PersonLite = {
  USER_NAME: string; FIRST_NAME: string | null; LAST_NAME: string | null; EMAIL: string | null; JOB_TITLE: string | null
  ROLE_LABEL: "FACILITATOR" | "HELPER" | "ATTENDEE" | null; SHOW_ON_SLIDES: boolean; HAS_PHOTO: boolean; PHOTO_VERSION: number
}
export type PeopleResponse = { user: string; isAdmin: boolean; isHelper: boolean; people: PersonLite[] }

// One shared fetch for every avatar on the page: the list holds names and photo versions, never image bytes.
let cache: { at: number; data: Promise<PeopleResponse | null> } | null = null
const listeners = new Set<() => void>()
const TTL_MS = 60_000

export function loadPeople(force = false): Promise<PeopleResponse | null> {
  if (!force && cache && Date.now() - cache.at < TTL_MS) return cache.data
  const data = fetch("/api/people", { cache: "no-store" }).then((r) => (r.ok ? (r.json() as Promise<PeopleResponse>) : null)).catch(() => null)
  cache = { at: Date.now(), data }
  data.then(() => listeners.forEach((l) => l()))
  return data
}

export function usePeople(): PeopleResponse | null {
  const [value, setValue] = useState<PeopleResponse | null>(null)
  useEffect(() => {
    let live = true
    const pull = () => loadPeople().then((v) => live && setValue(v))
    pull()
    listeners.add(pull)
    return () => { live = false; listeners.delete(pull) }
  }, [])
  return value
}

export const photoUrl = (user: string, version: number, size: "thumb" | "full") => `/api/people/photo/${encodeURIComponent(user)}?size=${size}&v=${version}`

export function initialsOf(p: { FIRST_NAME?: string | null; LAST_NAME?: string | null; USER_NAME: string }): string {
  const a = (p.FIRST_NAME ?? "").trim()[0]
  const b = (p.LAST_NAME ?? "").trim()[0]
  return ((a ?? "") + (b ?? "")).toUpperCase() || p.USER_NAME.slice(0, 2).toUpperCase()
}

/** A person's 64 px thumbnail, or their initials on Snowflake Blue. Loads lazily; the address carries the photo version, so the browser fetches each one once. */
export function Avatar({ user, size = 28, className }: { user: string; size?: number; className?: string }) {
  const people = usePeople()
  const who = user.toUpperCase()
  const p = people?.people.find((x) => x.USER_NAME === who)
  const [broken, setBroken] = useState(false)
  const style = { width: size, height: size, fontSize: Math.max(10, Math.round(size * 0.38)) }
  if (p?.HAS_PHOTO && !broken) {
    return <img src={photoUrl(who, p.PHOTO_VERSION, "thumb")} alt="" loading="lazy" decoding="async" width={size} height={size} onError={() => setBroken(true)} style={style} className={cn("shrink-0 rounded-full object-cover", className)} />
  }
  return (
    <span aria-hidden style={style} className={cn("inline-flex shrink-0 items-center justify-center rounded-full bg-[var(--sf-blue)] font-semibold text-white", className)}>
      {initialsOf(p ?? { USER_NAME: who })}
    </span>
  )
}
