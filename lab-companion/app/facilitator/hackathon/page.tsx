import Link from "next/link"
import { PageHeader } from "@/components/page-header"
import { EmptyState } from "@/components/empty-state"
import { Button } from "@/components/ui/button"
import { HackAdmin } from "@/components/lab/hack-admin"
import { isLabAdmin } from "@/lib/lab-mode"

export const dynamic = "force-dynamic"

export default async function FacilitatorHackathonPage() {
  if (!(await isLabAdmin())) {
    return (
      <main className="mx-auto max-w-2xl px-6 py-12">
        <EmptyState title="For facilitators" description="This page needs the HOL_ADMIN role." />
      </main>
    )
  }
  return (
    <main className="mx-auto w-full max-w-6xl space-y-6 px-4 py-6 sm:px-6 sm:py-10 lg:px-8">
      <PageHeader
        eyebrow="Facilitator"
        title="Hackathon"
        description="Turn the lab into a team event: teams and judges, a brief for every team, an AI mentor each, and judging you configure."
        actions={<Button asChild variant="outline" size="sm"><Link href="/facilitator">Helper console</Link></Button>}
      />
      <HackAdmin />
    </main>
  )
}
