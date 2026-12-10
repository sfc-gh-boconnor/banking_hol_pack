// Server-only: at most N agent calls at once per app instance. A caller waits for a free place
// up to a time limit, then gets BusyError, which the route turns into a polite 429.
export class BusyError extends Error {
  constructor() {
    super("The assistant is answering a lot of questions right now. Please try again in a minute, or pick one of the suggested questions.")
  }
}

export function createGate(limit: number, waitMs: number) {
  let active = 0
  const waiting: (() => void)[] = []
  const release = () => {
    const next = waiting.shift()
    if (next) next()  // hand the place straight to the next caller
    else active--
  }
  async function run<T>(work: () => Promise<T>): Promise<T> {
    if (active < limit) active++
    else {
      await new Promise<void>((resolve, reject) => {
        const go = () => { clearTimeout(timer); resolve() }
        const timer = setTimeout(() => {
          const i = waiting.indexOf(go)
          if (i >= 0) waiting.splice(i, 1)
          reject(new BusyError())
        }, waitMs)
        waiting.push(go)
      })
    }
    try {
      return await work()
    } finally {
      release()
    }
  }
  return { run, stats: () => ({ active, waiting: waiting.length }) }
}

/** The executive demo assistant: 6 at once per instance, a 20 s wait. */
export const askGate = createGate(6, 20_000)
