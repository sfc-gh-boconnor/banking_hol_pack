'use client';
// Ask about the investigations in plain English: Cortex Analyst writes SQL from the
// SV_FRAUD_INVESTIGATIONS semantic view, the app runs it with your access and shows both.
import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { ChevronDown, Send } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { formatValue, isNumeric } from '@/lib/format';

type Answer = { answer: string; sql: string | null; rows: Record<string, unknown>[]; columns: string[]; suggestions: string[]; error?: string };
const STARTERS = [
  'Which cities have the most fraud cases and the highest losses?',
  'How many mentions are waiting for review by source?',
  'Which mule accounts received the most scam money?',
];

export function AskPanel() {
  const [q, setQ] = useState('');
  const ask = useMutation({
    mutationFn: async (question: string) => {
      const r = await fetch('/api/ask', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ question }) });
      const body = await r.json();
      if (!r.ok) throw new Error(body.error ?? 'Request failed');
      return body as Answer;
    },
  });
  const go = (question: string) => { setQ(question); if (question.trim()) ask.mutate(question); };
  const a = ask.data;

  return (
    <div className="space-y-3">
      <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); go(q); }}>
        <label htmlFor="ask" className="sr-only">Ask a question</label>
        <input id="ask" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Ask about cases, losses, mule accounts or the queue"
          className="min-w-0 flex-1 rounded-md border bg-card px-3 py-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring" />
        <Button type="submit" disabled={ask.isPending || !q.trim()}><Send className="size-4" />{ask.isPending ? 'Asking\u2026' : 'Ask'}</Button>
      </form>
      {!a && !ask.isPending && (
        <div className="flex flex-wrap gap-2">
          {STARTERS.map((s) => <button key={s} onClick={() => go(s)} className="rounded-full border bg-card px-3 py-1 text-xs hover:border-[var(--brand)] focus-visible:ring-2 focus-visible:ring-ring">{s}</button>)}
        </div>
      )}
      {ask.error && <p className="text-sm text-destructive">{ask.error.message}</p>}
      {a && (
        <div className="space-y-3 animate-rise">
          {a.answer && <p className="text-sm">{a.answer}</p>}
          {a.error && <p className="text-sm text-destructive">{a.error}</p>}
          {a.rows.length > 0 && (
            <Table striped>
              <TableHeader><TableRow>{a.columns.map((c) => <TableHead key={c} numeric={isNumeric(a.rows[0]?.[c])}>{c.replaceAll('_', ' ').toLowerCase()}</TableHead>)}</TableRow></TableHeader>
              <TableBody>{a.rows.slice(0, 15).map((r, i) => (
                <TableRow key={i}>{a.columns.map((c) => <TableCell key={c} numeric={isNumeric(r[c])}>{formatValue(r[c])}</TableCell>)}</TableRow>
              ))}</TableBody>
            </Table>
          )}
          {a.sql && (
            <details className="group rounded-md border bg-card text-xs">
              <summary className="flex cursor-pointer items-center gap-1 px-3 py-2 text-muted-foreground"><ChevronDown className="size-3.5 transition group-open:rotate-180" />SQL Cortex Analyst wrote</summary>
              <pre className="overflow-x-auto px-3 pb-3 font-mono whitespace-pre-wrap">{a.sql}</pre>
            </details>
          )}
          {a.suggestions.length > 0 && (
            <div className="flex flex-wrap gap-2">{a.suggestions.map((s) => <button key={s} onClick={() => go(s)} className="rounded-full border bg-card px-3 py-1 text-xs hover:border-[var(--brand)]">{s}</button>)}</div>
          )}
        </div>
      )}
    </div>
  );
}
