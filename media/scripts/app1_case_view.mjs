// APP1: paste the "Open a case" prompt (not sent), then the case file in the preview with its
// evidence boxes and decision buttons (highlighted, not pressed).
import { nextjsAppRun, promptOf, APP1 } from "../flows.mjs"
import { highlight } from "../lib.mjs"
import { openMention } from "./app1_shared.mjs"

export const name = "app1_case_view"
export const viewport = { width: 1280, height: 800 }
export const outputWidth = 800
export const crop = undefined
export const run = nextjsAppRun({
  prompt: promptOf(APP1, "Open a case"),
  show: async (pf, page) => {
    await openMention(pf, page)
    await highlight(pf.getByText(/match score/i).filter({ visible: true }).first(), 1500)
    const esc = pf.getByRole("button", { name: /^Escalate/ }).filter({ visible: true }).first()
    await esc.scrollIntoViewIfNeeded()
    await highlight(esc, 2500)
  },
})
