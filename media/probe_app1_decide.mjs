// Probe the deployed APP1 app: record a decision as the signed-in user, or (with --restricted)
// just read the evidence and the signed-in header. Usage: node probe_app1_decide.mjs <url> [--restricted]
import { openBrowser } from "./lib.mjs"

const url = process.argv[2]
const restricted = process.argv.includes("--restricted")
const ctx = await openBrowser({ headless: true })
const page = ctx.pages()[0] ?? (await ctx.newPage())
await page.setViewportSize({ width: 1280, height: 900 })
await page.goto(url, { waitUntil: "domcontentloaded" })
await page.getByText("Signed in as").waitFor({ timeout: 120000 })
await page.waitForTimeout(5000)
console.log("header:", (await page.locator("header").innerText()).replace(/\s+/g, " "))
const ev = page.locator("section").filter({ hasText: "The evidence" }).last()
console.log("evidence:", (await ev.innerText().catch(() => "-")).replace(/\s+/g, " ").slice(0, 300))
if (!restricted) {
  await page.getByPlaceholder("Note for the file (optional)").fill("Probe: date of birth differs, town and name match")
  await page.getByRole("button", { name: "Escalate" }).click()
  await page.getByText(/Escalated/).first().waitFor({ timeout: 60000 }).catch(() => {})
  await page.waitForTimeout(1500)
  console.log("after decide:", (await page.locator("form").first().innerText()).replace(/\s+/g, " ").slice(-120))
}
await page.screenshot({ path: restricted ? "/tmp/app1_restricted.png" : "/tmp/app1_decided.png", fullPage: true })
await ctx.close()
