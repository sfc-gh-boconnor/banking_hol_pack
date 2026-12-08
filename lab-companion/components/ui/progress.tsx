import { cn } from "@/lib/utils"

/** A plain progress bar: value of max, with an optional label above it. */
export function Progress({ value, max, label, className }: { value: number; max: number; label?: string; className?: string }) {
  const pct = max > 0 ? Math.min(100, Math.round((value / max) * 100)) : 0
  return (
    <div className={cn("space-y-1", className)} role="progressbar" aria-valuemin={0} aria-valuemax={max} aria-valuenow={value} aria-label={label}>
      {label && <div className="flex justify-between text-xs text-muted-foreground"><span>{label}</span><span>{pct}%</span></div>}
      <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
        <div className="h-full rounded-full bg-primary transition-all duration-500" style={{ width: `${pct}%` }} />
      </div>
    </div>
  )
}
