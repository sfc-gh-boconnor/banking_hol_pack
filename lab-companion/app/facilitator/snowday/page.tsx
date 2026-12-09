import Link from "next/link"
import { PageHeader } from "@/components/page-header"
import { Button } from "@/components/ui/button"
import { EmptyState } from "@/components/empty-state"
import { SnowdayBuilder } from "@/components/lab/snowday-builder"
import { isLabAdmin } from "@/lib/lab-mode"

export const dynamic = "force-dynamic"

export default async function SnowdayPage() {
  if (!(await isLabAdmin())) {
    return (
      <main className="mx-auto max-w-2xl px-6 py-12">
        <EmptyState title="For facilitators" description="Planning the Snowday needs the HOL_ADMIN role." />
      </main>
    )
  }
  return (
    <main className="mx-auto w-full max-w-6xl space-y-6 px-4 py-6 sm:px-6 sm:py-10 lg:px-8">
      <PageHeader
        eyebrow="Facilitator"
        title="Plan your Snowday"
        description="Choose the labs, generate the times, slot in breaks, lunch and quizzes, have your helpers test it, then publish it as the attendees' agenda."
        actions={<Button asChild variant="outline" size="sm"><Link href="/facilitator/onboarding">Back to set-up</Link></Button>}
      />
      <SnowdayBuilder />
    </main>
  )
}
