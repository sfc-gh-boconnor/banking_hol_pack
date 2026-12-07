import Link from "next/link"
import { PageHeader } from "@/components/page-header"
import { EmptyState } from "@/components/empty-state"
import { Button } from "@/components/ui/button"
import { HackJudging } from "@/components/lab/hack-judging"
import { getLabFlavour } from "@/lib/hackathon"

export const dynamic = "force-dynamic"

export default async function JudgingPage() {
  if ((await getLabFlavour()) !== "HACKATHON") {
    return (
      <main className="mx-auto max-w-2xl px-6 py-12">
        <EmptyState title="Hackathon mode is not on" description="Your facilitator can switch it on in Facilitator > Hackathon." />
      </main>
    )
  }
  return (
    <main className="mx-auto w-full max-w-5xl space-y-6 px-4 py-6 sm:px-6 sm:py-10 lg:px-8">
      <PageHeader
        eyebrow="Hackathon"
        title="Judging"
        description="Each team's project, what they built, and a score sheet. Your scores are yours alone unless the facilitator says otherwise."
        actions={<Button asChild variant="outline" size="sm"><Link href="/hackathon">Hackathon home</Link></Button>}
      />
      <HackJudging />
    </main>
  )
}
