// Server-only: the onboarding wizard's facts and records (setup/21_onboarding.sql). The app writes as HOL_ADMIN;
// only facilitators reach these functions (app/api/onboarding/route.ts checks).
import { querySnowflake } from "@/lib/snowflake"
import { callVariant, getLabMode } from "@/lib/lab-mode"
import { STEP_IDS, type JobBatch, type OnboardingFacts, type StepId, type StoredStep } from "@/lib/onboarding"

const LAB = "BANKING_HOL.LAB"

export async function loadFacts(user: string): Promise<OnboardingFacts> {
  const u = user.toUpperCase()
  const [mode, own, config, counts, job, snow, room] = await Promise.all([
    getLabMode(),
    querySnowflake(`SELECT LAB_DB FROM ${LAB}.FACILITATOR_LABS WHERE USER_NAME = ?`, { binds: [u] }).catch(() => []),
    querySnowflake(`SELECT MAX(VALUE) AS V FROM ${LAB}.SETUP_CONFIG WHERE KEY = 'SHORT_URL'`).catch(() => []),
    querySnowflake(
      `SELECT COUNT_IF(STATUS = 'ACTIVE' AND NOT COALESCE(IS_HELPER, FALSE)) AS A, COUNT_IF(STATUS = 'ACTIVE' AND IS_HELPER) AS H FROM ${LAB}.ATTENDEES`,
    ).catch(() => []),
    openJob(),
    querySnowflake(
      `SELECT MAX(CASE STATUS WHEN 'PUBLISHED' THEN 3 WHEN 'TESTING' THEN 2 WHEN 'DRAFT' THEN 1 ELSE 0 END) AS S
         FROM (SELECT STATUS FROM BANKING_HOL.CONTENT.SNOWDAYS QUALIFY ROW_NUMBER() OVER (PARTITION BY SNOWDAY_ID ORDER BY VERSION DESC) = 1)`,
    ).catch(() => []),
    // the room password: only whether it is on, never the password
    callVariant("CALL BANKING_HOL.LAB.ROOM_PASSWORD('STATUS', '')", []).catch(() => null),
  ])
  return {
    user: u,
    registered: !!own[0]?.LAB_DB,
    labDb: own[0]?.LAB_DB ? String(own[0].LAB_DB) : null,
    mode,
    shortUrl: config[0]?.V ? String(config[0].V) : null,
    attendees: Number(counts[0]?.A ?? 0),
    helpers: Number(counts[0]?.H ?? 0),
    roomPassword: room?.enabled === true,
    openJob: job && (job.failed || job.pending) ? job : null,
    snowday: (([null, "DRAFT", "TESTING", "PUBLISHED"] as const)[Number(snow[0]?.S ?? 0)] ?? null),
  }
}

export async function loadStored(): Promise<Partial<Record<StepId, StoredStep>>> {
  const rows = await querySnowflake(`SELECT STEP_ID, STATUS, DETAIL::VARCHAR AS DETAIL, UPDATED_AT::VARCHAR AS AT FROM ${LAB}.ONBOARDING_STATE`).catch(() => [])
  const out: Partial<Record<StepId, StoredStep>> = {}
  for (const r of rows) {
    const id = String(r.STEP_ID) as StepId
    if (!STEP_IDS.includes(id)) continue
    out[id] = { status: String(r.STATUS), detail: r.DETAIL ? JSON.parse(String(r.DETAIL)) : null, updatedAt: r.AT ? String(r.AT) : null }
  }
  return out
}

export async function setStep(step: StepId, status: string, detail: Record<string, unknown> | null, by: string): Promise<void> {
  await querySnowflake(
    `MERGE INTO ${LAB}.ONBOARDING_STATE t USING (SELECT ? AS S, ? AS ST, PARSE_JSON(?) AS D, ? AS B) s ON t.STEP_ID = s.S
     WHEN MATCHED THEN UPDATE SET STATUS = s.ST, DETAIL = s.D, UPDATED_BY = s.B, UPDATED_AT = CURRENT_TIMESTAMP()
     WHEN NOT MATCHED THEN INSERT (STEP_ID, STATUS, DETAIL, UPDATED_BY) VALUES (s.S, s.ST, s.D, s.B)`,
    { binds: [step, status, JSON.stringify(detail ?? {}), by] },
  )
}

export async function register(user: string): Promise<any> {
  return callVariant("CALL BANKING_HOL.LAB.REGISTER_FACILITATOR(?)", [user.toUpperCase()])
}

/** The newest job and how its batches stand. */
async function openJob(): Promise<OnboardingFacts["openJob"]> {
  const rows = await querySnowflake(
    `SELECT j.JOB_ID, COUNT(*) AS T, COUNT_IF(j.STATUS = 'DONE') AS D, COUNT_IF(j.STATUS = 'FAILED') AS F,
            COALESCE(BOOLOR_AGG(j.BACKGROUND), FALSE) AS BG
       FROM ${LAB}.PROVISION_JOBS j
      WHERE j.JOB_ID = (SELECT MAX_BY(JOB_ID, CREATED_AT) FROM ${LAB}.PROVISION_JOBS) GROUP BY j.JOB_ID`,
  ).catch(() => [])
  const r = rows[0]
  if (!r) return null
  const total = Number(r.T), done = Number(r.D), failed = Number(r.F)
  return { jobId: String(r.JOB_ID), total, done, failed, pending: total - done - failed, background: r.BG === true || r.BG === "true" }
}

/** A job's batches. `busy`: RUNNING and touched in the last 10 minutes, so its procedure call is probably still
 *  going (the browser's request may have been cut off while Snowflake carried on). */
export async function jobBatches(jobId: string): Promise<JobBatch[]> {
  const rows = await querySnowflake(
    `SELECT BATCH_NO, USERNAMES::VARCHAR AS U, STATUS, ERROR, MADE,
            STATUS = 'RUNNING' AND UPDATED_AT > DATEADD('minute', -10, CURRENT_TIMESTAMP()) AS BUSY
       FROM ${LAB}.PROVISION_JOBS WHERE JOB_ID = ? ORDER BY BATCH_NO`,
    { binds: [jobId] },
  )
  return rows.map((r) => ({
    batchNo: Number(r.BATCH_NO), usernames: JSON.parse(String(r.U ?? "[]")), status: String(r.STATUS) as JobBatch["status"],
    error: r.ERROR ?? null, made: Number(r.MADE ?? 0), busy: r.BUSY === true || r.BUSY === "true",
  }))
}

/** Records a new job's batches before any runs, so a closed tab can carry on from the list. */
export async function startJob(groups: string[][], by: string, background = false): Promise<string> {
  const [row] = await querySnowflake("SELECT UUID_STRING() AS ID")
  const id = String(row.ID)
  await querySnowflake(
    `INSERT INTO ${LAB}.PROVISION_JOBS (JOB_ID, BATCH_NO, USERNAMES, STATUS, CREATED_BY, BACKGROUND)
     SELECT ?, VALUE:n::NUMBER, VALUE:u::ARRAY, 'PENDING', ?, ? FROM TABLE(FLATTEN(PARSE_JSON(?)))`,
    { binds: [id, by, background, JSON.stringify(groups.map((u, n) => ({ n: n + 1, u })))] },
  )
  return id
}

export async function markBatch(jobId: string, batchNo: number, status: JobBatch["status"], made: number, error: string | null): Promise<void> {
  await querySnowflake(
    `UPDATE ${LAB}.PROVISION_JOBS SET STATUS = ?, MADE = ?, ERROR = ?, UPDATED_AT = CURRENT_TIMESTAMP() WHERE JOB_ID = ? AND BATCH_NO = ?`,
    { binds: [status, made, error ? error.slice(0, 500) : null, jobId, batchNo] },
  )
}

/** Runs task PROVISION_RUNNER (setup/21), unless it is running already: it makes every waiting batch. */
export async function startBackground(): Promise<void> {
  await callVariant("CALL BANKING_HOL.LAB.START_BACKGROUND_JOB()", [])
}

/** A job's failed batches wait again, for the next background run. */
export async function retryFailed(jobId: string): Promise<void> {
  await querySnowflake(`UPDATE ${LAB}.PROVISION_JOBS SET STATUS = 'PENDING', ERROR = NULL, UPDATED_AT = CURRENT_TIMESTAMP() WHERE JOB_ID = ? AND STATUS = 'FAILED' AND BACKGROUND`, { binds: [jobId] })
}
