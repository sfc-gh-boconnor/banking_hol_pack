import Link from "next/link"
import { PageHeader } from "@/components/page-header"
import { Button } from "@/components/ui/button"
import { EmptyState } from "@/components/empty-state"
import { OnboardingWizard } from "@/components/lab/onboarding-wizard"
import { isLabAdmin } from "@/lib/lab-mode"

export const dynamic = "force-dynamic"

export default async function OnboardingPage() {
  if (!(await isLabAdmin())) {
    return (
      <main className="mx-auto max-w-2xl px-6 py-12">
        <EmptyState title="For facilitators" description="Setting up the lab needs the HOL_ADMIN role." />
      </main>
    )
  }
  return (
    <main className="mx-auto w-full max-w-6xl space-y-6 px-4 py-6 sm:px-6 sm:py-10 lg:px-8">
      <PageHeader
        eyebrow="Facilitator"
        title="Get ready for your lab"
        description="From your first sign-in to ready to welcome attendees. Close this at any time: your progress is saved and you carry on where you left off."
        actions={<Button asChild variant="outline" size="sm"><Link href="/facilitator">Back to the console</Link></Button>}
      />
      <OnboardingWizard />
    </main>
  )
}
