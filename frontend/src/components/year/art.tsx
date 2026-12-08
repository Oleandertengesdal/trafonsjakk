// The pictures on the "Årets sjakk" cards: flat chess pieces and small charts, drawn in the card's own colours
// (currentColor, --wr-hi for the highlight, --wr-bg for cut-outs). All decorative: the card's text says it all.
import type { CSSProperties, ReactNode } from 'react'
import { cn } from '../../lib/cn'
import { A } from './Poster'
import type { Outcome } from './wrapped'

export type PieceKind = 'pawn' | 'rook' | 'knight' | 'bishop' | 'queen' | 'king'

const PIECES: Record<PieceKind, string> = {
  pawn: 'M50 14a13 13 0 0 1 8.6 22.8C64 39 67 42 67 45H33c0-3 3-6 8.4-8.2A13 13 0 0 1 50 14Z M39 49h22c.8 11 4.6 20 11 27H28c6.4-7 10.2-16 11-27Z M24 80h52v10H24Z',
  rook: 'M27 12h10v8h7v-8h12v8h7v-8h10v20l-9 7v33l7 8H29l7-8V39l-9-7Z M22 82h56v8H22Z',
  knight: 'M33 80c-1-12 4-20 13-27 3-3 4-6 3-9-4 4-10 5-15 4-5 3-9 4-12 1-3-3-2-7 2-11l14-14 2-9 6 6c17 1 29 13 30 32l1 27Z M24 82h56v8H24Z',
  bishop: 'M50 6a6 6 0 1 1 0 12a6 6 0 1 1 0-12Z M50 19c11 8 17 18 17 28 0 8-5 13-9 16l3 13H39l3-13c-4-3-9-8-9-16 0-10 6-20 17-28Z M24 80h52v10H24Z',
  queen: 'M18 28l13 40h38l13-40-15 15-6-23-11 20-11-20-6 23Z M30 70h40l3 8H27Z M22 80h56v10H22Z M13 25a5 5 0 1 0 10 0a5 5 0 1 0-10 0Z M28 17a5 5 0 1 0 10 0a5 5 0 1 0-10 0Z M45 14a5 5 0 1 0 10 0a5 5 0 1 0-10 0Z M62 17a5 5 0 1 0 10 0a5 5 0 1 0-10 0Z M77 25a5 5 0 1 0 10 0a5 5 0 1 0-10 0Z',
  king: 'M47 4h6v7h7v6h-7v7h-6v-7h-7v-6h7Z M50 27c13 0 23 6 23 16 0 9-7 15-11 22l3 11H35l3-11c-4-7-11-13-11-22 0-10 10-16 23-16Z M24 80h52v10H24Z',
}

/** A chess piece silhouette, 100 × 92 units, base at the bottom. */
export function Piece({ kind, className, style, outline }: { kind: PieceKind; className?: string; style?: CSSProperties; outline?: boolean }) {
  return (
    <svg viewBox="0 0 100 92" aria-hidden className={cn('block overflow-visible', className)} style={style}>
      <path
        d={PIECES[kind]}
        fill={outline ? 'none' : 'currentColor'}
        stroke={outline ? 'currentColor' : undefined}
        strokeWidth={outline ? 3 : undefined}
        strokeLinejoin="round"
      />
      {kind === 'knight' && <circle cx="40" cy="30" r="3.2" fill="var(--wr-bg)" />}
      {kind === 'bishop' && <path d="M53 30l-9 12" stroke="var(--wr-bg)" strokeWidth="4" strokeLinecap="round" />}
    </svg>
  )
}

/** One pawn per game (or per few games): wins in lamplight, draws in the card's colour, losses as outlines. */
export function PawnTally({ pawns }: { pawns: Outcome[] }) {
  const per = pawns.length > 40 ? 10 : pawns.length > 20 ? 8 : pawns.length > 4 ? 6 : 4
  const total = 900
  return (
    <div aria-hidden className="grid w-full gap-x-[1.4cqw] gap-y-[2cqw]" style={{ gridTemplateColumns: `repeat(${per}, minmax(0, 1fr))` }}>
      {pawns.map((o, i) => (
        <A key={i} anim="pop" delay={400 + Math.round((i / Math.max(1, pawns.length)) * total)} duration={500}>
          <Piece kind="pawn" outline={o === 'loss'} className={cn('w-full', o === 'win' ? 'text-[var(--wr-hi)]' : o === 'draw' ? 'opacity-75' : 'opacity-60')} />
        </A>
      ))}
    </div>
  )
}

/** The rating through the year as a line that draws itself, with the peak marked by a small crown. */
export function Journey({ start, points, labels }: { start: number; points: number[]; labels?: [string, string] }) {
  const values = [start, ...points]
  if (values.length < 2) return null
  const min = Math.min(...values)
  const max = Math.max(...values)
  const span = Math.max(max - min, 30)
  const w = 300
  const h = 150
  const xy = values.map((v, i) => [(i / (values.length - 1)) * w, h - 14 - ((v - min) / span) * (h - 40)] as const)
  const d = xy.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join(' ')
  const area = `${d} L${w} ${h} L0 ${h} Z`
  const peak = values.indexOf(max)
  const [px, py] = xy[peak]
  const [lx, ly] = xy[xy.length - 1]
  return (
    <div aria-hidden className="w-full">
      <svg viewBox={`-8 -24 ${w + 16} ${h + 24}`} className="block w-full overflow-visible">
        <A as="path" anim="fade" delay={900} d={area} fill="currentColor" opacity="0.1" />
        <path d={d} pathLength={1} className="wr-path wr-a" style={{ '--wr-anim': 'wr-draw', '--wr-dur': '1600ms', '--d': '300ms' } as CSSProperties} fill="none" stroke="currentColor" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
        {peak > 0 && peak < values.length - 1 && (
          <A as="g" anim="pop" delay={1300} style={{ transformOrigin: `${px}px ${py}px` }}>
            <circle cx={px} cy={py} r="6" fill="var(--wr-hi)" />
            <path transform={`translate(${px - 11} ${py - 30}) scale(.22)`} d={PIECES.queen} fill="var(--wr-hi)" />
          </A>
        )}
        <A as="circle" anim="pop" delay={1800} style={{ transformOrigin: `${lx}px ${ly}px` }} cx={lx} cy={ly} r="8" fill="var(--wr-hi)" />
      </svg>
      {labels && (
        <div className="wr-note mt-[1.5cqw] flex justify-between opacity-70">
          <span>{labels[0]}</span>
          <span>{labels[1]}</span>
        </div>
      )}
    </div>
  )
}

/** The twelve months as one rank of a board: played months filled, the best one lit with a queen on it. */
export function MonthRank({ months, active, best, initial }: { months: string[]; active: Set<string>; best: string; initial: (m: string) => string }) {
  return (
    <div aria-hidden className="grid w-full grid-cols-12 gap-[0.8cqw]">
      {months.map((m, i) => {
        const isBest = m === best
        return (
          <div key={m} className="flex flex-col items-center gap-[1.4cqw]">
            <div className="relative h-[13cqw] w-full">
              {isBest && (
                <A anim="drop" delay={900} duration={900} className="absolute inset-x-[-90%] -bottom-[2cqw] text-[var(--wr-hi)]">
                  <Piece kind="queen" className="w-full" />
                </A>
              )}
            </div>
            <A
              anim="pop"
              delay={250 + i * 60}
              duration={450}
              className={cn(
                'aspect-square w-full rounded-[1cqw]',
                isBest ? 'bg-[var(--wr-hi)]' : active.has(m) ? 'bg-current opacity-80' : 'border-[0.5cqw] border-current opacity-35',
              )}
            />
            <span className={cn('text-[max(10px,2.9cqw)] font-semibold', isBest ? 'opacity-100' : 'opacity-60')}>{initial(m)}</span>
          </div>
        )
      })}
    </div>
  )
}

/** Two knights face to face. */
export function FaceOff({ left, right }: { left?: ReactNode; right?: ReactNode }) {
  return (
    <div aria-hidden className="flex w-full items-end justify-center gap-[3cqw]">
      <A anim="slide-left" delay={300} duration={900} className="flex w-[36cqw] flex-col items-center gap-[2cqw]">
        {left}
        <Piece kind="knight" className="w-full" />
      </A>
      <A anim="pop" delay={1000} className="wr-display mb-[14cqw] text-[12cqw] text-[var(--wr-hi)]">
        ×
      </A>
      <A anim="slide-right" delay={300} duration={900} className="flex w-[36cqw] flex-col items-center gap-[2cqw]">
        {right}
        <Piece kind="knight" className="w-full -scale-x-100 text-[var(--wr-hi)]" />
      </A>
    </div>
  )
}

/** A row of kings, one per win in a row, lighting up one after the other (at most 12, then "+"). */
export function StreakRow({ n }: { n: number }) {
  const shown = Math.min(n, 12)
  const cols = shown <= 4 ? shown : shown <= 8 ? 4 : 6
  return (
    <div aria-hidden className="grid w-full items-end gap-[2cqw]" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
      {Array.from({ length: shown }, (_, i) => (
        <A key={i} anim="drop" delay={300 + i * 140} duration={700} className="text-[var(--wr-hi)]">
          <Piece kind="king" className="mx-auto w-full max-w-[22cqw]" />
        </A>
      ))}
    </div>
  )
}

/**
 * A king lying on its side, base to the left. It tips over (from standing) when it animates in: standing, it
 * took up the room to the left of its base (a bit over half its lying length), so leave that free.
 */
export function FallenKing({ className, delay = 1000 }: { className?: string; delay?: number }) {
  return (
    <A anim="topple" delay={delay} duration={1300} className={className} style={{ transformOrigin: '2% 96.5%' }}>
      <svg viewBox="0 20 92 58" className="block w-full overflow-visible">
        <path d={PIECES.king} transform="translate(92 0) rotate(90)" fill="currentColor" />
      </svg>
    </A>
  )
}

/** A little pawn that has knocked over a big king. */
export function Toppled() {
  return (
    <div aria-hidden className="flex w-full items-end justify-center">
      <A anim="slide-left" delay={300} className="w-[22cqw] text-[var(--wr-hi)]">
        <Piece kind="pawn" className="w-full" />
      </A>
      <FallenKing className="ml-[22cqw] w-[40cqw] opacity-85" />
    </div>
  )
}

/** A half-circle gauge filling up to `value` (0–100). */
export function Dial({ value }: { value: number }) {
  const r = 80
  const arc = `M${-r} 0 A${r} ${r} 0 0 1 ${r} 0`
  const angle = Math.PI * (1 - value / 100)
  return (
    <svg aria-hidden viewBox="-100 -100 200 112" className="block w-[82cqw] overflow-visible">
      <path d={arc} fill="none" stroke="currentColor" strokeOpacity="0.2" strokeWidth="18" strokeLinecap="round" />
      <path
        d={arc}
        pathLength={1}
        fill="none"
        stroke="var(--wr-hi)"
        strokeWidth="18"
        strokeLinecap="round"
        strokeDasharray={`${value / 100} 1`}
        className="wr-a"
        style={{ '--wr-anim': 'wr-draw', '--wr-dur': '1500ms', '--d': '300ms' } as CSSProperties}
      />
      {Array.from({ length: 11 }, (_, i) => {
        const a = Math.PI * (1 - i / 10)
        return <line key={i} x1={Math.cos(a) * 62} y1={-Math.sin(a) * 62} x2={Math.cos(a) * 56} y2={-Math.sin(a) * 56} stroke="currentColor" strokeOpacity="0.5" strokeWidth="2" />
      })}
      <A as="g" anim="fade" delay={1500}>
        <circle cx={Math.cos(angle) * r} cy={-Math.sin(angle) * r} r="13" fill="var(--wr-bg)" stroke="var(--wr-hi)" strokeWidth="5" />
      </A>
    </svg>
  )
}

/** One small square per puzzle tried (at most 100): solved ones lit. */
export function PuzzleGrid({ attempted, solved }: { attempted: number; solved: number }) {
  const step = attempted > 100 ? Math.ceil(attempted / 100) : 1
  const total = Math.ceil(attempted / step)
  const lit = Math.round(solved / step)
  const cols = total > 50 ? 10 : total > 18 ? 8 : 6
  return (
    <div aria-hidden className="grid w-full gap-[1.2cqw]" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
      {Array.from({ length: total }, (_, i) => (
        <A
          key={i}
          anim="pop"
          delay={300 + Math.round((i / total) * 1000)}
          duration={400}
          className={cn('aspect-square rounded-[0.8cqw]', i < lit ? 'bg-[var(--wr-hi)]' : 'border-[0.5cqw] border-current opacity-40')}
        />
      ))}
    </div>
  )
}

/** A rosette per award, dropping in. `label` goes on the ribbon (a month's first letter). */
export function Rosettes({ items }: { items: { key: string; label: string; gold: boolean }[] }) {
  const shown = items.slice(0, 8)
  return (
    <div aria-hidden className="flex w-full flex-wrap items-end justify-center gap-x-[3cqw] gap-y-[4cqw]">
      {shown.map((it, i) => (
        <A key={it.key} anim="drop" delay={300 + i * 160} duration={800} className="w-[17cqw]">
          <svg viewBox="0 0 60 84" className="block w-full">
            <path d="M18 44 10 82l12-7 8 9 4-38Z M42 44l8 38-12-7-8 9-4-38Z" fill={it.gold ? 'var(--wr-hi)' : 'currentColor'} opacity={it.gold ? 1 : 0.7} />
            <circle cx="30" cy="30" r="27" fill={it.gold ? 'var(--wr-hi)' : 'currentColor'} />
            <circle cx="30" cy="30" r="20" fill="none" stroke="var(--wr-bg)" strokeWidth="2" strokeDasharray="3 3" />
            <text x="30" y="38" textAnchor="middle" fontSize="22" fontWeight="800" fill="var(--wr-bg)" fontFamily="var(--font-display)">
              {it.label}
            </text>
          </svg>
        </A>
      ))}
    </div>
  )
}

/** Podium blocks for the top three: heights by value, the winner in the middle. */
export function PodiumBlocks({ rows }: { rows: { key: string; top: ReactNode; value: number; label: string }[] }) {
  const max = Math.max(...rows.map((r) => r.value), 1)
  const order = rows.length >= 3 ? [rows[1], rows[0], rows[2]] : rows.length === 2 ? [rows[1], rows[0]] : rows
  return (
    <div aria-hidden className="flex w-full items-end justify-center gap-[2cqw]">
      {order.map((r) => {
        const first = r === rows[0]
        return (
          <div key={r.key} className="flex w-[26cqw] flex-col items-center gap-[2cqw]">
            <A anim="pop" delay={first ? 1200 : 900}>
              {r.top}
            </A>
            <A
              anim="grow"
              delay={first ? 500 : 300}
              duration={900}
              className={cn('flex w-full items-start justify-center rounded-t-[2cqw] pt-[2cqw]', first ? 'bg-[var(--wr-hi)] text-[var(--wr-on-hi)]' : 'bg-current')}
              style={{ height: `${12 + (r.value / max) * 30}cqw` }}
            >
              <span className={cn('wr-display text-[9cqw]', !first && 'text-[var(--wr-bg)]')}>{r.label}</span>
            </A>
          </div>
        )
      })}
    </div>
  )
}

/** Speech bubbles for a game everyone talked about: kudos (a heart) and comments (three dots). */
export function Bubbles({ kudos, comments }: { kudos: number; comments: number }) {
  return (
    <div aria-hidden className="relative h-[52cqw] w-full">
      <A anim="pop" delay={400} className="absolute top-0 left-[2cqw] w-[50cqw]" style={{ transformOrigin: '20% 100%' }}>
        <svg viewBox="0 0 120 90" className="block w-full">
          <path d="M10 4h100a8 8 0 0 1 8 8v46a8 8 0 0 1-8 8H44L22 86l4-20H10a8 8 0 0 1-8-8V12a8 8 0 0 1 8-8Z" fill="var(--wr-hi)" />
          <text x="54" y="47" textAnchor="end" fontSize="30" fontWeight="800" fill="var(--wr-bg)" fontFamily="var(--font-display)">
            {kudos}
          </text>
          <path d="M76 26c-5-6-14-3-14 4 0 7 10 12 14 16 4-4 14-9 14-16 0-7-9-10-14-4Z" fill="var(--wr-bg)" />
        </svg>
      </A>
      <A anim="pop" delay={800} className="absolute right-[2cqw] bottom-0 w-[44cqw]" style={{ transformOrigin: '80% 100%' }}>
        <svg viewBox="0 0 120 90" className="block w-full">
          <path d="M10 4h100a8 8 0 0 1 8 8v46a8 8 0 0 1-8 8H94l4 20-22-20H10a8 8 0 0 1-8-8V12a8 8 0 0 1 8-8Z" fill="currentColor" />
          <text x="54" y="47" textAnchor="end" fontSize="30" fontWeight="800" fill="var(--wr-bg)" fontFamily="var(--font-display)">
            {comments}
          </text>
          <circle cx="70" cy="36" r="4.5" fill="var(--wr-bg)" />
          <circle cx="83" cy="36" r="4.5" fill="var(--wr-bg)" />
          <circle cx="96" cy="36" r="4.5" fill="var(--wr-bg)" />
        </svg>
      </A>
    </div>
  )
}

/** A pawn going e2–e4 on a corner of a board: the opening. */
export function OpeningMove() {
  const sq = 25
  return (
    <svg aria-hidden viewBox="0 0 150 100" className="block w-[78cqw] overflow-visible">
      {Array.from({ length: 4 }, (_, r) =>
        Array.from({ length: 6 }, (_, c) => (
          <rect key={`${r}-${c}`} x={c * sq} y={r * sq} width={sq} height={sq} fill="currentColor" opacity={(r + c) % 2 ? 0.08 : 0.22} />
        )),
      )}
      <rect x={2 * sq} y={3 * sq} width={sq} height={sq} fill="var(--wr-hi)" opacity="0.35" />
      <rect x={2 * sq} y={1 * sq} width={sq} height={sq} fill="var(--wr-hi)" opacity="0.6" />
      <A as="g" anim="push" delay={600} duration={1100}>
        <path transform={`translate(${2 * sq + 1} ${1 * sq + 1}) scale(.23)`} d={PIECES.pawn} fill="var(--wr-hi)" />
      </A>
      {[0, 1, 3, 4, 5].map((c) => (
        <path key={c} transform={`translate(${c * sq + 1} ${3 * sq + 1}) scale(.23)`} d={PIECES.pawn} fill="currentColor" />
      ))}
    </svg>
  )
}
