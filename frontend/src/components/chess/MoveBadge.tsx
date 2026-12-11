// The review's mark for each move class: our own small badge, a coloured disc with a symbol drawn in white.
// The symbol tells the classes apart without the colour (annotation marks where chess has them: !!, !, ?!, ?,
// ??), and wherever a badge stands alone it carries the class's name as its text alternative.
import type { ReactNode, SVGProps } from 'react'
import type { MoveClass } from '../../chess/classify'
import { cn } from '../../lib/cn'
import { CLASS_COLOUR } from './moveClass'

const stroke = { fill: 'none', stroke: 'currentColor', strokeLinecap: 'round', strokeLinejoin: 'round' } as const

function Exclaim({ x, s = 1 }: { x: number; s?: number }) {
  return (
    <g transform={`translate(${x} 10) scale(${s}) translate(${-x} -10)`}>
      <path d={`M${x} 5.1v6.1`} strokeWidth={2.5} {...stroke} />
      <circle cx={x} cy={14.6} r={1.4} fill="currentColor" />
    </g>
  )
}

function Question({ x, s = 1 }: { x: number; s?: number }) {
  return (
    <g transform={`translate(${x} 10) scale(${s}) translate(${-x} -10)`}>
      <path d={`M${x - 2.5} 7.2a2.55 2.55 0 1 1 3.75 2.25c-.8.45-1.25.95-1.25 1.9v.45`} strokeWidth={2.3} {...stroke} />
      <circle cx={x} cy={14.7} r={1.35} fill="currentColor" />
    </g>
  )
}

/** The symbol of each class, drawn on a 20 × 20 grid around the disc's centre. */
const SYMBOL: Record<MoveClass, ReactNode> = {
  brilliant: (
    <>
      <Exclaim x={7.6} s={0.92} />
      <Exclaim x={12.4} s={0.92} />
    </>
  ),
  great: <Exclaim x={10} />,
  best: <path d="M10 4.6l1.62 3.53 3.86.4-2.9 2.6.83 3.8L10 13l-3.41 1.93.83-3.8-2.9-2.6 3.86-.4z" fill="currentColor" />,
  excellent: (
    <path
      d="M6.1 9.3h1.9v5.4H6.1zM9 14.7h3.9c.6 0 1.1-.4 1.3-.9l1-3.3c.2-.7-.3-1.4-1.1-1.4h-2.4l.35-1.9c.12-.7-.35-1.4-1.1-1.4L9 9.1z"
      fill="currentColor"
    />
  ),
  good: <path d="M6.2 10.3l2.6 2.6 5-5.2" strokeWidth={2.4} {...stroke} />,
  book: (
    <>
      <path d="M10 6.7C8.6 5.8 6.9 5.4 5.3 5.6v8.3c1.6-.2 3.3.2 4.7 1.1 1.4-.9 3.1-1.3 4.7-1.1V5.6c-1.6-.2-3.3.2-4.7 1.1z" fill="currentColor" />
      <path d="M10 7v7.6" strokeWidth={0.9} stroke="var(--badge-disc)" fill="none" />
    </>
  ),
  inaccuracy: (
    <>
      <Question x={8} s={0.88} />
      <Exclaim x={13.4} s={0.88} />
    </>
  ),
  mistake: <Question x={10} />,
  miss: <path d="M6.9 6.9l6.2 6.2M13.1 6.9l-6.2 6.2" strokeWidth={2.5} {...stroke} />,
  blunder: (
    <>
      <Question x={7.6} s={0.86} />
      <Question x={12.7} s={0.86} />
    </>
  ),
  forced: <path d="M5.7 10h8.2M11 6.9l3.1 3.1-3.1 3.1" strokeWidth={2.3} {...stroke} />,
}

/**
 * A move class's badge. Decorative (next to the class's name) unless it gets a `label`, which makes it an image
 * with that name. `ring` draws a light edge, for badges over the board.
 */
export function MoveBadge({
  kind,
  label,
  ring = false,
  className,
  ...rest
}: { kind: MoveClass; label?: string; ring?: boolean; className?: string } & Omit<SVGProps<SVGSVGElement>, 'kind'>) {
  const colour = CLASS_COLOUR[kind]
  return (
    <svg
      viewBox="0 0 20 20"
      data-class={kind}
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      className={cn('shrink-0 text-white', className)}
      style={{ ['--badge-disc' as string]: colour }}
      {...rest}
    >
      <circle cx="10" cy="10" r={ring ? 9 : 10} fill={colour} stroke={ring ? 'rgb(255 255 255 / 0.92)' : undefined} strokeWidth={ring ? 1.6 : undefined} />
      {SYMBOL[kind]}
    </svg>
  )
}
