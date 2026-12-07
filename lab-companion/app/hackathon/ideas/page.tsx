import Link from "next/link"
import { PageHeader } from "@/components/page-header"
import { EmptyState } from "@/components/empty-state"
import { Button } from "@/components/ui/button"
import { BriefCard, type Brief } from "@/components/lab/hack-brief"
import { asCaller, getLabFlavour } from "@/lib/hackathon"

export const dynamic = "force-dynamic"

export default async function IdeasPage() {
  if ((await getLabFlavour()) !== "HACKATHON") {
    return (
      <main className="mx-auto max-w-2xl px-6 py-12">
        <EmptyState title="Hackathon mode is not on" description="Your facilitator can switch it on in Facilitator > Hackathon." />
      </main>
    )
  }
  const briefs = (await asCaller("SELECT * FROM BANKING_HOL.LAB.HACK_BRIEFS_V ORDER BY ORDER_NO").catch(() => [])) as Brief[]
  return (
    <main className="mx-auto w-full max-w-7xl space-y-6 px-4 py-6 sm:px-6 sm:py-10 lg:px-8">
      <PageHeader
        eyebrow="Hackathon"
        title="Ideas for your project"
        description="Real problems a bank has, each built on data and modules in this lab. Pick one, mix two, or write your own. Your team leader chooses the brief on your team page."
        actions={<Button asChild variant="outline" size="sm"><Link href="/hackathon">Back to your team</Link></Button>}
      />
      {briefs.length === 0 ? (
        <EmptyState title="No briefs yet" description="Your facilitator has not added any, but you can write your own." />
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{briefs.map((b) => <BriefCard key={b.BRIEF_ID} brief={b} />)}</div>
      )}
    </main>
  )
}
