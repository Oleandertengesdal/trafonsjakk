import { memo } from 'react'
import type { MoveClass } from '../../chess/classify'
import { CLASS_COLOUR } from './moveClass'

const W = 320
const H = 56

/**
 * White's winning chance through the game: cream (White) below the curve, slate (Black) above it, so the
 * colour that fills the picture is the side that's ahead. The key moves are dots in their class's colour (a
 * blunder's is bigger); tap a dot, or anywhere, to go to that move. Positions without an evaluation (fair play)
 * are drawn level and shaded. The dots' moves are also listed as key moments, for keyboards and screen readers.
 */
export const EvalGraph = memo(function EvalGraph({
  wins,
  marks,
  ply,
  label,
  onSelect,
}: {
  /** White's win % (0–100) for the position after each ply, starting with the initial position; null: not analysed. */
  wins: (number | null)[]
  /** Dots: the move's class, and its name for the tooltip ("14. Bxf7+: Blunder"). */
  marks: { ply: number; kind: MoveClass; label: string }[]
  ply: number
  label: string
  onSelect: (ply: number) => void
}) {
  const n = Math.max(1, wins.length - 1)
  const x = (i: number) => (i / n) * W
  const y = (w: number) => H - (w / 100) * H
  const line = wins.map((w, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(w ?? 50).toFixed(1)}`).join(' ')
  const gaps = wins.flatMap((w, i) => (w === null ? [i] : []))
  const area = `${line} L${W} ${H} L0 ${H} Z`

  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      role="img"
      aria-label={label}
      className="block h-auto w-full cursor-pointer touch-manipulation overflow-visible rounded-control"
      onClick={(e) => {
        const r = e.currentTarget.getBoundingClientRect()
        onSelect(Math.round(((e.clientX - r.left) / r.width) * n))
      }}
    >
      <rect width={W} height={H} rx="6" fill="#2e333a" />
      <path d={area} fill="#f3e6d0" />
      {gaps.map((i) => (
        <rect key={`gap-${i}`} data-gap={i} x={Math.max(0, x(i) - W / n / 2)} width={Math.min(W, W / n)} y="0" height={H} fill="#7b8794" opacity="0.55" />
      ))}
      <line x1="0" x2={W} y1={H / 2} y2={H / 2} stroke="#b86a58" strokeWidth="1" strokeDasharray="3 3" opacity="0.7" />
      <line x1={x(ply)} x2={x(ply)} y1="0" y2={H} stroke="#c23a2e" strokeWidth="2" />
      {marks.map((m) => (
        <g
          key={m.ply}
          data-ply={m.ply}
          data-class={m.kind}
          className="cursor-pointer"
          onClick={(e) => {
            e.stopPropagation()
            onSelect(m.ply)
          }}
        >
          <title>{m.label}</title>
          {/* A bigger, invisible target for a finger */}
          <circle cx={x(m.ply)} cy={y(wins[m.ply] ?? 50)} r="9" fill="transparent" />
          <circle
            cx={x(m.ply)}
            cy={y(wins[m.ply] ?? 50)}
            r={m.kind === 'blunder' || m.kind === 'brilliant' ? 4.75 : 3.75}
            fill={CLASS_COLOUR[m.kind]}
            stroke="#fbf6ec"
            strokeWidth="1.5"
          />
        </g>
      ))}
    </svg>
  )
})

/**
 * A vertical bar beside the board: the cream part is White's share of the winning chances. It grows and
 * shrinks by scaling (not by its height), so the change runs on the compositor, without laying the page out
 * again every frame while a piece slides.
 */
export function EvalBar({ white, whiteAtBottom, label }: { white: number; whiteAtBottom: boolean; label: string }) {
  return (
    <div role="img" aria-label={label} className="relative w-3 shrink-0 overflow-hidden rounded-full bg-[#2e333a]">
      <div
        className="absolute inset-0 bg-[#f3e6d0] transition-transform duration-300"
        style={{ transform: `scaleY(${white / 100})`, transformOrigin: whiteAtBottom ? 'bottom' : 'top' }}
      />
    </div>
  )
}
