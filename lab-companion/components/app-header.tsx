import Link from "next/link"
import { APP_TITLE, LABS_HREF } from "@/lib/constants"
import { ThemeToggle } from "@/components/theme-toggle"
import { HeaderNav } from "@/components/header-nav"
import { ContentSearch } from "@/components/lab/content-search"
import { SnowsightButton } from "@/components/snowsight-button"

/**
 * AppHeader — top navigation bar.
 * Snowflake brand: the white (reverse) logo on full-bleed Snowflake Blue,
 * with clear space around it. Logo file is the official one from the
 * Snowflake logo package (public/brand). The logo goes to the labs; the
 * section tabs (HeaderNav) show where you are.
 */
export function AppHeader() {
  return (
    <header className="sticky top-0 z-40 w-full bg-[var(--brand-nav-bg)] text-[var(--brand-nav-fg)]">
      <div className="mx-auto flex w-full max-w-7xl flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-2 sm:px-6 lg:px-8">
        <Link href={LABS_HREF} aria-label="Labs home" className="flex min-w-0 items-center gap-3">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/brand/snowflake-logo-reverse-rgb.svg" alt="Snowflake" className="h-7 w-auto shrink-0" />
          <span className="h-6 w-px shrink-0 bg-white/60" aria-hidden />
          <span className="font-heading text-sm font-black uppercase leading-tight tracking-wide">{APP_TITLE}</span>
        </Link>
        <div className="ml-auto flex max-w-full flex-wrap items-center justify-end gap-1.5">
          <ContentSearch />
          <SnowsightButton />
          <span className="[&_button]:text-white [&_button:hover]:bg-white/15 [&_button:hover]:text-white">
            <ThemeToggle />
          </span>
        </div>
        <HeaderNav />
      </div>
    </header>
  )
}
