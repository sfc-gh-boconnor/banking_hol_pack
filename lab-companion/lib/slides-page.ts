// Server-only: everything the slide deck and its editor render besides the deck itself.
import type { DeckData, DeckPerson } from "@/components/lab/slide-deck"
import { getContent } from "@/lib/live-content"
import { listPeople } from "@/lib/people"
import { querySnowflake } from "@/lib/snowflake"

/** The Lab Companion's address and short link, so the sign-in slide has them from the first frame. */
async function links(): Promise<{ appUrl: string | null; shortUrl: string | null }> {
  try {
    const [row] = await querySnowflake(
      `SELECT (SELECT MAX(VALUE) FROM BANKING_HOL.LAB.SETUP_CONFIG WHERE KEY = 'APP_URL') AS APP_URL,
              (SELECT MAX(VALUE) FROM BANKING_HOL.LAB.SETUP_CONFIG WHERE KEY = 'SHORT_URL') AS SHORT_URL`,
    )
    const app = row?.APP_URL ? String(row.APP_URL) : null
    const short = row?.SHORT_URL && /^https:\/\/tinyurl\.com\/[A-Za-z0-9_-]+$/.test(String(row.SHORT_URL)) ? String(row.SHORT_URL) : null
    return { appUrl: app && !app.startsWith("http") ? `https://${app}` : app, shortUrl: short }
  } catch {
    return { appUrl: null, shortUrl: null }
  }
}

export async function loadDeckData(): Promise<DeckData> {
  const [{ modules, pathways, useCases }, urls, people] = await Promise.all([getContent(), links(), listPeople()])
  const shown: DeckPerson[] = people
    .filter((p) => p.SHOW_ON_SLIDES && (p.ROLE_LABEL === "FACILITATOR" || p.ROLE_LABEL === "HELPER"))
    .map((p) => ({
      userName: p.USER_NAME, name: [p.FIRST_NAME, p.LAST_NAME].filter(Boolean).join(" ") || p.USER_NAME, jobTitle: p.JOB_TITLE,
      role: p.ROLE_LABEL, hasPhoto: p.HAS_PHOTO, photoVersion: p.PHOTO_VERSION,
    }))
  return {
    ...urls, moduleCount: modules.length, people: shown,
    pathways: Object.entries(pathways).map(([name, p]) => ({ name, blurb: p.blurb, modules: p.modules.length })),
    useCases: useCases.map((u) => ({ title: u.title, business: u.business })),
  }
}
