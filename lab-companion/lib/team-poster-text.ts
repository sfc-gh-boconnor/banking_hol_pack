// The Team poster (Facilitator > Admin > Team): themes, the joke-writing prompt and the checks on what comes back.
// No server imports, so the browser, the route and the tests share it. Photos are never sent to a model: only names,
// job titles and roles go to the prompt.

export const POSTER_THEMES = ["heist", "movie", "quiz"] as const
export type PosterTheme = (typeof POSTER_THEMES)[number]

export type PosterPerson = { userName: string; name: string; jobTitle: string | null; role: "FACILITATOR" | "HELPER" | string | null }
export type PosterLine = { role: string; quip: string }
export type PosterText = { overline: string; titleTop: string; titleMain: string; subtitle: string; footer: string; footerSmall: string; lines: PosterLine[] }

export const MAX_POSTER_PEOPLE = 6
export const POSTER_LIMITS = { role: 22, quip: 70, title: 28, subtitle: 110, footer: 60, overline: 40 } as const

const EMOJI = /\p{Extended_Pictographic}/u

export const THEME_LABELS: Record<PosterTheme, string> = { heist: "The data vault heist", movie: "Now showing: the lab", quiz: "Quiz show: who wants to be a data hero" }

const BASE: Record<PosterTheme, Omit<PosterText, "lines">> = {
  heist: {
    overline: "A HANDS-ON LAB FOR BANKING", titleTop: "THE GREAT", titleMain: "DATA VAULT HEIST",
    subtitle: "Raw payments data. Trusted data products. One very organised crew.",
    footer: "No vaults were harmed. Several dashboards were.", footerSmall: "Bring a laptop. Snacks provided.",
  },
  movie: {
    overline: "THIS WINTER, ON ONE PLATFORM", titleTop: "BANKING", titleMain: "DATA PRODUCTS: THE MOVIE",
    subtitle: "From raw payments to trusted reports. Based on a true data model.",
    footer: "Rated U for Useful. Contains SQL.", footerSmall: "Hands-on lab for banking. Laptops required.",
  },
  quiz: {
    overline: "A HANDS-ON LAB FOR BANKING", titleTop: "WHO WANTS TO BE A", titleMain: "DATA HERO?",
    subtitle: "Your lifelines are standing right here. Please use them.",
    footer: "Ask the audience. Ask a helper. Ask Cortex Code.", footerSmall: "Bring a laptop. Snacks are not a lifeline.",
  },
}

const ROLE_SETS: Record<PosterTheme, string[]> = {
  heist: ["THE MASTERMIND", "THE FIXER", "THE SAFECRACKER", "THE AUDITOR", "THE DRIVER", "THE LOOKOUT"],
  movie: ["THE LEAD", "THE SIDEKICK", "THE EXPERT", "THE MENTOR", "THE WILD CARD", "THE NARRATOR"],
  quiz: ["THE HOST", "PHONE A FRIEND", "ASK THE EXPERT", "50:50", "THE FINAL ANSWER", "THE AUDIENCE"],
}

const QUIPS: string[] = [
  "Has a plan. Has a plan B.", "Fixes pipelines before the coffee cools.", "Opens SQL padlocks. Politely.",
  "Reads every query twice.", "Always knows the way back.", "Spots trouble before it spots you.",
]

/** The poster text with no AI: fixed lines, so the generator works before (or without) a model. */
export function defaultPosterText(theme: PosterTheme, people: PosterPerson[]): PosterText {
  const roles = ROLE_SETS[theme]
  return { ...BASE[theme], lines: people.slice(0, MAX_POSTER_PEOPLE).map((_, i) => ({ role: roles[i % roles.length], quip: QUIPS[i % QUIPS.length] })) }
}

/** The prompt for the model. Only names, titles and roles: never photos. */
export function posterPrompt(theme: PosterTheme, people: PosterPerson[]): string {
  const who = people.slice(0, MAX_POSTER_PEOPLE).map((p, i) => `${i + 1}. ${p.name} (${p.role === "FACILITATOR" ? "facilitator" : "helper"}${p.jobTitle ? `, ${p.jobTitle}` : ""})`).join("\n")
  return `You write the funny captions for a team poster for a Snowflake hands-on lab for banks. Theme: "${THEME_LABELS[theme]}".
The crew, in order:
${who}

For each person write a "role" (a theme-style title in capitals, at most ${POSTER_LIMITS.role} characters) and a "quip" (one short, warm joke about the lab, data or their role, at most ${POSTER_LIMITS.quip} characters).
Rules: UK spelling, no emoji, no exclamation marks. Be kind: never joke about anyone's appearance, age, family, health, or anything personal. Jokes are about SQL, data, pipelines, dashboards, coffee and the lab only. Keep it gentle and professional enough for a bank's training room.
Also write "titleTop" (at most ${POSTER_LIMITS.title} characters), "titleMain" (at most ${POSTER_LIMITS.title} characters) and "subtitle" (at most ${POSTER_LIMITS.subtitle} characters) and "footer" (at most ${POSTER_LIMITS.footer} characters), all in the theme. Titles are shown in capitals.
Reply with ONLY JSON: { "titleTop": "", "titleMain": "", "subtitle": "", "footer": "", "lines": [ { "role": "", "quip": "" } ] } with exactly ${Math.min(people.length, MAX_POSTER_PEOPLE)} lines, in the same order as the crew. No markdown.`
}

const clean = (v: unknown, max: number, fallback: string): string => {
  if (typeof v !== "string") return fallback
  const t = v.replace(/\s+/g, " ").replace(/!/g, "").trim()
  if (!t || EMOJI.test(t)) return fallback
  return t.length > max ? `${t.slice(0, max - 3).trimEnd()}...` : t
}

/** Reads the model's reply as poster text, keeping the theme's fixed text wherever the reply is missing, unsafe or too long. */
export function parsePosterReply(reply: string, theme: PosterTheme, people: PosterPerson[]): PosterText {
  const base = defaultPosterText(theme, people)
  let j: any
  try {
    const body = reply.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "")
    const a = body.indexOf("{"), b = body.lastIndexOf("}")
    j = JSON.parse(a >= 0 && b > a ? body.slice(a, b + 1) : body)
  } catch {
    return base
  }
  const lines = base.lines.map((fb, i) => ({
    role: clean(j?.lines?.[i]?.role, POSTER_LIMITS.role, fb.role).toUpperCase(),
    quip: clean(j?.lines?.[i]?.quip, POSTER_LIMITS.quip, fb.quip),
  }))
  return {
    ...base,
    titleTop: clean(j?.titleTop, POSTER_LIMITS.title, base.titleTop).toUpperCase(),
    titleMain: clean(j?.titleMain, POSTER_LIMITS.title, base.titleMain).toUpperCase(),
    subtitle: clean(j?.subtitle, POSTER_LIMITS.subtitle, base.subtitle),
    footer: clean(j?.footer, POSTER_LIMITS.footer, base.footer),
    lines,
  }
}
