import { EmptyState } from "@/components/empty-state"
import { SlideEditor } from "@/components/lab/slide-editor"
import { isLabAdmin } from "@/lib/lab-mode"
import { loadDeckData } from "@/lib/slides-page"
import { loadDeck } from "@/lib/slides-store"

export const dynamic = "force-dynamic"

/** Facilitator > Slides > Edit: change the opening slides by chatting. */
export default async function SlidesEditPage() {
  if (!(await isLabAdmin())) {
    return (
      <main className="mx-auto max-w-2xl px-6 py-12">
        <EmptyState title="For facilitators" description="Editing the slides needs the HOL_ADMIN role." />
      </main>
    )
  }
  const [state, data] = await Promise.all([loadDeck(), loadDeckData()])
  return <SlideEditor initial={state} data={data} />
}
