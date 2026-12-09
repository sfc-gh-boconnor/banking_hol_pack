import { EmptyState } from "@/components/empty-state"
import { SlideDeck } from "@/components/lab/slide-deck"
import { isLabHelper } from "@/lib/lab-mode"
import { loadDeckData } from "@/lib/slides-page"
import { loadDeck } from "@/lib/slides-store"

export const dynamic = "force-dynamic"

/** The facilitator's opening slides (Facilitator > Slides): orientation, who is helping, then the sign-in QR code and link. */
export default async function SlidesPage() {
  if (!(await isLabHelper())) {
    return (
      <main className="mx-auto max-w-2xl px-6 py-12">
        <EmptyState title="For facilitators and helpers" description="The opening slides need the HOL_ADMIN or HOL_HELPER role." />
      </main>
    )
  }
  const [{ deck }, data] = await Promise.all([loadDeck(), loadDeckData()])
  return <SlideDeck deck={deck} data={data} />
}
