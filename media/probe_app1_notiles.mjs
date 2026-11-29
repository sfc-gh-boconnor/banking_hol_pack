// Probe the deployed APP1 map with Esri tiles blocked, as on an account without the basemap
// integration. Usage: node probe_app1_notiles.mjs <url>
import { openBrowser } from "./lib.mjs"

const ctx = await openBrowser({ headless: true })
const page = ctx.pages()[0] ?? (await ctx.newPage())
await page.setViewportSize({ width: 1280, height: 900 })
await page.route("**/server.arcgisonline.com/**", (r) => r.abort())
await page.goto(process.argv[2], { waitUntil: "domcontentloaded" })
await page.getByText("Signed in as").waitFor({ timeout: 120000 })
await page.waitForTimeout(5000)
console.log("caption:", (await page.locator("figcaption").first().innerText()).replace(/\s+/g, " "))
console.log("tiles left:", await page.evaluate(() => document.querySelectorAll("figure svg image").length),
  "hexes:", await page.evaluate(() => document.querySelectorAll("figure svg path").length))
await page.locator("figure").first().screenshot({ path: "/tmp/app1_notiles.png" })
await ctx.close()
