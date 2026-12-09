import Link from "next/link"
import { Presentation, Settings } from "lucide-react"
import { PageHeader } from "@/components/page-header"
import { Button } from "@/components/ui/button"
import { FacilitatorBoard } from "@/components/lab/facilitator-board"
import { HelperConsole } from "@/components/lab/helper-console"
import { DataRefresh } from "@/components/lab/data-refresh"
import { OnboardingEntry } from "@/components/lab/onboarding-wizard"
import { SnowdayTestPanel } from "@/components/lab/snowday-test-panel"
import { EmptyState } from "@/components/empty-state"
import { getContent } from "@/lib/live-content"
import { isLabAdmin, isLabHelper } from "@/lib/lab-mode"

export const dynamic = "force-dynamic"

export default async function FacilitatorPage() {
  const [helper, admin] = await Promise.all([isLabHelper(), isLabAdmin()])
  if (!helper) {
    return (
      <main className="mx-auto max-w-2xl px-6 py-12">
        <EmptyState title="For facilitators and helpers" description="This page needs the HOL_ADMIN or HOL_HELPER role. Ask your facilitator to make you a helper." />
      </main>
    )
  }
  const { modules: all, checks } = await getContent()
  const modules = all.filter((m) => checks[m.code]?.length).map((m) => ({ code: m.code, checks: checks[m.code].length }))
  return (
    <main className="mx-auto w-full max-w-7xl space-y-6 px-4 py-6 sm:px-6 sm:py-10 lg:px-8">
      <PageHeader
        eyebrow="Facilitator"
        title="Helper console"
        description="Who is where, who is stuck and who has a hand up. Message one attendee or the whole room, and open the step they're on."
        actions={admin ? (
          <>
            <Button asChild variant="outline" size="sm"><Link href="/facilitator/onboarding">Set-up checklist</Link></Button>
            <Button asChild variant="outline" size="sm"><Link href="/facilitator/snowday">Snowday</Link></Button>
            <Button asChild variant="outline" size="sm"><Link href="/facilitator/slides"><Presentation className="h-4 w-4" />Slides</Link></Button>
            <Button asChild variant="outline" size="sm"><Link href="/facilitator/slides/edit">Edit slides</Link></Button>
            <Button asChild variant="outline" size="sm"><Link href="/facilitator/hackathon">Hackathon</Link></Button>
            <Button asChild variant="outline" size="sm"><Link href="/facilitator/admin"><Settings className="h-4 w-4" />Admin</Link></Button>
          </>
        ) : (
          <Button asChild variant="outline" size="sm"><Link href="/facilitator/slides"><Presentation className="h-4 w-4" />Slides</Link></Button>
        )}
      />
      {admin && <OnboardingEntry />}
      <HelperConsole />
      <SnowdayTestPanel />
      <FacilitatorBoard modules={modules} />
      {admin && <DataRefresh />}
    </main>
  )
}
