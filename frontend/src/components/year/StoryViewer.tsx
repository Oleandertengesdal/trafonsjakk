import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useNavigate } from 'react-router'
import { ChevronLeft, ChevronRight, Loader2, Share2, X } from 'lucide-react'
import { useI18n } from '../../i18n/I18nProvider'
import { cn } from '../../lib/cn'
import { useToast } from '../ui/Toast'
import { toneColor, type Tone } from './wrapped'
import { shareCard } from './shareCard'

export interface Slide {
  key: string
  tone: Tone
  /** The card (a Poster). */
  card: ReactNode
  /** The card in one or two sentences: read out when it comes up, and the title of the shared image. */
  label: string
}

const LIGHT: Tone[] = ['cream', 'lamp']

/**
 * The full-screen stage the year is shown on. On phones the card is the whole screen with the controls on top
 * of it; on wider screens it's a 9:16 card in a dark room, lit in the card's colour.
 */
export function Stage({ tone, header, closeTo, children }: { tone: Tone; header: ReactNode; closeTo: string; children: ReactNode }) {
  const { t } = useI18n()
  const navigate = useNavigate()
  // The story is a modal over the whole app: rendered on <body> so no stacking context in the app can
  // put the header or tab bar on top of it, and the app behind it is inert (no focus, not read out).
  // A layout effect, so the app is usable again in the same commit the story leaves (a passive cleanup waits
  // for the page cross-fade to finish, leaving the app unclickable for a moment after Esc).
  useLayoutEffect(() => {
    const app = document.getElementById('root')
    app?.setAttribute('inert', '')
    return () => app?.removeAttribute('inert')
  }, [])
  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t.year.story}
      className="fixed inset-0 z-50 flex flex-col items-center bg-[#16181b] text-[#fbf6ec] transition-[background-color] duration-700 max-sm:bg-[var(--stage)]"
      style={{ '--stage': toneColor[tone] } as CSSProperties}
    >
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 opacity-45 transition-[background] duration-700 max-sm:hidden"
        style={{ background: `radial-gradient(60% 55% at 50% 50%, ${toneColor[tone]}, transparent 70%)` }}
      />
      <div className="relative hidden w-full max-w-[880px] items-center justify-between gap-4 px-6 pt-4 pb-3 sm:flex">
        <button
          type="button"
          aria-label={t.year.close}
          onClick={() => navigate(closeTo)}
          className="grid size-11 place-items-center rounded-full text-[#fbf6ec]/80 hover:bg-white/10 hover:text-[#fbf6ec]"
        >
          <X aria-hidden className="size-5" />
        </button>
        {header}
        <span aria-hidden className="size-11" />
      </div>
      {children}
    </div>,
    document.body,
  )
}

/** "Ditt år / Gruppas år" and the like, on the stage: light pills on any colour. */
export function StageTabs({ items, light }: { items: { to: string; label: string; active: boolean }[]; light?: boolean }) {
  const navigate = useNavigate()
  const { t } = useI18n()
  return (
    <nav aria-label={t.year.story} className={cn('flex rounded-full p-1 text-[0.8125rem] font-medium backdrop-blur-sm sm:text-sm', light ? 'bg-[#23252a]/10' : 'bg-black/20')}>
      {items.map((it) => (
        <a
          key={it.to}
          href={it.to}
          aria-current={it.active ? 'page' : undefined}
          onClick={(e) => {
            e.preventDefault()
            navigate(it.to)
          }}
          className={cn(
            'flex min-h-9 items-center rounded-full px-3.5 transition-colors',
            it.active ? (light ? 'bg-[#23252a] text-[#fbf6ec]' : 'bg-[#fbf6ec] text-[#23252a]') : 'opacity-80 hover:opacity-100',
          )}
        >
          {it.label}
        </a>
      ))}
    </nav>
  )
}

/**
 * Wrapped-style stories: one card at a time. Tap the right side (or swipe left, or →) for the next card,
 * the left side for the previous one. Every card can be shared as an image; the last one asks for it.
 * Give it a `key` that changes with the content, so it starts on the first card.
 */
export function StoryViewer({
  slides,
  fileStem,
  header,
  closeTo,
  shareLabel,
}: {
  slides: Slide[]
  fileStem: string
  /** The tabs, shown above the card (on phones, on top of it). */
  header: (light: boolean) => ReactNode
  closeTo: string
  /** The button on the last card: "Share your year". */
  shareLabel: string
}) {
  const { t } = useI18n()
  const y = t.year
  const toast = useToast()
  const navigate = useNavigate()
  const [i, setI] = useState(0)
  const [busy, setBusy] = useState(false)
  const card = useRef<HTMLDivElement>(null)
  const region = useRef<HTMLElement>(null)
  const swipe = useRef<{ x: number; y: number } | null>(null)
  const total = slides.length
  const index = Math.min(i, total - 1)
  const slide = slides[index]
  const light = LIGHT.includes(slide.tone)
  const last = index === total - 1
  const askToShare = last && slide.key === 'summary'

  const go = useCallback((n: number) => setI(Math.max(0, Math.min(total - 1, n))), [total])

  // The story takes over the screen, so keyboard users start inside it
  useEffect(() => {
    region.current?.focus({ preventScroll: true })
  }, [])

  const onKey = (e: KeyboardEvent) => {
    // Space turns the card, unless it's pressing a focused button or link
    const onControl = e.target !== e.currentTarget && (e.target as HTMLElement).closest('button, a') !== null
    if (e.key === ' ' && onControl) return
    if (e.key === 'ArrowRight' || e.key === 'PageDown' || e.key === ' ') go(index + 1)
    else if (e.key === 'ArrowLeft' || e.key === 'PageUp') go(index - 1)
    else if (e.key === 'Home') go(0)
    else if (e.key === 'End') go(total - 1)
    else if (e.key === 'Escape') navigate(closeTo)
    else return
    e.preventDefault()
  }

  const onPointerDown = (e: PointerEvent) => {
    swipe.current = { x: e.clientX, y: e.clientY }
  }
  const onPointerUp = (e: PointerEvent) => {
    const s = swipe.current
    swipe.current = null
    if (!s) return
    const dx = e.clientX - s.x
    const dy = e.clientY - s.y
    if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy)) {
      go(index + (dx < 0 ? 1 : -1))
      return
    }
    if (Math.abs(dx) > 8 || Math.abs(dy) > 8) return
    // A tap: links and buttons on the card keep working
    if ((e.target as HTMLElement).closest('a, button')) return
    const rect = e.currentTarget.getBoundingClientRect()
    go(index + (e.clientX - rect.left < rect.width * 0.3 ? -1 : 1))
  }

  const share = async () => {
    if (!card.current || busy) return
    setBusy(true)
    try {
      const result = await shareCard(card.current, `${fileStem}-${index + 1}.png`, slide.label)
      if (result === 'downloaded') toast(y.downloaded, 'success')
    } catch {
      toast(y.shareFailed, 'error')
    } finally {
      setBusy(false)
    }
  }

  const chrome = light ? 'text-[#23252a]' : 'text-[#fbf6ec]'
  const roundButton = cn(
    'grid size-12 shrink-0 place-items-center rounded-full transition-[background-color,opacity] disabled:opacity-25',
    'bg-white/10 text-[#fbf6ec] hover:bg-white/20',
  )

  return (
    <Stage tone={slide.tone} header={header(false)} closeTo={closeTo}>
      <section
        ref={region}
        aria-roledescription="carousel"
        aria-label={y.story}
        tabIndex={-1}
        onKeyDown={onKey}
        style={{ outline: 'none' }}
        className="relative flex min-h-0 w-full flex-1 items-center justify-center gap-5 sm:px-6 sm:pb-3"
      >
        <button type="button" aria-label={y.previous} disabled={index === 0} onClick={() => go(index - 1)} className={cn(roundButton, 'max-sm:hidden')}>
          <ChevronLeft aria-hidden className="size-6" />
        </button>

        <div className="relative h-full w-full overflow-hidden sm:aspect-[9/16] sm:h-[min(100%,900px)] sm:w-auto sm:rounded-[28px] sm:shadow-[0_40px_80px_-30px_rgb(0_0_0/0.7)]">
          <div
            role="group"
            aria-roledescription="slide"
            aria-label={`${y.slide(index + 1, total)}: ${slide.label}`}
            className="h-full w-full cursor-pointer touch-pan-y select-none"
            onPointerDown={onPointerDown}
            onPointerUp={onPointerUp}
            onPointerCancel={() => (swipe.current = null)}
          >
            <div ref={card} key={slide.key} className="h-full w-full">
              {slide.card}
            </div>
          </div>

          {/* Progress, and on phones the controls, on top of the card */}
          <div className={cn('pointer-events-none absolute inset-x-0 top-0 px-3 pt-[max(env(safe-area-inset-top),0.5rem)] sm:px-4 sm:pt-3', chrome)}>
            <ol className="pointer-events-auto flex gap-1" aria-label={y.story}>
              {slides.map((s, n) => (
                <li key={s.key} className="flex-1">
                  <button type="button" aria-label={y.slide(n + 1, total)} aria-current={n === index ? 'step' : undefined} onClick={() => go(n)} className="block h-5 w-full py-2">
                    <span className={cn('block h-1 rounded-full transition-colors duration-300', n <= index ? 'bg-current' : 'bg-current/25')} />
                  </button>
                </li>
              ))}
            </ol>
            <div className="pointer-events-auto mt-1 flex items-center justify-between gap-2 sm:hidden">
              <button type="button" aria-label={y.close} onClick={() => navigate(closeTo)} className="-ml-1 grid size-11 place-items-center rounded-full">
                <X aria-hidden className="size-5.5" />
              </button>
              {header(light)}
              <button type="button" aria-label={y.share} onClick={share} disabled={busy} className="-mr-1 grid size-11 place-items-center rounded-full">
                {busy ? <Loader2 aria-hidden className="size-5 animate-spin" /> : <Share2 aria-hidden className="size-5" />}
              </button>
            </div>
          </div>

          {askToShare && (
            <div className="pointer-events-none absolute inset-x-0 bottom-0 flex justify-center px-6 pb-[max(calc(env(safe-area-inset-bottom)+2.75rem),3rem)] sm:pb-14">
              <button
                type="button"
                onClick={share}
                disabled={busy}
                className="wr-a pointer-events-auto inline-flex h-13 items-center gap-2.5 rounded-full bg-[#f3cf86] px-7 font-display text-[1.0625rem] font-bold text-[#23252a] shadow-[0_12px_30px_-10px_rgb(0_0_0/0.6)] hover:bg-[#f7dba4] active:translate-y-px"
                style={{ '--d': '1400ms' } as CSSProperties}
              >
                {busy ? <Loader2 aria-hidden className="size-5 animate-spin" /> : <Share2 aria-hidden className="size-5" />}
                {busy ? y.sharing : shareLabel}
              </button>
            </div>
          )}
        </div>

        <button type="button" aria-label={y.next} disabled={last} onClick={() => go(index + 1)} className={cn(roundButton, 'max-sm:hidden')}>
          <ChevronRight aria-hidden className="size-6" />
        </button>

        <p aria-live="polite" className="sr-only">
          {y.slide(index + 1, total)}: {slide.label}
        </p>
      </section>

      <div className="relative hidden min-h-15 items-center gap-5 pb-5 text-sm text-[#fbf6ec]/70 sm:flex">
        {!askToShare && (
          <button type="button" onClick={share} disabled={busy} className="inline-flex h-10 items-center gap-2 rounded-full bg-white/10 px-4 font-medium text-[#fbf6ec] hover:bg-white/20">
            {busy ? <Loader2 aria-hidden className="size-4 animate-spin" /> : <Share2 aria-hidden className="size-4" />}
            {busy ? y.sharing : y.share}
          </button>
        )}
        <span>{y.hint}</span>
      </div>
    </Stage>
  )
}
