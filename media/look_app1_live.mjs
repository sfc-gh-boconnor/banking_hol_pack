// Read-only: open the deployed APP1 app and print what it shows. Usage: node look_app1_live.mjs <url>
import { openBrowser } from "./lib.mjs"
const ctx = await openBrowser({ headless: true })
const page = ctx.pages()[0] ?? (await ctx.newPage())
await page.setViewportSize({ width: 1280, height: 900 })
await page.goto(process.argv[2], { waitUntil: "domcontentloaded" })
await page.waitForTimeout(12000)
console.log("url:", page.url().slice(0, 120))
console.log("text:", (await page.locator("body").innerText()).replace(/\s+/g, " ").slice(0, 400))
await page.screenshot({ path: "/tmp/app1_live_look.png" })
await ctx.close()
