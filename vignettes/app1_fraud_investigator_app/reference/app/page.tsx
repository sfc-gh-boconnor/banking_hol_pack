import Link from 'next/link';
import { Suspense } from 'react';
import { isSarError } from '@snowflake/sar-sdk';
import { loadCase, loadCounts, loadHistory, loadMap, loadNetwork, loadQueue, SUGGESTIONS, viewer, type Suggestion } from '@/lib/data';
import { formatGbp } from '@/lib/format';
import { CaseMap } from '@/components/case-map';
import { NetworkGraph } from '@/components/network-graph';
import { EvidencePanel } from '@/components/evidence-panel';
import { DecisionForm } from '@/components/decision-form';
import { AskPanel } from '@/components/ask-panel';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';

export const dynamic = 'force-dynamic';

const TAB: Record<Suggestion, string> = { REVIEW: 'To review', MATCH: 'Suggested match', NO_MATCH: 'No match' };
const SOURCE: Record<string, string> = { POLICE_REPORT: 'Police report', WATCHLIST: 'Watchlist', BANK_REFERRAL: 'Bank referral', DISPUTE_FORM: 'Dispute form' };
const DONE: Record<string, string> = { CONFIRMED: 'Confirmed', REJECTED: 'Not ours', ESCALATED: 'Escalated' };

export default async function Page({ searchParams }: { searchParams: Promise<{ s?: string; m?: string }> }) {
  const sp = await searchParams;
  const s = (SUGGESTIONS as readonly string[]).includes(sp.s ?? '') ? (sp.s as Suggestion) : 'REVIEW';
  let counts, queue, who;
  try {
    [counts, queue, who] = await Promise.all([loadCounts(), loadQueue(s), viewer()]);
  } catch (e) {
    console.error(new Date().toISOString(), 'queue failed', e);
    const code = isSarError(e) ? e.details.errorCode : undefined;
    return <Problem>{code === '002003' ? 'The review queue isn\u2019t there yet. Build it in APP0, or press Fast-forward on the APP1 page.' : 'The review queue could not be loaded.'}</Problem>;
  }
  const selected = queue.find((q) => q.MENTION_ID === sp.m) ?? queue.find((q) => !q.DECISION) ?? queue[0];

  return (
    <div className="min-h-screen">
      <header className="border-b bg-[var(--ink)] text-[var(--paper)]">
        <div className="mx-auto flex max-w-[1400px] flex-wrap items-center gap-x-6 gap-y-2 px-5 py-3">
          <div className="flex items-center gap-2.5">
            <img src="/icon.svg" alt="" className="size-7" />
            <span className="font-display text-lg tracking-tight">Fraud Investigator</span>
          </div>
          <nav className="flex gap-1" aria-label="Queue">
            {SUGGESTIONS.map((k) => (
              <Link key={k} href={`/?s=${k}`} aria-current={k === s ? 'page' : undefined}
                className={cn('rounded-full px-3 py-1 text-sm transition', k === s ? 'bg-[var(--paper)] text-[var(--ink)]' : 'text-[var(--paper)]/75 hover:text-[var(--paper)]')}>
                {TAB[k]} <span className="tabular-nums opacity-70">{counts[k]?.open ?? 0}</span>
              </Link>
            ))}
          </nav>
          <span className="ml-auto text-xs text-[var(--paper)]/70">
            Signed in as <strong className="text-[var(--paper)]">{who.user}</strong>{who.identity === 'dev' && ' (preview)'}
          </span>
        </div>
      </header>

      <main className="mx-auto grid max-w-[1400px] gap-5 px-5 py-5 lg:grid-cols-[340px_minmax(0,1fr)]">
        <aside className="order-2 min-w-0 max-h-[50vh] overflow-y-auto lg:order-none lg:sticky lg:top-5 lg:max-h-[calc(100vh-6rem)]" aria-label="Review queue">
          <p className="mb-2 text-sm text-muted-foreground">
            <strong className="text-foreground">{counts[s]?.open ?? 0} of {counts[s]?.n ?? 0}</strong> {TAB[s].toLowerCase()} still need a decision.
          </p>
          <ul className="space-y-1.5">
            {queue.map((q) => (
              <li key={q.MENTION_ID}>
                <Link href={`/?s=${s}&m=${q.MENTION_ID}`} scroll={false} aria-current={q.MENTION_ID === selected?.MENTION_ID ? 'true' : undefined}
                  className={cn('block rounded-md border px-3 py-2 transition hover:border-[var(--brand)]',
                    q.MENTION_ID === selected?.MENTION_ID ? 'border-[var(--brand)] bg-card shadow-sm' : 'bg-card/60', q.DECISION && 'opacity-60')}>
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="truncate font-medium">{q.NAME_AS_WRITTEN}</span>
                    <span className="shrink-0 text-xs tabular-nums text-muted-foreground">{q.SCORE}</span>
                  </div>
                  <div className="flex items-center gap-2 text-xs text-muted-foreground">
                    <span className="truncate">{[SOURCE[q.SOURCE] ?? q.SOURCE, q.TOWN].filter(Boolean).join(' · ')}</span>
                    {Number(q.CANDIDATE_FRAUD_CASES) > 0 && <span className="shrink-0 rounded bg-[var(--signal)]/12 px-1.5 text-[var(--signal)]">fraud history</span>}
                    {q.DECISION && <span className="ml-auto shrink-0">{DONE[q.DECISION] ?? q.DECISION}</span>}
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        </aside>

        <section className="order-1 min-w-0 space-y-5 lg:order-none">
          {selected ? (
            <Suspense key={selected.MENTION_ID} fallback={<Skeleton className="h-[640px]" />}>
              <CaseFile mentionId={selected.MENTION_ID} />
            </Suspense>
          ) : <Problem>No mentions in this queue.</Problem>}
          <Panel title="Ask about the investigations" note="Cortex Analyst over SV_FRAUD_INVESTIGATIONS, answered with your access">
            <AskPanel />
          </Panel>
        </section>
      </main>
    </div>
  );
}

async function CaseFile({ mentionId }: { mentionId: string }) {
  const c = await loadCase(mentionId);
  if (!c) return <Problem>That mention is no longer in the queue.</Problem>;
  const [map, net, history] = await Promise.all([
    loadMap(mentionId), loadNetwork(mentionId), c.CANDIDATE_CUSTOMER_ID ? loadHistory(c.CANDIDATE_CUSTOMER_ID) : Promise.resolve([]),
  ]);
  const checks = [
    { label: 'Date of birth', ok: c.DOB_MATCH, mention: c.DOB_AS_WRITTEN, ours: c.CANDIDATE_DOB ? new Date(c.CANDIDATE_DOB).toLocaleDateString('en-GB') : '\u2014' },
    { label: 'Town', ok: c.TOWN_MATCH, mention: c.TOWN, ours: c.CANDIDATE_CITY ?? '\u2014' },
    { label: 'Name', ok: Number(c.NAME_SIM) >= 90, mention: c.NAME_AS_WRITTEN, ours: c.CANDIDATE_NAME ?? '\u2014', extra: c.NAME_SIM ? `${c.NAME_SIM}% alike` : undefined },
  ];
  const loss = history.reduce((t, h) => t + Number(h.LOSS_GBP || 0), 0);

  return (
    <article className="space-y-5 animate-rise">
      <div className="rounded-lg bg-card p-5 shadow-[0_1px_0_var(--border),0_8px_24px_-12px_rgb(0_0_0/0.15)]">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <p className="text-xs tracking-wide text-muted-foreground">{SOURCE[c.SOURCE] ?? c.SOURCE} · {c.MENTION_ID}</p>
            <h1 className="font-display text-3xl leading-tight tracking-tight break-words">{c.NAME_AS_WRITTEN}</h1>
            <p className="mt-1 text-sm text-muted-foreground">{c.SOURCE_DESCRIPTION}</p>
          </div>
          <div className="text-right">
            <div className="font-display text-5xl leading-none tabular-nums text-[var(--brand-deep)]">{c.SCORE}</div>
            <div className="text-xs text-muted-foreground">match score · suggested <strong className="text-foreground">{TAB[c.SUGGESTED as Suggestion]?.toLowerCase() ?? c.SUGGESTED}</strong></div>
          </div>
        </div>
        <details className="mt-3 rounded-md bg-[var(--paper-deep)] px-3 py-2 text-sm">
          <summary className="cursor-pointer text-xs text-muted-foreground">Why this score</summary>
          <table className="mt-2 w-full max-w-md tabular-nums">
            <tbody>
              <tr><td>Date of birth matches</td><td className="text-right">{c.DOB_MATCH ? 50 : 0}</td><td className="pl-3 text-xs text-muted-foreground">50 if it matches</td></tr>
              <tr><td>Town matches</td><td className="text-right">{c.TOWN_MATCH ? 20 : 0}</td><td className="pl-3 text-xs text-muted-foreground">20 if it matches</td></tr>
              <tr><td>Name {c.NAME_SIM ?? 0}% alike</td><td className="text-right">{(0.3 * Number(c.NAME_SIM ?? 0)).toFixed(1)}</td><td className="pl-3 text-xs text-muted-foreground">0.3 x similarity</td></tr>
              <tr className="border-t font-medium"><td>Score</td><td className="text-right">{c.SCORE}</td><td /></tr>
            </tbody>
          </table>
          <p className="mt-1 text-xs text-muted-foreground">MATCH is 75 or more, REVIEW 45 to 74, otherwise NO_MATCH. A suggestion only: the investigator decides.</p>
        </details>
        <div className="mt-4 grid gap-2 sm:grid-cols-3">
          {checks.map((k) => (
            <div key={k.label} className={cn('min-w-0 rounded-md border-l-4 bg-[var(--paper-deep)] px-3 py-2', k.ok ? 'border-[var(--success)]' : 'border-[var(--muted-foreground)]/40')}>
              <div className="flex justify-between text-xs text-muted-foreground"><span>{k.label}</span><span>{k.ok ? 'matches' : k.extra ?? 'differs'}</span></div>
              <div className="truncate text-sm">{k.mention}</div>
              <div className="truncate text-sm text-muted-foreground">ours: {k.ours}</div>
            </div>
          ))}
        </div>
        <div className="mt-4 flex flex-wrap items-end justify-between gap-4">
          <div className="text-sm">
            {c.CANDIDATE_NAME ? <>Best candidate: <strong>{c.CANDIDATE_NAME}</strong> ({c.CANDIDATE_CUSTOMER_ID}), {c.CANDIDATE_CITY}</> : 'No candidate customer found.'}
            {history.length > 0
              ? <p className="text-[var(--signal)]">{history.length} fraud case{history.length > 1 ? 's' : ''} on file, {formatGbp(loss)} lost: {history.map((h) => `${h.FRAUD_TYPE.replaceAll('_', ' ').toLowerCase()} (${h.REPORTED})`).join(', ')}</p>
              : <p className="text-muted-foreground">No fraud cases on file.</p>}
          </div>
          <div className="w-full max-w-md">
            <DecisionForm mentionId={c.MENTION_ID} customerId={c.CANDIDATE_CUSTOMER_ID}
              current={c.DECISION ? { decision: c.DECISION, by: c.DECIDED_BY, at: c.DECIDED_AT, note: c.NOTE } : null} />
          </div>
        </div>
      </div>

      <div className="grid gap-5">
        <Panel title="Where they are" note="Mention town, candidate's home and branch, customers per hexagon">
          <CaseMap data={map} height={440} />
        </Panel>
        <Panel title="Who they're linked to" note="From FRAUD_NETWORK_EDGES">
          <NetworkGraph nodes={net.nodes} edges={net.edges} root={c.MENTION_ID} height={440} />
        </Panel>
      </div>

      {c.CANDIDATE_CUSTOMER_ID && (
        <Panel title="The evidence" note="Case notes, SARs and complaints, read with your access">
          <EvidencePanel customerId={c.CANDIDATE_CUSTOMER_ID} />
        </Panel>
      )}
    </article>
  );
}

function Panel({ title, note, children }: { title: string; note?: string; children: React.ReactNode }) {
  return (
    <section className="min-w-0 rounded-lg bg-card p-4 shadow-[0_1px_0_var(--border)]">
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-3">
        <h2 className="font-display text-lg tracking-tight">{title}</h2>
        {note && <span className="text-xs text-muted-foreground">{note}</span>}
      </div>
      {children}
    </section>
  );
}

function Problem({ children }: { children: React.ReactNode }) {
  return <div className="mx-auto mt-16 max-w-lg rounded-lg bg-card p-6 text-center text-sm shadow-[0_1px_0_var(--border)]">{children}</div>;
}
