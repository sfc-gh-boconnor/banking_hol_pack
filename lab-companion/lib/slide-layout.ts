// Slide layout rules shared by the renderer, the chat editor and the tests (no server imports).
//
// The stage is 1600 x 900 and is scaled to the projector. Type sizes below are stage pixels: on a 1920 wide projector
// they grow by 1.2, so body text at 28 is about 34 px on screen and nothing is smaller than 24 (about 29 px).
// Text that would run past the safe area is never shrunk below these sizes: it moves to the next slide instead.
import type { Slide, SlideItem } from "@/lib/slides"

export const STAGE_W = 1600
export const STAGE_H = 900
export const PAD_X = 110
export const PAD_Y = 90
/** The safe area inside the page margins. Nothing is drawn outside it except the logo. */
export const CONTENT_W = STAGE_W - 2 * PAD_X
export const CONTENT_H = STAGE_H - 2 * PAD_Y

/** Snowflake brand type: Texta Black capitals for overlines and headlines, Lato Regular for everything else. */
export const TYPE = {
  hero: [120, 104, 88, 72], // title slides: biggest that fits
  title: [64, 56, 52], // slide titles: biggest that fits, never smaller than the last
  kicker: 24,
  subtitle: 30,
  cardTitle: 30,
  itemTitle: 32,
  body: 28, // primary text, nothing below this except secondary labels
  small: 24, // secondary labels and blurbs: the floor for any text
  name: 40,
  heroBody: 34,
} as const

// Average character widths as a fraction of the font size. Deliberately generous so text is estimated slightly too
// large: a slide may split one item early, but nothing is ever clipped.
const LATO = 0.5 // Lato Regular measured at about 0.46 of the font size on the live slides, plus a margin
const CAPS = 0.6 // Texta Black capitals: measured at about 0.5 of the font size on the live slides, plus a margin
const LH_BODY = 1.3
const LH_TITLE = 1.05

export const LIMITS = { kicker: 40, title: 60, itemTitle: 40, detail: 110, detailsPerItem: 4, heroBodyLines: 5 } as const

const EMOJI = /\p{Extended_Pictographic}/u

/** How many lines `text` takes when wrapped at `widthPx`. Explicit new lines count. */
export function wrapLines(text: string, fontPx: number, widthPx: number, factor = LATO): number {
  if (!text) return 0
  const perChar = fontPx * factor
  let total = 0
  for (const para of text.split("\n")) {
    let lines = 1
    let used = 0
    for (const word of para.split(/\s+/).filter(Boolean)) {
      const w = word.length * perChar
      const need = used === 0 ? w : used + perChar + w
      if (need <= widthPx || used === 0) used = need
      else { lines++; used = w }
      // a single word wider than the line breaks across lines
      while (used > widthPx) { lines++; used -= widthPx }
    }
    total += lines
  }
  return total
}

// a sentence ends at . ! or ? followed by a space, except after an abbreviation such as "e.g." or "etc."
const SENTENCE_END = /(?<=[.!?])(?<!\b(?:e\.g|i\.e|etc|vs|approx|no|inc|ltd|co|dr|mr|mrs|ms|st)\.)\s+/i

/** An item's detail text as bullet lines: one per new line, or one per sentence when it is a single run of sentences. */
export function detailLines(body?: string): string[] {
  if (!body) return []
  const lines = body.split("\n").map((l) => l.replace(/^\s*[-*\u2022]\s*/, "").trim()).filter(Boolean)
  if (lines.length === 1) {
    // split after . ! or ? only when a space follows, so "Next.js", "e.g." inside a word and "3.5" stay whole
    const sentences = lines[0].split(SENTENCE_END).map((x) => x.trim()).filter(Boolean)
    if (sentences.length > 1) return sentences.map((x) => x.replace(/\.$/, ""))
    return [lines[0].replace(/\.$/, "")]
  }
  return lines.map((l) => l.replace(/\.$/, ""))
}

/** The biggest title size that keeps it to two lines (the smallest when it can't). */
export function titleSize(text: string): number {
  for (const px of TYPE.title) if (wrapLines(text, px, CONTENT_W, CAPS) <= 2) return px
  return TYPE.title[TYPE.title.length - 1]
}

/** The biggest title-slide size that keeps the title to three lines. */
export function heroSize(text: string): number {
  for (const px of TYPE.hero) if (wrapLines(text, px, CONTENT_W, CAPS) <= 3) return px
  return TYPE.hero[TYPE.hero.length - 1]
}

/** The size of each portrait. Fixed for the whole team, so continuation slides match the first. */
export function portraitSize(layout: "facilitator" | "helpers", total: number): number {
  if (layout === "facilitator" && total <= 2) return 300
  return total <= 4 ? 220 : 150
}

const BLURB_MAX = 90

/** A pathway's blurb on the slide: its first sentence, cut at a word if it is still long. Never clipped by the page. */
export function shortBlurb(text: string): string {
  const first = detailLines(text)[0] ?? ""
  if (first.length <= BLURB_MAX) return first
  const cut = first.slice(0, BLURB_MAX - 3)
  return `${cut.slice(0, cut.lastIndexOf(" ") > 50 ? cut.lastIndexOf(" ") : BLURB_MAX - 3)}...`
}

/** An agenda row has a short label (a time or a day) in the left column. Longer text is detail, drawn as a title with bullets. */
export const AGENDA_LABEL_MAX = 22
export const isAgendaLabel = (body?: string) => !body || body.length <= AGENDA_LABEL_MAX

const BULLET_INDENT = 34

/** Height of an item's title and bullets in a column `widthPx` wide. */
function itemBlock(item: SlideItem, widthPx: number, titlePx: number): number {
  const title = item.title ? wrapLines(item.title, titlePx, widthPx, CAPS) * titlePx * LH_TITLE * 1.1 : 0
  const details = detailLines(item.body)
  const body = details.reduce((h, d) => h + wrapLines(d, TYPE.body, widthPx - BULLET_INDENT) * TYPE.body * LH_BODY + 10, 0)
  return title + (title && body ? 12 : 0) + body
}

function headerHeight(s: Slide): number {
  let h = 0
  if (s.kicker) h += TYPE.kicker * 1.25 + 8
  if (s.title) h += wrapLines(s.title, titleSize(s.title), CONTENT_W, CAPS) * titleSize(s.title) * LH_TITLE
  if (s.subtitle) h += 16 + wrapLines(s.subtitle, TYPE.subtitle, CONTENT_W) * TYPE.subtitle * LH_BODY
  return h + 40
}

function gridHeight(heights: number[], cols: number, gap: number): number {
  let total = 0
  let rows = 0
  for (let i = 0; i < heights.length; i += cols) {
    total += Math.max(...heights.slice(i, i + cols))
    rows++
  }
  return total + gap * Math.max(0, rows - 1)
}

export type LayoutData = {
  pathways: { name: string; blurb: string }[]
  useCases: { title: string; business: string }[]
  people: { role: string | null }[]
}
export type Part = { from: number; to: number; n: number; of: number }
/** A slide as drawn: one page of a slide that may have been split. `part` says which items it holds. */
export type RenderSlide = Slide & { sourceId: string; part?: Part }

/** Where a list of `count` items breaks into pages that each fit; pages are balanced and keep whole rows. */
function split(count: number, fits: (from: number, to: number) => boolean): [number, number][] {
  if (count <= 0) return [[0, 0]]
  const greedy: [number, number][] = []
  for (let from = 0; from < count; ) {
    let to = from + 1
    while (to < count && fits(from, to + 1)) to++
    greedy.push([from, to])
    from = to
  }
  if (greedy.length === 1) return greedy
  // spread the items evenly over the pages: 7 cards become 4 and 3, never 6 and a lone 1
  const per = Math.ceil(count / greedy.length)
  const balanced: [number, number][] = []
  for (let f = 0; f < count; f += per) balanced.push([f, Math.min(count, f + per)])
  return balanced.every(([f, t]) => fits(f, t)) ? balanced : greedy
}

export const cardColumns = (n: number) => (n <= 3 ? Math.max(1, n) : 2)

const GAP = { bullets: 28, agenda: 0, cards: 32, help: 32, numbered: 40, pathways: 28, usecases: 12 } as const
export const GRID_COLS = { bullets: 1, agenda: 1, numbered: 2, pathways: 3, usecases: 2 } as const

/** Heights of each item of an item-based or data-based layout, in the column it will be drawn in. */
function heights(s: Slide, d: LayoutData): { h: number[]; cols: number; gap: number } {
  const items = s.items ?? []
  switch (s.layout) {
    case "bullets": return { h: items.map((it) => itemBlock(it, CONTENT_W - 34, TYPE.itemTitle)), cols: 1, gap: GAP.bullets }
    case "agenda": return {
      h: items.map((it) => isAgendaLabel(it.body)
        ? Math.max(1, wrapLines(it.title ?? "", TYPE.itemTitle, CONTENT_W - 260), wrapLines(it.body ?? "", TYPE.itemTitle, 220, CAPS)) * TYPE.itemTitle * LH_BODY + 32
        : itemBlock(it, CONTENT_W, TYPE.itemTitle) + 32),
      cols: 1, gap: 0,
    }
    case "cards":
    case "help": {
      const cols = cardColumns(items.length)
      const inner = (CONTENT_W - GAP.cards * (cols - 1)) / cols - 64
      return { h: items.map((it) => 8 + 64 + itemBlock(it, inner, TYPE.cardTitle)), cols, gap: GAP.cards }
    }
    case "numbered": return { h: items.map((it) => itemBlock(it, (CONTENT_W - 64) / 2 - 88, TYPE.itemTitle)), cols: 2, gap: GAP.numbered }
    case "pathways": {
      const inner = (CONTENT_W - GAP.pathways * 2) / 3 - 48
      return { h: d.pathways.map((p) => 48 + wrapLines(p.name, 28, inner, CAPS) * 28 * LH_TITLE * 1.1 + 40 + wrapLines(shortBlurb(p.blurb), TYPE.small, inner) * TYPE.small * LH_BODY), cols: 3, gap: GAP.pathways }
    }
    case "usecases": {
      const colW = (CONTENT_W - 48) / 2
      return { h: d.useCases.map((u) => Math.max(wrapLines(u.business, TYPE.small, 200 - 32, CAPS) * TYPE.small * LH_BODY + 16, wrapLines(u.title, TYPE.body, colW - 250) * TYPE.body * LH_BODY) + 28), cols: 2, gap: GAP.usecases }
    }
    default: return { h: [], cols: 1, gap: 0 }
  }
}

const PEOPLE_COLS = 2
const peopleRows = (k: number) => Math.ceil(k / PEOPLE_COLS)

function pageOf(s: Slide, part?: Part): RenderSlide {
  return { ...s, sourceId: s.id, id: part && part.n > 1 ? `${s.id}-${part.n}` : s.id, ...(part && part.of > 1 ? { part } : {}) }
}

/** One slide as one or more pages: whatever doesn't fit moves to a continuation slide with the same title. */
export function paginateSlide(s: Slide, d: LayoutData): RenderSlide[] {
  const avail = CONTENT_H - headerHeight(s)
  let ranges: [number, number][] | null = null
  let count = 0

  if (s.layout === "facilitator" || s.layout === "helpers") {
    const role = s.layout === "facilitator" ? "FACILITATOR" : "HELPER"
    count = d.people.filter((p) => p.role === role).length
    const size = portraitSize(s.layout, count)
    const big = s.layout === "facilitator" && count <= 2
    ranges = big ? [[0, count]] : split(count, (f, t) => peopleRows(t - f) * (size + 32) <= avail)
  } else if (["bullets", "agenda", "cards", "help", "numbered", "pathways", "usecases"].includes(s.layout)) {
    const { h, cols, gap } = heights(s, d)
    count = h.length
    ranges = split(count, (f, t) => gridHeight(h.slice(f, t), cols, gap) <= avail)
  }
  if (!ranges || ranges.length <= 1) return [pageOf(s, ranges ? { from: 0, to: count, n: 1, of: 1 } : undefined)]

  return ranges.map(([from, to], k) => {
    const part: Part = { from, to, n: k + 1, of: ranges.length }
    const items = s.items ? s.items.slice(from, to) : undefined
    return pageOf({ ...s, ...(items ? { items } : {}) }, part)
  })
}

export function paginate(slides: Slide[], d: LayoutData): RenderSlide[] {
  return slides.flatMap((s) => paginateSlide(s, d))
}

/** Brand and layout problems with a deck, as plain sentences. Empty means it complies. */
export function lintDeck(slides: Slide[]): string[] {
  const out: string[] = []
  slides.forEach((s, n) => {
    const at = `Slide ${n + 1} (${s.layout})`
    const texts = [s.kicker, s.title, s.subtitle, s.body, ...(s.items ?? []).flatMap((i) => [i.title, i.body])]
    if (texts.some((t) => t && EMOJI.test(t))) out.push(`${at}: remove emoji, the Snowflake brand doesn't use them`)
    if (s.kicker && s.kicker.length > LIMITS.kicker) out.push(`${at}: the kicker is ${s.kicker.length} characters, keep it under ${LIMITS.kicker}`)
    if (s.layout === "title") {
      if (s.body && wrapLines(s.body, TYPE.heroBody, 1100) > LIMITS.heroBodyLines) out.push(`${at}: the text under the title is too long for one slide, shorten it`)
      if (s.title && wrapLines(s.title, TYPE.hero[TYPE.hero.length - 1], CONTENT_W, CAPS) > 3) out.push(`${at}: the title is too long, use at most three short lines`)
    } else if (s.layout !== "signin" && s.title && (s.title.length > LIMITS.title || wrapLines(s.title, TYPE.title[TYPE.title.length - 1], CONTENT_W, CAPS) > 2)) {
      out.push(`${at}: the title is ${s.title.length} characters, keep it under ${LIMITS.title} and on at most two lines`)
    }
    ;(s.items ?? []).forEach((it, k) => {
      const where = `${at}, item ${k + 1}`
      if (it.title && it.title.length > LIMITS.itemTitle) out.push(`${where}: the item title is ${it.title.length} characters, keep it under ${LIMITS.itemTitle}`)
      const details = detailLines(it.body)
      if (s.layout === "agenda" && it.body && !isAgendaLabel(it.body) && details.length > LIMITS.detailsPerItem) out.push(`${where}: ${details.length} bullets, keep it to ${LIMITS.detailsPerItem}`)
      if (s.layout !== "agenda" && details.length > LIMITS.detailsPerItem) out.push(`${where}: ${details.length} bullets, keep it to ${LIMITS.detailsPerItem} or split the item`)
      if ((s.layout !== "agenda" || !isAgendaLabel(it.body)) && details.some((d) => d.length > LIMITS.detail)) out.push(`${where}: a bullet is longer than ${LIMITS.detail} characters, shorten it`)
    })
    if (s.items?.length) {
      const { h } = heights(s, { pathways: [], useCases: [], people: [] })
      if (h.some((x) => x > CONTENT_H - headerHeight(s))) out.push(`${at}: one item is too long to fit a slide even on its own, shorten it`)
    }
  })
  return out
}
