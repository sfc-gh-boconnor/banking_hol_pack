// Shared by the /api/hackathon routes.
import { getLabFlavour } from "@/lib/hackathon"

export const json = (body: unknown, status = 200) => Response.json(body, { status })

export function fail(e: unknown, fallback: string, status = 500) {
  console.error(new Date().toISOString(), "[hackathon]", fallback, e)
  return json({ error: e instanceof Error ? e.message : fallback }, status)
}

export async function readBody(req: Request): Promise<Record<string, any>> {
  const b = await req.json().catch(() => ({}))
  return b && typeof b === "object" ? (b as Record<string, any>) : {}
}

/** A 409 response when the lab is not in hackathon mode, else null. */
export async function needHackathon(): Promise<Response | null> {
  return (await getLabFlavour()) === "HACKATHON" ? null : json({ error: "The lab is not in hackathon mode" }, 409)
}

export const str = (v: unknown, max: number): string => (typeof v === "string" ? v.trim().slice(0, max) : "")
