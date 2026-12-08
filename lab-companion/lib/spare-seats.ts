/** Spare seats: the names, the batches they're created in and the list the facilitator downloads. */

export const SEAT_PREFIX = "ATTENDEE_"
/**
 * ADD_ATTENDEES sets up one seat after another (each about 40 small statements). Batches of 5 keep every request
 * to a couple of minutes, well inside the app's request limit, and the progress bar moving.
 */
export const SEAT_BATCH = 5
/** batches in flight at once: each is its own procedure call. Four together ran about twice as fast as one
 * at a time on ylflhs (8 Dec); more mostly slow each other down. */
export const SEAT_PARALLEL = 4
export const MAX_SEATS = 500

const SEAT_RE = /^ATTENDEE_(\d+)$/

/**
 * The next `count` seat names, ATTENDEE_001 onwards, carrying on after the highest seat already in the
 * lab (so a facilitator who runs out on the day just adds more).
 */
export function nextSeatNames(existing: string[], count: number): string[] {
  const taken = new Set(existing.map((u) => u.toUpperCase()))
  let n = 0
  for (const u of taken) {
    const m = SEAT_RE.exec(u)
    if (m) n = Math.max(n, Number(m[1]))
  }
  const out: string[] = []
  while (out.length < Math.max(0, count)) {
    n++
    const name = `${SEAT_PREFIX}${String(n).padStart(3, "0")}`
    if (!taken.has(name)) out.push(name)
  }
  return out
}

export function batches<T>(rows: T[], size = SEAT_BATCH): T[][] {
  const out: T[][] = []
  for (let i = 0; i < rows.length; i += size) out.push(rows.slice(i, i + size))
  return out
}

/** Runs fn on every batch, `parallel` at a time; onDone after each one (for a progress bar). Results keep batch order. */
export async function runBatches<T, R>(groups: T[][], fn: (g: T[]) => Promise<R>, onDone?: (g: T[], r: R) => void, parallel = SEAT_PARALLEL): Promise<R[]> {
  const out: R[] = new Array(groups.length)
  let next = 0
  async function worker() {
    while (next < groups.length) {
      const i = next++
      out[i] = await fn(groups[i])
      onDone?.(groups[i], out[i])
    }
  }
  await Promise.all(Array.from({ length: Math.min(parallel, groups.length) }, worker))
  return out
}

export type Seat = { username: string; password?: string | null }

/** user name, one-time password and the two links, for a mail merge or a card print elsewhere */
export function seatsCsv(seats: Seat[], signIn: string, app: string): string {
  const esc = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`
  const head = ["username", "one_time_password", "sign_in", "lab_companion"]
  return [head.join(","), ...seats.map((s) => [s.username, s.password ?? "", signIn, app].map(esc).join(","))].join("\n")
}

export function downloadFile(name: string, body: BlobPart, type: string) {
  const a = document.createElement("a")
  a.href = URL.createObjectURL(new Blob([body], { type }))
  a.download = name
  a.click()
  URL.revokeObjectURL(a.href)
}
