'use client';
// Case notes, SAR narratives and complaints for the candidate, read with the viewer's rights,
// plus an AI summary of what the viewer is allowed to read.
import { useMutation, useQuery } from '@tanstack/react-query';
import { Sparkles } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { Markdown } from '@/components/markdown';

type Row = { EVIDENCE_TYPE: string; REF_ID: string; EVIDENCE_DAY: string; TOPIC: string | null; TEXT: string | null };
const RESTRICTED = '[restricted: full investigators only]';
const KIND: Record<string, string> = { CASE_NOTE: 'Case note', SAR: 'SAR', COMPLAINT: 'Complaint' };

async function getJson<T>(url: string, init?: RequestInit): Promise<T> {
  const r = await fetch(url, init);
  const body = await r.json();
  if (!r.ok || body.error) throw new Error(body.error ?? 'Request failed');
  return body;
}

export function EvidencePanel({ customerId }: { customerId: string }) {
  const evidence = useQuery({
    queryKey: ['evidence', customerId],
    queryFn: () => getJson<{ rows: Row[]; identity: 'caller' | 'dev' }>(`/api/evidence?customer=${encodeURIComponent(customerId)}`),
  });
  const summary = useMutation({
    mutationFn: () => getJson<{ summary: string; restricted?: boolean }>('/api/summary', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ customer: customerId }),
    }),
  });

  if (evidence.isPending) return <div className="space-y-2"><Skeleton className="h-16" /><Skeleton className="h-16" /></div>;
  if (evidence.error) return <p className="text-sm text-destructive">{evidence.error.message}</p>;
  const rows = evidence.data.rows;
  const restricted = rows.some((r) => r.TEXT === RESTRICTED);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" variant="outline" onClick={() => summary.mutate()} disabled={summary.isPending || rows.length === 0}>
          <Sparkles className="size-4" /> {summary.isPending ? 'Summarising\u2026' : 'Summarise with AI'}
        </Button>
        <span className="text-xs text-muted-foreground">
          {rows.length} item{rows.length === 1 ? '' : 's'}, read {evidence.data.identity === 'caller' ? 'with your access' : 'with the developer\u2019s access (preview)'}
          {restricted && ' \u00b7 text restricted to full investigators'}
        </span>
      </div>
      {summary.data && <Markdown text={summary.data.summary} className="space-y-1 rounded-md border-l-4 border-[var(--brand)] bg-[var(--brand)]/8 p-3 text-sm animate-rise" />}
      {summary.error && <p className="text-sm text-destructive">{summary.error.message}</p>}
      {rows.length === 0 && <p className="text-sm text-muted-foreground">No case notes, SARs or complaints for this customer.</p>}
      <ol className="space-y-2">
        {rows.map((r) => (
          <li key={r.EVIDENCE_TYPE + r.REF_ID} className="rounded-md bg-card p-3 text-sm shadow-[0_1px_0_var(--border)]">
            <div className="flex flex-wrap items-baseline gap-x-2 text-xs text-muted-foreground">
              <strong className="text-foreground">{KIND[r.EVIDENCE_TYPE] ?? r.EVIDENCE_TYPE}</strong>
              <span>{r.REF_ID}</span><span>{r.EVIDENCE_DAY}</span>{r.TOPIC && <span>{r.TOPIC.replaceAll('_', ' ').toLowerCase()}</span>}
            </div>
            {r.TEXT === RESTRICTED || !r.TEXT ? <p className="mt-1 italic text-muted-foreground">{r.TEXT}</p>
              : <details className="group mt-1"><summary className="cursor-pointer list-none"><Markdown text={r.TEXT} className="space-y-1 line-clamp-4 group-open:line-clamp-none" /><span className="text-xs text-[var(--brand-deep)] group-open:hidden">Read all</span></summary></details>}
          </li>
        ))}
      </ol>
    </div>
  );
}
