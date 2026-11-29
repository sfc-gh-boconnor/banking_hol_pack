// APP1: paste the network prompt (not sent), then the case's network graph in the preview;
// select a dot to show its links.
import { nextjsAppRun, promptOf, APP1 } from "../flows.mjs"
import { highlight } from "../lib.mjs"
import { openMention, showSection } from "./app1_shared.mjs"

export const name = "app1_network"
export const viewport = { width: 1280, height: 800 }
export const outputWidth = 800
export const crop = undefined
export const run = nextjsAppRun({
  prompt: promptOf(APP1, "Show who they're linked to"),
  show: async (pf, page) => {
    await openMention(pf, page)
    await showSection(pf, page, "Who they", async () => {
      // the network is the last drawing with dots and links (the map above it has circles too)
      const graph = pf.locator("svg:has(circle):has(line)").last()
      await graph.evaluate((el) => el.scrollIntoView({ block: "center" })).catch(() => {})
      await page.waitForTimeout(1200)
      const dot = graph.locator("circle").nth(1)
      if (await dot.isVisible().catch(() => false)) { await highlight(dot, 800); await dot.click({ force: true }).catch(() => {}) }
    })
  },
})
