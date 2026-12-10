// One-off for a new recorder user: dismiss Snowsight's first-run tours and banners once, so
// they are remembered for the user and never cover a recording.
//   node dismiss_tours.mjs
import { openBrowser, config } from "./lib.mjs"

const context = await openBrowser({ headless: true })
const page = context.pages()[0] ?? (await context.newPage())
const base = config.snowsightUrl.replace(/\/$/, "")
const closeAll = async () => {
  for (let i = 0; i < 6; i++) {
    const btn = page.locator(
      '[role="dialog"] button[aria-label="Close"], [role="dialog"] button:has-text("Ok"), button:has-text("Got it"), button:has-text("Skip"), button:has-text("Dismiss")'
    ).first()
    if (!(await btn.isVisible().catch(() => false))) break
    await btn.click().catch(() => {})
    await page.waitForTimeout(600)
  }
  // popovers without a dialog role: the tour card's X and the "CoCo is here" Ok
  for (const sel of ['button:has-text("Ok")', 'div:has-text("Workspaces basics") >> button[aria-label="Close"]']) {
    const b = page.locator(sel).first()
    if (await b.isVisible().catch(() => false)) await b.click().catch(() => {})
  }
}
for (const p of ["/#/workspaces", "/#/homepage", "/#/ai-ml/agents", "/#/data/databases"]) {
  await page.goto(base + p)
  await page.waitForTimeout(5000)
  await closeAll()
  await page.waitForTimeout(1000)
  await closeAll()
}
await page.screenshot({ path: "out/dismiss_tours.png" })
console.log("Tours dismissed (see media/out/dismiss_tours.png).")
await context.close()
