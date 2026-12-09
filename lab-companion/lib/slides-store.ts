// Server-only: the opening slides in BANKING_HOL.CONTENT.SLIDE_DECKS. Every save is a new row; Undo removes the
// newest row and Reset adds a row with no SPEC (the built-in deck).
import { querySnowflake } from "@/lib/snowflake"
import { defaultDeck, validateDeck, type DeckSpec } from "@/lib/slides"

const TABLE = "BANKING_HOL.CONTENT.SLIDE_DECKS"
const DECK = "opening"

export type DeckState = { deck: DeckSpec; version: number; isDefault: boolean; history: { version: number; note: string | null; createdBy: string | null; createdAt: string }[] }

export async function loadDeck(): Promise<DeckState> {
  try {
    const rows = await querySnowflake(
      `SELECT VERSION, SPEC::VARCHAR AS SPEC, NOTE, CREATED_BY, CREATED_AT::VARCHAR AS CREATED_AT FROM ${TABLE} WHERE DECK_ID = ? ORDER BY VERSION DESC LIMIT 15`,
      { binds: [DECK] },
    )
    const history = rows.map((r) => ({ version: Number(r.VERSION), note: r.NOTE ?? null, createdBy: r.CREATED_BY ?? null, createdAt: String(r.CREATED_AT) }))
    const latest = rows[0]
    if (latest?.SPEC) {
      const v = validateDeck(JSON.parse(String(latest.SPEC)))
      if (v.ok) return { deck: v.deck, version: Number(latest.VERSION), isDefault: false, history }
    }
    return { deck: defaultDeck(), version: latest ? Number(latest.VERSION) : 0, isDefault: true, history }
  } catch {
    return { deck: defaultDeck(), version: 0, isDefault: true, history: [] } // setup/20 not run on this account yet
  }
}

export async function saveDeck(deck: DeckSpec, note: string, by: string): Promise<void> {
  await querySnowflake(
    `INSERT INTO ${TABLE} (DECK_ID, VERSION, SPEC, NOTE, CREATED_BY)
     SELECT ?, COALESCE(MAX(VERSION), 0) + 1, PARSE_JSON(?), ?, ? FROM ${TABLE} WHERE DECK_ID = ?`,
    { binds: [DECK, JSON.stringify(deck), note.slice(0, 500), by, DECK] },
  )
}

export async function resetDeck(by: string): Promise<void> {
  await querySnowflake(
    `INSERT INTO ${TABLE} (DECK_ID, VERSION, SPEC, NOTE, CREATED_BY)
     SELECT ?, COALESCE(MAX(VERSION), 0) + 1, NULL, 'Reset to default', ? FROM ${TABLE} WHERE DECK_ID = ?`,
    { binds: [DECK, by, DECK] },
  )
}

/** Removes the newest save. Returns false when there is nothing to undo. */
export async function undoDeck(): Promise<boolean> {
  const [row] = await querySnowflake(`SELECT MAX(VERSION) AS V FROM ${TABLE} WHERE DECK_ID = ?`, { binds: [DECK] })
  if (row?.V == null) return false
  await querySnowflake(`DELETE FROM ${TABLE} WHERE DECK_ID = ? AND VERSION = ?`, { binds: [DECK, Number(row.V)] })
  return true
}
