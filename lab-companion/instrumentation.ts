// Runs once when an app instance starts (Next.js instrumentation). Warms the executive demo's shared
// stop data so a room that opens the demo together doesn't all wait on the same cold queries.
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs" || process.env.NODE_ENV !== "production") return
  const { warmDemo } = await import("./lib/demo")
  // after the server is listening; failures are logged and never cached (a stop then loads on first visit)
  setTimeout(() => { warmDemo().catch(() => {}) }, 10_000)
}
