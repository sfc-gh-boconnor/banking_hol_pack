// The Snowday: the facilitator's agenda for one or more lab days (setup/22_snowday.sql CONTENT.SNOWDAYS). No server
// imports: the builder, the API routes, the attendee home and the tests share it. Times are never stored: each
// block's start comes from the day's start and the lengths of the blocks before it, so moving one re-times the day.
import type { Slide, SlideItem } from "@/lib/slides"

export const BLOCK_KINDS = ["module", "break", "lunch", "quiz", "talk"] as const
export type BlockKind = (typeof BLOCK_KINDS)[number]
export type Block = {
  /** stable within a Snowday, so helpers' test notes stay attached when blocks move */
  key: string
  kind: BlockKind
  minutes: number
  /** module blocks */
  code?: string
  /** break and talk blocks (lunch and quiz have defaults) */
  title?: string
  note?: string
  /** quiz blocks: the quiz in CONTENT.QUIZZES and the modules it covers */
  quizId?: string
  covers?: string[]
}
export type SnowdayDay = { date: string; start: string; end: string; blocks: Block[] }
export type SnowdaySpec = { title: string; timezone: string; days: SnowdayDay[] }

/** What the builder knows about each module (from the lab content). */
export type ModuleInfo = { code: string; title: string; minutes: number | null; persona?: string; fastForward?: boolean }

export const MAX_DAYS = 8
export const MIN_BLOCK = 5
export const MAX_BLOCK = 240
export const DEFAULT_MODULE_MINUTES = 45
const DATE = /^\d{4}-\d{2}-\d{2}$/
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/
const KEY = /^[a-z0-9-]{1,40}$/

export const toMinutes = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5))
export const toHHMM = (m: number) => `${String(Math.floor(m / 60) % 24).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`
export const roundTo = (n: number, step = 15) => Math.max(step, Math.round(n / step) * step)

export function blockTitle(b: Block, modules: Map<string, ModuleInfo>): string {
  if (b.kind === "module") {
    const m = b.code ? modules.get(b.code) : undefined
    return m ? `${m.code}: ${m.title}` : b.code ?? "Lab"
  }
  if (b.kind === "lunch") return b.title || "Lunch"
  if (b.kind === "quiz") return b.title || "Quiz"
  return b.title || (b.kind === "break" ? "Break" : "Talk")
}

/** Checks a Snowday from the builder. Returns the cleaned spec, or why it was refused. */
export function validateSnowday(input: unknown, codes: Set<string>): { ok: true; spec: SnowdaySpec } | { ok: false; error: string } {
  const fail = (error: string) => ({ ok: false as const, error })
  const s = input as SnowdaySpec
  if (!s || typeof s !== "object" || !Array.isArray(s.days)) return fail("A Snowday needs a list of days")
  if (typeof s.title !== "string" || !s.title.trim() || s.title.length > 80) return fail("Give the Snowday a title of 80 characters or fewer")
  if (typeof s.timezone !== "string" || !validZone(s.timezone)) return fail("Choose the event's time zone")
  if (s.days.length < 1 || s.days.length > MAX_DAYS) return fail(`A Snowday has 1 to ${MAX_DAYS} days`)
  const seenDates = new Set<string>()
  const seenKeys = new Set<string>()
  const days: SnowdayDay[] = []
  for (const [i, d] of s.days.entries()) {
    const at = `Day ${i + 1}`
    if (!d || typeof d.date !== "string" || !DATE.test(d.date) || Number.isNaN(Date.parse(d.date))) return fail(`${at} needs a date`)
    if (seenDates.has(d.date)) return fail(`${at}: ${d.date} is used twice`)
    seenDates.add(d.date)
    if (!TIME.test(d.start ?? "") || !TIME.test(d.end ?? "")) return fail(`${at} needs a start and end time (HH:MM)`)
    if (toMinutes(d.end) <= toMinutes(d.start)) return fail(`${at} must end after it starts`)
    if (!Array.isArray(d.blocks) || d.blocks.length > 40) return fail(`${at} holds at most 40 blocks`)
    let lunches = 0
    const blocks: Block[] = []
    for (const [j, b] of d.blocks.entries()) {
      const bat = `${at}, block ${j + 1}`
      if (!b || !BLOCK_KINDS.includes(b.kind)) return fail(`${bat} isn't a lab, break, lunch, quiz or talk`)
      if (typeof b.key !== "string" || !KEY.test(b.key) || seenKeys.has(b.key)) return fail(`${bat} needs a unique key`)
      seenKeys.add(b.key)
      const minutes = Math.round(Number(b.minutes))
      if (!(minutes >= MIN_BLOCK && minutes <= MAX_BLOCK)) return fail(`${bat}: ${MIN_BLOCK} to ${MAX_BLOCK} minutes`)
      if (b.kind === "module" && (!b.code || !codes.has(b.code))) return fail(`${bat}: ${b.code ?? "no lab"} isn't a lab in this pack`)
      if (b.kind === "lunch" && ++lunches > 1) return fail(`${at} has more than one lunch`)
      if (b.kind === "quiz" && b.quizId !== undefined && !/^[0-9a-f-]{36}$/i.test(b.quizId)) return fail(`${bat}: the quiz id isn't valid`)
      const text = (v: unknown, n: number) => (typeof v === "string" && v.trim() ? v.trim().slice(0, n) : undefined)
      blocks.push({
        key: b.key, kind: b.kind, minutes,
        ...(b.kind === "module" ? { code: b.code } : {}),
        ...(text(b.title, 60) ? { title: text(b.title, 60) } : {}),
        ...(text(b.note, 300) ? { note: text(b.note, 300) } : {}),
        ...(b.kind === "quiz" && b.quizId ? { quizId: b.quizId } : {}),
        ...(b.kind === "quiz" && Array.isArray(b.covers) ? { covers: b.covers.filter((c) => codes.has(c)).slice(0, 10) } : {}),
      })
    }
    days.push({ date: d.date, start: d.start, end: d.end, blocks })
  }
  days.sort((a, b) => a.date.localeCompare(b.date))
  return { ok: true, spec: { title: s.title.trim(), timezone: s.timezone, days } }
}

function validZone(tz: string): boolean {
  try {
    new Intl.DateTimeFormat("en-GB", { timeZone: tz })
    return true
  } catch {
    return false
  }
}

export type TimedBlock = Block & { start: string; end: string; startMin: number; endMin: number }

/** Each block's start and end on its day, as HH:MM in the event's time zone. */
export function timeline(day: SnowdayDay): TimedBlock[] {
  let t = toMinutes(day.start)
  return day.blocks.map((b) => {
    const startMin = t
    t += b.minutes
    return { ...b, startMin, endMin: t, start: toHHMM(startMin), end: toHHMM(t) }
  })
}

/** A wall-clock time on a date in a time zone, as a UTC instant. */
export function zonedInstant(date: string, hhmm: string, timezone: string): Date {
  const [y, mo, d] = date.split("-").map(Number)
  const guess = Date.UTC(y, mo - 1, d, Number(hhmm.slice(0, 2)), Number(hhmm.slice(3, 5)))
  // the zone's offset at that moment, found by formatting the guess in the zone (twice, for DST edges)
  let ts = guess
  for (let i = 0; i < 2; i++) ts = guess - offsetMs(ts, timezone)
  return new Date(ts)
}

function offsetMs(ts: number, timezone: string): number {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-GB", { timeZone: timezone, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" })
      .formatToParts(new Date(ts)).map((p) => [p.type, p.value]),
  )
  const asUtc = Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day), Number(parts.hour), Number(parts.minute), Number(parts.second))
  return asUtc - Math.floor(ts / 1000) * 1000
}

let seq = 0
export const newKey = (prefix: string) => `${prefix}-${Date.now().toString(36)}-${(seq++).toString(36)}`.slice(0, 40)

export type GenerateOptions = {
  modules: ModuleInfo[]
  /** the days to fill, with their start, end and lunch time */
  days: { date: string; start: string; end: string; lunchAt?: string | null }[]
  breakEvery?: number
  breakMinutes?: number
  lunchMinutes?: number
  /** a quiz after this many labs (0 for none) */
  quizEvery?: number
  quizMinutes?: number
  welcomeMinutes?: number
}

/**
 * Lays the chosen labs out across the days, in the order given (pathway order), with a welcome talk, a break
 * roughly every `breakEvery` minutes of work, lunch nearest `lunchAt` and a quiz after every `quizEvery` labs.
 * A lab that doesn't fit before a day's end moves to the next day; what doesn't fit anywhere is returned.
 */
export function generateDays(o: GenerateOptions): { days: SnowdayDay[]; leftOver: string[] } {
  const breakEvery = o.breakEvery ?? 90, breakMinutes = o.breakMinutes ?? 15, lunchMinutes = o.lunchMinutes ?? 45
  const quizEvery = o.quizEvery ?? 2, quizMinutes = o.quizMinutes ?? 10, welcomeMinutes = o.welcomeMinutes ?? 15
  const queue = [...o.modules]
  const days: SnowdayDay[] = []
  for (const [i, d] of o.days.entries()) {
    const blocks: Block[] = []
    const end = toMinutes(d.end)
    let t = toMinutes(d.start)
    const push = (b: Omit<Block, "key">) => { blocks.push({ ...b, key: newKey(b.kind) }); t += b.minutes }
    push({ kind: "talk", minutes: welcomeMinutes, title: i === 0 ? "Welcome and sign in" : "Welcome back" })
    const lunchAt = d.lunchAt ? toMinutes(d.lunchAt) : null
    let lunched = lunchAt === null
    let sinceBreak = 0
    let labsSinceQuiz: string[] = []
    while (queue.length) {
      const m = queue[0]
      const minutes = roundTo(m.minutes ?? DEFAULT_MODULE_MINUTES)
      // lunch once the next lab would finish nearer after lunch time than this point is before it
      if (!lunched && lunchAt !== null && (t >= lunchAt || t + minutes - lunchAt > lunchAt - t)) {
        if (labsSinceQuiz.length && quizEvery) { push({ kind: "quiz", minutes: quizMinutes, covers: labsSinceQuiz }); labsSinceQuiz = [] }
        push({ kind: "lunch", minutes: lunchMinutes })
        lunched = true
        sinceBreak = 0
        continue
      }
      if (sinceBreak >= breakEvery) {
        push({ kind: "break", minutes: breakMinutes, title: "Break" })
        sinceBreak = 0
        continue
      }
      if (t + minutes > end) break
      push({ kind: "module", code: m.code, minutes })
      queue.shift()
      sinceBreak += minutes
      labsSinceQuiz.push(m.code)
      if (quizEvery && labsSinceQuiz.length >= quizEvery && t + quizMinutes <= end) {
        push({ kind: "quiz", minutes: quizMinutes, covers: labsSinceQuiz })
        labsSinceQuiz = []
      }
    }
    if (labsSinceQuiz.length && quizEvery && t + quizMinutes <= end) push({ kind: "quiz", minutes: quizMinutes, covers: labsSinceQuiz })
    if (t + 15 <= end) push({ kind: "talk", minutes: 15, title: i === o.days.length - 1 ? "Wrap-up and next steps" : "End of day" })
    days.push({ date: d.date, start: d.start, end: d.end, blocks })
  }
  return { days, leftOver: queue.map((m) => m.code) }
}

/**
 * What each module builds on, read from its Prerequisites row: module codes it names (DA2, C1) and the modules the
 * Fast-forward scripts it names complete. `fastForward` marks a module whose Prerequisites offer a catch-up.
 */
export function dependencies(
  modules: { code: string; prerequisites?: string }[],
  catchups: { id: string; modules?: string[] }[],
): { needs: Map<string, string[]>; fastForward: Set<string> } {
  // the core setup modules (C0, C1) come first for everyone, so naming them is not a scheduling dependency
  const codes = modules.map((m) => m.code).filter((c) => !/^C\d+$/.test(c))
  const needs = new Map<string, string[]>()
  const fastForward = new Set<string>()
  for (const m of modules) {
    const text = m.prerequisites ?? ""
    const found = new Set<string>()
    for (const c of codes) if (c !== m.code && new RegExp(`(^|[^A-Z0-9])${c}([^A-Z0-9]|$)`).test(text)) found.add(c)
    for (const cu of catchups) {
      if (new RegExp(`\\b${cu.id}(\\.sql)?\\b`).test(text)) {
        fastForward.add(m.code)
        for (const c of cu.modules ?? []) if (c !== m.code) found.add(c)
      }
    }
    if (/fast-forward/i.test(text)) fastForward.add(m.code)
    if (found.size) needs.set(m.code, [...found])
  }
  return { needs, fastForward }
}

export type Warning = { day: number; key?: string; text: string }

/**
 * What the builder shows beside the blocks. Never blocking: the facilitator decides.
 * `needs` maps a module to modules it builds on (from the Fast-forward catch-ups); `fastForward` lists modules with one.
 */
export function warnings(spec: SnowdaySpec, modules: Map<string, ModuleInfo>, needs: Map<string, string[]> = new Map()): Warning[] {
  const out: Warning[] = []
  const seen = new Set<string>()
  spec.days.forEach((day, di) => {
    const timed = timeline(day)
    const last = timed[timed.length - 1]
    if (last && last.endMin > toMinutes(day.end)) out.push({ day: di, text: `Day ${di + 1} runs to ${last.end}, after its ${day.end} finish` })
    let work = 0
    for (const b of timed) {
      if (b.kind === "break" || b.kind === "lunch") { work = 0; continue }
      work += b.minutes
      if (work > 120) { out.push({ day: di, key: b.key, text: `More than two hours without a break by ${b.end}` }); work = 0 }
      if (b.kind !== "module" || !b.code) continue
      const m = modules.get(b.code)
      if (m && m.minutes == null) out.push({ day: di, key: b.key, text: `${b.code} has no time estimate: ${DEFAULT_MODULE_MINUTES} minutes assumed` })
      for (const before of needs.get(b.code) ?? []) {
        if (!seen.has(before)) {
          out.push({ day: di, key: b.key, text: m?.fastForward ? `${b.code} builds on ${before}, which comes later or not at all: Fast-forward covers it` : `${b.code} builds on ${before}, which comes later or not at all` })
        }
      }
      if (seen.has(b.code)) out.push({ day: di, key: b.key, text: `${b.code} is in the agenda twice` })
      seen.add(b.code)
    }
    if (day.blocks.length && !day.blocks.some((b) => b.kind === "lunch") && toMinutes(day.end) - toMinutes(day.start) > 300) out.push({ day: di, text: `Day ${di + 1} has no lunch` })
  })
  return out
}

const AGENDA_ROWS = 8
const clip = (s: string, n: number) => (s.length <= n ? s : `${s.slice(0, n - 1).trimEnd()}…`)

/** The agenda as opening slides: one per day (continued when a day has more than eight blocks). */
export function toAgendaSlides(spec: SnowdaySpec, modules: Map<string, ModuleInfo>): Slide[] {
  const slides: Slide[] = []
  spec.days.forEach((day, di) => {
    const rows: SlideItem[] = timeline(day).map((b) => ({ title: clip(blockTitle(b, modules), 40), body: b.start }))
    const pages = Math.max(1, Math.ceil(rows.length / AGENDA_ROWS))
    for (let p = 0; p < pages; p++) {
      const dayLabel = spec.days.length > 1 ? `Day ${di + 1}, ${shortDate(day.date)}` : shortDate(day.date)
      slides.push({
        id: `snowday-${di + 1}${pages > 1 ? `-${p + 1}` : ""}`,
        layout: "agenda",
        kicker: clip(pages > 1 ? `${dayLabel} (${p + 1} of ${pages})` : dayLabel, 40),
        title: clip(spec.title, 60),
        items: rows.slice(p * AGENDA_ROWS, (p + 1) * AGENDA_ROWS),
      })
    }
  })
  return slides
}

/** Replaces any earlier Snowday agenda slides and puts the new ones before the sign-in slide. */
export function mergeAgendaIntoDeck(deck: { slides: Slide[] }, agenda: Slide[]): { slides: Slide[] } {
  const kept = deck.slides.filter((s) => !s.id.startsWith("snowday-"))
  const signin = kept.findIndex((s) => s.layout === "signin")
  const at = signin < 0 ? kept.length : signin
  return { slides: [...kept.slice(0, at), ...agenda, ...kept.slice(at)] }
}

function shortDate(date: string): string {
  return new Date(`${date}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" })
}

/** One compute session per day: from its first block to its last (LAB.LAB_SESSIONS). */
export function toSessions(spec: SnowdaySpec): { start: string; end: string }[] {
  return spec.days.map((day) => {
    const timed = timeline(day)
    const start = timed[0]?.start ?? day.start
    const end = timed.length ? toHHMM(Math.max(timed[timed.length - 1].endMin, toMinutes(day.start) + 15)) : day.end
    return { start: zonedInstant(day.date, start, spec.timezone).toISOString(), end: zonedInstant(day.date, end, spec.timezone).toISOString() }
  })
}

/** The agenda as plain text, for the broadcast message. */
export function agendaText(spec: SnowdaySpec, modules: Map<string, ModuleInfo>, link?: string | null): string {
  const lines = [spec.title]
  spec.days.forEach((day, di) => {
    lines.push("", spec.days.length > 1 ? `Day ${di + 1}, ${shortDate(day.date)}` : shortDate(day.date))
    for (const b of timeline(day)) lines.push(`${b.start}  ${blockTitle(b, modules)}`)
  })
  if (link) lines.push("", `Your agenda is on the Lab Companion home page: ${link}`)
  return lines.join("\n").slice(0, 2000)
}

export type Today = { dayIndex: number; date: string; blocks: TimedBlock[]; nowKey: string | null; nextKey: string | null; nextBreakIn: number | null } | null

/** Which day of the Snowday it is in the event's time zone, the block running now and the next one. */
export function today(spec: SnowdaySpec, now = new Date()): Today {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-GB", { timeZone: spec.timezone, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" })
      .formatToParts(now).map((p) => [p.type, p.value]),
  )
  const date = `${parts.year}-${parts.month}-${parts.day}`
  const minute = Number(parts.hour) * 60 + Number(parts.minute)
  const dayIndex = spec.days.findIndex((d) => d.date === date)
  if (dayIndex < 0) return null
  const blocks = timeline(spec.days[dayIndex])
  const nowBlock = blocks.find((b) => minute >= b.startMin && minute < b.endMin) ?? null
  const next = blocks.find((b) => b.startMin > minute) ?? null
  const nextBreak = blocks.find((b) => (b.kind === "break" || b.kind === "lunch") && b.startMin > minute)
  return { dayIndex, date, blocks, nowKey: nowBlock?.key ?? null, nextKey: next?.key ?? null, nextBreakIn: nextBreak ? nextBreak.startMin - minute : null }
}

// ---------- quizzes ----------

export type QuizQuestion = { q: string; options: string[]; answer: number; explain: string; module?: string }
export type QuizSpec = { title: string; questions: QuizQuestion[] }
export const QUIZ_QUESTIONS = 5

/** Checks a quiz from the model or the facilitator: 1 to 10 questions, four options each, one right answer. */
export function validateQuiz(input: unknown, codes?: Set<string>): { ok: true; quiz: QuizSpec } | { ok: false; error: string } {
  const fail = (error: string) => ({ ok: false as const, error })
  const s = input as QuizSpec
  if (!s || typeof s !== "object" || !Array.isArray(s.questions)) return fail("A quiz needs a list of questions")
  if (s.questions.length < 1 || s.questions.length > 10) return fail("A quiz has 1 to 10 questions")
  const questions: QuizQuestion[] = []
  for (const [i, q] of s.questions.entries()) {
    const at = `Question ${i + 1}`
    if (!q || typeof q.q !== "string" || !q.q.trim() || q.q.length > 200) return fail(`${at} needs question text of 200 characters or fewer`)
    if (!Array.isArray(q.options) || q.options.length !== 4 || q.options.some((o) => typeof o !== "string" || !o.trim() || o.length > 100)) return fail(`${at} needs exactly four answers of 100 characters or fewer`)
    if (new Set(q.options.map((o) => o.trim().toLowerCase())).size !== 4) return fail(`${at} has two answers the same`)
    if (!Number.isInteger(q.answer) || q.answer < 0 || q.answer > 3) return fail(`${at} needs the right answer marked`)
    questions.push({
      q: q.q.trim(), options: q.options.map((o) => o.trim()), answer: q.answer,
      explain: typeof q.explain === "string" ? q.explain.trim().slice(0, 300) : "",
      ...(typeof q.module === "string" && (!codes || codes.has(q.module)) ? { module: q.module } : {}),
    })
  }
  const title = typeof s.title === "string" && s.title.trim() ? s.title.trim().slice(0, 60) : "Quiz"
  return { ok: true, quiz: { title, questions } }
}

export type Score = { user: string; name: string; correct: number; ms: number }

/** Leaderboard order: most correct first, then fastest total time. */
export function rankScores(scores: Score[]): Score[] {
  return [...scores].sort((a, b) => b.correct - a.correct || a.ms - b.ms || a.name.localeCompare(b.name))
}
