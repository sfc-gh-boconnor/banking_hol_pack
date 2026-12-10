// Headless sign-in for a recorder user with a password (no MFA prompt), so recordings need nobody
// at the keyboard. The password comes from the macOS keychain and is never printed:
//   security add-generic-password -a <USER> -s <keychain service> -w <password>
//   node login_headless.mjs <USER> <keychain service>
// The session is saved in .auth/profile like `npm run login`. The interactive login stays the
// default; use this for a dedicated recorder user on a test account (see hol-step-clips).
import { execFileSync } from "node:child_process"
import { openBrowser, config } from "./lib.mjs"

const [user, service] = process.argv.slice(2)
if (!user || !service) {
  console.error("Usage: node login_headless.mjs <USER> <keychain service>")
  process.exit(1)
}
const password = execFileSync("security", ["find-generic-password", "-a", user, "-s", service, "-w"]).toString().trim()

const context = await openBrowser({ headless: true })
const page = context.pages()[0] ?? (await context.newPage())
await page.goto(config.snowsightUrl)
const nav = page.getByRole("navigation").first()
const userBox = page.locator('input[name="username"], input#username, input[autocomplete="username"]').first()
// already signed in, or the sign-in form
await Promise.race([nav.waitFor({ timeout: 60_000 }), userBox.waitFor({ timeout: 60_000 })])
if (!(await nav.isVisible())) {
  await userBox.fill(user)
  const pass = page.locator('input[type="password"]').first()
  if (!(await pass.isVisible())) await page.getByRole("button", { name: /continue|next/i }).first().click()
  await pass.fill(password)
  await page.getByRole("button", { name: /sign in|log in/i }).first().click()
  await nav.waitFor({ timeout: 90_000 }).catch(async (e) => {
    await page.screenshot({ path: "out/login_headless.failed.png" })
    console.error("Sign-in did not reach Snowsight: see media/out/login_headless.failed.png")
    throw e
  })
}
console.log(`Signed in as ${user}. Session saved in media/.auth/profile.`)
await context.close()
