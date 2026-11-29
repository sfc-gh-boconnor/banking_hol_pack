'use client';
// Who the mention is linked to: the candidate customer, their cases and SARs, mule accounts
// they paid, the controllers and devices behind those accounts, and scam victims next door.
// Laid out with a small, deterministic force simulation (no extra packages).
import { useMemo, useState } from 'react';
import type { NetEdge, NetNode } from '@/lib/data';
import { formatGbp } from '@/lib/format';
import { useElementWidth } from '@/components/use-element-width';

const STYLE: Record<string, { color: string; label: string; r: number }> = {
  MENTION: { color: 'var(--signal)', label: 'Outside mention', r: 11 },
  CUSTOMER: { color: 'var(--brand-deep)', label: 'Customer', r: 8 },
  MULE: { color: 'var(--warning)', label: 'Mule account', r: 9 },
  CONTROLLER: { color: 'var(--ink)', label: 'Controller', r: 10 },
  DEVICE: { color: 'var(--muted-foreground)', label: 'Shared device', r: 6 },
  CASE: { color: 'var(--chart-2)', label: 'Fraud case', r: 6 },
  SAR: { color: 'var(--chart-5)', label: 'SAR', r: 6 },
};
const EDGE_LABEL: Record<string, string> = {
  MAY_BE: 'may be', PAID: 'paid', MOVED_ON: 'moved money on to', SAME_DEVICE: 'logged in from',
  REPORTED: 'reported', SAR_FILED: 'SAR filed', NEIGHBOUR: 'lives near',
};

function layout(nodes: NetNode[], edges: NetEdge[], W: number, H: number, root: string) {
  const idx = new Map(nodes.map((n, i) => [n.NODE_ID, i]));
  // start on rings by hop, spread by a stable hash so the same case always looks the same
  const pos = nodes.map((n, i) => {
    const a = (i * 2.399963) % (2 * Math.PI);
    const r = n.NODE_ID === root ? 0 : 60 + 70 * n.HOP;
    return { x: W / 2 + r * Math.cos(a), y: H / 2 + r * Math.sin(a), vx: 0, vy: 0 };
  });
  const links = edges.map((e) => [idx.get(e.SOURCE), idx.get(e.TARGET)] as const).filter(([a, b]) => a != null && b != null) as [number, number][];
  for (let step = 0; step < 300; step++) {
    const alpha = 1 - step / 300;
    for (let i = 0; i < pos.length; i++)
      for (let j = i + 1; j < pos.length; j++) {
        const dx = pos[j].x - pos[i].x, dy = pos[j].y - pos[i].y, d2 = Math.max(dx * dx + dy * dy, 25);
        const f = (1600 / d2) * alpha;
        pos[i].vx -= dx * f / Math.sqrt(d2); pos[i].vy -= dy * f / Math.sqrt(d2);
        pos[j].vx += dx * f / Math.sqrt(d2); pos[j].vy += dy * f / Math.sqrt(d2);
      }
    for (const [a, b] of links) {
      const dx = pos[b].x - pos[a].x, dy = pos[b].y - pos[a].y, d = Math.max(Math.hypot(dx, dy), 1);
      const f = ((d - 70) / d) * 0.08 * alpha;
      pos[a].vx += dx * f; pos[a].vy += dy * f; pos[b].vx -= dx * f; pos[b].vy -= dy * f;
    }
    for (const p of pos) {
      p.vx += (W / 2 - p.x) * 0.004 * alpha; p.vy += (H / 2 - p.y) * 0.004 * alpha;
      p.x = Math.min(W - 16, Math.max(16, p.x + p.vx)); p.y = Math.min(H - 16, Math.max(16, p.y + p.vy));
      p.vx *= 0.6; p.vy *= 0.6;
    }
  }
  const r0 = idx.get(root);
  if (r0 != null) { const dx = W / 2 - pos[r0].x, dy = H / 2 - pos[r0].y; for (const p of pos) { p.x = Math.min(W - 16, Math.max(16, p.x + dx)); p.y = Math.min(H - 16, Math.max(16, p.y + dy)); } }
  return { pos, links };
}

export function NetworkGraph({ nodes, edges, root, height = 360 }: { nodes: NetNode[]; edges: NetEdge[]; root: string; height?: number }) {
  const [box, width] = useElementWidth();
  const W = Math.max(width, 280), H = height;
  const { pos, links } = useMemo(() => layout(nodes, edges, W, H, root), [nodes, edges, W, H, root]);
  const [picked, setPicked] = useState<string | null>(null);
  const sel = nodes.find((n) => n.NODE_ID === picked) ?? null;
  const selEdges = sel ? edges.filter((e) => e.SOURCE === sel.NODE_ID || e.TARGET === sel.NODE_ID) : [];
  const types = [...new Set(nodes.map((n) => n.NODE_TYPE))];
  const name = (id: string) => nodes.find((n) => n.NODE_ID === id)?.LABEL ?? id;

  if (nodes.length <= 1) return <div style={{ height: H }} className="grid place-items-center rounded-md bg-[var(--paper-deep)] text-sm text-muted-foreground">No links found for this mention.</div>;

  return (
    <div ref={box} className="min-w-0">
      <svg width={W} height={H} className="block rounded-md bg-[var(--paper-deep)]" role="img"
        aria-label={`Network of ${nodes.length} people, accounts and records linked to this mention`}>
        {links.map(([a, b], i) => {
          const hot = sel && (nodes[a].NODE_ID === sel.NODE_ID || nodes[b].NODE_ID === sel.NODE_ID);
          return <line key={i} x1={pos[a].x} y1={pos[a].y} x2={pos[b].x} y2={pos[b].y}
            stroke={hot ? 'var(--ink)' : 'var(--muted-foreground)'} strokeOpacity={hot ? 0.9 : 0.35} strokeWidth={hot ? 1.8 : 1}
            strokeDasharray={edges[i]?.EDGE_TYPE === 'NEIGHBOUR' || edges[i]?.EDGE_TYPE === 'MAY_BE' ? '3 3' : undefined}>
            <title>{`${nodes[a].LABEL} ${EDGE_LABEL[edges[i]?.EDGE_TYPE] ?? ''} ${nodes[b].LABEL}`}</title></line>;
        })}
        {nodes.map((n, i) => {
          const s = STYLE[n.NODE_TYPE] ?? STYLE.CASE;
          const on = n.NODE_ID === picked;
          return (
            <g key={n.NODE_ID} transform={`translate(${pos[i].x},${pos[i].y})`} onClick={() => setPicked(on ? null : n.NODE_ID)}
              onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') setPicked(on ? null : n.NODE_ID); }}
              tabIndex={0} role="button" aria-label={`${s.label}: ${n.LABEL}`} className="cursor-pointer outline-none [&:focus-visible>circle]:stroke-[var(--ring)]">
              <circle r={s.r + (on ? 3 : 0)} fill={s.color} stroke="var(--paper)" strokeWidth={2}><title>{`${s.label}: ${n.LABEL}${n.DETAIL ? ` (${n.DETAIL})` : ''}${n.AMOUNT_GBP != null ? `, ${formatGbp(n.AMOUNT_GBP)}` : ''}`}</title></circle>
              {(n.NODE_TYPE === 'MENTION' || n.NODE_TYPE === 'CONTROLLER' || n.HOP <= 1 || on) && (
                <text y={-s.r - 5} textAnchor="middle" className="fill-foreground text-[10px] font-medium" style={{ paintOrder: 'stroke', stroke: 'var(--paper-deep)', strokeWidth: 3 }}>{n.LABEL}</text>
              )}
            </g>
          );
        })}
      </svg>
      <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground">
        {types.map((t) => <span key={t} className="inline-flex items-center gap-1.5"><span className="inline-block size-2.5 rounded-full" style={{ background: STYLE[t]?.color }} />{STYLE[t]?.label ?? t}</span>)}
        <span className="ml-auto">Click a dot for details</span>
      </div>
      {sel && (
        <div className="mt-3 rounded-md border bg-card p-3 text-sm animate-rise">
          <div className="flex items-baseline justify-between gap-2">
            <strong className="truncate">{sel.LABEL}</strong>
            <span className="shrink-0 text-xs text-muted-foreground">{STYLE[sel.NODE_TYPE]?.label}{sel.AMOUNT_GBP != null && ` \u00b7 ${formatGbp(sel.AMOUNT_GBP)}`}</span>
          </div>
          {sel.DETAIL && <p className="text-muted-foreground">{sel.DETAIL}</p>}
          <ul className="mt-1 space-y-0.5 text-xs">
            {selEdges.slice(0, 8).map((e, i) => (
              <li key={i}>{name(e.SOURCE)} <span className="text-muted-foreground">{EDGE_LABEL[e.EDGE_TYPE] ?? e.EDGE_TYPE}</span> {name(e.TARGET)}{e.AMOUNT_GBP != null && ` (${formatGbp(e.AMOUNT_GBP)})`}</li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
