'use client';
// The investigator's decision for this mention, saved by the recordDecision server action.
import { useActionState, useEffect } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { Check, ShieldAlert, X } from 'lucide-react';
import { recordDecision, type DecisionResult } from '@/app/actions';
import { Button } from '@/components/ui/button';

const OPTIONS = [
  { value: 'CONFIRMED', label: 'Confirm match', icon: Check, variant: 'default' as const },
  { value: 'REJECTED', label: 'Not our customer', icon: X, variant: 'outline' as const },
  { value: 'ESCALATED', label: 'Escalate', icon: ShieldAlert, variant: 'destructive' as const },
];
const PAST: Record<string, string> = { CONFIRMED: 'Confirmed as a match', REJECTED: 'Not our customer', ESCALATED: 'Escalated' };

export function DecisionForm({ mentionId, customerId, current }: {
  mentionId: string; customerId: string | null;
  current: { decision: string; by: string | null; at: string | null; note: string | null } | null;
}) {
  const [state, action, pending] = useActionState<DecisionResult | null, FormData>(recordDecision, null);
  const shown = state?.ok ? { decision: state.decision, by: state.by } : current;
  // keep this case on screen after saving (the queue's default pick moves on to the next open one)
  const router = useRouter(), path = usePathname(), params = useSearchParams();
  useEffect(() => {
    if (!state?.ok || params.get('m') === mentionId) return;
    const next = new URLSearchParams(params); next.set('m', mentionId);
    router.replace(`${path}?${next}`, { scroll: false });
  }, [state, mentionId, params, path, router]);

  return (
    <form action={action} className="space-y-2">
      <input type="hidden" name="mentionId" value={mentionId} />
      <input type="hidden" name="customerId" value={customerId ?? ''} />
      <label htmlFor="note" className="sr-only">Note</label>
      <input id="note" name="note" placeholder="Note for the file (optional)" maxLength={1000}
        className="w-full rounded-md border bg-card px-3 py-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring" />
      <div className="flex flex-wrap gap-2">
        {OPTIONS.map((o) => (
          <Button key={o.value} type="submit" name="decision" value={o.value} variant={o.variant} size="sm" disabled={pending}>
            <o.icon className="size-4" />{o.label}
          </Button>
        ))}
      </div>
      <p className="min-h-5 text-xs text-muted-foreground" aria-live="polite">
        {pending ? 'Saving\u2026' : state && !state.ok ? <span className="text-destructive">{state.error}</span>
          : shown ? <><strong className="text-foreground">{PAST[shown.decision] ?? shown.decision}</strong>{shown.by && ` by ${shown.by}`}{state?.ok && ', just now'}</> : 'No decision yet.'}
      </p>
    </form>
  );
}
