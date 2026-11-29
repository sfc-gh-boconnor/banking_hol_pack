// APP1: paste the "Make it easy to use" prompt (not sent), then the result in the preview:
// "Why this score", the full-width map with a hexagon tooltip, and the queue's own scroll.
import { nextjsAppRun, promptOf, APP1 } from "../flows.mjs"
import { highlight } from "../lib.mjs"
import { openMention, showSection } from "./app1_shared.mjs"

export const name = "app1_easy_to_use"
export const viewport = { width: 1280, height: 800 }
export const outputWidth = 800
export const crop = undefined
export const run = nextjsAppRun({
  prompt: promptOf(APP1, "Make it easy to use"),
  show: async (pf, page) => {
    await openMention(pf, page)
    await highlight(pf.getByText(/why this score/i).filter({ visible: true }).first(), 2000)
    await showSection(pf, page, "Where they are", async () => {
      const hex = pf.locator("svg path").filter({ visible: true }).nth(8)
      await hex.hover({ force: true }).catch(() => {})
      await page.waitForTimeout(2500)
    })
  },
})
