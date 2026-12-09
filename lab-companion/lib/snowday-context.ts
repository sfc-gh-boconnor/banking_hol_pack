// Server-only: what the Snowday builder and attendee home need from the lab content.
import { getContent } from "@/lib/live-content"
import { dependencies, type ModuleInfo } from "@/lib/snowday"

export async function snowdayContext() {
  const content = await getContent()
  const { needs, fastForward } = dependencies(content.modules, content.catchups)
  const modules: ModuleInfo[] = content.modules.map((m) => ({ code: m.code, title: m.title, minutes: m.minutes, persona: m.persona, fastForward: fastForward.has(m.code) }))
  return { content, modules, byCode: new Map(modules.map((m) => [m.code, m])), needs, codes: new Set(modules.map((m) => m.code)) }
}
