import { PageHeader } from "@/components/page-header"
import { SnowdayAgenda } from "@/components/lab/snowday-home"

export const dynamic = "force-dynamic"

export default async function AgendaPage({ searchParams }: { searchParams: Promise<{ snowday?: string | string[] }> }) {
  const { snowday } = await searchParams
  // ?snowday=<id>: facilitators and helpers preview a draft (the route checks who may)
  const preview = typeof snowday === "string" && /^[0-9a-f-]{36}$/i.test(snowday) ? snowday : undefined
  return (
    <main className="mx-auto w-full max-w-4xl space-y-6 px-4 py-6 sm:px-6 sm:py-10 lg:px-8">
      <PageHeader eyebrow="Agenda" title="Your lab day" description="What's on, when, and which lab to open. Breaks and quizzes included." />
      <SnowdayAgenda preview={preview} />
    </main>
  )
}
