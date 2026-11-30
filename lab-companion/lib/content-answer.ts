// Server-only: answer a question about the lab in plain English ("how many modules are there?", "which
// modules use dynamic tables?", "how long is the Data Scientist pathway?"). Retrieval, then one AI_COMPLETE:
//   1. the catalogue: every module (code, title, persona, minutes, kind, optional, business question), the
//      pathways and use cases, and counts of steps and clips, so counting and listing questions are exact;
//   2. the lab search's best matches for the question (same filters and audience rules as the search box),
//      so "how do I..." questions are answered from the steps themselves.
// The model may only use those two sources and cites the matches as [1], [2], ... Answer keys and catch-up
// scripts reach the prompt only for facilitators, exactly as in search.
import { querySnowflake } from "@/lib/snowflake"
import { searchContent, type SearchHit, type SearchOptions } from "@/lib/content-search"

const DEFAULT_MODEL = "claude-sonnet-4-6"
const FALLBACK_MODEL = "llama3.3-70b"
const MODEL_NAME = /^[a-z0-9][a-z0-9.\-]{1,60}$/

export type Answer = { answer: string; sources: SearchHit[]; model: string; mode: "cortex" | "keyword" }

async function answerModel(): Promise<string> {
  try {
    const [row] = await querySnowflake("SELECT MAX(VALUE) AS V FROM BANKING_HOL.LAB.SETUP_CONFIG WHERE KEY = 'CONTENT_ANSWER_MODEL'")
    const v = String(row?.V ?? "").trim().toLowerCase()
    return MODEL_NAME.test(v) ? v : DEFAULT_MODEL
  } catch {
    return DEFAULT_MODEL
  }
}

/** The whole lab in a few lines per module: enough to count, list and compare. */
async function catalogue(): Promise<string> {
  const [modules, docs, counts] = await Promise.all([
    querySnowflake(
      `SELECT CODE, TITLE, PERSONA, MINUTES, KIND, OPTIONAL, LEFT(QUESTION, 220) AS QUESTION,
              (SELECT COUNT(*) FROM BANKING_HOL.CONTENT.STEPS s WHERE s.MODULE_CODE = m.CODE) AS STEPS
         FROM BANKING_HOL.CONTENT.MODULES m ORDER BY SORT_ORDER, CODE`,
    ),
    querySnowflake(
      `SELECT 'pathway' AS K, p.key AS ID, ARRAY_TO_STRING(p.value:modules, ', ') AS DETAIL, NULL AS TITLE
         FROM BANKING_HOL.CONTENT.DOCUMENTS d, LATERAL FLATTEN(d.DOC) p WHERE d.DOC_KEY = 'pathways'
       UNION ALL
       SELECT 'useCase', u.value:id::VARCHAR, ARRAY_TO_STRING(TRANSFORM(u.value:steps, s -> s:code), ', '), u.value:title::VARCHAR
         FROM BANKING_HOL.CONTENT.DOCUMENTS d, LATERAL FLATTEN(d.DOC) u WHERE d.DOC_KEY = 'useCases'`,
    ).catch(() => []),
    querySnowflake(
      `SELECT (SELECT COUNT(*) FROM BANKING_HOL.CONTENT.STEPS) AS STEPS,
              (SELECT COUNT(*) FROM BANKING_HOL.CONTENT.MEDIA WHERE KIND = 'clip') AS CLIPS`,
    ).catch(() => []),
  ])
  const lines = modules.map((m) =>
    `- ${m.CODE} | ${m.TITLE} | persona: ${m.PERSONA ?? "-"} | ${m.MINUTES ?? "?"} min | ${m.STEPS} steps | ${m.KIND ?? ""}${m.OPTIONAL ? " | optional" : ""} | ${m.QUESTION ?? ""}`,
  )
  const pathways = docs.filter((d) => d.K === "pathway").map((d) => `- ${d.ID}: ${d.DETAIL}`)
  const useCases = docs.filter((d) => d.K === "useCase").map((d) => `- ${d.TITLE} (${d.ID}): ${d.DETAIL}`)
  const c = counts[0] ?? {}
  return [
    `The lab has ${modules.length} modules, ${c.STEPS ?? "?"} steps and ${c.CLIPS ?? "?"} clips.`,
    "Modules (code | title | persona | time | steps | kind | business question):",
    ...lines,
    pathways.length ? "Pathways (persona: modules in order):" : "",
    ...pathways,
    useCases.length ? "Use cases (title (id): modules in order):" : "",
    ...useCases,
  ].filter(Boolean).join("\n")
}

function prompt(question: string, cat: string, hits: SearchHit[]): string {
  const excerpts = hits
    .map((h, i) => `[${i + 1}] ${h.module ? `${h.module}${h.step ? ` step ${h.step}` : ""}: ` : ""}${h.title}\n${(h.text ?? h.snippet).replace(/\s+\n/g, "\n")}`)
    .join("\n\n")
  return `You answer questions about a Snowflake hands-on lab for banks, for the people taking or running it.
Use ONLY the lab catalogue and the numbered excerpts below. Count and list from the catalogue exactly.
When you use an excerpt, cite it like [2]. If the sources don't answer the question, say so in one sentence and suggest a module or a search term.
Be brief: a direct answer first, then at most a few bullets. Plain English, UK spelling, no preamble, no headings.
Name modules by code and title (for example "DA3: Branch network"). Don't invent modules, steps, objects or numbers.

LAB CATALOGUE
${cat}

EXCERPTS
${excerpts || "(none matched)"}

QUESTION
${question}`
}

async function complete(model: string, text: string): Promise<string> {
  // the model name can't be a bind variable; it's checked against MODEL_NAME, the prompt is bound
  const [row] = await querySnowflake(`SELECT AI_COMPLETE('${model}', ?) AS A`, { binds: [text] })
  const raw = String(row?.A ?? "").trim()
  // AI_COMPLETE's text comes back as a JSON string ("..." with escapes)
  if (raw.startsWith('"') && raw.endsWith('"')) {
    try {
      return String(JSON.parse(raw)).trim()
    } catch {
      /* not JSON after all */
    }
  }
  return raw
}

export async function answerQuestion(opts: Omit<SearchOptions, "limit">): Promise<Answer> {
  const [cat, found, model] = await Promise.all([catalogue(), searchContent({ ...opts, limit: 8 }), answerModel()])
  const text = prompt(opts.query, cat, found.hits)
  let used = model
  let answer: string
  try {
    answer = await complete(model, text)
  } catch (e) {
    if (model === FALLBACK_MODEL) throw e
    console.warn(new Date().toISOString(), `[answer] ${model} failed, trying ${FALLBACK_MODEL}`, e instanceof Error ? e.message : e)
    used = FALLBACK_MODEL
    answer = await complete(FALLBACK_MODEL, text)
  }
  return { answer, sources: found.hits.map(({ text: _t, ...h }) => h), model: used, mode: found.mode }
}
