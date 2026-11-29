// Probe the deployed attendee build: open a case, then ask a suggested question.
// Usage: node probe_app1_ws_live.mjs <url> [--restricted-only]
import { openBrowser } from "./lib.mjs"
const url = process.argv[2]
const ctx = await openBrowser({ headless: true })
const page = ctx.pages()[0] ?? (await ctx.newPage())
await page.setViewportSize({ width: 1440, height: 1000 })
await page.goto(url + "/?tab=review&mention=NM100144", { waitUntil: "domcontentloaded" })
await page.waitForTimeout(15000)
const body = async () => (await page.locator("body").innerText()).replace(/\s+/g, " ")
const t = await body()
console.log("case:", t.slice(t.indexOf("WILLIAMS") - 20, t.indexOf("WILLIAMS") + 300))
const ev = t.indexOf("vidence")
console.log("evidence:", t.slice(ev - 10, ev + 400))
await page.screenshot({ path: "/tmp/app1_ws_live_case.png", fullPage: true })
if (!process.argv.includes("--restricted-only")) {
  const q = page.getByRole("button", { name: /total fraud loss by fraud type/i }).first()
  if (await q.isVisible().catch(() => false)) {
    await q.click()
    await page.waitForTimeout(60000)
    const a = await body()
    const i = a.indexOf("ASK ABOUT") >= 0 ? a.indexOf("ASK ABOUT") : a.search(/Ask about/i)
    console.log("ask:", a.slice(i, i + 600))
    await page.screenshot({ path: "/tmp/app1_ws_live_ask.png", fullPage: true })
  } else console.log("no suggested question button")
}
await ctx.close()
