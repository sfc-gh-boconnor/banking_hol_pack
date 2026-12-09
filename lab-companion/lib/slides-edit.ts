// Server-only: one plain-English instruction in, a validated deck out. One AI_COMPLETE call, like lib/content-answer.ts.
import { querySnowflake } from "@/lib/snowflake"
import { ITEM_LAYOUTS, LAYOUTS, MAX_SLIDES, validateDeck, type DeckSpec } from "@/lib/slides"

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
Rules: at most ${MAX_SLIDES} slides. Each id is unique, lower-case letters, numbers and hyphens. UK spelling, no emoji, short headlines (under 8 words), plain English, no jargon. Keep slides the user didn't mention exactly as they are. To remove a slide set "hidden": true rather than deleting it, unless the user says delete.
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

export async function editDeck(instruction: string, deck: DeckSpec): Promise<{ deck: DeckSpec; summary: string } | { error: string }> {
  const model = await slidesModel()
  const text = prompt(instruction, deck)
  let reply: string
  try {
    reply = await complete(model, text)
  } catch (e) {
    if (model === FALLBACK_MODEL) throw e
    console.warn(new Date().toISOString(), `[slides] ${model} failed, trying ${FALLBACK_MODEL}`, e instanceof Error ? e.message : e)
    reply = await complete(FALLBACK_MODEL, text)
  }
  let parsed: any
  try {
    parsed = parseReply(reply)
  } catch {
    return { error: "The model's answer wasn't a deck I could read. Try rewording the instruction." }
  }
  const v = validateDeck(parsed?.deck)
  if (!v.ok) return { error: `The change was refused, so the deck is unchanged: ${v.error}` }
  const summary = typeof parsed.summary === "string" && parsed.summary.trim() ? parsed.summary.trim().slice(0, 300) : "Updated the deck"
  return { deck: v.deck, summary }
}
