// Server-only: one plain-English instruction in, a validated deck out. One AI_COMPLETE call, like lib/content-answer.ts.
import { querySnowflake } from "@/lib/snowflake"
import { ITEM_LAYOUTS, LAYOUTS, MAX_SLIDES, validateDeck, type DeckSpec } from "@/lib/slides"
import { LIMITS, lintDeck } from "@/lib/slide-layout"

const DEFAULT_MODEL = "claude-sonnet-4-6"
const FALLBACK_MODEL = "llama3.3-70b"
const MODEL_NAME = /^[a-z0-9][a-z0-9.\-]{1,60}$/

async function slidesModel(): Promise<string> {
  try {
    const [row] = await querySnowflake("SELECT MAX(VALUE) AS V FROM BANKING_HOL.LAB.SETUP_CONFIG WHERE KEY = 'SLIDES_MODEL'")
    const v = String(row?.V ?? "").trim().toLowerCase()
    return MODEL_NAME.test(v) ? v : DEFAULT_MODEL
  } catch {
    return DEFAULT_MODEL
  }
}

function prompt(instruction: string, deck: DeckSpec): string {
  const items = Object.entries(ITEM_LAYOUTS).map(([l, n]) => `${l} (up to ${n} items)`).join(", ")
  return `You edit the opening slides of a Snowflake hands-on lab for banks. The deck is JSON: { "slides": [ ... ] }.
Each slide is { "id", "layout", "dark"?, "hidden"?, "kicker"?, "title"?, "subtitle"?, "body"?, "items"?: [{ "title"?, "body"? }] }.
Layouts: ${LAYOUTS.join(", ")}.
Layouts with items: ${items}. Other layouts take no items.
- title: kicker, title (use \\n for a line break), body. Dark by default.
- pathways, usecases: kicker, title, subtitle only. Their content is filled in by the app. Keep one of each unless asked.
- facilitator, helpers: kicker, title only. The app shows the people.
- signin: always the last slide, exactly one, never hidden. Leave it alone.
Placeholders you may use in any text: {{facilitator.first_name}}, {{facilitator.name}}, {{lab.short_link}}, {{lab.module_count}}.
Rules: at most ${MAX_SLIDES} slides. Each id is unique, lower-case letters, numbers and hyphens. Keep slides the user didn't mention exactly as they are. To remove a slide set "hidden": true rather than deleting it, unless the user says delete.
Snowflake brand and layout rules, which every deck must follow:
- Titles first, detail second. Every item has a short "title" (under ${LIMITS.itemTitle} characters, a noun phrase or an outcome) and its detail in "body" as clear bullets: one bullet per line in "body", separated by the two characters \\n, at most ${LIMITS.detailsPerItem} bullets, each under ${LIMITS.detail} characters and a single idea. Never write a paragraph in "body".
- Headlines are short: under ${LIMITS.title} characters, one idea, at most two lines. The kicker (overline) is under ${LIMITS.kicker} characters. Write them in normal sentence case: the slide shows them in Texta Black capitals, as the Snowflake brand requires.
- UK spelling, plain English, no jargon, no emoji, no exclamation marks, no colours or fonts in the text. The deck is always Snowflake branded: you can't change fonts, colours or the logo.
- Nothing may run off a slide. If a list is too long for one slide, just keep adding items: the app moves what doesn't fit onto a continuation slide with the same title. Don't shrink text, and don't pack several ideas into one item to save space.
- Slides are read from the back of a room: write less. Prefer 3 to 6 items per list, and a bullet should be readable in a few seconds.
- Agenda slides: "title" is the session name and "body" is only its time or day (under 22 characters, for example "9:30" or "Day 1"). If a session needs a description, don't use the agenda layout: use the bullets layout, with the session as the item title and the description as bullets.
- Picture and video slides ("layout": "picture" or "video", with a "media" id) hold a poster or a file the facilitator added. Leave "media" exactly as it is, never invent one, and never create a picture or video slide yourself: tell the facilitator to make a poster in Facilitator > Admin > Team, or to add the file with the hol-slides skill. You may move, hide or retitle them.
- "dark" is only for title and sign-in slides.
Reply with ONLY a JSON object { "deck": { "slides": [...] }, "summary": "one sentence saying what you changed" }. No markdown fences.

CURRENT DECK
${JSON.stringify(deck)}

INSTRUCTION
${instruction}`
}

async function complete(model: string, text: string): Promise<string> {
  // the model name can't be a bind variable; it's checked against MODEL_NAME, the prompt is bound
  const [row] = await querySnowflake(`SELECT AI_COMPLETE('${model}', ?) AS A`, { binds: [text] })
  const raw = String(row?.A ?? "").trim()
  if (raw.startsWith('"') && raw.endsWith('"')) {
    try {
      return String(JSON.parse(raw)).trim()
    } catch {
      /* not JSON after all */
    }
  }
  return raw
}

function parseReply(reply: string): unknown {
  const body = reply.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "")
  const start = body.indexOf("{")
  const end = body.lastIndexOf("}")
  return JSON.parse(start >= 0 && end > start ? body.slice(start, end + 1) : body)
}

/** Reads the model's reply as a deck, or says what is wrong with it (the structure, then the brand and layout rules). */
function check(reply: string): { ok: true; deck: DeckSpec; summary: string } | { ok: false; problems: string[]; unreadable?: boolean } {
  let parsed: any
  try {
    parsed = parseReply(reply)
  } catch {
    return { ok: false, problems: ["The answer wasn't valid JSON"], unreadable: true }
  }
  const v = validateDeck(parsed?.deck)
  if (!v.ok) return { ok: false, problems: [v.error] }
  const problems = lintDeck(v.deck.slides)
  if (problems.length) return { ok: false, problems }
  const summary = typeof parsed.summary === "string" && parsed.summary.trim() ? parsed.summary.trim().replace(/\\n/g, " ").slice(0, 300) : "Updated the deck"
  return { ok: true, deck: v.deck, summary }
}

async function ask(model: string, text: string): Promise<string> {
  try {
    return await complete(model, text)
  } catch (e) {
    if (model === FALLBACK_MODEL) throw e
    console.warn(new Date().toISOString(), `[slides] ${model} failed, trying ${FALLBACK_MODEL}`, e instanceof Error ? e.message : e)
    return complete(FALLBACK_MODEL, text)
  }
}

/** One AI_COMPLETE call with the slides model and its fallback. For the other slide helpers, such as the team poster text. */
export async function askSlidesModel(text: string): Promise<string> {
  return ask(await slidesModel(), text)
}

export async function editDeck(instruction: string, deck: DeckSpec): Promise<{ deck: DeckSpec; summary: string } | { error: string }> {
  const model = await slidesModel()
  const text = prompt(instruction, deck)
  let result = check(await ask(model, text))
  if (!result.ok) {
    // one retry, telling the model exactly what broke the rules
    const again = `${text}\n\nYour previous answer broke these rules. Fix every one and reply with the whole JSON again:\n${result.problems.map((p) => `- ${p}`).join("\n")}`
    result = check(await ask(model, again))
  }
  if (!result.ok) {
    return { error: result.unreadable ? "The model's answer wasn't a deck I could read. Try rewording the instruction." : `The change was refused, so the deck is unchanged. ${result.problems.slice(0, 3).join(" ")}` }
  }
  return { deck: result.deck, summary: result.summary }
}
