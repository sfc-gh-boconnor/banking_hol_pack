"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import Link from "next/link"
import { QRCodeSVG } from "qrcode.react"
import { ChevronLeft, ChevronRight, Maximize, X } from "lucide-react"
import { cn } from "@/lib/utils"

export type DeckPathway = { name: string; blurb: string; modules: number }
export type DeckUseCase = { title: string; business: string }

const W = 1600, H = 900

/** Scales a fixed 1600 x 900 stage to the window, so the slides look the same on any projector. */
function useStageScale() {
  const [scale, setScale] = useState(1)
  useEffect(() => {
    const fit = () => setScale(Math.min(window.innerWidth / W, window.innerHeight / H))
    fit()
    window.addEventListener("resize", fit)
    return () => window.removeEventListener("resize", fit)
  }, [])
  return scale
}

function Title({ children, light }: { children: React.ReactNode; light?: boolean }) {
  return <h2 className={cn("font-heading text-[64px] font-black uppercase leading-none tracking-tight", light ? "text-white" : "text-[var(--sf-mid-blue)]")}>{children}</h2>
}

function Kicker({ children, light }: { children: React.ReactNode; light?: boolean }) {
  return <p className={cn("font-heading text-[22px] font-bold uppercase tracking-[0.2em]", light ? "text-[var(--sf-blue)]" : "text-[var(--sf-blue)]")}>{children}</p>
}

function Slide({ dark, children }: { dark?: boolean; children: React.ReactNode }) {
  return (
    <div className={cn("relative flex h-full w-full flex-col px-[110px] py-[90px]", dark ? "bg-black text-white" : "bg-white text-neutral-900")}>
      {children}
      <img src={dark ? "/brand/snowflake-logo-white-rgb.svg" : "/brand/snowflake-logo-color-rgb.svg"} alt="Snowflake" className="absolute bottom-[50px] right-[110px] h-[34px]" />
    </div>
  )
}

function Numbered({ n, title, body }: { n: number; title: string; body: string }) {
  return (
    <div className="flex gap-6">
      <div className="flex h-[64px] w-[64px] shrink-0 items-center justify-center rounded-full bg-[var(--sf-blue)] font-heading text-[30px] font-black text-white">{n}</div>
      <div>
        <p className="font-heading text-[32px] font-bold text-neutral-900">{title}</p>
        <p className="mt-1 text-[24px] leading-snug text-neutral-600">{body}</p>
      </div>
    </div>
  )
}

/**
 * The facilitator's opening slides, shown from the Lab Companion: what the lab is for, how it works, the
 * pathways, getting help, then the sign-in slide with the QR code and link. Arrow keys, space or a
 * presentation clicker move between slides; F goes full screen (Esc leaves it); the X closes the deck.
 */
export function SlideDeck({ pathways, useCases, moduleCount, appUrl, shortUrl }: {
  pathways: DeckPathway[]; useCases: DeckUseCase[]; moduleCount: number; appUrl: string | null; shortUrl: string | null
}) {
  const scale = useStageScale()
  const root = useRef<HTMLDivElement>(null)
  const [i, setI] = useState(0)
  // the QR code goes straight to the lab; the printed link is the short one when there is one
  const direct = appUrl ?? ""
  const printed = (shortUrl ?? direct).replace(/^https:\/\//, "")

  const slides: React.ReactNode[] = [
    <Slide dark key="title">
      <div className="flex flex-1 flex-col justify-center">
        <Kicker light>Hands-on lab</Kicker>
        <h1 className="mt-6 font-heading text-[120px] font-black uppercase leading-[0.95] tracking-tight">Banking<br />data products</h1>
        <p className="mt-10 max-w-[1100px] text-[34px] leading-snug text-neutral-300">From raw payments and client data to trusted reports, AI agents and apps, governed end to end on one platform.</p>
      </div>
    </Slide>,

    <Slide key="outcome">
      <Kicker>Today</Kicker>
      <Title>What you&apos;ll leave with</Title>
      <div className="mt-16 grid grid-cols-3 gap-10">
        {[
          ["Trusted data products", "Payments, client and branch data, cleaned and modelled into products the bank can rely on every morning."],
          ["AI that answers the business", "Ask questions in plain English, triage alerts and build agents for relationship managers and operations."],
          ["Control you can prove", "Classify, mask and audit sensitive data, so risk and the regulator can see who saw what."],
        ].map(([t, b]) => (
          <div key={t} className="rounded-2xl border-t-[8px] border-[var(--sf-blue)] bg-neutral-50 p-10">
            <p className="font-heading text-[36px] font-black leading-tight text-[var(--sf-mid-blue)]">{t}</p>
            <p className="mt-5 text-[26px] leading-snug text-neutral-600">{b}</p>
          </div>
        ))}
      </div>
    </Slide>,

    <Slide key="how">
      <Kicker>How the lab works</Kicker>
      <Title>Build it yourself, with a guide</Title>
      <div className="mt-14 grid flex-1 grid-cols-2 content-start gap-x-16 gap-y-12">
        <Numbered n={1} title="Your own sandbox" body="Everything you build goes into your own database. Experiment freely: nobody else's work is touched." />
        <Numbered n={2} title="The Lab Companion" body="Step-by-step instructions beside Snowsight, with prompts to paste into Cortex Code." />
        <Numbered n={3} title="Check my work" body="Each step checks what you built, so you know you're on track before moving on." />
        <Numbered n={4} title="Fast-forward" body="Want to skip ahead? It builds the earlier steps for you in a couple of minutes." />
      </div>
    </Slide>,

    <Slide key="pathways">
      <Kicker>Choose where to start</Kicker>
      <Title>Pick the pathway for your role</Title>
      <p className="mt-4 text-[26px] text-neutral-600">{moduleCount} modules in all. Start with your role and take as many as you like.</p>
      <div className="mt-10 grid flex-1 grid-cols-4 content-start gap-6">
        {pathways.slice(0, 8).map((p) => (
          <div key={p.name} className="rounded-xl bg-neutral-50 p-6">
            <p className="font-heading text-[28px] font-black text-[var(--sf-mid-blue)]">{p.name}</p>
            <p className="mt-1 text-[18px] font-semibold uppercase tracking-wider text-[var(--sf-blue)]">{p.modules} modules</p>
            <p className="mt-3 line-clamp-3 text-[20px] leading-snug text-neutral-600">{p.blurb}</p>
          </div>
        ))}
      </div>
    </Slide>,

    ...(useCases.length ? [
      <Slide key="usecases">
        <Kicker>Or follow a business outcome</Kicker>
        <Title>One problem, end to end</Title>
        <p className="mt-4 text-[26px] text-neutral-600">Each use case runs across roles: follow the whole story, or split the steps across your team.</p>
        <div className="mt-10 grid flex-1 grid-cols-2 content-start gap-x-12 gap-y-5">
          {useCases.slice(0, 8).map((u) => (
            <div key={u.title} className="flex items-center gap-5 border-b border-neutral-200 pb-4">
              <span className="w-[200px] shrink-0 rounded-full bg-[var(--sf-blue)]/10 px-4 py-1 text-center text-[18px] font-semibold uppercase tracking-wider text-[var(--sf-mid-blue)]">{u.business}</span>
              <span className="text-[26px] leading-snug text-neutral-800">{u.title}</span>
            </div>
          ))}
        </div>
      </Slide>,
    ] : []),

    <Slide key="help">
      <Kicker>Getting help</Kicker>
      <Title>You&apos;re not on your own</Title>
      <div className="mt-14 grid grid-cols-3 gap-10">
        {[
          ["Raise your hand", "Use Raise hand in the Lab Companion. A helper sees which step you're on and comes over."],
          ["Messages", "Tips and announcements from the facilitator appear in the Lab Companion. You can reply."],
          ["Stuck on a step?", "Check my work tells you what's missing. Fast-forward gets you to the next module."],
        ].map(([t, b]) => (
          <div key={t} className="rounded-2xl border-t-[8px] border-[var(--sf-mid-blue)] bg-neutral-50 p-10">
            <p className="font-heading text-[36px] font-black leading-tight text-[var(--sf-mid-blue)]">{t}</p>
            <p className="mt-5 text-[26px] leading-snug text-neutral-600">{b}</p>
          </div>
        ))}
      </div>
    </Slide>,

    <Slide dark key="signin">
      <div className="flex flex-1 items-center gap-24">
        <div className="shrink-0 rounded-3xl bg-white p-8">
          {direct ? <QRCodeSVG value={direct} size={440} marginSize={1} /> : <div className="flex h-[440px] w-[440px] items-center justify-center text-[24px] text-neutral-500">Link not known yet</div>}
        </div>
        <div className="min-w-0 flex-1">
          <Kicker light>Let&apos;s start</Kicker>
          <h2 className="mt-4 font-heading text-[84px] font-black uppercase leading-none tracking-tight">Sign in</h2>
          <ol className="mt-10 space-y-5 text-[30px] leading-snug text-neutral-200">
            {[
              <>Take a <b className="text-white">seat card</b> from the table</>,
              <>On your <b className="text-white">laptop</b>, open the link below or scan the code with its camera</>,
              <>Sign in with the <b className="text-white">user name and password</b> on your card</>,
              <>If asked to set up MFA, choose <b className="text-white">Authenticator app</b></>,
              <>Enter your name and email, then select <b className="text-white">Start the lab</b></>,
            ].map((s, k) => (
              <li key={k} className="flex gap-5"><span className="font-heading font-black text-[var(--sf-blue)]">{k + 1}</span><span>{s}</span></li>
            ))}
          </ol>
          <p className="mt-12 break-all font-heading text-[60px] font-black leading-tight text-[var(--sf-blue)]">{printed || "…"}</p>
        </div>
      </div>
    </Slide>,
  ]

  const last = slides.length - 1
  // ?s=7 opens a given slide (1-based), for example straight to the sign-in slide
  useEffect(() => {
    const n = Number(new URLSearchParams(window.location.search).get("s"))
    if (n >= 1) setI(Math.min(last, n - 1))
  }, [last])
  const go = useCallback((d: number) => setI((x) => Math.max(0, Math.min(last, x + d))), [last])
  const full = useCallback(() => { (document.fullscreenElement ? document.exitFullscreen() : root.current?.requestFullscreen())?.catch(() => {}) }, [])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (["ArrowRight", "ArrowDown", "PageDown", " ", "Enter"].includes(e.key)) { e.preventDefault(); go(1) }
      else if (["ArrowLeft", "ArrowUp", "PageUp", "Backspace"].includes(e.key)) { e.preventDefault(); go(-1) }
      else if (e.key === "Home") setI(0)
      else if (e.key === "End") setI(last)
      else if (e.key.toLowerCase() === "f") full()
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [go, full, last])

  return (
    <div ref={root} className="fixed inset-0 z-50 flex items-center justify-center overflow-hidden bg-black">
      <div
        className="absolute left-1/2 top-1/2 overflow-hidden shadow-2xl"
        style={{ width: W, height: H, transform: `translate(-50%, -50%) scale(${scale})`, transformOrigin: "center" }}
        onClick={(e) => go(e.clientX > window.innerWidth / 2 ? 1 : -1)}
      >
        {slides[i]}
      </div>
      {/* controls: hidden until the pointer is near, so they stay off the projected slide */}
      <div className="group absolute inset-x-0 bottom-0 flex h-20 items-end justify-center pb-3">
        <div className="flex items-center gap-2 rounded-full bg-neutral-900/80 px-3 py-1.5 text-sm text-white opacity-0 transition-opacity group-hover:opacity-100">
          <button aria-label="Previous slide" className="rounded-full p-1.5 hover:bg-white/10" onClick={() => go(-1)}><ChevronLeft className="h-4 w-4" /></button>
          <span className="tabular-nums">{i + 1} / {slides.length}</span>
          <button aria-label="Next slide" className="rounded-full p-1.5 hover:bg-white/10" onClick={() => go(1)}><ChevronRight className="h-4 w-4" /></button>
          <button aria-label="Full screen" className="rounded-full p-1.5 hover:bg-white/10" onClick={full}><Maximize className="h-4 w-4" /></button>
          <Link aria-label="Close slides" href="/facilitator" className="rounded-full p-1.5 hover:bg-white/10"><X className="h-4 w-4" /></Link>
        </div>
      </div>
    </div>
  )
}
