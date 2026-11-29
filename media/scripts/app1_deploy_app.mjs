// APP1: fraud_investigator > app.yml > highlight Deploy (not pressed: the real deploy was done
// off camera), then open the deployed app at its URL, select a case and show an Ask answer.
import { nextjsAppRun } from "../flows.mjs"
import { highlight, clickWithHighlight } from "../lib.mjs"

export const name = "app1_deploy_app"
export const viewport = { width: 1280, height: 800 }
export const outputWidth = 800
export const crop = undefined
const APP_URL = "https://mr3zwvb-sfsehol-test-banking-hol-roconnor-ylflhs.snowflakecomputing.app"
const inner = nextjsAppRun({ file: "app.yml", button: /^Deploy$/ })
export const run = async ({ page, mark }) => {
  await inner({ page, mark })
  await page.goto(APP_URL + "/?tab=review", { waitUntil: "domcontentloaded" })
  await page.getByText(/undecided first/i).filter({ visible: true }).first().waitFor({ timeout: 90_000 })
  await page.waitForTimeout(2000)
  const ask = page.getByRole("button", { name: /total fraud loss/i }).filter({ visible: true }).first()
  await ask.scrollIntoViewIfNeeded()
  await clickWithHighlight(ask)
  await page.getByText(/interpretation of your question/i).filter({ visible: true }).first().waitFor({ timeout: 120_000 }).catch(() => {})
  await page.waitForTimeout(1500)
  await highlight(page.getByText(/interpretation of your question/i).filter({ visible: true }).first(), 3000)
}
