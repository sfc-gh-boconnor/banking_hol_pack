// Server-only: quiz questions written by the slides model from the lab content of the modules a quiz covers.
// Only module text goes to the model (titles, what each builds, step titles): never attendee or account data.
// The reply is validated (four options, one answer), retried once with the problems, and saved unapproved.
import { askSlidesModel } from "@/lib/slides-edit"
import { QUIZ_QUESTIONS, validateQuiz, type QuizSpec } from "@/lib/snowday"
import type { Module } from "@/lib/content"

function moduleText(m: Module): string {
  const steps = m.steps.map((s) => `- ${s.title}`).slice(0, 15).join("\n")
  return [`## ${m.code}: ${m.title}`, m.question && `Business question: ${m.question}`, m.build.length ? `It builds: ${m.build.join("; ")}` : "", `Steps:\n${steps}`]
    .filter(Boolean).join("\n").slice(0, 2500)
}

function prompt(mods: Module[], count: number): string {
  return `You write a short, friendly quiz for attendees of a hands-on Snowflake lab, to play between sessions.
Write ${count} multiple-choice questions about what these lab modules just covered. Each question tests one idea an
attendee met in the steps: the business outcome, what was built, or which Snowflake feature did it.

Rules:
- Exactly four answer options per question, all plausible, only one right. No "all of the above".
- Questions 200 characters or fewer, options 100 or fewer, a one-sentence explanation of the right answer.
- UK spelling, plain English, no emoji, no trick questions, nothing about people or customers' personal data.
- "module" is the code of the module the question is about.

Reply with JSON only, no commentary:
{"title": "<short quiz title>", "questions": [{"q": "...", "options": ["...", "...", "...", "..."], "answer": <0-3>, "explain": "...", "module": "<code>"}]}

${mods.map(moduleText).join("\n\n")}`
}

function parse(text: string, codes: Set<string>): { ok: true; quiz: QuizSpec } | { ok: false; error: string } {
  const json = text.replace(/^[\s\S]*?```(?:json)?\s*/i, "").replace(/```[\s\S]*$/, "").trim()
  const start = json.indexOf("{")
  try {
    return validateQuiz(JSON.parse(json.slice(start >= 0 ? start : 0)), codes)
  } catch {
    return { ok: false, error: "The answer wasn't JSON" }
  }
}

export async function generateQuiz(mods: Module[], count = QUIZ_QUESTIONS): Promise<{ quiz: QuizSpec } | { error: string }> {
  if (!mods.length) return { error: "Choose the labs the quiz covers" }
  const codes = new Set(mods.map((m) => m.code))
  const text = prompt(mods, count)
  let r = parse(await askSlidesModel(text), codes)
  if (!r.ok) r = parse(await askSlidesModel(`${text}\n\nYour previous answer was refused: ${r.error}. Reply with the whole JSON again, following every rule.`), codes)
  return r.ok ? { quiz: r.quiz } : { error: `The questions couldn't be used (${r.error}). Try again.` }
}
