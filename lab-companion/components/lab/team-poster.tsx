"use client"

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import Link from "next/link"
import { Image as ImageIcon, Sparkles } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { photoUrl, usePeople } from "@/components/lab/avatar"
import { POSTER_H, POSTER_W, drawPoster, loadImage, loadPosterFonts, type PosterAssets } from "@/lib/team-poster-draw"
import {
  MAX_POSTER_PEOPLE, POSTER_LIMITS, THEME_LABELS, POSTER_THEMES, defaultPosterText, type PosterPerson, type PosterText, type PosterTheme,
} from "@/lib/team-poster-text"
import { postJson } from "@/components/lab/use-lab-mode"
import type { DeckSpec } from "@/lib/slides"

const field = "w-full rounded-md border bg-background px-3 py-2 text-sm"

/** Make a funny Team poster from the profile photos of everyone ticked Show on slides, and add it to the opening slides. */
export function TeamPosterButton({ label = "Team poster", onAdded }: { label?: string; onAdded?: () => void }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <Button size="sm" variant="outline" onClick={() => setOpen(true)}><ImageIcon className="h-4 w-4" />{label}</Button>
      {open && <TeamPosterDialog onClose={(added) => { setOpen(false); if (added) onAdded?.() }} />}
    </>
  )
}

function TeamPosterDialog({ onClose }: { onClose: (added: boolean) => void }) {
  const data = usePeople()
  const candidates = useMemo<(PosterPerson & { version: number; hasPhoto: boolean })[]>(
    () => (data?.people ?? [])
      .filter((p) => p.SHOW_ON_SLIDES && (p.ROLE_LABEL === "FACILITATOR" || p.ROLE_LABEL === "HELPER"))
      .sort((a, b) => (a.ROLE_LABEL === b.ROLE_LABEL ? 0 : a.ROLE_LABEL === "FACILITATOR" ? -1 : 1))
      .map((p) => ({ userName: p.USER_NAME, name: [p.FIRST_NAME, p.LAST_NAME].filter(Boolean).join(" ") || p.USER_NAME, jobTitle: p.JOB_TITLE, role: p.ROLE_LABEL, version: p.PHOTO_VERSION, hasPhoto: p.HAS_PHOTO })),
    [data],
  )
  const [chosen, setChosen] = useState<string[] | null>(null)
  const [theme, setTheme] = useState<PosterTheme>("heist")
  const [text, setText] = useState<PosterText | null>(null)
  const [busy, setBusy] = useState<"write" | "add" | null>(null)
  const [problem, setProblem] = useState<string | null>(null)
  const [note, setNote] = useState<string | null>(null)
  const [done, setDone] = useState(false)
  const canvas = useRef<HTMLCanvasElement>(null)
  const logo = useRef<HTMLImageElement | null>(null)

  const people = useMemo(() => candidates.filter((p) => (chosen ?? candidates.map((c) => c.userName)).includes(p.userName)).slice(0, MAX_POSTER_PEOPLE), [candidates, chosen])
  const key = people.map((p) => p.userName).join(",")

  // fresh fixed text when the theme or the crew changes; the AI button replaces it with jokes
  useEffect(() => { if (people.length) setText(defaultPosterText(theme, people)) }, [theme, key]) // eslint-disable-line react-hooks/exhaustive-deps

  const draw = useCallback(async () => {
    if (!canvas.current || !text || !people.length) return
    await loadPosterFonts()
    logo.current ??= await loadImage("/brand/snowflake-logo-white-rgb.svg")
    const photos = await Promise.all(people.map((p) => (p.hasPhoto ? loadImage(photoUrl(p.userName, p.version, "full")) : Promise.resolve(null))))
    const assets: PosterAssets = { photos, logo: logo.current }
    if (canvas.current) drawPoster(canvas.current, theme, people, text, assets)
  }, [text, people, theme])
  useEffect(() => { const t = setTimeout(draw, 150); return () => clearTimeout(t) }, [draw])

  async function write() {
    setBusy("write"); setProblem(null); setNote(null)
    try {
      const r = await postJson<{ text: PosterText; written: "ai" | "default" }>("/api/slides/poster-text", { theme, people: people.map((p) => p.userName) })
      setText(r.text)
      setNote(r.written === "ai" ? "Jokes written. Read every line before you use it, and edit anything you don't like." : "The writer wasn't available, so these are the built-in lines.")
    } catch (e) {
      setProblem(e instanceof Error ? e.message : "Couldn't write the jokes")
    } finally {
      setBusy(null)
    }
  }

  async function add() {
    if (!canvas.current) return
    setBusy("add"); setProblem(null); setNote(null)
    try {
      await draw()
      const b64 = canvas.current.toDataURL("image/png").split(",")[1]
      const { id } = await postJson<{ id: string }>("/api/slides/images", { png: b64, name: `Team poster (${THEME_LABELS[theme]})` })
      const current = await fetch("/api/slides", { cache: "no-store" }).then((r) => r.json()) as { deck: DeckSpec }
      const slides = current.deck.slides.filter((s) => !(s.layout === "picture" && s.id.startsWith("poster")))
      const at = slides.findIndex((s) => s.layout === "signin")
      slides.splice(at < 0 ? slides.length : at, 0, { id: "poster", layout: "picture", title: "Team poster", image: id })
      await postJson("/api/slides", { action: "SET", deck: { slides } })
      setDone(true)
    } catch (e) {
      setProblem(e instanceof Error ? e.message : "Couldn't add the poster")
    } finally {
      setBusy(null)
    }
  }

  const setLine = (i: number, k: "role" | "quip", v: string) => text && setText({ ...text, lines: text.lines.map((l, n) => (n === i ? { ...l, [k]: v } : l)) })
  const setTop = (k: "titleTop" | "titleMain" | "subtitle" | "footer", v: string) => text && setText({ ...text, [k]: v })

  return (
    <Dialog open onOpenChange={(o) => !o && onClose(done)}>
      <DialogContent className="max-h-[92vh] overflow-auto sm:max-w-5xl">
        <DialogHeader>
          <DialogTitle>Team poster</DialogTitle>
          <DialogDescription>A funny poster of your team, drawn from their profile photos, for the opening slides. Only people with Show on slides ticked can be in it, so everyone has agreed.</DialogDescription>
        </DialogHeader>

        {!data ? <p className="text-sm text-muted-foreground">Loading the team</p> : candidates.length === 0 ? (
          <p className="rounded-md border p-3 text-sm">Nobody is ticked Show on slides yet. Tick it for each person you want on the poster, in the Team card, then come back.</p>
        ) : (
          <div className="grid gap-4 lg:grid-cols-[320px_1fr]">
            <div className="space-y-4">
              <fieldset className="space-y-1">
                <legend className="text-sm font-medium">Who is on it (up to {MAX_POSTER_PEOPLE})</legend>
                {candidates.map((p) => {
                  const on = people.some((x) => x.userName === p.userName)
                  return (
                    <label key={p.userName} className="flex items-center gap-2 text-sm">
                      <input type="checkbox" checked={on} onChange={() => {
                        const base = chosen ?? candidates.map((c) => c.userName)
                        setChosen(on ? base.filter((u) => u !== p.userName) : [...base, p.userName])
                      }} />
                      {p.name}{!p.hasPhoto && <span className="text-xs text-muted-foreground">(no photo: shows initials)</span>}
                    </label>
                  )
                })}
              </fieldset>

              <label className="block space-y-1 text-sm">
                <span className="font-medium">Theme</span>
                <select value={theme} onChange={(e) => setTheme(e.target.value as PosterTheme)} className={field}>
                  {POSTER_THEMES.map((t) => <option key={t} value={t}>{THEME_LABELS[t]}</option>)}
                </select>
              </label>

              <Button variant="outline" size="sm" disabled={busy !== null || !people.length} onClick={write}>
                <Sparkles className="h-4 w-4" />{busy === "write" ? "Writing the jokes" : "Write the jokes with AI"}
              </Button>
              <p className="text-xs text-muted-foreground">The writer sees names, job titles and roles only. Photos never leave your account.</p>

              {text && (
                <div className="space-y-2">
                  {(["titleTop", "titleMain", "subtitle", "footer"] as const).map((k) => (
                    <label key={k} className="block space-y-0.5 text-xs">
                      <span className="font-medium">{{ titleTop: "Title, small line", titleMain: "Title, big line", subtitle: "Under the title", footer: "Bottom line" }[k]}</span>
                      <input value={text[k]} maxLength={k === "subtitle" ? POSTER_LIMITS.subtitle : POSTER_LIMITS.title + 30} onChange={(e) => setTop(k, e.target.value)} className={field} />
                    </label>
                  ))}
                  {people.map((p, i) => (
                    <div key={p.userName} className="space-y-1 rounded-md border p-2">
                      <p className="text-xs font-medium">{p.name}</p>
                      <input aria-label={`Role for ${p.name}`} value={text.lines[i]?.role ?? ""} maxLength={POSTER_LIMITS.role} onChange={(e) => setLine(i, "role", e.target.value.toUpperCase())} className={field} />
                      <input aria-label={`Joke for ${p.name}`} value={text.lines[i]?.quip ?? ""} maxLength={POSTER_LIMITS.quip} onChange={(e) => setLine(i, "quip", e.target.value)} className={field} />
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="space-y-3">
              <canvas ref={canvas} width={POSTER_W} height={POSTER_H} className="w-full rounded-lg border bg-black" aria-label="Poster preview" />
              {note && <p className="text-xs text-muted-foreground">{note}</p>}
              {problem && <p role="alert" className="rounded-md border border-destructive/40 bg-destructive/5 p-2 text-xs text-destructive">{problem}</p>}
              {done ? (
                <p className="text-sm">Added before the sign-in slide. <Link className="font-semibold underline" href="/facilitator/slides/edit">Open the slide editor</Link></p>
              ) : (
                <div className="flex flex-wrap items-center gap-2">
                  <Button disabled={busy !== null || !people.length} onClick={add}>{busy === "add" ? "Adding" : "Add to the opening slides"}</Button>
                  <Button variant="ghost" onClick={() => { const a = document.createElement("a"); a.href = canvas.current?.toDataURL("image/png") ?? ""; a.download = "team-poster.png"; a.click() }}>Download PNG</Button>
                  <span className="text-xs text-muted-foreground">Replaces any earlier team poster in the deck. Undo is in the slide editor.</span>
                </div>
              )}
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}
