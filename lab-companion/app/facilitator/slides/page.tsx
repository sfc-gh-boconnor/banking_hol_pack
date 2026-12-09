import { EmptyState } from "@/components/empty-state"
import { SlideDeck } from "@/components/lab/slide-deck"
import { getContent } from "@/lib/live-content"
import { isLabHelper } from "@/lib/lab-mode"
import { querySnowflake } from "@/lib/snowflake"

export const dynamic = "force-dynamic"

/** The Lab Companion's address and short link, read here so the sign-in slide has them from the first frame. */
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

/** The facilitator's opening slides (Facilitator > Slides): orientation, then the sign-in QR code and link. */
export default async function SlidesPage() {
  if (!(await isLabHelper())) {
    return (
      <main className="mx-auto max-w-2xl px-6 py-12">
        <EmptyState title="For facilitators and helpers" description="The opening slides need the HOL_ADMIN or HOL_HELPER role." />
      </main>
    )
  }
  const [{ modules, pathways, useCases }, urls] = await Promise.all([getContent(), links()])
  return (
    <SlideDeck
      appUrl={urls.appUrl}
      shortUrl={urls.shortUrl}
      moduleCount={modules.length}
      pathways={Object.entries(pathways).map(([name, p]) => ({ name, blurb: p.blurb, modules: p.modules.length }))}
      useCases={useCases.map((u) => ({ title: u.title, business: u.business }))}
    />
  )
}
