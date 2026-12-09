// Server-only: pictures and videos for picture and video slides (setup/20_people_and_slides.sql CONTENT.SLIDE_IMAGES).
// Written by the app (the Team poster) and by setup/tools/slides_sync.py; read here on demand, so a new file needs no redeploy.
import { querySnowflake } from "@/lib/snowflake"

const TABLE = "BANKING_HOL.CONTENT.SLIDE_IMAGES"
export const IMAGE_ID = /^[A-Za-z0-9-]{8,40}$/
export { checkPng, IMAGE_MAX_BYTES } from "@/lib/photo"

export type SlideMedia = { bytes: Buffer; contentType: string; sha: string }

export async function saveImage(b64: string, name: string, by: string): Promise<string> {
  const [row] = await querySnowflake("SELECT UUID_STRING() AS ID")
  const id = String(row.ID)
  const bytes = Buffer.from(b64, "base64")
  await querySnowflake(
    `INSERT INTO ${TABLE} (IMAGE_ID, NAME, CONTENT_TYPE, DATA, BYTES, SHA256, CREATED_BY) SELECT ?, ?, 'image/png', TO_BINARY(?, 'BASE64'), ?, SHA2(TO_BINARY(?, 'BASE64'), 256), ?`,
    { binds: [id, name.slice(0, 200), b64, bytes.length, b64, by] },
  )
  return id
}

// Videos are a few MB and a slide is shown many times: keep what was read in memory for a while.
const cache = new Map<string, { at: number; media: SlideMedia }>()
const TTL_MS = 60 * 60 * 1000
const MAX_CACHED = 12

export async function readMedia(id: string): Promise<SlideMedia | null> {
  if (!IMAGE_ID.test(id)) return null
  const hit = cache.get(id)
  if (hit && Date.now() - hit.at < TTL_MS) return hit.media
  const [row] = await querySnowflake(`SELECT BASE64_ENCODE(DATA) AS B, CONTENT_TYPE, SHA256 FROM ${TABLE} WHERE IMAGE_ID = ?`, { binds: [id] })
  if (!row?.B) return null
  const media = { bytes: Buffer.from(String(row.B), "base64"), contentType: String(row.CONTENT_TYPE ?? "image/png"), sha: String(row.SHA256 ?? id) }
  cache.set(id, { at: Date.now(), media })
  while (cache.size > MAX_CACHED) cache.delete(cache.keys().next().value as string)
  return media
}

export async function imageExists(id: string): Promise<boolean> {
  if (!IMAGE_ID.test(id)) return false
  const [row] = await querySnowflake(`SELECT 1 AS Y FROM ${TABLE} WHERE IMAGE_ID = ?`, { binds: [id] })
  return !!row
}
