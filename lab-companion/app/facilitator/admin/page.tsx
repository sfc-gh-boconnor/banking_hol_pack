import Link from "next/link"
import { ArrowLeft } from "lucide-react"
import { PageHeader } from "@/components/page-header"
import { EmptyState } from "@/components/empty-state"
import { Button } from "@/components/ui/button"
import { AdminPanel } from "@/components/lab/admin-panel"
import { isLabAdmin } from "@/lib/lab-mode"

export const dynamic = "force-dynamic"

export default async function AdminPage() {
  if (!(await isLabAdmin())) {
    return (
      <main className="mx-auto max-w-2xl px-6 py-12">
        <EmptyState title="For facilitators" description="This page needs the HOL_ADMIN role." />
      </main>
    )
  }
  return (
    <main className="mx-auto w-full max-w-7xl space-y-6 px-4 py-6 sm:px-6 sm:py-10 lg:px-8">
      <PageHeader
        eyebrow="Facilitator"
        title="Admin"
        description="Run the lab for one person or a room, add and manage attendees, choose your helpers and size the shared compute."
        actions={<Button asChild variant="ghost" size="sm"><Link href="/facilitator"><ArrowLeft className="h-4 w-4" />Facilitator</Link></Button>}
      />
      <AdminPanel />
    </main>
  )
}
