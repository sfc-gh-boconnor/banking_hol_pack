"use client"

import { useQuery } from "@tanstack/react-query"
import type { LabNamespace } from "@/lib/lab-scope"

export type LabModeInfo = {
  mode: "SINGLE" | "MULTI" | null
  /** HACKATHON when the facilitator has switched the multi-user lab to hackathon mode (setup/18_hackathon.sql) */
  flavour?: "LAB" | "HACKATHON"
  /** a hackathon judge: the Hackathon tab opens the judging page */
  judge?: boolean
  user: string
  admin: boolean
  helper: boolean
  /** signed in with a spare seat card nobody has claimed: asked their name first */
  unclaimedSpare?: boolean
  /** How often attendees' browsers check in: slower in a big room (100+ attendees), so the app isn't flooded. */
  pollSeconds?: number
  namespace: LabNamespace
  snowsightUrl: string | null
  appUrl: string | null
  /** tinyurl.com link to appUrl (Admin > Short link): printed and typed links use it; QR codes keep appUrl */
  shortUrl?: string | null
}

/** The lab mode and who's looking (shared by the gate, the attendee assist bar and the console). */
export function useLabMode() {
  return useQuery<LabModeInfo>({
    queryKey: ["lab-mode"],
    queryFn: async () => {
      const r = await fetch("/api/lab-mode")
      if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error ?? "Failed")
      return r.json()
    },
    staleTime: 60_000,
    // attendees waiting for the facilitator to choose: look again every minute
    refetchInterval: (q) => (q.state.data && !q.state.data.mode ? 60_000 : false),
  })
}

export async function postJson<T = any>(url: string, body: unknown, method = "POST"): Promise<T> {
  const r = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) })
  // an expired sign-in can come back as the sign-in page (HTML, even with 200): that is not a success
  if (!(r.headers.get("content-type") ?? "").includes("application/json")) {
    throw new Error(r.ok || r.redirected ? "you may be signed out" : `Request failed (${r.status})`)
  }
  const data = await r.json().catch(() => ({}))
  if (!r.ok) throw new Error(data.error ?? `Request failed (${r.status})`)
  return data as T
}
