/**
 * GET  /api/hackathon/config - the facilitator's whole picture: flavour, settings, criteria, briefs, teams, judges, notes, leaderboard.
 * POST /api/hackathon/config - { action, ... } the facilitator's changes:
 *   flavour { flavour }                  teams { rows }                    setting { key, value }
 *   criterion { criterion, label, ... }  brief { briefId, ... }            briefActive { briefId, active }
 *   note { topic, note, briefId? }       deleteNote { noteId }             assign { judge, teamKey, on }
 *   syncJudges                           mentor { team }                   refreshObjects
 *   reset { dryRun }
 * Facilitators only (HOL_ADMIN). Runs as the app, which owns the hackathon tables.
 */
import { callAsApp, getLabFlavour, unwrap } from "@/lib/hackathon"
import { getLabMode, isLabAdmin } from "@/lib/lab-mode"
import { querySnowflake } from "@/lib/snowflake"
import { fail, json, readBody, str } from "@/lib/hackathon-api"

export const dynamic = "force-dynamic"
export const maxDuration = 600

const LAB = "BANKING_HOL.LAB"
const ID = /^[A-Z0-9_]{2,40}$/

async function state() {
  const [flavour, mode] = await Promise.all([getLabFlavour(), getLabMode()])
  const hackathon = flavour === "HACKATHON"
  const q = (sql: string) => (hackathon ? querySnowflake(sql) : Promise.resolve([] as Record<string, any>[]))
  const [settings, criteria, briefs, teams, judges, assignments, notes, leaderboard, exports] = await Promise.all([
    q(`SELECT KEY, VALUE FROM ${LAB}.HACK_SETTINGS ORDER BY KEY`),
    q(`SELECT * FROM ${LAB}.HACK_CRITERIA ORDER BY ORDER_NO`),
    q(`SELECT * FROM ${LAB}.HACK_BRIEFS ORDER BY ORDER_NO`),
    q(`SELECT t.TEAM_KEY, t.TEAM_NAME, t.TEAM_DB, t.TEAM_ROLE, t.BRIEF_ID, COALESCE(b.TITLE, t.CUSTOM_TITLE) AS BRIEF_TITLE, t.MENTOR_AGENT,
              COALESCE(m.MEMBERS, 0) AS MEMBERS, m.LEADER, (s.TEAM_KEY IS NOT NULL) AS SUBMITTED, COALESCE(o.OBJECTS, 0) AS OBJECTS
       FROM ${LAB}.HACK_TEAMS t
       LEFT JOIN ${LAB}.HACK_BRIEFS b ON b.BRIEF_ID = t.BRIEF_ID
       LEFT JOIN (SELECT TEAM_KEY, COUNT(*) AS MEMBERS, MAX(IFF(IS_LEADER, USER_NAME, NULL)) AS LEADER FROM ${LAB}.HACK_MEMBERS GROUP BY TEAM_KEY) m ON m.TEAM_KEY = t.TEAM_KEY
       LEFT JOIN ${LAB}.HACK_SUBMISSIONS s ON s.TEAM_KEY = t.TEAM_KEY
       LEFT JOIN (SELECT TEAM_KEY, COUNT(*) AS OBJECTS FROM ${LAB}.HACK_TEAM_OBJECTS GROUP BY TEAM_KEY) o ON o.TEAM_KEY = t.TEAM_KEY
       ORDER BY t.TEAM_NAME`),
    q(`SELECT m.USER_NAME, a.FIRST_NAME, a.LAST_NAME, a.EMAIL, COALESCE(sc.TEAMS_SCORED, 0) AS TEAMS_SCORED
       FROM ${LAB}.HACK_MEMBERS m
       LEFT JOIN ${LAB}.ATTENDEES a ON a.USER_NAME = m.USER_NAME
       LEFT JOIN (SELECT JUDGE, COUNT(DISTINCT TEAM_KEY) AS TEAMS_SCORED FROM ${LAB}.HACK_SCORES GROUP BY JUDGE) sc ON sc.JUDGE = m.USER_NAME
       WHERE m.IS_JUDGE ORDER BY m.USER_NAME`),
    q(`SELECT JUDGE, TEAM_KEY FROM ${LAB}.HACK_JUDGE_ASSIGNMENTS`),
    q(`SELECT NOTE_ID, BRIEF_ID, TOPIC, NOTE, ACTIVE FROM ${LAB}.HACK_MENTOR_NOTES ORDER BY TOPIC`),
    q(`SELECT * FROM ${LAB}.HACK_LEADERBOARD ORDER BY POSITION`),
    q(`SELECT e.EXPORT_ID, e.TEAM_KEY, e.STATUS, e.MESSAGE, e.REQUESTED_AT FROM ${LAB}.HACK_EXPORTS e ORDER BY e.REQUESTED_AT DESC LIMIT 30`),
  ])
  return {
    flavour, mode, settings: Object.fromEntries(settings.map((s) => [s.KEY, s.VALUE])), criteria, briefs, teams, judges, assignments, notes, leaderboard, exports,
  }
}

export async function GET() {
  if (!(await isLabAdmin())) return json({ error: "Facilitators only (HOL_ADMIN)" }, 403)
  try {
    return json(await state())
  } catch (e) {
    return fail(e, "Failed to load the hackathon settings")
  }
}

const num = (v: unknown, lo: number, hi: number, label: string): number => {
  const n = Number(v)
  if (!Number.isFinite(n) || n < lo || n > hi) throw new Error(`${label} must be a number from ${lo} to ${hi}`)
  return n
}

export async function POST(req: Request) {
  if (!(await isLabAdmin())) return json({ error: "Facilitators only (HOL_ADMIN)" }, 403)
  const b = await readBody(req)
  const action = String(b.action ?? "")
  try {
    if (action === "flavour") {
      return json(unwrap(await callAsApp(`CALL ${LAB}.SET_FLAVOUR(?)`, [str(b.flavour, 20)])))
    }
    if ((await getLabFlavour()) !== "HACKATHON") return json({ error: "Switch the lab to hackathon mode first" }, 409)

    switch (action) {
      case "teams": {
        const rows = Array.isArray(b.rows) ? b.rows.slice(0, 200) : []
        if (!rows.length) return json({ error: "Add at least one person" }, 400)
        return json(unwrap(await callAsApp(`CALL ${LAB}.CREATE_HACK_TEAMS(?)`, [JSON.stringify(rows)])))
      }
      case "setting":
        return json(unwrap(await callAsApp(`CALL ${LAB}.SET_HACK_SETTING(?, ?)`, [str(b.key, 60), str(b.value, 100)])))
      case "criterion": {
        const id = str(b.criterion, 40).toUpperCase()
        if (!ID.test(id)) return json({ error: "Give the criterion a short code: letters, digits and underscores" }, 400)
        const label = str(b.label, 80)
        if (!label) return json({ error: "Give the criterion a name" }, 400)
        await querySnowflake(
          `MERGE INTO ${LAB}.HACK_CRITERIA t USING (SELECT ? AS C, ? AS L, ? AS D, ?::FLOAT AS M, ?::FLOAT AS W, ?::BOOLEAN AS A, ?::INTEGER AS O) s ON t.CRITERION = s.C
           WHEN MATCHED THEN UPDATE SET LABEL = s.L, DESCRIPTION = s.D, MAX_SCORE = s.M, WEIGHT = s.W, ACTIVE = s.A, ORDER_NO = s.O
           WHEN NOT MATCHED THEN INSERT (CRITERION, LABEL, DESCRIPTION, MAX_SCORE, WEIGHT, ACTIVE, ORDER_NO) VALUES (s.C, s.L, s.D, s.M, s.W, s.A, s.O)`,
          { binds: [id, label, str(b.description, 400), num(b.maxScore ?? 10, 1, 100, "Max score"), num(b.weight ?? 1, 0, 10, "Weight"), b.active !== false, Math.round(num(b.orderNo ?? 99, 0, 999, "Order"))] },
        )
        return json({ saved: id })
      }
      case "brief": {
        const id = str(b.briefId, 40).toUpperCase()
        if (!ID.test(id)) return json({ error: "Give the brief a short code: letters, digits and underscores" }, 400)
        const title = str(b.title, 120), pitch = str(b.pitch, 1500)
        if (!title || !pitch) return json({ error: "A brief needs a title and a pitch" }, 400)
        await querySnowflake(
          `MERGE INTO ${LAB}.HACK_BRIEFS t USING (SELECT ? AS B, ? AS T, ? AS P, ? AS R, ? AS K, ? AS D, ? AS M, ? AS S, ? AS G, ? AS L, ?::BOOLEAN AS A, ?::INTEGER AS O) s ON t.BRIEF_ID = s.B
           WHEN MATCHED THEN UPDATE SET TITLE = s.T, PITCH = s.P, PERSONA = s.R, TRACK = s.K, DATA_TO_USE = s.D, SUGGESTED_MODULES = s.M, STRETCH = s.S, REGULATORY_ANGLE = s.G, DIFFICULTY = s.L, ACTIVE = s.A
           WHEN NOT MATCHED THEN INSERT (BRIEF_ID, TITLE, PITCH, PERSONA, TRACK, DATA_TO_USE, SUGGESTED_MODULES, STRETCH, REGULATORY_ANGLE, DIFFICULTY, ACTIVE, ORDER_NO) VALUES (s.B, s.T, s.P, s.R, s.K, s.D, s.M, s.S, s.G, s.L, s.A, s.O)`,
          {
            binds: [id, title, pitch, str(b.persona, 120), str(b.track, 80), str(b.dataToUse, 600), str(b.suggestedModules, 120).toUpperCase().replace(/[^A-Z0-9,]/g, ""),
              str(b.stretch, 400), str(b.regulatoryAngle, 400), ["Starter", "Core", "Stretch"].includes(b.difficulty) ? b.difficulty : "Core", b.active !== false, 99],
          },
        )
        return json({ saved: id })
      }
      case "briefActive": {
        const id = str(b.briefId, 40)
        if (!ID.test(id)) return json({ error: "That is not a brief" }, 400)
        await querySnowflake(`UPDATE ${LAB}.HACK_BRIEFS SET ACTIVE = ?::BOOLEAN WHERE BRIEF_ID = ?`, { binds: [b.active === true, id] })
        return json({ saved: id })
      }
      case "note": {
        const topic = str(b.topic, 80), note = str(b.note, 1000)
        if (!topic || !note) return json({ error: "A note needs a topic and the note itself" }, 400)
        const brief = str(b.briefId, 40)
        await querySnowflake(`INSERT INTO ${LAB}.HACK_MENTOR_NOTES (BRIEF_ID, TOPIC, NOTE) VALUES (?, ?, ?)`, { binds: [brief && ID.test(brief) ? brief : null, topic, note] })
        return json({ saved: topic })
      }
      case "deleteNote": {
        const id = str(b.noteId, 40)
        if (!/^[0-9a-f-]{36}$/i.test(id)) return json({ error: "That is not a note" }, 400)
        await querySnowflake(`DELETE FROM ${LAB}.HACK_MENTOR_NOTES WHERE NOTE_ID = ?`, { binds: [id] })
        return json({ deleted: id })
      }
      case "assign": {
        const judge = str(b.judge, 120).toUpperCase(), team = str(b.teamKey, 80)
        if (!judge || !team) return json({ error: "Say which judge and which team" }, 400)
        await querySnowflake(`DELETE FROM ${LAB}.HACK_JUDGE_ASSIGNMENTS WHERE JUDGE = ? AND TEAM_KEY = ?`, { binds: [judge, team] })
        if (b.on === true) await querySnowflake(`INSERT INTO ${LAB}.HACK_JUDGE_ASSIGNMENTS (JUDGE, TEAM_KEY) VALUES (?, ?)`, { binds: [judge, team] })
        return json({ saved: true })
      }
      case "syncJudges":
        return json(unwrap(await callAsApp(`CALL ${LAB}.SYNC_JUDGE_ACCESS()`)))
      case "mentor": {
        const team = str(b.team, 80)
        if (!team) return json({ error: "Say which team" }, 400)
        return json(unwrap(await callAsApp(`CALL ${LAB}.CREATE_TEAM_MENTOR(?)`, [team])))
      }
      case "refreshObjects":
        return json(unwrap(await callAsApp(`CALL ${LAB}.REFRESH_ALL_TEAM_OBJECTS()`)))
      case "reset":
        return json(unwrap(await callAsApp(`CALL ${LAB}.RESET_HACKATHON(?)`, [b.dryRun !== false])))
      default:
        return json({ error: "Unknown action" }, 400)
    }
  } catch (e) {
    return fail(e, "That did not work", 400)
  }
}
