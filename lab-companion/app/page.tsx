import { redirect } from "next/navigation"
import { isLabAdmin } from "@/lib/lab-mode"
import { PageHeader } from "@/components/page-header"
import { PathwayHome } from "@/components/lab/pathway-home"
import { Welcome } from "@/components/lab/welcome"
import { MyLabAccount } from "@/components/lab/my-lab-account"
import { getContent } from "@/lib/live-content"
import { getUseCases, isNew } from "@/lib/use-cases"

export const dynamic = "force-dynamic"

export default async function Home({ searchParams }: { searchParams: Promise<{ view?: string | string[] }> }) {
  const { view } = await searchParams
  if (view !== "labs" && await isLabAdmin()) redirect("/facilitator")
  const [useCases, content] = await Promise.all([getUseCases(), getContent()])
  const checkIds = (code: string) => (content.checks[code] ?? []).map((c) => c.id)
  const modules = content.modules.map((m) => ({ code: m.code, title: m.title, minutes: m.minutes, persona: m.persona, checkIds: checkIds(m.code) }))
  return (
    <main className="mx-auto w-full max-w-7xl space-y-6 px-4 py-6 sm:px-6 sm:py-10 lg:px-8">
      <PageHeader
        eyebrow="Hands-on lab"
        title="Banking Data Products with Cortex Code"
        description="Payments, client 360, customer voice and branch network data products on Snowflake, from Iceberg sources to governed AI agents."
      />
      <MyLabAccount />
      <Welcome />
      {modules.length === 0 && (
        <p className="rounded-md border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm">
          The lab content isn&apos;t loaded in this account yet. A facilitator can load it with{" "}
          <span className="font-semibold">Reload lab content</span> on the Facilitator page.
        </p>
      )}
      <PathwayHome pathways={content.pathways} useCases={useCases} newIds={useCases.filter((u) => isNew(u)).map((u) => u.id)} modules={modules} />
    </main>
  )
}
