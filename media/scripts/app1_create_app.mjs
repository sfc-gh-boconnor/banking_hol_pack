// APP1: My Workspace > + Add new > Next.js App > type the folder name fraud_investigator (Escape:
// the real app was made off camera with the same name, so nothing is created here).
import { workspaceAddRun } from "../flows.mjs"

export const name = "app1_create_app"
export const viewport = { width: 1024, height: 640 }
export const outputWidth = 720
export const crop = undefined
export const run = workspaceAddRun("Next.js App", {
  workspace: "My Workspace",
  after: async (page) => {
    await page.keyboard.press(process.platform === "darwin" ? "Meta+A" : "Control+A")
    await page.keyboard.type("fraud_investigator", { delay: 60 })
    await page.waitForTimeout(2000)
    await page.keyboard.press("Escape")
  },
})
