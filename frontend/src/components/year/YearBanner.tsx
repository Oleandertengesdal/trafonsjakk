import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { useAuth } from '../../auth/AuthProvider'
import { useI18n } from '../../i18n/I18nProvider'
import { Piece } from './art'
import { reviewYear } from './season'
import './wrapped.css'

/** Home page, December and January only: the way into "Årets sjakk", with a fan of story cards as a teaser. */
export function YearBanner({ now = new Date() }: { now?: Date }) {
  const { me } = useAuth()
  const { t, f } = useI18n()
  const y = t.year
  const { year, featured } = reviewYear(now)
  if (!featured) return null
  return (
    <section className="relative isolate overflow-hidden rounded-t-[2.5rem] rounded-b-panel bg-[#2e333a] px-6 pt-7 pb-6 text-[#fbf6ec] sm:px-9">
      <div aria-hidden className="pointer-events-none absolute -top-24 -right-16 -z-10 size-80 rounded-full bg-[radial-gradient(closest-side,rgb(243_207_134/0.32),transparent)]" />
      {/* A fan of three cards: a number, a month and a king */}
      <div aria-hidden className="pointer-events-none absolute top-7 -right-24 flex sm:top-1/2 sm:right-10 sm:-translate-y-1/2">
        <MiniCard bg="#c23a2e" className="translate-y-3 -rotate-10">
          <span className="wr-display text-[2.6rem] text-[#fbf6ec]">37</span>
        </MiniCard>
        <MiniCard bg="#f3cf86" className="-ml-5 -rotate-2">
          <span className="wr-display text-[1.55rem] text-[#23252a]">{f.month(`${year}-05`)}</span>
        </MiniCard>
        <MiniCard bg="#2b6a4b" className="-ml-5 translate-y-2 rotate-7">
          <Piece kind="king" className="mt-1 w-10 text-[#f3cf86]" />
        </MiniCard>
      </div>
      <div className="relative max-w-[60%] sm:max-w-[calc(100%-15rem)]">
        <h2 className="wr-display text-[2.6rem] leading-[0.9] text-[#f3cf86] sm:text-[3.2rem]">{y.bannerTitle(year)}</h2>
        <p className="mt-3 text-[0.9375rem] text-[#fbf6ec]/85">{y.bannerBody}</p>
      </div>
      <div className="relative mt-5 flex flex-wrap items-center gap-x-5 gap-y-2">
        <Link
          to={`/year/${year}/${me!.username}`}
          className="inline-flex h-11 items-center rounded-full bg-[#f3cf86] px-5 font-display font-bold text-[#23252a] hover:bg-[#f7dba4] active:translate-y-px"
        >
          {y.bannerOpen}
        </Link>
        <Link to={`/year/${year}`} className="inline-flex min-h-11 items-center text-[0.9375rem] font-medium underline decoration-[#fbf6ec]/40 underline-offset-4 hover:decoration-[#fbf6ec]">
          {y.seeGroup}
        </Link>
      </div>
    </section>
  )
}

function MiniCard({ bg, className, children }: { bg: string; className?: string; children: ReactNode }) {
  return (
    <div className={`flex aspect-[9/16] w-[4.75rem] shrink-0 items-start rounded-xl p-2 shadow-[0_14px_28px_-12px_rgb(0_0_0/0.6)] ${className ?? ''}`} style={{ backgroundColor: bg }}>
      {children}
    </div>
  )
}
