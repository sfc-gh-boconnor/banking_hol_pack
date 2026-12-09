import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { beforeEach, describe, expect, it, vi } from "vitest"
import Home from "@/app/page"
import { HeaderNav } from "@/components/header-nav"
import { LABS_HREF } from "@/lib/constants"

const { isLabAdmin, useLabMode } = vi.hoisted(() => ({ isLabAdmin: vi.fn(), useLabMode: vi.fn() }))
vi.mock("@/lib/lab-mode", () => ({ isLabAdmin }))
vi.mock("next/navigation", () => ({ usePathname: () => "/", redirect: (path: string) => { throw new Error(`Redirect: ${path}`) } }))
vi.mock("@/components/lab/use-lab-mode", () => ({ useLabMode }))
vi.mock("@/components/lab/use-helper-inbox", () => ({ useHelperInbox: () => ({ unread: [] }) }))
vi.mock("@/components/lab/snowday-home", () => ({ useAgenda: () => ({ data: { snowday: null } }) }))
vi.mock("@/components/lab/pathway-home", () => ({ PathwayHome: () => null }))
vi.mock("@/components/lab/welcome", () => ({ Welcome: () => null }))
vi.mock("@/components/lab/my-lab-account", () => ({ MyLabAccount: () => null }))
vi.mock("@/lib/live-content", () => ({ getContent: async () => ({ modules: [], pathways: [], checks: {} }) }))
vi.mock("@/lib/use-cases", () => ({ getUseCases: async () => [], isNew: () => false }))

const roles = [
  { name: "facilitator", admin: true, helper: true, firstTab: "/facilitator", hasConsole: true },
  { name: "helper", admin: false, helper: true, firstTab: LABS_HREF, hasConsole: true },
  { name: "attendee", admin: false, helper: false, firstTab: LABS_HREF, hasConsole: false },
]

beforeEach(() => vi.clearAllMocks())

describe.each(roles)("$name navigation", ({ admin, helper, firstTab, hasConsole }) => {
  it("lands on the appropriate home page", async () => {
    isLabAdmin.mockResolvedValue(admin)
    const home = Home({ searchParams: Promise.resolve({}) })
    if (admin) await expect(home).rejects.toThrow("Redirect: /facilitator")
    else expect(renderToStaticMarkup(await home)).toContain("Banking Data Products with Cortex Code")
  })

  it("shows the appropriate first tab and preserves console access for helpers", () => {
    useLabMode.mockReturnValue({ data: { admin, helper } })
    const html = renderToStaticMarkup(createElement(HeaderNav))
    expect(html.match(/href="([^"]+)"/)?.[1]).toBe(firstTab)
    expect(html.includes('href="/facilitator"')).toBe(hasConsole)
  })
})

it("lets a facilitator open Labs explicitly without redirecting", async () => {
  isLabAdmin.mockResolvedValue(true)
  const view = new URL(LABS_HREF, "https://example.test").searchParams.get("view") ?? undefined
  const page = await Home({ searchParams: Promise.resolve({ view }) })
  expect(renderToStaticMarkup(page)).toContain("Banking Data Products with Cortex Code")
  expect(isLabAdmin).not.toHaveBeenCalled()
})
