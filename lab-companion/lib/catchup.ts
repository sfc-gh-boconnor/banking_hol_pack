// Server-only: the "Fast-forward" button and the module reset. Fast-forward starts the task
// LAB.RUN_CATCHUP_TASK (setup/11b_catchup_runner.sql) as the app's own role, HOL_ADMIN. The task runs
// each catch-up script, which builds as HOL_PARTICIPANT, logs to LAB.CATCHUP_LOG and records what it
// built in LAB.CATCHUP_OBJECTS. The app's restricted caller's rights session can't run the scripts
// itself: it can't reach the Cortex AI functions in the shared SNOWFLAKE database.
import { querySnowflake } from "@/lib/snowflake"
import { currentUser } from "@/lib/lab"
import { getCatchups } from "@/lib/live-content"
import { getLabMode } from "@/lib/lab-mode"
import { userKey } from "@/lib/lab-scope"

const LOG = "BANKING_HOL.LAB.CATCHUP_LOG"
const OBJECTS = "BANKING_HOL.LAB.CATCHUP_OBJECTS"

/** A catch-up's script name (setup/catchup/<name>.sql). The runner (RUN_CATCHUP) only accepts its own list. */
export type CatchupName = string

/** The catch-ups the lab content names: the only names that reach SQL from the app. */
export async function catchupNames(): Promise<string[]> {
  return (await getCatchups()).map((c) => c.id)
}

export async function isKnownCatchup(n: unknown): Promise<boolean> {
  return typeof n === "string" && (await catchupNames()).includes(n)
}

export type CatchupRun = { CATCHUP: string; STATUS: "RUNNING" | "DONE" | "FAILED" | "RESET"; STARTED_AT: string; FINISHED_AT: string | null; ERROR_MESSAGE: string | null; STEP_NO: number | null; STEP_TOTAL: number | null; STEP_NAME: string | null; ELAPSED_S: number }

/** A plausible script name (the content and the runner decide whether it's a real one) */
export function isCatchupName(n: unknown): n is CatchupName {
  return typeof n === "string" && /^[a-z0-9_]+$/.test(n)
}

/** A run still marked RUNNING after 30 minutes is treated as dead. */
const STALE_MINUTES = 30

/** The attendee's latest run of each catch-up. */
export async function latestRuns(user: string): Promise<CatchupRun[]> {
  return (await querySnowflake(
    `SELECT CATCHUP, IFF(STATUS = 'RUNNING' AND STARTED_AT < DATEADD('minute', -${STALE_MINUTES}, CURRENT_TIMESTAMP()), 'FAILED', STATUS) AS STATUS,
            STARTED_AT::VARCHAR AS STARTED_AT, FINISHED_AT::VARCHAR AS FINISHED_AT, ERROR_MESSAGE,
            STEP_NO, STEP_TOTAL, STEP_NAME, DATEDIFF('second', STARTED_AT, COALESCE(FINISHED_AT, CURRENT_TIMESTAMP())) AS ELAPSED_S
     FROM ${LOG} WHERE USER_NAME = ?
     QUALIFY ROW_NUMBER() OVER (PARTITION BY CATCHUP ORDER BY STARTED_AT DESC) = 1`,
    { binds: [user] },
  )) as CatchupRun[]
}

/** User names go into the task config as JSON inside $$...$$, so refuse anything that could break out of it. */
function safeUser(user: string): string {
  if (!/^[A-Za-z0-9_.@-]+$/.test(user)) throw new Error(`Fast-forward can't run for the user name ${user}.`)
  return user
}

/** Start the catch-ups, in order, for the attendee. Returns once the task has been started. */
export async function startCatchups(names: CatchupName[]): Promise<void> {
  const user = safeUser(await currentUser())
  const known = await catchupNames()
  if (!names.every((n) => known.includes(n))) throw new Error("Unknown catch-up")
  const config = JSON.stringify({ names: names.join(","), user })
  // Multi-user lab: one task can't run for two attendees at once (EXECUTE TASK on a running task is
  // dropped, ALLOW_OVERLAPPING_EXECUTION or not: tested 28 Nov 2026), so each attendee gets their own
  // copy, made the first time they fast-forward. 11b drops the copies when it redefines the task.
  let task = "BANKING_HOL.LAB.RUN_CATCHUP_TASK"
  if ((await getLabMode()) === "MULTI") {
    task = `BANKING_HOL.LAB.RUN_CATCHUP_TASK_${userKey(user)}`
    await querySnowflake(`CREATE TASK IF NOT EXISTS ${task} CLONE BANKING_HOL.LAB.RUN_CATCHUP_TASK`)
  }
  await querySnowflake(`EXECUTE TASK ${task} USING CONFIG = $$${config}$$`)
}

/** The catch-ups that built this module for the attendee, with how many objects each left behind. */
export async function fastForwardsFor(code: string, user: string): Promise<{ catchup: CatchupName; objects: number }[]> {
  const names = (await getCatchups()).filter((c) => c.modules?.includes(code)).map((c) => c.id)
  if (!names.length) return []
  const rows = await querySnowflake(
    `SELECT CATCHUP, COUNT(DISTINCT OBJECT_NAME) AS N FROM ${OBJECTS}
     WHERE USER_NAME = ? AND CATCHUP IN (${names.map(() => "?").join(", ")}) GROUP BY CATCHUP`,
    { binds: [user, ...names] },
  )
  return rows.filter((r) => names.includes(r.CATCHUP) && Number(r.N) > 0).map((r) => ({ catchup: r.CATCHUP as CatchupName, objects: Number(r.N) }))
}

/** List (dryRun) or drop what a catch-up built for the attendee. */
export async function resetCatchup(name: CatchupName, user: string, dryRun: boolean): Promise<string[]> {
  const [row] = await querySnowflake("CALL BANKING_HOL.LAB.RESET_CATCHUP(?, ?, ?)", { binds: [name, user, dryRun] })
  const value = row ? Object.values(row)[0] : null
  const result = typeof value === "string" ? JSON.parse(value) : value
  return Array.isArray(result?.objects) ? result.objects.map(String) : []
}

export { currentUser }
