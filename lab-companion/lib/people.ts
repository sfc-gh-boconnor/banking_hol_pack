// Server-only: profiles with small photos (setup/20_people_and_slides.sql LAB.PEOPLE). The app writes as HOL_ADMIN;
// who may change which row is decided here, from the caller's user name (lib/lab.ts currentUser).
import { querySnowflake } from "@/lib/snowflake"
import { checkJpegBase64, PHOTO_MAX_BYTES, THUMB_MAX_BYTES } from "@/lib/photo"

const PEOPLE = "BANKING_HOL.LAB.PEOPLE"
export const ROLE_LABELS = ["FACILITATOR", "HELPER", "ATTENDEE"] as const
export type RoleLabel = (typeof ROLE_LABELS)[number]

/** What the browser sees: never the image bytes, only whether there is one and which version. */
export type Person = {
  USER_NAME: string; FIRST_NAME: string | null; LAST_NAME: string | null; EMAIL: string | null; JOB_TITLE: string | null
  ROLE_LABEL: RoleLabel | null; SHOW_ON_SLIDES: boolean; HAS_PHOTO: boolean; PHOTO_VERSION: number
}

const COLUMNS = `USER_NAME, FIRST_NAME, LAST_NAME, EMAIL, JOB_TITLE, ROLE_LABEL, COALESCE(SHOW_ON_SLIDES, FALSE) AS SHOW_ON_SLIDES,
  PHOTO IS NOT NULL AS HAS_PHOTO, COALESCE(PHOTO_VERSION, 0) AS PHOTO_VERSION`

export async function listPeople(): Promise<Person[]> {
  try {
    const rows = await querySnowflake(`SELECT ${COLUMNS} FROM ${PEOPLE} ORDER BY ROLE_LABEL, LAST_NAME, FIRST_NAME, USER_NAME`)
    return rows.map(normalise)
  } catch {
    return [] // setup/20 not run on this account yet
  }
}

export async function getPerson(user: string): Promise<Person | null> {
  return (await listPeople()).find((p) => p.USER_NAME === user.toUpperCase()) ?? null
}

function normalise(r: Record<string, any>): Person {
  return {
    USER_NAME: String(r.USER_NAME), FIRST_NAME: r.FIRST_NAME ?? null, LAST_NAME: r.LAST_NAME ?? null, EMAIL: r.EMAIL ?? null,
    JOB_TITLE: r.JOB_TITLE ?? null, ROLE_LABEL: r.ROLE_LABEL ?? null, SHOW_ON_SLIDES: r.SHOW_ON_SLIDES === true || r.SHOW_ON_SLIDES === "true",
    HAS_PHOTO: r.HAS_PHOTO === true || r.HAS_PHOTO === "true", PHOTO_VERSION: Number(r.PHOTO_VERSION ?? 0),
  }
}

export type ProfileInput = {
  first_name?: unknown; last_name?: unknown; email?: unknown; job_title?: unknown; role_label?: unknown; show_on_slides?: unknown
  photo?: unknown; thumb?: unknown; remove_photo?: unknown
}

const text = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : null)

/** Saves a profile. `adminEdit` lets a facilitator set the role label of someone else. Returns an error message or null. */
export async function saveProfile(actor: string, target: string, input: ProfileInput, opts: { label: RoleLabel }): Promise<string | null> {
  const email = text(input.email, 255)
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return "That email address doesn't look right"
  const hasPhoto = input.photo !== undefined && input.photo !== null
  let photo: string | null = null
  let thumb: string | null = null
  if (hasPhoto || (input.thumb !== undefined && input.thumb !== null)) {
    const p = checkJpegBase64(input.photo, PHOTO_MAX_BYTES, "The photo")
    if (!p.ok) return p.error
    const t = checkJpegBase64(input.thumb, THUMB_MAX_BYTES, "The thumbnail")
    if (!t.ok) return t.error
    photo = p.base64
    thumb = t.base64
  }
  const who = target.toUpperCase()
  await querySnowflake(
    `MERGE INTO ${PEOPLE} t USING (SELECT ? AS U, ? AS F, ? AS L, ? AS E, ? AS J, ? AS R, ? AS S, ? AS B) s ON t.USER_NAME = s.U
     WHEN MATCHED THEN UPDATE SET FIRST_NAME = s.F, LAST_NAME = s.L, EMAIL = s.E, JOB_TITLE = s.J, ROLE_LABEL = s.R, SHOW_ON_SLIDES = s.S,
       UPDATED_AT = CURRENT_TIMESTAMP(), UPDATED_BY = s.B
     WHEN NOT MATCHED THEN INSERT (USER_NAME, FIRST_NAME, LAST_NAME, EMAIL, JOB_TITLE, ROLE_LABEL, SHOW_ON_SLIDES, PHOTO_VERSION, UPDATED_BY)
       VALUES (s.U, s.F, s.L, s.E, s.J, s.R, s.S, 0, s.B)`,
    { binds: [who, text(input.first_name, 100), text(input.last_name, 100), email, text(input.job_title, 150), opts.label, input.show_on_slides === true, actor] },
  )
  if (photo && thumb) {
    await querySnowflake(
      `UPDATE ${PEOPLE} SET PHOTO = TO_BINARY(?, 'BASE64'), THUMB = TO_BINARY(?, 'BASE64'), PHOTO_VERSION = COALESCE(PHOTO_VERSION, 0) + 1 WHERE USER_NAME = ?`,
      { binds: [photo, thumb, who] },
    )
  } else if (input.remove_photo === true) {
    await querySnowflake(`UPDATE ${PEOPLE} SET PHOTO = NULL, THUMB = NULL, PHOTO_VERSION = COALESCE(PHOTO_VERSION, 0) + 1 WHERE USER_NAME = ?`, { binds: [who] })
  }
  return null
}

export async function deletePerson(user: string): Promise<void> {
  await querySnowflake(`DELETE FROM ${PEOPLE} WHERE USER_NAME = ?`, { binds: [user.toUpperCase()] })
}

/** The JPEG bytes for one person, or null. The column is encoded in SQL so the driver never has to decode binary. */
export async function readPhoto(user: string, size: "thumb" | "full"): Promise<Buffer | null> {
  const col = size === "thumb" ? "THUMB" : "PHOTO"
  const [row] = await querySnowflake(`SELECT BASE64_ENCODE(${col}) AS B FROM ${PEOPLE} WHERE USER_NAME = ?`, { binds: [user.toUpperCase()] })
  return row?.B ? Buffer.from(String(row.B), "base64") : null
}
