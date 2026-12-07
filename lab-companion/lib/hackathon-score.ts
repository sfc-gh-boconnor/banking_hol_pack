// Pure scoring helpers for hackathon mode, shared by the server and the judges' page.

export type Criterion = { CRITERION: string; LABEL: string; DESCRIPTION: string; MAX_SCORE: number; WEIGHT: number }
export type Score = { CRITERION: string; SCORE: number }

/** The weighted score out of 100, as LAB.HACK_LEADERBOARD works it out: an unscored criterion counts as zero. */
export function weightedScore(criteria: Pick<Criterion, "CRITERION" | "MAX_SCORE" | "WEIGHT">[], scores: Score[]): number {
  const totalWeight = criteria.reduce((a, c) => a + c.WEIGHT, 0)
  if (!totalWeight) return 0
  const byCriterion = new Map<string, number[]>()
  for (const s of scores) byCriterion.set(s.CRITERION, [...(byCriterion.get(s.CRITERION) ?? []), s.SCORE])
  let sum = 0
  for (const c of criteria) {
    const given = byCriterion.get(c.CRITERION)
    if (!given?.length || !c.MAX_SCORE) continue
    sum += (c.WEIGHT * (given.reduce((a, b) => a + b, 0) / given.length)) / c.MAX_SCORE
  }
  return Math.round((1000 * sum) / totalWeight) / 10
}

/** True once an ISO deadline (as typed by the facilitator, UTC) has passed. An empty deadline never passes. */
export function deadlinePassed(deadline: string | null | undefined, now: Date = new Date()): boolean {
  if (!deadline) return false
  const t = Date.parse(/[zZ]|[+-]\d{2}:?\d{2}$/.test(deadline) ? deadline : deadline.replace(" ", "T") + "Z")
  return Number.isFinite(t) && now.getTime() > t
}
