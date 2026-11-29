import { Fragment, type ReactNode } from "react"

/** Renders the small subset of markdown used in vignette READMEs: `code`, **bold** and [links](https://...).
 *  Links must be https and open in a new tab, so the lab stays open beside them. */
export function InlineMd({ text }: { text: string }) {
  const parts: ReactNode[] = []
  const re = /(`[^`]+`|\*\*[^*]+\*\*|\[[^\]]+\]\(https:\/\/[^)\s]+\))/g
  let last = 0
  let m: RegExpExecArray | null
  while ((m = re.exec(text))) {
    if (m.index > last) parts.push(text.slice(last, m.index))
    const tok = m[0]
    if (tok.startsWith("`")) {
      parts.push(<code key={m.index} className="rounded bg-muted px-1 py-0.5 text-[0.85em]">{tok.slice(1, -1)}</code>)
    } else if (tok.startsWith("[")) {
      const [, label, href] = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(tok)!
      parts.push(<a key={m.index} href={href} target="_blank" rel="noreferrer" className="font-semibold text-primary underline-offset-2 hover:underline">{label}</a>)
    } else {
      parts.push(<strong key={m.index}>{tok.slice(2, -2)}</strong>)
    }
    last = m.index + tok.length
  }
  if (last < text.length) parts.push(text.slice(last))
  return <>{parts.map((p, i) => <Fragment key={i}>{p}</Fragment>)}</>
}
