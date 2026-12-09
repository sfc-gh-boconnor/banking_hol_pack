"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import Link from "next/link"
import { QRCodeSVG } from "qrcode.react"
import { ChevronLeft, ChevronRight, Maximize, X } from "lucide-react"
import { cn } from "@/lib/utils"
import { fillPlaceholders, visibleSlides, type DeckContext, type DeckSpec, type Slide } from "@/lib/slides"

export type DeckPathway = { name: string; blurb: string; modules: number }
export type DeckUseCase = { title: string; business: string }
export type DeckPerson = { userName: string; name: string; jobTitle: string | null; role: "FACILITATOR" | "HELPER" | "ATTENDEE" | null; hasPhoto: boolean; photoVersion: number }
export type DeckData = { pathways: DeckPathway[]; useCases: DeckUseCase[]; moduleCount: number; appUrl: string | null; shortUrl: string | null; people: DeckPerson[] }

export const W = 1600, H = 900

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
  return <h2 className={cn("whitespace-pre-line font-heading text-[64px] font-black uppercase leading-none tracking-tight", light ? "text-white" : "text-[var(--sf-mid-blue)]")}>{children}</h2>
}

function Kicker({ children }: { children: React.ReactNode }) {
  return <p className="font-heading text-[22px] font-bold uppercase tracking-[0.2em] text-[var(--sf-blue)]">{children}</p>
}

function Frame({ dark, children }: { dark?: boolean; children: React.ReactNode }) {
  return (
    <div className={cn("relative flex h-full w-full flex-col px-[110px] py-[90px]", dark ? "bg-black text-white" : "bg-white text-neutral-900")}>
      {children}
      <img src={dark ? "/brand/snowflake-logo-white-rgb.svg" : "/brand/snowflake-logo-color-rgb.svg"} alt="Snowflake" className="absolute bottom-[50px] right-[110px] h-[34px]" />
    </div>
  )
}

function Numbered({ n, title, body }: { n: number; title?: string; body?: string }) {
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

export const photoSrc = (p: DeckPerson, size: "thumb" | "full" = "full") => `/api/people/photo/${encodeURIComponent(p.userName)}?size=${size}&v=${p.photoVersion}`

function initials(name: string) {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join("").toUpperCase() || "?"
}

function Portrait({ p, size }: { p: DeckPerson; size: number }) {
  return p.hasPhoto
    ? <img src={photoSrc(p)} alt={p.name} width={size} height={size} style={{ width: size, height: size }} className="shrink-0 rounded-full object-cover" />
    : <div style={{ width: size, height: size, fontSize: size * 0.38 }} className="flex shrink-0 items-center justify-center rounded-full bg-[var(--sf-blue)] font-heading font-black text-white">{initials(p.name)}</div>
}

function Team({ people, big }: { people: DeckPerson[]; big?: boolean }) {
  if (!people.length) return <p className="mt-16 text-[28px] text-neutral-500">Add people in Facilitator &gt; Admin &gt; Team and tick Show on slides.</p>
  const size = big ? 300 : people.length > 4 ? 190 : 240
  return (
    <div className={cn("mt-14 flex flex-wrap content-start gap-x-14 gap-y-10", big && "gap-x-20")}>
      {people.slice(0, 8).map((p) => (
        <div key={p.userName} className={cn("flex items-center gap-8", !big && "w-[640px]")}>
          <Portrait p={p} size={size} />
          <div className="min-w-0">
            <p className={cn("font-heading font-black leading-tight text-[var(--sf-mid-blue)]", big ? "text-[56px]" : "text-[38px]")}>{p.name}</p>
            {p.jobTitle && <p className={cn("mt-2 text-neutral-600", big ? "text-[30px]" : "text-[24px]")}>{p.jobTitle}</p>}
          </div>
        </div>
      ))}
    </div>
  )
}

/** One slide, drawn on the fixed 1600 x 900 stage. */
export function SlideView({ slide, data }: { slide: Slide; data: DeckData }) {
  const facilitators = data.people.filter((p) => p.role === "FACILITATOR")
  const ctx: DeckContext = {
    facilitatorFirstName: facilitators[0]?.name.split(" ")[0], facilitatorName: facilitators[0]?.name,
    shortLink: (data.shortUrl ?? data.appUrl ?? "").replace(/^https:\/\//, ""), moduleCount: data.moduleCount,
  }
  const t = (s?: string) => fillPlaceholders(s, ctx)
  const items = (slide.items ?? []).map((i) => ({ title: t(i.title), body: t(i.body) }))
  const head = (light?: boolean) => (<>{slide.kicker && <Kicker>{t(slide.kicker)}</Kicker>}{slide.title && <Title light={light}>{t(slide.title)}</Title>}</>)
  const sub = slide.subtitle ? <p className="mt-4 text-[26px] text-neutral-600">{t(slide.subtitle)}</p> : null

  switch (slide.layout) {
    case "title":
      return (
        <Frame dark={slide.dark ?? true}>
          <div className="flex flex-1 flex-col justify-center">
            {slide.kicker && <Kicker>{t(slide.kicker)}</Kicker>}
            <h1 className="mt-6 whitespace-pre-line font-heading text-[120px] font-black uppercase leading-[0.95] tracking-tight">{t(slide.title)}</h1>
            {slide.body && <p className="mt-10 max-w-[1100px] text-[34px] leading-snug text-neutral-300">{t(slide.body)}</p>}
          </div>
        </Frame>
      )
    case "cards":
    case "help":
      return (
        <Frame dark={slide.dark}>
          {head(slide.dark)}
          <div className={cn("mt-16 grid gap-10", items.length === 4 ? "grid-cols-4" : items.length === 2 ? "grid-cols-2" : "grid-cols-3")}>
            {items.map((it, k) => (
              <div key={k} className={cn("rounded-2xl border-t-[8px] bg-neutral-50 p-10", slide.layout === "help" ? "border-[var(--sf-mid-blue)]" : "border-[var(--sf-blue)]")}>
                <p className="font-heading text-[36px] font-black leading-tight text-[var(--sf-mid-blue)]">{it.title}</p>
                <p className="mt-5 text-[26px] leading-snug text-neutral-600">{it.body}</p>
              </div>
            ))}
          </div>
        </Frame>
      )
    case "numbered":
      return (
        <Frame dark={slide.dark}>
          {head(slide.dark)}
          <div className="mt-14 grid flex-1 grid-cols-2 content-start gap-x-16 gap-y-12">
            {items.map((it, k) => <Numbered key={k} n={k + 1} title={it.title} body={it.body} />)}
          </div>
        </Frame>
      )
    case "bullets":
      return (
        <Frame dark={slide.dark}>
          {head(slide.dark)}
          <ul className="mt-14 space-y-6">
            {items.map((it, k) => (
              <li key={k} className="flex gap-5 text-[34px] leading-snug">
                <span className="mt-[18px] h-[14px] w-[14px] shrink-0 rounded-full bg-[var(--sf-blue)]" />
                <span>{it.title && <b className="font-heading font-bold text-[var(--sf-mid-blue)]">{it.title}</b>}{it.title && it.body ? ": " : ""}{it.body}</span>
              </li>
            ))}
          </ul>
        </Frame>
      )
    case "agenda":
      return (
        <Frame dark={slide.dark}>
          {head(slide.dark)}
          <div className="mt-12 divide-y divide-neutral-200">
            {items.map((it, k) => (
              <div key={k} className="flex items-baseline gap-10 py-4">
                <span className="w-[220px] shrink-0 font-heading text-[30px] font-black text-[var(--sf-blue)]">{it.body}</span>
                <span className="text-[34px] text-neutral-800">{it.title}</span>
              </div>
            ))}
          </div>
        </Frame>
      )
    case "architecture":
      return (
        <Frame dark={slide.dark}>
          {head(slide.dark)}{sub}
          <div className="mt-12 grid grid-cols-3 gap-6">
            {[
              ["Experience", "Lab Companion", "Cortex Code", "Snowsight", "Facilitator tools"],
              ["Snowflake services", "App Runtime", "AI_COMPLETE", "Cortex Search", "Tasks and procedures"],
              ["Governed data", "CONTENT tables", "Attendee databases", "PEOPLE and messages", "Stages and registries"],
            ].map(([heading, ...boxes]) => (
              <div key={heading} className="rounded-2xl border-t-[8px] border-[var(--sf-blue)] bg-neutral-50 p-7">
                <p className="font-heading text-[30px] font-black uppercase text-[var(--sf-mid-blue)]">{heading}</p>
                <div className="mt-5 space-y-3">{boxes.map((box) => <div key={box} className="rounded-lg bg-white px-5 py-4 text-[24px] font-semibold text-neutral-800 shadow-sm">{box}</div>)}</div>
              </div>
            ))}
          </div>
          <p className="mt-8 text-[25px] text-neutral-600">Cortex Code built the platform; Snowflake runs it, governs it and stores the content and operational records.</p>
        </Frame>
      )
    case "pathways":
      return (
        <Frame dark={slide.dark}>
          {head(slide.dark)}{sub}
          <div className="mt-10 grid flex-1 grid-cols-4 content-start gap-6">
            {data.pathways.slice(0, 8).map((p) => (
              <div key={p.name} className="rounded-xl bg-neutral-50 p-6">
                <p className="font-heading text-[28px] font-black text-[var(--sf-mid-blue)]">{p.name}</p>
                <p className="mt-1 text-[18px] font-semibold uppercase tracking-wider text-[var(--sf-blue)]">{p.modules} modules</p>
                <p className="mt-3 line-clamp-3 text-[20px] leading-snug text-neutral-600">{p.blurb}</p>
              </div>
            ))}
          </div>
        </Frame>
      )
    case "usecases":
      return (
        <Frame dark={slide.dark}>
          {head(slide.dark)}{sub}
          <div className="mt-10 grid flex-1 grid-cols-2 content-start gap-x-12 gap-y-5">
            {data.useCases.slice(0, 8).map((u) => (
              <div key={u.title} className="flex items-center gap-5 border-b border-neutral-200 pb-4">
                <span className="w-[200px] shrink-0 rounded-full bg-[var(--sf-blue)]/10 px-4 py-1 text-center text-[18px] font-semibold uppercase tracking-wider text-[var(--sf-mid-blue)]">{u.business}</span>
                <span className="text-[26px] leading-snug text-neutral-800">{u.title}</span>
              </div>
            ))}
          </div>
        </Frame>
      )
    case "facilitator":
      return <Frame dark={slide.dark}>{head(slide.dark)}<Team people={facilitators} big={facilitators.length <= 2} /></Frame>
    case "helpers":
      return <Frame dark={slide.dark}>{head(slide.dark)}<Team people={data.people.filter((p) => p.role === "HELPER")} /></Frame>
    case "signin": {
      const direct = data.appUrl ?? ""
      const printed = (data.shortUrl ?? direct).replace(/^https:\/\//, "")
      return (
        <Frame dark>
          <div className="flex flex-1 items-center gap-24">
            <div className="shrink-0 rounded-3xl bg-white p-8">
              {direct ? <QRCodeSVG value={direct} size={440} marginSize={1} /> : <div className="flex h-[440px] w-[440px] items-center justify-center text-[24px] text-neutral-500">Link not known yet</div>}
            </div>
            <div className="min-w-0 flex-1">
              <Kicker>{t(slide.kicker) || "Let's start"}</Kicker>
              <h2 className="mt-4 font-heading text-[84px] font-black uppercase leading-none tracking-tight">{t(slide.title) || "Sign in"}</h2>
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
        </Frame>
      )
    }
  }
}

/** The slides as a scaled, non-interactive stage that fits its container's width (the editor's preview and thumbnails). */
export function SlideThumb({ slide, data, className }: { slide: Slide; data: DeckData; className?: string }) {
  const box = useRef<HTMLDivElement>(null)
  const [scale, setScale] = useState(0.2)
  useEffect(() => {
    const el = box.current
    if (!el) return
    const fit = () => setScale(el.clientWidth / W)
    fit()
    const ro = new ResizeObserver(fit)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  return (
    <div ref={box} className={cn("relative aspect-[16/9] w-full overflow-hidden", className)}>
      <div className="pointer-events-none absolute left-0 top-0 origin-top-left" style={{ width: W, height: H, transform: `scale(${scale})` }}><SlideView slide={slide} data={data} /></div>
    </div>
  )
}

/**
 * The facilitator's opening slides, shown from the Lab Companion: what the lab is for, who is helping, how it works,
 * the pathways, getting help, then the sign-in slide. The deck is data (lib/slides.ts), edited in
 * Facilitator > Slides > Edit. Arrow keys, space or a presentation clicker move between slides; F goes full
 * screen (Esc leaves it); the X closes the deck.
 */
export function SlideDeck({ deck, data }: { deck: DeckSpec; data: DeckData }) {
  const scale = useStageScale()
  const root = useRef<HTMLDivElement>(null)
  const [i, setI] = useState(0)
  const [hasEntered, setHasEntered] = useState(false)
  const slides = visibleSlides(deck)
  const last = slides.length - 1

  // Do not animate the first frame; subsequent slide changes use the CSS fade unless the user prefers reduced motion.
  useEffect(() => {
    setHasEntered(true)
  }, [])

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
        key={slides[i].id}
        className={cn("absolute left-1/2 top-1/2 overflow-hidden shadow-2xl", hasEntered && "slide-fade")}
        style={{ width: W, height: H, transform: `translate(-50%, -50%) scale(${scale})`, transformOrigin: "center" }}
        onClick={(e) => go(e.clientX > window.innerWidth / 2 ? 1 : -1)}
      >
        <SlideView key={slides[i].id} slide={slides[i]} data={data} />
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
