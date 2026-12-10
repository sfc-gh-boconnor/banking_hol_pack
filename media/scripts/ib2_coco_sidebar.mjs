// IB2: with ib2_momentum_model open, open the Cortex Code sidebar and paste the first prompt (not sent).
import { switchTo, openWorkspace, closeAllTabs, openNotebook, pasteIntoCocoSidebar } from "../snowsight.mjs"
import { promptOf } from "../flows.mjs"

export const name = "ib2_coco_sidebar"
export const viewport = { width: 1024, height: 640 }
export const outputWidth = 720
export const crop = undefined
const PROMPT = promptOf("ib2_momentum_model", "Explore the momentum features")

export async function run({ page, mark }) {
  await switchTo(page, "Home")
  await openWorkspace(page, "banking-hol-pack")
  await closeAllTabs(page) // no files left open from earlier clips
  await openNotebook(page, "ib2_momentum_model")
  await page.waitForTimeout(1000)
  mark()
  await pasteIntoCocoSidebar(page, PROMPT)
}
