// APP1: paste the evidence prompt (not sent), then the case note in the preview and the
// Summarise with AI button (highlighted, not pressed).
import { nextjsAppRun, promptOf, APP1 } from "../flows.mjs"
import { highlight } from "../lib.mjs"
import { openMention, showSection } from "./app1_shared.mjs"

export const name = "app1_evidence"
export const viewport = { width: 1280, height: 800 }
export const outputWidth = 800
export const crop = undefined
export const run = nextjsAppRun({
  prompt: promptOf(APP1, "Read the evidence"),
  show: async (pf, page) => {
    await openMention(pf, page)
    await showSection(pf, page, "The evidence", async () => {
      await highlight(pf.getByRole("button", { name: /Summarise with AI/ }).filter({ visible: true }).first(), 2000)
    })
  },
})
