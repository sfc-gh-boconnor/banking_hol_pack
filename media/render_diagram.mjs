// Render a diagram page (media/diagrams/*.html) to a PNG for the Lab Companion:
//   node render_diagram.mjs diagrams/app2_architecture.html clips/app2_architecture.png
// The page's #d element is captured at its natural size.
import { chromium } from "playwright"
import { resolve } from "node:path"
import { pathToFileURL } from "node:url"

const [src, out] = process.argv.slice(2)
if (!src || !out) {
  console.error("usage: node render_diagram.mjs <diagram.html> <out.png>")
  process.exit(1)
}
const browser = await chromium.launch({ channel: "chrome" })
const page = await browser.newPage({ viewport: { width: 1400, height: 900 }, deviceScaleFactor: 1 })
await page.goto(pathToFileURL(resolve(src)).href)
await page.evaluate(() => document.fonts.ready)
await page.locator("#d").screenshot({ path: out })
await browser.close()
console.log("wrote", out)
