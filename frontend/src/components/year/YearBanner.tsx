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
    <section className="relative isolate overflow-hidden rounded-panel bg-[#3b0c10] px-5 py-5 text-white sm:px-7 sm:py-6">
      {/* A fan of three cards: a number, a month and a king */}
      <div aria-hidden className="pointer-events-none absolute top-7 -right-24 flex sm:top-1/2 sm:right-10 sm:-translate-y-1/2">
        <MiniCard bg="#d2222a" className="translate-y-3 -rotate-10">
          <span className="wr-display text-[2.1rem] text-[#fbf6ec]">37</span>
        </MiniCard>
        <MiniCard bg="#f3cf86" className="-ml-5 -rotate-2">
          <span className="wr-display text-[1.3rem] text-[#23252a]">{f.month(`${year}-05`)}</span>
        </MiniCard>
        <MiniCard bg="#2b6a4b" className="-ml-5 translate-y-2 rotate-7">
          <Piece kind="king" className="mt-1 w-8 text-[#f3cf86]" />
        </MiniCard>
      </div>
      <div className="relative max-w-[60%] sm:max-w-[calc(100%-15rem)]">
        <h2 className="font-display text-2xl font-extrabold tracking-[-0.02em] sm:text-[1.75rem]">{y.bannerTitle(year)}</h2>
        <p className="mt-1.5 text-[0.9375rem] text-white/80">{y.bannerBody}</p>
      </div>
      <div className="relative mt-4 flex flex-wrap items-center gap-x-5 gap-y-2">
        <Link
          to={`/year/${year}/${me!.username}`}
          className="tap hit-target relative inline-flex h-10 items-center rounded-control bg-white px-4 text-[0.9375rem] font-medium text-[#a00f16] hover:bg-white/90"
        >
          {y.bannerOpen}
        </Link>
        <Link to={`/year/${year}`} className="inline-flex min-h-11 items-center text-[0.9375rem] font-medium underline decoration-white/40 underline-offset-4 hover:decoration-white">
          {y.seeGroup}
        </Link>
      </div>
    </section>
  )
}

function MiniCard({ bg, className, children }: { bg: string; className?: string; children: ReactNode }) {
  return (
    <div className={`flex aspect-[9/16] w-[4rem] shrink-0 items-start rounded-lg p-1.5 shadow-[0_10px_20px_-10px_rgb(0_0_0/0.6)] ${className ?? ''}`} style={{ backgroundColor: bg }}>
      {children}
    </div>
  )
}
