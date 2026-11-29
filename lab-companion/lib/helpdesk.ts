// Server-only: the helper console (setup/17_multi_user.sql). Where attendees are, messages between
// helpers and attendees, and raise-hand requests. Every write is keyed by the caller's own user name
// (lib/lab.ts currentUser), so an attendee can only act as themselves.
import { querySnowflake } from "@/lib/snowflake"

const LAB = "BANKING_HOL.LAB"
/** TO_USER for an attendee's reply: every helper sees it. */
export const HELPERS = "@HELPERS"

export async function recordPresence(user: string, p: { path: string; module?: string | null; step?: number | null; title?: string | null }) {
  await querySnowflake(
    `MERGE INTO ${LAB}.PRESENCE t
     USING (SELECT ? AS USER_NAME, ? AS PATH, ? AS MODULE_CODE, ?::INTEGER AS STEP_INDEX, ? AS STEP_TITLE) s
     ON t.USER_NAME = s.USER_NAME
     WHEN MATCHED THEN UPDATE SET
       STEP_SINCE = IFF(EQUAL_NULL(t.MODULE_CODE, s.MODULE_CODE) AND EQUAL_NULL(t.STEP_INDEX, s.STEP_INDEX), t.STEP_SINCE, CURRENT_TIMESTAMP()),
       PATH = s.PATH, MODULE_CODE = s.MODULE_CODE, STEP_INDEX = s.STEP_INDEX, STEP_TITLE = s.STEP_TITLE, LAST_ACTIVE = CURRENT_TIMESTAMP()
     WHEN NOT MATCHED THEN INSERT (USER_NAME, PATH, MODULE_CODE, STEP_INDEX, STEP_TITLE, LAST_ACTIVE, STEP_SINCE)
       VALUES (s.USER_NAME, s.PATH, s.MODULE_CODE, s.STEP_INDEX, s.STEP_TITLE, CURRENT_TIMESTAMP(), CURRENT_TIMESTAMP())`,
    { binds: [user, p.path.slice(0, 300), p.module ?? null, p.step ?? null, (p.title ?? "").slice(0, 300) || null] },
  )
}

export type RosterRow = {
  USER_NAME: string; FIRST_NAME: string | null; LAST_NAME: string | null; EMAIL: string | null; TEAM: string | null
  LAB_DB: string | null; STATUS: string | null; IS_HELPER: boolean | null
  PATH: string | null; MODULE_CODE: string | null; STEP_INDEX: number | null; STEP_TITLE: string | null
  LAST_ACTIVE: string | null; STEP_MINUTES: number | null; IDLE_MINUTES: number | null
  CHECKS_PASSED: number; CHECKS_FAILED: number; LAST_FAILED: string | null; OPEN_HELP: number
}

/** Everyone in the lab: added attendees (multi-user) plus anyone who has used the app. */
export async function roster(): Promise<RosterRow[]> {
  return (await querySnowflake(
    `WITH people AS (
       SELECT USER_NAME FROM ${LAB}.ATTENDEES UNION SELECT USER_NAME FROM ${LAB}.PRESENCE
       UNION SELECT USER_NAME FROM ${LAB}.LAB_PROGRESS
     ), latest AS (
       SELECT USER_NAME, CHECK_ID, PASSED FROM ${LAB}.LAB_PROGRESS
       QUALIFY ROW_NUMBER() OVER (PARTITION BY USER_NAME, CHECK_ID ORDER BY CHECKED_AT DESC) = 1
     ), checks AS (
       SELECT USER_NAME, COUNT_IF(PASSED) AS CHECKS_PASSED, COUNT_IF(NOT PASSED) AS CHECKS_FAILED,
              MAX(IFF(NOT PASSED, CHECK_ID, NULL)) AS LAST_FAILED
       FROM latest GROUP BY USER_NAME
     ), help AS (
       SELECT USER_NAME, COUNT(*) AS OPEN_HELP FROM ${LAB}.HELP_REQUESTS WHERE STATUS <> 'RESOLVED' GROUP BY USER_NAME
     )
     SELECT p.USER_NAME, a.FIRST_NAME, a.LAST_NAME, a.EMAIL, a.TEAM, a.LAB_DB, a.STATUS, a.IS_HELPER,
            pr.PATH, pr.MODULE_CODE, pr.STEP_INDEX, pr.STEP_TITLE, pr.LAST_ACTIVE::VARCHAR AS LAST_ACTIVE,
            DATEDIFF('minute', pr.STEP_SINCE, CURRENT_TIMESTAMP()) AS STEP_MINUTES,
            DATEDIFF('minute', pr.LAST_ACTIVE, CURRENT_TIMESTAMP()) AS IDLE_MINUTES,
            COALESCE(c.CHECKS_PASSED, 0) AS CHECKS_PASSED, COALESCE(c.CHECKS_FAILED, 0) AS CHECKS_FAILED, c.LAST_FAILED,
            COALESCE(h.OPEN_HELP, 0) AS OPEN_HELP
     FROM people p
     LEFT JOIN ${LAB}.ATTENDEES a ON a.USER_NAME = p.USER_NAME
     LEFT JOIN ${LAB}.PRESENCE pr ON pr.USER_NAME = p.USER_NAME
     LEFT JOIN checks c ON c.USER_NAME = p.USER_NAME
     LEFT JOIN help h ON h.USER_NAME = p.USER_NAME
     WHERE NOT COALESCE(a.IS_HELPER, FALSE)   -- helpers run the console, they aren't in the roster
     ORDER BY COALESCE(h.OPEN_HELP, 0) DESC, a.TEAM NULLS LAST, p.USER_NAME`,
  )) as RosterRow[]
}

/** One attendee, for the console's detail view: checks, Fast-forwards and what they ran recently. */
export async function attendeeDetail(user: string) {
  const [checks, catchups, queries, help] = await Promise.all([
    querySnowflake(
      `SELECT MODULE_CODE, CHECK_ID, PASSED, DETAIL, CHECKED_AT::VARCHAR AS CHECKED_AT FROM ${LAB}.LAB_PROGRESS WHERE USER_NAME = ?
       QUALIFY ROW_NUMBER() OVER (PARTITION BY CHECK_ID ORDER BY CHECKED_AT DESC) = 1 ORDER BY CHECKED_AT DESC LIMIT 60`,
      { binds: [user] },
    ),
    querySnowflake(
      `SELECT CATCHUP, STATUS, STEP_NAME, ERROR_MESSAGE, STARTED_AT::VARCHAR AS STARTED_AT FROM ${LAB}.CATCHUP_LOG WHERE USER_NAME = ?
       ORDER BY STARTED_AT DESC LIMIT 10`,
      { binds: [user] },
    ),
    // as the app, with the user-name bind: a caller's-rights session only sees the app's own queries
    querySnowflake(
      `SELECT START_TIME::VARCHAR AS START_TIME, EXECUTION_STATUS, ERROR_MESSAGE, LEFT(QUERY_TEXT, 400) AS QUERY_TEXT
       FROM TABLE(BANKING_HOL.INFORMATION_SCHEMA.QUERY_HISTORY_BY_USER(USER_NAME => ?, RESULT_LIMIT => 200))
       WHERE START_TIME > DATEADD('hour', -4, CURRENT_TIMESTAMP()) AND QUERY_TYPE NOT IN ('SHOW', 'DESCRIBE', 'USE')
       ORDER BY START_TIME DESC LIMIT 15`,
      { binds: [user] },
    ).catch(() => []),
    querySnowflake(
      `SELECT REQUEST_ID, MODULE_CODE, STEP_INDEX, NOTE, STATUS, CLAIMED_BY, CREATED_AT::VARCHAR AS CREATED_AT FROM ${LAB}.HELP_REQUESTS
       WHERE USER_NAME = ? ORDER BY CREATED_AT DESC LIMIT 10`,
      { binds: [user] },
    ),
  ])
  return { checks, catchups, queries, help }
}

export type Message = { MESSAGE_ID: string; FROM_USER: string; TO_USER: string | null; BODY: string; SENT_AT: string; READ: boolean }

/** An attendee's messages: sent to them, to everyone, or by them. */
export async function messagesFor(user: string): Promise<Message[]> {
  return (await querySnowflake(
    `SELECT m.MESSAGE_ID, m.FROM_USER, m.TO_USER, m.BODY, m.SENT_AT::VARCHAR AS SENT_AT,
            (r.MESSAGE_ID IS NOT NULL OR m.FROM_USER = ?) AS READ
     FROM ${LAB}.MESSAGES m
     LEFT JOIN (SELECT DISTINCT MESSAGE_ID FROM ${LAB}.MESSAGE_READS WHERE USER_NAME = ?) r ON r.MESSAGE_ID = m.MESSAGE_ID
     WHERE (m.TO_USER = ? OR m.TO_USER IS NULL OR m.FROM_USER = ?) AND m.SENT_AT > DATEADD('day', -2, CURRENT_TIMESTAMP())
     ORDER BY m.SENT_AT DESC LIMIT 50`,
    { binds: [user, user, user, user] },
  )) as Message[]
}

/** What helpers see: everything (replies to helpers included), newest first. */
export async function allMessages(): Promise<Message[]> {
  return (await querySnowflake(
    `SELECT MESSAGE_ID, FROM_USER, TO_USER, BODY, SENT_AT::VARCHAR AS SENT_AT, TRUE AS READ FROM ${LAB}.MESSAGES
     WHERE SENT_AT > DATEADD('day', -2, CURRENT_TIMESTAMP()) ORDER BY SENT_AT DESC LIMIT 200`,
  )) as Message[]
}

export async function sendMessage(from: string, to: string | null, body: string) {
  await querySnowflake(`INSERT INTO ${LAB}.MESSAGES (FROM_USER, TO_USER, BODY) VALUES (?, ?, ?)`, { binds: [from, to, body.slice(0, 2000)] })
}

export async function markRead(user: string, ids: string[]) {
  if (!ids.length) return
  await querySnowflake(
    `INSERT INTO ${LAB}.MESSAGE_READS (MESSAGE_ID, USER_NAME) SELECT VALUE::VARCHAR, ? FROM TABLE(FLATTEN(PARSE_JSON(?)))`,
    { binds: [user, JSON.stringify(ids.slice(0, 100))] },
  )
}

export async function raiseHand(user: string, module: string | null, step: number | null, note: string) {
  // one open request per attendee: a second press updates the note
  const [open] = await querySnowflake(`SELECT REQUEST_ID FROM ${LAB}.HELP_REQUESTS WHERE USER_NAME = ? AND STATUS <> 'RESOLVED' LIMIT 1`, { binds: [user] })
  if (open?.REQUEST_ID) {
    await querySnowflake(`UPDATE ${LAB}.HELP_REQUESTS SET NOTE = ?, MODULE_CODE = ?, STEP_INDEX = ? WHERE REQUEST_ID = ?`, { binds: [note.slice(0, 1000), module, step, open.REQUEST_ID] })
    return
  }
  await querySnowflake(`INSERT INTO ${LAB}.HELP_REQUESTS (USER_NAME, MODULE_CODE, STEP_INDEX, NOTE) VALUES (?, ?, ?, ?)`, { binds: [user, module, step, note.slice(0, 1000)] })
}

export async function myHelp(user: string) {
  const [row] = await querySnowflake(
    `SELECT REQUEST_ID, STATUS, CLAIMED_BY FROM ${LAB}.HELP_REQUESTS WHERE USER_NAME = ? AND STATUS <> 'RESOLVED' ORDER BY CREATED_AT DESC LIMIT 1`,
    { binds: [user] },
  )
  return row ?? null
}

export async function cancelHelp(user: string) {
  await querySnowflake(`UPDATE ${LAB}.HELP_REQUESTS SET STATUS = 'RESOLVED', RESOLVED_AT = CURRENT_TIMESTAMP() WHERE USER_NAME = ? AND STATUS <> 'RESOLVED'`, { binds: [user] })
}

export async function helpQueue() {
  return querySnowflake(
    `SELECT REQUEST_ID, USER_NAME, MODULE_CODE, STEP_INDEX, NOTE, STATUS, CLAIMED_BY,
            CREATED_AT::VARCHAR AS CREATED_AT, DATEDIFF('minute', CREATED_AT, CURRENT_TIMESTAMP()) AS WAITING_MINUTES
     FROM ${LAB}.HELP_REQUESTS WHERE STATUS <> 'RESOLVED' OR RESOLVED_AT > DATEADD('hour', -1, CURRENT_TIMESTAMP())
     ORDER BY STATUS = 'RESOLVED', CREATED_AT`,
  )
}

export async function updateHelp(id: string, action: "CLAIM" | "RESOLVE", helper: string) {
  if (action === "CLAIM") {
    await querySnowflake(`UPDATE ${LAB}.HELP_REQUESTS SET STATUS = 'CLAIMED', CLAIMED_BY = ?, CLAIMED_AT = CURRENT_TIMESTAMP() WHERE REQUEST_ID = ?`, { binds: [helper, id] })
  } else {
    await querySnowflake(`UPDATE ${LAB}.HELP_REQUESTS SET STATUS = 'RESOLVED', RESOLVED_AT = CURRENT_TIMESTAMP() WHERE REQUEST_ID = ?`, { binds: [id] })
  }
}
