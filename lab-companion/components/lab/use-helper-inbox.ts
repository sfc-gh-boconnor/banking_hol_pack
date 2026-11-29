"use client"

import { useCallback, useEffect, useState } from "react"
import { useQuery } from "@tanstack/react-query"

export type LabMessage = { MESSAGE_ID: string; FROM_USER: string; TO_USER: string | null; BODY: string; SENT_AT: string }
const SEEN_KEY = "hol-helper-seen"
const SEEN_EVENT = "hol-helper-seen" // same-tab updates: the storage event only fires in other tabs

/**
 * Helpers' view of the messages: everything from the last two days, polled every 10 s, plus which attendee
 * replies (TO_USER @HELPERS) this helper hasn't looked at yet. "Seen" is kept in this browser.
 */
export function useHelperInbox(enabled = true) {
  const q = useQuery<{ messages: LabMessage[] }>({
    queryKey: ["helper-messages"],
    queryFn: async () => {
      const r = await fetch("/api/messages?all=1")
      if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error ?? "Failed")
      return r.json()
    },
    enabled,
    refetchInterval: 10_000,
  })
  const [seen, setSeen] = useState("")
  useEffect(() => {
    setSeen(localStorage.getItem(SEEN_KEY) ?? "")
    const onStorage = (e: StorageEvent) => e.key === SEEN_KEY && setSeen(e.newValue ?? "")
    const onSeen = () => setSeen(localStorage.getItem(SEEN_KEY) ?? "")
    window.addEventListener("storage", onStorage)
    window.addEventListener(SEEN_EVENT, onSeen)
    return () => { window.removeEventListener("storage", onStorage); window.removeEventListener(SEEN_EVENT, onSeen) }
  }, [])
  const messages = q.data?.messages ?? []
  const replies = messages.filter((m) => m.TO_USER === "@HELPERS")
  // SENT_AT strings share the account's time zone, so they sort as text
  const unread = replies.filter((m) => m.SENT_AT > seen)
  const markSeen = useCallback(() => {
    const newest = replies[0]?.SENT_AT
    if (newest && newest > seen) {
      localStorage.setItem(SEEN_KEY, newest)
      setSeen(newest)
      window.dispatchEvent(new Event(SEEN_EVENT)) // the tab badge in the header, same page
    }
  }, [replies, seen])
  return { ...q, messages, replies, unread, markSeen }
}
