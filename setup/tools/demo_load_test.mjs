#!/usr/bin/env node
// Executive demo load test: N real attendee seats use the demo at once, the way a room does.
// Each session signs in with a temporary key pair on RSA_PUBLIC_KEY_2 (passwords and MFA untouched),
// swaps it for an OAuth token for the Lab Companion's endpoint, then:
//   walks every stop of the three tours (retail, corporate, investment banking) and two What-if positions,
//   presses "Send the payment" within the same half minute and follows it to the RM's email
//   (pipeline every 5 s, the stop every 10 s, the inbox every 15 s), and asks one suggested question.
// It reports latency (p50, p95), 5xx, 429s on Ask, LIVE- payments and alert emails made, and the pass
// criteria for a room of 150 (exit code 1 if any fail). It creates load and spends credits: confirm first.
//
//   node setup/tools/demo_load_test.mjs --account <ACCOUNT> --key <admin.pem> --users 50 [--seats 'ATTENDEE\_%'] [--minutes 4]
//   node setup/tools/demo_load_test.mjs --account <ACCOUNT> --key <admin.pem> --cleanup-only
//
// --key is an ACCOUNTADMIN key pair (HOL_COCO_ADMIN), used only for setting and removing the seats'
// temporary keys and for counting payments. Seats whose password must still be changed get that flag
// lifted for the run and put back afterwards. State for --cleanup-only is kept in loadtest/ (gitignored).
import { execFileSync } from "node:child_process"
import { createHash, createSign, generateKeyPairSync } from "node:crypto"
import { mkdirSync, readFileSync, writeFileSync, existsSync } from "node:fs"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..")
const STATE = join(ROOT, "loadtest", "demo_load_state.json")
const args = process.argv.slice(2)
const opt = (name, dflt) => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : dflt }
const ACCOUNT = opt("account")
const ADMIN_KEY = opt("key")
if (!ACCOUNT || !ADMIN_KEY) {
  console.error("usage: demo_load_test.mjs --account <ACCOUNT> --key <admin.pem> [--users N] [--seats LIKE] [--minutes M] [--cleanup-only]")
  process.exit(2)
}
const N = Math.max(1, Math.min(200, Number(opt("users", 10))))
const SEATS = opt("seats", "ATTENDEE\\_%")
const MINUTES = Math.max(2, Number(opt("minutes", 4)))
if (!/^[A-Za-z0-9_\\%-]+$/.test(SEATS)) throw new Error("bad --seats pattern")

// ---------- admin SQL (HOL_COCO_ADMIN key pair, never a default connection) ----------
function sql(q) {
  const out = execFileSync("snow", ["sql", "-x", "--account", ACCOUNT, "--user", "HOL_COCO_ADMIN", "--authenticator", "SNOWFLAKE_JWT",
    "--private-key-file", ADMIN_KEY, "--warehouse", "BANKING_WH", "--role", "ACCOUNTADMIN", "--format", "json", "--enable-templating", "NONE", "-q", q],
    { encoding: "utf8", maxBuffer: 64 << 20, stdio: ["ignore", "pipe", "pipe"] })
  const parsed = JSON.parse(out)
  return Array.isArray(parsed[0]) ? parsed.at(-1) : parsed
}
const now = () => new Date().toISOString().slice(11, 19)
const quoteUser = (u) => `"${u.replace(/"/g, "")}"`

function setKeys(users, pub, flagged = []) {
  const stmts = users.map((u) => `ALTER USER ${quoteUser(u)} ${pub ? `SET RSA_PUBLIC_KEY_2 = '${pub}'` : "UNSET RSA_PUBLIC_KEY_2"}`)
  stmts.push(...flagged.map((u) => `ALTER USER ${quoteUser(u)} SET MUST_CHANGE_PASSWORD = ${pub ? "FALSE" : "TRUE"}`))
  for (let i = 0; i < stmts.length; i += 100) sql(stmts.slice(i, i + 100).join("; "))
}

function cleanup() {
  if (!existsSync(STATE)) { console.log("nothing to clean up"); return }
  const s = JSON.parse(readFileSync(STATE, "utf8"))
  if (s.account !== ACCOUNT) throw new Error(`state file is for ${s.account}, not ${ACCOUNT}`)
  console.log(`${now()} removing the temporary key from ${s.users.length} seats${s.flagged.length ? `, putting back ${s.flagged.length} password-change flags` : ""}`)
  setKeys(s.users, null, s.flagged)
  writeFileSync(STATE, JSON.stringify({ ...s, cleaned: true }, null, 1))
}
if (args.includes("--cleanup-only")) { cleanup(); process.exit(0) }

// ---------- signing in: key-pair JWT -> OAuth token scoped to the app's endpoint ----------
const { publicKey, privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 })
const spki = publicKey.export({ type: "spki", format: "der" })
const PUB = spki.toString("base64")
const FINGERPRINT = "SHA256:" + createHash("sha256").update(spki).digest("base64")
const ACCT_ID = ACCOUNT.toUpperCase().replace(/\./g, "-")
const ACCOUNT_URL = `https://${ACCOUNT.toLowerCase().replace(/_/g, "-")}.snowflakecomputing.com`
const b64url = (b) => Buffer.from(b).toString("base64url")

function jwt(user) {
  const t = Math.floor(Date.now() / 1000)
  const head = b64url(JSON.stringify({ alg: "RS256", typ: "JWT" }))
  const body = b64url(JSON.stringify({ iss: `${ACCT_ID}.${user.toUpperCase()}.${FINGERPRINT}`, sub: `${ACCT_ID}.${user.toUpperCase()}`, iat: t, exp: t + 3000 }))
  const sig = createSign("RSA-SHA256").update(`${head}.${body}`).sign(privateKey)
  return `${head}.${body}.${b64url(sig)}`
}

async function token(user, host) {
  const r = await fetch(`${ACCOUNT_URL}/oauth/token`, {
    method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", scope: host, assertion: jwt(user) }),
    signal: AbortSignal.timeout(60_000),
  })
  const text = await r.text()
  if (!r.ok) throw new Error(`token for ${user}: HTTP ${r.status} ${text.slice(0, 200)}`)
  return text.trim()
}

// ---------- what each session does ----------
const DEMO_TS = readFileSync(join(ROOT, "lab-companion", "lib", "demo.ts"), "utf8")
const STOPS = [...DEMO_TS.slice(DEMO_TS.indexOf("export const STOP_QUERIES"), DEMO_TS.indexOf("export async function stopData")).matchAll(/^ {2}"?([a-z-]+)"?: \{/gm)].map((m) => m[1])
STOPS.push("corporate-ai-audit")
const IB_STOPS = STOPS.filter((s) => s.startsWith("ib-"))
const QUESTIONS = ["Which Dow stocks have the most positive analyst sentiment this quarter?", "How did the momentum model's long-short return do by quarter?",
  "Which predicted winners also have rising sentiment?", "Which cities make the most profit per customer?",
  "What is our corporate payment success rate by scheme?", "How many critical alerts are still open?"]

const calls = []   // { kind, path, status, ms, user }
async function call(s, kind, path, init = {}, timeoutMs = 30_000) {
  const t0 = Date.now()
  let status = 0, json = null
  try {
    const r = await fetch(s.base + path, { ...init, redirect: "manual", signal: AbortSignal.timeout(timeoutMs),
      headers: { ...(init.headers ?? {}), Authorization: `Snowflake Token="${s.token}"` } })
    status = r.status
    json = await r.json().catch(() => null)
  } catch (e) {
    status = e?.name === "TimeoutError" ? 504 : 599
  }
  calls.push({ kind, path, status, ms: Date.now() - t0, user: s.user })
  return { status, json }
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const post = (body) => ({ method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) })

async function session(s, liveAt, ibEmpty) {
  await sleep(Math.random() * 5_000)
  for (const stop of STOPS) {
    const { status, json } = await call(s, "stop", `/api/demo/${stop}`)
    if (stop.startsWith("ib-") && (status !== 200 || !json || Object.values(json).some((v) => !Array.isArray(v) || v.length === 0))) ibEmpty.add(`${stop} (${status})`)
    if (Date.now() >= liveAt) break
  }
  await call(s, "whatif", "/api/demo/whatif", post({ speedup: 0.2, fixFailures: 0.5, limits: {} }))
  await call(s, "whatif", "/api/demo/whatif", post({ speedup: 0.4, fixFailures: 0, limits: { CHAPS: 10000 } }))
  await sleep(Math.max(0, liveAt - Date.now()))
  // "Send the payment", then follow it until the RM's email lands
  const sentAt = Date.now()
  const sent = await call(s, "send", "/api/demo/live", { method: "POST" })
  const live = { pid: sent.json?.paymentId ?? null, joined: sent.json?.joined ?? null, emailAfterMs: null, sentAt: sentAt - (sent.json?.ageMs ?? 0) }
  s.live = live
  const asked = (async () => {
    await sleep(Math.random() * 20_000)
    const q = QUESTIONS[Math.floor(Math.random() * QUESTIONS.length)]
    await call(s, "ask", "/api/demo/ask", post({ question: q, suggested: true }), 120_000)
  })()
  if (live.pid) {
    let tick = 0
    while (Date.now() - sentAt < MINUTES * 60_000) {
      const p = await call(s, "pipeline", `/api/demo/live?pid=${encodeURIComponent(live.pid)}`)
      if (tick % 2 === 0) await call(s, "stop", "/api/demo/corporate-live")
      if (tick % 3 === 0) await call(s, "inbox", "/api/demo/inbox")
      if (p.json?.pipeline?.MESSAGE_ID) { live.emailAfterMs = Date.now() - live.sentAt; break }
      tick++
      await sleep(5_000)
    }
  }
  await asked
}

// ---------- run ----------
const pct = (xs, p) => { const a = [...xs].sort((x, y) => x - y); return a.length ? a[Math.min(a.length - 1, Math.round((p / 100) * (a.length - 1)))] : 0 }
const counts = () => sql(`SELECT (SELECT COUNT(*) FROM BANKING_DEMO.RAW_DATA.PAYMENTS WHERE PAYMENT_ID LIKE 'LIVE-%') AS PAYMENTS,
                                 (SELECT COUNT(*) FROM BANKING_DEMO.EXEC.DEMO_INBOX WHERE SOURCE = 'SNOWFLAKE_ALERT') AS EMAILS`)[0]

const app = sql("SHOW APPLICATION SERVICES LIKE 'LAB_COMPANION' IN SCHEMA BANKING_HOL.LAB")[0]
const appUrl = String(app?.url ?? "").trim()
if (!appUrl || /provisioning/i.test(appUrl)) throw new Error("The Lab Companion has no endpoint yet")
const host = appUrl.replace(/^https?:\/\//, "").replace(/\/.*$/, "")
const seats = sql(`SELECT USER_NAME FROM BANKING_HOL.LAB.ATTENDEES WHERE USER_NAME LIKE '${SEATS}' ORDER BY 1 LIMIT ${N}`).map((r) => r.USER_NAME)
if (!seats.length) throw new Error(`no seats match ${SEATS}`)
// more sessions than seats: some seats get two browsers, as in a real room
const users = seats
const sessionUsers = Array.from({ length: N }, (_, i) => seats[i % seats.length])
const mustChange = new Set(sql(`SHOW USERS LIKE '${SEATS}'; SELECT "name" FROM TABLE(RESULT_SCAN(LAST_QUERY_ID())) WHERE "must_change_password" = 'true'`).map((r) => r.name))
const flagged = users.filter((u) => mustChange.has(u))
console.log(`${now()} ${ACCOUNT}: ${N} sessions on ${users.length} seats, https://${host}, ${STOPS.length} stops (${IB_STOPS.length} investment banking), ${MINUTES} min to follow the payment`)

mkdirSync(dirname(STATE), { recursive: true })
writeFileSync(STATE, JSON.stringify({ account: ACCOUNT, users, flagged, at: new Date().toISOString() }, null, 1))
setKeys(users, PUB, flagged)
let report
try {
  await sleep(5_000)  // a new key can take a moment to take effect
  const before = counts()
  const sessions = []
  const tokenFails = []
  await Promise.all(sessionUsers.map(async (u) => {
    try { sessions.push({ user: u, base: `https://${host}`, token: await token(u, host) }) } catch (e) { tokenFails.push(`${u}: ${e.message}`) }
  }))
  console.log(`${now()} ${sessions.length} signed in${tokenFails.length ? `, ${tokenFails.length} failed: ${tokenFails[0]}` : ""}`)
  const ibEmpty = new Set()
  const liveAt = Date.now() + 25_000 + Math.random() * 5_000
  const t0 = Date.now()
  const ticker = setInterval(() => process.stdout.write(`\r${now()} ${calls.length} requests, ${sessions.filter((s) => s.live?.emailAfterMs != null).length}/${sessions.length} saw the email   `), 5_000)
  await Promise.all(sessions.map((s) => session(s, liveAt + Math.random() * 30_000, ibEmpty)))
  clearInterval(ticker)
  console.log()
  await sleep(10_000)
  const after = counts()

  const by = (k) => calls.filter((c) => c.kind === k)
  const lat = (k) => ({ n: by(k).length, p50: pct(by(k).map((c) => c.ms), 50), p95: pct(by(k).map((c) => c.ms), 95) })
  const pids = new Set(sessions.map((s) => s.live?.pid).filter(Boolean))
  const emailMs = sessions.map((s) => s.live?.emailAfterMs).filter((v) => v != null)
  const asks = by("ask")
  report = {
    account: ACCOUNT, users: N, signedIn: sessions.length, tokenFailures: tokenFails.length, seconds: Math.round((Date.now() - t0) / 1000),
    latency: Object.fromEntries(["stop", "whatif", "send", "pipeline", "inbox", "ask"].map((k) => [k, lat(k)])),
    status5xx: calls.filter((c) => c.status >= 500).length,
    statusOther: calls.filter((c) => c.status !== 200 && c.status !== 429 && c.status < 500).length,
    ask: { n: asks.length, ok: asks.filter((c) => c.status === 200).length, busy429: asks.filter((c) => c.status === 429).length },
    live: { paymentIdsSeen: [...pids], newPayments: after.PAYMENTS - before.PAYMENTS, newEmails: after.EMAILS - before.EMAILS,
            sawEmail: emailMs.length, emailP50s: Math.round(pct(emailMs, 50) / 1000), emailMaxS: Math.round(Math.max(0, ...emailMs) / 1000) },
    ibStopsEmpty: [...ibEmpty],
    errorsSample: calls.filter((c) => c.status >= 500 || (c.status !== 200 && c.status !== 429)).slice(0, 10),
  }
  const pass = {
    "every live screen reaches the email within 3 minutes": emailMs.length === sessions.length && sessions.length > 0 && Math.max(...emailMs) <= 180_000,
    "1 payment and 1 email for the window": pids.size === 1 && report.live.newPayments <= 1 && report.live.newEmails <= 1,
    "stop p95 under 3 s": report.latency.stop.p95 < 3000,
    "no 5xx": report.status5xx === 0,
    "429s on Ask at most 10%": asks.length > 0 && report.ask.busy429 / asks.length <= 0.1,
    "investment banking stops all render": ibEmpty.size === 0 && IB_STOPS.length === 4,
  }
  report.pass = pass
  report.passed = Object.values(pass).every(Boolean)
  console.log(JSON.stringify(report, null, 1))
  for (const [k, v] of Object.entries(pass)) console.log(`${v ? "PASS" : "FAIL"}  ${k}`)
} finally {
  cleanup()
}
const out = join(ROOT, "loadtest", `demo_load_${ACCOUNT.split("_").pop()}_${N}_${Date.now()}.json`)
writeFileSync(out, JSON.stringify({ report, calls }, null, 1))
console.log(`${now()} written ${out}`)
process.exit(report?.passed ? 0 : 1)
