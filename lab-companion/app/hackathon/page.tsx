import Link from "next/link"
import { PageHeader } from "@/components/page-header"
import { EmptyState } from "@/components/empty-state"
import { Button } from "@/components/ui/button"
import { HackHome } from "@/components/lab/hack-home"
import { getLabFlavour } from "@/lib/hackathon"

export const dynamic = "force-dynamic"

export default async function HackathonPage() {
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
        title="Build something a bank would use"
        description="Pick a brief, build with your team on governed banking data, ask your AI mentor for tips, then submit. Everything runs in your own Snowflake account on synthetic data."
        actions={<Button asChild variant="outline" size="sm"><Link href="/hackathon/ideas">Browse the briefs</Link></Button>}
      />
      <HackHome />
    </main>
  )
}
