"use client"

import { useEffect, useRef } from "react"
import { HtmlDiagram } from "@/components/lab/html-diagram"
import { ExternalLink, Film, Image as ImageIcon } from "lucide-react"

/** Files come through /api/media, which serves them from the account's content stage
 *  (setup/16_content.sql) or, failing that, from the copy built into the app. */
/** Fallback when no src is passed: /api/media serves the file from the app or the content stage */
export const mediaUrl = (file: string) => `/api/media/${encodeURIComponent(file)}`
export const isClip = (file: string) => /\.mp4$/i.test(file)
export const isPage = (file: string) => /\.html$/i.test(file)

/** A short muted, looping clip of the UI clicks for a step (or a still image, such as a
 *  diagram). Clips load only when scrolled into view and play while visible; clicking toggles
 *  play/pause. */
export function StepMedia({ file, caption, src }: { file: string; caption?: string; src?: string }) {
  const ref = useRef<HTMLVideoElement>(null)
  const url = src ?? mediaUrl(file)
  useEffect(() => {
    const video = ref.current
    if (!video) return
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          if (!video.src) video.src = url
          void video.play().catch(() => {}) // autoplay can be refused; the user can click
        } else {
          video.pause()
        }
      },
      { threshold: 0.4 },
    )
    observer.observe(video)
    return () => observer.disconnect()
  }, [url])

  if (isPage(file)) {
    // a live HTML diagram (media/clips/*.html), drawn as part of the page; or open it full size
    return (
      <figure className="w-full space-y-1">
        <HtmlDiagram url={url} title={caption || "Diagram for this step"} />
        <figcaption className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          <ImageIcon className="h-3 w-3" />
          {caption || "Diagram"}
          <a href={url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-semibold text-primary hover:underline">
            <ExternalLink className="h-3 w-3" />Open full size
          </a>
        </figcaption>
      </figure>
    )
  }

  if (!isClip(file)) {
    const small = /_face\.\w+$/i.test(file) // a character portrait, framed in Snowflake blue and kept small
    return (
      <figure className={small ? "w-52 space-y-1" : "max-w-2xl space-y-1"}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={url} alt={caption || "Diagram for this step"} loading="lazy" className={small ? "w-full rounded-md" : "w-full rounded-md border bg-muted"} />
        <figcaption className="flex items-center gap-1 text-xs text-muted-foreground">
          <ImageIcon className="h-3 w-3" />
          {caption || "Diagram"}
        </figcaption>
      </figure>
    )
  }

  return (
    <figure className="max-w-xl space-y-1">
      <video
        ref={ref}
        muted
        loop
        playsInline
        preload="none"
        onClick={(e) => (e.currentTarget.paused ? e.currentTarget.play() : e.currentTarget.pause())}
        className="w-full cursor-pointer rounded-md border bg-muted"
        aria-label={caption || "Clip showing where to click"}
      />
      <figcaption className="flex items-center gap-1 text-xs text-muted-foreground">
        <Film className="h-3 w-3" />
        {caption || "Where to click"} (click to pause)
      </figcaption>
    </figure>
  )
}
