// APP1: paste the Ask panel prompt (not sent), then the Ask panel in the preview with its
// suggested questions (highlighted, not pressed).
import { nextjsAppRun, promptOf, APP1 } from "../flows.mjs"
import { highlight } from "../lib.mjs"
import { showSection } from "./app1_shared.mjs"

export const name = "app1_ask"
export const viewport = { width: 1280, height: 800 }
export const outputWidth = 800
export const crop = undefined
export const run = nextjsAppRun({
  prompt: promptOf(APP1, "Ask about the investigations"),
  show: async (pf, page) => {
    await showSection(pf, page, "Ask about the investigations", async () => {
      await highlight(pf.getByRole("button", { name: /total fraud loss/i }).filter({ visible: true }).first(), 2000)
    })
  },
})
