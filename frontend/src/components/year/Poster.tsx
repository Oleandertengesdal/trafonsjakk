import { useEffect, useState, type CSSProperties, type ElementType, type ReactNode } from 'react'
import { Link } from 'react-router'
import { cn } from '../../lib/cn'
import { Avatar } from '../chess/Avatar'
import { animates, giantSize, type Tone } from './wrapped'
import './wrapped.css'

/**
 * One story card: a colour field with lamplight in the corner and a chessboard floor. The text sits at the top,
 * `art` stands on the floor. Sized with container units, so it scales with the card.
 */
export function Poster({
  tone,
  kicker,
  footer,
  art,
  floor = true,
  children,
}: {
  tone: Tone
  kicker: ReactNode
  footer: ReactNode
  art?: ReactNode
  floor?: boolean
  children: ReactNode
}) {
  return (
    <article data-tone={tone} className="wr-poster flex h-full w-full flex-col">
      {floor && (
        <div aria-hidden className="wr-floor">
          <div />
        </div>
      )}
      <div className="relative flex min-h-0 flex-1 flex-col px-[7cqw] pt-[24cqw] pb-[5cqw]">
        {/* On screens taller than 9:16 the extra room goes a little above the text and mostly above the art */}
        <div className="max-h-[14cqw] flex-[1]" />
        <p className="wr-kicker wr-a opacity-95">{kicker}</p>
        <div className="mt-[3cqw] flex flex-col">{children}</div>
        <div className="flex-[2.5]" />
        {art && <div className="relative mt-[4cqw] flex justify-center">{art}</div>}
        <p className="mt-[3cqw] flex items-center gap-[1.6cqw] text-[max(11px,3.2cqw)] font-medium opacity-90">
          <ArchMark />
          {footer}
        </p>
      </div>
    </article>
  )
}

/** The club's mark: an arched Trafon window with a pawn in it. */
export function ArchMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" aria-hidden className={cn('shrink-0', className ?? 'size-[max(14px,4cqw)]')}>
      <path d="M5 30V14a11 11 0 0 1 22 0v16Z" fill="none" stroke="currentColor" strokeWidth="2.2" />
      <circle cx="16" cy="12.5" r="3" fill="currentColor" />
      <path d="M13.4 16.4h5.2l-.8 2c1.3 1.6 2 3.4 2.1 5.4h-7.8c.1-2 .8-3.8 2.1-5.4Z M10.8 24.6h10.4v2.4H10.8Z" fill="currentColor" />
    </svg>
  )
}

/** A piece of a card that animates in: `delay` in ms, `anim` one of the keyframes in wrapped.css. */
export function A({
  as: Tag = 'div',
  delay = 0,
  anim,
  duration,
  className,
  style,
  children,
  ...rest
}: {
  as?: ElementType
  delay?: number
  anim?: 'rise' | 'fade' | 'pop' | 'slide-left' | 'slide-right' | 'drop' | 'grow' | 'topple' | 'light' | 'push'
  duration?: number
  className?: string
  style?: CSSProperties
  children?: ReactNode
  /** Any other attribute of the element (an SVG `d`, `cx`…). */
  [attr: string]: unknown
}) {
  const vars = { '--d': `${delay}ms`, ...(anim && { '--wr-anim': `wr-${anim}` }), ...(duration && { '--wr-dur': `${duration}ms` }), ...style } as CSSProperties
  return (
    <Tag className={cn('wr-a', anim === 'grow' && 'wr-grow', className)} style={vars} {...rest}>
      {children}
    </Tag>
  )
}

/** The one big thing on a card. Sized by its longest word, so long words never break. */
export function Giant({ text, children, className, delay = 150 }: { text: string; children?: ReactNode; className?: string; delay?: number }) {
  return (
    <A as="p" delay={delay} className={cn('wr-display -ml-[0.5cqw] break-normal', className)} style={{ fontSize: `${giantSize(text)}cqw` }}>
      {children ?? text}
    </A>
  )
}

export function Lede({ children, className, delay = 350 }: { children: ReactNode; className?: string; delay?: number }) {
  return (
    <A as="p" delay={delay} className={cn('wr-lede mt-[3cqw]', className)}>
      {children}
    </A>
  )
}

export function Note({ children, className, delay = 550 }: { children: ReactNode; className?: string; delay?: number }) {
  return (
    <A as="p" delay={delay} className={cn('wr-note mt-[2.5cqw] opacity-95', className)}>
      {children}
    </A>
  )
}

/** A link on a card (to the game), big enough to tap. */
export function CardLink({ to, children, delay = 700 }: { to: string; children: ReactNode; delay?: number }) {
  return (
    <A delay={delay} className="mt-[2cqw]">
      <Link to={to} className="wr-note inline-flex min-h-11 items-center font-semibold underline decoration-2 underline-offset-4">
        {children}
      </Link>
    </A>
  )
}

/** An avatar in an arched cream window frame, so it stands out on every colour. */
export function CardAvatar({ player, size = 'lg' }: { player: { realName: string; username: string }; size?: 'md' | 'lg' }) {
  return (
    <span className="inline-flex rounded-t-full rounded-b-[10px] bg-[#fbf6ec] p-1 shadow-[0_0_0_1px_rgb(35_37_42/0.12)]">
      <Avatar name={player.realName} seed={player.username} size={size} />
    </span>
  )
}

/** Counts up to `value` once (not with reduced motion). The final value is always what's read out. */
export function CountUp({ value, format = String, delay = 150, duration = 1100 }: { value: number; format?: (n: number) => string; delay?: number; duration?: number }) {
  const [shown, setShown] = useState(() => (animates() ? 0 : value))
  useEffect(() => {
    if (!animates()) return
    let frame = 0
    const start = performance.now() + delay
    const tick = (now: number) => {
      const p = Math.max(0, Math.min(1, (now - start) / duration))
      setShown(value * (1 - Math.pow(1 - p, 4)))
      if (p < 1) frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [value, delay, duration])
  return (
    <span>
      <span className="sr-only">{format(value)}</span>
      <span aria-hidden>{format(Number.isInteger(value) ? Math.round(shown) : Math.round(shown * 10) / 10)}</span>
    </span>
  )
}
