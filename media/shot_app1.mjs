// Screenshot the local reference app: desktop + mobile, light + dark. Usage: node shot_app1.mjs <url> <prefix>
import { chromium } from "playwright"
const url = process.argv[2] ?? "http://localhost:3411/?s=REVIEW"
const prefix = process.argv[3] ?? "/tmp/app1"
const browser = await chromium.launch({ channel: "chrome" })
for (const [name, vp] of [["desktop", { width: 1280, height: 900 }], ["mobile", { width: 390, height: 844 }]]) {
  for (const scheme of ["light", "dark"]) {
    const page = await browser.newPage({ viewport: vp, colorScheme: scheme })
    await page.addInitScript((s) => localStorage.setItem("theme", s), scheme)
    await page.goto(url, { waitUntil: "networkidle", timeout: 120000 })
    await page.waitForTimeout(2500)
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)
    const tiles = await page.evaluate(() => [...document.querySelectorAll("svg image")].filter((i) => i.getBBox().width > 0).length)
    await page.screenshot({ path: `${prefix}_${name}_${scheme}.png`, fullPage: name === "desktop" })
    console.log(name, scheme, "overflow:", overflow, "tiles:", tiles)
    await page.close()
  }
}
await browser.close()
