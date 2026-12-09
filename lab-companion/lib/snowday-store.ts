// Server-only: Snowdays, quizzes and helpers' tests (setup/22_snowday.sql). The app writes as HOL_ADMIN; the API
// routes decide who may do what from the caller (facilitator, helper or attendee).
import { querySnowflake } from "@/lib/snowflake"
import type { QuizSpec, Score, SnowdaySpec } from "@/lib/snowday"

const SNOWDAYS = "BANKING_HOL.CONTENT.SNOWDAYS"
const QUIZZES = "BANKING_HOL.CONTENT.QUIZZES"
const LAB = "BANKING_HOL.LAB"

export type SnowdayStatus = "DRAFT" | "TESTING" | "PUBLISHED" | "RETIRED"
export type SnowdayRow = { id: string; version: number; spec: SnowdaySpec; status: SnowdayStatus; note: string | null; createdBy: string | null; createdAt: string }

const row = (r: Record<string, any>): SnowdayRow => ({
  id: String(r.SNOWDAY_ID), version: Number(r.VERSION), spec: JSON.parse(String(r.SPEC)), status: String(r.STATUS) as SnowdayStatus,
  note: r.NOTE ?? null, createdBy: r.CREATED_BY ?? null, createdAt: String(r.CREATED_AT),
})
const SELECT = `SNOWDAY_ID, VERSION, SPEC::VARCHAR AS SPEC, STATUS, NOTE, CREATED_BY, CREATED_AT::VARCHAR AS CREATED_AT`

/** The newest version of every Snowday. */
export async function listSnowdays(): Promise<SnowdayRow[]> {
  const rows = await querySnowflake(`SELECT ${SELECT} FROM ${SNOWDAYS} QUALIFY ROW_NUMBER() OVER (PARTITION BY SNOWDAY_ID ORDER BY VERSION DESC) = 1 ORDER BY CREATED_AT DESC`).catch(() => [])
  return rows.map(row)
}

export async function getSnowday(id: string): Promise<SnowdayRow | null> {
  const [r] = await querySnowflake(`SELECT ${SELECT} FROM ${SNOWDAYS} WHERE SNOWDAY_ID = ? ORDER BY VERSION DESC LIMIT 1`, { binds: [id] })
  return r ? row(r) : null
}

/** The published Snowday, if any (the newest version of a Snowday whose newest version is PUBLISHED). */
export async function publishedSnowday(): Promise<SnowdayRow | null> {
  return (await listSnowdays()).find((s) => s.status === "PUBLISHED") ?? null
}

export async function history(id: string): Promise<{ version: number; status: string; note: string | null; createdBy: string | null; createdAt: string }[]> {
  const rows = await querySnowflake(`SELECT VERSION, STATUS, NOTE, CREATED_BY, CREATED_AT::VARCHAR AS CREATED_AT FROM ${SNOWDAYS} WHERE SNOWDAY_ID = ? ORDER BY VERSION DESC LIMIT 15`, { binds: [id] })
  return rows.map((r) => ({ version: Number(r.VERSION), status: String(r.STATUS), note: r.NOTE ?? null, createdBy: r.CREATED_BY ?? null, createdAt: String(r.CREATED_AT) }))
}

/** Saves a new version. A new Snowday gets an id. */
export async function saveSnowday(id: string | null, spec: SnowdaySpec, status: SnowdayStatus, note: string, by: string): Promise<{ id: string; version: number }> {
  const sid = id ?? String((await querySnowflake("SELECT UUID_STRING() AS ID"))[0].ID)
  await querySnowflake(
    `INSERT INTO ${SNOWDAYS} (SNOWDAY_ID, VERSION, SPEC, STATUS, NOTE, CREATED_BY)
     SELECT ?, COALESCE(MAX(VERSION), 0) + 1, PARSE_JSON(?), ?, ?, ? FROM ${SNOWDAYS} WHERE SNOWDAY_ID = ?`,
    { binds: [sid, JSON.stringify(spec), status, note.slice(0, 500), by, sid] },
  )
  const [v] = await querySnowflake(`SELECT MAX(VERSION) AS V FROM ${SNOWDAYS} WHERE SNOWDAY_ID = ?`, { binds: [sid] })
  return { id: sid, version: Number(v.V) }
}

/** Removes the newest version. Returns false when there is nothing to undo. */
export async function undoSnowday(id: string): Promise<boolean> {
  const [r] = await querySnowflake(`SELECT MAX(VERSION) AS V, COUNT(*) AS N FROM ${SNOWDAYS} WHERE SNOWDAY_ID = ?`, { binds: [id] })
  if (!r || Number(r.N) < 2) return false
  await querySnowflake(`DELETE FROM ${SNOWDAYS} WHERE SNOWDAY_ID = ? AND VERSION = ?`, { binds: [id, Number(r.V)] })
  return true
}

/** Any other published Snowday goes back to draft, so at most one is published. */
export async function retireOthers(keep: string, by: string): Promise<void> {
  for (const s of await listSnowdays()) {
    if (s.id !== keep && s.status === "PUBLISHED") await saveSnowday(s.id, s.spec, "DRAFT", "Unpublished: another Snowday was published", by)
  }
}

// ---------- quizzes ----------

export type QuizRow = { id: string; quiz: QuizSpec; approved: boolean }

export async function getQuiz(id: string): Promise<QuizRow | null> {
  const [r] = await querySnowflake(`SELECT QUIZ_ID, SPEC::VARCHAR AS SPEC, APPROVED FROM ${QUIZZES} WHERE QUIZ_ID = ?`, { binds: [id] })
  return r ? { id: String(r.QUIZ_ID), quiz: JSON.parse(String(r.SPEC)), approved: r.APPROVED === true || r.APPROVED === "true" } : null
}

export async function getQuizzes(ids: string[]): Promise<QuizRow[]> {
  if (!ids.length) return []
  const rows = await querySnowflake(
    `SELECT QUIZ_ID, SPEC::VARCHAR AS SPEC, APPROVED FROM ${QUIZZES} WHERE ARRAY_CONTAINS(QUIZ_ID::VARIANT, PARSE_JSON(?))`,
    { binds: [JSON.stringify(ids.slice(0, 50))] },
  ).catch(() => [])
  return rows.map((r) => ({ id: String(r.QUIZ_ID), quiz: JSON.parse(String(r.SPEC)), approved: r.APPROVED === true || r.APPROVED === "true" }))
}

/** Saves a quiz; any edit clears its approval, so attendees only ever see what a facilitator approved. */
export async function saveQuiz(id: string | null, quiz: QuizSpec, approved: boolean, by: string): Promise<string> {
  const qid = id ?? String((await querySnowflake("SELECT UUID_STRING() AS ID"))[0].ID)
  await querySnowflake(
    `MERGE INTO ${QUIZZES} t USING (SELECT ? AS ID, PARSE_JSON(?) AS S, ?::BOOLEAN AS A, ? AS B) s ON t.QUIZ_ID = s.ID
     WHEN MATCHED THEN UPDATE SET SPEC = s.S, APPROVED = s.A, CREATED_BY = s.B, UPDATED_AT = CURRENT_TIMESTAMP()
     WHEN NOT MATCHED THEN INSERT (QUIZ_ID, SPEC, APPROVED, CREATED_BY) VALUES (s.ID, s.S, s.A, s.B)`,
    { binds: [qid, JSON.stringify(quiz), approved, by] },
  )
  return qid
}

export type Run = { runId: string; quizId: string; status: "OPEN" | "CLOSED"; startedAt: string }

export async function openRun(): Promise<Run | null> {
  const [r] = await querySnowflake(`SELECT RUN_ID, QUIZ_ID, STATUS, STARTED_AT::VARCHAR AS AT FROM ${LAB}.QUIZ_RUNS WHERE STATUS = 'OPEN' ORDER BY STARTED_AT DESC LIMIT 1`).catch(() => [])
  return r ? { runId: String(r.RUN_ID), quizId: String(r.QUIZ_ID), status: "OPEN", startedAt: String(r.AT) } : null
}

export async function getRun(runId: string): Promise<Run | null> {
  const [r] = await querySnowflake(`SELECT RUN_ID, QUIZ_ID, STATUS, STARTED_AT::VARCHAR AS AT FROM ${LAB}.QUIZ_RUNS WHERE RUN_ID = ?`, { binds: [runId] })
  return r ? { runId: String(r.RUN_ID), quizId: String(r.QUIZ_ID), status: String(r.STATUS) as Run["status"], startedAt: String(r.AT) } : null
}

/** Starts a run (closing any open one, so only one quiz is live at a time). */
export async function startRun(quizId: string, by: string): Promise<string> {
  await querySnowflake(`UPDATE ${LAB}.QUIZ_RUNS SET STATUS = 'CLOSED', CLOSED_AT = CURRENT_TIMESTAMP() WHERE STATUS = 'OPEN'`)
  const id = String((await querySnowflake("SELECT UUID_STRING() AS ID"))[0].ID)
  await querySnowflake(`INSERT INTO ${LAB}.QUIZ_RUNS (RUN_ID, QUIZ_ID, STATUS, STARTED_BY) VALUES (?, ?, 'OPEN', ?)`, { binds: [id, quizId, by] })
  return id
}

export async function closeRun(runId: string): Promise<void> {
  await querySnowflake(`UPDATE ${LAB}.QUIZ_RUNS SET STATUS = 'CLOSED', CLOSED_AT = CURRENT_TIMESTAMP() WHERE RUN_ID = ?`, { binds: [runId] })
}

/** One answer per attendee per question: a second answer is ignored. Returns whether this one counted. */
export async function answer(runId: string, user: string, question: number, choice: number, correct: boolean, ms: number): Promise<boolean> {
  const [r] = await querySnowflake(
    `INSERT INTO ${LAB}.QUIZ_ANSWERS (RUN_ID, USER_NAME, QUESTION, CHOICE, CORRECT, MS)
     SELECT ?, ?, ?, ?, ?, ? WHERE NOT EXISTS (SELECT 1 FROM ${LAB}.QUIZ_ANSWERS WHERE RUN_ID = ? AND USER_NAME = ? AND QUESTION = ?)`,
    { binds: [runId, user, question, choice, correct, Math.max(0, Math.min(600_000, Math.round(ms))), runId, user, question] },
  )
  return Number(r?.["number of rows inserted"] ?? 1) > 0
}

export async function myAnswers(runId: string, user: string): Promise<{ question: number; choice: number; correct: boolean }[]> {
  const rows = await querySnowflake(`SELECT QUESTION, CHOICE, CORRECT FROM ${LAB}.QUIZ_ANSWERS WHERE RUN_ID = ? AND USER_NAME = ? ORDER BY QUESTION`, { binds: [runId, user] })
  return rows.map((r) => ({ question: Number(r.QUESTION), choice: Number(r.CHOICE), correct: r.CORRECT === true || r.CORRECT === "true" }))
}

/** Scores with first names only (from the attendee list or profiles), never emails. */
export async function scores(runId: string): Promise<{ scores: Score[]; answered: number }> {
  const rows = await querySnowflake(
    `SELECT q.USER_NAME AS U, COALESCE(NULLIF(p.FIRST_NAME, ''), NULLIF(a.FIRST_NAME, ''), q.USER_NAME) AS N,
            COUNT_IF(q.CORRECT) AS C, SUM(q.MS) AS MS
       FROM ${LAB}.QUIZ_ANSWERS q
       LEFT JOIN ${LAB}.ATTENDEES a ON a.USER_NAME = q.USER_NAME
       LEFT JOIN ${LAB}.PEOPLE p ON p.USER_NAME = q.USER_NAME
      WHERE q.RUN_ID = ? GROUP BY 1, 2`,
    { binds: [runId] },
  )
  return {
    scores: rows.map((r) => ({ user: String(r.U), name: String(r.N).replace(/^Spare$/i, String(r.U)), correct: Number(r.C), ms: Number(r.MS) })),
    answered: rows.length,
  }
}

// ---------- helpers' tests ----------

export type TestRow = { blockKey: string; user: string; result: "OK" | "ISSUE"; note: string | null; at: string }

export async function recordTest(id: string, version: number, blockKey: string, user: string, result: "OK" | "ISSUE", note: string): Promise<void> {
  await querySnowflake(
    `INSERT INTO ${LAB}.SNOWDAY_TESTS (SNOWDAY_ID, VERSION, BLOCK_KEY, USER_NAME, RESULT, NOTE) VALUES (?, ?, ?, ?, ?, ?)`,
    { binds: [id, version, blockKey, user, result, note.slice(0, 500) || null] },
  )
}

/** Each tester's latest result per block. */
export async function testResults(id: string): Promise<TestRow[]> {
  const rows = await querySnowflake(
    `SELECT BLOCK_KEY, USER_NAME, RESULT, NOTE, AT::VARCHAR AS AT FROM ${LAB}.SNOWDAY_TESTS WHERE SNOWDAY_ID = ?
     QUALIFY ROW_NUMBER() OVER (PARTITION BY BLOCK_KEY, USER_NAME ORDER BY AT DESC) = 1 ORDER BY AT DESC`,
    { binds: [id] },
  ).catch(() => [])
  return rows.map((r) => ({ blockKey: String(r.BLOCK_KEY), user: String(r.USER_NAME), result: String(r.RESULT) as TestRow["result"], note: r.NOTE ?? null, at: String(r.AT) }))
}
