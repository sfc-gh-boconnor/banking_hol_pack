// APP1: paste the map prompt (not sent), then the case's map in the preview.
import { nextjsAppRun, promptOf, APP1 } from "../flows.mjs"
import { openMention, showSection } from "./app1_shared.mjs"

export const name = "app1_map"
export const viewport = { width: 1280, height: 800 }
export const outputWidth = 800
export const crop = undefined
export const run = nextjsAppRun({
  prompt: promptOf(APP1, "Put it on a map"),
  show: async (pf, page) => {
    await openMention(pf, page)
    await showSection(pf, page, "Where they are")
  },
})
