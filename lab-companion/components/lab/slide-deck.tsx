"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import Link from "next/link"
import { QRCodeSVG } from "qrcode.react"
import { ChevronLeft, ChevronRight, Maximize, TriangleAlert, X } from "lucide-react"
import { cn } from "@/lib/utils"
import { fillPlaceholders, visibleSlides, type DeckContext, type DeckSpec, type Slide } from "@/lib/slides"
import {
  CONTENT_H, PAD_X, PAD_Y, STAGE_H, STAGE_W, TYPE, cardColumns, isAgendaLabel, detailLines, heroSize, paginate, portraitSize, shortBlurb, titleSize,
  type LayoutData, type RenderSlide,
} from "@/lib/slide-layout"

export type DeckPathway = { name: string; blurb: string; modules: number }
export type DeckUseCase = { title: string; business: string }
export type DeckPerson = { userName: string; name: string; jobTitle: string | null; role: "FACILITATOR" | "HELPER" | "ATTENDEE" | null; hasPhoto: boolean; photoVersion: number }
export type DeckData = { pathways: DeckPathway[]; useCases: DeckUseCase[]; moduleCount: number; appUrl: string | null; shortUrl: string | null; people: DeckPerson[] }

export const W = STAGE_W, H = STAGE_H

/** The slides as drawn: whatever doesn't fit one slide continues on the next, with the same title. */
export function pagesOf(slides: Slide[], data: DeckData): RenderSlide[] {
  const layout: LayoutData = { pathways: data.pathways, useCases: data.useCases, people: data.people }
  return paginate(slides, layout)
}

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

// Snowflake brand type: Texta Black capitals for overlines and headlines, Lato Regular for everything else.
// White text on Midnight, Mid Blue or Snowflake Blue; Mid Blue or Midnight text on white.
const headline = "font-heading font-black uppercase tracking-tight"

function Title({ children, light, px }: { children: React.ReactNode; light?: boolean; px: number }) {
  return <h2 style={{ fontSize: px, lineHeight: 1.05 }} className={cn("whitespace-pre-line", headline, light ? "text-white" : "text-[var(--sf-mid-blue)]")}>{children}</h2>
}

function Kicker({ children, className }: { children: React.ReactNode; className?: string }) {
  return <p style={{ fontSize: TYPE.kicker }} className={cn("font-heading font-black uppercase tracking-[0.18em] text-[var(--sf-blue)]", className)}>{children}</p>
}

/** The page: Snowflake logo bottom right, content inside the safe area. Marks itself when its content runs outside it. */
function Frame({ dark, children, center }: { dark?: boolean; children: React.ReactNode; center?: boolean }) {
  const inner = useRef<HTMLDivElement>(null)
  const [over, setOver] = useState(false)
  useEffect(() => {
    const el = inner.current
    if (!el) return
    const check = () => setOver(el.scrollHeight > el.clientHeight + 2 || el.scrollWidth > el.clientWidth + 2)
    check()
    const fonts = (document as Document & { fonts?: { ready: Promise<unknown> } }).fonts
    fonts?.ready.then(check)
  })
  return (
    <div style={{ padding: `${PAD_Y}px ${PAD_X}px` }} className={cn("relative flex h-full w-full flex-col", dark ? "bg-black text-white" : "bg-white text-black")}>
      <div ref={inner} data-overflow={over ? "true" : undefined} className={cn("flex min-h-0 flex-1 flex-col", center && "items-center justify-center text-center")}>{children}</div>
      <img src={dark ? "/brand/snowflake-logo-white-rgb.svg" : "/brand/snowflake-logo-color-rgb.svg"} alt="Snowflake" className="absolute bottom-[50px] right-[110px] h-[34px]" />
    </div>
  )
}

/** An item's detail as clear bullets (Lato, 28 px). */
function Bullets({ lines, light }: { lines: string[]; light?: boolean }) {
  if (!lines.length) return null
  return (
    <ul className="space-y-[10px]">
      {lines.map((l, k) => (
        <li key={k} style={{ fontSize: TYPE.body, lineHeight: 1.3 }} className={cn("flex gap-[14px]", light ? "text-white" : "text-black")}>
          <span className="mt-[12px] h-[10px] w-[10px] shrink-0 rounded-full bg-[var(--sf-blue)]" />
          <span>{l}</span>
        </li>
      ))}
    </ul>
  )
}

function ItemTitle({ children, px = TYPE.itemTitle, light }: { children: React.ReactNode; px?: number; light?: boolean }) {
  return <p style={{ fontSize: px, lineHeight: 1.1 }} className={cn(headline, light ? "text-white" : "text-[var(--sf-mid-blue)]")}>{children}</p>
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

function Team({ people, size, big }: { people: DeckPerson[]; size: number; big?: boolean }) {
  if (!people.length) return <p style={{ fontSize: TYPE.body }} className="mt-16 text-[var(--sf-mid-blue)]">Add people in Facilitator &gt; Admin &gt; Team and tick Show on slides.</p>
  return (
    <div className={cn("mt-10 grid content-start gap-y-8", big ? "grid-cols-1 gap-x-20" : "grid-cols-2 gap-x-12")}>
      {people.map((p) => (
        <div key={p.userName} className="flex min-w-0 items-center gap-8">
          <Portrait p={p} size={size} />
          <div className="min-w-0">
            <p style={{ fontSize: big ? 56 : TYPE.name, lineHeight: 1.1 }} className={cn(headline, "text-[var(--sf-mid-blue)]")}>{p.name}</p>
            {p.jobTitle && <p style={{ fontSize: TYPE.body, lineHeight: 1.3 }} className="mt-2 text-black">{p.jobTitle}</p>}
          </div>
        </div>
      ))}
    </div>
  )
}

/** One slide page, drawn on the fixed 1600 x 900 stage. */
export function SlideView({ slide, data }: { slide: Slide | RenderSlide; data: DeckData }) {
  const part = "part" in slide ? slide.part : undefined
  const facilitators = data.people.filter((p) => p.role === "FACILITATOR")
  const ctx: DeckContext = {
    facilitatorFirstName: facilitators[0]?.name.split(" ")[0], facilitatorName: facilitators[0]?.name,
    shortLink: (data.shortUrl ?? data.appUrl ?? "").replace(/^https:\/\//, ""), moduleCount: data.moduleCount,
  }
  const t = (s?: string) => fillPlaceholders(s, ctx)
  const items = (slide.items ?? []).map((i) => ({ title: t(i.title), lines: detailLines(t(i.body)), body: t(i.body) }))
  const title = t(slide.title)
  // a continued slide says which page it is, in the overline
  const kicker = [t(slide.kicker), part && part.of > 1 ? `${part.n} of ${part.of}` : ""].filter(Boolean).join("  |  ")
  const head = (light?: boolean) => (
    <>
      {kicker && <Kicker>{kicker}</Kicker>}
      {title && <div className={kicker ? "mt-2" : ""}><Title light={light} px={titleSize(title)}>{title}</Title></div>}
    </>
  )
  const sub = slide.subtitle ? <p style={{ fontSize: TYPE.subtitle, lineHeight: 1.3 }} className="mt-4 text-black">{t(slide.subtitle)}</p> : null

  switch (slide.layout) {
    case "title": {
      const px = heroSize(title)
      return (
        <Frame dark={slide.dark ?? true} center>
          {kicker && <Kicker>{kicker}</Kicker>}
          <h1 style={{ fontSize: px, lineHeight: 0.98 }} className={cn("mt-6 whitespace-pre-line text-white", headline)}>{title}</h1>
          {slide.body && <p style={{ fontSize: TYPE.heroBody, lineHeight: 1.3 }} className="mt-10 max-w-[1100px] text-white">{t(slide.body)}</p>}
        </Frame>
      )
    }
    case "cards":
    case "help": {
      const cols = cardColumns(items.length)
      return (
        <Frame dark={slide.dark}>
          {head(slide.dark)}
          <div style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }} className="mt-10 grid content-start gap-8">
            {items.map((it, k) => (
              <div key={k} className={cn("rounded-2xl border-t-[8px] bg-neutral-50 p-8", slide.layout === "help" ? "border-[var(--sf-mid-blue)]" : "border-[var(--sf-blue)]")}>
                {it.title && <ItemTitle px={TYPE.cardTitle}>{it.title}</ItemTitle>}
                <div className={it.title ? "mt-4" : ""}><Bullets lines={it.lines} /></div>
              </div>
            ))}
          </div>
        </Frame>
      )
    }
    case "numbered":
      return (
        <Frame dark={slide.dark}>
          {head(slide.dark)}
          <div className="mt-10 grid grid-cols-2 content-start gap-x-16 gap-y-10">
            {items.map((it, k) => (
              <div key={k} className="flex gap-6">
                <div style={{ fontSize: 30 }} className="flex h-[64px] w-[64px] shrink-0 items-center justify-center rounded-full bg-[var(--sf-blue)] font-heading font-black text-white">{(part?.from ?? 0) + k + 1}</div>
                <div className="min-w-0 space-y-3">
                  {it.title && <ItemTitle>{it.title}</ItemTitle>}
                  <Bullets lines={it.lines} />
                </div>
              </div>
            ))}
          </div>
        </Frame>
      )
    case "bullets":
      return (
        <Frame dark={slide.dark}>
          {head(slide.dark)}
          <div className="mt-10 space-y-7">
            {items.map((it, k) => (
              <div key={k} className="flex gap-5">
                <span className="mt-[14px] h-[14px] w-[14px] shrink-0 rounded-full bg-[var(--sf-blue)]" />
                <div className="min-w-0 space-y-3">
                  {it.title ? <ItemTitle>{it.title}</ItemTitle> : null}
                  {it.title ? <Bullets lines={it.lines} /> : <p style={{ fontSize: TYPE.itemTitle, lineHeight: 1.3 }} className="text-black">{it.lines.join(". ")}</p>}
                </div>
              </div>
            ))}
          </div>
        </Frame>
      )
    case "agenda":
      return (
        <Frame dark={slide.dark}>
          {head(slide.dark)}
          <div className="mt-8 divide-y divide-neutral-200">
            {items.map((it, k) => isAgendaLabel(it.body) ? (
              <div key={k} className="flex items-baseline gap-10 py-4">
                <span style={{ fontSize: TYPE.itemTitle }} className={cn("w-[220px] shrink-0", headline, "text-[var(--sf-blue)]")}>{it.body}</span>
                <span style={{ fontSize: TYPE.itemTitle, lineHeight: 1.3 }} className="min-w-0 text-black">{it.title}</span>
              </div>
            ) : (
              <div key={k} className="space-y-3 py-4">
                {it.title && <ItemTitle>{it.title}</ItemTitle>}
                <Bullets lines={it.lines} />
              </div>
            ))}
          </div>
        </Frame>
      )
    case "picture":
    case "video": {
      // a full-page picture or video (the Team poster, or a file pushed with slides_sync.py): it fills the stage and keeps
      // its shape, so nothing can run off the page. Videos play muted and loop; press M to hear one.
      const src = slide.media ? `/api/slides/images/${encodeURIComponent(slide.media)}` : null
      return (
        <div className="relative flex h-full w-full items-center justify-center bg-black">
          {src && slide.layout === "picture" ? <img src={src} alt={slide.title ?? "Picture"} className="h-full w-full object-contain" /> : null}
          {src && slide.layout === "video" ? <video src={src} autoPlay muted loop playsInline preload="auto" aria-label={slide.title ?? "Video"} className="h-full w-full object-contain" /> : null}
        </div>
      )
    }
    case "architecture":
      return (
        <Frame dark={slide.dark}>
          {head(slide.dark)}{sub}
          <div className="mt-8 grid grid-cols-3 gap-6">
            {[
              ["Experience", "Lab Companion", "Cortex Code", "Snowsight", "Facilitator tools"],
              ["Snowflake services", "App Runtime", "AI_COMPLETE", "Cortex Search", "Tasks and procedures"],
              ["Governed data", "CONTENT tables", "Attendee databases", "People and messages", "Stages and registries"],
            ].map(([heading, ...boxes]) => (
              <div key={heading} className="rounded-2xl border-t-[8px] border-[var(--sf-blue)] bg-neutral-50 p-6">
                <ItemTitle px={TYPE.cardTitle}>{heading}</ItemTitle>
                <div className="mt-4 space-y-3">{boxes.map((box) => <div key={box} style={{ fontSize: TYPE.body }} className="rounded-lg bg-white px-5 py-3 text-black shadow-sm">{box}</div>)}</div>
              </div>
            ))}
          </div>
        </Frame>
      )
    case "pathways": {
      const from = part?.from ?? 0
      const shown = data.pathways.slice(from, part?.to ?? data.pathways.length)
      return (
        <Frame dark={slide.dark}>
          {head(slide.dark)}{sub}
          <div className="mt-8 grid grid-cols-3 content-start gap-7">
            {shown.map((p) => (
              <div key={p.name} className="rounded-xl bg-neutral-50 p-6">
                <ItemTitle px={28}>{p.name}</ItemTitle>
                <p style={{ fontSize: TYPE.small }} className="mt-1 font-heading font-black uppercase tracking-wide text-[var(--sf-blue)]">{p.modules} modules</p>
                <p style={{ fontSize: TYPE.small, lineHeight: 1.3 }} className="mt-3 text-black">{shortBlurb(p.blurb)}</p>
              </div>
            ))}
          </div>
        </Frame>
      )
    }
    case "usecases": {
      const from = part?.from ?? 0
      const shown = data.useCases.slice(from, part?.to ?? data.useCases.length)
      return (
        <Frame dark={slide.dark}>
          {head(slide.dark)}{sub}
          <div className="mt-8 grid grid-cols-2 content-start gap-x-12 gap-y-3">
            {shown.map((u) => (
              <div key={u.title} className="flex items-center gap-5 border-b border-neutral-200 pb-4">
                <span style={{ fontSize: TYPE.small, lineHeight: 1.3 }} className="w-[200px] shrink-0 rounded-2xl bg-[var(--sf-blue)]/10 px-4 py-2 text-center font-heading font-black uppercase tracking-wide text-[var(--sf-mid-blue)]">{u.business}</span>
                <span style={{ fontSize: TYPE.body, lineHeight: 1.3 }} className="min-w-0 text-black">{u.title}</span>
              </div>
            ))}
          </div>
        </Frame>
      )
    }
    case "facilitator": {
      const people = facilitators.slice(part?.from ?? 0, part?.to ?? facilitators.length)
      const big = facilitators.length <= 2
      return <Frame dark={slide.dark}>{head(slide.dark)}<Team people={people} size={portraitSize("facilitator", facilitators.length)} big={big} /></Frame>
    }
    case "helpers": {
      const all = data.people.filter((p) => p.role === "HELPER")
      const people = all.slice(part?.from ?? 0, part?.to ?? all.length)
      return <Frame dark={slide.dark}>{head(slide.dark)}<Team people={people} size={portraitSize("helpers", all.length)} /></Frame>
    }
    case "signin": {
      const direct = data.appUrl ?? ""
      const printed = (data.shortUrl ?? direct).replace(/^https:\/\//, "")
      return (
        <Frame dark>
          <div className="flex flex-1 items-center gap-24">
            <div className="shrink-0 rounded-3xl bg-white p-8">
              {direct ? <QRCodeSVG value={direct} size={440} marginSize={1} /> : <div style={{ fontSize: TYPE.body }} className="flex h-[440px] w-[440px] items-center justify-center text-black">Link not known yet</div>}
            </div>
            <div className="min-w-0 flex-1">
              <Kicker>{t(slide.kicker) || "Let's start"}</Kicker>
              <h2 className={cn("mt-4 text-[84px] leading-none text-white", headline)}>{t(slide.title) || "Sign in"}</h2>
              <SignInSteps printed={printed} />
            </div>
          </div>
        </Frame>
      )
    }
  }
}

/** The sign-in slide's steps and link. With the room password on (setup/17), it is shown here, fetched in
 *  the presenter's browser each time (facilitators only); it is never saved in the deck. */
function SignInSteps({ printed }: { printed: string }) {
  const [roomPw, setRoomPw] = useState<string | null>(null)
  useEffect(() => {
    let live = true
    fetch("/api/attendees", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "ROOM_PASSWORD_GET" }), cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null)).then((r) => live && setRoomPw(r?.enabled && r.password ? r.password : null)).catch(() => {})
    return () => { live = false }
  }, [])
  return (
    <>
      <ol className="mt-8 space-y-4 text-[30px] leading-snug text-white">
        {[
          <>Take a <b>seat card</b> from the table</>,
          <>On your <b>laptop</b>, open the link below or scan the code</>,
          roomPw ? <>Sign in with the <b>user name</b> on your card and the <b>password</b> below</> : <>Sign in with the <b>user name and password</b> on your card</>,
          <>If asked to set up MFA, choose <b>Authenticator app</b></>,
          <>Enter your name and email, then select <b>Start the lab</b></>,
        ].map((s, k) => (
          <li key={k} className="flex gap-5"><span className="font-heading font-black text-[var(--sf-blue)]">{k + 1}</span><span>{s}</span></li>
        ))}
      </ol>
      <p className={cn("mt-8 break-all text-[60px] leading-tight text-[var(--sf-blue)]", headline)}>{printed || "..."}</p>
      {roomPw && <p className="mt-4 text-[40px] leading-tight text-white">Password <span className="font-mono font-bold text-[var(--sf-blue)]">{roomPw}</span></p>}
    </>
  )
}

/** True when a page's content runs outside the safe area. The editor warns on these; the rules should stop it happening. */
export function isOverflowing(el: HTMLElement | null): boolean {
  return !!el?.querySelector('[data-overflow="true"]')
}

/** The slides as a scaled, non-interactive stage that fits its container's width (the editor's preview and thumbnails). */
export function SlideThumb({ slide, data, className }: { slide: Slide | RenderSlide; data: DeckData; className?: string }) {
  const box = useRef<HTMLDivElement>(null)
  const [scale, setScale] = useState(0.2)
  const [over, setOver] = useState(false)
  useEffect(() => {
    const el = box.current
    if (!el) return
    const fit = () => setScale(el.clientWidth / W)
    fit()
    const ro = new ResizeObserver(fit)
    ro.observe(el)
    const watch = new MutationObserver(() => setOver(isOverflowing(el)))
    watch.observe(el, { attributes: true, subtree: true, childList: true })
    setOver(isOverflowing(el))
    return () => { ro.disconnect(); watch.disconnect() }
  }, [])
  return (
    <div ref={box} className={cn("relative aspect-[16/9] w-full overflow-hidden", className)}>
      <div className="pointer-events-none absolute left-0 top-0 origin-top-left" style={{ width: W, height: H, transform: `scale(${scale})` }}><SlideView slide={slide} data={data} /></div>
      {over && <span className="absolute left-2 top-2 flex items-center gap-1 rounded bg-destructive px-2 py-1 text-xs font-semibold text-white"><TriangleAlert className="h-3 w-3" />Too much text</span>}
    </div>
  )
}

/**
 * The facilitator's opening slides, shown from the Lab Companion: what the lab is for, who is helping, how it works,
 * the pathways, getting help, then the sign-in slide. The deck is data (lib/slides.ts), edited in
 * Facilitator > Slides > Edit. A slide with more than fits moves its extra items onto a continuation slide
 * (lib/slide-layout.ts). Arrow keys, space or a presentation clicker move between slides; F goes full
 * screen (Esc leaves it); the X closes the deck.
 */
export function SlideDeck({ deck, data }: { deck: DeckSpec; data: DeckData }) {
  const scale = useStageScale()
  const root = useRef<HTMLDivElement>(null)
  const [i, setI] = useState(0)
  const [hasEntered, setHasEntered] = useState(false)
  const slides = pagesOf(visibleSlides(deck), data)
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
      else if (e.key.toLowerCase() === "m") { const v = document.querySelector("video"); if (v) v.muted = !v.muted }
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
        <SlideView slide={slides[i]} data={data} />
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

export { CONTENT_H }
