// The opening slides as data: the spec the editor changes and the deck renders. No server imports, so the
// browser, the API routes and the tests all share one validator.

export const LAYOUTS = ["title", "cards", "numbered", "bullets", "agenda", "pathways", "usecases", "architecture", "picture", "video", "facilitator", "helpers", "help", "signin"] as const
export type Layout = (typeof LAYOUTS)[number]

export type SlideItem = { title?: string; body?: string }
export type Slide = {
  id: string
  layout: Layout
  dark?: boolean
  hidden?: boolean
  kicker?: string
  title?: string
  subtitle?: string
  body?: string
  items?: SlideItem[]
  /** picture and video layouts only: the id of a file in CONTENT.SLIDE_IMAGES (the Team poster, or media pushed with setup/tools/slides_sync.py) */
  media?: string
}
export type DeckSpec = { slides: Slide[] }

export const MAX_SLIDES = 20
export const MAX_ITEMS = 8
const MAX_TEXT = 400
const ID = /^[a-z0-9][a-z0-9-]{0,39}$/
const MEDIA = /^[A-Za-z0-9-]{8,40}$/

/** Layouts that show a list of items, and how many they hold. */
export const ITEM_LAYOUTS: Partial<Record<Layout, number>> = { cards: 4, numbered: 6, bullets: MAX_ITEMS, agenda: MAX_ITEMS, help: 4 }

export function defaultDeck(): DeckSpec {
  return {
    slides: [
      { id: "title", layout: "title", dark: true, kicker: "Hands-on lab", title: "Banking\ndata products", body: "From raw payments and client data to trusted reports, AI agents and apps, governed end to end on one platform." },
      { id: "facilitator", layout: "facilitator", kicker: "Your facilitator", title: "Who is leading today" },
      { id: "helpers", layout: "helpers", kicker: "Your helpers", title: "Who to ask when you're stuck" },
      {
        id: "outcome", layout: "cards", kicker: "Today", title: "What you'll leave with",
        items: [
          { title: "Trusted data products", body: "Payments, client and branch data, cleaned and modelled into products the bank can rely on every morning." },
          { title: "AI that answers the business", body: "Ask questions in plain English, triage alerts and build agents for relationship managers and operations." },
          { title: "Control you can prove", body: "Classify, mask and audit sensitive data, so risk and the regulator can see who saw what." },
        ],
      },
      {
        id: "how", layout: "numbered", kicker: "How the lab works", title: "Build it yourself, with a guide",
        items: [
          { title: "Your own sandbox", body: "Everything you build goes into your own database. Experiment freely: nobody else's work is touched." },
          { title: "The Lab Companion", body: "Step-by-step instructions beside Snowsight, with prompts to paste into Cortex Code." },
          { title: "Check my work", body: "Each step checks what you built, so you know you're on track before moving on." },
          { title: "Fast-forward", body: "Want to skip ahead? It builds the earlier steps for you in a couple of minutes." },
        ],
      },
      { id: "pathways", layout: "pathways", kicker: "Choose where to start", title: "Pick the pathway for your role", subtitle: "{{lab.module_count}} modules in all. Start with your role and take as many as you like." },
      { id: "usecases", layout: "usecases", kicker: "Or follow a business outcome", title: "One problem, end to end", subtitle: "Each use case runs across roles: follow the whole story, or split the steps across your team." },
      { id: "coco", layout: "title", dark: true, kicker: "Built inside Snowflake", title: "Created with Cortex Code", body: "This entire lab platform was created using CoCo inside Snowflake: the app, setup, content, checks, clips, profiles, photos and editable opening slides." },
      { id: "architecture", layout: "architecture", kicker: "How the platform works", title: "Lab Companion architecture", subtitle: "One governed Snowflake account serves the content, app, attendees, helpers and facilitator tools." },
      {
        id: "help", layout: "help", kicker: "Getting help", title: "You're not on your own",
        items: [
          { title: "Raise your hand", body: "Use Raise hand in the Lab Companion. A helper sees which step you're on and comes over." },
          { title: "Messages", body: "Tips and announcements from the facilitator appear in the Lab Companion. You can reply." },
          { title: "Stuck on a step?", body: "Check my work tells you what's missing. Fast-forward gets you to the next module." },
        ],
      },
      { id: "signin", layout: "signin", dark: true, kicker: "Let's start", title: "Sign in" },
    ],
  }
}

const isText = (v: unknown, max = MAX_TEXT) => typeof v === "string" && v.length <= max

/** Checks a deck from the editor or the model. Returns the cleaned deck, or why it was refused. */
export function validateDeck(input: unknown): { ok: true; deck: DeckSpec } | { ok: false; error: string } {
  const fail = (error: string) => ({ ok: false as const, error })
  if (!input || typeof input !== "object" || !Array.isArray((input as DeckSpec).slides)) return fail("The deck needs a list of slides")
  const raw = (input as DeckSpec).slides
  if (raw.length < 1 || raw.length > MAX_SLIDES) return fail(`A deck has 1 to ${MAX_SLIDES} slides`)
  const seen = new Set<string>()
  const slides: Slide[] = []
  for (const [n, s] of raw.entries()) {
    const at = `Slide ${n + 1}`
    if (!s || typeof s !== "object") return fail(`${at} isn't a slide`)
    if (typeof s.id !== "string" || !ID.test(s.id)) return fail(`${at} needs an id of lower-case letters, numbers and hyphens`)
    if (seen.has(s.id)) return fail(`${at}: the id "${s.id}" is used twice`)
    seen.add(s.id)
    if (!LAYOUTS.includes(s.layout)) return fail(`${at}: "${String(s.layout)}" isn't a layout. Use ${LAYOUTS.join(", ")}`)
    for (const k of ["kicker", "title", "subtitle", "body"] as const) if (s[k] !== undefined && !isText(s[k])) return fail(`${at}: ${k} must be text under ${MAX_TEXT} characters`)
    for (const k of ["dark", "hidden"] as const) if (s[k] !== undefined && typeof s[k] !== "boolean") return fail(`${at}: ${k} must be true or false`)
    if (s.layout === "picture" || s.layout === "video") {
      if (typeof s.media !== "string" || !MEDIA.test(s.media)) return fail(`${at}: a ${s.layout} slide needs its ${s.layout === "video" ? "video" : "picture"}. Make a poster in Facilitator > Admin > Team, or push a file with setup/tools/slides_sync.py`)
    } else if (s.media !== undefined) return fail(`${at}: only a picture or video slide has media`)
    let items: SlideItem[] | undefined
    if (s.items !== undefined) {
      if (!Array.isArray(s.items) || s.items.length > MAX_ITEMS) return fail(`${at}: items must be a list of up to ${MAX_ITEMS}`)
      const cap = ITEM_LAYOUTS[s.layout]
      if (cap === undefined && s.items.length) return fail(`${at}: the ${s.layout} layout has no items`)
      if (cap !== undefined && s.items.length > cap) return fail(`${at}: the ${s.layout} layout holds at most ${cap} items`)
      for (const it of s.items) if (!it || typeof it !== "object" || (it.title !== undefined && !isText(it.title)) || (it.body !== undefined && !isText(it.body))) return fail(`${at}: each item is { title, body } text`)
      items = s.items.map((it) => ({ ...(it.title !== undefined ? { title: it.title } : {}), ...(it.body !== undefined ? { body: it.body } : {}) }))
    }
    slides.push({
      id: s.id, layout: s.layout,
      ...(s.dark !== undefined ? { dark: s.dark } : {}), ...(s.hidden !== undefined ? { hidden: s.hidden } : {}),
      ...(s.kicker !== undefined ? { kicker: s.kicker } : {}), ...(s.title !== undefined ? { title: s.title } : {}),
      ...(s.subtitle !== undefined ? { subtitle: s.subtitle } : {}), ...(s.body !== undefined ? { body: s.body } : {}),
      ...(items ? { items } : {}),
      ...((s.layout === "picture" || s.layout === "video") && s.media ? { media: s.media } : {}),
    })
  }
  const last = slides[slides.length - 1]
  if (last.layout !== "signin") return fail("The sign-in slide must stay last")
  if (slides.filter((s) => s.layout === "signin").length !== 1) return fail("There must be exactly one sign-in slide")
  if (last.hidden) return fail("The sign-in slide can't be hidden")
  return { ok: true, deck: { slides } }
}

export type DeckContext = { facilitatorFirstName?: string; facilitatorName?: string; shortLink?: string; moduleCount?: number }

/** Fills {{facilitator.first_name}}, {{facilitator.name}}, {{lab.short_link}} and {{lab.module_count}}. Unknown ones are left out. */
export function fillPlaceholders(text: string | undefined, ctx: DeckContext): string {
  if (!text) return ""
  const values: Record<string, string> = {
    "facilitator.first_name": ctx.facilitatorFirstName ?? "", "facilitator.name": ctx.facilitatorName ?? "",
    "lab.short_link": ctx.shortLink ?? "", "lab.module_count": ctx.moduleCount != null ? String(ctx.moduleCount) : "",
  }
  return text.replace(/\{\{\s*([a-z_.]+)\s*\}\}/g, (_m, k: string) => values[k] ?? "")
}

/** Slides the audience sees, in order. */
export const visibleSlides = (deck: DeckSpec) => deck.slides.filter((s) => !s.hidden)
