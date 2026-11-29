// Shared bits for the APP1 clips: what each step's result looks like in the running preview.
// Only reading clicks inside the app (select a mention, scroll); nothing is saved or sent.
import { highlight, clickWithHighlight } from "../lib.mjs"

export const MENTION = "WILLIAMS, David" // has a fraud case, a case note and links
const pause = (page, ms) => page.waitForTimeout(ms)

export async function openMention(pf, page, name = MENTION) {
  const item = pf.getByText(name, { exact: true }).filter({ visible: true }).first()
  await item.scrollIntoViewIfNeeded()
  await clickWithHighlight(item)
  await pause(page, 6000)
}

export async function showSection(pf, page, heading, then) {
  const h = pf.getByText(heading, { exact: false }).filter({ visible: true }).first()
  // bring the panel's heading to the top, so the whole panel is in frame (not just its first line)
  await h.evaluate((el) => el.scrollIntoView({ block: "start", behavior: "smooth" }))
  await pause(page, 1800)
  await highlight(h, 1200)
  if (then) await then(pf, page)
  await pause(page, 2500)
}
