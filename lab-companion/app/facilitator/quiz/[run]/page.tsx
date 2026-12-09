import { EmptyState } from "@/components/empty-state"
import { QuizProjector } from "@/components/lab/quiz-play"
import { isLabHelper } from "@/lib/lab-mode"

export const dynamic = "force-dynamic"

export default async function QuizProjectorPage({ params }: { params: Promise<{ run: string }> }) {
  const { run } = await params
  if (!(await isLabHelper()) || !/^[0-9a-f-]{36}$/i.test(run)) {
    return <main className="mx-auto max-w-2xl px-6 py-12"><EmptyState title="For facilitators and helpers" description="The quiz board needs the HOL_ADMIN or HOL_HELPER role." /></main>
  }
  return <main><QuizProjector runId={run} /></main>
}
