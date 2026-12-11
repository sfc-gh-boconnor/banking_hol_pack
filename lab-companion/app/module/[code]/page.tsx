import Link from "next/link"
import { LABS_HREF } from "@/lib/constants"
import { notFound } from "next/navigation"
import { ArrowLeft, Clock } from "lucide-react"
import { PageHeader } from "@/components/page-header"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { CheckPanel } from "@/components/lab/check-panel"
import { InlineMd } from "@/components/lab/inline-md"
import { PromptCard } from "@/components/lab/prompt-card"
import { StepBody } from "@/components/lab/step-body"
import { StepMedia } from "@/components/lab/step-media"
import { Explainer } from "@/components/lab/explainers"
import { SqlBlock } from "@/components/lab/sql-block"
import { getContent, mediaSrc } from "@/lib/live-content"
import { PrereqPanel } from "@/components/lab/prereq-panel"
import { CatchupCard } from "@/components/lab/fast-forward"
import { ModuleStatus } from "@/components/lab/module-status"
import { ExternalAccessNotice } from "@/components/lab/external-access-notice"
import { ModelsBuildingNotice } from "@/components/lab/setup-progress"
import { PgConnectionPanel } from "@/components/lab/pg-connection-panel"
import { currentUser } from "@/lib/lab"
import { getLabMode, namespaceOf } from "@/lib/lab-mode"
import { scopeDeep, SHARED_MODULES, SHARED_NAMESPACE } from "@/lib/lab-scope"

export const dynamic = "force-dynamic"

export default async function ModulePage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params
  const content = await getContent()
  const MODULES = content.modules
  const CATCHUPS = content.catchups
  const found = MODULES.find((x) => x.code === code)
  if (!found) notFound()
  // multi-user lab: the steps, prompts and SQL name the attendee's own LAB_<USER> database
  const [mode, userNs] = await Promise.all([getLabMode(), currentUser().then(namespaceOf)])
  // a shared module (DE3) is built once for the room: its steps keep the shared BANKING_HOL names
  const shared = mode === "MULTI" && !!SHARED_MODULES[found.code]
  const ns = shared ? SHARED_NAMESPACE : userNs
  const m = scopeDeep(found, ns)
  const sharedNote = shared ? SHARED_MODULES[m.code] : undefined
  const checks = content.checks[m.code] ?? []
  const hasPrereqs = (content.prereqs[m.code] ?? []).length > 0
  const idx = MODULES.findIndex((x) => x.code === code)
  const next = MODULES[idx + 1]
  // catch-up scripts and other modules' answer keys (e.g. ops1.sql) named in the Prerequisites row,
  // in the order the row names them
  const fileOf = (path: string) => path.split("/").pop()!
  const answerKeys = MODULES.filter((x) => x.code !== m.code && x.sqlPath && x.sql)
    .map((x) => ({ name: `${x.code} answer key`, sqlPath: x.sqlPath, sql: x.sql }))
  const relevantCatchups = scopeDeep([...CATCHUPS, ...answerKeys], ns)
    .filter((c) => m.prerequisites.includes(fileOf(c.sqlPath)))
    .sort((a, b) => m.prerequisites.indexOf(fileOf(a.sqlPath)) - m.prerequisites.indexOf(fileOf(b.sqlPath)))

  // only the real catch-ups run from the button, not other modules' answer keys (in the row's order)
  const runnable = relevantCatchups.flatMap((r) => CATCHUPS.filter((c) => c.sqlPath === r.sqlPath))
    .map((c) => ({ id: c.id, label: c.label ?? c.name, detail: c.detail ?? "what the module leaves behind" }))

  return (
    <main className="mx-auto w-full max-w-7xl space-y-6 px-4 py-6 sm:px-6 sm:py-10 lg:px-8">
      <Button asChild variant="ghost" size="sm" className="-ml-2">
        <Link href={LABS_HREF}><ArrowLeft className="h-4 w-4" />All modules</Link>
      </Button>
      <PageHeader
        eyebrow={`${m.code} · ${m.persona}`}
        title={m.title}
        description={m.question}
        actions={
          <div className="flex items-center gap-2">
            {m.minutes ? <Badge variant="outline" className="gap-1"><Clock className="h-3 w-3" />{m.minutes} min</Badge> : null}
          </div>
        }
      />

      <ExternalAccessNotice code={m.code} />
      <ModelsBuildingNotice code={m.code} />
      {mode === "MULTI" && !shared && ns.db !== "BANKING_HOL" && (
        <p className="rounded-md border border-primary/30 bg-primary/5 px-3 py-2 text-xs">
          <span className="font-semibold">You build in your own database, {ns.db}.</span> The steps below already name it
          (where the shared lab says BANKING_HOL.ANALYTICS, you use {ns.db}.ANALYTICS). Source data stays in BANKING_HOL.RAW_DATA.
          In a notebook, change BANKING_HOL to {ns.db} for anything you create.
        </p>
      )}
      {sharedNote && (
        <p className="rounded-md border border-warning/40 bg-warning/10 px-3 py-2 text-xs"><span className="font-semibold">Shared in this lab. </span>{sharedNote}</p>
      )}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_380px]">
        <div className="min-w-0 space-y-6">
          <Card>
            <CardHeader><CardTitle>What you'll build</CardTitle></CardHeader>
            <CardContent className="space-y-4 text-sm">
              <ul className="list-disc space-y-1 pl-5">{m.build.map((b) => <li key={b}><InlineMd text={b} /></li>)}</ul>
              {!hasPrereqs && (
                <div className="rounded-md bg-muted/60 p-3 text-xs">
                  <span className="font-semibold">Prerequisites: </span><InlineMd text={m.prerequisites} />
                </div>
              )}
              {m.basedOn && (
                <p className="text-xs text-muted-foreground">
                  <span className="font-semibold">Based on the Snowflake developer guide </span><InlineMd text={m.basedOn} />
                </p>
              )}
            </CardContent>
          </Card>

          {checks.length > 0 && <ModuleStatus code={m.code} />}

          {hasPrereqs && <PrereqPanel code={m.code} prerequisites={m.prerequisites} />}

          {runnable.length > 0 && <CatchupCard catchups={runnable} />}

          <Card>
            <CardHeader><CardTitle>Steps</CardTitle></CardHeader>
            <CardContent>
              <div className="mb-5 space-y-3">
                {/same session|C0 session|C1 session/i.test(m.steps[0]?.where ?? "") ? (
                <p className="rounded-md border border-primary/30 bg-primary/5 px-3 py-2 text-xs">
                  <span className="font-semibold">Carry on in your existing Cortex Code session</span> for this module, as the first step says. Don&apos;t start a new one: Cortex Code reuses what it has already worked out.
                </p>
                ) : (
                <p className="rounded-md border border-primary/30 bg-primary/5 px-3 py-2 text-xs">
                  <span className="font-semibold">Start a new Cortex Code session for this module</span> (<span className="font-semibold">New session</span> in the CoCo tab, or <span className="font-semibold">+</span> at the top of the Workspace sidebar, whichever the steps use). A fresh chat keeps Cortex Code focused.
                </p>
                )}
              </div>
              <ol className="space-y-6">
                {m.steps.map((s, i) => {
                  const check = checks.find((c) => c.id === s.checkId)
                  return (
                    <li key={s.title} id={`step-${i + 1}`} className="min-w-0 scroll-mt-20 space-y-3">
                      <div className="flex items-start gap-3">
                        <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary text-xs font-semibold text-primary-foreground">{i + 1}</span>
                        <div className="min-w-0 space-y-1">
                          <div className="font-medium"><InlineMd text={s.title} /></div>
                          {s.where && <div className="text-xs text-muted-foreground"><span className="font-semibold">Where: </span><InlineMd text={s.where} /></div>}
                          {s.body && <StepBody text={s.body} />}
                        </div>
                      </div>
                      <div className="space-y-3 pl-9">
                        {m.code === "DE3" && s.title.startsWith("Reveal the connection") && <PgConnectionPanel />}
                        {s.media && <StepMedia file={s.media} caption={s.mediaCaption} src={mediaSrc(s.media)} />}
                        {s.explainers?.map((e) => <Explainer key={e} id={e} />)}
                        {s.prompt && <PromptCard prompt={s.prompt} expect={s.expect} pasteInto={s.pasteInto} />}
                        {s.sql && <SqlBlock sql={s.sql} path="Run in a SQL file in the Workspace" />}
                        {!s.prompt && s.expect && <p className="text-xs"><span className="font-semibold">What you should see: </span><InlineMd text={s.expect} /></p>}
                        {check && <p className="text-xs text-muted-foreground">Then press <span className="font-semibold">Check my work</span>: {check.label}</p>}
                      </div>
                    </li>
                  )
                })}
              </ol>
            </CardContent>
          </Card>

          {relevantCatchups.map((c) => (
            <details key={c.sqlPath} className="rounded-lg border bg-card p-4">
              <summary className="cursor-pointer text-sm font-medium">Catch-up script: {c.name}</summary>
              <div className="mt-3"><SqlBlock sql={c.sql} path={c.sqlPath} /></div>
            </details>
          ))}
        </div>

        <aside className="min-w-0 space-y-6">
          {checks.length > 0 && <CheckPanel code={m.code} />}
          <Card>
            <CardHeader><CardTitle>Success looks like</CardTitle></CardHeader>
            <CardContent className="text-sm"><InlineMd text={m.check} /></CardContent>
          </Card>
          <Card>
            <CardHeader><CardTitle>In your bank</CardTitle></CardHeader>
            <CardContent className="text-sm text-muted-foreground"><InlineMd text={m.note} /></CardContent>
          </Card>
          {next && (
            <Button asChild variant="outline" className="w-full">
              <Link href={`/module/${next.code}`}>Next: {next.code} {next.title}</Link>
            </Button>
          )}
        </aside>
      </div>
    </main>
  )
}
