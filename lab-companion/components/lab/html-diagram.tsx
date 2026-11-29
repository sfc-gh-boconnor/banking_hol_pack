"use client"

import { useEffect, useRef, useState } from "react"

/**
 * An HTML diagram (media/clips/*.html) drawn as part of the page, not in a frame, so it flows with the
 * step and never has a scroll bar of its own. It goes into a shadow root, so its styles stay inside it.
 * The files come from the lab's own Git repo; anything that could run is still stripped first.
 */
export function HtmlDiagram({ url, title }: { url: string; title: string }) {
  const host = useRef<HTMLDivElement>(null)
  const [state, setState] = useState<"loading" | "ok" | "error">("loading")

  useEffect(() => {
    let live = true
    fetch(url)
      .then((r) => (r.ok ? r.text() : Promise.reject(new Error(String(r.status)))))
      .then((html) => {
        if (!live || !host.current) return
        const doc = new DOMParser().parseFromString(html, "text/html")
        doc.querySelectorAll("script, iframe, object, embed, form, link, meta, base").forEach((n) => n.remove())
        doc.querySelectorAll("*").forEach((el) => {
          for (const a of [...el.attributes]) {
            if (/^on/i.test(a.name) || /^\s*javascript:/i.test(a.value)) el.removeAttribute(a.name)
          }
        })
        // links (e.g. the Cortex Code download) open beside the lab, not in place of it
        doc.querySelectorAll("a[href]").forEach((a) => { a.setAttribute("target", "_blank"); a.setAttribute("rel", "noreferrer") })
        // page-level selectors become the shadow root's: :root -> :host, body -> the wrapper. Breakpoints
        // follow the step's width, not the window's (the step column is narrower than the screen)
        const css = [...doc.querySelectorAll("style")]
          .map((s) => s.textContent ?? "")
          .join("\n")
          .replace(/:root/g, ":host")
          .replace(/(^|[\s,}])body(?=[\s{,.:])/g, "$1.diagram-body")
          .replace(/@media\s*\(\s*(max|min)-width/g, "@container (\$1-width")
        const root = host.current.shadowRoot ?? host.current.attachShadow({ mode: "open" })
        root.innerHTML = ""
        const style = document.createElement("style")
        style.textContent = `:host { display: block; } .diagram-body { container-type: inline-size; } .diagram-body * { min-width: 0; overflow-wrap: anywhere; } ${css}`
        const body = document.createElement("div")
        body.className = "diagram-body"
        body.innerHTML = doc.body.innerHTML
        root.append(style, body)
        setState("ok")
      })
      .catch(() => live && setState("error"))
    return () => { live = false }
  }, [url])

  return (
    <>
      {state === "error" && (
        <p className="rounded-md border bg-muted p-4 text-sm text-muted-foreground">The diagram couldn&apos;t load. Ask your facilitator to press Reload lab content.</p>
      )}
      {state === "loading" && <div className="h-40 animate-pulse rounded-md bg-muted" />}
      <div ref={host} role="img" aria-label={title} className={state === "ok" ? "w-full" : "hidden"} />
    </>
  )
}
