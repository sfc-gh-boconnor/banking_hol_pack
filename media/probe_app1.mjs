// Probe the deployed APP1 reference app in the recorder's signed-in session (read-only apart
// from asking a question and summarising evidence). Usage: node probe_app1.mjs <app url>
import { openBrowser } from "./lib.mjs"

const url = process.argv[2]
const ctx = await openBrowser({ headless: true })
const page = ctx.pages()[0] ?? (await ctx.newPage())
await page.setViewportSize({ width: 1280, height: 900 })
const t0 = Date.now()
await page.goto(url, { waitUntil: "domcontentloaded" })
try {
  await page.getByText("Signed in as").waitFor({ timeout: 120000 })
} catch {
  await page.screenshot({ path: "/tmp/app1_live_err.png" })
  console.log("no app header; url now", page.url())
  await ctx.close(); process.exit(1)
}
console.log("loaded in", Math.round((Date.now() - t0) / 1000), "s")
await page.waitForTimeout(4000)
console.log("signed in:", (await page.locator("header").innerText()).replace(/\s+/g, " "))
console.log("tiles drawn:", await page.evaluate(() => [...document.querySelectorAll("svg image")].length),
  "| caption:", await page.locator("figcaption").first().innerText().catch(() => "-"))
console.log("evidence:", (await page.getByText(/items?, read/).first().innerText().catch(() => "-")))
await page.screenshot({ path: "/tmp/app1_live_1.png", fullPage: true })

await page.getByRole("button", { name: /Summarise with AI/ }).click().catch(() => console.log("no summarise button"))
await page.waitForTimeout(20000)
await page.getByRole("button", { name: "Which cities have the most fraud cases and the highest losses?" }).click()
await page.getByText(/SQL Cortex Analyst wrote|could not|returned HTTP|needs the app/).first().waitFor({ timeout: 150000 }).catch(() => {})
await page.waitForTimeout(3000)
const ask = page.locator("section").filter({ hasText: "Ask about the investigations" }).last()
console.log("ask:", (await ask.innerText()).replace(/\s+/g, " ").slice(0, 500))
await page.screenshot({ path: "/tmp/app1_live_2.png", fullPage: true })
await ctx.close()
