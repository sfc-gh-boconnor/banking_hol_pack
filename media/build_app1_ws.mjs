// Off-camera builder for APP1: drives the real Snowsight Workspace the way an attendee would, so
// the clips can show real results and the README prompts are tested as written.
//   node build_app1_ws.mjs create                 My Workspace > + Add new > Next.js App > fraud_investigator
//   node build_app1_ws.mjs prompt "<step title>"  send that APP1 step's prompt to Cortex Code, approve, wait
//   node build_app1_ws.mjs preview                open fraud_investigator/app/page.tsx and select Preview
//   node build_app1_ws.mjs look                   screenshot + visible buttons (no actions)
// Screens and a log of buttons go to /tmp/app1ws_*.
import { openBrowser, config } from "./lib.mjs"
import { switchTo, openWorkspace, workspaceFrame, closeAllTabs } from "./snowsight.mjs"
import { promptOf } from "./flows.mjs"
import { writeFileSync, appendFileSync } from "node:fs"

const [cmd, arg] = process.argv.slice(2)
const FOLDER = "fraud_investigator"
const log = (...a) => { const s = a.join(" "); console.log(s); appendFileSync("/tmp/app1ws.log", s + "\n") }
const ctx = await openBrowser({ headless: true })
const page = ctx.pages()[0] ?? (await ctx.newPage())
await page.setViewportSize({ width: 1600, height: 1000 })
let shotNo = 0
const shot = async (tag) => { const p = `/tmp/app1ws_${cmd}_${String(++shotNo).padStart(2, "0")}_${tag}.png`; await page.screenshot({ path: p }); return p }
const buttons = async () => {
  const out = []
  for (const b of await page.locator("button:visible, [role=button]:visible").all()) {
    const t = ((await b.getAttribute("aria-label").catch(() => "")) || (await b.innerText().catch(() => ""))).trim().replace(/\s+/g, " ")
    if (t && t.length < 50) out.push(t)
  }
  return [...new Set(out)]
}

await page.goto(config.snowsightUrl, { waitUntil: "domcontentloaded" })
await page.waitForTimeout(8000)
await switchTo(page, "Home")
const ws = await openWorkspace(page, "My Workspace", { fresh: true })
await page.waitForTimeout(2000)
// one-off tip over the file panel, and earlier tabs (the semantic view from DA2)
const tip = ws.locator(":text('Go Beyond SQL with Notebooks')").locator("xpath=ancestor::*[.//button][1]").getByRole("button").first()
if (await tip.isVisible().catch(() => false)) await tip.click().catch(() => {})
await closeAllTabs(page).catch((e) => log("closeAllTabs:", e.message))

async function expand(item) {
  await item.waitFor({ timeout: 30000 })
  if ((await item.getAttribute("aria-expanded")) !== "true") { await item.click(); await page.waitForTimeout(1500) }
}
async function openFolderFile(file) {
  const tree = ws.getByRole("treeitem")
  const row = (name) => tree.filter({ hasText: new RegExp(`^\\s*${name.replace(/\./g, "\\.")}\\s*$`) }).first()
  await expand(row(FOLDER))
  const parts = file.split("/")
  for (const dir of parts.slice(0, -1)) await expand(row(dir))
  await row(parts.at(-1)).click()
  await page.waitForTimeout(3000)
}

if (cmd === "create") {
  const exists = await ws.getByRole("treeitem").filter({ hasText: new RegExp(`^\\s*${FOLDER}\\s*$`) }).count()
  if (exists) { log("folder already exists"); await shot("exists") }
  else {
    await ws.getByText("Add new", { exact: true }).first().click()
    await page.waitForTimeout(1500)
    await ws.getByText(/^Next\.js App/).last().click()
    await page.waitForTimeout(2500)
    await page.keyboard.press(process.platform === "darwin" ? "Meta+A" : "Control+A")
    await page.keyboard.type(FOLDER)
    await page.keyboard.press("Enter")
    // the template's files arrive over several seconds: wait for app.yml before closing the browser
    const tree = ws.getByRole("treeitem")
    await expand(tree.filter({ hasText: new RegExp(`^\\s*${FOLDER}\\s*$`) }).first())
    await tree.filter({ hasText: /^\s*app\.yml\s*$/ }).first().waitFor({ timeout: 120000 }).catch(() => log("no app.yml after 2 min"))
    await page.waitForTimeout(10000)
    log("created; tree:", (await ws.getByRole("treeitem").allInnerTexts()).map((s) => s.trim()).join(" | "))
    await shot("created")
  }
}

if (cmd === "prompt" || cmd === "reply" || cmd === "wait") {
  const prompt = cmd === "wait" ? "" : cmd === "reply" ? arg : promptOf("app1_fraud_investigator_app", arg)
  await openFolderFile("app/page.tsx").catch((e) => log("open page.tsx failed:", e.message))
  const box = page.getByPlaceholder(/^(Ask, build|Add a follow up)/).or(page.getByRole("textbox", { name: /Ask, build|Add a follow up/ })).first()
  if (!(await box.isVisible().catch(() => false))) { await page.getByRole("button", { name: "Open or move CoCo" }).click(); await page.waitForTimeout(1500) }
  // the first step starts its own chat (the panel reopens the last one, from another module)
  if (process.argv.includes("--new")) { await page.getByRole("button", { name: "New chat" }).click(); await page.waitForTimeout(1500) }
  await box.waitFor({ timeout: 30000 })
  if (cmd !== "wait") {
  await box.click()
  await box.fill(prompt)
  await page.waitForTimeout(800)
  await page.keyboard.press("Enter")
  }
  log(`sent ${cmd} "${arg.slice(0, 60)}" (${prompt.length} chars)`)
  const t0 = Date.now()
  let idle = 0, last = ""
  // approve tool requests and plans until the agent stops working (no Stop button for a while)
  while (Date.now() - t0 < 25 * 60_000) {
    await page.waitForTimeout(5000)
    for (const name of [/^Allow$/, /^Allow once$/, /^Always allow/, /^Approve/, /^Run$/, /^Accept/, /^Continue$/, /^Yes/, /^Proceed/, /^Execute plan/, /^Build it/, /^Keep all$/]) {
      const b = page.getByRole("button", { name }).last()
      if (await b.isVisible().catch(() => false)) { log("click", String(name)); await b.click().catch(() => {}); await page.waitForTimeout(1500) }
    }
    const busy = (await page.getByRole("button", { name: /^Stop/ }).isVisible().catch(() => false)) || (await page.getByText(/Thinking|Updating plan|Running/).last().isVisible().catch(() => false) && !(await page.getByRole("button", { name: "Copy response" }).last().isVisible().catch(() => false)))
    const btns = (await buttons()).join(" | ")
    if (btns !== last) { last = btns; log(`${Math.round((Date.now() - t0) / 1000)}s busy=${busy}:`, btns.slice(0, 400)) }
    idle = busy ? 0 : idle + 1
    if (idle >= 4) break
    if ((Date.now() - t0) % 60000 < 5500) await shot("progress")
  }
  log(`done "${arg.slice(0, 60)}" in ${Math.round((Date.now() - t0) / 1000)}s`)
  // the chat panel's last reply, to read what Cortex Code did or asked
  const reply = page.locator("div").filter({ has: page.getByRole("button", { name: "Copy response" }) }).last()
  writeFileSync(`/tmp/app1ws_reply.txt`, (await page.locator("body").innerText().catch(() => "")).split("All chats").pop().slice(-5000))
  await shot("done")
}

if (cmd === "keep") {
  const k = page.getByRole("button", { name: /^Keep all$/ }).last()
  if (!(await k.isVisible().catch(() => false))) { await page.getByRole("button", { name: "Open or move CoCo" }).click().catch(() => {}); await page.waitForTimeout(2000) }
  if (await k.isVisible().catch(() => false)) { await k.click(); log("kept all") } else log("no Keep all button")
  await page.waitForTimeout(2000)
}

if (cmd === "case") {
  // select a mention inside the running preview (an iframe) and screenshot the case file
  await openFolderFile("app/page.tsx").catch(() => {})
  await page.waitForTimeout(5000)
  const frame = page.frames().find((f) => /Fraud Investigator/.test("") || f.url().includes("snowflake.app") || f.url().includes("preview"))
  const frames = page.frames().map((f) => f.url()).filter((u) => u && u !== "about:blank")
  log("frames:", frames.map((u) => u.slice(0, 80)).join(" | "))
  let pf = null
  for (const f of page.frames()) if (await f.getByText("UNDECIDED FIRST").or(f.getByText(/undecided first/i)).count().catch(() => 0)) pf = f
  if (!pf) { log("no preview frame found"); await shot("nopreview") }
  else {
    const name = arg ?? "A. Dixon"
    await pf.getByText(name, { exact: true }).first().click()
    await page.waitForTimeout(12000)
    await shot("case")
    log("case text:", (await pf.locator("body").innerText()).replace(/\s+/g, " ").slice(0, 1500))
    // the preview pane's Logs drawer has the dev server output
    const logsBtn = ws.getByText("Logs", { exact: true }).last()
    if (await logsBtn.isVisible().catch(() => false)) {
      await logsBtn.click(); await page.waitForTimeout(3000)
      await shot("logs")
      const txt = await ws.locator("body").innerText()
      writeFileSync("/tmp/app1ws_logs.txt", txt.slice(txt.lastIndexOf("Logs")))
      log("logs saved")
    }
  }
}

if (cmd === "deploy") {
  await openFolderFile("app.yml").catch(() => {})
  const btn = ws.getByRole("button", { name: /^Deploy$/ }).first()
  await btn.waitFor({ timeout: 30000 })
  await btn.click()
  await page.waitForTimeout(3000)
  await shot("deploy_clicked")
  const dlg = ws.getByRole("dialog").last()
  if (await dlg.isVisible().catch(() => false)) {
    log("deploy dialog:", (await dlg.innerText()).replace(/\s+/g, " ").slice(0, 600))
    const go = dlg.getByRole("button", { name: /^Deploy/ }).last()
    if (await go.isVisible().catch(() => false)) { await go.click(); log("confirmed deploy") }
  }
  const t0 = Date.now()
  for (let i = 0; i < 60; i++) {
    await page.waitForTimeout(10000)
    const txt = (await ws.locator("body").innerText()).replace(/\s+/g, " ")
    const m = txt.match(/(Deploy(ed|ing|ment)[^.]{0,120}|failed[^.]{0,160}|https:\/\/\S+snowflakecomputing\.app\S*)/i)
    if (i % 3 === 0) { log(`${Math.round((Date.now() - t0) / 1000)}s:`, m ? m[0] : "-"); await shot("deploying") }
    if (/Deployed|Open app|failed/i.test(m?.[0] ?? "") && i > 2) break
  }
  await shot("deploy_end")
  log("buttons:", (await buttons()).join(" | ").slice(0, 400))
}

if (cmd === "preview") {
  await openFolderFile("app/page.tsx").catch((e) => log("open page.tsx failed:", e.message))
  const btn = ws.getByRole("button", { name: /^Preview/ }).first()
  // disabled when the preview pane is already open
  if (await btn.isEnabled().catch(() => false)) { await btn.click(); log("clicked Preview") } else log("preview already open")
  const n = Number(process.argv[3] ?? 36)
  for (let i = 0; i < n; i++) { await page.waitForTimeout(5000); if (i % 6 === 5) await shot("preview") }
  // expand the preview pane to full width for a proper look
  const full = page.getByRole("button", { name: /Maximi|Expand|Full screen/ }).last()
  if (await full.isVisible().catch(() => false)) { await full.click(); await page.waitForTimeout(3000) }
  log("preview buttons:", (await buttons()).join(" | ").slice(0, 500))
  await shot("preview_end")
}

if (cmd === "remove") {
  // delete the folder this script created (only fraud_investigator, never anything else)
  const row = ws.getByRole("treeitem").filter({ hasText: new RegExp(`^\\s*${FOLDER}\\s*$`) }).first()
  await row.click({ button: "right" })
  await page.waitForTimeout(1200)
  log("menu:", (await ws.locator("[role=menuitem]:visible, li:visible").allInnerTexts()).map((s) => s.trim()).filter(Boolean).slice(0, 20).join(" | "))
  const del = ws.getByText("Delete", { exact: true }).last()
  await del.click().catch((e) => log("delete click:", e.message.split("\n")[0]))
  await page.waitForTimeout(1500)
  await shot("confirm")
  const dlg = ws.getByRole("dialog").last()
  log("dialog:", (await dlg.innerText().catch(() => "(none)")).replace(/\s+/g, " ").slice(0, 200))
  const ok = dlg.getByRole("button", { name: /^Delete/ }).last()
  if (await ok.isVisible().catch(() => false)) await ok.click()
  await page.waitForTimeout(4000)
  log("after remove:", (await ws.getByRole("treeitem").allInnerTexts()).map((s) => s.trim()).join(" | "))
}

if (cmd === "look") {
  if (arg === "panebuttons") {
    await openFolderFile("app/page.tsx").catch(() => {})
    await page.waitForTimeout(4000)
    const out = []
    for (const b of await ws.locator("button:visible, [role=button]:visible").all()) {
      const box = await b.boundingBox().catch(() => null)
      if (!box || box.x < 700) continue
      out.push(`${Math.round(box.x)},${Math.round(box.y)} aria="${(await b.getAttribute("aria-label")) || ""}" text="${((await b.innerText().catch(() => "")) || "").trim().slice(0, 30)}"`)
    }
    log("pane buttons:\n" + out.join("\n"))
  }
  await openFolderFile(arg ?? "app.yml").catch(() => {})
  log("buttons:", (await buttons()).join(" | "))
  log("tree:", (await ws.getByRole("treeitem").allInnerTexts()).map((s) => s.trim()).join(" | "))
  await shot("look")
}
await ctx.close()
