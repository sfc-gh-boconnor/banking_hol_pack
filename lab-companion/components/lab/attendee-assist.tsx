"use client"

import { useEffect, useRef, useState } from "react"
import { usePathname } from "next/navigation"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { Hand, MessageSquare, Send, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import { postJson, useLabMode } from "@/components/lab/use-lab-mode"
import { Avatar } from "@/components/lab/avatar"
import { MyProfileButton } from "@/components/lab/profile-form"
import { formatRelative } from "@/lib/format"
import { cn } from "@/lib/utils"

type Message = { MESSAGE_ID: string; FROM_USER: string; TO_USER: string | null; BODY: string; SENT_AT: string; READ: boolean }

/** Which step is on screen: the topmost step-N heading in the top half of the window. */
function currentStep(): { step: number | null; title: string | null } {
  const els = [...document.querySelectorAll<HTMLElement>("li[id^='step-']")]
  let best: HTMLElement | null = null
  for (const el of els) {
    const top = el.getBoundingClientRect().top
    if (top < window.innerHeight * 0.5) best = el
  }
  if (!best) return { step: null, title: null }
  const n = Number(best.id.replace("step-", ""))
  const title = best.querySelector(".font-medium")?.textContent?.trim() ?? null
  return { step: Number.isFinite(n) ? n : null, title }
}

/**
 * For attendees: tells the helper console where they are (page and step, every 30 s and on scroll),
 * and in a multi-user lab shows messages from helpers and a Raise hand button.
 */
export function AttendeeAssist() {
  const path = usePathname() ?? "/"
  const info = useLabMode().data
  const multi = info?.mode === "MULTI"
  const module = /^\/module\/([A-Z0-9]+)/.exec(path)?.[1] ?? null
  const last = useRef("")
  const slow = (info?.pollSeconds ?? 15) / 15   // 2 in a big room: every check-in half as often

  // presence: cheap MERGE, only when something changed or every 30 s as a heartbeat
  useEffect(() => {
    if (!info || info.unclaimedSpare || path.startsWith("/facilitator")) return
    let lastSent = 0
    const send = (force = false) => {
      const s = module ? currentStep() : { step: null, title: null }
      const key = `${path}|${s.step}`
      if (!force && key === last.current && Date.now() - lastSent < 30_000 * slow) return
      last.current = key
      lastSent = Date.now()
      fetch("/api/presence", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ path, module, ...s }), keepalive: true }).catch(() => {})
    }
    send(true)
    let t: ReturnType<typeof setTimeout> | undefined
    const onScroll = () => { clearTimeout(t); t = setTimeout(() => send(), 1500) }
    window.addEventListener("scroll", onScroll, { passive: true })
    const beat = setInterval(() => document.visibilityState === "visible" && send(true), 30_000 * slow)
    return () => { window.removeEventListener("scroll", onScroll); clearInterval(beat); clearTimeout(t) }
  }, [info, path, module, slow])

  if (!multi || !info || info.unclaimedSpare || path.startsWith("/facilitator")) return null
  return <AssistBar user={info.user} module={module} slow={slow} />
}

function AssistBar({ user, module, slow }: { user: string; module: string | null; slow: number }) {
  const qc = useQueryClient()
  const [open, setOpen] = useState(false)
  const [note, setNote] = useState("")
  const [reply, setReply] = useState("")
  const [toast, setToast] = useState<Message | null>(null)
  const [problem, setProblem] = useState<string | null>(null)
  const [sending, setSending] = useState(false)
  const seen = useRef<Set<string>>(new Set())

  const msgs = useQuery<{ messages: Message[] }>({
    queryKey: ["my-messages"],
    queryFn: async () => (await fetch("/api/messages")).json(),
    refetchInterval: open ? 10_000 : 15_000 * slow,   // a conversation in progress stays quick
  })
  const help = useQuery<{ request: { STATUS: string; CLAIMED_BY: string | null } | null }>({
    queryKey: ["my-help"],
    queryFn: async () => (await fetch("/api/help")).json(),
    refetchInterval: 20_000 * slow,
  })
  const messages = msgs.data?.messages ?? []
  const unread = messages.filter((m) => !m.READ && m.FROM_USER !== user)

  // a new message pops up once
  useEffect(() => {
    const fresh = unread.find((m) => !seen.current.has(m.MESSAGE_ID))
    unread.forEach((m) => seen.current.add(m.MESSAGE_ID))
    if (fresh && !open) setToast(fresh)
  }, [unread, open])

  async function openInbox() {
    setOpen(true); setToast(null)
    if (unread.length) {
      await postJson("/api/messages", { read: unread.map((m) => m.MESSAGE_ID) }, "PATCH").catch(() => {})
      qc.invalidateQueries({ queryKey: ["my-messages"] })
    }
  }
  // failures are shown, never swallowed: an expired sign-in used to clear the box and drop the message
  const failed = (e: unknown, what: string) =>
    setProblem(`${what} didn't go through${e instanceof Error && e.message ? ` (${e.message})` : ""}. Refresh the page, sign in again if asked, and retry.`)
  async function raise() {
    setProblem(null)
    try {
      const s = currentStep()
      await postJson("/api/help", { module, step: s.step, note })
      setNote("")
    } catch (e) { failed(e, "Raising your hand") }
    qc.invalidateQueries({ queryKey: ["my-help"] })
  }
  async function cancel() {
    setProblem(null)
    try { await postJson("/api/help", { cancel: true }, "PATCH") } catch (e) { failed(e, "Lowering your hand") }
    qc.invalidateQueries({ queryKey: ["my-help"] })
  }
  async function sendReply() {
    if (!reply.trim() || sending) return
    setProblem(null); setSending(true)
    try {
      await postJson("/api/messages", { body: reply })
      setReply("") // only once it's saved, so nothing typed is lost
    } catch (e) {
      failed(e, "Your message")
    } finally {
      setSending(false)
      qc.invalidateQueries({ queryKey: ["my-messages"] })
    }
  }
  const req = help.data?.request

  return (
    <>
      <div className="fixed bottom-4 right-4 z-40 flex flex-col items-end gap-2">
        {toast && (
          <div className="max-w-sm rounded-lg border bg-card p-3 text-sm shadow-lg">
            <div className="mb-1 flex items-center justify-between gap-3 text-xs text-muted-foreground">
              <span className="flex items-center gap-2"><Avatar user={toast.FROM_USER} size={24} />{toast.TO_USER ? `From ${toast.FROM_USER}` : `To everyone, from ${toast.FROM_USER}`}</span>
              <button aria-label="Dismiss" onClick={() => setToast(null)}><X className="h-3.5 w-3.5" /></button>
            </div>
            <p className="whitespace-pre-wrap">{toast.BODY}</p>
            <button className="mt-2 text-xs font-semibold text-primary" onClick={openInbox}>Reply</button>
          </div>
        )}
        <div className="flex gap-2">
          <Button size="sm" variant={req ? "secondary" : "outline"} className="bg-background shadow" onClick={() => setOpen(true)}>
            <Hand className="h-4 w-4" />{req ? (req.STATUS === "CLAIMED" ? `${req.CLAIMED_BY} is coming` : "Hand raised") : "Raise hand"}
          </Button>
          <Button size="sm" variant="outline" className="relative bg-background shadow" onClick={openInbox}>
            <MessageSquare className="h-4 w-4" />Messages
            {unread.length > 0 && <span className="absolute -right-1.5 -top-1.5 rounded-full bg-destructive px-1.5 text-[10px] text-white">{unread.length}</span>}
          </Button>
        </div>
      </div>

      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent className="flex w-full flex-col gap-4 sm:max-w-md">
          <SheetHeader>
            <SheetTitle>Ask for help</SheetTitle>
            <SheetDescription>Your facilitator and helpers can see which step you&apos;re on. Raise your hand and someone will come to you, here or on the call.</SheetDescription>
          </SheetHeader>
          {req ? (
            <div className="rounded-md border p-3 text-sm">
              <p className="font-medium">{req.STATUS === "CLAIMED" ? `${req.CLAIMED_BY} is on their way.` : "Your hand is up. A helper will pick it up shortly."}</p>
              <Button size="sm" variant="ghost" className="mt-2" onClick={cancel}>I&apos;m sorted, lower my hand</Button>
            </div>
          ) : (
            <div className="space-y-2">
              <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={3} placeholder="What's going wrong? (optional)" className="w-full rounded-md border bg-background p-2 text-sm" />
              <Button size="sm" onClick={raise}><Hand className="h-4 w-4" />Raise hand{module ? ` on ${module}` : ""}</Button>
            </div>
          )}
          <div className="min-h-0 flex-1 space-y-2 overflow-auto border-t pt-3">
            <div className="flex items-center justify-between"><h3 className="text-sm font-semibold">Messages</h3><MyProfileButton /></div>
            {messages.length === 0 && <p className="text-xs text-muted-foreground">Nothing yet.</p>}
            {messages.map((m) => (
              <div key={m.MESSAGE_ID} className={cn("rounded-md p-2 text-sm", m.FROM_USER === user ? "ml-8 bg-primary/10" : "mr-8 bg-muted")}>
                <div className="mb-0.5 flex items-center gap-1.5 text-[11px] text-muted-foreground">
                  <Avatar user={m.FROM_USER} size={20} />
                  <span>{m.FROM_USER === user ? "You, to the helpers" : m.TO_USER ? m.FROM_USER : `${m.FROM_USER}, to everyone`} · {formatRelative(m.SENT_AT)}</span>
                </div>
                <p className="whitespace-pre-wrap">{m.BODY}</p>
              </div>
            ))}
          </div>
          <div className="space-y-2 border-t pt-3">
            {problem && <p role="alert" className="rounded-md border border-destructive/40 bg-destructive/5 p-2 text-xs text-destructive">{problem}</p>}
            <div className="flex gap-2">
              <input value={reply} onChange={(e) => setReply(e.target.value)} onKeyDown={(e) => e.key === "Enter" && sendReply()} placeholder="Message the helpers" aria-label="Message the helpers" className="flex-1 rounded-md border bg-background px-2 text-sm" />
              <Button size="icon" variant="outline" aria-label="Send" disabled={sending} onClick={sendReply}><Send className="h-4 w-4" /></Button>
            </div>
          </div>
        </SheetContent>
      </Sheet>
    </>
  )
}
