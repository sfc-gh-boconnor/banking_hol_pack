"use client"

import type React from "react"
import { cn } from "@/lib/utils"

export function Field({ className, ...p }: React.InputHTMLAttributes<HTMLInputElement>) {
  return <input {...p} className={cn("h-10 w-full rounded-md border bg-background px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring", className)} />
}

export function Area({ className, ...p }: React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea {...p} className={cn("min-h-20 w-full rounded-md border bg-background px-3 py-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring", className)} />
}

export function Label({ children, hint }: { children: React.ReactNode; hint?: string }) {
  return (
    <label className="block text-xs font-semibold uppercase tracking-wide text-muted-foreground">
      {children}
      {hint && <span className="ml-1 font-normal normal-case tracking-normal">{hint}</span>}
    </label>
  )
}

/** A save or error line under a form. */
export function Status({ busy, error, done }: { busy?: boolean; error?: string | null; done?: string | null }) {
  if (busy) return <p className="text-sm text-muted-foreground">Working...</p>
  if (error) return <p role="alert" className="text-sm text-destructive">{error}</p>
  if (done) return <p className="text-sm text-success">{done}</p>
  return null
}

/** The page-level load failure or "not on a team" message. */
export function Notice({ tone = "info", children }: { tone?: "info" | "warn" | "error"; children: React.ReactNode }) {
  return (
    <div
      role={tone === "error" ? "alert" : undefined}
      className={cn("rounded-lg border p-4 text-sm leading-relaxed", tone === "error" && "border-destructive/40 bg-destructive/5", tone === "warn" && "border-warning/40 bg-warning/10", tone === "info" && "border-primary/30 bg-primary/5")}
    >
      {children}
    </div>
  )
}

export function errorText(e: unknown): string {
  return e instanceof Error ? e.message : String(e)
}
