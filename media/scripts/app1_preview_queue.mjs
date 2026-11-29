// APP1: fraud_investigator > highlight Preview (already running) > switch tabs and pick a mention.
import { nextjsAppRun } from "../flows.mjs"
import { clickWithHighlight } from "../lib.mjs"
import { openMention } from "./app1_shared.mjs"

export const name = "app1_preview_queue"
export const viewport = { width: 1280, height: 800 }
export const outputWidth = 800
export const crop = undefined
export const run = nextjsAppRun({
  button: /^Preview/,
  show: async (pf, page) => {
    await clickWithHighlight(pf.getByText("Suggested match", { exact: true }).filter({ visible: true }).first())
    await page.waitForTimeout(3000)
    await clickWithHighlight(pf.getByText("To review", { exact: true }).filter({ visible: true }).first())
    await page.waitForTimeout(3000)
    await openMention(pf, page, "A. Dixon")
  },
})
