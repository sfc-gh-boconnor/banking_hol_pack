// APP1: fraud_investigator > app/page.tsx > paste the queue prompt into Cortex Code (not sent),
// then the result in the preview: the header tabs and the queue.
import { nextjsAppRun, promptOf, APP1 } from "../flows.mjs"
import { highlight } from "../lib.mjs"

export const name = "app1_write_queue"
export const viewport = { width: 1280, height: 800 }
export const outputWidth = 800
export const crop = undefined
export const run = nextjsAppRun({
  prompt: promptOf(APP1, "Show the review queue"),
  show: async (pf, page) => {
    await page.waitForTimeout(1500)
    await highlight(pf.getByText("A. Dixon", { exact: true }).filter({ visible: true }).first(), 2500)
  },
})
