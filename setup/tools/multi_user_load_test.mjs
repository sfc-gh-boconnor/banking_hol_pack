#!/usr/bin/env node
// Multi-user lab load test (setup/17_multi_user.sql). Creates N scripted attendees in one account,
// starts their Fast-forward catch-ups at the same moment (as the Lab Companion does: EXECUTE TASK
// RUN_CATCHUP_TASK as HOL_ADMIN), then reports how long each took, how long queries queued on
// BANKING_WH, and whether each attendee's objects landed in their own LAB_ database only.
//
//   node setup/tools/multi_user_load_test.mjs <connection> [--users 10] [--catchup core_analytics] [--cleanup]
//   node setup/tools/multi_user_load_test.mjs - --account <ACCOUNT> --key <hol_coco_admin.pem> [...]   (no saved connection)
//   node setup/tools/multi_user_load_test.mjs <connection> --cleanup-only
//
// The connection must be able to USE ROLE HOL_ADMIN (ACCOUNTADMIN works). The test users are
// LOADTEST_01..NN; their one-time passwords are never printed. The lab mode is switched to MULTI for
// the run and put back afterwards. Cost: N catch-ups on BANKING_WH (core_analytics ~2 min each, AI
// functions included), so start with --users 3.
import { execFileSync } from "node:child_process"

const args = process.argv.slice(2)
const conn = args[0]
if (!conn || conn.startsWith("--")) {
  console.error("usage: multi_user_load_test.mjs <connection> [--users N] [--catchup NAME] [--cleanup] [--cleanup-only]")
  process.exit(2)
}
const opt = (name, dflt) => { const i = args.indexOf(`--${name}`); return i > 0 ? args[i + 1] : dflt }
// a saved connection, or "-" with --account and --key: a temporary HOL_COCO_ADMIN key-pair connection
const CONN = conn === "-"
  ? ["-x", "--account", opt("account"), "--user", "HOL_COCO_ADMIN", "--authenticator", "SNOWFLAKE_JWT", "--private-key-file", opt("key"), "--warehouse", "BANKING_WH"]
  : ["-c", conn]
if (conn === "-" && (!opt("account") || !opt("key"))) throw new Error("connection - needs --account and --key")
const N = Math.max(1, Math.min(50, Number(opt("users", 10))))
const CATCHUP = opt("catchup", "core_analytics")
if (!/^[a-z0-9_]+$/.test(CATCHUP)) throw new Error("bad catch-up name")
const users = Array.from({ length: N }, (_, i) => `LOADTEST_${String(i + 1).padStart(2, "0")}`)

function sql(q) {
  const out = execFileSync("snow", ["sql", ...CONN, "--format", "json", "--enable-templating", "NONE", "-q", `USE ROLE HOL_ADMIN; USE WAREHOUSE BANKING_WH; ${q}`], { encoding: "utf8", maxBuffer: 64 << 20 })
  const parsed = JSON.parse(out)
  return Array.isArray(parsed[0]) ? parsed.at(-1) : parsed
}
const now = () => new Date().toISOString().slice(11, 19)

function cleanup() {
  console.log(`${now()} cleanup: dropping ${users.length} test users, their roles and databases`)
  for (const u of users) {
    execFileSync("snow", ["sql", ...CONN, "--enable-templating", "NONE", "-q",
      `USE ROLE ACCOUNTADMIN; DROP DATABASE IF EXISTS LAB_${u}; DROP ROLE IF EXISTS HOL_U_${u}; DROP USER IF EXISTS ${u};
       DELETE FROM BANKING_HOL.LAB.ATTENDEES WHERE USER_NAME = '${u}'; DELETE FROM BANKING_HOL.LAB.CATCHUP_LOG WHERE USER_NAME = '${u}';
       DELETE FROM BANKING_HOL.LAB.CATCHUP_OBJECTS WHERE USER_NAME = '${u}';`], { stdio: "ignore" })
  }
}

if (args.includes("--cleanup-only")) { cleanup(); process.exit(0) }

const prevMode = sql("SELECT MAX(VALUE) AS V FROM BANKING_HOL.LAB.SETUP_CONFIG WHERE KEY = 'LAB_MODE'")[0]?.V ?? null
console.log(`${now()} lab mode was ${prevMode ?? "unset"}; creating ${N} attendees`)
const rows = users.map((u) => ({ username: u, first_name: "Load", last_name: u.slice(-2), team: `T${(Number(u.slice(-2)) % 3) + 1}` }))
const added = sql(`CALL BANKING_HOL.LAB.ADD_ATTENDEES('${JSON.stringify(rows).replace(/'/g, "''")}')`)[0]
const result = JSON.parse(Object.values(added)[0]).results
const bad = result.filter((r) => r.status !== "created" && r.status !== "existing")
for (const r of result) console.log(`  ${r.username.padEnd(12)} ${r.status.padEnd(8)} ${r.lab_db ?? ""} ${r.status === "failed" ? r.message : ""}`)
if (bad.length) { console.error(`${bad.length} attendees failed: stopping`); process.exit(1) }

try {
  sql("DELETE FROM BANKING_HOL.LAB.SETUP_CONFIG WHERE KEY = 'LAB_MODE'; INSERT INTO BANKING_HOL.LAB.SETUP_CONFIG (KEY, VALUE) VALUES ('LAB_MODE', 'MULTI')")
  const t0 = sql("SELECT CURRENT_TIMESTAMP()::VARCHAR AS T")[0].T
  console.log(`${now()} starting ${N} ${CATCHUP} Fast-forwards at once`)
  for (const u of users) sql(`EXECUTE TASK BANKING_HOL.LAB.RUN_CATCHUP_TASK USING CONFIG = $${"$"}${JSON.stringify({ names: CATCHUP, user: u })}$${"$"}`)

  // wait for every run to finish (or 30 minutes)
  let runs = []
  for (let i = 0; i < 180; i++) {
    runs = sql(`SELECT USER_NAME, STATUS, DATEDIFF('second', STARTED_AT, COALESCE(FINISHED_AT, CURRENT_TIMESTAMP())) AS SECS, ERROR_MESSAGE
                FROM BANKING_HOL.LAB.CATCHUP_LOG WHERE STARTED_AT >= '${t0}'::TIMESTAMP_LTZ AND STARTED_AT IS NOT NULL
                  AND STARTSWITH(USER_NAME, 'LOADTEST_') AND CATCHUP = '${CATCHUP}'`)
    const done = runs.filter((r) => r.STATUS !== "RUNNING").length
    process.stdout.write(`\r${now()} ${runs.length}/${N} started, ${done} finished   `)
    if (runs.length === N && done === N) break
    await new Promise((r) => setTimeout(r, 10_000))
  }
  console.log()

  const secs = runs.map((r) => Number(r.SECS)).sort((a, b) => a - b)
  const failed = runs.filter((r) => r.STATUS !== "DONE")
  console.log(`\nFast-forward ${CATCHUP} x${N}: ${runs.length - failed.length} done, ${failed.length} not done`)
  if (secs.length) console.log(`  run time  min ${secs[0]} s, median ${secs[Math.floor(secs.length / 2)]} s, max ${secs.at(-1)} s`)
  for (const f of failed) console.log(`  ${f.USER_NAME} ${f.STATUS}: ${(f.ERROR_MESSAGE ?? "").slice(0, 160)}`)

  // queueing on the shared warehouse while they ran
  const q = sql(`SELECT COUNT(*) AS N, ROUND(AVG(QUEUED_OVERLOAD_TIME) / 1000, 1) AS AVG_Q, ROUND(MAX(QUEUED_OVERLOAD_TIME) / 1000, 1) AS MAX_Q,
                        ROUND(MEDIAN(TOTAL_ELAPSED_TIME) / 1000, 1) AS MED_S
                 FROM TABLE(INFORMATION_SCHEMA.QUERY_HISTORY_BY_WAREHOUSE(WAREHOUSE_NAME => 'BANKING_WH', RESULT_LIMIT => 10000))
                 WHERE START_TIME >= '${t0}'::TIMESTAMP_LTZ`)[0]
  console.log(`  BANKING_WH: ${q.N} queries, queued for load avg ${q.AVG_Q} s / max ${q.MAX_Q} s, median query ${q.MED_S} s`)

  // isolation: each attendee's objects are in their own database, nothing new in the shared schemas
  const iso = sql(`SELECT USER_NAME, COUNT(*) AS N, COUNT_IF(NOT STARTSWITH(OBJECT_NAME, '"LAB_' || USER_NAME || '"')) AS ELSEWHERE
                   FROM BANKING_HOL.LAB.CATCHUP_OBJECTS WHERE CREATED_AT >= '${t0}'::TIMESTAMP_LTZ AND STARTSWITH(USER_NAME, 'LOADTEST_') GROUP BY USER_NAME ORDER BY 1`)
  const leaks = iso.filter((r) => Number(r.ELSEWHERE) > 0)
  console.log(`  isolation: ${iso.length} attendees recorded objects, ${leaks.length} with objects outside their own database`)
  for (const r of leaks) console.log(`    ${r.USER_NAME}: ${r.ELSEWHERE} of ${r.N} elsewhere`)
  const shared = sql(`SELECT COUNT(*) AS N FROM BANKING_HOL.INFORMATION_SCHEMA.TABLES WHERE CREATED >= '${t0}'::TIMESTAMP_LTZ
                      AND TABLE_SCHEMA IN ('ANALYTICS','AGENTS','APPS','GOVERNANCE','ML','REALTIME','SEARCH_LAB','SPARK_LAB')`)[0]
  console.log(`  shared BANKING_HOL build schemas: ${shared.N} tables/views created during the run (expect 0)`)
} finally {
  sql(prevMode
    ? `DELETE FROM BANKING_HOL.LAB.SETUP_CONFIG WHERE KEY = 'LAB_MODE'; INSERT INTO BANKING_HOL.LAB.SETUP_CONFIG (KEY, VALUE) VALUES ('LAB_MODE', '${prevMode}')`
    : "DELETE FROM BANKING_HOL.LAB.SETUP_CONFIG WHERE KEY = 'LAB_MODE'")
  console.log(`${now()} lab mode restored to ${prevMode ?? "unset"}`)
  if (args.includes("--cleanup")) cleanup()
}
