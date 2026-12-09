// Server-only: PNG pictures for picture slides (setup/20_people_and_slides.sql CONTENT.SLIDE_IMAGES).
import { querySnowflake } from "@/lib/snowflake"

const TABLE = "BANKING_HOL.CONTENT.SLIDE_IMAGES"
export const IMAGE_ID = /^[A-Za-z0-9-]{8,40}$/
export { checkPng, IMAGE_MAX_BYTES } from "@/lib/photo"

export async function saveImage(b64: string, name: string, by: string): Promise<string> {
  const [row] = await querySnowflake("SELECT UUID_STRING() AS ID")
  const id = String(row.ID)
  await querySnowflake(
    `INSERT INTO ${TABLE} (IMAGE_ID, NAME, PNG, BYTES, CREATED_BY) SELECT ?, ?, TO_BINARY(?, 'BASE64'), ?, ?`,
    { binds: [id, name.slice(0, 200), b64, Buffer.from(b64, "base64").length, by] },
  )
  return id
}

export async function readImage(id: string): Promise<Buffer | null> {
  if (!IMAGE_ID.test(id)) return null
  const [row] = await querySnowflake(`SELECT BASE64_ENCODE(PNG) AS B FROM ${TABLE} WHERE IMAGE_ID = ?`, { binds: [id] })
  return row?.B ? Buffer.from(String(row.B), "base64") : null
}

export async function imageExists(id: string): Promise<boolean> {
  if (!IMAGE_ID.test(id)) return false
  const [row] = await querySnowflake(`SELECT 1 AS Y FROM ${TABLE} WHERE IMAGE_ID = ?`, { binds: [id] })
  return !!row
}
