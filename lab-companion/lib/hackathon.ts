// Server-only: hackathon mode (setup/18_hackathon.sql, 18b_hackathon_mentor.sql, 18c_hackathon_export.sql).
// A person's queries run with their own rights, so the HACK_* views (filtered on CURRENT_USER()) show them
// only their own team. The facilitator's pages run as the app (HOL_ADMIN), after isLabAdmin().
import { querySnowflake, querySnowflakeLongRunning } from "@/lib/snowflake"

export { weightedScore, deadlinePassed, type Criterion, type Score } from "@/lib/hackathon-score"

const LAB = "BANKING_HOL.LAB"

export type Flavour = "LAB" | "HACKATHON"

export type HackMe = {
  USER_NAME: string
  TEAM_KEY: string | null
  TEAM_NAME: string | null
  TEAM_DB: string | null
  TEAM_ROLE: string | null
  IS_LEADER: boolean
  IS_JUDGE: boolean
  IS_HELPER: boolean
  FLAVOUR: Flavour
}


/** Hackathon is a flavour on top of the multi-user lab: SETUP_CONFIG LAB_FLAVOUR. */
export async function getLabFlavour(): Promise<Flavour> {
  try {
    const [row] = await querySnowflake(`SELECT MAX(VALUE) AS V FROM ${LAB}.SETUP_CONFIG WHERE KEY = 'LAB_FLAVOUR'`)
    return row?.V === "HACKATHON" ? "HACKATHON" : "LAB"
  } catch {
    return "LAB" // an account set up before hackathon mode
  }
}

/** Run a query as the signed-in person. */
export function asCaller(sql: string, binds: unknown[] = []) {
  return querySnowflake(sql, { binds: binds as any[], callersRights: true })
}

/** A CALL that returns one VARIANT, run as the signed-in person. */
export async function callAsCaller(sql: string, binds: unknown[] = []): Promise<any> {
  const [row] = await asCaller(sql, binds)
  return parseVariant(row)
}

/** A CALL that returns one VARIANT, run as the app (facilitator pages only). */
export async function callAsApp(sql: string, binds: unknown[] = []): Promise<any> {
  const [row] = await querySnowflake(sql, { binds: binds as any[] })
  return parseVariant(row)
}

function parseVariant(row: Record<string, any> | undefined): any {
  const value = row ? Object.values(row)[0] : null
  return typeof value === "string" ? JSON.parse(value) : value
}

/** A procedure answers { error } for a refused request: turn that into an exception the route reports. */
export function unwrap<T extends object>(r: any): T {
  if (r && typeof r === "object" && "error" in r && r.error) throw new Error(String(r.error))
  return r as T
}

export async function getMe(): Promise<HackMe | null> {
  const [row] = await asCaller(`SELECT * FROM ${LAB}.HACK_ME`)
  return (row as HackMe) ?? null
}

export async function getHome() {
  const me = await getMe()
  const [settings, briefs, leaderboard] = await Promise.all([
    asCaller(`SELECT KEY, VALUE FROM ${LAB}.HACK_SETTINGS_V`),
    asCaller(`SELECT * FROM ${LAB}.HACK_BRIEFS_V ORDER BY ORDER_NO`),
    asCaller(`SELECT * FROM ${LAB}.HACK_LEADERBOARD ORDER BY POSITION`),
  ])
  const settingMap = Object.fromEntries(settings.map((s) => [s.KEY, s.VALUE]))
  if (!me?.TEAM_KEY) return { me, settings: settingMap, briefs, leaderboard, team: null, roster: [], submission: null, progress: [], objects: [], exports: [] }
  const [team, roster, submission, progress, objects, exports] = await Promise.all([
    asCaller(`SELECT * FROM ${LAB}.HACK_TEAM_V WHERE TEAM_KEY = ?`, [me.TEAM_KEY]),
    asCaller(`SELECT * FROM ${LAB}.HACK_ROSTER_V WHERE TEAM_KEY = ? ORDER BY IS_LEADER DESC, FULL_NAME`, [me.TEAM_KEY]),
    asCaller(`SELECT * FROM ${LAB}.HACK_SUBMISSIONS_V WHERE TEAM_KEY = ?`, [me.TEAM_KEY]),
    asCaller(`SELECT * FROM ${LAB}.HACK_PROGRESS_V WHERE TEAM_KEY = ?`, [me.TEAM_KEY]),
    asCaller(`SELECT * FROM ${LAB}.HACK_TEAM_OBJECTS_V WHERE TEAM_KEY = ? ORDER BY SCHEMA_NAME, OBJECT_TYPE, OBJECT_NAME`, [me.TEAM_KEY]),
    asCaller(`SELECT * FROM ${LAB}.HACK_EXPORTS_V WHERE TEAM_KEY = ? ORDER BY REQUESTED_AT DESC LIMIT 5`, [me.TEAM_KEY]),
  ])
  return { me, settings: settingMap, briefs, leaderboard, team: team[0] ?? null, roster, submission: submission[0] ?? null, progress, objects, exports }
}

export async function getJudging() {
  const me = await getMe()
  const [teams, submissions, criteria, scores, leaderboard, objects, settings] = await Promise.all([
    asCaller(`SELECT * FROM ${LAB}.HACK_TEAM_V ORDER BY TEAM_NAME`),
    asCaller(`SELECT * FROM ${LAB}.HACK_SUBMISSIONS_V`),
    asCaller(`SELECT * FROM ${LAB}.HACK_CRITERIA_V ORDER BY ORDER_NO`),
    asCaller(`SELECT TEAM_KEY, CRITERION, SCORE, COMMENT, JUDGE FROM ${LAB}.HACK_SCORE_DETAIL`),
    asCaller(`SELECT * FROM ${LAB}.HACK_LEADERBOARD ORDER BY POSITION`),
    asCaller(`SELECT * FROM ${LAB}.HACK_TEAM_OBJECTS_V ORDER BY TEAM_KEY, SCHEMA_NAME, OBJECT_NAME`),
    asCaller(`SELECT KEY, VALUE FROM ${LAB}.HACK_SETTINGS_V`),
  ])
  return { me, teams, submissions, criteria, scores, leaderboard, objects, settings: Object.fromEntries(settings.map((s) => [s.KEY, s.VALUE])) }
}

export type MentorTurn = { role: "user" | "assistant"; text: string }
export type MentorAnswer = { text: string; tools: string[] }

/** Ask the signed-in person's team mentor agent, through LAB.ASK_MENTOR: DATA_AGENT_RUN is not available with
 *  restricted caller's rights. The procedure finds the caller's team from who they are, so it only sees their team. */
export async function askMentor(question: string, history: MentorTurn[] = []): Promise<MentorAnswer> {
  const r = unwrap<MentorAnswer>(await callAsCaller(`CALL ${LAB}.ASK_MENTOR(?, ?)`, [question, JSON.stringify(history.slice(-6))]))
  return { text: r.text, tools: r.tools ?? [] }
}

const DB_NAME = /^[A-Za-z][A-Za-z0-9_]{0,100}$/

/** Build the export bundle for a team (LAB.EXPORT_TEAM_WORK). A big team can take a few minutes. */
export async function buildExport(team: string | null, targetDb: string, sourceDb: string, includeData: boolean, asApp = false) {
  if (targetDb && !DB_NAME.test(targetDb)) throw new Error("The database name can use letters, digits and underscores only")
  if (sourceDb && !DB_NAME.test(sourceDb)) throw new Error("The source database name can use letters, digits and underscores only")
  const proc = asApp ? "EXPORT_TEAM_WORK_ADMIN" : "EXPORT_TEAM_WORK"
  const [row] = await querySnowflakeLongRunning(`CALL ${LAB}.${proc}(?, ?, ?, ?)`, {
    binds: [team ?? "", targetDb, sourceDb, includeData] as any[],
    callersRights: !asApp,
    maxWaitMs: 600_000,
  } as any)
  return unwrap<{ export_id: string; status: string; message: string; files: { path: string; bytes: number }[] }>(parseVariant(row))
}

/** The files of an export: a team member's own (through the view), or any, for the facilitator. */
export async function exportFiles(exportId: string, asApp: boolean): Promise<{ path: string; content: string }[]> {
  if (!/^[0-9a-f-]{36}$/i.test(exportId)) throw new Error("That is not an export id")
  const sql = asApp
    ? `SELECT PATH, CONTENT FROM ${LAB}.HACK_EXPORT_FILES WHERE EXPORT_ID = ? ORDER BY PATH`
    : `SELECT PATH, CONTENT FROM ${LAB}.HACK_EXPORT_FILES_V WHERE EXPORT_ID = ? ORDER BY PATH`
  const rows = asApp ? await querySnowflake(sql, { binds: [exportId] }) : await asCaller(sql, [exportId])
  return rows.map((r) => ({ path: String(r.PATH), content: String(r.CONTENT ?? "") }))
}
